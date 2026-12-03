/* Zuhause – floor plan of the flat on the Licht page.
 *
 * A cut-away architectural model, seen slightly from the front: white walls with height and thickness, oak and
 * stone floors, soft shadows – and only the real devices. Every light sits where it really is and, when on,
 * lights its room in its own colour and brightness; rooms without light stay in the dark. The TV backlight
 * glows on the wall around the bedroom TV, the neon rope on the wall next to the bedroom door, the strips
 * behind the wardrobe along the floor. Living-room TV with the soundbar, bedroom TV, Sonos in the bathroom.
 * Lights are selected in the plan (OK switches, hold OK + ▲▼ dims); the panel next to it has brightness,
 * colours and the light window. Plan units: 1000 × 1040, walls 70 high. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var W = 1000, H = 1040, T = 12, WH = 70;                                  // plan size, wall thickness, wall height
  var KX = .26, KY = .56;                                                   // oblique view: up = right and back
  var VB = [-40, -70, W + 110, H + 120];                                    // viewBox

  function P(x, y, z) { return [x + z * KX, y - z * KY]; }
  function pts(list) { return list.map(function (p) { var q = P(p[0], p[1], p[2] || 0); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); }

  var ROOMS = [
    { id: 'living', name: 'Wohnzimmer', floor: 'oak', x: 0, y: 0, w: 595, h: 569 },
    { id: 'kitchen', name: 'Küche', floor: 'stone', x: 595, y: 0, w: 405, h: 573 },
    { id: 'bed', name: 'Schlafzimmer', floor: 'oak', x: 0, y: 569, w: 603, h: 471 },
    { id: 'hall', name: 'Flur', floor: 'stone', x: 603, y: 573, w: 397, h: 182 },
    { id: 'bath', name: 'Bad', floor: 'tile', x: 603, y: 755, w: 397, h: 285 }
  ];
  var WALLS = [
    [0, 0, 1000, 0], [0, 0, 0, 1040], [0, 1040, 1000, 1040], [1000, 0, 1000, 610], [1000, 720, 1000, 1040],
    [595, 0, 595, 320], [595, 440, 595, 569],
    [0, 569, 370, 569], [450, 569, 603, 569],
    [603, 571, 680, 571], [760, 571, 1000, 571],
    [603, 571, 603, 610], [603, 700, 603, 1040],
    [603, 755, 750, 755], [830, 755, 1000, 755]
  ];
  // windows: [wall index, from, to] along the wall – shown as glass in the wall
  var WINDOWS = [[1, 80, 205], [1, 313, 435], [0, 754, 842], [1, 714, 838]];

  var PLACES = [
    { key: 'kitchen', room: 'kitchen', kind: 'bulb', x: 790, y: 270, match: /k(ü|ue)che|kitchen/i, label: 'Küche' },
    { key: 'bedroom', room: 'bed', kind: 'bulb', x: 300, y: 820, match: /schlafzimmer|bedroom/i, label: 'Schlafzimmer' },
    { key: 'ambi', room: 'bed', kind: 'ambi', x: 185, y: 612, match: /backlight|ambi|fernseh|\btv\b/i, label: 'TV-Hintergrund' },
    { key: 'rope', room: 'bed', kind: 'rope', x: 597, y: 810, z: 36, match: /neon|rope/i, label: 'Neon Rope' },
    { key: 'strip1', room: 'bed', kind: 'strip', x: 360, y: 1028, match: /schrank\s*links|streifen\s*1|strip\s*1|links/i, label: 'Schrank Links', bt: true },   // H6125, Bluetooth
    { key: 'tv-living', mode: 'musik', room: 'living', kind: 'tv', x: 300, y: 532, label: 'Fernseher Wohnzimmer' },
    { key: 'soundbar', mode: 'musik', room: 'living', kind: 'soundbar', x: 150, y: 470, label: 'Soundbar' },
    { key: 'tv-bed', mode: 'musik', room: 'bed', kind: 'tvbed', x: 185, y: 650, label: 'Fernseher Schlafzimmer' },
    { key: 'sonos', mode: 'musik', room: 'bath', kind: 'sonos', x: 786, y: 880, label: 'Sonos' },
    { key: 'strip2', room: 'bed', kind: 'strip', x: 490, y: 1028, match: /schrank\s*rechts|streifen\s*2|strip\s*2|rechts/i, label: 'Schrank Rechts', bt: true }
  ];

  var box, svg, glowLayer, dimLayer, panel, hot = {}, assigned = {}, selected = null, built = false, extraBox;

  function s(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function roomById(id) { return ROOMS.filter(function (r) { return r.id === id; })[0]; }
  function lin(d, id, x2, y2, stops) {
    var g = s('linearGradient', { id: id, x1: 0, y1: 0, x2: x2, y2: y2 }, d);
    stops.forEach(function (st) { s('stop', { offset: st[0], 'stop-color': st[1], 'stop-opacity': st[2] == null ? 1 : st[2] }, g); });
  }

  // ------------------------------------------------------------------ drawing (once)
  function defs() {
    var d = s('defs', {}, svg);
    var f = s('filter', { id: 'fpModel', x: '-10%', y: '-10%', width: '125%', height: '125%' }, d);
    s('feDropShadow', { dx: 10, dy: 22, stdDeviation: 18, 'flood-color': '#000', 'flood-opacity': '.55' }, f);
    var g = s('filter', { id: 'fpGlow', x: '-60%', y: '-60%', width: '220%', height: '220%' }, d);
    s('feGaussianBlur', { stdDeviation: 7 }, g);
    var ao = s('filter', { id: 'fpAO', x: '-20%', y: '-20%', width: '140%', height: '140%' }, d);     // soft contact shadow of the walls
    s('feGaussianBlur', { stdDeviation: 10 }, ao);
    lin(d, 'fpOak', 1, 1, [[0, '#d9bb94'], [1, '#b98f63']]);
    lin(d, 'fpStone', 1, 1, [[0, '#e9e8e4'], [1, '#cfccc6']]);
    lin(d, 'fpTile', 1, 1, [[0, '#e7ebee'], [1, '#c9d0d6']]);
    lin(d, 'fpWallTop', 0, 1, [[0, '#ffffff'], [1, '#f1eee9']]);
    lin(d, 'fpWallFace', 0, 1, [[0, '#f6f3ee'], [1, '#dcd6cd']]);
    lin(d, 'fpWallSide', 1, 0, [[0, '#e4dfd7'], [1, '#d2ccc2']]);
    lin(d, 'fpGlass', 0, 1, [[0, '#d8eef7', .95], [1, '#9fc4d6', .9]]);
    lin(d, 'fpScreen', 1, 1, [[0, '#2b3140'], [.45, '#0c0e14'], [1, '#05060a']]);
    lin(d, 'fpSheen', .6, 1, [[0, '#ffffff', .16], [.4, '#ffffff', .03], [1, '#ffffff', 0]]);
    ROOMS.forEach(function (r) {
      var cp = s('clipPath', { id: 'fpClip-' + r.id }, d);
      s('rect', { x: r.x, y: r.y, width: r.w, height: r.h }, cp);
    });
  }

  function base() {
    // plinth under the flat, so it reads as a model standing on the page
    var g = s('g', { filter: 'url(#fpModel)' }, svg);
    s('polygon', { points: pts([[0, H, 0], [W, H, 0], [W, H, -16], [0, H, -16]]), fill: '#cfc8bd' }, g);
    s('polygon', { points: pts([[0, 0, 0], [0, H, 0], [0, H, -16], [0, 0, -16]]), fill: '#ddd6cc' }, g);
    s('rect', { x: 0, y: 0, width: W, height: H, fill: '#d6cfc4' }, g);
    // floors: oak planks in the living room and bedroom, stone in kitchen and hall, tiles in the bath
    var fl = s('g', {}, svg);
    ROOMS.forEach(function (r) {
      s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'url(#fp' + (r.floor === 'oak' ? 'Oak' : r.floor === 'tile' ? 'Tile' : 'Stone') + ')' }, fl);
    });
    var lines = s('g', { stroke: '#000', 'stroke-width': 1, opacity: .07 }, svg);
    ROOMS.forEach(function (r) {
      var step = r.floor === 'oak' ? 34 : r.floor === 'tile' ? 46 : 92, x, y;
      for (y = r.y + step; y < r.y + r.h; y += step) s('line', { x1: r.x, y1: y, x2: r.x + r.w, y2: y }, lines);
      if (r.floor === 'oak') {                                                  // staggered plank joints
        for (y = r.y, x = 0; y < r.y + r.h; y += step, x++) for (var px = r.x + (x % 3) * 70 + 40; px < r.x + r.w; px += 210) s('line', { x1: px, y1: y, x2: px, y2: Math.min(y + step, r.y + r.h) }, lines);
      } else for (x = r.x + step; x < r.x + r.w; x += step) s('line', { x1: x, y1: r.y, x2: x, y2: r.y + r.h }, lines);
    });
    // soft shadow where the floor meets the walls
    var ao = s('g', { filter: 'url(#fpAO)', opacity: .35 }, svg);
    WALLS.forEach(function (w) { s('line', { x1: w[0], y1: w[1], x2: w[2], y2: w[3], stroke: '#3a3026', 'stroke-width': 26 }, ao); });
  }

  /** A box from (x0,y0,z0) to (x1,y1,z1); we see its top, its south and its west face. */
  function boxShape(g, x0, y0, x1, y1, z0, z1, fills) {
    s('polygon', { points: pts([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]), fill: fills[0] }, g);   // south
    s('polygon', { points: pts([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]), fill: fills[1] }, g);   // west
    s('polygon', { points: pts([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]), fill: fills[2] }, g);   // top
  }

  function walls() {
    var g = s('g', {}, svg);
    var list = WALLS.map(function (w, i) {
      return { i: i, x0: Math.min(w[0], w[2]) - T / 2, x1: Math.max(w[0], w[2]) + T / 2, y0: Math.min(w[1], w[3]) - T / 2, y1: Math.max(w[1], w[3]) + T / 2 };
    });
    list.sort(function (a, b) { return a.y1 - b.y1 || b.x0 - a.x0; });         // far (north-east) first
    list.forEach(function (w) { boxShape(g, w.x0, w.y0, w.x1, w.y1, 0, WH, ['url(#fpWallFace)', 'url(#fpWallSide)', 'url(#fpWallTop)']); });
    var gl = s('g', {}, svg);                                                    // windows: glass set into the wall
    WINDOWS.forEach(function (o) {
      var w = WALLS[o[0]], v = w[0] === w[2];
      if (v) s('polygon', { points: pts([[w[0] + T / 2, o[1], 14], [w[0] + T / 2, o[2], 14], [w[0] + T / 2, o[2], WH - 6], [w[0] + T / 2, o[1], WH - 6]]), fill: 'url(#fpGlass)', opacity: .9 }, gl);
      else {
        s('polygon', { points: pts([[o[1], w[1] + T / 2, 14], [o[2], w[1] + T / 2, 14], [o[2], w[1] + T / 2, WH - 6], [o[1], w[1] + T / 2, WH - 6]]), fill: 'url(#fpGlass)', opacity: .9 }, gl);
      }
    });
  }

  /** The real devices only: TVs, soundbar, Sonos, and the light fixtures. */
  function devices() {
    var g = s('g', {}, svg);
    // Wohnzimmer: the 85" TV fills almost the whole wall to the bedroom; soundbar below it
    boxShape(g, 26, 526, 352, 538, 22, 66, ['#14161c', '#0c0d12', '#2a2e38']);
    boxShape(g, 110, 500, 268, 512, 4, 14, ['#1b1d24', '#121318', '#33373f']);
    s('circle', { cx: P(252, 512, 9)[0], cy: P(252, 512, 9)[1], r: 2.2, fill: '#7fdc9a', class: 'fp-led' }, g);
    // Sonos Roam 2 in the bathroom
    var so = s('g', { class: 'fp-sonos' }, svg);
    boxShape(so, 760, 872, 812, 888, 0, 20, ['#2a2d35', '#1d1f25', '#3b3f49']);
    var sp = P(812, 880, 12), waves = s('g', { class: 'fp-waves', fill: 'none', stroke: '#fff', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, so);
    s('path', { d: 'M' + (sp[0] + 10) + ' ' + (sp[1] - 10) + ' q 9 10 0 20' }, waves);
    s('path', { d: 'M' + (sp[0] + 20) + ' ' + (sp[1] - 18) + ' q 15 18 0 36' }, waves);
  }

  /** Bedroom TV (55") hangs on the wall to the living room – on the face we look at – with the backlight behind it. */
  function bedroomTv() {
    var g = s('g', {}, svg), y = 569 + T / 2 + 2;
    s('polygon', { points: pts([[84, y, 26], [286, y, 26], [286, y, 60], [84, y, 60]]), fill: 'url(#fpScreen)', stroke: '#2c303a', 'stroke-width': 1.5 }, g);
    var a = P(90, y, 56), b = P(170, y, 56), c = P(140, y, 30);
    s('polygon', { points: [a, b, c].map(function (p) { return p.join(','); }).join(' '), fill: '#fff', opacity: .05 }, g);
  }

  function labels() {
    var g = s('g', { class: 'fp-labels' }, svg);
    var pos = { living: [300, 300], kitchen: [800, 440], bed: [330, 700], hall: [800, 680], bath: [880, 990] };
    ROOMS.forEach(function (r) {
      var p = pos[r.id];
      var t = s('text', { x: p[0], y: p[1], 'text-anchor': 'middle', class: 'fp-room' }, g);
      t.textContent = r.name.toUpperCase();
      var c = s('text', { x: p[0], y: p[1] + 24, 'text-anchor': 'middle', class: 'fp-count', 'data-room': r.id }, g);
      c.textContent = '';
    });
  }

  // ------------------------------------------------------------------ light, as it shines
  function glowFor(pl) {
    var room = roomById(pl.room), d = svg.querySelector('defs'), id = 'fpGrad-' + pl.key;
    var onWall = pl.kind === 'ambi' || pl.kind === 'rope';
    var g = s('g', onWall ? { class: 'fp-glow', 'data-key': pl.key } : { 'clip-path': 'url(#fpClip-' + pl.room + ')', class: 'fp-glow', 'data-key': pl.key }, onWall ? wallGlow : glowLayer);
    var rg = s('radialGradient', { id: id }, d);
    (onWall ? [[0, 1], [.3, .7], [.65, .2], [1, 0]] : [[0, .8], [.25, .45], [.6, .13], [1, 0]])          // wall lights are close: brighter
      .forEach(function (st) { s('stop', { offset: st[0], 'stop-color': '#fff', 'stop-opacity': st[1] }, rg); });
    if (pl.kind === 'bulb') {
      s('circle', { cx: pl.x, cy: pl.y, r: Math.max(room.w, room.h) * .72, fill: 'url(#' + id + ')' }, g);
      s('circle', { cx: pl.x, cy: pl.y, r: 140, fill: 'url(#' + id + ')' }, g);
    } else if (pl.kind === 'ambi') {                                           // the wall around the bedroom TV, and the floor
      var c = P(185, 576, 43);
      s('ellipse', { cx: c[0], cy: c[1], rx: 200, ry: 95, fill: 'url(#' + id + ')' }, g);
      s('ellipse', { cx: c[0], cy: c[1], rx: 130, ry: 50, fill: 'url(#' + id + ')' }, g);
      var f = P(185, 640, 0);
      s('ellipse', { cx: f[0], cy: f[1], rx: 230, ry: 120, fill: 'url(#' + id + ')', opacity: .7 }, g);
    } else if (pl.kind === 'rope') {                                          // on the wall next to the bedroom door
      var path = 'M' + [[597, 730], [597, 760], [597, 790], [597, 820], [597, 850], [597, 880], [597, 910]].map(function (p, i) { var q = P(p[0], p[1], 36 + (i % 2 ? 14 : -14)); return q.join(' '); }).join(' L');
      var m = P(597, 820, 36);
      s('ellipse', { cx: m[0], cy: m[1], rx: 150, ry: 190, fill: 'url(#' + id + ')' }, g);
      s('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-width': 10, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, g);
      s('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-width': 3.5, 'stroke-linejoin': 'round', class: 'fp-core' }, g);
    } else {                                                                     // strip behind the wardrobe: along the wall, on the floor
      s('ellipse', { cx: pl.x, cy: 1010, rx: 160, ry: 130, fill: 'url(#' + id + ')' }, g);
      s('rect', { x: pl.x - 62, y: 1024, width: 124, height: 7, rx: 3.5, fill: '#fff', class: 'fp-line', filter: 'url(#fpGlow)' }, g);
      s('rect', { x: pl.x - 62, y: 1026, width: 124, height: 3, rx: 1.5, fill: '#fff', class: 'fp-core' }, g);
    }
    return { g: g, grad: rg };
  }
  var wallGlow;

  function fixture(pl) {                                                       // a flat round ceiling light, seen from below the cut
    if (pl.kind !== 'bulb') return;
    var g = s('g', { class: 'fp-fixture', 'data-key': pl.key }, svg);
    s('ellipse', { cx: pl.x + 4, cy: pl.y + 6, rx: 22, ry: 20, fill: '#000', opacity: .18 }, g);
    s('circle', { cx: pl.x, cy: pl.y, r: 18, fill: '#f7f5f2', stroke: '#d9d4cc', 'stroke-width': 2 }, g);
    s('circle', { cx: pl.x, cy: pl.y, r: 11, fill: '#ffffff', class: 'fp-lens' }, g);
  }

  function build(host) {
    box = Z.el('div', 'fp');
    var stage = Z.el('div', 'fp-stage');
    svg = s('svg', { viewBox: VB.join(' '), class: 'fp-svg', 'aria-hidden': 'true' });
    defs();
    base();
    glowLayer = s('g', { class: 'fp-glows' }, svg);
    dimLayer = s('g', { class: 'fp-dim' }, svg);
    ROOMS.forEach(function (r) { s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'fp-shade', 'data-room': r.id }, dimLayer); });
    labels();
    devices();
    walls();
    bedroomTv();
    wallGlow = s('g', { class: 'fp-glows' }, svg);
    s('rect', { x: VB[0], y: VB[1], width: VB[2], height: VB[3], fill: 'url(#fpSheen)', 'pointer-events': 'none' }, svg);
    stage.appendChild(svg);
    PLACES.forEach(function (pl) {
      pl.mode = pl.mode || 'licht';
      if (pl.mode === 'licht') pl.glow = glowFor(pl);
      var p = P(pl.x, pl.y, pl.z || 0);
      var b = Z.el('button', 'fp-spot focusable fp-' + pl.mode);
      b.dataset.key = 'fp:' + pl.key;
      b.style.left = ((p[0] - VB[0]) / VB[2] * 100) + '%';
      b.style.top = ((p[1] - VB[1]) / VB[3] * 100) + '%';
      b.innerHTML = '<i></i><span class="fp-tag"></span>';
      b.addEventListener('focus', function () { select(pl.key); });
      b.addEventListener('click', function () { if (pl.mode === 'licht') toggle(pl); else musicToggle(pl); });
      if (pl.mode === 'licht') {
        b.dataset.hold = '1';
        b.addEventListener('hold', function () { startDim(pl); });
      }
      stage.appendChild(b);
      hot[pl.key] = b;
    });
    panel = Z.el('div', 'fp-pop');                                             // the device card, next to the selected device
    stage.appendChild(panel);
    box.appendChild(stage);
    host.appendChild(box);
    built = true;
  }

  // ------------------------------------------------------------------ state
  var mode = 'licht';
  function assign() {
    var list = Z.lights ? Z.lights.list() : [], used = {};
    assigned = {};
    PLACES.forEach(function (pl) {
      if (pl.mode !== 'licht') return;
      var d = list.filter(function (l) { return !used[l.id] && pl.match.test(l.name); })[0];
      if (d) { assigned[pl.key] = d; used[d.id] = true; }
    });
    return list.filter(function (l) { return !used[l.id]; });               // lights not in the plan
  }
  function bathSonos() {
    var l = Z.sonos ? Z.sonos.list() : [];
    return l.filter(function (sp) { return /bad|bath/i.test(sp.room); })[0] || l[0] || null;
  }
  function soundbarDev() { var st = Z.soundbar && Z.soundbar.status(); return st && st.devices && st.devices[0] || null; }
  function tvNow() { return Z.tvMedia && Z.tvMedia.get ? Z.tvMedia.get() : null; }

  function update() {
    if (!built) return;
    var rest = assign(), perRoom = {};
    PLACES.forEach(function (pl) {
      var b = hot[pl.key];
      if (pl.mode !== 'licht') {                                               // music devices: lit while playing
        var playing = pl.kind === 'sonos' ? !!(bathSonos() && bathSonos().playing) : pl.kind === 'tv' ? !!(tvNow() && tvNow().playing)
          : pl.kind === 'soundbar' ? !!(soundbarDev() && soundbarDev().on) : false;
        b.classList.toggle('on', playing);
        b.style.setProperty('--c', '#6b9bf5');
        b.querySelector('.fp-tag').textContent = pl.label;
        return;
      }
      var d = assigned[pl.key], on = !!(d && d.on && !d.offline);
      var col = d && d.color ? d.color : '#ffd27a', k = on ? .45 + .4 * Math.min(100, d.b || 100) / 100 : 0;
      pl.glow.g.style.opacity = k;
      Array.prototype.forEach.call(pl.glow.grad.children, function (st) { st.setAttribute('stop-color', col); });
      Array.prototype.forEach.call(pl.glow.g.querySelectorAll('.fp-line, .fp-core'), function (e) { e.setAttribute(e.tagName === 'path' ? 'stroke' : 'fill', col); });
      b.classList.toggle('on', on);
      b.classList.toggle('missing', !d);
      b.classList.toggle('offline', !!(d && d.offline));
      b.style.setProperty('--c', col);
      b.setAttribute('aria-label', (d ? d.name : pl.label) + (on ? ', an' : ', aus'));
      b.querySelector('.fp-tag').textContent = d ? d.name : pl.label;
      if (on) perRoom[pl.room] = (perRoom[pl.room] || 0) + 1;
    });
    ROOMS.forEach(function (r) {
      var t = svg.querySelector('.fp-count[data-room="' + r.id + '"]'), n = perRoom[r.id] || 0;
      if (t) t.textContent = n ? n + (n === 1 ? ' LICHT AN' : ' LICHTER AN') : '';
      var sh = svg.querySelector('.fp-shade[data-room="' + r.id + '"]');
      if (sh) sh.style.opacity = n ? 0 : 1;                                     // rooms without light stay in the dark
    });
    var sn = bathSonos();
    svg.classList.toggle('sonos-playing', !!(sn && sn.playing));
    svg.classList.toggle('tv-playing', !!(tvNow() && tvNow().playing));
    renderExtras(mode === 'licht' ? rest : []);
    renderPop();
  }

  /** Lights the plan does not know yet – still controllable, below the plan. */
  function renderExtras(rest) {
    if (!extraBox) { extraBox = Z.el('div', 'fp-extra'); box.appendChild(extraBox); }
    Z.keepFocus(function () {
      extraBox.innerHTML = '';
      rest.forEach(function (d) {
        var b = Z.el('button', 'chip focusable' + (d.on ? ' on' : ''), d.name);
        b.dataset.key = 'fp-extra:' + d.id;
        b.addEventListener('click', function () { Z.lights.toggle(d.id); });
        extraBox.appendChild(b);
      });
      extraBox.hidden = !rest.length;
    });
  }

  var wire = null;
  function select(key) { selected = key; renderPop(); }
  function placeOf(key) { return PLACES.filter(function (p) { return p.key === key; })[0]; }

  // ------------------------------------------------------------------ the device card next to the device
  function btn(key, text, cls, run) {
    var b = Z.el('button', 'focusable ' + (cls || 'fp-b'), text);
    b.dataset.key = key;
    b.addEventListener('click', run);
    return b;
  }
  function head(title, sub, color, on) {
    var h = Z.el('div', 'fp-head');
    var orb = Z.el('span', 'fp-pic' + (on ? ' on' : ''));
    if (color) orb.style.setProperty('--c', color);
    h.appendChild(orb);
    var t = Z.el('div', 'fp-title');
    t.appendChild(Z.el('b', '', title));
    t.appendChild(Z.el('span', '', sub));
    h.appendChild(t);
    return h;
  }
  function bar(pct, color) {
    var b = Z.el('span', 'fp-bar');
    b.innerHTML = '<i style="width:' + Math.max(0, Math.min(100, pct || 0)) + '%;background:' + (color || '#fff') + '"></i>';
    return b;
  }
  function row() { return Z.el('div', 'fp-row'); }

  function lightCard(pl) {
    var d = assigned[pl.key], room = roomById(pl.room);
    panel.appendChild(head(d ? d.name : pl.label, room.name + ' · ' + (!d ? (pl.bt ? 'Bluetooth – kommt mit dem nächsten Update' : 'nicht gefunden')
      : d.offline ? 'nicht erreichbar' : d.on ? 'an' + (d.b != null ? ' · ' + d.b + ' %' : '') : 'aus'), d && d.on ? d.color : null, d && d.on));
    if (!d) return;
    var r = row();
    r.appendChild(btn('fp-power', d.on ? 'Aus' : 'An', 'fp-b' + (d.on ? ' on' : ''), function () { Z.lights.toggle(d.id); }));
    r.appendChild(btn('fp-b-1', '−', 'fp-b fp-round', function () { Z.lights.dim(d.id, -1); }));
    r.appendChild(bar(d.on ? d.b : 0, d.color));
    r.appendChild(btn('fp-b1', '+', 'fp-b fp-round', function () { Z.lights.dim(d.id, 1); }));
    panel.appendChild(r);
    var sw = Z.el('div', 'fp-swatches');
    Z.lights.colors().slice(0, 7).forEach(function (c, i) {
      var b = btn('fp-c' + i, '', 'fp-sw', function () { Z.lights.setColor(d.id, { rgb: c.rgb, ct: c.ct }); });
      b.style.background = c.css;
      b.setAttribute('aria-label', c.label);
      sw.appendChild(b);
    });
    panel.appendChild(sw);
    panel.appendChild(btn('fp-more', 'Szenen, Timer …', 'fp-b fp-link', function () { Z.openSheet(d.id); }));
  }

  function player(np, ctl) {                                                    // art, title and ◀◀ ▶‖ ▶▶
    if (np && np.title) {
      var m = Z.el('div', 'fp-np');
      var art = Z.el('span', 'fp-art');
      if (np.art) { var im = new Image(); im.src = np.art; im.onerror = function () { im.remove(); }; art.appendChild(im); }
      m.appendChild(art);
      var t = Z.el('div', 'fp-np-text');
      t.appendChild(Z.el('b', '', np.title));
      t.appendChild(Z.el('span', '', np.artist || ''));
      m.appendChild(t);
      panel.appendChild(m);
    }
    var r = row();
    r.classList.add('fp-transport');
    r.appendChild(btn('fp-prev', '⏮', 'fp-b fp-round', function () { ctl('prev'); }));
    r.appendChild(btn('fp-play', np && np.playing ? '⏸' : '▶', 'fp-b fp-round fp-big', function () { ctl('toggle'); }));
    r.appendChild(btn('fp-next', '⏭', 'fp-b fp-round', function () { ctl('next'); }));
    panel.appendChild(r);
  }
  function volume(level, change, mute, color) {
    var r = row();
    r.appendChild(btn('fp-v-1', '−', 'fp-b fp-round', function () { change(-1); }));
    r.appendChild(bar(level.volume, color || '#6b9bf5'));
    r.appendChild(btn('fp-v1', '+', 'fp-b fp-round', function () { change(1); }));
    if (mute) r.appendChild(btn('fp-mute', level.muted ? 'Ton an' : 'Stumm', 'fp-b' + (level.muted ? ' on' : ''), mute));
    panel.appendChild(r);
  }

  function musicCard(pl) {
    if (pl.kind === 'tv') {
      var np = tvNow(), lv = Z.audio ? Z.audio.level() : { name: 'Dieser Fernseher' };
      panel.appendChild(head(pl.label, np && np.title ? (np.app || 'Läuft') + (np.playing ? ' · spielt' : ' · pausiert') : 'Nichts läuft', '#6b9bf5', !!(np && np.playing)));
      player(np, function (a) { Z.tvMedia.action(a === 'prev' ? 'previous' : a); setTimeout(update, 700); });
      if (Z.audio) {
        volume(lv, function (d) { Z.audio.change(d); setTimeout(update, 400); }, function () { Z.audio.mute(); setTimeout(update, 400); });
        var src = Z.audio.sources(), cur = Z.audio.current(), i = src.map(function (x) { return x.id; }).indexOf(cur);
        panel.appendChild(btn('fp-src', 'Ton über: ' + (src[i] ? src[i].name : 'Fernseher') + ' ›', 'fp-b fp-link', function () {
          var next = src[(i + 1) % src.length]; Z.audio.select(next.id); setTimeout(update, 500);
        }));
      }
    } else if (pl.kind === 'soundbar') {
      var sb = soundbarDev();
      if (!sb) {
        panel.appendChild(head(pl.label, 'Samsung · nicht verbunden', null, false));
        panel.appendChild(Z.el('p', 'fp-note', 'Handy-App → Mehr → Geräte → Samsung-Soundbar → Suchen.'));
        return;
      }
      var L = function (x) { return (sb.labels || {})[x] || x; };
      panel.appendChild(head(sb.name, sb.offline ? 'aus – geht mit dem Fernseher an' : sb.on ? (sb.muted ? 'stumm' : 'Lautstärke ' + (sb.volume != null ? sb.volume : '–')) + (sb.input ? ' · ' + L(sb.input) : '') : 'aus', '#6b9bf5', sb.on));
      if (sb.offline) return;
      var r = row();
      r.appendChild(btn('fp-sb-power', sb.on ? 'Aus' : 'An', 'fp-b' + (sb.on ? ' on' : ''), function () { Z.soundbar.act('sb', 'power'); setTimeout(update, 800); }));
      panel.appendChild(r);
      if (!sb.on) return;
      volume({ volume: sb.volume, muted: sb.muted }, function (d) { Z.soundbar.act('sb', 'volume', (sb.volume || 0) + d * 2); setTimeout(update, 600); },
        function () { Z.soundbar.act('sb', 'mute'); setTimeout(update, 600); });
      var nx = function (list, cur) { var k = list.indexOf(cur); return list[(k + 1) % list.length]; };
      var r2 = row();
      r2.appendChild(btn('fp-sb-in', 'Eingang: ' + L(sb.input || '–') + ' ›', 'fp-b fp-link', function () { Z.soundbar.act('sb', 'input', nx(sb.inputs, sb.input)); setTimeout(update, 800); }));
      r2.appendChild(btn('fp-sb-mode', 'Klang: ' + L(sb.mode || '–') + ' ›', 'fp-b fp-link', function () { Z.soundbar.act('sb', 'mode', nx(sb.modes, sb.mode)); setTimeout(update, 800); }));
      panel.appendChild(r2);
    } else if (pl.kind === 'sonos') {
      var sp = bathSonos();
      if (!sp) { panel.appendChild(head('Sonos', 'Bad · nicht gefunden', null, false)); return; }
      panel.appendChild(head('Sonos · ' + sp.room, sp.asleep ? 'schläft' : sp.playing ? 'spielt' : 'pausiert', '#6b9bf5', sp.playing));
      player({ title: sp.title, artist: sp.artist, art: sp.art, playing: sp.playing }, function (a) { Z.sonos.act(sp.ip, a, null); setTimeout(update, 700); });
      volume({ volume: sp.volume, muted: sp.muted }, function (d) { Z.sonos.act(sp.ip, 'volume', Math.max(0, Math.min(100, (sp.volume || 0) + d * 3))); setTimeout(update, 600); });
    } else {
      panel.appendChild(head(pl.label, 'Eigener Fire TV mit Zuhause', null, false));
      panel.appendChild(Z.el('p', 'fp-note', 'Hat das TV-Hintergrundlicht. Steuern: in der Handy-App oben den Fernseher wechseln.'));
    }
  }

  /** Shows the card for the selected device, beside it – on the side with more room. */
  function renderPop() {
    var pl = placeOf(selected);
    if (!pl || pl.mode !== mode) pl = PLACES.filter(function (p) { return p.mode === mode; })[0];
    selected = pl.key;
    Z.keepFocus(function () {
      panel.innerHTML = '';
      if (pl.mode === 'licht') lightCard(pl); else musicCard(pl);
    });
    var spot = hot[pl.key], st = spot.parentNode;
    var left = parseFloat(spot.style.left), top = parseFloat(spot.style.top), toLeft = false;   // always on the right of the model
    panel.classList.toggle('left', toLeft);                                   // card outside the model, on the spot's side
    panel.style.left = toLeft ? 'auto' : 'calc(100% + 2.4rem)';
    panel.style.right = toLeft ? 'calc(100% + 2.4rem)' : 'auto';
    var h = panel.offsetHeight || 200, sh = st.offsetHeight || 500, y = top / 100 * sh;
    panel.style.top = Math.max(0, Math.min(sh - h, y - h / 2)) + 'px';
    if (!wire) { wire = Z.el('span', 'fp-wire'); st.appendChild(wire); }
    wire.style.top = (y - 1) + 'px';
    wire.style.left = toLeft ? '-2.4rem' : 'calc(' + left + '% + 1.2rem)';
    wire.style.width = toLeft ? 'calc(' + left + '% + 1.2rem)' : 'calc(' + (100 - left) + '% + 1.2rem)';
    Array.prototype.forEach.call(st.querySelectorAll('.fp-spot'), function (b) { b.classList.toggle('sel', b === spot); });
  }

  function toggle(pl) {
    var d = assigned[pl.key];
    if (!d) return Z.toast(pl.bt ? pl.label + ': Bluetooth – kommt mit dem nächsten Update' : pl.label + ': in Govee nicht gefunden');
    if (d.offline) return Z.toast(d.name + ' ist nicht erreichbar');
    Z.lights.toggle(d.id);
  }
  function musicToggle(pl) {                                                   // OK on a music device: play / pause
    if (pl.kind === 'tv') { Z.tvMedia.action('toggle'); setTimeout(update, 700); }
    else if (pl.kind === 'sonos') { var sp = bathSonos(); if (sp) { Z.sonos.act(sp.ip, 'toggle'); setTimeout(update, 700); } }
    else if (pl.kind === 'soundbar') { if (soundbarDev()) { Z.soundbar.act('sb', 'mute'); setTimeout(update, 700); } }
  }

  /** Hold OK on a light: ▲▼ dims, OK or Back ends. */
  function startDim(pl) {
    var d = assigned[pl.key];
    if (!d || d.offline) return toggle(pl);
    if (!d.on) Z.lights.toggle(d.id);
    hot[pl.key].classList.add('dimming');
    Z.toast('▲▼ dimmen · OK oder Zurück: fertig');
    Z.state.capture = function (k) {
      if (k === 'up' || k === 'down') { Z.lights.dim(d.id, k === 'up' ? 1 : -1); return true; }
      Z.state.capture = null;
      hot[pl.key].classList.remove('dimming');
      return k === 'enter' || k === 'back';
    };
  }

  /** The plan lives on the Licht and on the Musik page – it moves with you and shows what fits the page. */
  function page(name) {
    if (!built || (name !== 'licht' && name !== 'musik')) return;
    var host = document.getElementById(name === 'licht' ? 'floorplan' : 'floorplanMusik');
    if (host && box.parentNode !== host) host.appendChild(box);
    mode = name;
    box.dataset.mode = name;
    selected = null;
    update();
  }

  Z.floorplan = {
    mount: function (host) { if (!built) build(host); page('licht'); },
    update: update,
    page: page
  };
})();

(function () {
  // mount once the page is there; refresh now and then while a plan page is visible (Sonos, states)
  var host = document.getElementById('floorplan');
  if (!host || !Z.floorplan) return;
  Z.floorplan.mount(host);
  var pm = document.getElementById('pageMusik');
  if (pm) pm.classList.add('has-plan');
  setInterval(function () {
    var p1 = document.getElementById('pageLicht'), p2 = document.getElementById('pageMusik');
    if (!document.hidden && ((p1 && !p1.hidden) || (p2 && !p2.hidden))) Z.floorplan.update();
  }, 4000);
})();
