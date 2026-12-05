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
    if (p && !p.art) f.appendChild(row(p.ic, p.main, p.sub, p.color));
    var song = $('saverSong');                            // v35.8: with a cover the song stands on the cover itself
    if (song && p && p.art) { song.querySelector('b').textContent = p.main; song.querySelector('span:last-child').textContent = p.sub; }
    Z.replace(box, f);
    if (!artNow && p && p.art) setArt(p.art);          // the first cover right away; changes come through follow()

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
    if (!src) { layer.classList.remove('on'); if (big) big.classList.remove('on'); document.body.classList.remove('saver-art'); tintPlan(null); return; }
    var img = new Image();
    img.onload = function () {
      if (artNow !== src) return;
      var was = layer.classList.contains('on') && !softAt;   // softened: straight in, it sharpens as it comes
      if (was) {                                              // otherwise a quick cross-fade to the next cover
        layer.classList.add('swap'); if (big) big.classList.add('swap');
        setTimeout(function () { if (artNow !== src) return; put(); layer.classList.remove('swap'); if (big) big.classList.remove('swap'); }, 320);
      } else put();
    };
    img.src = src;
    function put() {
      layer.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
      layer.classList.add('on'); document.body.classList.add('saver-art');
      tintPlan(img);
      if (big) { big.style.backgroundImage = layer.style.backgroundImage; big.classList.add('on'); }   // v35.7: the cover itself, big
      if (softAt) soften(false);
    }
  }
  // v36.3: follow the music quickly (every 0.7 s). A new title shows at once and the old cover goes fully soft until
  // the new one is there; a new cover is taken once it is the same twice in a row (no flashes of placeholders);
  // a moment without any cover keeps the last one
  var pending = '', gone = 0, fastT = null, lastTitle = '', softAt = 0;
  function soften(on) {
    softAt = on ? Date.now() : 0;
    var big = $('saverCover'), layer = $('saverArt');
    if (big) big.classList.toggle('soft', on);
    if (layer) layer.classList.toggle('soft', on);
  }
  function follow() {
    if (Z.pollNowPlaying) Z.pollNowPlaying();
    var p = playing(), art = p && p.art || '', title = p ? p.main + '|' + p.sub : '';
    if (title !== lastTitle) { var changed = !!lastTitle && !!title; lastTitle = title; info(); if (changed && artNow) soften(true); }
    if (!p) { if (++gone >= 4) { setArt(''); soften(false); } return; }
    gone = 0;
    if (!art || art === artNow) {
      pending = '';
      if (softAt && Date.now() - softAt > 2600) soften(false);   // same album: the same cover again
      return;
    }
    if (art === pending || softAt) { pending = ''; setArt(art); } else pending = art;   // after a new title: take it at once
  }

  // v35.8: the plan takes on the colour of the cover (its strongest hue); the plan itself is drawn in blue (~220°)
  function tintPlan(img) {
    var s = $('saver');
    if (!s) return;
    var hue = 220, sat = '80%';
    try {
      if (img) {
        var c = document.createElement('canvas'); c.width = c.height = 24;
        var x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
        var d = x.getImageData(0, 0, 24, 24).data, bins = {}, best = null;
        for (var i = 0; i < d.length; i += 4) {
          var r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
          if (sat < .25 || mx < .2) continue;
          var h = mx === mn ? 0 : mx === r ? 60 * (((g - b) / (mx - mn)) % 6) : mx === g ? 60 * ((b - r) / (mx - mn) + 2) : 60 * ((r - g) / (mx - mn) + 4);
          h = (h + 360) % 360;
          var k = Math.round(h / 20); bins[k] = (bins[k] || 0) + sat * mx;
          if (!best || bins[k] > bins[best]) best = k;
        }
        if (best != null && bins[best] > 6) hue = best * 20;
        else sat = '12%';                                            // a grey cover: a silvery plan
      }
    } catch (e) { hue = 220; sat = '80%'; }                         // a picture from elsewhere cannot be read – stays blue
    s.style.setProperty('--holo-h', hue);
    s.style.setProperty('--holo-s', sat);
  }

  // ------------------------------------------------------------ v36.3: the flat as a turning glass model (CSS 3D)
  // Floor, rooms and walls are flat boxes placed in 3D once; one CSS animation turns the whole model, so the graphics
  // chip does all of the moving – no redrawing, perfectly smooth. Lights glow on the floor of their room.
  var holoBox = null;
  function holo(host) {
    var g = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null;
    if (!g) return function () {};
    var k = Math.min(host.clientWidth / 1500, host.clientHeight / 820) || .3, px = function (v) { return (v * k).toFixed(1) + 'px'; };
    var box = document.createElement('div'); box.className = 'holo';
    var world = document.createElement('div'); world.className = 'holo-world';
    world.style.width = px(g.w); world.style.height = px(g.h);
    var floor = document.createElement('div'); floor.className = 'holo-floor'; world.appendChild(floor);
    g.rooms.forEach(function (r) {
      var e = document.createElement('div'); e.className = 'holo-room'; e.dataset.room = r.id;
      e.style.cssText = 'left:' + px(r.x) + ';top:' + px(r.y) + ';width:' + px(r.w) + ';height:' + px(r.h);
      world.appendChild(e);
    });
    var wh = px(70);
    g.walls.forEach(function (w) {
      var dx = w[2] - w[0], dy = w[3] - w[1], len = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx) * 180 / Math.PI;
      var e = document.createElement('div'); e.className = 'holo-wall';
      e.style.width = px(len); e.style.height = wh;
      e.style.transform = 'translate(' + px(w[0]) + ',' + px(w[1]) + ') rotate(' + a.toFixed(1) + 'deg) rotateX(90deg)';
      world.appendChild(e);
    });
    g.places.forEach(function (p) {
      if (p.mode !== 'licht' || !p.light) return;
      var e = document.createElement('div'); e.className = 'holo-dot'; e.dataset.light = p.light; e.dataset.room = p.room;
      e.style.left = px(p.x); e.style.top = px(p.y);
      world.appendChild(e);
    });
    box.appendChild(world);
    host.appendChild(box);
    holoBox = box;
    holoLights();
    return function () { box.remove(); holoBox = null; };
  }
  function holoLights() {
    if (!holoBox || !Z.lights) return;
    var by = {};
    Z.lights.list().forEach(function (l) { by[l.id] = l; });
    var lit = {};
    Array.prototype.forEach.call(holoBox.querySelectorAll('.holo-dot'), function (d) {
      var l = by[d.dataset.light], on = !!(l && l.on && !l.offline);
      d.classList.toggle('on', on);
      d.style.setProperty('--c', on ? l.color : 'transparent');
      if (on && !lit[d.dataset.room]) lit[d.dataset.room] = l.color;
    });
    Array.prototype.forEach.call(holoBox.querySelectorAll('.holo-room'), function (r) {
      var c = lit[r.dataset.room];
      r.classList.toggle('lit', !!c);
      r.style.setProperty('--c', c || 'transparent');
    });
  }

  function shift() {                                      // a few pixels, slowly – kinder to the panel
    var s = $('saver');
    if (s) s.style.setProperty('--shift', Math.round(Math.random() * 28 - 14) + 'px, ' + Math.round(Math.random() * 20 - 10) + 'px');
  }

  function start() {
    var host = $('saverPlan');
    if (host && !planOff) planOff = holo(host);                // v36.3: a glass model that the graphics chip turns
    info();
    clearInterval(timer);
    timer = setInterval(function () { info(); holoLights(); }, 15000);
    clearInterval(shiftTimer);
    shiftTimer = setInterval(shift, 180000);
    clearInterval(fastT); pending = ''; gone = 0; lastTitle = '';
    fastT = setInterval(follow, 700);
  }
  function stop() {
    clearInterval(timer); clearInterval(shiftTimer); clearInterval(fastT); timer = shiftTimer = fastT = null;
    if (planOff) { planOff(); planOff = null; }
    setArt('');
  }
  Z.hooks.saver.push(function (on) { if (on) start(); else stop(); });
})();
