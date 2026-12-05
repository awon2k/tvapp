/* TV2K – small start-page cards: photo album, screensaver, sleep timer, dimmer, kitchen timer and
 * next background. OK on a card does its thing; pressing again steps on (sleep: 30 → 60 → 90 → 120 Min → aus). */
(function () {
  'use strict';

  var $ = Z.$;
  var N = window.Android || null;
  var SLEEP_STEPS = [30, 60, 90, 120];
  var TIMER_STEPS = [5, 10, 15, 30, 60];

  function quick(id, ic, title, state, active) {
    var c = $(id);
    if (!c) return;
    c.classList.toggle('active', !!active);
    c.innerHTML = '<span class="q-ic">' + icon(ic) + '</span><span class="q-txt"><b>' + title + '</b><span>' + state + '</span></span>';
    c.setAttribute('aria-label', title + ': ' + state);
  }

  // ------------------------------------------------------------ alarms (native, so they also run while Netflix is open)
  var local = {};                                         // browser preview: plain timeouts
  function setAlarm(kind, min) {
    if (N && N.setAlarm) return N.setAlarm(kind, min);
    clearTimeout(local[kind]);
    if (!min) { Z.save('alarm_' + kind, 0); return 0; }
    var end = Date.now() + min * 60000;
    Z.save('alarm_' + kind, end);
    local[kind] = setTimeout(function () { Z.save('alarm_' + kind, 0); window.__alarm(kind); }, min * 60000);
    return end;
  }
  function alarmEnd(kind) {
    if (N && N.getAlarm) return N.getAlarm(kind) || 0;
    var e = Z.load('alarm_' + kind, 0);
    return e > Date.now() ? e : 0;
  }
  function left(end) {
    var s = Math.max(0, Math.round((end - Date.now()) / 1000));
    return s >= 3600 ? Math.floor(s / 3600) + ':' + ('0' + Math.floor(s % 3600 / 60)).slice(-2) + ' Std'
      : s >= 600 ? Math.ceil(s / 60) + ' Min' : Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2);
  }

  // sleep timer
  var sleepStep = Z.load('sleepStep', -1);
  function renderSleep() {
    var end = alarmEnd('sleep');
    if (!end) sleepStep = -1;
    quick('sleepCard', 'moon', 'Sleep-Timer', end ? 'Aus in ' + left(end) : 'OK: 30 Min', !!end);
  }
  function stepSleep() {
    sleepStep = alarmEnd('sleep') ? sleepStep + 1 : 0;
    if (sleepStep >= SLEEP_STEPS.length) { sleepStep = -1; setAlarm('sleep', 0); Z.toast('Sleep-Timer aus'); }
    else {
      setAlarm('sleep', SLEEP_STEPS[sleepStep]);
      var lights = Z.load('sleepLights', true);
      Z.toast('Fernseher geht in ' + SLEEP_STEPS[sleepStep] + ' Min aus' + (lights ? ' – Licht auch' : ''));
    }
    Z.save('sleepStep', sleepStep);
    renderSleep();
  }

  // kitchen timer
  var timerStep = Z.load('timerStep', -1);
  function renderTimer() {
    var end = alarmEnd('timer');
    if (!end) timerStep = -1;
    quick('timerCard', 'timer', 'Timer', end ? left(end) : 'OK: 5 Min', !!end);
  }
  function stepTimer() {
    timerStep = alarmEnd('timer') ? timerStep + 1 : 0;
    if (timerStep >= TIMER_STEPS.length) { timerStep = -1; setAlarm('timer', 0); Z.toast('Timer aus'); }
    else setAlarm('timer', TIMER_STEPS[timerStep]);
    Z.save('timerStep', timerStep);
    renderTimer();
  }

  // ------------------------------------------------------------ when an alarm goes off
  var chime = null;
  function beep() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      var ctx = beep.ctx || (beep.ctx = new AC());
      [0, .18, .36].forEach(function (t, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = [880, 1175, 1568][i];
        g.gain.setValueAtTime(0, ctx.currentTime + t);
        g.gain.linearRampToValueAtTime(.18, ctx.currentTime + t + .02);
        g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + t + .5);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .55);
      });
    } catch (e) { /* no sound */ }
  }
  function stopChime() { clearInterval(chime); chime = null; }
  window.__alarm = function (kind) {
    if (kind === 'sleep') {
      sleepStep = -1; Z.save('sleepStep', -1); renderSleep();
      Z.toast('Gute Nacht');
      if (!N && Z.lightsAll && Z.load('sleepLights', true)) Z.lightsAll(false);   // on the TV the alarm itself switches them off
      setTimeout(Z.showSaver, 800);
      return;
    }
    timerStep = -1; Z.save('timerStep', -1); renderTimer();
    if (Z.state.saverOn && window.tvBack) window.tvBack();
    Z.overlay($('alarm'), stopChime);
    $('alarmOk').focus({ preventScroll: true });
    beep(); stopChime();
    var n = 0;
    chime = setInterval(function () { if (++n > 30) stopChime(); else beep(); }, 2000);
  };
  $('alarmOk').addEventListener('click', function () { Z.closeOverlay(); });
  $('alarmAgain').addEventListener('click', function () { Z.closeOverlay(); timerStep = 0; setAlarm('timer', 5); Z.save('timerStep', 0); renderTimer(); });

  // ------------------------------------------------------------ small cards
  function renderDim() { quick('dimCard', 'moon', 'Dunkler', Z.dim ? Z.dim.text() : 'Aus', Z.dim && Z.dim.level() > 0); }
  function renderSaver() { quick('saverCard', 'monitor', 'Bildschirmschoner', 'OK: jetzt an', false); }
  function renderBg() { quick('nextBgCard', 'image', 'Nächstes Bild', Z.bgFx ? Z.bgFx.name() : '', false); }

  // ------------------------------------------------------------ album: photos from a phone folder, changing by themselves
  var ALBUM_MS = 9000;
  var albumFolder = Z.load('albumFolder', ''), albumAt = 0, albumTimer = null, albumFront = 0;
  function albumList() { return Z.phone ? Z.phone.photos(albumFolder) : []; }
  function renderAlbum(step) {
    var card = $('albumCard');
    if (!card) return;
    var list = albumList();
    if (!card.querySelector('.alb-img')) {
      card.innerHTML = '<div class="alb-img"></div><div class="alb-img"></div><div class="alb-meta"><b></b><span></span></div>';
    }
    var meta = card.querySelector('.alb-meta');
    if (!list.length) {
      card.classList.add('empty');
      meta.querySelector('b').textContent = 'Album';
      meta.querySelector('span').textContent = 'Fotos vom Handy hinzufügen – Einstellungen → Hintergrund';
      return;
    }
    card.classList.remove('empty');
    albumAt = (albumAt + (step || 0) + list.length) % list.length;
    var it = list[albumAt], imgs = card.querySelectorAll('.alb-img');
    var pic = new Image();
    pic.decoding = 'async';
    pic.src = it.url;
    (pic.decode ? pic.decode() : Promise.resolve()).then(function () {
      var next = imgs[1 - albumFront], cur = imgs[albumFront];
      next.style.backgroundImage = 'url("' + it.url + '")';
      next.style.backgroundPosition = ((it.x != null ? it.x : .5) * 100) + '% ' + ((it.y != null ? it.y : .35) * 100) + '%';
      next.classList.add('on'); cur.classList.remove('on');
      albumFront = 1 - albumFront;
    }).catch(function () {});
    meta.querySelector('b').textContent = albumFolder || 'Alle Fotos';
    meta.querySelector('span').textContent = (albumAt + 1) + ' / ' + list.length;
  }
  function startAlbum() {
    clearInterval(albumTimer);
    albumTimer = setInterval(function () {
      var c = $('albumCard');
      if (Z.state.saverOn || Z.state.page !== 'start' || (c && c.classList.contains('offscreen'))) return;   // v35: not while scrolled away
      renderAlbum(1);
    }, ALBUM_MS);
  }

  // ------------------------------------------------------------ wiring
  function click(id, fn) { var e = $(id); if (e) e.addEventListener('click', fn); }
  click('sleepCard', stepSleep);
  click('timerCard', stepTimer);
  click('dimCard', function () { if (Z.dim) Z.dim.cycle(); renderDim(); });
  click('saverCard', function () { Z.showSaver(); });
  click('nextBgCard', function () { if (Z.bgNext) Z.bgNext(); });
  click('albumCard', function () { renderAlbum(1); startAlbum(); });
  Z.hooks.dim = [renderDim];

  Z.hooks.cardOptions.album = function () {
    var names = Z.phone ? Z.phone.folders() : [];
    return [{ label: 'Nächstes Foto', icon: 'moveRight', run: function () { renderAlbum(1); } }]
      .concat([''].concat(names).map(function (n) {
        return { label: (n || 'Alle Fotos') + (n === albumFolder ? ' ✓' : ''), icon: 'image', run: function () {
          albumFolder = n; albumAt = 0; Z.save('albumFolder', n); renderAlbum(0);
        } };
      }));
  };
  Z.hooks.cardOptions.nextbg = function () {
    return [{ label: 'Übergang: ' + (Z.bgFx ? Z.bgFx.name() : '') + ' → wechseln', icon: 'sparkles', run: function () { Z.bgFx.cycle(); renderBg(); Z.bgNext(); } },
      { label: 'Hintergrund-Einstellungen', icon: 'sliders', run: function () { Z.openSettings(null, 'background'); } }];
  };
  Z.hooks.cardOptions.sleep = function () {
    var on = Z.load('sleepLights', true);
    return [{ label: 'Beim Einschlafen Licht ausschalten: ' + (on ? 'an' : 'aus'), icon: 'bulb', run: function () { Z.save('sleepLights', !on); } },
      { label: 'Sleep-Timer aus', icon: 'close', run: function () { setAlarm('sleep', 0); sleepStep = -1; Z.save('sleepStep', -1); renderSleep(); } }];
  };
  Z.hooks.cardOptions.timer = function () {
    return [{ label: 'Timer aus', icon: 'close', run: function () { setAlarm('timer', 0); timerStep = -1; Z.save('timerStep', -1); renderTimer(); } }];
  };

  // for the control center
  Z.sleep = { text: function () { var e = alarmEnd('sleep'); return e ? 'Aus in ' + left(e) : 'Aus'; }, on: function () { return !!alarmEnd('sleep'); }, step: stepSleep };
  Z.kitchenTimer = { text: function () { var e = alarmEnd('timer'); return e ? left(e) : 'Aus'; }, on: function () { return !!alarmEnd('timer'); }, step: stepTimer };
  var tick = null;
  function renderAll() { renderSleep(); renderTimer(); renderDim(); renderSaver(); renderBg(); }
  if (!Z.isOverlay) Z.hooks.resume.push(function () {
    renderAll();
    renderAlbum(0);
    startAlbum();
    clearInterval(tick);
    tick = setInterval(function () { if (!Z.state.saverOn) { renderSleep(); renderTimer(); } }, 1000);
    var fired = N && N.takeAlarm ? N.takeAlarm() : '';
    if (fired) window.__alarm(fired);
  });
  Z.hooks.pause.push(function () { clearInterval(tick); clearInterval(albumTimer); tick = albumTimer = null; stopChime(); });
  ['albumCard', 'nextBgCard'].forEach(function (id) { var e = $(id); if (e) e.addEventListener('wresize', function () { if (id === 'albumCard') renderAlbum(0); }); });
  renderAll();
})();
