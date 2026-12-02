/* Zuhause – weather for Berlin-Kreuzberg (Open-Meteo, free, no account) and the weather
 * effect in the background: sun glow, drifting clouds, rain, snow, fog, thunder or stars.
 * The effect runs on a small canvas at ~30 fps and stops while another app is in front. */
(function () {
  'use strict';

  var $ = Z.$;
  var PLACE = { name: 'Kreuzberg', lat: 52.4986, lon: 13.4030 };   // 10965 Kreuzberg
  var REFRESH_MS = 30 * 60 * 1000;
  var API_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + PLACE.lat + '&longitude=' + PLACE.lon +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m' +
    '&hourly=temperature_2m,weather_code,is_day,precipitation_probability' +
    '&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset' +
    '&timezone=Europe%2FBerlin&forecast_days=2';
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
    if (c >= 51 && c <= 57) return { text: 'Nieselregen', icon: 'drizzle', fx: 'drizzle' };
    if (c === 61 || c === 80) return { text: 'Leichter Regen', icon: 'rain', fx: 'drizzle' };
    if (c === 63 || c === 81 || c === 66) return { text: 'Regen', icon: 'rain', fx: 'rain' };
    if (c === 65 || c === 82 || c === 67) return { text: 'Starker Regen', icon: 'rain', fx: 'heavy' };
    if (c >= 71 && c <= 77 || c === 85 || c === 86) return { text: c === 75 || c === 86 ? 'Starker Schneefall' : 'Schnee', icon: 'snow', fx: 'snow' };
    if (c >= 95) return { text: c > 95 ? 'Gewitter mit Hagel' : 'Gewitter', icon: 'storm', fx: 'storm' };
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
    // the next 12 hours
    var now = new Date(), times = data.hourly.time, start = 0;
    for (var i = 0; i < times.length; i++) { if (new Date(times[i]) > now) { start = Math.max(0, i - 1); break; } }
    var end = Math.min(start + 12, times.length);
    var prob = data.hourly.precipitation_probability || [];
    var maxP = 0, rainAt = -1;
    for (var h = start; h < end; h++) {
      var p = prob[h] || 0;
      if (p > maxP) maxP = p;
      if (rainAt < 0 && p >= 60) rainAt = h;
    }
    var wet = /rain|drizzle|heavy|storm|snow/.test(d.fx);
    var sub = d.text, warn = false;
    if (!wet && rainAt > start) {
      var snowy = data.hourly.weather_code[rainAt] >= 71 && data.hourly.weather_code[rainAt] <= 86;
      sub = (snowy ? 'Schnee' : 'Regen') + ' ab ' + new Date(times[rainAt]).getHours() + ' Uhr';
      warn = true;
    }
    // bars: chance of rain, or temperature when it stays dry
    var useTemp = maxP < 15, temps = data.hourly.temperature_2m.slice(start, end);
    var tMin = Math.min.apply(null, temps), tMax = Math.max.apply(null, temps);
    var bars = '';
    for (h = start; h < end; h++) {
      var v = useTemp ? 20 + 80 * (data.hourly.temperature_2m[h] - tMin) / ((tMax - tMin) || 1) : Math.max(6, prob[h] || 0);
      bars += '<span class="wx-bar' + (h === start ? ' now' : !useTemp && (prob[h] || 0) >= 70 ? ' warn' : '') + '" style="height:' + Math.round(v) + '%"></span>';
    }
    card.innerHTML =
      '<div class="wx-head"><div><div class="wx-place">' + PLACE.name + '</div>' +
        '<div class="wx-sub' + (warn ? ' warn' : '') + '">' + sub + '</div></div>' +
        '<span class="circ' + (warn ? ' coral' : '') + '">' + icon(d.icon) + '</span></div>' +
      '<div class="wx-main"><span class="wx-temp">' + Math.round(cur.temperature_2m) + '</span><span class="wx-unit">°C</span>' +
        '<span class="wx-range">H ' + hi + '° · T ' + lo + '°<br>gefühlt ' + Math.round(cur.apparent_temperature) + '°</span></div>' +
      '<div class="wx-bars">' + bars + '</div>' +
      '<div class="wx-axis"><span>JETZT</span><span>' + (useTemp ? 'TEMPERATUR' : 'REGEN BIS ' + maxP + ' %') + '</span><span>+12 H</span></div>';
    card.setAttribute('aria-label', 'Wetter ' + PLACE.name + ': ' + Math.round(cur.temperature_2m) + ' Grad, ' + sub);
    setFx(DEMO_FX || d.fx);
  }

  // ------------------------------------------------------------ background effect
  var canvas = $('weatherFx');
  var ctx = canvas.getContext('2d');
  var W = canvas.width, H = canvas.height;
  var fx = null, parts = [], raf = null, frame = 0, flash = 0, nextFlash = 0;

  function setFx(kind) {
    if (!Z.state.weatherFx) kind = null;
    canvas.className = 'weather-fx' + (kind ? ' fx-' + kind : '');
    if (kind === fx) { if (kind) start(); return; }
    fx = kind;
    parts = [];
    var n = { rain: 70, drizzle: 36, heavy: 110, storm: 100, snow: 55, stars: 70, clouds: 4, overcast: 5, fog: 4, sun: 18 }[kind] || 0;
    for (var i = 0; i < n; i++) parts.push(spawn(true));
    ctx.clearRect(0, 0, W, H);
    if (kind) start(); else stop();
  }
  function spawn(initial) {
    var r = Math.random;
    switch (fx) {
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
        return { x: initial ? r() * W : -260, y: (fog ? .35 : .05) * H + r() * H * (fog ? .6 : .45), v: .06 + r() * .12,
          rx: 140 + r() * 160, a: fx === 'clouds' ? .07 + r() * .06 : .09 + r() * .08 };
    }
  }
  function draw() {
    raf = requestAnimationFrame(draw);
    if (++frame % 2) return;                 // ~30 fps is plenty for weather
    ctx.clearRect(0, 0, W, H);
    var i, p;
    if (fx === 'rain' || fx === 'drizzle' || fx === 'heavy' || fx === 'storm') {
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        ctx.strokeStyle = 'rgba(190,210,255,' + p.a + ')';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.l * .25, p.y + p.l); ctx.stroke();
        p.y += p.v; p.x -= p.v * .25;
        if (p.y > H + 20) parts[i] = spawn(false);
      }
      if (fx === 'storm') {
        if (Date.now() > nextFlash) { flash = .35; nextFlash = Date.now() + 6000 + Math.random() * 9000; }
        if (flash > .01) { ctx.fillStyle = 'rgba(220,230,255,' + flash + ')'; ctx.fillRect(0, 0, W, H); flash *= .82; }
      }
    } else if (fx === 'snow') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.p += .02; p.y += p.v; p.x += Math.sin(p.p) * .35;
        ctx.fillStyle = 'rgba(255,255,255,' + p.a + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
        if (p.y > H + 5) parts[i] = spawn(false);
      }
    } else if (fx === 'stars') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.p += p.w;
        ctx.fillStyle = 'rgba(255,255,255,' + (.25 + .6 * Math.abs(Math.sin(p.p))) + ')';
        ctx.fillRect(p.x, p.y, p.s, p.s);
      }
    } else if (fx === 'sun') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.y -= p.v; p.x += Math.sin((p.y + i * 40) / 60) * .1;
        ctx.fillStyle = 'rgba(255,220,160,' + p.a + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
        if (p.y < -5) parts[i] = spawn(false);
      }
    } else if (fx) {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.x += p.v;
        var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.rx);
        var c = fx === 'fog' ? '225,230,240' : '200,210,230';
        g.addColorStop(0, 'rgba(' + c + ',' + p.a + ')');
        g.addColorStop(1, 'rgba(' + c + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - p.rx, p.y - p.rx, p.rx * 2, p.rx * 2);
        if (p.x - p.rx > W) parts[i] = spawn(false);
      }
    }
  }
  function start() { if (!raf && fx && !document.hidden) raf = requestAnimationFrame(draw); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  // ------------------------------------------------------------ wiring
  Z.hooks.fx.push(function () { fx = '__'; render(); });
  Z.hooks.resume.push(function () {
    render();
    var age = data && data.current ? Date.now() - new Date(data.current.time).getTime() : Infinity;
    if (age > 15 * 60 * 1000) load();
    clearInterval(timer);
    timer = setInterval(load, REFRESH_MS);
    start();
  });
  Z.hooks.pause.push(function () { clearInterval(timer); timer = null; stop(); });
  Z.hooks.cardOptions.today = function (a) {
    if (a && a.id === 'weatherCard') return [{ label: 'Wetter aktualisieren', icon: 'refresh', run: load }];
    return [];
  };
  $('weatherCard').addEventListener('click', load);

  function demoData() {
    var now = new Date(); now.setMinutes(0, 0, 0);
    var time = [], temp = [], code = [], day = [], prob = [];
    for (var i = 0; i < 48; i++) {
      var t = new Date(now.getTime() + (i - 2) * 3600000);
      time.push(t.toISOString().slice(0, 16));
      temp.push(3 + Math.round(3 * Math.sin(i / 4))); code.push([3, 61, 63, 2, 0, 71][i % 6]); day.push(t.getHours() > 7 && t.getHours() < 16 ? 1 : 0); prob.push((i * 17) % 90);
    }
    return { current: { time: now.toISOString().slice(0, 16), temperature_2m: 4.2, apparent_temperature: 0.8, weather_code: 63, is_day: 0, wind_speed_10m: 14 },
      hourly: { time: time, temperature_2m: temp, weather_code: code, is_day: day, precipitation_probability: prob },
      daily: { temperature_2m_max: [6, 5], temperature_2m_min: [-1, 0], sunrise: [], sunset: [] } };
  }
})();
