/* TV2K v40 – THE floor plan, one renderer for everything: the phone, the TV's Wohnung page, the Start card, the
 * control center and the screensaver. Roborock-like: dark floor with a fine grid, solid walls (lower near the viewer,
 * like a doll's house), devices as pins with their icon, the light of what is on on the floor; a chosen device is
 * zoomed in on ("heranholen"). Pure drawing – who is on, what a tap does and how it turns comes from outside.
 * Plain ES5, no globals but Plan3D. */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var WALL_H = 120, LIFT = 140, SLAB = 22, TH = 13;
  /** Where each device sits (moved apart a little so every one can be chosen); else its own x/y. */
  var POS = { 'tv-living': [205, 500], soundbar: [95, 505], xbox: [330, 505], 'rear-l': [345, 80], 'rear-r': [70, 80],
    ambi: [140, 690], 'ambi-living': [255, 395], 'tv-bed': [225, 640], rope: [540, 820], strip1: [475, 975], strip2: [325, 975], robot: [52, 360] };
  var KIND_IC = { bulb: 'bulb', ambi: 'sparkles', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'speaker', rear: 'speaker', xbox: 'gamepad', sonos: 'music', robot: 'vacuum' };
  var CSS = '.p3{display:block;width:100%;height:auto;overflow:visible;-webkit-user-select:none;user-select:none}' +
    '.p3 .hslab{fill:#0c0d11}.p3 .hslab.lit{fill:#14161c}.p3 .hfloor{fill:#1a1c24}.p3 .hao{stroke:#000;opacity:.5;fill:none;stroke-linecap:square}' +
    '.p3 .hwtopf{fill:#42464f;stroke:#42464f;stroke-width:.8;stroke-linejoin:round}' +
    '.p3 .hrname{font-family:inherit;font-size:24px;letter-spacing:4px;fill:rgba(255,255,255,.34);font-weight:600;pointer-events:none;paint-order:stroke;stroke:rgba(10,12,24,.6);stroke-width:6px}' +
    '.p3 .hrname.lit{fill:rgba(255,255,255,.82)}.p3 .hshadow{fill:rgba(0,0,0,.45)}.p3 .hshadow.on{fill:var(--c);opacity:.5}' +
    '.p3 .hstem{stroke:rgba(255,255,255,.28);stroke-width:3}.p3 .hstem.on{stroke:var(--c);opacity:.8}' +
    '.p3 .hhit{fill:transparent;cursor:pointer}.p3 .hhalo{fill:var(--c);opacity:.22}' +
    '.p3 .hdot{fill:#262b45;stroke:rgba(255,255,255,.3);stroke-width:3}.p3 .hdev.on .hdot{fill:var(--c);stroke:rgba(255,255,255,.8)}' +
    '.p3 .hic{fill:none;stroke:rgba(255,255,255,.82);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}' +
    '.p3 .hdev.on .hic{stroke:#121420}.p3 .hdev.gone{opacity:.4}.p3 .hdev.dim{opacity:.45}.p3 .hdev.foc .hdot{stroke:#fff;stroke-width:5}' +
    '.p3 .hdev.foc .hhalo{opacity:.4}.p3 .hdev.busy .hhalo{opacity:.45;animation:p3busy 1.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}' +
    '.p3 .hring circle{fill:none;vector-effect:non-scaling-stroke}.p3 .hring1{stroke:rgba(255,255,255,.12);stroke-width:1}.p3 .hring2{stroke:rgba(255,255,255,.42);stroke-width:1.4;stroke-dasharray:5 8}' +
    '.p3 .htrail{fill:none;stroke:#7fe3c4;stroke-width:9;stroke-linecap:round;stroke-linejoin:round;opacity:.38}' +
    '@keyframes p3busy{0%,100%{transform:scale(.85);opacity:.5}50%{transform:scale(1.35);opacity:.15}}';
  var styled = false;
  function style() {
    if (styled || !document.head) return;
    styled = true;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  }

  function sv(tag, a, p) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function pts(list) { return list.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); }
  function proj(g, view, x, y, z) {
    var t = view.a * Math.PI / 180, T = view.tilt * Math.PI / 180, dx = x - g.w / 2, dy = y - g.h / 2;
    var xr = dx * Math.cos(t) - dy * Math.sin(t), yr = dx * Math.sin(t) + dy * Math.cos(t);
    return [xr, yr * Math.cos(T) - (z || 0) * Math.sin(T), yr];        // screen x, screen y, depth (bigger = nearer)
  }
  function flatBox(g) { var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; g.rooms.forEach(function (r) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }); return [x0, y0, x1, y1]; }
  function posOf(p, st) { return (st && st.at) || POS[p.key] || [p.x, p.y]; }      // st.at: where it is now (the robot in the room it cleans)

  /** The ring round the flat: [cx, cy, r] in plan units. */
  function ringOf(g) { var fb = flatBox(g); return [(fb[0] + fb[2]) / 2, (fb[1] + fb[3]) / 2, Math.hypot(fb[2] - fb[0], fb[3] - fb[1]) / 2 * 1.04]; }

  /** The view box that fits the flat – or, with a device chosen, a close-up of it. ring: room for the rings too. */
  function wantVB(g, view, focus, ring) {
    var fb = flatBox(g), xs = [], ys = [];
    [[fb[0], fb[1]], [fb[2], fb[1]], [fb[2], fb[3]], [fb[0], fb[3]]].forEach(function (c) {
      [-SLAB, WALL_H, LIFT].forEach(function (z) { var q = proj(g, view, c[0], c[1], z); xs.push(q[0]); ys.push(q[1]); });
    });
    if (ring && !focus) {
      var rc = ringOf(g), m = proj(g, view, rc[0], rc[1], 0), ry = rc[2] * Math.cos(view.tilt * Math.PI / 180);
      xs.push(m[0] - rc[2], m[0] + rc[2]); ys.push(m[1] - ry, m[1] + ry);
    }
    var x0 = Math.min.apply(null, xs) - 24, x1 = Math.max.apply(null, xs) + 24, y0 = Math.min.apply(null, ys) - 50, y1 = Math.max.apply(null, ys) + 20;
    var b = [x0, y0, x1 - x0, y1 - y0];
    var p = focus && g.places.filter(function (x) { return x.key === focus; })[0];
    if (!p) return b;
    var pos = posOf(p), h = proj(g, view, pos[0], pos[1], LIFT * .55), w = b[2] / 2.4, hh = b[3] / 2.4;
    return [h[0] - w / 2, h[1] - hh * .42, w, hh];
  }

  /**
   * Draws the flat. g: {w, h, rooms, walls, windows, places}. o: {
   *   view {a, tilt}, vb [x, y, w, h] (default: fits), focus (key), state(p) → {on, color, b, off, name} | null (null: not shown),
   *   icon(name) → inner SVG markup, hit(p, st, at, svg) (to make pins tappable), skip(p) (true: no pin), tint [r, g, b] (the light
   *   in the middle, e.g. the cover's colour), lite (no soft shadows – cheaper on the TV), labels (default true) }
   * Returns the <svg>.
   */
  function render(g, o) {
    style();
    var view = o.view || { a: 32, tilt: 54 }, focus = o.focus || null, state = o.state, icon = o.icon || function () { return ''; };
    var vb = o.vb || wantVB(g, view, focus, o.ring);
    var t = view.a * Math.PI / 180, ct = Math.cos(view.tilt * Math.PI / 180), pre = o.id || 'p3';
    var svg = sv('svg', { viewBox: vb.map(function (v) { return v.toFixed(1); }).join(' '), class: 'p3 hplan', preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': o.hit ? 'false' : 'true' });
    var defs = sv('defs', {}, svg);
    var A = Math.cos(t), B = ct * Math.sin(t), C = -Math.sin(t), D = ct * Math.cos(t);
    var floorM = 'matrix(' + [A, B, C, D, -(A * g.w / 2 + C * g.h / 2), -(B * g.w / 2 + D * g.h / 2)].map(function (v) { return v.toFixed(4); }).join(' ') + ')';
    var fb = flatBox(g), x0 = fb[0], y0 = fb[1], x1 = fb[2], y1 = fb[3];
    var P = function (x, y, z) { return proj(g, view, x, y, z); };
    if (o.ring) {                                                           // v40.4: the screensaver's rings round the flat, on its floor
      var rg = sv('g', { transform: floorM, class: 'hring' }, svg), rc = ringOf(g);
      sv('circle', { cx: rc[0], cy: rc[1], r: rc[2] * .93, class: 'hring1' }, rg);
      sv('circle', { cx: rc[0], cy: rc[1], r: rc[2], class: 'hring2' }, rg);
    }
    // the slab's edge
    var corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], sides = [];
    for (var i = 0; i < 4; i++) {
      var p0 = corners[i], q0 = corners[(i + 1) % 4];
      var a0 = P(p0[0], p0[1], 0), b0 = P(q0[0], q0[1], 0), a1 = P(p0[0], p0[1], -SLAB), b1 = P(q0[0], q0[1], -SLAB);
      sides.push({ d: (a0[2] + b0[2]) / 2, poly: [a0, b0, b1, a1], lit: ((q0[0] - p0[0]) * Math.cos(t) - (q0[1] - p0[1]) * Math.sin(t)) > 0 });
    }
    sides.sort(function (m, n) { return m.d - n.d; }).forEach(function (s2) { sv('polygon', { points: pts(s2.poly), class: 'hslab' + (s2.lit ? ' lit' : '') }, svg); });
    // floor: dark, a fine dashed grid, a soft light in the middle (the cover's colour, if given), soft shadows along the walls
    var tint = o.tint ? 'rgb(' + o.tint.join(',') + ')' : '#7f9bdc';
    var pat = sv('pattern', { id: pre + 'grid', width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, defs);
    sv('path', { d: 'M24 0 L0 0 0 24', fill: 'none', stroke: o.tint ? tint : '#5b6fa8', 'stroke-width': 1, 'stroke-dasharray': '3 4', opacity: .3 }, pat);
    var lampG = sv('radialGradient', { id: pre + 'lamp' }, defs);
    sv('stop', { offset: 0, 'stop-color': tint, 'stop-opacity': o.tint ? .3 : .16 }, lampG); sv('stop', { offset: 1, 'stop-color': tint, 'stop-opacity': 0 }, lampG);
    var floor = sv('g', { transform: floorM }, svg);
    sv('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, class: 'hfloor' }, floor);
    sv('circle', { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, r: (x1 - x0) * .6, fill: 'url(#' + pre + 'lamp)' }, floor);
    g.rooms.forEach(function (r) {
      var cp = sv('clipPath', { id: pre + 'c-' + r.id }, defs); sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h }, cp);
      sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'url(#' + pre + 'grid)' }, floor);
    });
    if (!o.lite) {
      var aoF = sv('filter', { id: pre + 'ao', x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs); sv('feGaussianBlur', { stdDeviation: 9 }, aoF);
      var aoG = sv('g', { filter: 'url(#' + pre + 'ao)' }, floor);
      g.walls.forEach(function (w) { sv('line', { x1: w[0], y1: w[1], x2: w[2], y2: w[3], class: 'hao', 'stroke-width': 58 }, aoG); });
    }
    // the light of what is on, on its room's floor
    var sts = {}, n = 0;
    g.places.forEach(function (p) { sts[p.key] = state(p); });
    g.places.forEach(function (p) {
      var st = sts[p.key];
      if (p.mode !== 'licht' || !st || !st.on) return;
      var id = pre + 'g' + (n++), pos = posOf(p, st), k = .35 + .65 * ((st.b == null ? 80 : st.b) / 100);
      var rg = sv('radialGradient', { id: id }, defs);
      sv('stop', { offset: 0, 'stop-color': st.color, 'stop-opacity': (.7 * k).toFixed(2) }, rg);
      sv('stop', { offset: .55, 'stop-color': st.color, 'stop-opacity': (.22 * k).toFixed(2) }, rg);
      sv('stop', { offset: 1, 'stop-color': st.color, 'stop-opacity': 0 }, rg);
      sv('circle', { cx: pos[0], cy: pos[1], r: p.kind === 'bulb' ? 340 : 240, fill: 'url(#' + id + ')', 'clip-path': 'url(#' + pre + 'c-' + p.room + ')' }, floor);
    });
    if (o.trail && o.trail.length > 1) {                                    // v40.2: the robot's way so far, on the floor
      var tr = o.trail.map(function (q) { return [Math.max(0, Math.min(g.w, q[0])), Math.max(0, Math.min(g.h, q[1]))]; });
      sv('polyline', { points: pts(tr), class: 'htrail' }, floor);
    }
    var devs = [];
    g.places.forEach(function (p) {
      var st = sts[p.key];
      if (!st || (o.skip && o.skip(p))) return;
      var pos = posOf(p, st);
      sv('ellipse', { cx: pos[0], cy: pos[1], rx: 26, ry: 26, class: 'hshadow' + (st.on ? ' on' : '') }, floor).style.setProperty('--c', st.color || '#9cc0ff');
      devs.push({ p: p, st: st, pos: pos });
    });
    // solid walls in short pieces (far to near stays right); the side towards us lit by its direction; near walls lower
    var R = Math.hypot(g.w, g.h) / 2, items = [];
    var hgt = function (x, y) { var d = P(x, y, 0)[2]; return WALL_H * (.22 + .78 * Math.min(1, Math.max(0, (R - d) / (1.6 * R)))); };
    var shadeOf = function (nx, ny) {
      var sx = nx * Math.cos(t) - ny * Math.sin(t), k = Math.max(0, Math.min(1, .5 - .5 * sx));
      var lo = [31, 33, 39], hi = [58, 62, 72];
      return 'rgb(' + lo.map(function (v, i) { return Math.round(v + (hi[i] - v) * k); }).join(',') + ')';
    };
    g.walls.forEach(function (w, wi) {
      var vert = w[0] === w[2], c0 = vert ? w[0] : w[1];
      var lo = (vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2])) - TH, hi = (vert ? Math.max(w[1], w[3]) : Math.max(w[0], w[2])) + TH;
      var cnt = Math.max(1, Math.ceil((hi - lo) / 40)), wins = (g.windows || []).filter(function (x) { return x[0] === wi; });
      var w0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
      for (var k = 0; k < cnt; k++) (function (k) {
        var p0 = lo + (hi - lo) * k / cnt - (k ? .9 : 0), p1 = lo + (hi - lo) * (k + 1) / cnt + (k < cnt - 1 ? .9 : 0);
        var bx = vert ? [c0 - TH, p0, c0 + TH, p1] : [p0, c0 - TH, p1, c0 + TH];
        var cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2, h = hgt(cx, cy);
        var faces = [[0, -1, [[bx[0], bx[1]], [bx[2], bx[1]]], !vert || k === 0], [0, 1, [[bx[2], bx[3]], [bx[0], bx[3]]], !vert || k === cnt - 1],
          [-1, 0, [[bx[0], bx[3]], [bx[0], bx[1]]], vert || k === 0], [1, 0, [[bx[2], bx[1]], [bx[2], bx[3]]], vert || k === cnt - 1]];
        items.push({ d: P(cx, cy, 0)[2], solid: function () {
          faces.forEach(function (f) {
            if (!f[3]) return;
            var m = [(f[2][0][0] + f[2][1][0]) / 2, (f[2][0][1] + f[2][1][1]) / 2];
            if (P(m[0] + f[0], m[1] + f[1], 0)[2] <= P(m[0], m[1], 0)[2]) return;      // faces away from us
            var col = shadeOf(f[0], f[1]);
            var q = [P(f[2][0][0], f[2][0][1], 0), P(f[2][1][0], f[2][1][1], 0), P(f[2][1][0], f[2][1][1], hgt(f[2][1][0], f[2][1][1])), P(f[2][0][0], f[2][0][1], hgt(f[2][0][0], f[2][0][1]))];
            sv('polygon', { points: pts(q), fill: col, stroke: col, 'stroke-width': .8, 'stroke-linejoin': 'round' }, svg);
            if ((vert && f[0]) || (!vert && f[1])) wins.forEach(function (ow) {             // windows: dark glass on the side we see
              var a1 = Math.max(w0 + ow[1], p0), b1 = Math.min(w0 + ow[2], p1);
              if (b1 <= a1 || h < 40) return;
              var pl = vert ? f[2][0][0] : f[2][0][1];
              var gq = vert ? [[pl, a1, 22], [pl, b1, 22], [pl, b1, hgt(pl, b1) - 12], [pl, a1, hgt(pl, a1) - 12]] : [[a1, pl, 22], [b1, pl, 22], [b1, pl, hgt(b1, pl) - 12], [a1, pl, hgt(a1, pl) - 12]];
              sv('polygon', { points: pts(gq.map(function (v) { return P(v[0], v[1], v[2]); })), fill: '#3e4a68', stroke: '#3e4a68', 'stroke-width': .8 }, svg);
            });
          });
          sv('polygon', { points: pts([[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]]].map(function (v) { return P(v[0], v[1], hgt(v[0], v[1])); })), class: 'hwtopf' }, svg);
        } });
      })(k);
    });
    devs.forEach(function (dv) { var b = P(dv.pos[0], dv.pos[1], 0); items.push({ d: b[2], dev: dv, base: b, head: P(dv.pos[0], dv.pos[1], LIFT) }); });
    items.sort(function (m, n2) { return m.d - n2.d; });
    var hits = [];
    items.forEach(function (it) {
      if (it.solid) { it.solid(); return; }
      var dv = it.dev, st = dv.st, p = dv.p, small = p.kind === 'rear', foc = focus === p.key;
      sv('line', { x1: it.base[0], y1: it.base[1], x2: it.head[0], y2: it.head[1], class: 'hstem' + (st.on ? ' on' : '') }, svg).style.setProperty('--c', st.color || '#9cc0ff');
      var m = sv('g', { class: 'hdev' + (st.on ? ' on' : '') + (st.off ? ' gone' : '') + (st.busy ? ' busy' : '') + (foc ? ' foc' : '') + (focus && !foc ? ' dim' : ''), transform: 'translate(' + it.head[0].toFixed(1) + ' ' + it.head[1].toFixed(1) + ')' }, svg);
      m.style.setProperty('--c', st.color || '#9cc0ff');
      if (st.on || foc || st.busy) sv('circle', { r: small ? 46 : 60, class: 'hhalo' }, m);
      sv('circle', { r: small ? 30 : 40, class: 'hdot' }, m);
      var ic = sv('svg', { x: small ? -17 : -23, y: small ? -17 : -23, width: small ? 34 : 46, height: small ? 34 : 46, viewBox: '0 0 24 24', class: 'hic' }, m);
      try { ic.innerHTML = icon(KIND_IC[p.kind] || 'bulb'); } catch (e) { /* very old WebView: no icon */ }
      hits.push({ p: p, st: st, at: it.head });
    });
    if (o.labels !== false) g.rooms.forEach(function (r) {
      var lit = g.places.some(function (p) { var s2 = p.room === r.id && p.mode === 'licht' && sts[p.key]; return s2 && s2.on; });
      var cs = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(function (q) { return [q, P(q[0], q[1], 0)[2]]; })
        .sort(function (m, n2) { return n2[1] - m[1]; })[0][0];
      var c = P(cs[0] + (r.x + r.w / 2 - cs[0]) * .38, cs[1] + (r.y + r.h / 2 - cs[1]) * .38, 0);
      var tx = sv('text', { x: c[0].toFixed(1), y: (c[1] + 8).toFixed(1), class: 'hrname' + (lit ? ' lit' : ''), 'text-anchor': 'middle' }, svg);
      tx.textContent = r.name.toUpperCase();
    });
    if (o.hit) hits.forEach(function (h) { o.hit(h.p, h.st, h.at, svg); });
    return svg;
  }

  /** The view box from a to b (k 0…1, eased by the caller). */
  function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k; }); }

  /** v40.4: the fixed angle that shows the flat best in a box of aspect w/h: big, with the pins far apart. */
  function bestAngle(g, tilt, places, aspect) {
    var top = null;
    for (var k = 0; k < 24; k++) {
      var a = Math.floor(k / 6) * 90 + 20 + (k % 6) * 10;                 // corner views only (20–70° in each quarter): it stays 3D
      var view = { a: a, tilt: tilt }, vb = wantVB(g, view, null, true), s = Math.min(1000 * aspect / vb[2], 1000 / vb[3]);   // pixels a unit in a box 1000 high
      var q = places.map(function (p) { var h = proj(g, view, p[0], p[1], LIFT); return [h[0] * s, h[1] * s]; }), pen = 0;
      for (var i = 0; i < q.length; i++) for (var j = i + 1; j < q.length; j++) { var d = Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]); if (d < 70) pen += (70 - d) * (70 - d); }
      var sc = s * 1000 - pen * .4;
      if (!top || sc > top.sc) top = { a: a, sc: sc };
    }
    return top ? top.a : 32;
  }

  window.Plan3D = { render: render, wantVB: wantVB, mix: mix, POS: POS, KIND_IC: KIND_IC, posOf: posOf, bestAngle: bestAngle };
})();
