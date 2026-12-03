/* Zuhause – floor plan of the flat on the Licht and Musik pages.
 *
 * A cut-away model in glass, seen from the front and above: blue translucent walls and floors on a glass slab,
 * turned so you look at it as you sit in front of this TV (the Drehen button turns it by 90°, remembered per TV) –
 * and only the real devices, drawn as they are. Every light sits where it really is and, when on,
 * lights its room in its own colour and brightness; rooms without light stay in the dark. The TV backlight
 * glows on the wall around the bedroom TV, the neon rope on the wall next to the bedroom door, the strips
 * behind the wardrobe along the floor. Living-room TV with the soundbar, bedroom TV, Sonos in the bathroom.
 * Lights are selected in the plan (OK switches, hold OK + ▲▼ dims); the panel next to it has brightness,
 * colours and the light window. Plan units: 1000 × 1040, walls 70 high. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var W = 1000, H = 1040, T = 12, WH = 70, CX = W / 2, CY = H / 2;        // plan size, wall thickness and height
  var TILT = .56, KZ = .95;                                                 // how flat we look onto the plan, how tall walls appear
  var rot = 0, cs = 1, sn = 0, VB = [0, 0, 1, 1];

  /** View: the plan turned by rot × 90° (+30° so we see two sides of every wall), seen from the front and above. */
  function setRot(r) { rot = (r + 4) % 4; var a = (rot * 90 + 30) * Math.PI / 180; cs = Math.cos(a); sn = Math.sin(a); }
  function U(x, y) { return (x - CX) * cs - (y - CY) * sn; }
  function V(x, y) { return (x - CX) * sn + (y - CY) * cs; }                // depth: small = far away
  function P(x, y, z) { return [U(x, y), V(x, y) * TILT - (z || 0) * KZ]; }
  function pts(list) { return list.map(function (p) { var q = P(p[0], p[1], p[2] || 0); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); }
  function faces(nx, ny) { return nx * sn + ny * cs > .001; }               // does a wall face with this normal look at us?

  var ROOMS = [
    { id: 'living', name: 'Wohnzimmer', floor: 'wood', x: 0, y: 0, w: 595, h: 569 },
    { id: 'kitchen', name: 'Küche', floor: 'tile', x: 595, y: 0, w: 405, h: 573 },
    { id: 'bed', name: 'Schlafzimmer', floor: 'wood', x: 0, y: 569, w: 603, h: 471 },
    { id: 'hall', name: 'Flur', floor: 'tile', x: 603, y: 573, w: 397, h: 182 },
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
  // windows: [wall index, from, to] along the wall
  var WINDOWS = [[1, 80, 205], [1, 313, 435], [0, 754, 842], [1, 714, 838]];

  var PLACES = [
    { key: 'kitchen', room: 'kitchen', kind: 'bulb', x: 790, y: 270, z: 46, match: /k(ü|ue)che|kitchen/i, label: 'Küche' },
    { key: 'bedroom', room: 'bed', kind: 'bulb', x: 300, y: 820, z: 46, match: /schlafzimmer|bedroom/i, label: 'Schlafzimmer' },
    { key: 'ambi', room: 'bed', kind: 'ambi', x: 185, y: 580, z: 43, match: /backlight|ambi|fernseh|\btv\b/i, label: 'TV-Hintergrund' },
    { key: 'rope', room: 'bed', kind: 'rope', x: 596, y: 820, z: 36, match: /neon|rope/i, label: 'Neon Rope' },
    { key: 'strip1', room: 'bed', kind: 'strip', x: 360, y: 1030, z: 4, match: /schrank\s*links|streifen\s*1|strip\s*1|links/i, label: 'Schrank Links', bt: true },   // H6125, Bluetooth
    { key: 'strip2', room: 'bed', kind: 'strip', x: 490, y: 1030, z: 4, match: /schrank\s*rechts|streifen\s*2|strip\s*2|rechts/i, label: 'Schrank Rechts', bt: true },
    { key: 'tv-living', mode: 'musik', room: 'living', kind: 'tv', x: 300, y: 556, z: 56, label: 'Fernseher Wohnzimmer' },
    { key: 'soundbar', mode: 'musik', room: 'living', kind: 'soundbar', x: 120, y: 550, z: 11, label: 'Soundbar' },
    // the soundbar's two rear speakers, left and right of the couch against the back wall (seen from the couch, looking at the TV):
    // the left one in line with the left edge of the TV
    { key: 'rear-l', mode: 'musik', room: 'living', kind: 'rear', x: 345, y: 70, z: 78, label: 'Rear links', sub: true },
    { key: 'rear-r', mode: 'musik', room: 'living', kind: 'rear', x: 40, y: 70, z: 78, label: 'Rear rechts', sub: true },
    { key: 'sonos', mode: 'musik', room: 'bath', kind: 'sonos', x: 786, y: 880, z: 8, label: 'Sonos' }
  ];

  var box, stage, svg, glowLayer, wallGlow, panel, rotBtn, hot = {}, assigned = {}, selected = null, built = false, extraBox;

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
    return g;
  }
  function rect3(x0, y0, x1, y1, z) { return [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]; }

  /** A box; f has fills per face (n, s, e, w, t – or side for all four sides) and edge colour. Hidden faces are skipped. */
  function prism(g, x0, y0, x1, y1, z0, z1, f) {
    [[0, -1, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], f.n],
      [0, 1, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], f.s],
      [-1, 0, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], f.w],
      [1, 0, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], f.e]].forEach(function (q) {
      if (faces(q[0], q[1])) s('polygon', { points: pts(q[2]), fill: q[3] || f.side, stroke: f.edge || 'none', 'stroke-width': f.ew || .8, 'stroke-linejoin': 'round' }, g);
    });
    s('polygon', { points: pts(rect3(x0, y0, x1, y1, z1)), fill: f.t, stroke: f.tedge || f.edge || 'none', 'stroke-width': f.ew || .8, 'stroke-linejoin': 'round' }, g);
  }

  // ------------------------------------------------------------------ drawing (again on every turn)
  function defs() {
    var d = s('defs', {}, svg);
    var f = s('filter', { id: 'fpSoft', x: '-20%', y: '-20%', width: '140%', height: '140%' }, d);
    s('feGaussianBlur', { stdDeviation: 22 }, f);
    var g = s('filter', { id: 'fpGlow', x: '-60%', y: '-60%', width: '220%', height: '220%' }, d);
    s('feGaussianBlur', { stdDeviation: 6 }, g);
    lin(d, 'fpFloorWood', 1, 1, [[0, '#7fa6ff', .26], [1, '#3c5fc0', .14]]);
    lin(d, 'fpFloorTile', 1, 1, [[0, '#8fc4ff', .22], [1, '#3a6bc4', .12]]);
    lin(d, 'fpWallFace', 0, 1, [[0, '#bcd6ff', .5], [1, '#7fa3f0', .16]]);
    lin(d, 'fpWallTop', 1, 1, [[0, '#f4f8ff', .95], [1, '#cfe0ff', .85]]);
    lin(d, 'fpSlab', 0, 1, [[0, '#6f97f2', .42], [1, '#2a4590', .18]]);
    lin(d, 'fpGlass', 0, 1, [[0, '#e6fbff', .7], [1, '#9fe0ff', .35]]);
    lin(d, 'fpScreen', 1, 1, [[0, '#2d3446'], [.45, '#0b0d14'], [1, '#040509']]);
    lin(d, 'fpLive', 1, 1, [[0, '#7aa7ff', .9], [.5, '#5a3fd0', .7], [1, '#1d2a6e', .8]]);
    lin(d, 'fpBlack', 0, 1, [[0, '#2a2d35'], [1, '#121318']]);
    lin(d, 'fpFabric', 0, 1, [[0, '#30333b'], [1, '#1a1c22']]);
    var rb = s('radialGradient', { id: 'fpBulb', cx: .38, cy: .32, r: .7 }, d);
    [[0, '#ffffff', 1], [.55, '#e9f0fb', .95], [1, '#9fb2cf', .9]].forEach(function (st) { s('stop', { offset: st[0], 'stop-color': st[1], 'stop-opacity': st[2] }, rb); });
    ROOMS.forEach(function (r) {
      var cp = s('clipPath', { id: 'fpClip-' + r.id }, d);
      s('polygon', { points: pts(rect3(r.x, r.y, r.x + r.w, r.y + r.h, 0)) }, cp);
    });
  }

  function base() {
    // shadow under the model, then a thin glass slab it stands on
    var sh = pts(rect3(0, 0, W, H, -18)).split(' ').map(function (p) { var q = p.split(','); return q[0] + ',' + (+q[1] + 26); }).join(' ');
    s('polygon', { points: sh, fill: '#000', opacity: .55, filter: 'url(#fpSoft)' }, svg);
    prism(s('g', {}, svg), 0, 0, W, H, -18, 0, { side: 'url(#fpSlab)', t: 'rgba(22, 34, 78, .55)', edge: 'rgba(190, 215, 255, .55)', ew: 1.2 });
    var fl = s('g', {}, svg);
    ROOMS.forEach(function (r) {
      s('polygon', { points: pts(rect3(r.x, r.y, r.x + r.w, r.y + r.h, 0)), fill: 'url(#fpFloor' + (r.floor === 'wood' ? 'Wood' : 'Tile') + ')', stroke: 'rgba(170, 205, 255, .22)', 'stroke-width': 1 }, fl);
    });
    // a fine grid on the floors – boards in the rooms, tiles in kitchen, hall and bath
    var lines = s('g', { stroke: '#cfe0ff', 'stroke-width': .8, opacity: .1 }, svg);
    ROOMS.forEach(function (r) {
      var step = r.floor === 'wood' ? 48 : 64, x, y;
      for (y = r.y + step; y < r.y + r.h - 4; y += step) s('polyline', { points: pts([[r.x, y], [r.x + r.w, y]]) }, lines);
      if (r.floor === 'tile') for (x = r.x + step; x < r.x + r.w - 4; x += step) s('polyline', { points: pts([[x, r.y], [x, r.y + r.h]]) }, lines);
    });
  }

  var GLASS = { side: 'url(#fpWallFace)', t: 'url(#fpWallTop)', edge: 'rgba(225, 238, 255, .55)', tedge: 'rgba(255, 255, 255, .9)', ew: .9 };

  /** Everything that stands in the room, far to near: walls, TVs, soundbar, Sonos, the lamps. */
  function solids() {
    var list = [];
    WALLS.forEach(function (w, i) {
      var b = { x0: Math.min(w[0], w[2]) - T / 2, x1: Math.max(w[0], w[2]) + T / 2, y0: Math.min(w[1], w[3]) - T / 2, y1: Math.max(w[1], w[3]) + T / 2 };
      list.push({ v: V((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), draw: function (g) {
        prism(g, b.x0, b.y0, b.x1, b.y1, 0, WH, GLASS);
        WINDOWS.forEach(function (o) {                                            // windows: brighter glass in the wall
          if (o[0] !== i) return;
          var vert = w[0] === w[2], q = vert ? [[w[0], o[1], 14], [w[0], o[2], 14], [w[0], o[2], WH - 8], [w[0], o[1], WH - 8]]
            : [[o[1], w[1], 14], [o[2], w[1], 14], [o[2], w[1], WH - 8], [o[1], w[1], WH - 8]];
          s('polygon', { points: pts(q), fill: 'url(#fpGlass)', stroke: 'rgba(255, 255, 255, .85)', 'stroke-width': 1.2 }, g);
        });
      } });
    });
    // Wohnzimmer: the 85" TV almost as wide as the wall, its screen towards the room
    list.push({ v: V(189, 556), draw: function (g) {
      prism(g, 26, 554, 352, 560, 22, 68, { side: 'url(#fpBlack)', t: '#3a3e48', n: 'url(#fpScreen)', edge: 'rgba(255, 255, 255, .12)', ew: .6 });
      if (faces(0, -1)) {
        s('polygon', { points: pts(rect3(30, 554, 348, 554, 0).map(function (p, k) { return [p[0], p[1], k < 2 ? 25 : 65]; })), fill: 'url(#fpLive)', class: 'fp-tvlive' }, g);
        s('polygon', { points: pts([[40, 554, 64], [150, 554, 64], [90, 554, 26], [40, 554, 26]]), fill: '#fff', opacity: .05 }, g);
      }
    } });
    // the soundbar on the wall below it: fabric front, a small status light
    list.push({ v: V(190, 552) + .5, draw: function (g) {
      prism(g, 96, 548, 284, 558, 7, 16, { side: '#181a20', n: 'url(#fpFabric)', t: '#40444f', edge: 'rgba(255, 255, 255, .1)', ew: .5 });
      if (faces(0, -1)) { var l = P(270, 548, 11.5); s('circle', { cx: l[0], cy: l[1], r: 2, fill: '#86e3a4', class: 'fp-led' }, g); }
    } });
    // Schlafzimmer: the 55" TV on the other side of the same wall
    list.push({ v: V(185, 578), draw: function (g) {
      prism(g, 84, 576, 286, 580, 26, 60, { side: 'url(#fpBlack)', t: '#3a3e48', s: 'url(#fpScreen)', edge: 'rgba(255, 255, 255, .12)', ew: .6 });
      if (faces(0, 1)) s('polygon', { points: pts([[96, 580, 57], [170, 580, 57], [130, 580, 29], [96, 580, 29]]), fill: '#fff', opacity: .05 }, g);
    } });
    // Sonos Roam 2 in the bathroom (drawn a little larger than life so it can be seen)
    list.push({ v: V(786, 880), draw: function (g) {
      var so = s('g', { class: 'fp-sonos' }, g);
      prism(so, 766, 872, 806, 888, 0, 13, { side: 'url(#fpBlack)', t: '#4a4e5a', edge: 'rgba(255, 255, 255, .16)', ew: .6 });
      var c = P(786, 880, 13);
      s('circle', { cx: c[0], cy: c[1], r: 2, fill: '#fff', opacity: .8 }, so);
      var waves = s('g', { class: 'fp-waves', fill: 'none', stroke: '#cfe0ff', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, so);
      s('path', { d: 'M' + (c[0] + 22) + ' ' + (c[1] - 10) + ' q 8 9 0 18' }, waves);
      s('path', { d: 'M' + (c[0] + 32) + ' ' + (c[1] - 17) + ' q 14 16 0 32' }, waves);
    } });
    // the rear speakers on their stands
    PLACES.forEach(function (pl) {
      if (pl.kind !== 'rear') return;
      list.push({ v: V(pl.x, pl.y), draw: function (g) {
        var f = P(pl.x, pl.y, 0);
        s('ellipse', { cx: f[0], cy: f[1], rx: 14, ry: 14 * TILT, fill: '#000', opacity: .3 }, g);
        prism(g, pl.x - 9, pl.y - 9, pl.x + 9, pl.y + 9, 0, 2, { side: '#23262d', t: '#3a3e48' });
        prism(g, pl.x - 2.5, pl.y - 2.5, pl.x + 2.5, pl.y + 2.5, 2, 26, { side: '#2a2d35', t: '#3a3e48' });
        prism(g, pl.x - 12, pl.y - 10, pl.x + 12, pl.y + 10, 26, 56, { side: 'url(#fpFabric)', t: '#40444f', edge: 'rgba(255, 255, 255, .12)', ew: .5 });
      } });
    });
    // pendant lamps: a cord from the ceiling and a glass bulb
    PLACES.forEach(function (pl) {
      if (pl.kind !== 'bulb') return;
      list.push({ v: V(pl.x, pl.y), draw: function (g) {
        var top = P(pl.x, pl.y, WH + 4), c = P(pl.x, pl.y, pl.z), f = P(pl.x, pl.y, 0);
        s('ellipse', { cx: f[0], cy: f[1], rx: 16, ry: 16 * TILT, fill: '#000', opacity: .25 }, g);
        s('line', { x1: top[0], y1: top[1], x2: c[0], y2: c[1] - 10, stroke: 'rgba(230, 240, 255, .7)', 'stroke-width': 1.4 }, g);
        s('rect', { x: c[0] - 4, y: c[1] - 15, width: 8, height: 7, rx: 1.5, fill: '#c9d3e2' }, g);
        s('circle', { cx: c[0], cy: c[1], r: 10, fill: 'url(#fpBulb)' }, g);
        s('circle', { cx: c[0], cy: c[1] + 1, r: 5, fill: '#fff', class: 'fp-bulbcore', 'data-key': pl.key, opacity: .35 }, g);
      } });
    });
    list.sort(function (a, b) { return a.v - b.v; });
    var g = s('g', {}, svg);
    list.forEach(function (it) { it.draw(g); });
  }

  function labels() {
    var g = s('g', { class: 'fp-labels' }, svg);
    var pos = { living: [300, 290], kitchen: [800, 430], bed: [330, 720], hall: [800, 665], bath: [880, 960] };
    ROOMS.forEach(function (r) {
      var p = P(pos[r.id][0], pos[r.id][1], 0);
      var t = s('text', { x: p[0], y: p[1], 'text-anchor': 'middle', class: 'fp-room' }, g);
      t.textContent = r.name.toUpperCase();
      var c = s('text', { x: p[0], y: p[1] + 22, 'text-anchor': 'middle', class: 'fp-count', 'data-room': r.id }, g);
      c.textContent = '';
    });
  }

  // ------------------------------------------------------------------ light, as it shines
  function ell(g, x, y, z, rx, ry, fill, extra) {
    var c = P(x, y, z), a = { cx: c[0], cy: c[1], rx: rx, ry: ry, fill: fill };
    for (var k in extra || {}) a[k] = extra[k];
    return s('ellipse', a, g);
  }
  function glowFor(pl) {
    var room = roomById(pl.room), d = svg.querySelector('defs'), id = 'fpGrad-' + pl.key, url = 'url(#' + id + ')';
    var floor = s('g', { 'clip-path': 'url(#fpClip-' + pl.room + ')', class: 'fp-glow' }, glowLayer);
    var wall = s('g', { class: 'fp-glow' }, wallGlow);
    var rg = s('radialGradient', { id: id }, d);
    [[0, .85], [.3, .45], [.65, .14], [1, 0]].forEach(function (st) { s('stop', { offset: st[0], 'stop-color': '#fff', 'stop-opacity': st[1] }, rg); });
    if (pl.kind === 'bulb') {
      var R = Math.max(room.w, room.h) * .75;
      ell(floor, pl.x, pl.y, 0, R, R * TILT, url);
      ell(floor, pl.x, pl.y, 0, 150, 150 * TILT, url);
      ell(wall, pl.x, pl.y, pl.z, 34, 34, url);
    } else if (pl.kind === 'ambi') {                                           // the wall around the bedroom TV, and the floor in front
      var span = Math.abs(U(286, 580) - U(84, 580));
      ell(wall, 185, 581, 43, Math.max(70, span * .75), 70, url);
      ell(wall, 185, 581, 43, Math.max(50, span * .55), 40, url);
      ell(floor, 185, 650, 0, 240, 240 * TILT, url);
    } else if (pl.kind === 'rope') {                                          // wavy neon on the wall next to the bedroom door
      var path = 'M' + [730, 760, 790, 820, 850, 880, 910].map(function (y, i) { return P(596, y, 36 + (i % 2 ? 13 : -13)).join(' '); }).join(' L');
      var len = Math.abs(U(596, 910) - U(596, 730));
      ell(wall, 596, 820, 36, Math.max(60, len * .7), 95, url);
      ell(floor, 540, 820, 0, 190, 190 * TILT, url);
      s('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-width': 9, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, wall);
      s('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linejoin': 'round', class: 'fp-core' }, wall);
    } else {                                                                     // strip behind the wardrobe: a line along the wall, light on the floor
      var a = P(pl.x - 60, 1030, 4), b = P(pl.x + 60, 1030, 4), ln = 'M' + a.join(' ') + ' L' + b.join(' ');
      ell(floor, pl.x, 990, 0, 170, 170 * TILT, url);
      s('path', { d: ln, stroke: '#fff', 'stroke-width': 7, 'stroke-linecap': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, wall);
      s('path', { d: ln, stroke: '#fff', 'stroke-width': 2.5, 'stroke-linecap': 'round', class: 'fp-core' }, wall);
    }
    return { g: [floor, wall], grad: rg };
  }

  /** Draws the model for the current turn and puts the device spots where the devices are. */
  function view() {
    var c = [[0, 0], [W, 0], [W, H], [0, H]], xs = [], ys = [];
    c.forEach(function (p) { [-18, WH + 6].forEach(function (z) { var q = P(p[0], p[1], z); xs.push(q[0]); ys.push(q[1]); }); });
    VB = [Math.min.apply(0, xs) - 30, Math.min.apply(0, ys) - 24, 0, 0];
    VB[2] = Math.max.apply(0, xs) + 30 - VB[0];
    VB[3] = Math.max.apply(0, ys) + 50 - VB[1];
    svg.setAttribute('viewBox', VB.map(function (n) { return n.toFixed(1); }).join(' '));
  }
  function paint(withLabels) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    defs();
    base();
    glowLayer = s('g', { class: 'fp-glows' }, svg);
    var dim = s('g', { class: 'fp-dim' }, svg);
    ROOMS.forEach(function (r) { s('polygon', { points: pts(rect3(r.x, r.y, r.x + r.w, r.y + r.h, 0)), class: 'fp-shade', 'data-room': r.id }, dim); });
    if (withLabels) labels();
    solids();
    wallGlow = s('g', { class: 'fp-glows' }, svg);
  }
  function draw() {
    view();
    stage.style.setProperty('--ar', (VB[2] / VB[3]).toFixed(4));
    paint(true);
    PLACES.forEach(function (pl) {
      if (pl.mode === 'licht') pl.glow = glowFor(pl);
      var p = P(pl.x, pl.y, pl.z || 0), b = hot[pl.key];
      b.style.left = ((p[0] - VB[0]) / VB[2] * 100) + '%';
      b.style.top = ((p[1] - VB[1]) / VB[3] * 100) + '%';
    });
  }

  // ------------------------------------------------------------------ the small plan on the home screen
  var mini = null;
  /** Draws the model again into the Start card's own svg, turned for this TV's room; ids get their own prefix. */
  function drawMini() {
    if (!mini) return;
    var keep = { svg: svg, glowLayer: glowLayer, wallGlow: wallGlow, VB: VB, rot: rot };
    svg = mini.svg;
    setRot(defaultRot());
    view();
    paint(false);
    mini.glow = {};
    PLACES.forEach(function (pl) { if (pl.mode === 'licht') mini.glow[pl.key] = glowFor(pl); });
    Array.prototype.forEach.call(svg.querySelectorAll('*'), function (e) {
      if (e.id) e.id = 'm-' + e.id;
      ['fill', 'stroke', 'filter', 'clip-path'].forEach(function (a) { var v = e.getAttribute(a); if (v && v.indexOf('url(#') === 0) e.setAttribute(a, v.replace('url(#', 'url(#m-')); });
    });
    mini.rot = rot;
    svg = keep.svg; glowLayer = keep.glowLayer; wallGlow = keep.wallGlow; VB = keep.VB;
    setRot(keep.rot);
  }
  /** Lights a light's glow in one of the two drawings. */
  function shine(target, glow, key, on, col, k) {
    if (!glow) return;
    glow.g.forEach(function (g) {
      g.style.opacity = k;
      Array.prototype.forEach.call(g.querySelectorAll('.fp-line, .fp-core'), function (e) { e.setAttribute('stroke', col); });
    });
    Array.prototype.forEach.call(glow.grad.children, function (st) { st.setAttribute('stop-color', col); });
    var core = target.querySelector('.fp-bulbcore[data-key="' + key + '"]');
    if (core) { core.setAttribute('fill', on ? col : '#ffffff'); core.setAttribute('opacity', on ? 1 : .35); }
  }
  function mountMini(card) {
    mini = { card: card, svg: s('svg', { class: 'fp-svg', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' }) };
    card.innerHTML = '<span class="plan-head"><span class="plan-title">' + (window.icon ? icon('plan') : '') + 'Wohnung</span><span class="plan-sub"></span></span>';
    card.appendChild(mini.svg);
    card.addEventListener('click', function () { Z.showPage('licht', true); });
    if (built) { drawMini(); update(); }
  }

  /** The model's outline on screen (convex hull of slab and wall tops), for placing the card beside it. */
  function outline() {
    var p = [];
    [[0, 0], [W, 0], [W, H], [0, H]].forEach(function (c) { p.push(P(c[0], c[1], -18), P(c[0], c[1], WH)); });
    p.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var cross = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, lo = [], up = [];
    p.forEach(function (q) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); });
    p.slice().reverse().forEach(function (q) { while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); });
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function inside(poly, x, y) {
    var r = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) r = !r;
    }
    return r;
  }

  function defaultRot() { return Z.state && /wohn|living/i.test(Z.state.room || '') ? 2 : 0; }   // look at the plan as you sit in front of this TV
  function turn() {
    setRot(rot + 1);
    Z.save('fpRot', rot);
    redraw();
  }
  function redraw() {                                                         // new view, faded in
    stage.classList.add('turning');
    draw();
    update();
    requestAnimationFrame(function () { requestAnimationFrame(function () { stage.classList.remove('turning'); }); });
  }
  /** Picking a device in the list turns the plan to the view from that room's TV (Wohnzimmer: from the couch, Schlafzimmer: from the bed). */
  var VIEW_OF = { living: 2, bed: 0 };
  function autoTurn(room) {
    var t = VIEW_OF[room];
    if (t == null || t === rot) return;
    setRot(t);
    redraw();
  }

  function build(host) {
    box = Z.el('div', 'fp');
    stage = Z.el('div', 'fp-stage');
    svg = s('svg', { class: 'fp-svg', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' });
    stage.appendChild(svg);
    PLACES.forEach(function (pl) {
      pl.mode = pl.mode || 'licht';
      var b = Z.el('button', 'fp-spot focusable fp-' + pl.mode);
      b.dataset.key = 'fp:' + pl.key;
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
    rotBtn = Z.el('button', 'fp-rot focusable');
    rotBtn.dataset.key = 'fp:rotate';
    rotBtn.setAttribute('aria-label', 'Grundriss drehen');
    rotBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg><span>Drehen</span>';
    rotBtn.addEventListener('click', turn);
    stage.appendChild(rotBtn);
    panel = Z.el('div', 'fp-pop');                                             // the device card, next to the selected device
    stage.appendChild(panel);
    box.appendChild(stage);
    host.appendChild(box);
    buildList();
    var saved = Z.load('fpRot', null);
    setRot(saved == null ? defaultRot() : +saved);
    draw();
    built = true;
    if (mini) { drawMini(); }
  }

  // ------------------------------------------------------------------ state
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
          : pl.kind === 'soundbar' || pl.kind === 'rear' ? !!(soundbarDev() && soundbarDev().on) : false;
        b.classList.toggle('on', playing);
        b.style.setProperty('--c', '#6b9bf5');
        b.querySelector('.fp-tag').textContent = pl.label;
        listState(pl, pl.label, musicState(pl), playing, '#6b9bf5', false);
        return;
      }
      var d = assigned[pl.key], on = !!(d && d.on && !d.offline);
      var col = d && d.color ? d.color : '#ffd27a', k = on ? .45 + .4 * Math.min(100, d.b || 100) / 100 : 0;
      shine(svg, pl.glow, pl.key, on, col, k);
      if (mini && mini.glow) shine(mini.svg, mini.glow[pl.key], pl.key, on, col, k);
      b.classList.toggle('on', on);
      b.classList.toggle('missing', !d);
      b.classList.toggle('offline', !!(d && d.offline));
      b.style.setProperty('--c', col);
      b.setAttribute('aria-label', (d ? d.name : pl.label) + (on ? ', an' : ', aus'));
      b.querySelector('.fp-tag').textContent = d ? d.name : pl.label;
      listState(pl, d ? d.name : pl.label, !d ? (pl.bt ? 'Bluetooth' : 'nicht gefunden') : d.offline ? 'nicht erreichbar' : on ? 'an' + (d.b != null ? ' · ' + d.b + ' %' : '') : 'aus', on, col, !d || d.offline);
      if (on) perRoom[pl.room] = (perRoom[pl.room] || 0) + 1;
    });
    ROOMS.forEach(function (r) {
      var t = svg.querySelector('.fp-count[data-room="' + r.id + '"]'), n = perRoom[r.id] || 0;
      if (t) t.textContent = n ? n + (n === 1 ? ' LICHT AN' : ' LICHTER AN') : '';
      var sh = svg.querySelector('.fp-shade[data-room="' + r.id + '"]');
      if (sh) sh.style.opacity = n ? 0 : 1;
      var msh = mini && mini.svg.querySelector('.fp-shade[data-room="' + r.id + '"]');
      if (msh) msh.style.opacity = n ? 0 : 1;                                     // rooms without light stay in the dark
    });
    var sn = bathSonos();
    svg.classList.toggle('sonos-playing', !!(sn && sn.playing));
    svg.classList.toggle('tv-playing', !!(tvNow() && tvNow().playing));
    if (mini) {
      if (mini.rot !== defaultRot()) drawMini();                              // the TV's room changed
      mini.svg.classList.toggle('sonos-playing', !!(sn && sn.playing));
      mini.svg.classList.toggle('tv-playing', !!(tvNow() && tvNow().playing));
      var nOn = 0;
      for (var rk in perRoom) nOn += perRoom[rk];
      var parts = [nOn ? nOn + (nOn === 1 ? ' Licht an' : ' Lichter an') : 'Alle Lichter aus'];
      if (sn && sn.playing) parts.push('Sonos spielt');
      if (tvNow() && tvNow().playing) parts.push('Fernseher spielt');
      mini.card.querySelector('.plan-sub').textContent = parts.join(' · ');
    }
    renderExtras(rest);
    renderPop();
  }

  // ------------------------------------------------------------------ the list beside the plan: every device by type and room
  var listBtns = {}, ROOM_ORDER = ['living', 'kitchen', 'bed', 'hall', 'bath'];
  var KIND_ICON = { bulb: 'bulb', ambi: 'tv', rope: 'waves', strip: 'waves', tv: 'tv', soundbar: 'speaker', sonos: 'music' };
  function buildList() {
    var host = document.getElementById('planList');
    if (!host) return;
    host.innerHTML = '';
    [['licht', 'Licht'], ['musik', 'Musik']].forEach(function (grp) {
      host.appendChild(Z.el('div', 'fpl-type', grp[1]));
      ROOM_ORDER.forEach(function (rid) {
        var items = PLACES.filter(function (p) { return p.mode === grp[0] && p.room === rid && !p.sub; });
        if (!items.length) return;
        host.appendChild(Z.el('div', 'fpl-room', roomById(rid).name));
        items.forEach(function (pl) {
          var b = Z.el('button', 'fpl-item focusable');
          b.dataset.key = 'fpl:' + pl.key;
          b.innerHTML = '<span class="fpl-ic">' + (window.icon ? icon(KIND_ICON[pl.kind] || 'bulb') : '') + '</span><span class="fpl-text"><b></b><i></i></span>';
          b.addEventListener('focus', function () { autoTurn(pl.room); select(pl.key); });
          b.addEventListener('click', function () { if (pl.mode === 'licht') toggle(pl); else musicToggle(pl); });
          if (pl.mode === 'licht') {
            b.dataset.hold = '1';
            b.addEventListener('hold', function () { startDim(pl); });
          }
          host.appendChild(b);
          listBtns[pl.key] = b;
        });
      });
    });
  }
  function listState(pl, name, state, on, col, off) {
    var b = listBtns[pl.key];
    if (!b) return;
    b.querySelector('b').textContent = name;
    b.querySelector('i').textContent = state;
    b.classList.toggle('on', !!on);
    b.classList.toggle('off', !!off);
    b.classList.toggle('sel', pl.key === selected);
    b.style.setProperty('--c', col || '#ffd27a');
  }
  function musicState(pl) {
    if (pl.kind === 'tv') { var np = tvNow(); return np && np.title ? (np.playing ? 'spielt' : 'pausiert') + ' · ' + (np.app || np.title) : 'nichts läuft'; }
    if (pl.kind === 'soundbar' || pl.kind === 'rear') {
      var sb = soundbarDev();
      return !sb ? 'nicht verbunden' : sb.offline || !sb.on ? 'aus' : sb.muted ? 'stumm' : 'an · Lautstärke ' + (sb.volume != null ? sb.volume : '–');
    }
    if (pl.kind === 'sonos') { var sp = bathSonos(); return !sp ? 'nicht gefunden' : sp.playing ? 'spielt' + (sp.title ? ' · ' + sp.title : '') : sp.asleep ? 'schläft' : 'pausiert'; }
    return '';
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
  /** Card head: the product as it looks (lit in its colour when on), then its name and state. */
  function head(title, sub, color, on, kind, photo) {
    var hero = Z.el('div', 'fp-hero' + (on ? ' on' : ''));
    if (color) hero.style.setProperty('--c', color);
    hero.innerHTML = Z.productArt ? Z.productArt(kind, { color: color, on: on }) : '';
    if (photo) {                                                               // the device's own picture (Sonos has one), if it loads
      var im = new Image();
      im.className = 'fp-photo';
      im.onload = function () { hero.innerHTML = ''; hero.appendChild(im); };
      im.src = photo;
    }
    panel.appendChild(hero);
    var h = Z.el('div', 'fp-head');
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
      : d.offline ? 'nicht erreichbar' : d.on ? 'an' + (d.b != null ? ' · ' + d.b + ' %' : '') : 'aus'), d && d.on ? d.color : null, d && d.on, pl.kind));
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
    panel.appendChild(btn('fp-more', 'Einstellungen ☰', 'fp-b fp-link', function () { Z.openSheet(d.id); }));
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
      panel.appendChild(head(pl.label, np && np.title ? (np.app || 'Läuft') + (np.playing ? ' · spielt' : ' · pausiert') : 'Nichts läuft', '#6b9bf5', !!(np && np.playing), 'tv'));
      player(np, function (a) { Z.tvMedia.action(a === 'prev' ? 'previous' : a); setTimeout(update, 700); });
      if (Z.audio) {
        volume(lv, function (d) { Z.audio.change(d); setTimeout(update, 400); }, function () { Z.audio.mute(); setTimeout(update, 400); });
        var src = Z.audio.sources(), cur = Z.audio.current(), i = src.map(function (x) { return x.id; }).indexOf(cur);
        panel.appendChild(btn('fp-src', 'Ton über: ' + (src[i] ? src[i].name : 'Fernseher') + ' ›', 'fp-b fp-link', function () {
          var next = src[(i + 1) % src.length]; Z.audio.select(next.id); setTimeout(update, 500);
        }));
      }
    } else if (pl.kind === 'soundbar' || pl.kind === 'rear') {
      var sb = soundbarDev(), art = pl.kind;
      if (!sb) {
        panel.appendChild(head(pl.label, 'Samsung · nicht verbunden', null, false, art));
        panel.appendChild(Z.el('p', 'fp-note', 'Handy-App → Mehr → Geräte → Samsung-Soundbar → Suchen.'));
        return;
      }
      var L = function (x) { return (sb.labels || {})[x] || x; };
      panel.appendChild(head(pl.kind === 'rear' ? pl.label + ' · ' + sb.name : sb.name, sb.offline ? 'aus – geht mit dem Fernseher an' : sb.on ? (sb.muted ? 'stumm' : 'Lautstärke ' + (sb.volume != null ? sb.volume : '–')) + (sb.input ? ' · ' + L(sb.input) : '') : 'aus', '#6b9bf5', sb.on, art));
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
      if (!sp) { panel.appendChild(head('Sonos', 'Bad · nicht gefunden', null, false, 'sonos')); return; }
      panel.appendChild(head('Sonos · ' + sp.room, sp.asleep ? 'schläft' : sp.playing ? 'spielt' : 'pausiert', '#6b9bf5', sp.playing, 'sonos', sp.icon));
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
    if (!pl) pl = PLACES[0];
    selected = pl.key;
    Z.keepFocus(function () {
      panel.innerHTML = '';
      if (pl.mode === 'licht') lightCard(pl); else musicCard(pl);
    });
    var spot = hot[pl.key], st = stage;
    var sw = st.offsetWidth || 900, sh = st.offsetHeight || 500, x = parseFloat(spot.style.left) / 100 * sw, y = parseFloat(spot.style.top) / 100 * sh;
    var w = panel.offsetWidth || 320, h = panel.offsetHeight || 200, m = 8, topR = rotBtn.offsetTop + rotBtn.offsetHeight + 12;
    // the card goes where it covers the least of the model – one of the four corners of the stage – and nearest the device
    var hull = outline().map(function (q) { return [(q[0] - VB[0]) / VB[2] * sw, (q[1] - VB[1]) / VB[3] * sh]; });
    var best = null, gap = 34, cy = Math.max(m, Math.min(sh - h - m, y - h / 2));
    var cands = [], cl = function (v) { return Math.max(m, Math.min(sh - h - m, v)); }, cx = Math.max(m, Math.min(sw - w - m, x - w / 2));
    [cy, cl(y - 40), cl(y - h + 40)].forEach(function (yy) { cands.push([x + gap, yy], [x - gap - w, yy]); });   // beside the device, a few heights
    cands.push([cx, y + gap], [cx, y - gap - h], [m, m], [sw - w - m, topR], [m, sh - h - m], [sw - w - m, sh - h - m]);
    cands.forEach(function (c, ci) {
      if (c[0] < m - 1 || c[0] + w > sw - m + 1 || c[1] < m - 1 || c[1] + h > sh - m + 1) return;   // must stay on the stage
      if (c[0] + w > sw - (rotBtn.offsetWidth + 16) && c[1] < topR) return;                           // not over the Drehen button
      var cover = 0, i, j;
      for (i = 0; i < 6; i++) for (j = 0; j < 5; j++) if (inside(hull, c[0] + w * (i + .5) / 6, c[1] + h * (j + .5) / 5)) cover++;
      var hidden = 0;
      PLACES.forEach(function (q) {                                             // never cover a device, least of all the chosen one
        var e = hot[q.key], qx = parseFloat(e.style.left) / 100 * sw, qy = parseFloat(e.style.top) / 100 * sh;
        if (qx > c[0] - 16 && qx < c[0] + w + 16 && qy > c[1] - 16 && qy < c[1] + h + 16) hidden += q.key === pl.key ? 100 : 1;
      });
      var ex = Math.max(c[0], Math.min(c[0] + w, x)), ey = Math.max(c[1], Math.min(c[1] + h, y));
      var dist = Math.hypot(ex - x, ey - y) / sw;                               // length of the line to the card
      var score = hidden * 2.5 + cover * .1 + dist * 60;              // a short line matters most; covering others briefly is fine
      if (!best || score < best.score) best = { score: score, x: c[0], y: c[1] };
    });
    if (!best) best = { x: m, y: m };
    var px = best.x, py = best.y, toLeft = px + w / 2 < x, vert = x > px && x < px + w;   // left of / right of / above or below the device
    panel.classList.toggle('left', toLeft);
    panel.classList.toggle('vert', vert);
    panel.style.left = px + 'px';
    panel.style.top = py + 'px';
    panel.style.setProperty('--ay', Math.max(18, Math.min(h - 18, y - py)) + 'px');
    // a fine line from the device to the card
    var ex = vert ? x : toLeft ? px + w : px, ey = vert ? (py > y ? py : py + h) : Math.max(py + 18, Math.min(py + h - 18, y));
    if (!wire) { wire = Z.el('span', 'fp-wire'); st.appendChild(wire); }
    var dx = ex - x, dy = ey - y, len = Math.hypot(dx, dy);
    wire.style.left = x + 'px';
    wire.style.top = y + 'px';
    wire.style.width = Math.max(0, len - 16) + 'px';
    wire.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad) translateX(16px)';
    Array.prototype.forEach.call(st.querySelectorAll('.fp-spot'), function (b) { b.classList.toggle('sel', b === spot); });
    for (var k in listBtns) listBtns[k].classList.toggle('sel', k === pl.key);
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
    else if (pl.kind === 'soundbar' || pl.kind === 'rear') { if (soundbarDev()) { Z.soundbar.act('sb', 'mute'); setTimeout(update, 700); } }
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

  /** The plan lives on the Wohnung page (lights and music together). */
  function page(name) {
    if (!built || name !== 'licht') return;
    selected = selected || null;
    update();
  }

  /** ☰ on a light (in the plan, the list or its card) opens its full settings: brightness, colour, scenes, timers. */
  function menuKey(a) {
    var k = (a && a.dataset && a.dataset.key) || '', key = null;
    if (k.indexOf('fp:') === 0) key = k.slice(3);
    else if (k.indexOf('fpl:') === 0) key = k.slice(4);
    else if (a && a.closest && a.closest('.fp-pop')) key = selected;
    var pl = PLACES.filter(function (p) { return p.key === key; })[0], d = key && assigned[key];
    if (!pl || pl.mode !== 'licht' || !d || !Z.openSheet) return false;
    Z.openSheet(d.id);
    return true;
  }

  Z.floorplan = {
    menu: menuKey,
    mountMini: mountMini,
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
  var pc = document.getElementById('planCard');
  if (pc) Z.floorplan.mountMini(pc);
  setInterval(function () {
    var p1 = document.getElementById('pageLicht'), p0 = document.getElementById('pageStart');
    if (!document.hidden && ((p1 && !p1.hidden) || (p0 && !p0.hidden && pc && !pc.hidden))) Z.floorplan.update();
  }, 4000);
})();
