/* Zuhause – floor plan of the flat on the Licht page.
 *
 * The rooms as drawn by hand (Wohnzimmer, Küche, Schlafzimmer, Flur, Bad), seen from above like a small
 * architectural model: raised walls with shadows, glassy floors, furniture with depth. Every light sits where it
 * really is and, when on, shines into its room in its own colour and brightness; the TV backlight lights up the
 * wall around the TV. Lights are selected right in the plan (OK switches, hold OK dims with ▲▼); the panel next to
 * the plan has brightness, colours and the light window (scenes, timers). Soundbars and the Sonos in the bathroom
 * are drawn too. Plan units: 1000 × 1040. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var W = 1000, H = 1040, T = 14;                                           // plan size, wall thickness

  var ROOMS = [
    { id: 'living', name: 'Wohnzimmer', color: '#c2185b', x: 0, y: 0, w: 595, h: 569 },
    { id: 'kitchen', name: 'Küche', color: '#0b7fbf', x: 595, y: 0, w: 405, h: 573 },
    { id: 'bed', name: 'Schlafzimmer', color: '#14a08a', x: 0, y: 569, w: 603, h: 471 },
    { id: 'hall', name: 'Flur', color: '#e8edf4', x: 603, y: 573, w: 397, h: 182 },
    { id: 'bath', name: 'Bad', color: '#f59e1b', x: 603, y: 755, w: 397, h: 285 }
  ];
  // Walls as segments; door openings are simply left out (and get a swing arc).
  var WALLS = [
    [0, 0, 1000, 0], [0, 0, 0, 1040], [0, 1040, 1000, 1040], [1000, 0, 1000, 610], [1000, 720, 1000, 1040],
    [595, 0, 595, 320], [595, 440, 595, 569],                                          // living | kitchen
    [0, 569, 370, 569], [450, 569, 603, 569],                                          // living | bedroom
    [603, 569, 680, 573], [760, 573, 1000, 573],                                       // kitchen | hall
    [603, 573, 603, 610], [603, 700, 603, 1040],                                       // bedroom | hall, bath
    [603, 755, 750, 755], [830, 755, 1000, 755]                                        // hall | bath
  ];
  var DOORS = [[595, 320, 'v', 120], [370, 569, 'h', 80], [603, 610, 'v', 90], [680, 573, 'h', 80], [750, 755, 'h', 80], [1000, 610, 'v', 110]];
  var WINDOWS = [[0, 80, 'v', 125], [0, 313, 'v', 122], [754, 0, 'h', 88], [0, 714, 'v', 124]];

  // Where each light is. Matched to the Govee devices by name; Bluetooth strips arrive with the next update.
  var PLACES = [
    { key: 'kitchen', room: 'kitchen', kind: 'bulb', x: 783, y: 270, match: /k(ü|ue)che|kitchen/i, label: 'Küche' },
    { key: 'bedroom', room: 'bed', kind: 'bulb', x: 294, y: 790, match: /schlafzimmer|bedroom/i, label: 'Schlafzimmer' },
    { key: 'ambi', room: 'living', kind: 'ambi', x: 155, y: 462, match: /backlight|ambi|fernseh|\btv\b/i, label: 'TV-Hintergrund' },
    { key: 'rope', room: 'bed', kind: 'rope', x: 560, y: 820, match: /neon|rope/i, label: 'Neon Rope' },
    { key: 'strip1', room: 'bed', kind: 'strip', x: 360, y: 950, match: /schrank\s*links|streifen\s*1|strip\s*1|links/i, label: 'Schrank Links', bt: true },   // H6125, Bluetooth
    { key: 'strip2', room: 'bed', kind: 'strip', x: 480, y: 950, match: /schrank\s*rechts|streifen\s*2|strip\s*2|rechts/i, label: 'Schrank Rechts', bt: true }
  ];

  var box, svg, glowLayer, panel, hot = {}, assigned = {}, selected = null, built = false, extraBox;

  function s(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function roomById(id) { return ROOMS.filter(function (r) { return r.id === id; })[0]; }

  // ------------------------------------------------------------------ drawing (once)
  function defs() {
    var d = s('defs', {}, svg);
    // raised walls / furniture: soft drop shadow
    var f = s('filter', { id: 'fpShadow', x: '-20%', y: '-20%', width: '140%', height: '140%' }, d);
    s('feDropShadow', { dx: 4, dy: 7, stdDeviation: 5, 'flood-color': '#000', 'flood-opacity': '.45' }, f);
    var f2 = s('filter', { id: 'fpSoft', x: '-30%', y: '-30%', width: '160%', height: '160%' }, d);
    s('feDropShadow', { dx: 2, dy: 4, stdDeviation: 3, 'flood-color': '#000', 'flood-opacity': '.35' }, f2);
    var g = s('filter', { id: 'fpGlow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, d);
    s('feGaussianBlur', { stdDeviation: 9 }, g);
    var g2 = s('filter', { id: 'fpBlur', x: '-50%', y: '-50%', width: '200%', height: '200%' }, d);
    s('feGaussianBlur', { stdDeviation: 26 }, g2);
    // floor: glassy gradient per room, inner shade at the walls
    ROOMS.forEach(function (r) {
      var lg = s('linearGradient', { id: 'fpFloor-' + r.id, x1: 0, y1: 0, x2: 1, y2: 1 }, d);
      s('stop', { offset: 0, 'stop-color': r.color, 'stop-opacity': r.id === 'hall' ? .55 : .62 }, lg);
      s('stop', { offset: 1, 'stop-color': r.color, 'stop-opacity': r.id === 'hall' ? .3 : .38 }, lg);
      var cp = s('clipPath', { id: 'fpClip-' + r.id }, d);
      s('rect', { x: r.x, y: r.y, width: r.w, height: r.h }, cp);
    });
    var sheen = s('linearGradient', { id: 'fpSheen', x1: 0, y1: 0, x2: .7, y2: 1 }, d);
    s('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': .22 }, sheen);
    s('stop', { offset: .45, 'stop-color': '#fff', 'stop-opacity': .04 }, sheen);
    s('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, sheen);
    var wall = s('linearGradient', { id: 'fpWall', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
    s('stop', { offset: 0, 'stop-color': '#ffffff' }, wall);
    s('stop', { offset: 1, 'stop-color': '#c9d1de' }, wall);
    var wood = s('linearGradient', { id: 'fpWood', x1: 0, y1: 0, x2: 1, y2: 1 }, d);
    s('stop', { offset: 0, 'stop-color': '#b8865a' }, wood);
    s('stop', { offset: 1, 'stop-color': '#7a5233' }, wood);
    var fabric = s('linearGradient', { id: 'fpFabric', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
    s('stop', { offset: 0, 'stop-color': '#9fc0ee' }, fabric);
    s('stop', { offset: 1, 'stop-color': '#5f86c4' }, fabric);
    var black = s('linearGradient', { id: 'fpBlack', x1: 0, y1: 0, x2: 1, y2: 1 }, d);
    s('stop', { offset: 0, 'stop-color': '#3a3f4b' }, black);
    s('stop', { offset: 1, 'stop-color': '#0d0f14' }, black);
    var white = s('linearGradient', { id: 'fpWhite', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
    s('stop', { offset: 0, 'stop-color': '#ffffff' }, white);
    s('stop', { offset: 1, 'stop-color': '#d7dde8' }, white);
  }

  function floors() {
    var g = s('g', {}, svg);
    s('rect', { x: -6, y: -6, width: W + 12, height: H + 12, rx: 18, fill: '#0b0d18', opacity: .55 }, g);
    ROOMS.forEach(function (r) {
      s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: '#141726' }, g);
      s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'url(#fpFloor-' + r.id + ')', class: 'fp-floor', 'data-room': r.id }, g);
    });
    // fine floor pattern: wood planks in living/bed, tiles in kitchen/bath
    var p = s('g', { opacity: .1, stroke: '#fff', 'stroke-width': 1 }, svg);
    for (var y = 40; y < 569; y += 40) s('line', { x1: 0, y1: y, x2: 595, y2: y }, p);
    for (y = 609; y < 1040; y += 40) s('line', { x1: 0, y1: y, x2: 603, y2: y }, p);
    for (var x = 635; x < 1000; x += 40) { s('line', { x1: x, y1: 0, x2: x, y2: 573 }, p); s('line', { x1: x, y1: 755, x2: x, y2: 1040 }, p); }
    for (y = 40; y < 573; y += 40) s('line', { x1: 595, y1: y, x2: 1000, y2: y }, p);
    for (y = 795; y < 1040; y += 40) s('line', { x1: 603, y1: y, x2: 1000, y2: y }, p);
  }

  function furniture() {
    var g = s('g', { filter: 'url(#fpSoft)' }, svg);
    // Wohnzimmer: sofa with cushions, rug, side table, arc floor lamp; TV + soundbar on the wall to the bedroom
    s('rect', { x: 150, y: 190, width: 300, height: 190, rx: 26, fill: '#ffffff', opacity: .1 }, g);           // rug
    s('rect', { x: 70, y: 18, width: 240, height: 104, rx: 22, fill: 'url(#fpFabric)' }, g);
    s('rect', { x: 70, y: 18, width: 240, height: 30, rx: 14, fill: '#7ea3dc' }, g);
    s('rect', { x: 84, y: 52, width: 102, height: 60, rx: 12, fill: '#a9c7f1' }, g);
    s('rect', { x: 194, y: 52, width: 102, height: 60, rx: 12, fill: '#a9c7f1' }, g);
    s('rect', { x: 62, y: 30, width: 18, height: 88, rx: 9, fill: '#6f95d1' }, g);
    s('rect', { x: 300, y: 30, width: 18, height: 88, rx: 9, fill: '#6f95d1' }, g);
    s('circle', { cx: 352, cy: 52, r: 18, fill: '#e9edf5' }, g);                                          // floor lamp
    s('path', { d: 'M352 52 Q 300 150 236 120', fill: 'none', stroke: '#cfd6e2', 'stroke-width': 5, 'stroke-linecap': 'round' }, g);
    s('circle', { cx: 236, cy: 120, r: 13, fill: '#fff3d6' }, g);
    s('rect', { x: 230, y: 230, width: 140, height: 80, rx: 14, fill: 'url(#fpWood)' }, g);              // coffee table
    tv(g, 70, 542, 'down');
    soundbar(g, 90, 512, 'Soundbar');
    // Küche: counter along the right wall with sink and hob, small table
    s('rect', { x: 920, y: 40, width: 66, height: 330, rx: 8, fill: 'url(#fpWhite)' }, g);
    s('rect', { x: 930, y: 90, width: 46, height: 56, rx: 10, fill: '#b9c6d6' }, g);
    for (var i = 0; i < 4; i++) s('circle', { cx: 943 + (i % 2) * 22, cy: 230 + Math.floor(i / 2) * 26, r: 9, fill: '#2b2f3a' }, g);
    s('rect', { x: 660, y: 400, width: 150, height: 100, rx: 16, fill: 'url(#fpWood)' }, g);
    // Schlafzimmer: bed (head at the window wall), wardrobe at the bottom wall, TV on the wall to the living room
    s('rect', { x: 30, y: 850, width: 250, height: 176, rx: 16, fill: 'url(#fpWood)' }, g);
    s('rect', { x: 40, y: 858, width: 232, height: 160, rx: 14, fill: '#eef2f8' }, g);
    s('rect', { x: 110, y: 858, width: 162, height: 160, rx: 14, fill: 'url(#fpFabric)' }, g);
    s('rect', { x: 50, y: 872, width: 52, height: 62, rx: 14, fill: '#ffffff' }, g);
    s('rect', { x: 50, y: 944, width: 52, height: 62, rx: 14, fill: '#ffffff' }, g);
    s('rect', { x: 300, y: 968, width: 250, height: 62, rx: 8, fill: 'url(#fpWood)', class: 'fp-wardrobe' }, g);
    s('line', { x1: 425, y1: 972, x2: 425, y2: 1026, stroke: '#5c3d25', 'stroke-width': 3 }, g);
    tv(g, 70, 584, 'up');
    soundbar(g, 90, 606, 'Soundbar');
    // Bad: tub, sink, toilet, the Sonos
    s('rect', { x: 860, y: 790, width: 124, height: 236, rx: 40, fill: 'url(#fpWhite)' }, g);
    s('rect', { x: 874, y: 806, width: 96, height: 204, rx: 32, fill: '#bfe3f2' }, g);
    s('rect', { x: 625, y: 770, width: 110, height: 60, rx: 18, fill: 'url(#fpWhite)' }, g);
    s('ellipse', { cx: 680, cy: 800, rx: 30, ry: 18, fill: '#cfe7f3' }, g);
    s('ellipse', { cx: 650, cy: 985, rx: 30, ry: 38, fill: 'url(#fpWhite)' }, g);
    sonos(g, 770, 880);
    // Flur: mat at the front door, coat rack
    s('rect', { x: 930, y: 620, width: 50, height: 90, rx: 8, fill: '#3a3f4b', opacity: .8 }, g);
    s('rect', { x: 640, y: 600, width: 22, height: 120, rx: 6, fill: 'url(#fpWood)' }, g);
  }

  function tv(g, x, y, facing) {
    s('rect', { x: x, y: y, width: 170, height: 16, rx: 5, fill: 'url(#fpBlack)', class: 'fp-tv' }, g);
    s('rect', { x: x + 6, y: facing === 'down' ? y + 3 : y + 9, width: 158, height: 4, rx: 2, fill: '#6c7a96', opacity: .7 }, g);
  }
  function soundbar(g, x, y, label) {
    s('rect', { x: x, y: y, width: 130, height: 14, rx: 7, fill: 'url(#fpBlack)', class: 'fp-soundbar' }, g);
    s('circle', { cx: x + 120, cy: y + 7, r: 2.6, fill: '#7fdc9a', class: 'fp-led' }, g);
  }
  function sonos(g, x, y) {
    var sg = s('g', { class: 'fp-sonos' }, g);
    s('rect', { x: x - 26, y: y - 16, width: 52, height: 32, rx: 12, fill: 'url(#fpBlack)' }, sg);
    s('circle', { cx: x + 16, cy: y, r: 3, fill: '#fff', opacity: .7 }, sg);
    var waves = s('g', { class: 'fp-waves', fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' }, sg);
    s('path', { d: 'M' + (x + 36) + ' ' + (y - 14) + ' q 12 14 0 28' }, waves);
    s('path', { d: 'M' + (x + 48) + ' ' + (y - 24) + ' q 20 24 0 48' }, waves);
  }

  function walls() {
    var g = s('g', { filter: 'url(#fpShadow)' }, svg);
    WALLS.forEach(function (w) {
      var x = Math.min(w[0], w[2]) - T / 2, y = Math.min(w[1], w[3]) - T / 2;
      s('rect', { x: x, y: y, width: Math.abs(w[2] - w[0]) + T, height: Math.abs(w[3] - w[1]) + T, rx: 3, fill: 'url(#fpWall)' }, g);
    });
    var d = s('g', { fill: 'none', stroke: '#fff', 'stroke-width': 2, opacity: .45 }, svg);
    DOORS.forEach(function (o) {                                                  // door leaf + swing arc
      var x = o[0], y = o[1], L = o[3];
      if (o[2] === 'v') { s('line', { x1: x, y1: y, x2: x - L * .9, y2: y + 6 }, d); s('path', { d: 'M' + (x - L * .9) + ' ' + (y + 6) + ' A ' + L + ' ' + L + ' 0 0 0 ' + x + ' ' + (y + L) }, d); }
      else { s('line', { x1: x, y1: y, x2: x + 6, y2: y + L * .9 }, d); s('path', { d: 'M' + (x + 6) + ' ' + (y + L * .9) + ' A ' + L + ' ' + L + ' 0 0 0 ' + (x + L) + ' ' + y }, d); }
    });
    var wn = s('g', {}, svg);
    WINDOWS.forEach(function (o) {
      var v = o[2] === 'v';
      s('rect', { x: v ? o[0] - 9 : o[0], y: v ? o[1] : o[1] - 9, width: v ? 18 : o[3], height: v ? o[3] : 18, rx: 4, fill: '#bfe6ff', opacity: .85, stroke: '#fff', 'stroke-width': 2 }, wn);
    });
  }

  function labels() {
    var g = s('g', { class: 'fp-labels' }, svg);
    var pos = { living: [300, 430], kitchen: [700, 545], bed: [470, 640], hall: [790, 660], bath: [770, 1012] };
    ROOMS.forEach(function (r) {
      var p = pos[r.id];
      var t = s('text', { x: p[0], y: p[1], 'text-anchor': 'middle', class: 'fp-room' + (r.id === 'hall' ? ' dark' : '') }, g);
      t.textContent = r.name;
      var c = s('text', { x: p[0], y: p[1] + 24, 'text-anchor': 'middle', class: 'fp-count' + (r.id === 'hall' ? ' dark' : ''), 'data-room': r.id }, g);
      c.textContent = '';
    });
  }

  // ------------------------------------------------------------------ light, as it shines
  function glowFor(pl) {
    var room = roomById(pl.room), g = s('g', { 'clip-path': 'url(#fpClip-' + pl.room + ')', class: 'fp-glow', 'data-key': pl.key }, glowLayer);
    var id = 'fpGrad-' + pl.key, d = svg.querySelector('defs');
    var rg = s('radialGradient', { id: id }, d);
    s('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 1 }, rg);
    s('stop', { offset: .28, 'stop-color': '#fff', 'stop-opacity': .7 }, rg);
    s('stop', { offset: .62, 'stop-color': '#fff', 'stop-opacity': .22 }, rg);
    s('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, rg);
    if (pl.kind === 'bulb') {
      s('circle', { cx: pl.x, cy: pl.y, r: Math.max(room.w, room.h) * .7, fill: 'url(#' + id + ')' }, g);
      s('circle', { cx: pl.x, cy: pl.y, r: 150, fill: 'url(#' + id + ')' }, g);
    }
    else if (pl.kind === 'ambi') {                                                // the wall around the TV, and the floor in front
      s('ellipse', { cx: 155, cy: 556, rx: 240, ry: 170, fill: 'url(#' + id + ')' }, g);
      s('ellipse', { cx: 155, cy: 556, rx: 140, ry: 70, fill: 'url(#' + id + ')' }, g);
      s('ellipse', { cx: 155, cy: 556, rx: 110, ry: 40, fill: 'url(#' + id + ')' }, g);
      s('rect', { x: 50, y: 548, width: 210, height: 22, rx: 11, fill: '#fff', class: 'fp-line', filter: 'url(#fpGlow)' }, g);
    } else if (pl.kind === 'rope') {
      s('ellipse', { cx: 560, cy: 830, rx: 200, ry: 240, fill: 'url(#' + id + ')' }, g);
      s('path', { d: 'M588 720 q -18 30 0 60 q 18 30 0 60 q -18 30 0 60', fill: 'none', stroke: '#fff', 'stroke-width': 10, 'stroke-linecap': 'round', class: 'fp-line', filter: 'url(#fpGlow)' }, g);
      s('path', { d: 'M588 720 q -18 30 0 60 q 18 30 0 60 q -18 30 0 60', fill: 'none', stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'round', class: 'fp-core' }, g);
    } else {                                                                      // strip behind the wardrobe: lights the wall
      var cx = pl.key === 'strip1' ? 362 : 488;
      s('ellipse', { cx: cx, cy: 1010, rx: 170, ry: 150, fill: 'url(#' + id + ')' }, g);
      s('rect', { x: cx - 60, y: 1028, width: 120, height: 10, rx: 5, fill: '#fff', class: 'fp-line', filter: 'url(#fpGlow)' }, g);
    }
    return { g: g, grad: rg };
  }

  function build(host) {
    box = Z.el('div', 'fp');
    var stage = Z.el('div', 'fp-stage');
    svg = s('svg', { viewBox: '-20 -20 ' + (W + 40) + ' ' + (H + 40), class: 'fp-svg', 'aria-hidden': 'true' });
    defs();
    floors();
    glowLayer = s('g', { class: 'fp-glows' }, svg);
    furniture();
    walls();
    s('rect', { x: -20, y: -20, width: W + 40, height: H + 40, rx: 26, fill: 'url(#fpSheen)', 'pointer-events': 'none' }, svg);   // glass sheen
    labels();
    stage.appendChild(svg);
    PLACES.forEach(function (pl) {
      pl.glow = glowFor(pl);
      var b = Z.el('button', 'fp-spot focusable');
      b.dataset.key = 'fp:' + pl.key;
      b.style.left = ((pl.x + 20) / (W + 40) * 100) + '%';
      b.style.top = ((pl.y + 20) / (H + 40) * 100) + '%';
      b.innerHTML = '<i class="fp-ic">' + ICONS[pl.kind] + '</i>';
      b.addEventListener('focus', function () { select(pl.key); });
      b.addEventListener('click', function () { toggle(pl); });
      b.dataset.hold = '1';
      b.addEventListener('hold', function () { startDim(pl); });
      stage.appendChild(b);
      hot[pl.key] = b;
    });
    box.appendChild(stage);
    panel = Z.el('div', 'fp-panel card');
    box.appendChild(panel);
    host.appendChild(box);
    built = true;
  }

  var ICONS = {
    bulb: '<svg viewBox="0 0 24 24"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
    ambi: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M1 4l2 2M23 4l-2 2M1 20l2-2M23 20l-2-2"/></svg>',
    rope: '<svg viewBox="0 0 24 24"><path d="M6 3c4 3-4 6 0 9s-4 6 0 9"/><path d="M14 3c4 3-4 6 0 9s-4 6 0 9"/></svg>',
    strip: '<svg viewBox="0 0 24 24"><rect x="2" y="9" width="20" height="6" rx="3"/><path d="M6 12h.01M10 12h.01M14 12h.01M18 12h.01"/></svg>'
  };

  // ------------------------------------------------------------------ state
  function assign() {
    var list = Z.lights ? Z.lights.list() : [], used = {};
    assigned = {};
    PLACES.forEach(function (pl) {
      var d = list.filter(function (l) { return !used[l.id] && pl.match.test(l.name); })[0];
      if (d) { assigned[pl.key] = d; used[d.id] = true; }
    });
    return list.filter(function (l) { return !used[l.id]; });               // lights not in the plan
  }

  function update() {
    if (!built) return;
    var rest = assign(), perRoom = {};
    PLACES.forEach(function (pl) {
      var d = assigned[pl.key], on = !!(d && d.on && !d.offline), b = hot[pl.key];
      var col = d && d.color ? d.color : '#ffd27a', k = on ? .55 + .45 * Math.min(100, d.b || 100) / 100 : 0;
      pl.glow.g.style.opacity = k;
      Array.prototype.forEach.call(pl.glow.grad.children, function (st) { st.setAttribute('stop-color', col); });
      Array.prototype.forEach.call(pl.glow.g.querySelectorAll('.fp-line, .fp-core'), function (e) { e.setAttribute(e.tagName === 'path' ? 'stroke' : 'fill', col); });
      b.classList.toggle('on', on);
      b.classList.toggle('missing', !d);
      b.classList.toggle('offline', !!(d && d.offline));
      b.style.setProperty('--c', col);
      b.setAttribute('aria-label', (d ? d.name : pl.label) + (on ? ', an' : ', aus'));
      if (on) perRoom[pl.room] = (perRoom[pl.room] || 0) + 1;
    });
    ROOMS.forEach(function (r) {
      var t = svg.querySelector('.fp-count[data-room="' + r.id + '"]'), n = perRoom[r.id] || 0;
      if (t) t.textContent = n ? n + (n === 1 ? ' Licht an' : ' Lichter an') : '';
      var f = svg.querySelector('.fp-floor[data-room="' + r.id + '"]');
      if (f) f.style.filter = n ? 'brightness(1.08) saturate(1.05)' : 'brightness(.62) saturate(.8)';   // dark rooms stay dim
    });
    var sonosOn = Z.sonos && Z.sonos.list().some(function (sp) { return sp.playing; });
    svg.classList.toggle('sonos-playing', !!sonosOn);
    renderExtras(rest);
    renderPanel();
  }

  /** Lights the plan does not know yet – still controllable, below the panel. */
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

  function select(key) { selected = key; renderPanel(); }

  function renderPanel() {
    var pl = PLACES.filter(function (p) { return p.key === selected; })[0] || PLACES[0], d = assigned[pl.key];
    var room = roomById(pl.room);
    Z.keepFocus(function () {
      panel.innerHTML = '';
      var head = Z.el('div', 'fp-head');
      var ic = Z.el('span', 'fp-pic' + (d && d.on ? ' on' : ''));
      ic.innerHTML = ICONS[pl.kind];
      if (d && d.on) { ic.style.background = d.color; ic.style.boxShadow = '0 0 2rem ' + d.color; }
      head.appendChild(ic);
      var t = Z.el('div', 'fp-title');
      t.appendChild(Z.el('b', '', d ? d.name : pl.label));
      t.appendChild(Z.el('span', '', room.name + ' · ' + (!d ? (pl.bt ? 'Bluetooth – kommt mit dem nächsten Update' : 'nicht gefunden') : d.offline ? 'nicht erreichbar' : d.on ? 'an · ' + (d.b != null ? d.b + ' %' : '') : 'aus')));
      head.appendChild(t);
      panel.appendChild(head);
      if (!d) {
        panel.appendChild(Z.el('p', 'fp-note', pl.bt ? 'Die Streifen hinter dem Schrank hängen nur an Bluetooth. Der Fire TV steuert sie bald direkt.'
          : 'In Govee kein Licht mit passendem Namen gefunden.'));
        return;
      }
      var row = Z.el('div', 'fp-row');
      var pw = Z.el('button', 'btn focusable' + (d.on ? ' on' : ''), d.on ? 'Ausschalten' : 'Einschalten');
      pw.dataset.key = 'fp-power';
      pw.addEventListener('click', function () { Z.lights.toggle(d.id); });
      row.appendChild(pw);
      [['−', -1], ['+', 1]].forEach(function (x) {
        var b = Z.el('button', 'btn focusable fp-step', x[0]);
        b.dataset.key = 'fp-b' + x[1];
        b.addEventListener('click', function () { Z.lights.dim(d.id, x[1]); });
        row.appendChild(b);
      });
      var bar = Z.el('span', 'fp-bar');
      bar.innerHTML = '<i style="width:' + (d.on ? d.b || 0 : 0) + '%;background:' + d.color + '"></i>';
      row.appendChild(bar);
      panel.appendChild(row);
      var sw = Z.el('div', 'fp-swatches');
      Z.lights.colors().slice(0, 10).forEach(function (c, i) {
        var b = Z.el('button', 'fp-sw focusable');
        b.dataset.key = 'fp-c' + i;
        b.style.background = c.css;
        b.setAttribute('aria-label', c.label);
        b.addEventListener('click', function () { Z.lights.setColor(d.id, { rgb: c.rgb, ct: c.ct }); });
        sw.appendChild(b);
      });
      panel.appendChild(sw);
      var more = Z.el('button', 'btn focusable fp-more', 'Szenen, Timer und mehr …');
      more.dataset.key = 'fp-more';
      more.addEventListener('click', function () { Z.openSheet(d.id); });
      panel.appendChild(more);
    });
  }

  function toggle(pl) {
    var d = assigned[pl.key];
    if (!d) return Z.toast(pl.bt ? pl.label + ': Bluetooth – kommt mit dem nächsten Update' : pl.label + ': in Govee nicht gefunden');
    if (d.offline) return Z.toast(d.name + ' ist nicht erreichbar');
    Z.lights.toggle(d.id);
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

  Z.floorplan = {
    mount: function (host) { if (!built) build(host); update(); },
    update: update
  };
})();

(function () {
  // mount once the page is there; refresh now and then while the Licht page is visible (Sonos playing, states)
  var host = document.getElementById('floorplan');
  if (!host || !Z.floorplan) return;
  Z.floorplan.mount(host);
  setInterval(function () { var p = document.getElementById('pageLicht'); if (p && !p.hidden && !document.hidden) Z.floorplan.update(); }, 4000);
})();
