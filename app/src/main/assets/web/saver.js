/* TV2K – the screensaver: big clock on the left with three quiet lines (weather, next appointment, what plays),
 * the live floor plan floating on the right with one line about the flat below it. Everything moves a few pixels
 * every few minutes so nothing stands still on the panel. Built when it starts, taken away when it ends. */
(function () {
  'use strict';

  var $ = Z.$;
  var planOff = null, timer = null, shiftTimer = null;

  function row(ic, main, sub, color) {
    var r = Z.el('div', 'sv-row');
    r.dataset.ic = ic;
    r.innerHTML = '<span class="sv-ic"' + (color ? ' style="--c:' + color + '"' : '') + '>' + icon(ic) + '</span><span class="sv-txt"><b></b><span></span></span>';
    r.querySelector('b').textContent = main;
    r.querySelector('.sv-txt span').textContent = sub;
    return r;
  }

  /** v47.2: the rows must not run into the plan under them – what does not fit goes into a second column beside the first
   *  rows (owner's sketch); only if even that is too much, the least needed give way (robot, calendar, what plays). */
  var DROP = ['vacuum', 'calendar', '*'];
  function planTop() {
    var svg = $('saverPlan') && $('saverPlan').querySelector('svg'), top = Infinity;
    if (!svg) return Infinity;
    Array.prototype.forEach.call(svg.children, function (ch) {
      if (!/^(polygon|text)$/i.test(ch.tagName) && !/\bcalm\b/.test(ch.getAttribute('class') || '')) return;   // the walls, devices and labels – not the ring round it
      var r = ch.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) top = Math.min(top, r.top);
    });
    return top > 0 ? top : Infinity;
  }
  function fitInfo(box) {
    box.classList.remove('two'); box.style.gridTemplateRows = '';
    var top = planTop(), rows = Array.prototype.slice.call(box.children);
    if (!isFinite(top) || !rows.length || box.getBoundingClientRect().bottom <= top - 8) return;
    var n = rows.filter(function (r) { return r.getBoundingClientRect().bottom <= top - 8; }).length;
    if (n < 1) n = 1;
    var drop = function () {                                  // more than two columns' worth: the least needed go
      for (var i = 0; i < DROP.length && box.children.length > 2 * n; i++) {
        var k = DROP[i];
        Array.prototype.slice.call(box.children).reverse().forEach(function (r) {
          if (box.children.length <= 2 * n) return;
          var ic = r.dataset.ic;
          if (k === '*' ? !/^(wind|thermometer|vacuum|calendar)$/.test(ic) : ic === k) r.remove();
        });
      }
    };
    drop();
    box.classList.add('two');
    box.style.gridTemplateRows = 'repeat(' + n + ', auto)';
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
    // v48.4: Home's "Lüften" mode (e.g. a HomePod automation: humidity over 60 %)
    if (Z.houseMode && Z.houseMode('air')) f.appendChild(row('wind', 'Bitte lüften', 'Luftfeuchte hoch – laut Apple Home', '#7fd8e8'));
    // v44.8: this TV's room – its temperature from the radiator thermostat, and whether it heats now
    var here = Z.state && /schlaf|bed/i.test(Z.state.room || '') ? 'bed' : 'living';
    var rt = Z.floorplan && Z.floorplan.roomTemps ? Z.floorplan.roomTemps()[here] : null;
    if (rt) f.appendChild(row('thermometer', String(rt.temp).replace('.', ',') + ' °C im ' + (here === 'bed' ? 'Schlafzimmer' : 'Wohnzimmer'),
      rt.off ? 'Heizung aus' : (rt.heating ? 'Heizt · ' : '') + 'Ziel ' + String(rt.target).replace('.', ',') + ' °C', rt.heating ? '#ff9a5c' : null));
    // v47.1: the air – the purifier's air quality and what it does (the Eleva in the living room)
    var pl = Z.purifier ? Z.purifier.list() : [], pu = pl.filter(function (x) { return !x.offline; })[0];
    if (pu) {
      var aq = pu.air ? pu.air.split(' · ') : [];
      f.appendChild(row('wind', aq[0] ? 'Luft ' + aq[0] + (aq[1] ? ' · ' + aq[1].replace('PM2.5 ', 'PM2.5 ') : '') : 'Luftreiniger',
        'Luftreiniger ' + (pu.on ? (pu.mode || 'an') : 'aus') + (pu.filter != null && pu.filter <= 15 ? ' · Filter ' + pu.filter + ' %' : ''), pu.on ? '#7fd8e8' : null));
    }
    var c = Z.calendarNext && Z.calendarNext();
    if (c) f.appendChild(row('calendar', c.title, c.when, c.color));
    var rb = Z.robot && Z.robot.status();                  // v37: the robot vacuum, while it works or needs help
    if (rb && rb.configured && (rb.error || rb.state === 6)) f.appendChild(row('vacuum', rb.name, rb.text + (rb.detail ? ' · ' + rb.detail : '')));
    var p = playing();
    if (p && !p.art) f.appendChild(row(p.ic, p.main, p.sub, p.color));
    var song = $('saverSong');                            // v35.8: with a cover the song stands on the cover itself
    if (song && p && p.art) { song.querySelector('b').textContent = p.main; song.querySelector('span:last-child').textContent = p.sub; }
    Z.replace(box, f);
    fitInfo(box);                                         // v47.1: never into the plan below
    if (!artNow && p && p.art) setArt(p.art);          // the first cover right away; changes come through follow()

    // one line under the plan: lights, music, Xbox
    var parts = [], lights = Z.lights ? Z.lights.list() : [], on = lights.filter(function (l) { return l.on; }).length;
    parts.push(on ? (on === 1 ? '1 Licht an' : on + ' Lichter an') : 'Alle Lichter aus');
    var sb = Z.soundbar && Z.soundbar.status && Z.soundbar.status().devices[0];
    if (sb && sb.on && !sb.offline) parts.push('Soundbar an');
    var x = Z.xbox && Z.xbox.status();
    if (x && (x.on || x.onTv)) parts.push('Xbox an');
    var hr = Z.floorplan && Z.floorplan.roomTemps ? Z.floorplan.roomTemps() : {}, hn = Object.keys(hr).filter(function (k) { return hr[k].heating; }).length;   // v44.8
    if (hn) parts.push(hn === 1 ? 'Heizung läuft in 1 Raum' : 'Heizung läuft in ' + hn + ' Räumen');
    var cap = $('saverPlanCap');
    var rs = Z.robot && Z.robot.status();                // v40.1: the robot first while it cleans
    if (rs && rs.cleaning) parts = [rs.name + ' putzt' + (Z.plan_robotRoom && Z.plan_robotRoom() ? ' · ' + Z.plan_robotRoom() : ''), rs.detail || '', rs.battery != null ? rs.battery + ' %' : ''].filter(Boolean);
    if (cap) cap.textContent = (rs && rs.cleaning ? '' : 'Wohnung · ') + parts.join(' · ');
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
    var f = '';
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
        if (best != null && bins[best] > 6) f = 'hue-rotate(' + Math.round(best * 20 - 220) + 'deg) saturate(1.15)';
        else f = 'saturate(.35) brightness(1.1)';                     // a grey cover: a silvery plan
      }
    } catch (e) { f = ''; }                                         // a picture from elsewhere cannot be read – stays blue
    s.style.setProperty('--plan-filter', f || 'none');
    if (Z.glassPlan) Z.glassPlan.tint(s, img ? Z.glassPlan.colourOf(img) : null);   // v38.1: the glass takes the cover's colour
    if (Z.plan && Z.glassPlan) Z.plan.tint(img ? Z.glassPlan.colourOf(img) : null);     // v40: and the one plan's light
  }

  function shift() {                                      // a few pixels, slowly – kinder to the panel
    var s = $('saver');
    if (s) s.style.setProperty('--shift', Math.round(Math.random() * 28 - 14) + 'px, ' + Math.round(Math.random() * 20 - 10) + 'px');
  }

  function start() {
    var host = $('saverPlan');
    // v38.1: the glass plan (like the Wohnung page), turning slowly (sparsam: still); the old drawn plan only as fallback
    if (host && !planOff) planOff = Z.plan ? Z.plan.spin(host, Z.lite) : Z.glassPlan ? Z.glassPlan.spin(host, Z.lite) : Z.floorplan ? (Z.lite ? Z.floorplan.miniInto(host) : Z.floorplan.spinInto(host)) : null;
    info();
    if (Z.floorplan && Z.floorplan.update) Z.floorplan.update();
    clearInterval(timer);
    timer = setInterval(function () { info(); robotBig(); if (Z.floorplan && Z.floorplan.update) Z.floorplan.update(); }, 15000);
    robotBig();
    clearInterval(shiftTimer);
    shiftTimer = setInterval(shift, 180000);
    clearInterval(fastT); pending = ''; gone = 0; lastTitle = '';
    fastT = setInterval(follow, 700);
  }
  /** v40.1: while the robot cleans the plan is bigger (same place, bottom left) and shows it pulsing. */
  function robotBig() {
    var on = !!(Z.robot && Z.robot.status().cleaning);
    if (document.body.classList.contains('sv-robot') !== on) { document.body.classList.toggle('sv-robot', on); info(); }
  }
  Z.hooks.robot = Z.hooks.robot || [];
  Z.hooks.robot.push(function () { if ($('saver') && !$('saver').hidden) robotBig(); });
  function stop() {
    document.body.classList.remove('sv-robot');
    clearInterval(timer); clearInterval(shiftTimer); clearInterval(fastT); timer = shiftTimer = fastT = null;
    if (planOff) { planOff(); planOff = null; }
    setArt('');
  }
  Z.hooks.saver.push(function (on) { if (on) start(); else stop(); });
})();
