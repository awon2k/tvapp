/* TV2K – weather for Berlin-Kreuzberg (Open-Meteo, free, no account) and the weather
 * effect in the background: sun glow, drifting clouds, rain, snow, fog, thunder or stars.
 * The effect runs on a small canvas at ~30 fps and stops while another app is in front. */
(function () {
  'use strict';

  var $ = Z.$;
  var PLACE = { name: 'Kreuzberg', lat: 52.4986, lon: 13.4030 };   // 10965 Kreuzberg
  var REFRESH_MS = 30 * 60 * 1000;
  var API_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + PLACE.lat + '&longitude=' + PLACE.lon +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_direction_10m,relative_humidity_2m' +
    '&hourly=temperature_2m,weather_code,is_day,precipitation_probability' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max' +
    '&timezone=Europe%2FBerlin&forecast_days=8';
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var DEMO_FX = (/[?&]fx=(\w+)/.exec(location.search) || [])[1];

  var data = Z.load('weatherCache', null);
  var timer = null;

  // WMO weather codes → text, icon, background effect
  function describe(code, day) {
    var c = +code;
    if (c === 0) return { text: day ? 'Sonnig' : 'Klar', icon: day ? 'sun' : 'moon', fx: day ? 'sun' : 'stars' };
    if (c === 1) return { text: day ? 'Überwiegend sonnig' : 'Überwiegend klar', icon: day ? 'cloudSun' : 'cloudMoon', fx: day ? 'sun' : 'stars' };
    if (c === 2) return { text: 'Teilweise bewölkt', icon: day ? 'cloudSun' : 'cloudMoon', fx: 'clouds' };
    if (c === 3) return { text: 'Bedeckt', icon: 'cloud', fx: 'overcast' };
    if (c === 45 || c === 48) return { text: 'Nebel', icon: 'fog', fx: 'fog' };
    if (c === 56 || c === 57) return { text: 'Gefrierender Niesel', icon: 'drizzle', fx: 'drizzle', ice: true };
    if (c >= 51 && c <= 57) return { text: 'Nieselregen', icon: 'drizzle', fx: 'drizzle' };
    if (c === 61 || c === 80) return { text: 'Leichter Regen', icon: 'rain', fx: 'drizzle' };
    if (c === 66 || c === 67) return { text: 'Gefrierender Regen', icon: 'rain', fx: c === 67 ? 'heavy' : 'rain', ice: true };
    if (c === 63 || c === 81) return { text: 'Regen', icon: 'rain', fx: 'rain' };
    if (c === 65 || c === 82 || c === 67) return { text: 'Starker Regen', icon: 'rain', fx: 'heavy' };
    if (c >= 71 && c <= 77 || c === 85 || c === 86) return { text: c === 75 || c === 86 ? 'Starker Schneefall' : 'Schnee', icon: 'snow', fx: 'snow' };
    if (c >= 95) return { text: c > 95 ? 'Gewitter mit Hagel' : 'Gewitter', icon: 'storm', fx: c > 95 ? 'hail' : 'storm' };
    return { text: '–', icon: 'cloud', fx: 'overcast' };
  }

  // ------------------------------------------------------------ data
  function load() {
    var p = DEMO ? Promise.resolve(demoData()) : Z.http('GET', API_URL, {}, null).then(function (r) {
      if (r.status >= 400 || !r.json) throw new Error('Wetter ' + r.status);
      return r.json;
    });
    return p.then(function (json) {
      data = json;
      Z.save('weatherCache', json);
      render();
    }).catch(function () { render(); });
  }

  // ------------------------------------------------------------ card
  var WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  /** iOS-style: hour, icon, temperature – the next hours side by side. */
  function hoursRow(start, count) {
    var h = data.hourly, html = '<div class="wx-hours">';
    for (var i = start; i < Math.min(start + count, h.time.length); i++) {
      var d = describe(h.weather_code[i], h.is_day[i]);
      var p = h.precipitation_probability ? h.precipitation_probability[i] : null;
      html += '<div class="wx-hour"><span class="wx-h">' + (i === start ? 'Jetzt' : new Date(h.time[i]).getHours()) + '</span>' +
        icon(d.icon, 'wx-small') + '<span class="wx-rain">' + (p != null && p >= 30 ? p + ' %' : '') + '</span>' +
        '<span class="wx-t">' + Math.round(h.temperature_2m[i]) + '°</span></div>';
    }
    return html + '</div>';
  }
  /** iOS-style week: day, icon, chance of rain, low, range bar, high. */
  function weekList() {
    var d = data.daily;
    if (!d.weather_code) return '';
    var lo = Math.min.apply(null, d.temperature_2m_min), hi = Math.max.apply(null, d.temperature_2m_max), span = (hi - lo) || 1;
    var now = Math.round(data.current.temperature_2m), html = '<div class="wx-week">';
    for (var i = 0; i < Math.min(7, d.time.length); i++) {
      var w = describe(d.weather_code[i], 1);
      var a = (d.temperature_2m_min[i] - lo) / span * 100, b = (d.temperature_2m_max[i] - lo) / span * 100;
      var p = d.precipitation_probability_max ? d.precipitation_probability_max[i] : 0;
      html += '<div class="wx-day"><span class="wx-dn">' + (i === 0 ? 'Heute' : WD[new Date(d.time[i]).getDay()]) + '</span>' +
        '<span class="wx-di">' + icon(w.icon, 'wx-small') + '<span class="wx-rain">' + (p >= 30 ? p + ' %' : '') + '</span></span>' +
        '<span class="wx-lo">' + Math.round(d.temperature_2m_min[i]) + '°</span>' +
        '<span class="wx-range-bar"><i style="left:' + a.toFixed(1) + '%;right:' + (100 - b).toFixed(1) + '%"></i>' +
        (i === 0 ? '<b style="left:' + Math.max(0, Math.min(100, (now - lo) / span * 100)).toFixed(1) + '%"></b>' : '') + '</span>' +
        '<span class="wx-hi">' + Math.round(d.temperature_2m_max[i]) + '°</span></div>';
    }
    return html + '</div>';
  }
  /** Days side by side (for the medium card): weekday, icon, high / low. */
  function daysRow(count) {
    var d = data.daily, html = '<div class="wx-hours wx-days">';
    if (!d.weather_code) return '';
    for (var i = 0; i < Math.min(count, d.time.length); i++) {
      var w = describe(d.weather_code[i], 1);
      var p = d.precipitation_probability_max ? d.precipitation_probability_max[i] : 0;
      html += '<div class="wx-hour"><span class="wx-h">' + (i === 0 ? 'Heute' : WD[new Date(d.time[i]).getDay()]) + '</span>' +
        icon(w.icon, 'wx-small') + '<span class="wx-rain">' + (p >= 30 ? p + ' %' : '') + '</span>' +
        '<span class="wx-t">' + Math.round(d.temperature_2m_max[i]) + '°<small>' + Math.round(d.temperature_2m_min[i]) + '°</small></span></div>';
    }
    return html + '</div>';
  }
  /** Hour by hour as a list (tall card): time, icon, chance of rain, temperature on a bar. */
  function hourList(start, count) {
    var h = data.hourly, end = Math.min(start + count, h.time.length), t = h.temperature_2m.slice(start, end);
    var lo = Math.min.apply(null, t), hi = Math.max.apply(null, t), span = (hi - lo) || 1, html = '<div class="wx-week wx-hourlist">';
    for (var i = start; i < end; i++) {
      var d = describe(h.weather_code[i], h.is_day[i]);
      var p = h.precipitation_probability ? h.precipitation_probability[i] : 0;
      var at = (h.temperature_2m[i] - lo) / span * 100;
      html += '<div class="wx-day"><span class="wx-dn">' + (i === start ? 'Jetzt' : new Date(h.time[i]).getHours() + ' Uhr') + '</span>' +
        '<span class="wx-di">' + icon(d.icon, 'wx-small') + '<span class="wx-rain">' + (p >= 30 ? p + ' %' : '') + '</span></span>' +
        '<span></span><span class="wx-range-bar"><b style="left:' + at.toFixed(1) + '%"></b></span>' +
        '<span class="wx-hi">' + Math.round(h.temperature_2m[i]) + '°</span></div>';
    }
    return html + '</div>';
  }
  var view = Z.load('weatherView', 'hours');                  // hours | days – OK on the card switches
  function toggleView() { view = view === 'hours' ? 'days' : 'hours'; Z.save('weatherView', view); render(); }

  function render() {
    var card = $('weatherCard');
    if (!data || !data.current) {
      card.innerHTML = '<div class="wx-empty">' + icon('cloudSun', 'wx-icon') + '<span>Wetter wird geladen …</span></div>';
      setFx(null);
      return;
    }
    var cur = data.current;
    var d = describe(cur.weather_code, cur.is_day);
    var hi = Math.round(data.daily.temperature_2m_max[0]), lo = Math.round(data.daily.temperature_2m_min[0]);
    var now = new Date(), times = data.hourly.time, start = 0;
    for (var i = 0; i < times.length; i++) { if (new Date(times[i]) > now) { start = Math.max(0, i - 1); break; } }
    var prob = data.hourly.precipitation_probability || [], rainAt = -1;
    for (var h = start; h < Math.min(start + 12, times.length); h++) if (rainAt < 0 && (prob[h] || 0) >= 60) rainAt = h;
    var wet = /rain|drizzle|heavy|storm|snow/.test(d.fx);
    var sub = d.text, warn = false;
    if (!wet && rainAt > start) {
      var snowy = data.hourly.weather_code[rainAt] >= 71 && data.hourly.weather_code[rainAt] <= 86;
      sub = (snowy ? 'Schnee' : 'Regen') + ' ab ' + new Date(times[rainAt]).getHours() + ' Uhr';
      warn = true;
    }
    var size = card.dataset.size || 'M';
    var rows = +card.dataset.rows || { S: 1, M: 2, L: 4 }[size], cols = +card.dataset.cols || 3;
    var hours = view === 'hours', n = cols >= 5 ? 8 : cols >= 4 ? 6 : 5;
    var main = '<div class="wx-main"><span class="wx-temp">' + Math.round(cur.temperature_2m) + '</span><span class="wx-unit">°C</span>' +
      '<span class="wx-range">H ' + hi + '° · T ' + lo + '°<br>gefühlt ' + Math.round(cur.apparent_temperature) + '°</span></div>';
    var head = '<div class="wx-head"><div class="wx-name"><div class="wx-place">' + PLACE.name + '</div>' +
        '<div class="wx-sub' + (warn ? ' warn' : '') + '">' + icon(d.icon, 'wx-now') + sub + '</div></div>' +
      '<div class="cal-switch wx-switch" aria-hidden="true"><span' + (hours ? ' class="on"' : '') + '>STUNDEN</span><span' + (hours ? '' : ' class="on"') + '>TAGE</span></div></div>';
    var body;
    if (rows <= 1) body = main + (hours ? hoursRow(start, cols >= 4 ? 5 : 4) : daysRow(cols >= 4 ? 5 : 4));
    else if (rows < 4) body = head + main + (hours ? hoursRow(start, n) : daysRow(n));
    else body = head + main + (hours ? hourList(start, 9 + (rows - 4) * 3) : hoursRow(start, n) + weekList());
    card.dataset.view = view;
    card.classList.toggle('wx-compact', rows <= 1);
    card.innerHTML = body;
    card.setAttribute('aria-label', 'Wetter ' + PLACE.name + ': ' + Math.round(cur.temperature_2m) + ' Grad, ' + sub);
    var frost = !!(Z.state.weatherFx && (d.ice || cur.temperature_2m <= 0 || /[?&]frost\b/.test(location.search)));
    var windy = !Z.lite && !!(Z.state.weatherFx && (cur.wind_speed_10m >= 30 || /[?&]wind\b/.test(location.search)));
    document.body.classList.toggle('frosty', frost);
    setExtras(frost, windy);
    setFx(DEMO_FX || d.fx);
  }

  // ------------------------------------------------------------ background effect
  var canvas = $('weatherFx');
  var ctx = canvas.getContext('2d');
  var W = canvas.width, H = canvas.height;
  var fx = null, parts = [], raf = null, frame = 0, flash = 0, nextFlash = 0;

  // v36: frost (ice crystals glinting at the edges) and wind (streaks) on top of whatever the sky does
  var frostOn = false, windOn = false, gusts = [], frostEl = null;
  function setExtras(frost, windy) {
    if (frost !== frostOn) { frostOn = frost; if (frost) drawFrost(); }
    if (windy !== windOn) { windOn = windy; gusts = []; if (windy) for (var j = 0; j < 9; j++) gusts.push(gust(true)); }
    if (windOn && !fx) { fx = 'clear'; start(); }
  }
  /** v36.1: frost – a few fine ice crystals in the corners, drawn once as vector lines (sharp at any size, costs nothing). */
  function crystal(cx, cy, L, rot) {
    var d = '';
    for (var k = 0; k < 6; k++) {
      var a = (rot + k * 60) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      d += 'M' + cx.toFixed(1) + ' ' + cy.toFixed(1) + 'l' + (ca * L).toFixed(1) + ' ' + (sa * L).toFixed(1);
      [[.36, .28], [.58, .2], [.78, .12]].forEach(function (b) {
        var bx = cx + ca * L * b[0], by = cy + sa * L * b[0];
        [-1, 1].forEach(function (side) {
          var a2 = a + side * Math.PI / 3, l = L * b[1];
          d += 'M' + bx.toFixed(1) + ' ' + by.toFixed(1) + 'l' + (Math.cos(a2) * l).toFixed(1) + ' ' + (Math.sin(a2) * l).toFixed(1);
        });
      });
    }
    return d;
  }
  function drawFrost() {
    if (!frostEl || frostEl.firstChild) return;
    var seed = 11, rnd = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    var fine = '', bold = '';
    [[0, 0, 1], [1920, 1080, 1], [1920, 0, .6], [0, 1080, .6]].forEach(function (c) {          // the corners, two of them stronger
      var n = c[2] === 1 ? 2 : 1;
      for (var i = 0; i < n; i++) {
        var r = 30 + rnd() * 90 * c[2], ang = .2 + rnd() * (Math.PI / 2 - .4);
        var x = Math.abs(c[0] - Math.cos(ang) * r), y = Math.abs(c[1] - Math.sin(ang) * r);
        var L = (14 + rnd() * 30) * (c[2] === 1 ? 1 : .8);
        if (L > 30) bold += crystal(x, y, L, rnd() * 60); else fine += crystal(x, y, L, rnd() * 60);
      }
    });
    frostEl.innerHTML = '<svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">' +
      '<path d="' + bold + '" fill="none" stroke="rgba(236,246,255,.62)" stroke-width="1.4" stroke-linecap="round"/>' +
      '<path d="' + fine + '" fill="none" stroke="rgba(236,246,255,.45)" stroke-width="1" stroke-linecap="round"/></svg>';
  }
  function gust(initial) {
    var r = Math.random;
    return { x: initial ? r() * W : -160 - r() * 200, y: r() * H * .9, l: 60 + r() * 120, v: 9 + r() * 8, a: .05 + r() * .09 };
  }
  // ------------------------------------------------------------ v37.8: rain on the window
  // Beads sitting on the glass (drawn once), a few that appear one by one, and drops that run down in little jerks,
  // leaving a wet trail. Everything moves with CSS transforms on the graphics chip – no drawing per frame.
  var RAINY = { rain: 1, drizzle: 1, heavy: 1, storm: 1 };
  var glass = document.createElement('div'); glass.className = 'wx-glass';
  var beadCanvas = document.createElement('canvas'); beadCanvas.width = 1920; beadCanvas.height = 1080; beadCanvas.className = 'wx-beads';
  glass.appendChild(beadCanvas);
  var glassKind = null;
  function bead(g, x, y, r) {
    var ry = r * (r > 5 ? 1.18 : 1.05);
    g.fillStyle = 'rgba(0,0,0,.16)';                                        // a little shadow below
    g.beginPath(); g.ellipse(x, y + r * .35, r * 1.02, ry, 0, 0, 6.283); g.fill();
    var body = g.createRadialGradient(x, y - ry * .25, r * .1, x, y, r * 1.05);
    body.addColorStop(0, 'rgba(255,255,255,.03)');
    body.addColorStop(.7, 'rgba(210,225,255,.10)');
    body.addColorStop(1, 'rgba(225,235,255,.32)');
    g.fillStyle = body;
    g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(255,255,255,' + (r > 3 ? .38 : .25) + ')';           // light caught at the bottom edge
    g.lineWidth = Math.max(.6, r * .18);
    g.beginPath(); g.ellipse(x, y, r * .8, ry * .8, 0, .35, 2.8); g.stroke();
    g.fillStyle = 'rgba(255,255,255,' + (r > 3 ? .75 : .5) + ')';              // the glint
    g.beginPath(); g.arc(x - r * .35, y - ry * .4, Math.max(.5, r * .18), 0, 6.283); g.fill();
  }
  function drawBeads(kind) {
    var g = beadCanvas.getContext('2d'), n = { drizzle: 200, rain: 380, heavy: 540, storm: 500 }[kind] || 300, i;
    g.clearRect(0, 0, 1920, 1080);
    var seed = 7, rnd = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (i = 0; i < n; i++) {
      var t = rnd(), r = t < .7 ? .8 + rnd() * 1.6 : t < .95 ? 2.4 + rnd() * 3 : 5.5 + rnd() * 4;
      var x = rnd() * 1920, y = rnd() * 1080;
      if (r < 2.4 && Math.abs(x - 960) < 560 && Math.abs(y - 540) < 300 && rnd() < .5) continue;   // a bit clearer in the middle
      bead(g, x, y, r);
    }
  }
  function placeRunner(el) {
    el.style.left = 2 + Math.random() * 96 + '%';
    el.style.top = Math.random() * 55 + '%';
  }
  function setGlass(kind) {
    if (kind === glassKind) return;
    glassKind = kind;
    glass.querySelectorAll('.wx-run, .wx-new').forEach(function (e) { e.remove(); });
    glass.className = 'wx-glass' + (kind ? ' on' : '');
    if (!kind) return;
    drawBeads(kind);
    var runners = { drizzle: 3, rain: 6, heavy: 10, storm: 9 }[kind] || 6, fresh = { drizzle: 8, rain: 14, heavy: 22, storm: 20 }[kind] || 14, i;
    for (i = 0; i < runners; i++) {
      var run = document.createElement('i');                              // the drop; its wet trail is its ::before
      run.className = 'wx-run';
      var size = 12 + Math.random() * 10, dur = (kind === 'drizzle' ? 16 : 9) + Math.random() * 9;
      run.style.width = size + 'px'; run.style.height = size * 1.2 + 'px';
      run.style.setProperty('--d', dur + 's');
      run.style.setProperty('--dl', -Math.random() * dur + 's');
      run.style.setProperty('--tl', (8 + Math.random() * 10) + 'vh');
      placeRunner(run);
      (function (run) { run.addEventListener('animationiteration', function (e) { if (e.target === run && e.animationName === 'wxRun') placeRunner(run); }); })(run);
      glass.appendChild(run);
    }
    for (i = 0; i < fresh; i++) {                                         // new drops landing on the glass
      var b = document.createElement('i'), r = 3 + Math.random() * 7;
      b.className = 'wx-new';
      b.style.width = r + 'px'; b.style.height = r * 1.1 + 'px';
      b.style.left = Math.random() * 100 + '%'; b.style.top = Math.random() * 100 + '%';
      var d = 6 + Math.random() * 10;
      b.style.animationDuration = d + 's'; b.style.animationDelay = -Math.random() * d + 's';
      (function (b) { b.addEventListener('animationiteration', function () { b.style.left = Math.random() * 100 + '%'; b.style.top = Math.random() * 100 + '%'; }); })(b);
      glass.appendChild(b);
    }
  }
  function setFx(kind) {
    if (Z.lite) kind = null;                                   // v37.1: sparsam – no weather animation
    if (!Z.state.weatherFx) kind = null;
    canvas.className = 'weather-fx' + (kind ? ' fx-' + kind : '');
    setGlass(kind && RAINY[kind] ? kind : null);
    if (kind === fx) { if (kind) start(); return; }
    fx = kind;
    parts = [];
    var n = { hail: 90, snow: 55, stars: 70, clouds: 4, overcast: 5, fog: 6, sun: 18 }[kind] || 0;   // v37.8: rain is on the window now
    for (var i = 0; i < n; i++) parts.push(spawn(true));
    ctx.clearRect(0, 0, W, H);
    if ((kind && !(RAINY[kind] && kind !== 'storm')) || windOn) start(); else stop();   // plain rain needs no drawing at all
  }
  function spawn(initial) {
    var r = Math.random;
    switch (fx) {
      case 'hail':
        return { x: r() * W, y: initial ? r() * H : -10, v: 9 + r() * 5, s: 1.2 + r() * 1.6, a: .55 + r() * .4, b: 0 };
      case 'rain': case 'drizzle': case 'heavy': case 'storm':
        return { x: r() * W * 1.2, y: initial ? r() * H : -20, v: 7 + r() * 6, l: 8 + r() * 10, a: .15 + r() * .3 };
      case 'snow':
        return { x: r() * W, y: initial ? r() * H : -5, v: .35 + r() * .8, s: .8 + r() * 1.8, p: r() * 6.28, a: .35 + r() * .5 };
      case 'stars':
        return { x: r() * W, y: r() * H * .75, s: .4 + r() * 1.1, p: r() * 6.28, w: .01 + r() * .03 };
      case 'sun':
        return { x: r() * W, y: initial ? r() * H : H + 5, v: .08 + r() * .2, s: .6 + r() * 1.4, a: .08 + r() * .18 };
      default:   // clouds, overcast, fog: big soft blobs
        var fog = fx === 'fog';
        return { x: initial ? r() * W : -260, y: (fog ? .4 : .05) * H + r() * H * (fog ? .6 : .45), v: fog ? .04 + r() * .07 : .06 + r() * .12,
          rx: 140 + r() * 160, a: fx === 'clouds' ? .07 + r() * .06 : fog ? .07 + r() * .07 : .09 + r() * .08 };
    }
  }
  // v35: about 20 pictures a second (each step scaled to the time that passed), and none at all while the remote
  // is moving the focus or the screensaver is up – so the focus always gets the graphics chip to itself.
  var lastDraw = 0, STEP_MS = 50, tmr = 0;
  function draw(t) {
    raf = 0;
    var wait = Math.max(0, STEP_MS - ((t || 0) - lastDraw));
    var rest = Z.navBusy && Z.navBusy();
    if (rest) { wait = 200; lastDraw = 0; }
    else if (wait <= 4) { paint(lastDraw ? Math.min(3, (t - lastDraw) / 33.3) : 1); lastDraw = t; wait = STEP_MS; }
    if (!fx) return;
    tmr = setTimeout(function () { tmr = 0; raf = requestAnimationFrame(draw); }, wait);
  }
  function paint(k) {
    frame++;
    ctx.clearRect(0, 0, W, H);
    var i, p;
    if (fx === 'rain' || fx === 'drizzle' || fx === 'heavy' || fx === 'storm') {
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        ctx.strokeStyle = 'rgba(190,210,255,' + p.a + ')';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.l * .25, p.y + p.l); ctx.stroke();
        p.y += p.v * k; p.x -= p.v * .25 * k;
        if (p.y > H + 20) parts[i] = spawn(false);
      }
      if (fx === 'storm') {
        if (Date.now() > nextFlash) { flash = .35; nextFlash = Date.now() + 6000 + Math.random() * 9000; }
        if (flash > .01) { ctx.fillStyle = 'rgba(220,230,255,' + flash + ')'; ctx.fillRect(0, 0, W, H); flash *= Math.pow(.82, k); }
      }
    } else if (fx === 'hail') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.y += p.v * k; p.x -= p.v * .12 * k;
        if (p.y > H - 4 && !p.b) { p.b = 1; p.v = -p.v * .35; }            // a little bounce off the bottom
        else if (p.b) p.v += .9 * k;
        ctx.fillStyle = 'rgba(235,242,255,' + p.a + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
        if (p.y > H + 10 || (p.b && p.y > H + 2)) parts[i] = spawn(false);
      }
      if (Date.now() > nextFlash) { flash = .3; nextFlash = Date.now() + 7000 + Math.random() * 9000; }
      if (flash > .01) { ctx.fillStyle = 'rgba(220,230,255,' + flash + ')'; ctx.fillRect(0, 0, W, H); flash *= Math.pow(.82, k); }
    } else if (fx === 'snow') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.p += .02 * k; p.y += p.v * k; p.x += Math.sin(p.p) * .35 * k;
        ctx.fillStyle = 'rgba(255,255,255,' + p.a + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
        if (p.y > H + 5) parts[i] = spawn(false);
      }
    } else if (fx === 'stars') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.p += p.w * k;
        ctx.fillStyle = 'rgba(255,255,255,' + (.25 + .6 * Math.abs(Math.sin(p.p))) + ')';
        ctx.fillRect(p.x, p.y, p.s, p.s);
      }
    } else if (fx === 'sun') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.y -= p.v * k; p.x += Math.sin((p.y + i * 40) / 60) * .1 * k;
        ctx.fillStyle = 'rgba(255,220,160,' + p.a + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
        if (p.y < -5) parts[i] = spawn(false);
      }
    } else if (fx && fx !== 'clear') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.x += p.v * k;
        var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.rx);
        var c = fx === 'fog' ? '225,230,240' : '200,210,230';
        g.addColorStop(0, 'rgba(' + c + ',' + p.a + ')');
        g.addColorStop(1, 'rgba(' + c + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - p.rx, p.y - p.rx, p.rx * 2, p.rx * 2);
        if (p.x - p.rx > W) parts[i] = spawn(false);
      }
    }
    if (windOn) {                                                           // wind: long faint streaks
      ctx.lineCap = 'round'; ctx.lineWidth = 1;
      for (i = 0; i < gusts.length; i++) {
        p = gusts[i]; p.x += p.v * k;
        ctx.strokeStyle = 'rgba(230,238,255,' + p.a + ')';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + p.l * .5, p.y - 4, p.x + p.l, p.y); ctx.stroke();
        if (p.x > W + 20) gusts[i] = gust(false);
      }
    }
  }
  function start() {
    if (fx && RAINY[fx] && fx !== 'storm' && !windOn) return;          // v37.8: only the window, nothing to draw
    if (!raf && !tmr && fx && !document.hidden) { lastDraw = 0; raf = requestAnimationFrame(draw); }
  }
  function stop() { if (raf) cancelAnimationFrame(raf); clearTimeout(tmr); raf = null; tmr = 0; }

  // ------------------------------------------------------------ wiring
  // v35.5: the screensaver's weather – now, the next hours and the coming days, with wind, humidity, sun and UV
  var DIRS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  function hhmm(s) { var m = /T(\d\d:\d\d)/.exec(s || ''); return m ? m[1] : ''; }
  Z.weatherSaver = function () {
    if (!data || !data.current || !data.daily || !data.hourly) return '';
    var cur = data.current, dl = data.daily, h = data.hourly, d = describe(cur.weather_code, cur.is_day);
    var now = new Date(), start = 0;
    for (var i = 0; i < h.time.length; i++) { if (new Date(h.time[i]) > now) { start = Math.max(0, i - 1); break; } }
    var rainAt = -1, prob = h.precipitation_probability || [];
    for (var k = start + 1; k < Math.min(start + 12, h.time.length); k++) if (rainAt < 0 && (prob[k] || 0) >= 60) rainAt = k;
    var note = '';
    if (rainAt > 0 && !/rain|drizzle|heavy|storm|snow/.test(d.fx)) {
      var snowy = h.weather_code[rainAt] >= 71 && h.weather_code[rainAt] <= 86;
      note = (snowy ? 'Schnee' : 'Regen') + ' ab ' + new Date(h.time[rainAt]).getHours() + ' Uhr';
    }
    var facts = [['Gefühlt', Math.round(cur.apparent_temperature) + '°']];
    if (cur.wind_speed_10m != null) facts.push(['Wind', Math.round(cur.wind_speed_10m) + ' km/h' + (cur.wind_direction_10m != null ? ' ' + DIRS[Math.round(cur.wind_direction_10m / 45) % 8] : '')]);
    if (cur.relative_humidity_2m != null) facts.push(['Feuchte', Math.round(cur.relative_humidity_2m) + ' %']);
    if (dl.precipitation_probability_max) facts.push(['Regen heute', (dl.precipitation_probability_max[0] || 0) + ' %']);
    if (dl.sunrise && dl.sunrise[0]) facts.push(['Sonne', hhmm(dl.sunrise[0]) + ' – ' + hhmm(dl.sunset[0])]);
    if (dl.uv_index_max && dl.uv_index_max[0] != null) facts.push(['UV', Math.round(dl.uv_index_max[0])]);
    var html = '<div class="svw-now">' + icon(d.icon, 'svw-big') + '<span class="svw-t">' + Math.round(cur.temperature_2m) + '°</span>' +
      '<span class="svw-d"><b>' + d.text + '</b><span>' + PLACE.name + ' · H ' + Math.round(dl.temperature_2m_max[0]) + '° · T ' + Math.round(dl.temperature_2m_min[0]) + '°</span>' +
      (note ? '<em>' + note + '</em>' : '') + '</span></div>';
    if (Z.weatherSaver.simple) return html;   // v36: on the screensaver only the top line – the sky does the rest
    html += '<div class="svw-facts">' + facts.map(function (f) { return '<span><i>' + f[0] + '</i>' + f[1] + '</span>'; }).join('') + '</div>';
    html += '<div class="svw-hours">';
    for (var j = start; j < Math.min(start + 8, h.time.length); j++) {
      var w = describe(h.weather_code[j], h.is_day[j]), p = prob[j] || 0;
      html += '<span><i>' + (j === start ? 'Jetzt' : new Date(h.time[j]).getHours()) + '</i>' + icon(w.icon) + '<b>' + Math.round(h.temperature_2m[j]) + '°</b><small>' + (p >= 30 ? p + ' %' : '') + '</small></span>';
    }
    html += '</div><div class="svw-days">';
    for (var n = 1; n < Math.min(5, dl.time.length); n++) {
      var dd = describe(dl.weather_code[n], 1), pp = dl.precipitation_probability_max ? dl.precipitation_probability_max[n] : 0;
      html += '<span><i>' + WD[new Date(dl.time[n]).getDay()] + '</i>' + icon(dd.icon) + '<b>' + Math.round(dl.temperature_2m_max[n]) + '°<small> / ' + Math.round(dl.temperature_2m_min[n]) + '°</small></b><small>' + (pp >= 30 ? pp + ' %' : '') + '</small></span>';
    }
    return html + '</div>';
  };
  Z.weatherSaver.simple = true;
  /** For the screensaver: {temp, text, icon, hi, lo, place} or null. */
  Z.weatherNow = function () {
    if (!data || !data.current || !data.daily) return null;
    var d = describe(data.current.weather_code, data.current.is_day);
    return { temp: Math.round(data.current.temperature_2m), text: d.text, icon: d.icon, place: PLACE.name,
      hi: Math.round(data.daily.temperature_2m_max[0]), lo: Math.round(data.daily.temperature_2m_min[0]) };
  };
  Z.hooks.fx.push(function () { fx = '__'; render(); });
  // v36: the weather effect also over the screensaver – the canvas moves in there while it shows
  frostEl = document.createElement('div'); frostEl.className = 'wx-frost';
  if (frostOn) drawFrost();
  canvas.parentNode.insertBefore(frostEl, canvas.nextSibling);
  canvas.parentNode.insertBefore(glass, frostEl);
  var homeSpot = canvas.parentNode;
  Z.hooks.saver.push(function (shown) {
    var sv = $('saver'), after = $('saverCover');
    if (shown && sv) { sv.insertBefore(canvas, after ? after.nextSibling : sv.firstChild); sv.insertBefore(glass, canvas.nextSibling); sv.insertBefore(frostEl, glass.nextSibling); }
    else { homeSpot.appendChild(canvas); homeSpot.appendChild(glass); homeSpot.appendChild(frostEl); }
    lastDraw = 0;
  });
  if (!Z.isOverlay) Z.hooks.resume.push(function () {
    render();
    var age = data && data.current ? Date.now() - new Date(data.current.time).getTime() : Infinity;
    if (age > 15 * 60 * 1000) load();
    clearInterval(timer);
    timer = setInterval(load, REFRESH_MS);
    start();
  });
  Z.hooks.pause.push(function () { clearInterval(timer); timer = null; stop(); });
  Z.hooks.cardOptions.today = function (a) {
    if (a && a.id === 'weatherCard') return [{ label: view === 'hours' ? 'Tage zeigen' : 'Stunden zeigen', icon: 'calendarDays', run: toggleView },
      { label: 'Wetter aktualisieren', icon: 'refresh', run: load }];
    return [];
  };
  $('weatherCard').addEventListener('click', function () { if (data && data.current) toggleView(); else load(); });
  $('weatherCard').addEventListener('wresize', render);

  function demoData() {
    var now = new Date(); now.setMinutes(0, 0, 0);
    var time = [], temp = [], code = [], day = [], prob = [];
    for (var i = 0; i < 48; i++) {
      var t = new Date(now.getTime() + (i - 2) * 3600000);
      time.push(t.toISOString().slice(0, 16));
      temp.push(3 + Math.round(3 * Math.sin(i / 4))); code.push([3, 61, 63, 2, 0, 71][i % 6]); day.push(t.getHours() > 7 && t.getHours() < 16 ? 1 : 0); prob.push((i * 17) % 90);
    }
    return { current: { time: now.toISOString().slice(0, 16), temperature_2m: 4.2, apparent_temperature: 0.8, weather_code: 63, is_day: 0, wind_speed_10m: 14, wind_direction_10m: 250, relative_humidity_2m: 87 },
      hourly: { time: time, temperature_2m: temp, weather_code: code, is_day: day, precipitation_probability: prob },
      daily: { time: [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { var t = new Date(); t.setDate(t.getDate() + i); return t.toISOString().slice(0, 10); }),
        weather_code: [63, 3, 2, 0, 71, 61, 1, 3], temperature_2m_max: [6, 5, 7, 9, 2, 4, 8, 6], temperature_2m_min: [-1, 0, 1, 3, -3, -1, 2, 1],
        precipitation_probability_max: [85, 20, 10, 0, 70, 60, 5, 15], uv_index_max: [1, 1, 2, 2, 1, 1, 2, 1],
        sunrise: ['T08:05'], sunset: ['T15:52'] } };
  }
})();
