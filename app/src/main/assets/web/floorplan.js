/* TV2K – floor plan of the flat on the Licht and Musik pages.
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
  // v37.10 preview: "solid" – thick matte walls, dark floors with a fine grid and soft shadows (like the Roborock map), in our colours
  var SOLID = !/[?&]plan=glass/.test(location.search) && Z.load('planStyle', 'solid') !== 'glass';   // v37.11: solid is the default
  var W = 1000, H = 1040, T = SOLID ? 24 : 12, WH = SOLID ? 96 : 70, CX = W / 2, CY = H / 2;        // plan size, wall thickness and height
  var TILT = SOLID ? .52 : .56, KZ = SOLID ? 1.05 : .95;                    // how flat we look onto the plan, how tall walls appear
  var rot = 0, cs = 1, sn = 0, VB = [0, 0, 1, 1];

  /** View: the plan turned by rot × 90° (+30° so we see two sides of every wall), seen from the front and above. */
  function setRot(r) { rot = (r + 4) % 4; var a = (rot * 90 + 30) * Math.PI / 180; cs = Math.cos(a); sn = Math.sin(a); }
  function setAngle(deg) { var a = deg * Math.PI / 180; cs = Math.cos(a); sn = Math.sin(a); }   // v35.8: any angle (the turning plan)
  function U(x, y) { return (x - CX) * cs - (y - CY) * sn; }
  function V(x, y) { return (x - CX) * sn + (y - CY) * cs; }                // depth: small = far away
  function P(x, y, z) { return [U(x, y), V(x, y) * TILT - (z || 0) * KZ]; }
  function pts(list) { return list.map(function (p) { var q = P(p[0], p[1], p[2] || 0); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); }
  function faces(nx, ny) { return nx * sn + ny * cs > .001; }               // does a wall face with this normal look at us?

  var ROOMS = [
    { id: 'living', name: 'Wohnzimmer', floor: 'wood', x: 0, y: 0, w: 600, h: 570 },
    { id: 'kitchen', name: 'Küche', floor: 'tile', x: 600, y: 0, w: 400, h: 570 },
    { id: 'bed', name: 'Schlafzimmer', floor: 'wood', x: 0, y: 570, w: 600, h: 470 },
    { id: 'hall', name: 'Flur', floor: 'tile', x: 600, y: 570, w: 400, h: 185 },
    { id: 'bath', name: 'Bad', floor: 'tile', x: 600, y: 755, w: 400, h: 285 }
  ];
  var WALLS = [
    [0, 0, 1000, 0], [0, 0, 0, 1040], [0, 1040, 1000, 1040], [1000, 0, 1000, 610], [1000, 720, 1000, 1040],
    // the inner walls meet in one clean cross: x = 600 and y = 570 straight through
    [600, 0, 600, 320], [600, 440, 600, 610], [600, 700, 600, 1040],
    [0, 570, 444, 570], [598, 570, 680, 570], [760, 570, 1000, 570],   // v45.1: the door living ↔ bedroom ~90 cm, right after the sideboard's end (owner)
    [600, 755, 750, 755], [830, 755, 1000, 755]
  ];
  // windows: [wall index, from, to] along the wall
  var WINDOWS = [[1, 80, 205], [1, 313, 435], [0, 754, 842], [1, 714, 838]];

  /** v42: a smooth curve through points (Catmull-Rom), sampled: [[a, b], …] → many points. */
  function smooth(q, n) {
    var out = [];
    for (var i = 0; i < q.length - 1; i++) {
      var p0 = q[Math.max(0, i - 1)], p1 = q[i], p2 = q[i + 1], p3 = q[Math.min(q.length - 1, i + 2)];
      for (var k = 0; k < n; k++) {
        var s1 = k / n, s2 = s1 * s1, s3 = s2 * s1;
        out.push([0, 1].map(function (j) { return .5 * (2 * p1[j] + (-p0[j] + p2[j]) * s1 + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * s2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * s3); }));
      }
    }
    out.push(q[q.length - 1]);
    return out;
  }
  /** The neon rope in the glass model: its wave on the wall (walls are 70 high for about 250 cm). */
  function ropePath() {
    var w = PLACES.filter(function (p) { return p.key === 'rope'; })[0].wave;
    return 'M' + smooth(w.pts, 8).map(function (q) { return P(w.x, q[0], q[1] * 70 / 250).join(' '); }).join(' L');
  }

  var PLACES = [
    // v44.4: the white shelf (a metal frame of cubes) is a room divider: its short end against the wall opposite the TV, it stands out
    // into the room between the couch and the armchair (seen from the TV: right of the couch) – ≈ 40 cm wide, 120 cm long, 2 m high.
    // Its Govee strip "Regal LED" (H612F) runs up its end at the wall and along its top, on the couch's side only
    { key: 'regal', room: 'living', kind: 'shelf', x: 400, y: 105, z: 60, prefer: /regal/i, match: /regal|shelf/i, label: 'Regal LED',
      draw: { line: [[367, 4], [367, 209]] }, rise: { at: [367, 4], cm: [0, 200] }, shelf: { box: [366, 2, 435, 209], cm: [40, 120, 200] } },
    { key: 'kitchen', room: 'kitchen', kind: 'bulb', x: 790, y: 270, z: 46, match: /k(ü|ue)che|kitchen/i, label: 'Küche' },
    { key: 'bedroom', room: 'bed', kind: 'bulb', x: 300, y: 820, z: 46, match: /schlafzimmer|bedroom/i, label: 'Schlafzimmer' },
    // v37.12: the Ambilight round the living-room TV (WiZ sync box) – before the bedroom one, so that one keeps its Govee light.
    // frame: [y, x from, x to, z from, z to] round the TV; floor: where its light falls on the floor
    { key: 'ambi-living', room: 'living', kind: 'ambi', x: 189, y: 553, z: 74, frame: [553.5, 22, 356, 19, 71], floor: [189, 480],
      prefer: /ambilight\s*wohnzimmer/i, match: /ambilight\s*wohnzimmer/i, label: 'Ambilight', draw: { line: [[22, 563], [356, 563]] }, with: 'tv-living',
      device: { art: 'syncbox', at: [58, 530] }, sides: 4 },   // v42: the Philips HDMI Sync Box with TV Backlight (Connected by WiZ), on the TV board; its light runs on all four sides of the TV
    { key: 'ambi', room: 'bed', kind: 'ambi', x: 185, y: 578, z: 66, frame: [576.5, 80, 290, 23, 63], floor: [185, 640],
      match: /backlight|ambi|fernseh|\btv\b/i, label: 'TV-Hintergrund', draw: { line: [[80, 575], [290, 575]] }, with: 'tv-bed' },
    // v42: the rope on the wall by the door (x = 600): from low on the right (seen from the room) in soft waves up to the upper
    // left corner, over the door; wave: [y, height cm] along that wall, drawn as one smooth curve
    { key: 'rope', room: 'bed', kind: 'rope', x: 593, y: 780, z: 36, match: /neon|rope/i, label: 'Neon Rope',
      wave: { x: 593, pts: [[995, 30], [935, 82], [880, 72], [830, 122], [795, 178], [770, 224], [700, 233], [640, 228], [580, 240]] },   // it climbs before the door and runs above it (door ≈ y 574–726, 2.05 m high)
      draw: { line: [[586, 995], [586, 580]] } },
    // the two strips behind the wardrobe: together a frame on the wall, each lighting three sides of its half – no light where
    // the halves meet. Seen from the room (facing that wall), Schrank Links is the left half (east), Schrank Rechts the right
    { key: 'strip1', room: 'bed', kind: 'strip', x: 475, y: 1033, z: 35, inner: 400, outer: 550, prefer: /schrank\s*links/i, match: /schrank\s*links|streifen\s*1|strip\s*1|links/i, label: 'Schrank Links', bt: true, draw: { line: [[402, 1028], [550, 1028]] } },   // H6125, Bluetooth
    { key: 'strip2', room: 'bed', kind: 'strip', x: 325, y: 1033, z: 35, inner: 400, outer: 250, prefer: /schrank\s*rechts/i, match: /schrank\s*rechts|streifen\s*2|strip\s*2|rechts/i, label: 'Schrank Rechts', bt: true, draw: { line: [[250, 1028], [398, 1028]] } },
    { key: 'tv-living', mode: 'musik', room: 'living', kind: 'tv', x: 189, y: 556, z: 45, label: 'Fernseher Wohnzimmer', draw: { box: [26, 553, 352, 560] }, cm: [189, 108],   // Hisense 85", on its feet on the sideboard
      board: { x: [4, 440], cm: 50, low: [372, 440, 42], open: [113, 181] } },   // v42: the sideboard along the whole wall up to the bedroom door (plan x; height cm; lower step by the door; the sub's open shelf)
    { key: 'soundbar', mode: 'musik', room: 'living', kind: 'soundbar', x: 190, y: 550, z: 12, label: 'Soundbar', draw: { box: [86, 542, 294, 549] }, with: 'tv-living', cm: [122, 7] },   // Samsung Q930: bar on the sideboard, sub in its open shelf
    // the Xbox Series S (white) lying on the floor in front of the TV wall, right of the soundbar
    { key: 'xbox', mode: 'musik', room: 'living', kind: 'xbox', x: 408, y: 540, z: 12, label: 'Xbox Series S', draw: { box: [384, 527, 431, 553] }, with: 'tv-living', lying: true },   // v42: lying flat on the sideboard's lower step by the door (seen from the couch: its left end)
    // the soundbar's two rear speakers, left and right of the couch against the back wall (seen from the couch, looking at the TV):
    // the left one in line with the left edge of the TV – v44: since the air purifier stands there, just right of it
    { key: 'rear-l', mode: 'musik', room: 'living', kind: 'rear', x: 266, y: 70, z: 41, label: 'Rear links', sub: true, minor: true, draw: { box: [254, 22, 278, 40] } },   // v44.1: right of the shelf (seen from the couch)
    // v44.9: the Levoit Eleva 300X (Ø 23.8 cm, 38.3 cm high, VeSync cloud – levoit.js) replaces the Govee H7127. Too tall for the
    // shelf: it stands on the floor right in front of the shelf's free end, as its continuation into the room (centred on the shelf)
    { key: 'purifier', mode: 'musik', room: 'living', kind: 'purifier', x: 400, y: 232, z: 19, label: 'Luftreiniger', match: /luft|purif|reinig|eleva|levoit/i,
      draw: { box: [380, 211, 421, 252] }, cm: [24, 38] },
    // v48.6/48.10: the HomePod mini (white; home hub for Apple Home, Ø 9.8 cm, 8.4 cm high) in the white shelf (owner, 2026-12-12):
    // the compartment at the wall, third from the bottom (≈ 67 cm up). v48.11: drawn on the plan, the wall view and its card (plan3d.js)
    { key: 'homepod', mode: 'musik', room: 'living', kind: 'homepod', x: 400, y: 36, z: 71, label: 'HomePod', draw: { box: [392, 28, 408, 44] }, cm: [10, 8],
      inShelf: { key: 'regal', cm: 67 } },                                 // v48.11: drawn now (the design chat's art) – artPending removed
    { key: 'rear-r', mode: 'musik', room: 'living', kind: 'rear', x: 40, y: 70, z: 41, label: 'Rear rechts', sub: true, minor: true, draw: { box: [28, 22, 52, 40] } },
    { key: 'tv-bed', mode: 'musik', room: 'bed', kind: 'tv', x: 185, y: 581, z: 40, label: 'Fernseher Schlafzimmer', minor: true, draw: { box: [80, 578, 290, 584] }, cm: [123, 71],   // Fire TV 4-Series 55", flat on the wall
      bar: { cm: [100, 7], gap: 12, sub: true } },   // v42: a Samsung soundbar 12 cm below it (model open: 100 cm wide assumed), its sub on the floor below
    { key: 'sonos', mode: 'musik', room: 'bath', kind: 'sonos', x: 974, y: 812, z: 8, label: 'Sonos',
      stand: { kind: 'tallcab', cm: [34, 172], box: [948, 782, 1000, 842] } },   // v42: the Roam 2 on top of the tall cabinet, on the left as you come in
    // v37.9: the Roborock S5 Max on its charging dock, against the window wall below the first window next to the TV wall
    { key: 'robot', mode: 'musik', room: 'living', kind: 'robot', x: 34, y: 385, z: 6, label: 'Saugroboter' },
    // v44.8: the radiators under the windows (and in the bathroom opposite the door), each with its Kasa thermostat (heating.js).
    // Panel radiators ~60 cm high, ~15 cm above the floor; z is the height of their middle. match: the thermostat's name in the Kasa app.
    { key: 'heat-wz-r', mode: 'musik', room: 'living', kind: 'radiator', x: 14, y: 142, z: 45, label: 'Heizung rechts', match: /\bwz\b.*rechts|wohn.*rechts|rechts.*\bwz\b/i,
      draw: { box: [4, 92, 18, 192] }, cm: [100, 60] },                    // under the window by the sofa
    { key: 'heat-wz-l', mode: 'musik', room: 'living', kind: 'radiator', x: 14, y: 374, z: 45, label: 'Heizung links', match: /\bwz\b.*links|wohn.*links|links.*\bwz\b/i,
      draw: { box: [4, 324, 18, 424] }, cm: [100, 60], pending: 'Thermostat bestellt' },   // under the window by the TV (robot dock in front)
    { key: 'heat-sz', mode: 'musik', room: 'bed', kind: 'radiator', x: 14, y: 776, z: 45, label: 'Heizung', match: /\bsz\b|schlaf/i,
      draw: { box: [4, 726, 18, 826] }, cm: [100, 60] },
    { key: 'heat-bz', mode: 'musik', room: 'bath', kind: 'radiator', x: 850, y: 1026, z: 125, label: 'Heizung', match: /\bbz\b|bad/i, towel: true,
      draw: { box: [805, 1022, 895, 1036] }, cm: [60, 160] },             // on the wall opposite the door, a little left of the middle (seen from the door);
                                                                           // v45: a tall white towel radiator (Handtuchheizkörper, owner's photo): ~60 × 160 cm, hung high – ~45 cm free below (owner)
    { key: 'heat-k', mode: 'musik', room: 'kitchen', kind: 'radiator', x: 798, y: 14, z: 45, label: 'Heizung Küche', minor: true,
      draw: { box: [758, 4, 838, 18] }, cm: [80, 60], noThermostat: 'aus · hier hängt der Raumregler der Therme' }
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
    var g2 = s('filter', { id: 'fpGlowWide', x: '-60%', y: '-60%', width: '220%', height: '220%' }, d);
    s('feGaussianBlur', { stdDeviation: 13 }, g2);
    if (SOLID) {                                                                // matte walls, lit from one side
      lin(d, 'fpSolidN', 0, 1, [[0, '#353945'], [1, '#22252d']]);
      lin(d, 'fpSolidS', 0, 1, [[0, '#2e313b'], [1, '#1b1d24']]);
      lin(d, 'fpSolidW', 0, 1, [[0, '#3a3f4c'], [1, '#262933']]);
      lin(d, 'fpSolidE', 0, 1, [[0, '#2a2d36'], [1, '#17191f']]);
      lin(d, 'fpSolidFloor', 1, 1, [[0, '#1d2029'], [1, '#16181f']]);
      var lamp = s('radialGradient', { id: 'fpSolidLamp', cx: .5, cy: .5, r: .5 }, d);
      [[0, '#7f9bdc', .16], [1, '#7f9bdc', 0]].forEach(function (st) { s('stop', { offset: st[0], 'stop-color': st[1], 'stop-opacity': st[2] }, lamp); });
      var ao = s('filter', { id: 'fpAO', x: '-30%', y: '-30%', width: '160%', height: '160%' }, d);
      s('feGaussianBlur', { stdDeviation: 9 }, ao);
    }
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
    if (SOLID) prism(s('g', {}, svg), -T / 2, -T / 2, W + T / 2, H + T / 2, -10, 0, { side: '#0e0f13', t: '#16181f', edge: 'none' });
    else prism(s('g', {}, svg), 0, 0, W, H, -18, 0, { side: 'url(#fpSlab)', t: 'rgba(22, 34, 78, .55)', edge: 'rgba(190, 215, 255, .55)', ew: 1.2 });
    var fl = s('g', {}, svg);
    ROOMS.forEach(function (r) {
      s('polygon', { points: pts(rect3(r.x, r.y, r.x + r.w, r.y + r.h, 0)), fill: SOLID ? 'url(#fpSolidFloor)' : 'url(#fpFloor' + (r.floor === 'wood' ? 'Wood' : 'Tile') + ')',
        stroke: SOLID ? 'none' : 'rgba(170, 205, 255, .22)', 'stroke-width': 1 }, fl);
    });
    if (SOLID) {                                                                 // soft shadow where floor meets wall
      var lc = P(W / 2, H / 2, 0);                                               // a soft light in the middle of the flat
      s('ellipse', { cx: lc[0], cy: lc[1], rx: W * .55, ry: W * .55 * TILT, fill: 'url(#fpSolidLamp)' }, svg);
      var grid = s('g', { stroke: '#5b6fa8', 'stroke-width': .7, opacity: .28, 'stroke-dasharray': '3 4' }, svg), st = 24, gx, gy;   // the dashed grid of the map
      for (gy = st; gy < H; gy += st) s('polyline', { points: pts([[0, gy], [W, gy]]) }, grid);
      for (gx = st; gx < W; gx += st) s('polyline', { points: pts([[gx, 0], [gx, H]]) }, grid);
      var aog = s('g', { filter: 'url(#fpAO)', stroke: '#000', 'stroke-width': T + 34, opacity: .5, 'stroke-linecap': 'square' }, svg);
      WALLS.forEach(function (w) { s('polyline', { points: pts([[w[0], w[1]], [w[2], w[3]]]) }, aog); });
      return;
    }
    // a fine grid on the floors – boards in the rooms, tiles in kitchen, hall and bath
    var lines = s('g', { stroke: '#cfe0ff', 'stroke-width': .8, opacity: .1 }, svg);
    ROOMS.forEach(function (r) {
      var step = r.floor === 'wood' ? 48 : 64, x, y;
      for (y = r.y + step; y < r.y + r.h - 4; y += step) s('polyline', { points: pts([[r.x, y], [r.x + r.w, y]]) }, lines);
      if (r.floor === 'tile') for (x = r.x + step; x < r.x + r.w - 4; x += step) s('polyline', { points: pts([[x, r.y], [x, r.y + r.h]]) }, lines);
    });
  }

  var GLASS = SOLID
    ? { n: '#2d3039', s: '#24262e', w: '#34373f', e: '#1f2127', side: '#24262e', t: '#42464f',
        edge: 'none', tedge: 'rgba(170, 185, 220, .22)', ew: .7 }
    : { side: 'url(#fpWallFace)', t: 'url(#fpWallTop)', edge: 'rgba(225, 238, 255, .55)', tedge: 'rgba(255, 255, 255, .9)', ew: .9 };

  /** Everything that stands in the room, far to near: walls, TVs, soundbar, Sonos, the lamps. */
  function stripPath(pl) {                                                     // top, outer side, bottom – not the side in the middle
    return 'M' + [[pl.inner, 64], [pl.outer, 64], [pl.outer, 6], [pl.inner, 6]].map(function (q) { return P(q[0], 1033, q[1]).join(' '); }).join(' L');
  }
  function dev(g, key) { return s('g', { class: 'fp-dev', 'data-dev': key }, g); }
  /** v37.10 solid walls: cut into short pieces so far-to-near drawing is right everywhere; the cut faces inside a wall are not drawn. */
  function solidWalls(list) {
    WALLS.forEach(function (w, i) {
      var vert = w[0] === w[2], a0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]), a1 = vert ? Math.max(w[1], w[3]) : Math.max(w[0], w[2]);
      var c = vert ? w[0] : w[1], h = T / 2, from = a0 - h, to = a1 + h, n = Math.max(1, Math.ceil((to - from) / 36));
      // outer walls between us and the rooms are cut lower (like a doll's house), so what stands by them stays visible
      var on = vert ? (c === 0 ? [-1, 0] : c === W ? [1, 0] : null) : (c === 0 ? [0, -1] : c === H ? [0, 1] : null);
      var zTop = on && faces(on[0], on[1]) ? WH * .22 : WH;
      for (var k = 0; k < n; k++) (function (k) {
        var p0 = from + (to - from) * k / n, p1 = from + (to - from) * (k + 1) / n;
        var e0 = k === 0 ? p0 : p0 - .9, e1 = k === n - 1 ? p1 : p1 + .9;      // a hair of overlap: no seams between the pieces
        var box = vert ? [c - h, e0, c + h, e1] : [e0, c - h, e1, c + h];
        list.push({ v: V((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), draw: function (g) {
          var x0 = box[0], y0 = box[1], x1 = box[2], y1 = box[3], z1 = zTop;
          var sidesList = [[0, -1, [[x0, y0, 0], [x1, y0, 0], [x1, y0, z1], [x0, y0, z1]], GLASS.n, !vert || k === 0],
            [0, 1, [[x0, y1, 0], [x1, y1, 0], [x1, y1, z1], [x0, y1, z1]], GLASS.s, !vert || k === n - 1],
            [-1, 0, [[x0, y0, 0], [x0, y1, 0], [x0, y1, z1], [x0, y0, z1]], GLASS.w, vert || k === 0],
            [1, 0, [[x1, y0, 0], [x1, y1, 0], [x1, y1, z1], [x1, y0, z1]], GLASS.e, vert || k === n - 1]];
          sidesList.forEach(function (q) {
            if (!q[4] || !faces(q[0], q[1])) return;
            s('polygon', { points: pts(q[2]), fill: q[3], stroke: q[3], 'stroke-width': .6, 'stroke-linejoin': 'round' }, g);   // same-colour stroke hides the seams
            WINDOWS.forEach(function (o) {                                        // windows: glass on the side we see
              if (o[0] !== i || (vert ? q[0] === 0 : q[1] === 0)) return;
              var lo = Math.max(o[1], p0), hi = Math.min(o[2], p1);
              if (hi <= lo) return;
              var pl = vert ? q[2][0][0] : q[2][0][1];
              var zt = Math.min(z1 - 8, WH - 14);
              var gq = vert ? [[pl, lo, 16], [pl, hi, 16], [pl, hi, zt], [pl, lo, zt]] : [[lo, pl, 16], [hi, pl, 16], [hi, pl, zt], [lo, pl, zt]];
              s('polygon', { points: pts(gq), fill: '#3e4a68', stroke: '#3e4a68', 'stroke-width': .6 }, g);
            });
          });
          s('polygon', { points: pts(rect3(x0, y0, x1, y1, z1)), fill: GLASS.t, stroke: GLASS.t, 'stroke-width': .6 }, g);
        } });
      })(k);
    });
  }
  function solids() {
    var list = [];
    if (SOLID) solidWalls(list);
    else WALLS.forEach(function (w, i) {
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
    // v37.12: the Ambilight round the living-room TV: a faint line until it is on
    list.push({ v: V(189, 556) - .5, draw: function (g0) {
      var g = dev(g0, 'ambi-living');
      s('polygon', { points: pts([[22, 553.5, 19], [356, 553.5, 19], [356, 553.5, 71], [22, 553.5, 71]]), fill: 'none', stroke: 'rgba(225, 238, 255, .22)', 'stroke-width': 1.4 }, g);
    } });
    // Wohnzimmer: the 85" TV almost as wide as the wall, its screen towards the room
    list.push({ v: V(189, 556), draw: function (g0) {
      var g = dev(g0, 'tv-living');
      prism(g, 26, 554, 352, 560, 22, 68, { side: 'url(#fpBlack)', t: '#3a3e48', n: 'url(#fpScreen)', edge: 'rgba(255, 255, 255, .12)', ew: .6 });
      if (faces(0, -1)) {
        s('polygon', { points: pts(rect3(30, 554, 348, 554, 0).map(function (p, k) { return [p[0], p[1], k < 2 ? 25 : 65]; })), fill: 'url(#fpLive)', class: 'fp-tvlive' }, g);
        s('polygon', { points: pts([[40, 554, 64], [150, 554, 64], [90, 554, 26], [40, 554, 26]]), fill: '#fff', opacity: .05 }, g);
      }
    } });
    // the soundbar on the wall below it: fabric front, a small status light
    list.push({ v: V(190, 552) + .5, draw: function (g0) {
      var g = dev(g0, 'soundbar');
      prism(g, 96, 548, 284, 558, 7, 16, { side: '#181a20', n: 'url(#fpFabric)', t: '#40444f', edge: 'rgba(255, 255, 255, .1)', ew: .5 });
      if (faces(0, -1)) { var l = P(270, 548, 11.5); s('circle', { cx: l[0], cy: l[1], r: 2, fill: '#86e3a4', class: 'fp-led' }, g); }
    } });
    // the Xbox Series S, white, lying flat on the floor in front of the TV wall: its big round black vent on top;
    // while it is on, its front light glows and a soft green light lies under it
    list.push({ v: V(309, 534), draw: function (g0) {
      var g = dev(g0, 'xbox'), f = P(309, 534, 0), t = P(316, 534, 7.5);
      s('ellipse', { cx: f[0], cy: f[1], rx: 26, ry: 26 * TILT, fill: '#5ee07a', opacity: 0, filter: 'url(#fpGlow)', class: 'fp-xbox-halo' }, g);
      s('ellipse', { cx: f[0], cy: f[1], rx: 20, ry: 20 * TILT, fill: '#000', opacity: .3 }, g);
      // 27.5 × 15.1 × 6.5 cm, lying: the vent (two thirds of the short side) towards one end of the top
      prism(g, 293, 525, 325, 543, 0, 7.5, { side: '#d9dde4', t: '#f4f5f8', n: '#e6e9ee', edge: 'rgba(0, 0, 0, .25)', ew: .5 });
      s('ellipse', { cx: t[0], cy: t[1], rx: 6, ry: 6 * TILT, fill: '#15161a' }, g);
      s('ellipse', { cx: t[0], cy: t[1], rx: 4, ry: 4 * TILT, fill: 'none', stroke: '#34373e', 'stroke-width': .7 }, g);
      s('ellipse', { cx: t[0], cy: t[1], rx: 2, ry: 2 * TILT, fill: 'none', stroke: '#34373e', 'stroke-width': .7 }, g);
      if (faces(0, -1)) { var l = P(296, 525, 5.2); s('circle', { cx: l[0], cy: l[1], r: 1.2, fill: '#ffffff', class: 'fp-xbox-led', opacity: .25 }, g); }
    } });
    // Schlafzimmer: the 55" TV on the other side of the same wall
    // the TV backlight: a light strip round the back of the bedroom TV (a faint line until it is on)
    list.push({ v: V(185, 576) - .5, draw: function (g0) {
      var g = dev(g0, 'ambi');
      s('polygon', { points: pts([[80, 576.5, 23], [290, 576.5, 23], [290, 576.5, 63], [80, 576.5, 63]]), fill: 'none', stroke: 'rgba(225, 238, 255, .3)', 'stroke-width': 1.6 }, g);
    } });
    list.push({ v: V(185, 578), draw: function (g0) {
      var g = dev(g0, 'tv-bed');
      prism(g, 84, 577, 286, 581, 26, 60, { side: 'url(#fpBlack)', t: '#3a3e48', s: 'url(#fpScreen)', edge: 'rgba(255, 255, 255, .12)', ew: .6 });
      if (faces(0, 1)) {
        s('polygon', { points: pts([[88, 581, 28], [282, 581, 28], [282, 581, 58], [88, 581, 58]]), fill: 'url(#fpLive)', class: 'fp-tvlive-bed' }, g);
        s('polygon', { points: pts([[96, 581, 57], [170, 581, 57], [130, 581, 29], [96, 581, 29]]), fill: '#fff', opacity: .05 }, g);
      }
    } });
    // neon rope on the wall by the bedroom door and the strips behind the wardrobe: the tube is there when they are off too
    list.push({ v: V(593, 820), draw: function (g0) {
      var g = dev(g0, 'rope');
      var path = ropePath();
      s('path', { d: path, fill: 'none', stroke: 'rgba(230, 238, 250, .55)', 'stroke-width': 5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
    } });
    PLACES.forEach(function (pl) {
      if (pl.kind !== 'strip') return;
      list.push({ v: V(pl.x, 1033), draw: function (g0) {
        var g = dev(g0, pl.key);
        s('path', { d: stripPath(pl), fill: 'none', stroke: 'rgba(240, 244, 250, .5)', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
      } });
    });
    // v37.10: the S5 Max's small white charging dock against the wall (≈15 × 9 × 9 cm) and the robot (Ø 35 cm, white,
    // the laser tower on top) in front of it; a soft green light under it while it cleans
    list.push({ v: V(34, 385), draw: function (g0) {
      var g = dev(g0, 'robot'), f = P(42, 385, 0), top = P(42, 385, 11), tw = P(49, 385, 15);
      prism(g, 6, 376, 17, 394, 0, 11, { side: '#dde1e8', t: '#f6f7fa', e: '#e9ecf1', edge: 'rgba(0, 0, 0, .18)', ew: .5 });
      if (faces(1, 0)) { var l = P(17, 385, 8); s('circle', { cx: l[0], cy: l[1], r: 1.2, fill: '#6ee7b7', opacity: .35, class: 'fp-robot-led' }, g); }
      s('ellipse', { cx: f[0], cy: f[1], rx: 34, ry: 34 * TILT, fill: '#6ee7b7', opacity: 0, filter: 'url(#fpGlow)', class: 'fp-robot-halo' }, g);
      s('ellipse', { cx: f[0], cy: f[1], rx: 23, ry: 23 * TILT, fill: '#000', opacity: .3 }, g);
      s('ellipse', { cx: f[0], cy: f[1] - 1, rx: 21, ry: 21 * TILT, fill: '#c9ced8' }, g);                       // the side
      s('rect', { x: f[0] - 21, y: top[1], width: 42, height: f[1] - 1 - top[1], fill: '#c9ced8' }, g);
      s('ellipse', { cx: top[0], cy: top[1], rx: 21, ry: 21 * TILT, fill: '#f2f4f8', stroke: 'rgba(0, 0, 0, .18)', 'stroke-width': .5 }, g);   // the top
      s('ellipse', { cx: tw[0], cy: tw[1] + 2, rx: 6, ry: 6 * TILT, fill: '#dfe3ea' }, g);                       // the laser tower
      s('ellipse', { cx: tw[0], cy: tw[1], rx: 6, ry: 6 * TILT, fill: '#e9ecf2', stroke: 'rgba(0, 0, 0, .2)', 'stroke-width': .5 }, g);
    } });
    // Sonos Roam 2 in the bathroom (drawn a little larger than life so it can be seen)
    list.push({ v: V(786, 880), draw: function (g0) {
      var so = s('g', { class: 'fp-sonos fp-dev', 'data-dev': 'sonos' }, g0);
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
      list.push({ v: V(pl.x, pl.y), draw: function (g0) {
        var g = dev(g0, pl.key), f = P(pl.x, pl.y, 0);
        s('ellipse', { cx: f[0], cy: f[1], rx: 14, ry: 14 * TILT, fill: '#000', opacity: .3 }, g);
        prism(g, pl.x - 9, pl.y - 9, pl.x + 9, pl.y + 9, 0, 2, { side: '#23262d', t: '#3a3e48' });
        prism(g, pl.x - 2.5, pl.y - 2.5, pl.x + 2.5, pl.y + 2.5, 2, 26, { side: '#2a2d35', t: '#3a3e48' });
        prism(g, pl.x - 12, pl.y - 10, pl.x + 12, pl.y + 10, 26, 56, { side: 'url(#fpFabric)', t: '#40444f', edge: 'rgba(255, 255, 255, .12)', ew: .5 });
      } });
    });
    // pendant lamps: a cord from the ceiling and a glass bulb
    PLACES.forEach(function (pl) {
      if (pl.kind !== 'bulb') return;
      list.push({ v: V(pl.x, pl.y), draw: function (g0) {
        var g = dev(g0, pl.key), top = P(pl.x, pl.y, WH + 4), c = P(pl.x, pl.y, pl.z), f = P(pl.x, pl.y, 0);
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
    var pos = { living: [300, 290], kitchen: [800, 430], bed: [420, 760], hall: [800, 665], bath: [880, 960] };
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
    } else if (pl.kind === 'ambi') {                                           // the edges of a TV light up, a little on the floor
      var F = pl.frame, fr = 'M' + [[F[1], F[3]], [F[2], F[3]], [F[2], F[4]], [F[1], F[4]]].map(function (q) { return P(q[0], F[0], q[1]).join(' '); }).join(' L') + ' Z';
      s('path', { d: fr, fill: 'none', stroke: '#fff', 'stroke-width': 24, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlowWide)' }, wall);
      s('path', { d: fr, fill: 'none', stroke: '#fff', 'stroke-width': 7, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, wall);
      s('path', { d: fr, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linejoin': 'round', class: 'fp-core' }, wall);
      ell(floor, pl.floor[0], pl.floor[1], 0, 200, 200 * TILT, url);
    } else if (pl.kind === 'rope') {                                          // wavy neon on the wall next to the bedroom door
      var path = ropePath();
      var len = Math.abs(U(593, 995) - U(593, 580));
      ell(wall, 593, 790, 40, Math.max(60, len * .6), 110, url);
      ell(floor, 540, 820, 0, 190, 190 * TILT, url);
      s('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-width': 9, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, wall);
      s('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linejoin': 'round', class: 'fp-core' }, wall);
    } else if (pl.kind === 'shelf') {                                         // v44.1: the shelf's strip – light on the back wall and the floor beside it
      ell(wall, pl.draw.line[0][0], 4, 90, 60, 130, url);
      ell(floor, pl.x - 30, pl.y, 0, 130, 130 * TILT, url);
    } else {                                                                     // strip frame half on the wall behind the wardrobe
      var ln = stripPath(pl);
      ell(floor, pl.x, 985, 0, 140, 140 * TILT, url);
      s('path', { d: ln, fill: 'none', stroke: '#fff', 'stroke-width': 9, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlowWide)', opacity: .8 }, wall);
      s('path', { d: ln, fill: 'none', stroke: '#fff', 'stroke-width': 4, 'stroke-linejoin': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, wall);
      s('path', { d: ln, fill: 'none', stroke: '#fff', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'fp-core' }, wall);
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
    if (withLabels && !SOLID) labels();
    solids();
    if (withLabels && SOLID) labels();                                         // v37.10: above the tall walls, so the names stay readable
    wallGlow = s('g', { class: 'fp-glows' }, svg);
    var wl = s('g', { class: 'fp-ripples' }, svg);
    RIPPLES.forEach(function (w) {
      var g = s('g', { class: 'fp-ripple', 'data-wave': w.key }, s('g', { 'clip-path': 'url(#fpClip-' + w.room + ')' }, wl)), c = P(w.x, w.y, w.z || 0);   // the waves stay in their room
      for (var i = 0; i < 3; i++) s('ellipse', { cx: c[0], cy: c[1], rx: 60, ry: 60 * TILT, fill: 'none', stroke: '#9cc4ff', 'stroke-width': 1.6 }, g);
    });
  }
  // where the sound waves start: on the floor in front of the speaker
  var RIPPLES = [
    { key: 'tv-living', room: 'living', x: 189, y: 520 }, { key: 'soundbar', room: 'living', x: 190, y: 530 },
    { key: 'rear-l', room: 'living', x: 266, y: 70 }, { key: 'rear-r', room: 'living', x: 40, y: 70 },
    { key: 'tv-bed', room: 'bed', x: 185, y: 620 }, { key: 'sonos', room: 'bath', x: 786, y: 880 }
  ];
  /** Rings for each device: on while it plays, their size from the volume (0–100). */
  function waves(target, state) {
    if (!target) return;
    RIPPLES.forEach(function (w) {
      var g = target.querySelector('.fp-ripple[data-wave="' + w.key + '"]'), st = state[w.key];
      if (!g) return;
      g.classList.toggle('on', !!st);
      if (!st) return;
      // v33.2: by how loud it sounds, not the number – 20 is already loud: the rings grow fast at first, then level off
      // (5 → ~⅓, 10 → ½, 20 → ¾, 30+ → almost full width)
      var vol = Math.max(0, Math.min(100, st.vol == null ? 30 : st.vol));
      var R = Math.round(40 + 220 * (1 - Math.exp(-vol / 14)));
      if (g.getAttribute('data-r') === String(R)) return;
      g.setAttribute('data-r', R);
      Array.prototype.forEach.call(g.children, function (e) { e.setAttribute('rx', R); e.setAttribute('ry', (R * TILT).toFixed(1)); });
    });
  }
  /** What is playing where and how loud. */
  function soundState() {
    var out = {}, np = tvNow(), sb = soundbarDev(), sp = bathSonos();
    if (np && np.playing) {
      if (hereRoom() === 'bed') out['tv-bed'] = { vol: Z.audio && Z.audio.level ? Z.audio.level().volume : null };
      else if (sb && sb.on && !sb.offline) {                                   // the living-room TV plays through the soundbar
        out.soundbar = out['rear-l'] = out['rear-r'] = { vol: sb.muted ? 0 : sb.volume };
      } else out['tv-living'] = { vol: Z.audio && Z.audio.level ? Z.audio.level().volume : null };
    }
    if (sp && sp.playing && !sp.muted) out.sonos = { vol: sp.volume };
    return out;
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
  // v29: the plan is refreshed every few seconds – touch the DOM only where something really changed
  function setA(e, k, v) { v = String(v); if (e.getAttribute(k) !== v) e.setAttribute(k, v); }
  function setP(e, k, v) { v = String(v); if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v); }
  function setT(e, v) { v = String(v); if (e.textContent !== v) e.textContent = v; }
  var minis = [], miniN = 0;                                                 // small copies: Start card, control center
  /** Draws the model again into a small copy's own svg, turned for this TV's room; ids get that copy's prefix. */
  function drawMini(mini) {
    if (!mini) { minis.forEach(function (m) { drawMini(m); }); return; }
    var keep = { svg: svg, glowLayer: glowLayer, wallGlow: wallGlow, VB: VB, rot: rot };
    svg = mini.svg;
    setRot(rotFor(hereRoom()));
    if (mini.angle != null) setAngle(mini.angle);
    view();
    if (mini.angle != null) { VB = [-760, -520, 1520, 960]; svg.setAttribute('viewBox', VB.join(' ')); }   // the same frame at every angle
    paint(false);
    mini.glow = {};
    PLACES.forEach(function (pl) { if (pl.mode === 'licht') mini.glow[pl.key] = glowFor(pl); });
    Array.prototype.forEach.call(svg.querySelectorAll('*'), function (e) {
      if (e.id) e.id = mini.pre + e.id;
      ['fill', 'stroke', 'filter', 'clip-path'].forEach(function (a) { var v = e.getAttribute(a); if (v && v.indexOf('url(#') === 0) e.setAttribute(a, v.replace('url(#', 'url(#' + mini.pre)); });
    });
    mini.rot = rot;
    svg = keep.svg; glowLayer = keep.glowLayer; wallGlow = keep.wallGlow; VB = keep.VB;
    setRot(keep.rot);
  }
  /** Lights a light's glow in one of the two drawings. */
  function shine(target, glow, key, on, col, k) {
    if (!glow) return;
    glow.g.forEach(function (g) {
      setP(g, 'opacity', k);
      Array.prototype.forEach.call(g.querySelectorAll('.fp-line, .fp-core'), function (e) { setA(e, 'stroke', col); });
    });
    Array.prototype.forEach.call(glow.grad.children, function (st) { setA(st, 'stop-color', col); });
    var core = target.querySelector('.fp-bulbcore[data-key="' + key + '"]');
    if (core) { setA(core, 'fill', on ? col : '#ffffff'); setA(core, 'opacity', on ? 1 : .35); }
  }
  function newMini(card) {
    var m = { card: card, pre: 'm' + (++miniN) + '-', svg: s('svg', { class: 'fp-svg fp-mini', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' }) };
    minis.push(m);
    return m;
  }
  function mountMini(card) {
    var m = newMini(card);
    card.innerHTML = '<span class="plan-head"><span class="plan-title">' + (window.icon ? icon('plan') : '') + 'Wohnung</span><span class="plan-sub"></span></span>';
    card.appendChild(m.svg);
    card.addEventListener('click', function () { Z.showPage('licht', true); });
    if (built) { drawMini(m); update(); }
  }
  /** A small live plan in any box (the control center); returns a function that takes it away again. */
  function miniInto(host) {
    var m = newMini(null);
    host.appendChild(m.svg);
    if (built) { drawMini(m); update(); }
    return function () { minis = minis.filter(function (x) { return x !== m; }); if (m.svg.parentNode) m.svg.parentNode.removeChild(m.svg); };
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

  // Each room with a TV (Wohnzimmer, Schlafzimmer) has its own turn of the plan, so that from there every device can be seen.
  // Choosing a device in one of these rooms shows the plan turned the way that room was set; Drehen sets the turn of the room
  // you are in and remembers it. Kitchen, hall and bath keep whatever turn is showing.
  var VIEW = { living: 2, bed: 0 }, ctxRoom = null;
  function rotFor(room) {
    var v = Z.load('fpRot:' + room, null);
    if (v == null && room === hereRoom()) {                                  // saved before 22.9: per TV / per room name
      v = Z.load('fpRot:' + ((Z.state && Z.state.room) || ''), null);
      if (v == null) v = Z.load('fpRot', null);
    }
    return v == null ? VIEW[room] : (+v + 4) % 4;
  }
  function rotLabel() {
    var t = rotBtn && rotBtn.querySelector('span');
    if (t) t.textContent = 'Drehen · ' + roomById(ctxRoom || hereRoom()).name;
  }
  function defaultRot() { return VIEW[hereRoom()]; }
  function turn() {
    setRot(rot + 1);
    Z.save('fpRot:' + (ctxRoom || hereRoom()), rot);
    if ((ctxRoom || hereRoom()) === hereRoom()) drawMini();                   // the small copies show this TV's room
    redraw();
  }
  function redraw() {                                                         // new view, faded in
    stage.classList.add('turning');
    draw();
    update();
    requestAnimationFrame(function () { requestAnimationFrame(function () { stage.classList.remove('turning'); }); });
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
      b.innerHTML = '<span class="fp-tag"></span>';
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
    panel.hidden = true;
    panel.addEventListener('click', function () { if (selected) menuKey(hot[selected]); });
    stage.appendChild(panel);
    box.appendChild(stage);
    host.appendChild(box);
    buildList();
    ctxRoom = hereRoom();
    setRot(rotFor(ctxRoom));
    rotLabel();
    draw();
    built = true;
    drawMini();
  }

  // ------------------------------------------------------------------ state
  function assign() {
    var list = Z.lights ? Z.lights.list() : [], used = {};
    assigned = {};
    PLACES.forEach(function (pl) {
      if (pl.mode !== 'licht') return;
      var free = list.filter(function (l) { return !used[l.id]; });
      var d = (pl.prefer && free.filter(function (l) { return pl.prefer.test(l.name); })[0]) || free.filter(function (l) { return pl.match.test(l.name); })[0];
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
  function hereRoom() { return Z.state && /schlaf|bed/i.test(Z.state.room || '') ? 'bed' : 'living'; }   // the TV TV2K runs on
  function isHere(pl) { return pl.kind === 'tv' && pl.room === hereRoom(); }

  function update() {
    if (!built) return;
    var rest = assign(), perRoom = {};
    PLACES.forEach(function (pl) {
      var b = hot[pl.key];
      if (pl.mode !== 'licht') {                                               // music devices: lit while playing
        if (pl.kind === 'xbox') {                                              // the console: green while it is on
          var xs = Z.xbox ? Z.xbox.status() : null, xon = !!(xs && (xs.on || xs.onTv));
          b.classList.toggle('on', xon);
          setP(b, '--c', '#5ee07a');
          setT(b.querySelector('.fp-tag'), pl.label);
          [svg].concat(minis.map(function (m) { return m.svg; })).forEach(function (sv) {
            if (!sv) return;
            Array.prototype.forEach.call(sv.querySelectorAll('.fp-xbox-halo'), function (v) { setA(v, 'opacity', xon ? .4 : 0); });
            Array.prototype.forEach.call(sv.querySelectorAll('.fp-xbox-led'), function (v) { setA(v, 'opacity', xon ? 1 : .3); });
          });
          listState(pl, xs && xs.known ? xs.name : pl.label, musicState(pl), xon, '#5ee07a', false);
          return;
        }
        if (pl.kind === 'radiator') {                                          // v44.8: lit (warm) while its thermostat heats
          var ht = heaterOf(pl), hon = !!(ht && ht.heating && !ht.offline);
          if (b) { b.classList.toggle('on', hon); setP(b, '--c', HEAT_C); setT(b.querySelector('.fp-tag'), pl.label); }
          listState(pl, heaterName(pl), heaterText(pl), hon, HEAT_C, !!(ht && ht.offline));   // no thermostat (kitchen, ordered): not "unreachable"
          return;
        }
        if (pl.kind === 'purifier') {                                          // v44: the air purifier – lit while it runs
          var pu = purifierOf(pl), pon = !!(pu && pu.on);
          if (b) { b.classList.toggle('on', pon); setP(b, '--c', PURIFIER_C); setT(b.querySelector('.fp-tag'), pu ? pu.name : pl.label); }
          listState(pl, pu ? pu.name : pl.label, musicState(pl), pon, PURIFIER_C, !pu || pu.offline);
          return;
        }
        if (pl.kind === 'robot') {                                             // the robot: green while it cleans
          var rs = Z.robot ? Z.robot.status() : null, ron = !!(rs && rs.cleaning);
          b.classList.toggle('on', ron);
          setP(b, '--c', '#6ee7b7');
          setT(b.querySelector('.fp-tag'), rs && rs.configured ? rs.name : pl.label);
          [svg].concat(minis.map(function (m) { return m.svg; })).forEach(function (sv) {
            if (!sv) return;
            Array.prototype.forEach.call(sv.querySelectorAll('.fp-robot-halo'), function (v) { setA(v, 'opacity', ron ? .45 : 0); });
            Array.prototype.forEach.call(sv.querySelectorAll('.fp-robot-led'), function (v) { setA(v, 'opacity', rs && rs.docked ? 1 : .35); });
          });
          listState(pl, rs && rs.configured ? rs.name : pl.label, musicState(pl), ron, '#6ee7b7', !!(rs && rs.configured && !rs.online));
          return;
        }
        if (pl.kind === 'homepod') {                                           // v48.6: lit while Apple Home is connected to the bridge
          var hb = hubState();
          b.classList.toggle('on', hb.on);
          setP(b, '--c', '#c9d3ff');
          setT(b.querySelector('.fp-tag'), pl.label);
          listState(pl, pl.label, hb.text, hb.on, '#c9d3ff', false);
          return;
        }
        var playing = pl.kind === 'sonos' ? !!(bathSonos() && bathSonos().playing) : pl.kind === 'tv' ? isHere(pl) && !!(tvNow() && tvNow().playing)
          : pl.kind === 'soundbar' || pl.kind === 'rear' ? !!(soundbarDev() && soundbarDev().on) : false;
        b.classList.toggle('on', playing);
        setP(b, '--c', '#6b9bf5');
        setT(b.querySelector('.fp-tag'), pl.label);
        listState(pl, pl.label, musicState(pl), playing, '#6b9bf5', false);
        return;
      }
      var d = assigned[pl.key], on = !!(d && d.on && !d.offline);
      var col = d && d.color ? d.color : '#ffd27a', k = on ? .45 + .4 * Math.min(100, d.b || 100) / 100 : 0;
      shine(svg, pl.glow, pl.key, on, col, k);
      minis.forEach(function (m) { if (m.glow) shine(m.svg, m.glow[pl.key], pl.key, on, col, k); });
      b.classList.toggle('on', on);
      b.classList.toggle('missing', !d);
      b.classList.toggle('offline', !!(d && d.offline));
      setP(b, '--c', col);
      setA(b, 'aria-label', (d ? d.name : pl.label) + (on ? ', an' : ', aus'));
      setT(b.querySelector('.fp-tag'), d ? d.name : pl.label);
      listState(pl, d ? d.name : pl.label, !d ? (pl.bt ? 'Bluetooth' : 'nicht gefunden') : d.offline ? 'nicht erreichbar' : on ? 'an' + (d.b != null ? ' · ' + d.b + ' %' : '') : 'aus', on, col, !d || d.offline);
      if (on) perRoom[pl.room] = (perRoom[pl.room] || 0) + 1;
    });
    ROOMS.forEach(function (r) {
      var t = svg.querySelector('.fp-count[data-room="' + r.id + '"]'), n = perRoom[r.id] || 0;
      if (t) setT(t, n ? n + (n === 1 ? ' LICHT AN' : ' LICHTER AN') : '');
      var sh = svg.querySelector('.fp-shade[data-room="' + r.id + '"]');
      if (sh) setP(sh, 'opacity', n ? 0 : 1);
      minis.forEach(function (m) { var msh = m.svg.querySelector('.fp-shade[data-room="' + r.id + '"]'); if (msh) setP(msh, 'opacity', n ? 0 : 1); });                                     // rooms without light stay in the dark
    });
    var sn = bathSonos();
    svg.classList.toggle('sonos-playing', !!(sn && sn.playing));
    var tvp = !!(tvNow() && tvNow().playing), sounds = soundState();
    waves(svg, sounds);
    minis.forEach(function (m) { waves(m.svg, sounds); });
    svg.classList.toggle('tv-playing', tvp && hereRoom() === 'living');
    svg.classList.toggle('tvbed-playing', tvp && hereRoom() === 'bed');
    minis.forEach(function (mini) {
      if (mini.angle == null && mini.rot !== rotFor(hereRoom())) drawMini(mini);   // the TV's room changed
      mini.svg.classList.toggle('sonos-playing', !!(sn && sn.playing));
      mini.svg.classList.toggle('tv-playing', tvp && hereRoom() === 'living');
      mini.svg.classList.toggle('tvbed-playing', tvp && hereRoom() === 'bed');
      if (!mini.card) return;
      var nOn = 0;
      for (var rk in perRoom) nOn += perRoom[rk];
      var parts = [nOn ? nOn + (nOn === 1 ? ' Licht an' : ' Lichter an') : 'Alle Lichter aus'];
      if (sn && sn.playing) parts.push('Sonos spielt');
      if (tvNow() && tvNow().playing) parts.push('Fernseher spielt');
      setT(mini.card.querySelector('.plan-sub'), parts.join(' · '));
    });
    renderExtras(rest);
    // the open card is rebuilt (and re-placed) only when what it shows changed – not every few seconds
    var sp = placeOf(selected), psig = JSON.stringify([selected, expanded, sp ? assigned[sp.key] || null : null, sp && sp.mode !== 'licht' ? musicState(sp) : '']);
    if (psig !== popSig) renderPop();
  }

  // ------------------------------------------------------------------ the list beside the plan: every device by type and room
  var listBtns = {}, ROOM_ORDER = ['living', 'kitchen', 'bed', 'hall', 'bath'];
  var KIND_ICON = { bulb: 'bulb', ambi: 'sparkles', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'speaker', sonos: 'music', xbox: 'gamepad', robot: 'vacuum', purifier: 'wind', shelf: 'strip', radiator: 'thermometer', homepod: 'homepod' };
  function buildList() {
    var host = document.getElementById('planList');
    if (!host) return;
    host.innerHTML = '';
    ROOM_ORDER.forEach(function (rid) {                                       // one section per room
      var mine = PLACES.filter(function (p) { return p.room === rid && !p.sub; });   // TVs first, then sound, then lights
      var items = mine.filter(function (p) { return p.kind === 'tv' || p.kind === 'xbox'; })
        .concat(mine.filter(function (p) { return p.mode === 'musik' && p.kind !== 'tv' && p.kind !== 'xbox'; }), mine.filter(function (p) { return p.mode === 'licht'; }));
      if (!items.length) return;
      host.appendChild(Z.el('div', 'fpl-room', roomById(rid).name));
      items.forEach(function (pl) {
        var b = Z.el('button', 'fpl-item focusable');
        b.dataset.key = 'fpl:' + pl.key;
        b.innerHTML = '<span class="fpl-ic">' + (pl.kind === 'xbox' && Z.xbox ? Z.xbox.iconHtml() : window.icon ? icon(KIND_ICON[pl.kind] || 'bulb') : '') + '</span><span class="fpl-text"><b></b><i></i></span>';
        b.addEventListener('focus', function () { select(pl.key); });
        b.addEventListener('click', function () { if (pl.mode === 'licht') toggle(pl); else musicToggle(pl); });
        if (pl.mode === 'licht') {
          b.dataset.hold = '1';
          b.addEventListener('hold', function () { startDim(pl); });
        }
        host.appendChild(b);
        listBtns[pl.key] = b;
      });
    });
  }
  var devState = {};                                                          // v38: what each device shows, for the room view (wohnung.js)
  function listState(pl, name, state, on, col, off) {
    devState[pl.key] = { name: name, state: state, on: !!on, off: !!off, color: col || '#ffd27a' };
    var b = listBtns[pl.key];
    if (!b) return;
    setT(b.querySelector('b'), name);
    setT(b.querySelector('i'), state);
    b.classList.toggle('on', !!on);
    b.classList.toggle('off', !!off);
    b.classList.toggle('sel', pl.key === selected);
    setP(b, '--c', col || '#ffd27a');
  }
  // v44: the air purifier (govee.js → Z.purifier): the one whose name fits, else the first
  var PURIFIER_C = '#7fd8e8';
  function purifierOf(pl) {
    var list = Z.purifier ? Z.purifier.list() : [];
    var fit = list.filter(function (x) { return pl.match && pl.match.test(x.name); });   // v46.3: one that answers first
    return fit.filter(function (x) { return !x.offline; })[0] || fit[0] || list.filter(function (x) { return !x.offline; })[0] || list[0] || null;
  }
  function purifierText(pu) {
    if (!pu) return Z.levoit && Z.levoit.status().linked ? 'im VeSync-Konto nicht gefunden' : 'VeSync nicht angemeldet';
    if (pu.offline) return 'nicht erreichbar';
    var tm = pu.timer ? ' · ' + (pu.timer.on ? 'an' : 'aus') + ' um ' + new Date(pu.timer.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
    if (!pu.on) return 'aus' + tm;
    return (pu.mode || 'an') + (pu.filter != null ? ' · Filter ' + pu.filter + ' %' : '') + tm;
  }
  // v44.8: the radiators (heating.js → Z.heating): the thermostat whose name fits the place
  var HEAT_C = '#ff9a5c';
  function heaterOf(pl) {
    if (!pl.match || !Z.heating) return null;
    return Z.heating.list().filter(function (d) { return pl.match.test(d.name); })[0] || null;
  }
  function heaterName(pl) {
    var r = roomById(pl.room), base = pl.room === 'living' ? pl.label : 'Heizung ' + (r ? r.name : '');
    return base;
  }
  function heaterText(pl) {
    if (pl.noThermostat) return pl.noThermostat;
    var ht = heaterOf(pl);
    if (!ht) return pl.pending || (Z.heating && Z.heating.linked() ? 'Thermostat nicht gefunden' : 'Kasa nicht angemeldet');
    return Z.heating.text(ht);
  }
  /** v48.6: the HomePod – Apple Home's hub. TV2K cannot talk to it; it shows the bridge's link to Home and the house modes. */
  function hubState() {
    var h = Z.homekit && Z.homekit.hub ? Z.homekit.hub() : null, modes = [];
    if (Z.houseMode && Z.houseMode('away')) modes.push('Abwesend');
    if (Z.houseMode && Z.houseMode('night')) modes.push('Nacht');
    if (Z.houseMode && Z.houseMode('air')) modes.push('Lüften');
    var t = !h || !h.on ? 'Steuerzentrale für Apple Home' : !h.here ? 'Apple Home · Bridge auf ' + (h.hostName || 'anderem Fernseher')
      : !h.paired ? 'Apple Home · TV2K noch nicht hinzugefügt' : h.sessions ? 'Apple Home · verbunden' : 'Apple Home · wartet auf Verbindung';
    return { on: !!(h && h.here && h.paired && h.sessions), text: t + (modes.length ? ' · ' + modes.join(', ') : '') };
  }
  function musicState(pl) {
    if (pl.kind === 'homepod') return hubState().text;
    if (pl.kind === 'radiator') return heaterText(pl);
    if (pl.kind === 'purifier') return purifierText(purifierOf(pl));
    if (pl.kind === 'xbox') return Z.xbox ? Z.xbox.text() : '';
    if (pl.kind === 'robot') { var rs = Z.robot ? Z.robot.status() : null; return rs ? rs.text + (rs.detail ? ' · ' + rs.detail : '') : ''; }
    if (pl.kind === 'tv' && !isHere(pl)) return 'anderer Fire TV';
    if (pl.kind === 'tv') { var np = tvNow(); return np && np.title ? (np.playing ? 'spielt' : 'pausiert') + ' · ' + (np.app || np.title) : 'nichts läuft'; }
    if (pl.kind === 'soundbar' || pl.kind === 'rear') {
      var sb = soundbarDev();
      return !sb ? 'nicht verbunden' : sb.offline || !sb.on ? 'aus' : sb.muted ? 'stumm' : 'an · Lautstärke ' + (sb.volume != null ? sb.volume : '–');
    }
    if (pl.kind === 'sonos') { var sp = bathSonos(); return !sp ? 'nicht gefunden' : sp.playing ? 'spielt' + (sp.title ? ' · ' + sp.title : '') : sp.asleep ? 'schläft' : 'pausiert'; }
    return '';
  }

  /** Lights the plan does not know yet – still controllable, below the plan. */
  var extraSig = null;
  function renderExtras(rest) {
    if (!extraBox) { extraBox = Z.el('div', 'fp-extra'); box.appendChild(extraBox); }
    var sig = JSON.stringify(rest.map(function (d) { return [d.id, d.name, !!d.on]; }));
    if (sig === extraSig) return;
    extraSig = sig;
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

  var wire = null, expanded = false, origin = null;
  function select(key) {
    if (key !== selected) expanded = false;
    selected = key;
    var pl = placeOf(key);
    if (pl && VIEW[pl.room] != null && pl.room !== ctxRoom) {                 // a device in the other TV room: that room's view
      ctxRoom = pl.room;
      rotLabel();
      if (rotFor(ctxRoom) !== rot) { setRot(rotFor(ctxRoom)); redraw(); return; }
    }
    renderPop();
  }
  function deselect() {
    if (!selected) return;
    selected = null; expanded = false; origin = null;
    renderPop();
  }
  /** ▶ on a device (plan or list): the card opens up – controls, colours, Einstellungen – and the focus goes into it. */
  function expand(from) {
    return false;                                                             // the card stays small; ☰ opens the settings
    var pl = placeOf(selected);
    if (!pl || expanded) return false;
    expanded = true;
    origin = from;
    renderPop();
    var first = panel.querySelector('.focusable');
    if (!first) { expanded = false; origin = null; renderPop(); return false; }
    Z.focusEl(first);
    return true;
  }
  /** ◀ at the card's edge or Back: the card closes up again, the focus goes back to the device. */
  function collapse() {
    if (!expanded) return false;
    expanded = false;
    var back = origin && document.contains(origin) ? origin : hot[selected];
    origin = null;
    if (back) Z.focusEl(back);                                                 // focus first, so nothing else gets it while the card shrinks
    renderPop();
    return true;
  }
  function placeOf(key) { return PLACES.filter(function (p) { return p.key === key; })[0]; }

  // ------------------------------------------------------------------ the device card next to the device
  function btn(key, text, cls, run) {
    var b = Z.el('button', 'focusable ' + (cls || 'fp-b'), text);
    b.dataset.key = key;
    b.addEventListener('click', run);
    return b;
  }
  /** Card head: the product as it looks (lit in its colour when on), then its name and state. */
  function head(title, sub, color, on, kind, photo, note, towel) {
    var hero = Z.el('div', 'fp-hero' + (on ? ' on' : ''));
    if (color) hero.style.setProperty('--c', color);
    hero.innerHTML = Z.productArt ? Z.productArt(kind, { color: color, on: on, note: note, towel: towel }) : '';   // v45: note – a radiator without thermostat; towel – the bath's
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
    panel.appendChild(head(d ? d.name : pl.label, room.name + ' · ' + (!d ? (pl.bt ? 'Bluetooth – in der Handy-App einrichten (Mehr → Geräte)' : 'nicht gefunden')
      : d.offline ? 'nicht erreichbar' : d.on ? 'an' + (d.b != null ? ' · ' + d.b + ' %' : '') : 'aus'), d && d.on ? d.color : null, d && d.on, pl.kind));
    if (!d || d.offline || !expanded) return;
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
    if (pl.kind === 'robot') {
      var rs = Z.robot ? Z.robot.status() : { name: 'Saugroboter', text: '', configured: false };
      panel.appendChild(head(rs.configured ? rs.name : pl.label, musicState(pl), '#6ee7b7', !!rs.cleaning, 'robot'));
      if (!expanded || !rs.configured) return;
      var rr = row();
      rr.appendChild(btn('fp-rb-go', rs.cleaning ? 'Pause' : rs.paused ? 'Weiter' : 'Saugen', 'fp-b on', function () { Z.robot.act('toggle'); setTimeout(update, 1500); }));
      if (!rs.docked) rr.appendChild(btn('fp-rb-home', 'Zur Station', 'fp-b', function () { Z.robot.act('home'); setTimeout(update, 1500); }));
      rr.appendChild(btn('fp-rb-find', 'Finden', 'fp-b', function () { Z.robot.act('find'); }));
      panel.appendChild(rr);
      return;
    }
    if (pl.kind === 'homepod') {
      var hp = hubState();
      panel.appendChild(head('HomePod', hp.text, '#c9d3ff', hp.on, 'homepod'));
      if (!expanded || !Z.homekit) return;
      var hr = row();
      [['away', 'Abwesend'], ['night', 'Nacht'], ['air', 'Lüften']].forEach(function (m) {
        var mon = Z.houseMode && Z.houseMode(m[0]);
        hr.appendChild(btn('fp-hp-' + m[0], m[1], 'fp-b' + (mon ? ' on' : ''), function () { Z.homekit.mode(m[0], !mon); setTimeout(update, 300); }));
      });
      panel.appendChild(hr);
      return;
    }
    if (pl.kind === 'xbox') {
      var xs = Z.xbox ? Z.xbox.status() : { name: 'Xbox', text: '', on: false };
      panel.appendChild(head(xs.known ? xs.name : 'Xbox', xs.text, '#5ee07a', xs.on || xs.onTv, 'xbox'));
      if (!expanded || !Z.xbox) return;
      var xr = row();
      xr.appendChild(btn('fp-xb-play', 'Spielen', 'fp-b on', function () { Z.xbox.play(); setTimeout(update, 1500); }));
      if (!xs.on) xr.appendChild(btn('fp-xb-wake', 'Nur wecken', 'fp-b', function () { Z.xbox.wake(); setTimeout(update, 1500); }));
      panel.appendChild(xr);
      return;
    }
    if (pl.kind === 'radiator') {                                             // v44.8: temperature, target −/+, boost, off
      var ht = heaterOf(pl);
      panel.appendChild(head(heaterName(pl), heaterText(pl), HEAT_C, !!(ht && ht.heating), 'radiator', null, pl.noThermostat || null, !!pl.towel));
      if (!ht || ht.offline || !expanded) return;
      var hr = row();
      hr.appendChild(btn('fp-ht-1', '−', 'fp-b fp-round', function () { Z.heating.step(ht.id, -1); setTimeout(update, 300); }));
      hr.appendChild(Z.el('span', 'fp-ht-target', ht.off ? 'aus' : String(ht.target).replace('.', ',') + ' °C'));
      hr.appendChild(btn('fp-ht1', '+', 'fp-b fp-round', function () { Z.heating.step(ht.id, 1); setTimeout(update, 300); }));
      hr.appendChild(btn('fp-ht-boost', ht.boost ? 'Boost aus' : 'Boost', 'fp-b' + (ht.boost ? ' on' : ''), function () { Z.heating.boost(ht.id); setTimeout(update, 300); }));
      hr.appendChild(btn('fp-ht-off', ht.off ? 'An' : 'Aus', 'fp-b', function () { Z.heating.frost(ht.id, !ht.off); setTimeout(update, 300); }));
      panel.appendChild(hr);
      return;
    }
    if (pl.kind === 'purifier') {                                             // v44
      var pu = purifierOf(pl);
      panel.appendChild(head(pu ? pu.name : pl.label, purifierText(pu), PURIFIER_C, !!(pu && pu.on), 'purifier'));
      if (!pu || pu.offline || !expanded) return;
      var pr = row();
      pr.appendChild(btn('fp-pu-power', pu.on ? 'Aus' : 'An', 'fp-b' + (pu.on ? ' on' : ''), function () { Z.purifier.power(pu.id, !pu.on); setTimeout(update, 800); }));
      pu.choices.forEach(function (c, i) { pr.appendChild(btn('fp-pu-' + i, c.label, 'fp-b' + (c.active ? ' on' : ''), function () { Z.purifier.set(pu.id, c.work, c.value); setTimeout(update, 800); })); });
      panel.appendChild(pr);
      return;
    }
    if (pl.kind === 'tv' && !isHere(pl)) {
      panel.appendChild(head(pl.label, 'Anderer Fire TV mit TV2K', null, false, 'tv'));
      if (expanded) panel.appendChild(Z.el('p', 'fp-note', 'Steuern: in der Handy-App oben auf diesen Fernseher wechseln.'));
      return;
    }
    if (pl.kind === 'tv') {
      var np = tvNow(), lv = Z.audio ? Z.audio.level() : { name: 'Dieser Fernseher' };
      panel.appendChild(head(pl.label, np && np.title ? (np.app || 'Läuft') + (np.playing ? ' · spielt' : ' · pausiert') : 'Nichts läuft', '#6b9bf5', !!(np && np.playing), 'tv'));
      if (!expanded) return;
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
        if (expanded) panel.appendChild(Z.el('p', 'fp-note', 'Handy-App → Mehr → Geräte → Samsung-Soundbar → Suchen.'));
        return;
      }
      var L = function (x) { return (sb.labels || {})[x] || x; };
      panel.appendChild(head(pl.kind === 'rear' ? pl.label + ' · ' + sb.name : sb.name, sb.offline ? 'aus – geht mit dem Fernseher an' : sb.on ? (sb.muted ? 'stumm' : 'Lautstärke ' + (sb.volume != null ? sb.volume : '–')) + (sb.input ? ' · ' + L(sb.input) : '') : 'aus', '#6b9bf5', sb.on, art));
      if (sb.offline || !expanded) return;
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
      if (!expanded) return;
      player({ title: sp.title, artist: sp.artist, art: sp.art, playing: sp.playing }, function (a) { Z.sonos.act(sp.ip, a, null); setTimeout(update, 700); });
      volume({ volume: sp.volume, muted: sp.muted }, function (d) { Z.sonos.act(sp.ip, 'volume', Math.max(0, Math.min(100, (sp.volume || 0) + d * 3))); setTimeout(update, 600); });
    }
  }

  /** Shows the card for the selected device, beside it – on the side with more room. */
  var popSig = null;
  function renderPop() {
    var sp0 = placeOf(selected);
    popSig = JSON.stringify([selected, expanded, sp0 ? assigned[sp0.key] || null : null, sp0 && sp0.mode !== 'licht' ? musicState(sp0) : '']);
    var pl = placeOf(selected);
    var mainEl = highlight(pl ? pl.key : null);
    panel.hidden = !pl;
    if (wire) wire.hidden = !pl;
    if (!pl) return;
    Z.keepFocus(function () {
      panel.innerHTML = '';
      if (pl.mode === 'licht') lightCard(pl); else musicCard(pl);
    });
    panel.classList.toggle('compact', !expanded);
    panel.classList.toggle('can-open', canOpen(pl));
    var spot = hot[pl.key], st = stage;
    var sw = st.offsetWidth || 900, sh = st.offsetHeight || 500, x = parseFloat(spot.style.left) / 100 * sw, y = parseFloat(spot.style.top) / 100 * sh;
    var dr = { l: x - 14, r: x + 14, t: y - 14, b: y + 14 };                   // the device on screen (its outline box)
    try {
      var bb = mainEl && mainEl.getBBox();
      if (bb && bb.width) dr = { l: (bb.x - VB[0]) / VB[2] * sw, r: (bb.x + bb.width - VB[0]) / VB[2] * sw, t: (bb.y - VB[1]) / VB[3] * sh, b: (bb.y + bb.height - VB[1]) / VB[3] * sh };
    } catch (e) { /* not drawn yet */ }
    var w = panel.offsetWidth || 320, h = panel.offsetHeight || 200, m = 8, topR = rotBtn.offsetTop + rotBtn.offsetHeight + 12;
    // the card goes where it covers the least of the model – one of the four corners of the stage – and nearest the device
    var hull = outline().map(function (q) { return [(q[0] - VB[0]) / VB[2] * sw, (q[1] - VB[1]) / VB[3] * sh]; });
    var best = null, gap = 26, cy = Math.max(m, Math.min(sh - h - m, y - h / 2));
    var cands = [], cl = function (v) { return Math.max(m, Math.min(sh - h - m, v)); }, cx = Math.max(m, Math.min(sw - w - m, x - w / 2));
    [cy, cl(y - 40), cl(y - h + 40)].forEach(function (yy) { cands.push([dr.r + gap, yy], [dr.l - gap - w, yy]); });   // beside the device, a few heights
    cands.push([cx, dr.b + gap], [cx, dr.t - gap - h], [m, m], [sw - w - m, topR], [m, sh - h - m], [sw - w - m, sh - h - m]);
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
      var ox = Math.max(0, Math.min(c[0] + w, dr.r) - Math.max(c[0], dr.l)), oy = Math.max(0, Math.min(c[1] + h, dr.b) - Math.max(c[1], dr.t));
      var onDevice = ox * oy / Math.max(1, (dr.r - dr.l) * (dr.b - dr.t));      // share of the chosen device the card would hide
      var score = hidden * 2.5 + cover * .1 + dist * 60 + onDevice * 40;   // a short line matters most; never hide the device itself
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
    var sx = Math.max(dr.l, Math.min(dr.r, ex)), sy = Math.max(dr.t, Math.min(dr.b, ey));   // from the edge of the device
    var dx = ex - sx, dy = ey - sy, len = Math.hypot(dx, dy);
    wire.style.left = sx + 'px';
    wire.style.top = sy + 'px';
    wire.style.width = Math.max(0, len - 6) + 'px';
    wire.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad) translateX(4px)';
    wire.hidden = len < 10;
    Array.prototype.forEach.call(st.querySelectorAll('.fp-spot'), function (b) { b.classList.toggle('sel', b === spot); });
    for (var k in listBtns) listBtns[k].classList.toggle('sel', k === pl.key);
  }

  function canOpen(pl) {
    if (pl.mode === 'licht') { var d = assigned[pl.key]; return !!(d && !d.offline); }
    if (pl.kind === 'tv') return isHere(pl);
    if (pl.kind === 'xbox') return !!Z.xbox;
    if (pl.kind === 'homepod') return !!Z.homekit;
    if (pl.kind === 'robot') return !!(Z.robot && Z.robot.status().configured);
    if (pl.kind === 'purifier') { var pu = purifierOf(pl); return !!(pu && !pu.offline); }
    if (pl.kind === 'radiator') { var ht = heaterOf(pl); return !!(ht && !ht.offline); }
    if (pl.kind === 'sonos') return !!bathSonos();
    var sb = soundbarDev(); return !!(sb && !sb.offline);
  }
  /** The chosen device glows along its outline in aero blue and breathes slowly; the soundbar takes its rears along. */
  var xray = null;
  function highlight(key) {
    if (!svg) return null;
    if (xray && xray.parentNode) xray.parentNode.removeChild(xray);
    xray = null;
    if (!key) return null;
    // a copy of the chosen device(s) on top of everything, so it shows even behind a wall or the other TV
    xray = s('g', { class: 'fp-xray' }, svg);
    var main = null;
    Array.prototype.forEach.call(svg.querySelectorAll('.fp-dev'), function (g) {
      if (xray.contains(g)) return;
      var k = g.getAttribute('data-dev');
      if (k === key || (key === 'soundbar' && /^rear-/.test(k)) || (/^rear-/.test(key) && (k === 'soundbar' || /^rear-/.test(k)))) {
        var c = g.cloneNode(true);
        c.classList.add('sel');
        xray.appendChild(c);
        if (k === key) main = c;
      }
    });
    return main;
  }

  function toggle(pl) {
    var d = assigned[pl.key];
    if (!d) return Z.toast(pl.bt ? pl.label + ': Bluetooth – in der Handy-App einrichten (Mehr → Geräte)' : pl.label + ': in Govee nicht gefunden');
    if (d.offline) return Z.toast(d.name + ' ist nicht erreichbar');
    Z.lights.toggle(d.id);
  }
  function musicToggle(pl) {                                                   // OK on a music device: play / pause
    if (pl.kind === 'purifier') {                                             // v44: OK switches the air purifier
      var pu = purifierOf(pl);
      if (!pu) return Z.toast('Luftreiniger: ' + purifierText(pu) + ' – Handy-App → Einstellungen → Geräte & Konten → Luftreiniger');
      if (pu.offline) return Z.toast(pu.name + ' ist nicht erreichbar');
      var pp = Z.purifier.power(pu.id, !pu.on); if (pp && pp.then) pp.then(update); update(); return;
    }
    if (pl.kind === 'radiator') {                                             // v44.8: OK = boost (again = back)
      var ht = heaterOf(pl);
      if (!ht) return Z.toast(pl.label + ': ' + heaterText(pl));
      if (ht.offline) return Z.toast(ht.name + ' ist nicht erreichbar');
      Z.heating.boost(ht.id); update(); return;
    }
    if (pl.kind === 'xbox') { if (Z.xbox) Z.xbox.play(); setTimeout(update, 1500); return; }
    if (pl.kind === 'homepod') {                                              // v48.6: OK – "Nacht" on/off (the mode you switch most by hand)
      if (!Z.homekit) return;
      var nOn = Z.houseMode && Z.houseMode('night');
      Z.homekit.mode('night', !nOn); Z.toast(nOn ? 'Nacht aus' : 'Nacht an'); setTimeout(update, 300); return;
    }
    if (pl.kind === 'robot') { if (Z.robotPanel) return Z.robotPanel.open(); if (Z.robot) Z.robot.act('toggle'); setTimeout(update, 1500); return; }   // v39: its own page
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
    selected = null; expanded = false; origin = null;                        // nothing chosen until you go to a device
    ctxRoom = hereRoom();                                                     // start in the view of this TV's room
    rotLabel();
    if (rotFor(ctxRoom) !== rot) { setRot(rotFor(ctxRoom)); draw(); }
    update();
  }

  function keyOf(a) {
    var k = (a && a.dataset && a.dataset.key) || '';
    if (k.indexOf('fp:') === 0) return k.slice(3);
    if (k.indexOf('fpl:') === 0) return k.slice(4);
    if (k.indexOf('wn:') === 0) return k.slice(3);                          // v38: a device tile of the room view
    return a && a.closest && a.closest('.fp-pop') ? selected : null;
  }
  /** ☰ on a device (in the plan, the list or its card): a light opens its full settings (brightness, colour, scenes,
   *  timers); a TV, the soundbar or the Sonos get a menu with what they can do. */
  function menuKey(a) {
    var key = keyOf(a), pl = placeOf(key);
    if (!pl || pl.key === 'rotate') return false;
    if (pl.mode === 'licht') {
      var d = assigned[key];
      if (!d || !Z.openSheet) return false;
      Z.openSheet(d.id);
      return true;
    }
    var m = actsFor(key);
    if (!m || !m.acts.length || !Z.options) return false;
    Z.options(m.title, m.acts);
    return true;
  }
  /** v40.6: what ☰ offers for a device (not a light): {title, acts} – the Wohnung page adds "Nach oben/unten" to it. */
  function actsFor(key) {
    var pl = placeOf(key);
    if (!pl || pl.mode === 'licht') return null;
    var later = function () { setTimeout(update, 700); };
    var acts = [];
    if (pl.kind === 'tv' && isHere(pl)) {
      var np = tvNow();
      acts.push({ icon: np && np.playing ? 'pause' : 'play', label: np && np.playing ? 'Pause' : 'Abspielen', run: function () { Z.tvMedia.action('toggle'); later(); } });
      acts.push({ icon: 'next', label: 'Weiter', run: function () { Z.tvMedia.action('next'); later(); } });
      acts.push({ icon: 'prev', label: 'Zurück', run: function () { Z.tvMedia.action('previous'); later(); } });
      if (Z.audio) {
        var lv = Z.audio.level();
        acts.push({ icon: 'volume', label: lv && lv.muted ? 'Ton an' : 'Stumm', run: function () { Z.audio.mute(); later(); } });
        var src = Z.audio.sources(), cur = Z.audio.current(), i = src.map(function (x) { return x.id; }).indexOf(cur);
        if (src.length > 1) acts.push({ icon: 'speaker', label: 'Ton über: ' + (src[i] ? src[i].name : '–') + ' → ' + src[(i + 1) % src.length].name, run: function () { Z.audio.select(src[(i + 1) % src.length].id); later(); } });
      }
    } else if (pl.kind === 'soundbar' || pl.kind === 'rear') {
      var sb = soundbarDev();
      if (!sb || sb.offline) return { title: pl.label, acts: [] };
      var L = function (x) { return (sb.labels || {})[x] || x; }, nx = function (list, c) { var k = (list || []).indexOf(c); return list && list.length ? list[(k + 1) % list.length] : c; };
      acts.push({ icon: 'power', label: sb.on ? 'Ausschalten' : 'Einschalten', run: function () { Z.soundbar.act('sb', 'power'); later(); } });
      if (sb.on) {
        acts.push({ icon: 'volume', label: sb.muted ? 'Ton an' : 'Stumm', run: function () { Z.soundbar.act('sb', 'mute'); later(); } });
        if (sb.inputs) acts.push({ icon: 'plug', label: 'Eingang: ' + L(sb.input || '–') + ' → ' + L(nx(sb.inputs, sb.input)), run: function () { Z.soundbar.act('sb', 'input', nx(sb.inputs, sb.input)); later(); } });
        if (sb.modes) acts.push({ icon: 'music', label: 'Klang: ' + L(sb.mode || '–') + ' → ' + L(nx(sb.modes, sb.mode)), run: function () { Z.soundbar.act('sb', 'mode', nx(sb.modes, sb.mode)); later(); } });
      }
    } else if (pl.kind === 'radiator') {                                     // v44.8: target, boost, off/on
      var ht = heaterOf(pl);
      if (!ht || ht.offline) return { title: heaterName(pl), acts: [] };
      [17, 19, 20, 21, 22].forEach(function (t) {
        acts.push({ icon: 'thermometer', label: t + ' °C' + (ht.target === t && !ht.off ? ' · jetzt' : ''), run: function () { Z.heating.set(ht.id, t); later(); } });
      });
      acts.push({ icon: 'flame', label: ht.boost ? 'Boost beenden' : 'Boost: ' + Z.heating.status().boostC + ' °C für ' + Z.heating.status().boostMin + ' Min', run: function () { Z.heating.boost(ht.id); later(); } });
      acts.push({ icon: 'power', label: ht.off ? 'Einschalten' : 'Ausschalten (Frostschutz)', run: function () { Z.heating.frost(ht.id, !ht.off); later(); } });
      return { title: heaterName(pl) + ' · ' + Z.heating.text(ht), acts: acts };
    } else if (pl.kind === 'purifier') {                                     // v44: on/off, its levels and modes, the timer, the filter
      var pu = purifierOf(pl);
      if (!pu || pu.offline) return { title: pu ? pu.name : pl.label, acts: [] };
      acts.push({ icon: 'power', label: pu.on ? 'Ausschalten' : 'Einschalten', run: function () { Z.purifier.power(pu.id, !pu.on); later(); } });
      pu.choices.forEach(function (c) {
        acts.push({ icon: 'wind', label: c.label + (c.active ? ' · läuft' : ''), run: function () { Z.purifier.set(pu.id, c.work, c.value); later(); } });
      });
      if (pu.timer) acts.push({ icon: 'close', label: 'Timer löschen (' + purifierText(pu).split(' · ').pop() + ')', run: function () { Z.purifier.timer(pu.id, 0); later(); } });
      [[30, '30 Min'], [60, '1 Std'], [120, '2 Std'], [240, '4 Std'], [480, '8 Std']].forEach(function (x) {
        acts.push({ icon: 'timer', label: 'Aus in ' + x[1], run: function () { Z.purifier.timer(pu.id, x[0]); later(); } });
      });
      if (pu.filter != null) acts.push({ icon: 'info', label: 'Filter: noch ' + pu.filter + ' %' + (pu.filter <= 10 ? ' – bald wechseln' : ''), run: function () { Z.purifier.refresh(pu.id).then(later); } });
      return { title: pu.name, acts: acts };
    } else if (pl.kind === 'robot') {
      var rb = Z.robot && Z.robot.status();
      if (!rb || !rb.configured) return { title: pl.label, acts: [] };
      acts.push({ icon: 'vacuum', label: rb.cleaning ? 'Pause' : 'Saugen', run: function () { Z.robot.act('toggle'); later(); } });
      acts.push({ icon: 'home', label: 'Zur Station', run: function () { Z.robot.act('home'); later(); } });
      acts.push({ icon: 'volume', label: 'Finden (piept)', run: function () { Z.robot.act('find'); } });
    } else if (pl.kind === 'homepod') {
      if (!Z.homekit) return { title: pl.label, acts: [] };
      [['away', 'Abwesend', 'home'], ['night', 'Nacht', 'moon'], ['air', 'Lüften', 'wind']].forEach(function (m) {
        var mon = Z.houseMode && Z.houseMode(m[0]);
        acts.push({ icon: m[2], label: m[1] + (mon ? ' ausschalten' : ' einschalten'), run: function () { Z.homekit.mode(m[0], !mon); later(); } });
      });
      var hh = Z.homekit.hub();
      if (hh.here && !hh.paired) acts.push({ icon: 'info', label: 'Apple-Home-Code zeigen', run: function () { Z.homekit.showCode(); } });
    } else if (pl.kind === 'xbox') {
      if (!Z.xbox) return { title: pl.label, acts: [] };
      acts.push({ icon: 'gamepad', label: 'Spielen (HDMI 4, Spiel-Klang)', run: function () { Z.xbox.play(); later(); } });
      acts.push({ icon: 'power', label: 'Nur wecken', run: function () { Z.xbox.wake(); later(); } });
      if (Z.xbox.menu) acts = acts.concat(Z.xbox.menu());                 // v50.4: which TV it is at
    } else if (pl.kind === 'sonos') {
      var sp = bathSonos();
      if (!sp) return { title: pl.label, acts: [] };
      acts.push({ icon: sp.playing ? 'pause' : 'play', label: sp.playing ? 'Pause' : 'Abspielen', run: function () { Z.sonos.act(sp.ip, 'toggle'); later(); } });
      acts.push({ icon: 'next', label: 'Weiter', run: function () { Z.sonos.act(sp.ip, 'next'); later(); } });
      acts.push({ icon: 'prev', label: 'Zurück', run: function () { Z.sonos.act(sp.ip, 'prev'); later(); } });
    }
    return { title: pl.kind === 'sonos' ? 'Sonos' : pl.label, acts: acts };
  }

  /** CH +/− (or the volume keys, if they reach TV2K) on a device: a light dims, a TV / soundbar / Sonos gets louder or softer. */
  function volumeKey(a, dir) {
    var pl = placeOf(keyOf(a));
    if (!pl) return false;
    if (pl.mode === 'licht') {
      var d = assigned[pl.key];
      if (!d || d.offline) return true;
      if (!d.on) { if (dir > 0) Z.lights.toggle(d.id); return true; }
      Z.lights.dim(d.id, dir);
      return true;
    }
    if (pl.kind === 'purifier') { var pu = purifierOf(pl); if (pu && !pu.offline) Z.purifier.step(pu.id, dir); }      // v44: one fan level up / down
    else if (pl.kind === 'radiator') { var ht = heaterOf(pl); if (ht && !ht.offline) Z.heating.step(ht.id, dir); }     // v44.8: target ±1 °C
    else if (pl.kind === 'tv') { if (isHere(pl) && Z.audio) Z.audio.change(dir); }
    else if (pl.kind === 'soundbar' || pl.kind === 'rear') { var sb = soundbarDev(); if (sb && sb.on) Z.soundbar.act('sb', 'volume', Math.max(0, (sb.volume || 0) + dir * 2)); }
    else if (pl.kind === 'xbox') { if (Z.soundbar) { var xsb = soundbarDev(); if (xsb && xsb.on) Z.soundbar.act('sb', 'volume', Math.max(0, (xsb.volume || 0) + dir * 2)); } }
    else if (pl.kind === 'sonos') { var sp = bathSonos(); if (sp) Z.sonos.act(sp.ip, 'volume', Math.max(0, Math.min(100, (sp.volume || 0) + dir * 3))); }
    setTimeout(update, 500);
    return true;
  }
  Z.hooks.volume.unshift(volumeKey);

  // leaving the devices (top bar, moods, Drehen …) puts the card away
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (!selected || !t || !t.closest) return;
    if (t.closest('.fp-spot, .fpl-item, .fp-pop')) return;
    deselect();
  });

  Z.floorplan = {
    menu: menuKey,
    actsFor: actsFor, lightOf: function (key) { return assigned[key] || null; },
    expand: expand,
    collapse: collapse,
    expanded: function () { return expanded; },
    mountMini: mountMini,
    miniInto: miniInto,
    /** v35.8/36: a small plan that turns slowly (the screensaver) – one turn in 4 minutes, 10 pictures a second (tiny steps look smooth). */
    spinInto: function (host) {
      var m = newMini(null);
      m.svg.classList.add('fp-spin');
      m.angle = rotFor(hereRoom()) * 90 + 30;
      host.appendChild(m.svg);
      if (built) { drawMini(m); update(); }
      var last = 0, t = setInterval(function () {
        if (document.hidden || !built) return;
        var now = performance.now(), dt = last ? Math.min(300, now - last) : 100; last = now;
        m.angle = (m.angle + dt * .0015) % 360;
        m.svg.style.setProperty('--rp', -Math.round(now % 3600) + 'ms');   // the sound waves go on where they were
        drawMini(m);
        update();
      }, 100);
      return function () { clearInterval(t); minis = minis.filter(function (x) { return x !== m; }); if (m.svg.parentNode) m.svg.parentNode.removeChild(m.svg); };
    },
    mount: function (host) { if (!built) build(host); page('licht'); },
    /** v31: the plan as data for the phone app's home screen – rooms, walls, windows and the places with the light each one shows. */
    geometry: function () {
      assign();
      return { w: W, h: H, rooms: ROOMS.map(function (r) { return { id: r.id, name: r.name, x: r.x, y: r.y, w: r.w, h: r.h }; }), walls: WALLS, windows: WINDOWS,
        places: PLACES.filter(function (p) { return !p.artPending; }).map(function (p) { var d = assigned[p.key]; return { key: p.key, room: p.room, kind: p.kind, x: p.x, y: p.y, z: p.z == null ? null : p.z, label: p.label, mode: p.mode || 'licht', light: d ? d.id : null,
          draw: p.draw || null, with: p.with || null, heat: p.kind === 'radiator' ? ((heaterOf(p) || {}).id || null) : null, note: p.pending || p.noThermostat || null, towel: !!p.towel, minor: !!p.minor, device: p.device || null, cm: p.cm || null, board: p.board || null, lying: !!p.lying, bar: p.bar || null, stand: p.stand || null, sides: p.sides || null, wave: p.wave || null, rise: p.rise || null, shelf: p.shelf || null, inShelf: p.inShelf || null }; }) };   // v41: its shape from above, the pin it shares, a small pin
    },
    update: update,
    page: page,
    /** v38: every device with its room and what it shows now – the room view (wohnung.js) draws its tiles from this. */
    devices: function () {
      if (built) assign();
      return PLACES.filter(function (p) { return p.key !== 'rotate' && !p.sub; }).map(function (p) {
        var st = devState[p.key] || {}, d = assigned[p.key] || null;
        return { key: p.key, room: p.room, kind: p.kind, mode: p.mode || 'licht', x: p.x, y: p.y, label: st.name || p.label, state: st.state || '',
          on: !!st.on, off: !!st.off, color: st.color || '#ffd27a', light: d ? d.id : null, b: d && d.on ? d.b : null, bt: !!p.bt,
          known: p.mode === 'musik' || !!d };
      });
    },
    rest: function () { return built ? assign() : []; },                                       // lights the plan does not know
    activate: function (key) { var pl = placeOf(key); if (!pl) return; if (pl.mode === 'licht') toggle(pl); else musicToggle(pl); },
    nudge: function (key, dir) { return volumeKey({ dataset: { key: 'wn:' + key } }, dir); },  // ◀▶ on a tile: dim / louder
    rooms: function () { return ROOMS.map(function (r) { return { id: r.id, name: r.name, x: r.x, y: r.y, w: r.w, h: r.h }; }); },
    /** v44.8: each room's temperature from its thermostats (several: the mean), the target and whether one heats now.
     *  {living: {temp, target, heating, off, n}, …} – rooms without a thermostat are left out. */
    roomTemps: function () {
      var out = {};
      (Z.heating ? Z.heating.list() : []).forEach(function (d) {
        var pl = PLACES.filter(function (p) { return p.kind === 'radiator' && p.match && p.match.test(d.name); })[0], room = pl ? pl.room : d.room;
        if (!room || d.offline || d.temp == null) return;
        var o = out[room] || (out[room] = { temp: 0, target: null, heating: false, off: true, n: 0 });
        o.temp += d.temp; o.n++;
        if (!d.off) { o.off = false; o.target = Math.max(o.target == null ? -99 : o.target, d.target); }
        if (d.heating) o.heating = true;
      });
      Object.keys(out).forEach(function (k) { out[k].temp = Math.round(out[k].temp / out[k].n * 10) / 10; });
      return out;
    },
    walls: function () { return WALLS; },
    /** v47: the thermostats by their place on the plan: [{id, name ("Heizung rechts"), room, d (Z.heating's)}], this TV's room first. */
    heaters: function () {
      var out = [];
      PLACES.forEach(function (pl) {
        if (pl.kind !== 'radiator' || pl.noThermostat) return;
        var d = heaterOf(pl);
        if (d && !out.some(function (o) { return o.id === d.id; })) out.push({ id: d.id, name: heaterName(pl), room: pl.room, d: d });
      });
      (Z.heating ? Z.heating.list() : []).forEach(function (d) { if (!out.some(function (o) { return o.id === d.id; })) out.push({ id: d.id, name: d.name, room: d.room || '', d: d }); });
      var here = Z.state && /schlaf|bed/i.test(Z.state.room || '') ? 'bed' : 'living';
      return out.filter(function (o) { return o.room === here; }).concat(out.filter(function (o) { return o.room !== here; }));
    }
  };
})();

(function () {
  // mount once the page is there; refresh now and then while a plan page is visible (Sonos, states)
  var host = document.getElementById('floorplan');
  if (!host || !Z.floorplan || Z.isOverlay) return;            // v34: the control center over other apps needs no plan – it starts much faster
  Z.floorplan.mount(host);
  var pc = document.getElementById('planCard');
  if (pc && !window.Plan3D) Z.floorplan.mountMini(pc);          // v40: plan.js draws the Start card with the one plan
  setInterval(function () {
    var p1 = document.getElementById('pageLicht'), p0 = document.getElementById('pageStart');
    if (!document.hidden && !(Z.away && Z.away()) && ((p1 && !p1.hidden) || (p0 && !p0.hidden && pc && !pc.hidden))) Z.floorplan.update();
  }, 4000);
})();
