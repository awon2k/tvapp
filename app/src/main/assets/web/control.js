/* Zuhause – control center (like iOS): ▲ from the top bar drops it down, Back closes it.
 * Lights, sound of any room (this TV or a speaker/TV elsewhere), music, screen dimming,
 * screensaver, next background, settings. Built fresh each time it opens – nothing runs while closed. */
(function () {
  'use strict';

  var $ = Z.$;
  var DIM = [0, .35, .6, .8];
  var dim = 0;

  function tile(key, cls, html, run) {
    var b = Z.el('button', 'cc-tile focusable ' + (cls || ''));
    b.dataset.key = 'cc:' + key;
    b.innerHTML = html;
    if (run) b.addEventListener('click', run);
    return b;
  }
  function refreshSoon(ms) { setTimeout(function () { if (!$('control').hidden) Z.keepFocus(render); }, ms || 600); }
  function section(title, cls) {
    var box = Z.el('div', 'cc-section wide ' + (cls || ''));
    if (title) box.appendChild(Z.el('div', 'cc-head', title));
    return box;
  }
  function render() {
    var grid = document.createDocumentFragment();
    var over = Z.isOverlay;

    // what is playing: on this TV (Netflix, Spotify …) and on Sonos
    var tv = Z.tvMedia && Z.tvMedia.get(), sp = Z.sonosMain && Z.sonosMain();
    if ((tv && tv.title) || sp) {
      var play = section('', 'cc-players');
      if (tv && tv.title) play.appendChild(player('tv', tv.app, tv.title + (tv.artist ? ' · ' + tv.artist : ''), tv.playing, tv.art,
        function () { Z.tvMedia.action('previous'); refreshSoon(); }, function () { Z.tvMedia.action('toggle'); refreshSoon(); }, function () { Z.tvMedia.action('next'); refreshSoon(); }));
      if (sp) play.appendChild(player('sonos', 'Sonos · ' + sp.name, sp.title || (sp.playing ? 'Läuft' : 'Pausiert'), sp.playing, '',
        sp.prev || null, function () { sp.toggle(); refreshSoon(800); }, function () { sp.next(); refreshSoon(800); }));
      grid.appendChild(play);
    }

    // sound: which device, level, − + mute
    if (Z.audio) {
      var lv = Z.audio.level(), sources = Z.audio.sources(), cur = Z.audio.current();
      var box = Z.el('div', 'cc-sound wide');
      box.innerHTML = '<div class="cc-sound-head"><span class="cc-ic">' + icon(lv.muted ? 'volumeOff' : 'volume') + '</span>' +
        '<span class="cc-txt"><b>' + (lv.volume != null && !lv.muted ? lv.volume : lv.muted ? 'Stumm' : '–') + '</b><span>' + lv.name + '</span></span></div>' +
        '<div class="cc-level"><i style="width:' + (lv.volume != null && !lv.muted ? Math.max(2, lv.volume) : 0) + '%"></i></div>';
      var row = Z.el('div', 'cc-row');
      row.appendChild(tile('vol-', 'mini', icon('minus'), function () { Z.audio.change(-1); refreshSoon(400); }));
      row.appendChild(tile('vol+', 'mini', icon('plus'), function () { Z.audio.change(1); refreshSoon(400); }));
      row.appendChild(tile('mute', 'mini' + (lv.muted ? ' warn' : ''), icon(lv.muted ? 'volumeOff' : 'volume'), function () { Z.audio.mute(); refreshSoon(400); }));
      if (sources.length > 1) {
        var i = sources.map(function (s) { return s.id; }).indexOf(cur);
        row.appendChild(tile('src', 'mini src', '<span>' + (sources[(i + 1) % sources.length].name) + ' ›</span>', function () {
          Z.audio.select(sources[(i + 1) % sources.length].id); refreshSoon(500);
        }));
      }
      box.appendChild(row);
      grid.appendChild(box);
    }

    // lights: every light on its own (OK switches, hold OK: ▲▼ dims), moods, all on/off
    var lights = Z.lights ? Z.lights.list() : [];
    if (lights.length) {
      var on = lights.filter(function (l) { return l.on; }).length;
      var ls = section('Licht · ' + (on ? on + ' an' : 'alle aus'), 'cc-lights');
      var lg = Z.el('div', 'cc-lgrid');
      lights.forEach(function (l) {
        var b = tile('l:' + l.id, 'cc-light' + (l.on ? ' active' : '') + (l.offline ? ' off' : ''),
          '<span class="cc-ic"' + (l.on ? ' style="background:' + l.color + ';color:#121420;box-shadow:0 0 1rem ' + l.color + '"' : '') + '>' + icon(l.icon) + '</span>' +
          '<span class="cc-txt"><b></b><span>' + (l.offline ? 'Nicht erreichbar' : l.on ? 'An' + (l.b != null ? ' · ' + l.b + ' %' : '') : 'Aus') + '</span></span>',
          function () { Z.lights.toggle(l.id); refreshSoon(300); });
        b.querySelector('b').textContent = l.name;
        if (!l.offline) {
          b.dataset.hold = '1';
          b.addEventListener('hold', function () {
            Z.toast('▲▼ dimmen · OK fertig');
            Z.state.capture = function (k) {
              if (k === 'up' || k === 'down') { Z.lights.dim(l.id, k === 'up' ? 1 : -1); refreshSoon(150); return true; }
              Z.state.capture = null; return k === 'enter' || k === 'back';
            };
          });
        }
        lg.appendChild(b);
      });
      lg.appendChild(tile('lights', 'cc-light' + (on ? '' : ' active'), '<span class="cc-ic">' + icon('power') + '</span><span class="cc-txt"><b>' + (on ? 'Alle aus' : 'Alle an') + '</b><span>' + lights.length + ' Lichter</span></span>',
        function () { Z.lightsAll(!on); refreshSoon(800); }));
      ls.appendChild(lg);
      var moods = Z.lights.moods();
      if (moods.length) {
        var mr = Z.el('div', 'cc-moods');
        moods.forEach(function (m) {
          var b = tile('m:' + m.id, 'cc-mood' + (m.active ? ' active' : ''), icon(m.icon) + '<span>' + m.name + '</span>', function () { Z.lights.applyMood(m.id); refreshSoon(900); });
          mr.appendChild(b);
        });
        ls.appendChild(mr);
      }
      grid.appendChild(ls);
    }

    // timers
    if (Z.sleep) grid.appendChild(tile('sleep', Z.sleep.on() ? 'active' : '', '<span class="cc-ic">' + icon('moon') + '</span><span class="cc-txt"><b>Sleep-Timer</b><span>' + Z.sleep.text() + ' · OK: +30 Min</span></span>',
      function () { Z.sleep.step(); Z.keepFocus(render); }));
    if (Z.kitchenTimer) grid.appendChild(tile('timer', Z.kitchenTimer.on() ? 'active' : '', '<span class="cc-ic">' + icon('timer') + '</span><span class="cc-txt"><b>Timer</b><span>' + Z.kitchenTimer.text() + '</span></span>',
      function () { Z.kitchenTimer.step(); Z.keepFocus(render); }));

    if (!over) {
      // screen dimming – handy in bed (inside Zuhause)
      grid.appendChild(tile('dim', dim ? 'active' : '',
        '<span class="cc-ic">' + icon('moon') + '</span><span class="cc-txt"><b>Dunkler</b><span>' + (dim ? Math.round(DIM[dim] * 100) + ' % abgedunkelt' : 'Aus') + '</span></span>',
        function () { Z.dim.cycle(); Z.keepFocus(render); }));
      grid.appendChild(tile('saver', '', '<span class="cc-ic">' + icon('monitor') + '</span><span class="cc-txt"><b>Bildschirmschoner</b><span>Jetzt starten</span></span>',
        function () { Z.closeOverlay(); setTimeout(Z.showSaver, 150); }));
      if (Z.bgNext) grid.appendChild(tile('bg', '', '<span class="cc-ic">' + icon('image') + '</span><span class="cc-txt"><b>Hintergrund</b><span>Nächstes Bild</span></span>', function () { Z.bgNext(); }));
    } else {
      grid.appendChild(tile('home', '', '<span class="cc-ic">' + icon('home') + '</span><span class="cc-txt"><b>Zuhause</b><span>Start-Seite öffnen</span></span>',
        function () { if (window.Android && Android.openZuhause) Android.openZuhause(''); }));
    }
    grid.appendChild(tile('settings', '', '<span class="cc-ic">' + icon('settings') + '</span><span class="cc-txt"><b>Einstellungen</b><span>Alles einrichten</span></span>',
      function () { if (over && window.Android && Android.openZuhause) Android.openZuhause('settings'); else { Z.closeOverlay(); Z.openSettings(); } }));
    Z.replace($('controlGrid'), grid);
  }
  function player(key, src, title, playing, art, prev, toggle, next) {
    var box = Z.el('div', 'cc-player');
    box.innerHTML = '<span class="cc-art">' + (art ? '<img alt="" src="' + String(art).replace(/"/g, '&quot;') + '">' : icon('music')) + '</span>' +
      '<span class="cc-txt"><span class="cc-src"></span><b></b></span>';
    box.querySelector('.cc-src').textContent = src;
    box.querySelector('b').textContent = title;
    var img = box.querySelector('img'); if (img) img.onerror = function () { img.remove(); };
    var ctr = Z.el('div', 'cc-row');
    if (prev) ctr.appendChild(tile(key + ':prev', 'mini', icon('prev'), prev));
    ctr.appendChild(tile(key + ':toggle', 'mini play', icon(playing ? 'pause' : 'play'), toggle));
    if (next) ctr.appendChild(tile(key + ':next', 'mini', icon('next'), next));
    box.appendChild(ctr);
    return box;
  }
  function applyDim() {
    $('dimmer').hidden = !dim;
    $('dimmer').style.opacity = DIM[dim];
  }

  /** Shared with the "Dunkler" card on the start page. */
  Z.dim = {
    level: function () { return dim; },
    text: function () { return dim ? Math.round(DIM[dim] * 100) + ' % dunkler' : 'Aus'; },
    cycle: function () { dim = (dim + 1) % DIM.length; applyDim(); if (Z.hooks.dim) Z.hooks.dim.forEach(function (f) { f(); }); }
  };
  Z.openControl = function () {
    render();
    document.body.classList.add('cc-open');
    Z.overlay($('control'), function () { Z.state.capture = null; document.body.classList.remove('cc-open'); if (Z.isOverlay && window.Android && Android.finishOverlay) Android.finishOverlay(); });
    if (Z.audio) Z.audio.refresh().then(function () { if (!$('control').hidden) Z.keepFocus(render); });
  };
})();
