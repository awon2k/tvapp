/* TV2K – the screensaver: big clock on the left with three quiet lines (weather, next appointment, what plays),
 * the live floor plan floating on the right with one line about the flat below it. Everything moves a few pixels
 * every few minutes so nothing stands still on the panel. Built when it starts, taken away when it ends. */
(function () {
  'use strict';

  var $ = Z.$;
  var planOff = null, timer = null, shiftTimer = null;

  function row(ic, main, sub, color) {
    var r = Z.el('div', 'sv-row');
    r.innerHTML = '<span class="sv-ic"' + (color ? ' style="--c:' + color + '"' : '') + '>' + icon(ic) + '</span><span class="sv-txt"><b></b><span></span></span>';
    r.querySelector('b').textContent = main;
    r.querySelector('.sv-txt span').textContent = sub;
    return r;
  }

  /** What plays right now – this TV, Sonos, the Xbox on the Hisense – the first that has something. */
  function playing() {
    var tv = Z.tvMedia && Z.tvMedia.get();
    if (tv && tv.title && tv.playing) return { ic: 'tv', main: tv.title, sub: (tv.app || 'Fernseher') + (tv.artist ? ' · ' + tv.artist : ''), art: tv.art || '' };
    var sp = Z.sonosMain && Z.sonosMain();
    if (sp && sp.playing) return { ic: 'music', main: sp.track || sp.title || 'Musik', sub: (sp.artist ? sp.artist + ' · ' : '') + 'Sonos · ' + sp.name, art: sp.art || '' };
    var x = Z.xbox && Z.xbox.status();
    if (x && x.onTv) return { ic: 'gamepad', main: x.name || 'Xbox', sub: 'Läuft am Fernseher', color: '#5ee07a' };
    return null;
  }

  function info() {
    var box = $('saverInfo');
    if (!box) return;
    var f = document.createDocumentFragment();
    var wx = $('saverWeather');                           // v35.5: the full weather (now, hours, days)
    if (wx) { var wh = Z.weatherSaver ? Z.weatherSaver() : ''; if (wx.dataset.sig !== wh) { wx.dataset.sig = wh; wx.innerHTML = wh; } }
    var c = Z.calendarNext && Z.calendarNext();
    if (c) f.appendChild(row('calendar', c.title, c.when, c.color));
    var p = playing();
    if (p) {
      var r = row(p.ic, p.main, p.sub, p.color);
      f.appendChild(r);
    }
    Z.replace(box, f);
    setArt(p && p.art);

    // one line under the plan: lights, music, Xbox
    var parts = [], lights = Z.lights ? Z.lights.list() : [], on = lights.filter(function (l) { return l.on; }).length;
    parts.push(on ? (on === 1 ? '1 Licht an' : on + ' Lichter an') : 'Alle Lichter aus');
    var sb = Z.soundbar && Z.soundbar.status && Z.soundbar.status().devices[0];
    if (sb && sb.on && !sb.offline) parts.push('Soundbar an');
    var x = Z.xbox && Z.xbox.status();
    if (x && (x.on || x.onTv)) parts.push('Xbox an');
    var cap = $('saverPlanCap');
    if (cap) cap.textContent = 'Wohnung · ' + parts.join(' · ');
  }

  // v35.5: music playing (Spotify on this TV or Sonos): its cover, blown up and softened, is the background
  var artNow = '';
  function setArt(src) {
    src = src || '';
    if (src === artNow) return;
    artNow = src;
    var layer = $('saverArt');
    if (!layer) return;
    var big = $('saverCover');
    if (!src) { layer.classList.remove('on'); if (big) big.classList.remove('on'); document.body.classList.remove('saver-art'); return; }
    var img = new Image();
    img.onload = function () {
      if (artNow !== src) return;
      layer.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
      layer.classList.add('on'); document.body.classList.add('saver-art');
      if (big) { big.style.backgroundImage = layer.style.backgroundImage; big.classList.add('on'); }   // v35.7: the cover itself, big
    };
    img.src = src;
  }

  function shift() {                                      // a few pixels, slowly – kinder to the panel
    var s = $('saver');
    if (s) s.style.setProperty('--shift', Math.round(Math.random() * 28 - 14) + 'px, ' + Math.round(Math.random() * 20 - 10) + 'px');
  }

  function start() {
    var host = $('saverPlan');
    if (host && Z.floorplan && Z.floorplan.miniInto && !planOff) planOff = Z.floorplan.miniInto(host);
    info();
    if (Z.floorplan && Z.floorplan.update) Z.floorplan.update();
    clearInterval(timer);
    timer = setInterval(function () { info(); if (Z.floorplan && Z.floorplan.update) Z.floorplan.update(); }, 15000);
    clearInterval(shiftTimer);
    shiftTimer = setInterval(shift, 180000);
  }
  function stop() {
    clearInterval(timer); clearInterval(shiftTimer); timer = shiftTimer = null;
    if (planOff) { planOff(); planOff = null; }
    setArt('');
  }
  Z.hooks.saver.push(function (on) { if (on) start(); else stop(); });
})();
