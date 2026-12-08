/* TV2K v38 – the Wohnung page by room: rooms on the left, a light glass plan in the middle, the chosen room's devices
 * as large tiles on the right. v42.1 remote: ▲▼ room · ▶/OK its wall · ◀▶ device · OK on/off · hold OK + ▲▼ dims · ▼ scenes · Zurück: rooms.
 *
 * The devices, their states and actions come from floorplan.js (Z.floorplan.devices / activate / nudge; ☰ and CH± work
 * through its hooks because the tiles carry "wn:<key>"). The old full plan stays built but hidden – the Start card, the
 * control center and the screensaver still draw their small copies from it. The glass plan takes the colour of the
 * cover that is playing (Spotify on this TV, Sonos), like the screensaver plan. ?wohnung=classic shows the old page. */
(function () {
  'use strict';

  // ============================================================ the glass plan (also the screensaver's)
  var NS = 'http://www.w3.org/2000/svg';
  var PIN_ICON = { bulb: 'bulb', ambi: 'sparkles', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'speaker', sonos: 'music', xbox: 'gamepad', robot: 'vacuum' };
  function sv(tag, a, p) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; }
  /** Every placed device with its live state, for the dots on the plan. */
  function planDevices() {
    if (!Z.floorplan || !Z.floorplan.devices) return [];
    var L = {}; (Z.lights ? Z.lights.list() : []).forEach(function (l) { L[l.id] = l; });
    return Z.floorplan.devices().map(function (d) {
      if (d.mode !== 'licht') return d;
      var l = d.light && L[d.light];
      return Object.assign({}, d, { on: !!(l && l.on && !l.offline), dead: !l || !!l.offline, color: (l && l.color) || d.color });
    });
  }
  /** Draws the flat as glass into svg (viewBox 760 × 700). o: {angle, room (lit), devs}. */
  function drawGlass(svg, o) {
    var R = Z.floorplan.rooms(), W = Z.floorplan.walls(), devs = o.devs || planDevices(), room = o.room || null;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var pre = o.pre || 'gp', ang = o.angle != null ? o.angle : -.62, ca = Math.cos(ang), sa = Math.sin(ang), TILT = .55, K = .5, CX = 500, CY = 520, OX = 380, OY = 350, WH = 70;
    var P = function (x, y, z) { var u = (x - CX) * ca - (y - CY) * sa, v = (x - CX) * sa + (y - CY) * ca; return [OX + u * K, OY + v * K * TILT - (z || 0) * K]; };
    var pts = function (l) { return l.map(function (q) { var p = P(q[0], q[1], q[2]); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); };
    var defs = sv('defs', {}, svg);
    var gw = sv('linearGradient', { id: pre + 'Glass', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    sv('stop', { offset: 0, style: 'stop-color: rgb(var(--wn-hi)); stop-opacity: .42' }, gw);
    sv('stop', { offset: .6, style: 'stop-color: rgb(var(--wn-c)); stop-opacity: .18' }, gw);
    sv('stop', { offset: 1, style: 'stop-color: rgb(var(--wn-c)); stop-opacity: .08' }, gw);
    var lit = sv('radialGradient', { id: pre + 'Lit' }, defs);
    sv('stop', { offset: 0, style: 'stop-color: rgb(var(--wn-c)); stop-opacity: .45' }, lit);
    sv('stop', { offset: 1, style: 'stop-color: rgb(var(--wn-c)); stop-opacity: .05' }, lit);
    sv('polygon', { points: pts([[-14, -14, -14], [1014, -14, -14], [1014, 1054, -14], [-14, 1054, -14]]), fill: 'rgba(var(--wn-c), .10)' }, svg);
    sv('polygon', { points: pts([[-14, -14], [1014, -14], [1014, 1054], [-14, 1054]]), fill: 'rgba(12, 15, 30, .55)', stroke: 'rgba(var(--wn-hi), .45)', 'stroke-width': 1.4 }, svg);
    R.forEach(function (r) {
      var sel = r.id === room;
      sv('polygon', { points: pts([[r.x + 6, r.y + 6], [r.x + r.w - 6, r.y + 6], [r.x + r.w - 6, r.y + r.h - 6], [r.x + 6, r.y + r.h - 6]]),
        fill: sel ? 'rgba(var(--wn-c), .2)' : 'rgba(255,255,255,.04)', stroke: sel ? 'rgba(var(--wn-hi), .9)' : 'rgba(255,255,255,.07)', 'stroke-width': sel ? 2 : 1 }, svg);
      if (sel) { var c = P(r.x + r.w / 2, r.y + r.h / 2); sv('ellipse', { cx: c[0], cy: c[1], rx: r.w * K * .55, ry: r.h * K * TILT * .55, fill: 'url(#' + pre + 'Lit)' }, svg); }
    });
    devs.forEach(function (d) {                                                 // the glow of what is on, on the floor
      if (d.extra || !(d.on && !d.dead)) return;
      var c = P(d.x, d.y, 0);
      sv('ellipse', { cx: c[0], cy: c[1], rx: 34, ry: 34 * TILT, fill: d.color, opacity: .3 }, svg);
    });
    var T = 10, parts = [];
    W.forEach(function (w) {
      var vert = w[0] === w[2], a0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]), a1 = vert ? Math.max(w[1], w[3]) : Math.max(w[0], w[2]), cc = vert ? w[0] : w[1];
      var b = vert ? [cc - T / 2, a0, cc + T / 2, a1] : [a0, cc - T / 2, a1, cc + T / 2];
      parts.push({ d: ((b[0] + b[2]) / 2 - CX) * sa + ((b[1] + b[3]) / 2 - CY) * ca, b: b });
    });
    parts.sort(function (a, b) { return a.d - b.d; }).forEach(function (p) {
      var x0 = p.b[0], y0 = p.b[1], x1 = p.b[2], y1 = p.b[3];
      [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]].forEach(function (e) {
        var nx = e[3] - e[1], ny = -(e[2] - e[0]);
        if (nx * sa + ny * ca <= 0) return;                                     // only the faces towards us
        sv('polygon', { points: pts([[e[0], e[1], 0], [e[2], e[3], 0], [e[2], e[3], WH], [e[0], e[1], WH]]), fill: 'url(#' + pre + 'Glass)' }, svg);
      });
      sv('polygon', { points: pts([[x0, y0, WH], [x1, y0, WH], [x1, y1, WH], [x0, y1, WH]]), fill: 'rgba(var(--wn-top), .85)' }, svg);
    });
    // v39.1: every device as a pin with its icon (like the phone plan) – on top of the glass, far ones first
    devs.filter(function (d) { return !d.extra; }).map(function (d) { return { d: d, k: (d.x - CX) * sa + (d.y - CY) * ca }; })
      .sort(function (a, b) { return a.k - b.k; }).forEach(function (e) {
        var d = e.d, on = d.on && !d.dead, f = P(d.x, d.y, 0), q = P(d.x, d.y, 46), foc = o.focus && o.focus === d.key;
        sv('line', { x1: f[0], y1: f[1], x2: q[0], y2: q[1], stroke: 'rgba(255,255,255,.45)', 'stroke-width': 1.2 }, svg);
        sv('circle', { cx: f[0], cy: f[1], r: 2.4, fill: 'rgba(255,255,255,.7)' }, svg);
        if (on) sv('circle', { cx: q[0], cy: q[1], r: 22, fill: d.color, opacity: .28 }, svg);
        if (foc) sv('circle', { cx: q[0], cy: q[1], r: 19.5, fill: 'none', stroke: '#fff', 'stroke-width': 2.5 }, svg);
        sv('circle', { cx: q[0], cy: q[1], r: 14.5, fill: on ? d.color : 'rgba(16, 19, 34, .86)', stroke: on ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.35)', 'stroke-width': 1.2, opacity: d.dead ? .55 : 1 }, svg);
        var g = sv('g', { transform: 'translate(' + (q[0] - 8).toFixed(1) + ',' + (q[1] - 8).toFixed(1) + ') scale(.6667)', style: 'color:' + (on ? '#141726' : 'rgba(255,255,255,.85)') }, svg);
        try { g.innerHTML = window.icon ? icon(PIN_ICON[d.kind] || 'bulb').replace(/^<svg[^>]*>|<\/svg>$/g, '') : ''; } catch (x) { /* old WebView: no icon */ }
        g.setAttribute('fill', 'none'); g.setAttribute('stroke', 'currentColor'); g.setAttribute('stroke-width', '1.8');
        g.setAttribute('stroke-linecap', 'round'); g.setAttribute('stroke-linejoin', 'round');
      });
    if (o.labels !== false) R.forEach(function (r) {
      var c = P(r.x + r.w / 2, r.y + r.h / 2, 0), t = sv('text', { x: c[0], y: c[1] + 4, 'text-anchor': 'middle', class: 'wn-lbl' + (r.id === room ? ' sel' : '') }, svg);
      t.textContent = r.name.toUpperCase();
    });
  }
  /** The strongest hue of a picture as [r, g, b] (bright enough for glass), a silver for grey covers; null = unreadable. */
  function colourOf(img) {
    try {
      var c = document.createElement('canvas'); c.width = c.height = 24;
      var x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
      var d = x.getImageData(0, 0, 24, 24).data, bins = {}, best = null;
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
        if (sat < .25 || mx < .2) continue;
        var h = mx === r ? 60 * (((g - b) / (mx - mn)) % 6) : mx === g ? 60 * ((b - r) / (mx - mn) + 2) : 60 * ((r - g) / (mx - mn) + 4);
        h = (h + 360) % 360;
        var k = Math.round(h / 20) % 18; bins[k] = (bins[k] || 0) + sat * mx;
        if (best == null || bins[k] > bins[best]) best = k;
      }
      if (best == null || bins[best] <= 6) return [205, 214, 228];
      return hsl(best * 20, .75, .68);
    } catch (e) { return null; }
  }
  function hsl(h, s, l) {
    var f = function (n) { var k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  /** Colours the glass inside el (null: the usual blue). */
  function tintEl(el, rgb) {
    var c = rgb || [143, 180, 255], hi = c.map(function (v) { return Math.round(v + (255 - v) * .6); }), top = c.map(function (v) { return Math.round(v + (255 - v) * .82); });
    el.style.setProperty('--wn-c', c.join(', '));
    el.style.setProperty('--wn-hi', hi.join(', '));
    el.style.setProperty('--wn-top', top.join(', '));
  }
  var spinN = 0;
  Z.glassPlan = {
    draw: drawGlass, colourOf: colourOf, tint: tintEl, devices: planDevices,
    /** The screensaver's plan: turning slowly (one turn in 4 minutes), or still when "sparsam". Returns: take it away. */
    spin: function (host, still) {
      if (!Z.floorplan || !Z.floorplan.rooms) return function () { };
      var svg = document.createElementNS(NS, 'svg'), pre = 'gs' + (++spinN), a = -.62, last = 0, devs = planDevices(), devAt = Date.now();
      svg.setAttribute('viewBox', '0 0 760 700'); svg.setAttribute('class', 'gp-svg'); svg.setAttribute('aria-hidden', 'true');
      host.appendChild(svg);
      var paint = function () { if (Date.now() - devAt > 5000) { devs = planDevices(); devAt = Date.now(); } drawGlass(svg, { angle: a, devs: devs, pre: pre, labels: false }); };
      paint();
      var t = still ? null : setInterval(function () {
        if (document.hidden) return;
        var now = performance.now(), dt = last ? Math.min(300, now - last) : 100; last = now;
        a += dt * .0015 * Math.PI / 180; paint();
      }, 100);
      return function () { if (t) clearInterval(t); if (svg.parentNode) svg.parentNode.removeChild(svg); };
    }
  };

  var page = document.getElementById('pageLicht');
  if (!page || Z.isOverlay || !Z.floorplan || !Z.floorplan.devices || /[?&]wohnung=classic\b/.test(location.search)) return;

  var ICON = { bulb: 'bulb', ambi: 'sparkles', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'speaker', sonos: 'music', xbox: 'gamepad', robot: 'vacuum' };
  var ORDER = { tv: 0, xbox: 1, soundbar: 2, sonos: 3, robot: 4 };
  var HERE = function () { return Z.state && /schlaf|bed/i.test(Z.state.room || '') ? 'bed' : 'living'; };
  var room = HERE(), tint = null, sig = '', planSig = '', planCtl = null;

  // ------------------------------------------------------------ markup
  var root = Z.el('div', 'wn');
  root.innerHTML = '<div class="wn-rail" id="wnRail"></div><div class="wn-plan" id="wnPlan"></div>' +
    '<div class="wn-panel"><div class="wn-head"><h2 id="wnTitle"></h2><span id="wnSub"></span></div>' +
    '<div class="wn-tiles" id="wnTiles"></div><div class="wn-moods" id="wnMoods"></div><div class="wn-hint">▲▼ Raum · ▶ oder OK: in den Raum</div></div>';
  page.insertBefore(root, page.firstChild);
  page.classList.add('wn-on');
  var $ = function (id) { return document.getElementById(id); };

  // ------------------------------------------------------------ data
  function lightMap() { var m = {}; (Z.lights ? Z.lights.list() : []).forEach(function (l) { m[l.id] = l; }); return m; }
  /** Rooms with their devices; lights the plan does not know go to "Weitere". */
  function model() {
    var L = lightMap(), devs = Z.floorplan.devices().map(function (d) {
      if (d.mode !== 'licht') return d;
      var l = d.light && L[d.light];
      if (!l) return Object.assign({}, d, { on: false, dead: true, state: d.bt ? 'Bluetooth · in der Handy-App einrichten' : 'nicht gefunden' });
      return Object.assign({}, d, { label: l.name, on: !!l.on && !l.offline, dead: !!l.offline, b: l.on ? l.b : null, color: l.color || d.color,
        state: l.offline ? 'nicht erreichbar' : l.on ? (l.b != null ? l.b + ' %' : 'an') + (l.synced ? ' · Farben vom Bild' : l.modeText ? ' · ' + l.modeText : '') : 'aus' });
    });
    var rooms = Z.floorplan.rooms().map(function (r) {
      var mine = devs.filter(function (d) { return d.room === r.id; }).sort(function (a, b) {
        return (a.mode === 'licht' ? 9 : ORDER[a.kind] != null ? ORDER[a.kind] : 5) - (b.mode === 'licht' ? 9 : ORDER[b.kind] != null ? ORDER[b.kind] : 5);
      });
      return Object.assign({}, r, { devs: sorted(r.id, mine) });
    }).filter(function (r) { return r.devs.length; });
    var rest = (Z.floorplan.rest() || []).map(function (l) {
      return { key: 'x-' + l.id, extra: true, room: 'more', kind: 'bulb', mode: 'licht', label: l.name, light: l.id, on: !!l.on && !l.offline, dead: !!l.offline,
        b: l.on ? l.b : null, color: l.color, state: l.offline ? 'nicht erreichbar' : l.on ? (l.b != null ? l.b + ' %' : 'an') : 'aus' };
    });
    if (rest.length) rooms.push({ id: 'more', name: 'Weitere', devs: sorted('more', rest) });
    rooms.sort(function (a, b) { return (a.id === HERE() ? -1 : 0) - (b.id === HERE() ? -1 : 0); });   // this TV's room first
    return rooms;
  }
  // ------------------------------------------------------------ v40.6: the order of a room's list, chosen with ☰ → Nach oben/unten (per TV)
  var listOrder = Z.load('wnOrder', {});
  function sorted(room, devs) {
    var o = listOrder[room];
    if (!o || !o.length) return devs;
    return devs.map(function (d, i) { var k = o.indexOf(d.key); return [d, k < 0 ? 1000 + i : k]; })
      .sort(function (a, b) { return a[1] - b[1]; }).map(function (x) { return x[0]; });
  }
  function moveDev(room, key, dir) {
    var r = model().filter(function (x) { return x.id === room; })[0];
    if (!r) return;
    var keys = r.devs.map(function (d) { return d.key; }), i = keys.indexOf(key), j = i + dir;
    if (i < 0 || j < 0 || j >= keys.length) return;
    keys.splice(j, 0, keys.splice(i, 1)[0]);
    listOrder[room] = keys; Z.save('wnOrder', listOrder);
    render(true);
    var tileKey = (key.indexOf('x-') === 0 ? 'wnx:' + key.slice(2) : 'wn:' + key);
    setTimeout(function () { var t = document.querySelector('#wnTiles [data-key="' + tileKey + '"]'); if (t) Z.focusEl ? Z.focusEl(t) : t.focus(); }, 60);
  }
  /** ☰ on a tile: what the device can do (a light: its settings), then "Nach oben" / "Nach unten". */
  var fpMenu = Z.floorplan.menu;
  Z.floorplan.menu = function (a) {
    var k = (a && a.dataset && a.dataset.key) || '';
    if (k.indexOf('wn:') !== 0 && k.indexOf('wnx:') !== 0) return fpMenu(a);
    var cur = (model().filter(function (x) { return x.id === room; })[0]) || { devs: [] };
    var d = cur.devs.filter(function (x) { return (x.extra ? 'wnx:' + x.light : 'wn:' + x.key) === k; })[0];
    if (!d) return fpMenu(a);
    var acts = [], title = d.label;
    if (d.mode === 'licht') {
      var lid = d.light || (Z.floorplan.lightOf(d.key) || {}).id;
      if (lid && Z.openSheet) acts.push({ icon: 'sliders', label: String(lid).indexOf('wiz') === 0 ? 'Szenen, Farbe & TV-Sync' : 'Helligkeit, Farbe & mehr', run: function () { Z.openSheet(lid); } });
    } else {
      var m = Z.floorplan.actsFor(d.key);
      if (m) { acts = m.acts; title = m.title; }
    }
    var i = cur.devs.indexOf(d);
    if (i > 0) acts.push({ icon: 'moveUp', label: 'Nach oben', run: function () { moveDev(cur.id, d.key, -1); } });
    if (i < cur.devs.length - 1) acts.push({ icon: 'moveDown', label: 'Nach unten', run: function () { moveDev(cur.id, d.key, 1); } });
    if (i > 1) acts.push({ icon: 'up', label: 'Ganz nach oben', run: function () { moveDev(cur.id, d.key, -i); } });
    if (!acts.length) return false;
    Z.options(title, acts);
    return true;
  };

  function onCount(r) { return r.devs.filter(function (d) { return d.on && !d.dead; }).length; }

  // ------------------------------------------------------------ rail
  function renderRail(rooms) {
    var f = document.createDocumentFragment();
    rooms.forEach(function (r) {
      var b = Z.el('button', 'wn-room focusable' + (r.id === room ? ' sel' : ''));
      b.dataset.key = 'wnr:' + r.id;
      var n = onCount(r);
      b.innerHTML = '<span class="wn-rn"></span><span class="wn-rs"></span><span class="wn-dots"></span>';
      b.querySelector('.wn-rn').textContent = r.name;
      if (r.id === HERE()) b.querySelector('.wn-rn').appendChild(Z.el('em', '', 'hier'));
      b.querySelector('.wn-rs').textContent = (n ? n + ' an · ' : '') + r.devs.length + (r.devs.length === 1 ? ' Gerät' : ' Geräte');
      r.devs.forEach(function (d) {
        var i = Z.el('i', d.on && !d.dead ? 'on' : '');
        if (d.on && !d.dead) i.style.setProperty('--c', d.color);
        b.querySelector('.wn-dots').appendChild(i);
      });
      b.addEventListener('focus', function () { if (room !== r.id) { room = r.id; render(true); } });
      b.addEventListener('click', function () { var t = document.querySelector('#wnTiles .wn-tile'); if (t) Z.focusEl(t); });
      f.appendChild(b);
    });
    var all = Z.el('div', 'wn-all');
    [['Alle aus', false], ['Alle an', true]].forEach(function (a) {
      var b = Z.el('button', 'btn focusable', a[0]);
      b.dataset.key = 'wn:all' + (a[1] ? 'on' : 'off');
      b.addEventListener('click', function () { if (Z.lightsAll) Z.lightsAll(a[1]); soon(); });
      all.appendChild(b);
    });
    f.appendChild(all);
    Z.replace($('wnRail'), f);
  }

  // ------------------------------------------------------------ panel
  function renderPanel(r) {
    $('wnTitle').textContent = r.name;
    $('wnSub').textContent = (onCount(r) ? onCount(r) + ' an · ' : '') + r.devs.length + (r.devs.length === 1 ? ' Gerät' : ' Geräte');
    // moods (the flat's) and "this room off"
    var mf = document.createDocumentFragment();
    (Z.lights && Z.lights.moods ? Z.lights.moods() : []).slice(0, 4).forEach(function (m) {
      var b = Z.el('button', 'wn-mood focusable' + (m.active ? ' on' : ''));
      b.dataset.key = 'wnm:' + m.id;
      b.innerHTML = (window.icon ? icon(m.icon || 'sparkles') : '') + '<span></span>';
      b.querySelector('span').textContent = m.name;
      b.addEventListener('click', function () { Z.lights.applyMood(m.id); soon(); });
      mf.appendChild(b);
    });
    var lit = r.devs.filter(function (d) { return d.mode === 'licht' && d.on && !d.dead && d.light; });
    if (lit.length) {
      var off = Z.el('button', 'wn-mood focusable');
      off.dataset.key = 'wnm:roomoff';
      off.innerHTML = (window.icon ? icon('power') : '') + '<span>Raum aus</span>';
      off.addEventListener('click', function () { lit.forEach(function (d) { Z.lights.toggle(d.light); }); soon(); });
      mf.appendChild(off);
    }
    Z.replace($('wnMoods'), mf);
    // tiles
    var tf = document.createDocumentFragment();
    r.devs.forEach(function (d) {
      var t = Z.el('button', 'wn-tile focusable ' + (d.dead ? 'dead' : d.on ? 'on' : 'off'));
      t.dataset.key = d.extra ? 'wnx:' + d.light : 'wn:' + d.key;
      t.style.setProperty('--c', d.color || '#ffd27a');
      var slides = !d.dead && (d.mode === 'licht' || d.kind === 'soundbar' || d.kind === 'sonos' || (d.kind === 'tv' && d.room === HERE()));
      if (slides) t.dataset.hold = '1';                                 // v42.1: hold OK, then ▲▼ dims / louder (◀▶ is for moving)
      var ic = d.kind === 'xbox' && Z.xbox && Z.xbox.iconHtml ? Z.xbox.iconHtml() : window.icon ? icon(ICON[d.kind] || 'bulb') : '';
      t.innerHTML = '<span class="wn-ic">' + ic + '</span><span class="wn-tx"><b></b><i></i></span>' +
        (d.b != null && d.on ? '<span class="wn-bar"><s style="width:' + Math.max(4, Math.min(100, d.b)) + '%"></s></span>' : '');
      t.querySelector('b').textContent = d.label;
      t.querySelector('i').textContent = d.state;
      t.addEventListener('click', function () {
        if (d.extra) Z.lights.toggle(d.light); else Z.floorplan.activate(d.key);
        soon();
      });
      t.addEventListener('hold', function () { startDim(t); });
      t.addEventListener('slide', function (e) {
        if (d.extra) Z.lights.dim(d.light, e.detail); else Z.floorplan.nudge(d.key, e.detail);
        soon(250);
      });
      tf.appendChild(t);
    });
    Z.replace($('wnTiles'), tf);
  }

  // ------------------------------------------------------------ the cover's colour (like the screensaver plan)
  var artNow = null;
  function coverArt() {
    var tv = Z.tvMedia && Z.tvMedia.get();
    if (tv && tv.playing && tv.art) return tv.art;
    var sp = Z.sonosMain && Z.sonosMain();
    return sp && sp.playing && sp.art ? sp.art : '';
  }
  function follow() {
    var a = coverArt();
    if (a === artNow) return;
    artNow = a;
    if (!a) return setTint(null);
    var img = new Image();
    img.onload = function () { if (artNow === a) setTint(colourOf(img)); };
    img.onerror = function () { if (artNow === a) setTint(null); };
    img.src = a;
  }
  function setTint(rgb) { tint = rgb ? rgb.join(',') : null; tintEl(root, rgb); root.classList.toggle('tinted', !!rgb); if (Z.plan) Z.plan.tint(rgb); }

  // ------------------------------------------------------------ render & rhythm
  function render(force) {
    var rooms = model();
    if (!rooms.some(function (r) { return r.id === room; })) room = rooms[0] ? rooms[0].id : room;
    var r = rooms.filter(function (x) { return x.id === room; })[0];
    var s2 = JSON.stringify([room, rooms.map(function (x) { return [x.id, x.devs.map(function (d) { return [d.key, d.label, d.state, d.on, d.dead, d.b, d.color]; })]; }),
      Z.lights && Z.lights.moods ? Z.lights.moods().map(function (m) { return m.active; }) : 0]);
    if (force || s2 !== sig) {
      sig = s2;
      Z.keepFocus(function () { renderRail(rooms); if (r) renderPanel(r); });
    }
    var devs = []; rooms.forEach(function (x) { x.devs.forEach(function (d) { if (!d.extra) devs.push(d); }); });
    var ps = JSON.stringify([room, tint, devs.map(function (d) { return [d.key, d.on && !d.dead, d.color]; })]);
    // v40: the one plan (like the phone): a chosen tile zooms in on its device
    if (Z.plan) {
      if (!planCtl) { planCtl = Z.plan.mount($('wnPlan'), { id: 'tpw', pin: 24, font: 13, calm: true }); wallInit(); }
      var inRoom = inside();                                                // v42: in the room (its tiles, its wall): its wall; else the plan
      if (planCtl.room !== room && planCtl.mode === 'wall') { planCtl.setRoom(room); planCtl.draw(); }
      planCtl.setRoom(room);
      planCtl.show(inRoom ? 'wall' : 'plan');
      if (ps !== planSig) { planSig = ps; planCtl.draw(); }
      if (focusKey()) wallSel = focusKey();
      planCtl.focusOn(inRoom ? (focusKey() || wallSel) : null);
      syncTiles();
    } else {
      var fk = focusKey();
      ps += fk;
      if (ps !== planSig) { planSig = ps; drawGlass($('wnPlan'), { room: room, devs: devs, pre: 'wn', focus: fk }); }
    }
  }
  function focusKey() { var a = document.activeElement, k = a && a.dataset && a.dataset.key || ''; return k.indexOf('wn:') === 0 && k !== 'wn:wall' ? k.slice(3) : ''; }
  // ------------------------------------------------------------ v42: the wall (◀ ▶ walks its devices, OK switches; the tiles follow)
  var wallSel = null;
  function wallEl() { return $('wnPlan'); }
  function inside() { var a = document.activeElement, pn = root.querySelector('.wn-panel'); return !!a && (a === wallEl() || (pn && pn.contains(a))); }
  function syncTiles() {                                                    // the wall's device, marked in the list too
    var onWall = document.activeElement === wallEl();
    Array.prototype.forEach.call(document.querySelectorAll('#wnTiles .wn-tile'), function (t) {
      var on = onWall && t.dataset.key === 'wn:' + wallSel;
      t.classList.toggle('wsel', on);
      if (on && t.scrollIntoView) t.scrollIntoView({ block: 'nearest' });
    });
  }
  function wallInit() {
    var w = wallEl();
    w.classList.add('focusable'); w.tabIndex = 0; w.dataset.key = 'wn:wall';
    w.addEventListener('focus', function () {
      if (!wallSel || !planCtl.order || planCtl.order.indexOf(wallSel) < 0) wallSel = (planCtl.order && planCtl.order[0]) || null;
      render();
    });
    w.addEventListener('blur', function () { setTimeout(render, 0); });
  }
  document.addEventListener('focusin', function (e) {                       // the focused tile's device is zoomed in on; elsewhere the whole flat
    if (page.hidden) return;
    render();                                                               // v42: the plan or the room's wall, the chosen device
  });
  var soonT = null;
  function soon(ms) { clearTimeout(soonT); soonT = setTimeout(function () { if (Z.floorplan.update) Z.floorplan.update(); render(); }, ms || 600); }
  function visibleNow() { return !page.hidden && !document.hidden && !(Z.away && Z.away()); }

  // ------------------------------------------------------------ v42.1: the remote on this page – three columns, nothing out of the blue
  //   Räume (left): ▲▼ room · ▶ or OK: into the room (its wall) · ▲ at the top: the menu bar
  //   Wand (middle): ◀▶ device · OK on/off · ▼ scenes · ◀ at the first: Räume · ▶ at the last: the list
  //   Liste (right): ▲▼ device · OK on/off · hold OK: ▲▼ dims · ◀ the wall (same device) · ▼ at the end: scenes
  //   Szenen: ◀▶ scene · ▲ the list · ◀ at the first: the wall.   Zurück anywhere in the room: Räume.
  var HINTS = {
    rail: '▲▼ Raum · ▶ oder OK: in den Raum',
    wall: '◀▶ Gerät · OK an/aus · ☰ mehr · ▼ Szenen · Zurück: Räume',
    tiles: '▲▼ Gerät · OK an/aus · OK halten: dimmen · ◀ Wand · ☰ mehr · Zurück: Räume',
    moods: '◀▶ Szene · OK wählen · ▲ Geräte · Zurück: Räume',
    dim: '▲▼ heller / dunkler · OK fertig'
  };
  function zoneOf(a) {
    if (!a || !a.closest || page.hidden) return null;
    if (a.closest('#wnRail')) return 'rail';
    if (a === wallEl()) return 'wall';
    if (a.closest('#wnTiles')) return 'tiles';
    if (a.closest('#wnMoods')) return 'moods';
    return null;
  }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function go(el) { if (el) Z.focusEl(el); return true; }
  function navTop() { return document.querySelector('.nav-btn[data-page="licht"]'); }
  function tileOf(key) { return all('#wnTiles .wn-tile').filter(function (t) { return t.dataset.key === 'wn:' + key || t.dataset.key === 'wnx:' + String(key).replace(/^x-/, ''); })[0]; }
  function keyOfTile(t) { var k = t.dataset.key || ''; return k.indexOf('wnx:') === 0 ? 'x-' + k.slice(4) : k.slice(3); }
  function toWall(key) {
    var ord = (planCtl && planCtl.order) || [];
    if (key && ord.indexOf(key) >= 0) wallSel = key;
    return go(wallEl());
  }
  var dimEl = null, dimArmed = false;
  function startDim(t) { dimEl = t; dimArmed = false; t.classList.add('dimming'); hint('dim'); }
  function endDim() { if (dimEl) dimEl.classList.remove('dimming'); dimEl = null; hint(zoneOf(document.activeElement)); }
  document.addEventListener('keyup', function (e) { if (dimEl && (e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23)) dimArmed = true; });
  function hint(z) { var h = root.querySelector('.wn-hint'); if (h && HINTS[z]) h.textContent = HINTS[z]; }
  function keys(k) {
    var a = document.activeElement, z = zoneOf(a);
    if (dimEl) {                                                            // dimming a tile: ▲▼, OK (after letting go) or anything else ends it
      if (k === 'up' || k === 'down') { dimEl.dispatchEvent(new CustomEvent('slide', { detail: k === 'up' ? 1 : -1 })); return true; }
      if (k === 'enter' && !dimArmed) return true;
      endDim(); return true;
    }
    if (!z) return false;
    var sel = document.querySelector('.wn-room.sel');
    if (k === 'back') return z === 'rail' ? false : go(sel);
    if (z === 'rail') {
      var rooms = all('#wnRail .wn-room'), btns = all('#wnRail .wn-all .focusable'), ri = rooms.indexOf(a), bi = btns.indexOf(a);
      if (ri >= 0) {
        if (k === 'up') return go(ri > 0 ? rooms[ri - 1] : navTop());
        if (k === 'down') return go(ri < rooms.length - 1 ? rooms[ri + 1] : btns[0]);
        if (k === 'right' || k === 'enter') return toWall();
        return true;                                                        // ◀: nothing to the left
      }
      if (k === 'up') return go(rooms[rooms.length - 1]);
      if (k === 'left') return go(btns[Math.max(0, bi - 1)]);
      if (k === 'right') return bi < btns.length - 1 ? go(btns[bi + 1]) : toWall();
      return k === 'down' ? true : false;                                   // OK: the button itself
    }
    if (z === 'wall') {
      var ord = (planCtl && planCtl.order) || [], i = ord.indexOf(wallSel);
      if (k === 'left' || k === 'right') {
        var j = i < 0 ? 0 : i + (k === 'right' ? 1 : -1);
        if (j < 0) return go(sel);
        if (j >= ord.length) return go(tileOf(wallSel) || all('#wnTiles .wn-tile')[0]);
        wallSel = ord[j]; planCtl.focusOn(wallSel); syncTiles(); return true;
      }
      if (k === 'enter') { if (wallSel) { Z.floorplan.activate(wallSel); soon(); } return true; }
      if (k === 'down') return go(all('#wnMoods .focusable')[0]) ;
      if (k === 'up') return go(navTop());
      return true;
    }
    if (z === 'tiles') {
      var ts = all('#wnTiles .wn-tile'), ti = ts.indexOf(a);
      if (k === 'up') return go(ti > 0 ? ts[ti - 1] : navTop());
      if (k === 'down') return go(ti < ts.length - 1 ? ts[ti + 1] : all('#wnMoods .focusable')[0]);
      if (k === 'left') return toWall(keyOfTile(a));
      if (k === 'right') return true;
      return false;                                                         // OK: the tile (a click, or held: dimming)
    }
    if (z === 'moods') {
      var ms = all('#wnMoods .focusable'), mi = ms.indexOf(a);
      if (k === 'left') return mi > 0 ? go(ms[mi - 1]) : toWall();
      if (k === 'right') return mi < ms.length - 1 ? go(ms[mi + 1]) : true;
      if (k === 'up') { var ts2 = all('#wnTiles .wn-tile'); return go(ts2[ts2.length - 1]); }
      if (k === 'down') return true;
      return false;
    }
    return false;
  }
  keys.wn = true;
  document.addEventListener('focusin', function (e) {                       // the page's remote while the focus is on it
    var z = zoneOf(e.target);
    if (z) { if (!Z.state.capture || Z.state.capture.wn) Z.state.capture = keys; if (!dimEl) hint(z); }
    else if (Z.state.capture && Z.state.capture.wn) { Z.state.capture = null; endDim(); }
  });

  setTint(null);
  Z.hooks.page.push(function (name) { if (name === 'licht') { room = HERE(); planSig = ''; follow(); render(true); } });
  setInterval(function () { if (visibleNow()) { follow(); render(); } }, 2000);
  setTimeout(function () { follow(); render(true); }, 300);
  Z.wohnung = { render: render, room: function () { return room; }, setRoom: function (id) { room = id; render(true); } };
})();
