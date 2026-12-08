/* TV2K v41 – THE floor plan, one renderer for everything: the phone, the TV's Wohnung page, the Start card and the
 * screensaver. Pure drawing – who is on, what a tap does and how it turns comes from outside. Drawing code only, no data
 * (served without the PIN). Plain ES5, no globals but Plan3D. No SVG filters: cheap on the Fire TV.
 *
 * Two settings (Einstellungen; the phone follows the TV):
 *  - the look: Linie (flat, thin light lines), Glas (3D, low glass walls with a bright rim), Karte (flat, coloured room tiles);
 *  - the devices: Echt – every device drawn as it is, where it is (the TV on the wall, the soundbar under it, the Xbox with
 *    its round vent, lamps, the neon rope and the strips as light, the robot as a disc of its real size) – or Symbole: round
 *    pins with an icon, pushed apart inside their room so none pile up (a thin line leads back to the device), the TV
 *    wall as one stacked pin until its room is chosen, small pins for the rear speakers.
 * Pins and the smallest devices keep a readable size on screen whatever the zoom (o.box: the box in CSS px).
 * A chosen device zooms to its whole room, so you always see where you are. */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var LOOKS = {
    linie: { flat: true },
    glas: { flat: false, wallH: 54, lift: 62, slab: 14 },
    karte: { flat: true, tiles: true }
  };
  var LOOK = 'glas', LK = LOOKS[LOOK], DEV = 'echt';
  /** The look for every plan from now on (unknown names are ignored); returns the current one. */
  function look(name) { if (name && LOOKS[name]) { LOOK = name; LK = LOOKS[name]; } return LOOK; }
  /** How devices are shown: 'echt' or 'symbole'; returns the current one. */
  function devices(name) { if (name === 'echt' || name === 'symbole') DEV = name; return DEV; }
  var HUE = { living: '120,150,255', kitchen: '86,200,186', bed: '170,140,255', hall: '150,168,196', bath: '100,180,240' };

  // ------------------------------------------------------------------ device icons (24 grid, one line) – their real shapes
  var PIC = {
    bulb: '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.7 10.7c.8.7 1.2 1.4 1.2 2.3h5c0-.9.4-1.6 1.2-2.3A6 6 0 0 0 12 3z"/>',
    ambi: '<rect x="7" y="8" width="10" height="7.5" rx="1.2"/><rect x="3" y="4.5" width="18" height="14.5" rx="4.5" stroke-dasharray="1.6 2.6"/>',
    rope: '<path d="M3 13c1.5-3.5 3-3.5 4.5 0s3 3.5 4.5 0 3-3.5 4.5 0 3 3.5 4.5 0"/>',
    strip: '<rect x="2.5" y="9" width="19" height="6" rx="3"/><path d="M6.5 12h.01M10 12h.01M14 12h.01M17.5 12h.01"/>',
    tv: '<rect x="2.5" y="5.5" width="19" height="11.5" rx="1.2"/><path d="M12 17v2.5M8.5 19.5h7"/>',
    soundbar: '<rect x="2" y="10" width="20" height="4.5" rx="2.25"/><path d="M5.5 12.25h.01M18.5 12.25h.01"/>',
    rear: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><circle cx="12" cy="14.5" r="3"/><path d="M12 7.5h.01"/>',
    xbox: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><circle cx="12" cy="9.5" r="3.6"/><circle cx="12" cy="9.5" r="1.3"/><path d="M8 17h.01"/>',
    sonos: '<path d="M12 4.5c.8 0 1.5.4 1.9 1.1l6.2 10.8c.8 1.4-.2 3.1-1.9 3.1H5.8c-1.6 0-2.7-1.7-1.9-3.1l6.2-10.8c.4-.7 1.1-1.1 1.9-1.1z"/><circle cx="12" cy="14.6" r="2.2"/>',
    robot: '<circle cx="12" cy="12.5" r="8.5"/><circle cx="12" cy="8.6" r="2.4"/><path d="M5.3 16a8.5 8.5 0 0 0 13.4 0"/>'
  };
  var KIND_IC = { bulb: 'bulb', ambi: 'ambi', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'soundbar', rear: 'rear', xbox: 'xbox', sonos: 'sonos', robot: 'robot' };

  var CSS = '.p3{display:block;width:100%;height:auto;overflow:visible;-webkit-user-select:none;user-select:none}' +
    '.p3 *{vector-effect:non-scaling-stroke}.p3 .pic *,.p3 .parc{vector-effect:none}' +
    '.p3 .pw{fill:none;stroke:rgba(236,242,255,.78);stroke-linecap:round;stroke-linejoin:round}' +
    '.p3 .pwin{fill:none;stroke:#9ad4ff;stroke-linecap:butt;opacity:.9}' +
    '.p3 .pfl{fill:rgba(255,255,255,.035)}.p3 .pfl.foc{fill:rgba(255,255,255,.075)}' +
    '.p3 .pname{font-family:inherit;font-weight:600;fill:rgba(255,255,255,.46);pointer-events:none}.p3 .pname.lit{fill:rgba(255,255,255,.9)}' +
    '.p3 .pin .bg{fill:rgba(19,23,38,.9);stroke:rgba(255,255,255,.26);stroke-width:1}' +
    '.p3 .pin .pic{fill:none;stroke:rgba(255,255,255,.88);stroke-linecap:round;stroke-linejoin:round;pointer-events:none}' +
    '.p3 .pin.on .bg{fill:var(--c);stroke:rgba(255,255,255,.95)}.p3 .pin.on .pic{stroke:#0e111a}' +
    '.p3 .pin.gone .bg{fill:rgba(19,23,38,.55);stroke:rgba(255,255,255,.45);stroke-dasharray:3 3}.p3 .pin.gone .pic{opacity:.36}' +
    '.p3 .pin.dot .bg{fill:rgba(255,255,255,.4);stroke:none}.p3 .pin.dot.gone .bg{fill:none;stroke:rgba(255,255,255,.4)}' +
    '.p3 .pin.dim,.p3 .obj.dim{opacity:.55}.p3 .ring{fill:none;stroke:#fff;stroke-width:2}' +
    '.p3 .busy{fill:none;stroke:var(--c);stroke-width:2;stroke-dasharray:4 5;animation:p3spin 4s linear infinite;transform-box:fill-box;transform-origin:center}' +
    '.p3 .sat{stroke:#141828;stroke-width:1.5}.p3 .parc{fill:none;stroke:rgba(255,255,255,.92);stroke-linecap:round}' +
    '.p3 .plead{stroke:rgba(255,255,255,.3);stroke-width:1}.p3 .panc{fill:rgba(255,255,255,.55)}.p3 .plead.on{stroke:var(--c);opacity:.7}.p3 .panc.on{fill:var(--c)}' +
    '.p3 .ptrail{fill:none;stroke:#7fe3c4;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:.55}' +
    '.p3 .pring1{fill:none;stroke:rgba(255,255,255,.12);stroke-width:1}.p3 .pring2{fill:none;stroke:rgba(255,255,255,.45);stroke-width:1.4;stroke-dasharray:5 8}' +
    '.p3 .pstem{stroke:rgba(255,255,255,.35);stroke-width:1.2}.p3 .pstem.on{stroke:var(--c)}.p3 .pfoot{fill:rgba(255,255,255,.4)}.p3 .pfoot.on{fill:var(--c)}' +
    '.p3 .obj.gone{opacity:.42}.p3 .oedge{stroke:rgba(255,255,255,.55);stroke-width:1}.p3 .obj.gone .oedge{stroke-dasharray:3 3}' +
    '.p3 .ofoc{stroke:#fff;stroke-width:2.6}.p3 .ltag rect{fill:rgba(250,252,255,.96)}.p3 .ltag text{fill:#0e111a;font-weight:600;font-family:inherit}' +
    '.p3 .wave{fill:none;stroke:var(--c);stroke-width:1.6;animation:p3wave 2.4s ease-out infinite;transform-box:fill-box;transform-origin:center;opacity:0}' +
    '.p3 .wave.w2{animation-delay:-1.2s}.p3 .eq .b{fill:var(--c);animation:p3eq .8s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 100%}' +
    '.p3.lite .busy,.p3.lite .wave,.p3.lite .eq .b{animation:none}.p3.lite .wave{opacity:.5}.p3.lite .wave.w2{display:none}' +
    '@keyframes p3spin{to{transform:rotate(360deg)}}@keyframes p3wave{0%{transform:scale(.7);opacity:.85}100%{transform:scale(1.7);opacity:0}}' +
    '@keyframes p3eq{from{transform:scaleY(.3)}to{transform:scaleY(1)}}';
  var styled = false;
  function style() {
    if (styled || !document.head) return;
    styled = true;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  }

  function sv(tag, a, p) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function f1(v) { return (+v).toFixed(1); }
  function pts(list) { return list.map(function (p) { return f1(p[0]) + ',' + f1(p[1]); }).join(' '); }
  function flatBox(g) { var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; g.rooms.forEach(function (r) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }); return [x0, y0, x1, y1]; }

  /** The camera: the plan turned by a (flat looks: in steps of 90°), tilted (flat: straight from above). */
  function cam(g, view) {
    var a = view && view.a != null ? view.a : 32;
    if (LK.flat) a = Math.round(a / 90) * 90;
    var t = a * Math.PI / 180, T = LK.flat ? 0 : (view && view.tilt || 54) * Math.PI / 180;
    return { c: Math.cos(t), s: Math.sin(t), ct: Math.cos(T), st: Math.sin(T), cx: g.w / 2, cy: g.h / 2 };
  }
  function P(k, x, y, z) {
    var dx = x - k.cx, dy = y - k.cy, xr = dx * k.c - dy * k.s, yr = dx * k.s + dy * k.c;
    return [xr, yr * k.ct - (z || 0) * k.st, yr];                     // screen x, screen y, depth (bigger = nearer)
  }
  function proj(g, view, x, y, z) { return P(cam(g, view), x, y, z); }
  /** A screen step back into a plan step. */
  function unP(k, dx, dy) { return [dx * k.c + dy * k.s / k.ct, -dx * k.s + dy * k.c / k.ct]; }
  function mid(line) { var a = line[0], b = line[line.length - 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function posOf(p, st) {
    if (st && st.at) return st.at;
    var d = p.draw;
    if (d && d.line) return mid(d.line);
    if (d && d.box) return [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2];
    return [p.x, p.y];
  }
  function roomOf(g, id) { return g.rooms.filter(function (r) { return r.id === id; })[0]; }
  function ringOf(g) { var fb = flatBox(g); return [(fb[0] + fb[2]) / 2, (fb[1] + fb[3]) / 2, Math.hypot(fb[2] - fb[0], fb[3] - fb[1]) / 2 * 1.06]; }
  function lift() { return LK.flat ? 0 : LK.lift; }
  function isLine(p) { return !!(p.draw && p.draw.line); }

  function bbox(list) {
    var xs = list.map(function (q) { return q[0]; }), ys = list.map(function (q) { return q[1]; });
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  }
  function rectPts(k, x0, y0, x1, y1, zs) {
    var out = [];
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(function (c) { zs.forEach(function (z) { out.push(P(k, c[0], c[1], z)); }); });
    return out;
  }
  function tops() { return LK.flat ? [0] : [0, Math.max(LK.wallH, 70, lift())]; }

  /** The view box that fits the flat – or, with a device chosen, its whole room (so you still see where you are). */
  function wantVB(g, view, focus, ring) {
    var k = cam(g, view), fb = flatBox(g), zs = LK.flat ? [0] : [-LK.slab].concat(tops());
    var b = bbox(rectPts(k, fb[0], fb[1], fb[2], fb[3], zs));
    if (ring && !focus) {
      var rc = ringOf(g), m = P(k, rc[0], rc[1], 0), ry = rc[2] * k.ct;
      b = [Math.min(b[0], m[0] - rc[2]), Math.min(b[1], m[1] - ry), Math.max(b[2], m[0] + rc[2]), Math.max(b[3], m[1] + ry)];
    }
    var pad = (b[2] - b[0]) * .045, full = [b[0] - pad, b[1] - pad * (LK.flat ? 1 : 1.6), b[2] - b[0] + 2 * pad, b[3] - b[1] + pad * (LK.flat ? 2 : 2.6)];
    var p = focus && g.places.filter(function (x) { return x.key === focus; })[0], r = p && roomOf(g, p.room);
    if (!r) return full;
    var rb = bbox(rectPts(k, r.x, r.y, r.x + r.w, r.y + r.h, tops()));
    var w = (rb[2] - rb[0]) * 1.3, h = (rb[3] - rb[1]) * 1.3, asp = full[2] / full[3];
    w = Math.max(w, full[2] * .55); h = Math.max(h, full[3] * .55);
    if (w / h < asp) w = h * asp; else h = w / asp;
    w = Math.min(w, full[2]); h = Math.min(h, full[3]);
    var cx = (rb[0] + rb[2]) / 2, cy = (rb[1] + rb[3]) / 2;
    return [cx - w / 2, cy - h / 2, w, h];
  }

  /** Pushes the pins apart (in screen space) inside their rooms until none overlap; room names stay put. */
  function spread(k, nodes, fixed, R) {
    var i, j, n = nodes.length, up = lift() * k.st;
    nodes.forEach(function (nd, i2) { nd.q = [nd.a[0] + Math.cos(i2 * 2.4) * .5, nd.a[1] + Math.sin(i2 * 2.4) * .5]; });
    for (var it = 0; it < 90; it++) {
      var moved = 0;
      for (i = 0; i < n; i++) {
        var si = P(k, nodes[i].q[0], nodes[i].q[1], 0);
        for (j = i + 1; j < n; j++) {
          var sj = P(k, nodes[j].q[0], nodes[j].q[1], 0), dx = sj[0] - si[0], dy = sj[1] - si[1], d = Math.hypot(dx, dy);
          var need = nodes[i].rr + nodes[j].rr + R * .5;
          if (d >= need) continue;
          if (d < .01) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
          var m = (need - d) / 2 / d, st = unP(k, dx * m, dy * m);
          nodes[i].q[0] -= st[0]; nodes[i].q[1] -= st[1]; nodes[j].q[0] += st[0]; nodes[j].q[1] += st[1]; moved++;
        }
        fixed.forEach(function (f) {
          var dx2 = si[0] - f[0], dy2 = si[1] - up - f[1], d2 = Math.hypot(dx2, dy2), nd2 = nodes[i].rr + f[2];
          if (d2 >= nd2 || d2 < .01) return;
          var st2 = unP(k, dx2 / d2 * (nd2 - d2), dy2 / d2 * (nd2 - d2));
          nodes[i].q[0] += st2[0]; nodes[i].q[1] += st2[1]; moved++;
        });
      }
      nodes.forEach(function (nd) {
        nd.q[0] += (nd.a[0] - nd.q[0]) * .03; nd.q[1] += (nd.a[1] - nd.q[1]) * .03;
        var r = nd.r, pad = Math.min(nd.rr * 1.4, r.w / 2, r.h / 2);
        nd.q[0] = Math.max(r.x + pad, Math.min(r.x + r.w - pad, nd.q[0]));
        nd.q[1] = Math.max(r.y + pad, Math.min(r.y + r.h - pad, nd.q[1]));
      });
      if (!moved && it > 10) break;
    }
  }

  /** Where each room's name goes: top left (flat) or the nearest corner (3D) – unless devices are there; then the corner
   * whose name stays furthest from them. */
  function labelSpot(k, r, anchors, tw, th, free, taken, ok) {
    var best = null, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].forEach(function (c, i) {
      var sx = cx > c[0] ? 1 : -1, sy = cy > c[1] ? 1 : -1, x0 = Math.min(c[0], c[0] + sx * tw), x1 = Math.max(c[0], c[0] + sx * tw);
      var y0 = Math.min(c[1], c[1] + sy * th), y1 = Math.max(c[1], c[1] + sy * th);
      var d = anchors.reduce(function (m, a) { return Math.min(m, Math.hypot(Math.max(x0 - a[0], 0, a[0] - x1), Math.max(y0 - a[1], 0, a[1] - y1))); }, 1e9);
      var pref = LK.flat ? [0, 3, 1, 2][i] : -P(k, c[0], c[1], 0)[2];
      if (taken.some(function (q) { return !ok(c, q); })) d = Math.min(d, 0) - 1;   // another room's name is there already
      if (d > free && (!best || !best.ok || pref < best.pref)) best = { ok: true, pref: pref, c: c };
      else if (!best || (!best.ok && d > best.d)) best = { d: d, pref: pref, c: c };
    });
    return best.c;
  }

  /**
   * Draws the flat. g: {w, h, rooms, walls, windows, places}. o: {
   *   view {a, tilt}, vb [x, y, w, h] (default: fits), focus (key), state(p) → {on, color, b, off, busy, at, name} | null,
   *   box [w, h] (CSS px of the box), pin (pin radius in px), font (room names in px), hit(p, st, at, svg, r), skip(p),
   *   tint [r, g, b], lite, labels (default true), ring, trail [[x, y], …], room (a room id to light up),
   *   ambient (the screensaver: what is off stays small and quiet), look, devices, id }
   */
  function render(g, o) {
    style();
    if (o.look) look(o.look);
    if (o.devices) devices(o.devices);
    var view = o.view || { a: 32, tilt: 54 }, focus = o.focus || null, state = o.state, k = cam(g, view);
    var vb = o.vb || wantVB(g, view, focus, o.ring), pre = o.id || 'p3', real = DEV === 'echt';
    var S = o.box && o.box[0] && o.box[1] ? Math.min(o.box[0] / vb[2], o.box[1] / vb[3]) : 560 / vb[2], u = 1 / S;
    var R = (o.pin || 17) * u, fs = (o.font || 11) * u;
    var svg = sv('svg', { viewBox: vb.map(f1).join(' '), class: 'p3 hplan p3-' + LOOK + ' p3-' + DEV + (o.lite ? ' lite' : ''), preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': o.hit ? 'false' : 'true' });
    var defs = sv('defs', {}, svg);
    var tint = o.tint ? o.tint.join(',') : null;
    var A = k.c, B = k.ct * k.s, C = -k.s, D = k.ct * k.c;
    var mtx = function (z) { return 'matrix(' + [A, B, C, D, -(A * k.cx + C * k.cy), -(B * k.cx + D * k.cy) - (z || 0) * k.st].map(function (v) { return v.toFixed(4); }).join(' ') + ')'; };
    var fb = flatBox(g), n = 0;
    var sts = {}, fr = focus && g.places.filter(function (x) { return x.key === focus; })[0];
    g.places.forEach(function (p) { sts[p.key] = state(p); });
    var hl = fr ? fr.room : o.room || null;                                 // the room that is lit up (and whose stack opens)
    var grad = function (c, a0) {
      var id = pre + 'g' + (n++), gr = sv('radialGradient', { id: id }, defs);
      sv('stop', { offset: 0, 'stop-color': c, 'stop-opacity': a0 }, gr); sv('stop', { offset: 1, 'stop-color': c, 'stop-opacity': 0 }, gr);
      return 'url(#' + id + ')';
    };

    if (o.ring) {                                                           // the screensaver's rings, on the floor
      var rg = sv('g', { transform: mtx(0) }, svg), rc = ringOf(g);
      sv('circle', { cx: rc[0], cy: rc[1], r: rc[2] * .94, class: 'pring1' }, rg);
      sv('circle', { cx: rc[0], cy: rc[1], r: rc[2], class: 'pring2' }, rg);
    }
    if (!LK.flat) {                                                         // the glass slab's edge
      var cs = [[fb[0], fb[1]], [fb[2], fb[1]], [fb[2], fb[3]], [fb[0], fb[3]]];
      for (var i = 0; i < 4; i++) {
        var p0 = cs[i], q0 = cs[(i + 1) % 4], a0 = P(k, p0[0], p0[1], 0), b0 = P(k, q0[0], q0[1], 0);
        if ((a0[2] + b0[2]) / 2 < 0) continue;
        sv('polygon', { points: pts([a0, b0, P(k, q0[0], q0[1], -LK.slab), P(k, p0[0], p0[1], -LK.slab)]), fill: tint ? 'rgba(' + tint + ',.16)' : 'rgba(150,180,255,.12)', stroke: 'rgba(255,255,255,.18)', 'stroke-width': 1 }, svg);
      }
    }
    var floor = sv('g', { transform: mtx(0) }, svg);
    var gap = LK.tiles ? 7 : 0, rad = LK.tiles ? 26 : 0;
    g.rooms.forEach(function (r) {
      var cp = sv('clipPath', { id: pre + 'c-' + r.id }, defs), on = hl === r.id;
      sv('rect', { x: r.x + gap, y: r.y + gap, width: r.w - 2 * gap, height: r.h - 2 * gap, rx: rad }, cp);
      var f = sv('rect', { x: r.x + gap, y: r.y + gap, width: r.w - 2 * gap, height: r.h - 2 * gap, rx: rad, class: 'pfl' + (on ? ' foc' : '') }, floor);
      if (LK.tiles) { f.setAttribute('style', 'fill:rgba(' + (tint || HUE[r.id] || '140,160,220') + ',' + (on ? .3 : .17) + ')'); f.setAttribute('stroke', 'rgba(255,255,255,.1)'); }
      else if (tint) f.setAttribute('style', 'fill:rgba(' + tint + ',' + (on ? .16 : .08) + ')');
      else if (!LK.flat) f.setAttribute('style', 'fill:rgba(150,180,255,' + (on ? .14 : .07) + ')');
    });
    if (LK.tiles) doors(g).forEach(function (d) { sv('rect', { x: d[0], y: d[1], width: d[2], height: d[3], style: 'fill:rgba(' + (tint || '150,170,220') + ',.14)' }, floor); });
    // the light of what is on, on its room's floor
    g.places.forEach(function (p) {
      var st = sts[p.key];
      if (p.mode !== 'licht' || !st || !st.on) return;
      var id = pre + 'g' + (n++), pos = posOf(p, st), kk = .35 + .65 * ((st.b == null ? 80 : st.b) / 100);
      var gr = sv('radialGradient', { id: id }, defs);
      sv('stop', { offset: 0, 'stop-color': st.color, 'stop-opacity': (.55 * kk).toFixed(2) }, gr);
      sv('stop', { offset: .5, 'stop-color': st.color, 'stop-opacity': (.16 * kk).toFixed(2) }, gr);
      sv('stop', { offset: 1, 'stop-color': st.color, 'stop-opacity': 0 }, gr);
      sv('circle', { cx: pos[0], cy: pos[1], r: p.kind === 'bulb' ? 360 : 250, fill: 'url(#' + id + ')', 'clip-path': 'url(#' + pre + 'c-' + p.room + ')' }, floor);
    });
    var tdir = null;
    if (o.trail && o.trail.length > 1) {
      sv('polyline', { points: pts(o.trail.map(function (q) { return [Math.max(0, Math.min(g.w, q[0])), Math.max(0, Math.min(g.h, q[1]))]; })), class: 'ptrail' }, floor);
      var t1 = o.trail[o.trail.length - 1], t0 = o.trail[o.trail.length - 2], tl = Math.hypot(t1[0] - t0[0], t1[1] - t0[1]);
      if (tl > .1) tdir = [(t1[0] - t0[0]) / tl, (t1[1] - t0[1]) / tl];      // which way the robot is heading
    }
    if (LK.flat && !LK.tiles) {                                             // walls: one clean line each, windows in light blue
      var ww = sv('g', {}, floor);
      g.walls.forEach(function (w) {
        var outer = w[0] === w[2] ? (w[0] <= fb[0] || w[0] >= fb[2]) : (w[1] <= fb[1] || w[1] >= fb[3]);
        sv('line', { x1: w[0], y1: w[1], x2: w[2], y2: w[3], class: 'pw', 'stroke-width': outer ? 3 : 2 }, ww);
      });
      (g.windows || []).forEach(function (ow) {
        var w = g.walls[ow[0]]; if (!w) return;
        var vert = w[0] === w[2], s0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
        var x1 = vert ? w[0] : s0 + ow[1], y1 = vert ? s0 + ow[1] : w[1], x2 = vert ? w[0] : s0 + ow[2], y2 = vert ? s0 + ow[2] : w[1];
        sv('line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: '#0f1424', 'stroke-width': 3.4 }, ww);
        sv('line', { x1: x1, y1: y1, x2: x2, y2: y2, class: 'pwin', 'stroke-width': 2.4 }, ww);
      });
    }

    // ---------------------------------------------------------------- which devices get a pin, which are drawn as themselves
    var devs = [], byKey = {};
    g.places.forEach(function (p) {
      var st = sts[p.key];
      if (!st || (o.skip && o.skip(p))) return;
      var at = posOf(p, st), inside = st.at && g.rooms.filter(function (x) { return at[0] >= x.x && at[0] <= x.x + x.w && at[1] >= x.y && at[1] <= x.y + x.h; })[0];
      var r = inside || roomOf(g, p.room) || { x: fb[0], y: fb[1], w: fb[2] - fb[0], h: fb[3] - fb[1] };   // the robot: the room it is in now
      var dv = { p: p, st: st, r: r, a: [Math.max(r.x + 4, Math.min(r.x + r.w - 4, at[0])), Math.max(r.y + 4, Math.min(r.y + r.h - 4, at[1]))], members: [] };
      devs.push(dv); byKey[p.key] = dv;
    });
    var nodes = [], objs = [];
    devs.forEach(function (dv) {
      var p = dv.p, st = dv.st, line = isLine(p), robotGo = p.kind === 'robot' && st.busy;
      if (real) { objs.push(dv); return; }
      if (line || robotGo || p.kind === 'tv') objs.push(dv);              // Symbole: light lines, the TVs and a driving robot stay drawn
      if (line || robotGo) { if (focus === p.key) { dv.rr = R; nodes.push(dv); } return; }
      var host = p.with && byKey[p.with];
      if (host && hl !== p.room) { host.members.push(dv); return; }       // the TV wall: one pin until its room is chosen
      var quiet = o.ambient && !st.on && !st.busy && focus !== p.key;
      dv.small = quiet ? 'dot' : p.minor ? 'minor' : '';
      dv.rr = quiet ? R * .32 : p.minor ? R * .62 : R;
      nodes.push(dv);
    });
    var fixed = [], labels = [];
    if (o.labels !== false) g.rooms.forEach(function (r) {
      var anc = devs.filter(function (dv) { return dv.r === r; }).map(function (dv) { return dv.a; });
      var spot = function (c2) {
        var sc = P(k, c2[0], c2[1], 0), cc = P(k, r.x + r.w / 2, r.y + r.h / 2, 0), sx = cc[0] > sc[0] ? 1 : -1, sy = cc[1] > sc[1] ? 1 : -1;
        var off = 14 * u + gap * .7, tx = sc[0] + sx * off, ty = sc[1] + sy * off + (sy > 0 ? fs * .8 : 0), w = r.name.length * fs * .82;
        return { x0: sx > 0 ? tx : tx - w, x1: sx > 0 ? tx + w : tx, y: ty, sx: sx, tx: tx };
      };
      var clear = function (c2, q) { var s2 = spot(c2); return s2.x1 < q.x0 - fs || s2.x0 > q.x1 + fs || Math.abs(s2.y - q.y) > fs * 1.6; };
      var c = labelSpot(k, r, anc, r.name.length * fs * .82 + 30 * u, fs * 2, real ? 40 * u : R * 1.6, labels.map(function (l) { return l.box; }), clear);
      var s1 = spot(c), tx = s1.tx, ty = s1.y, sx = s1.sx;
      labels.push({ r: r, x: tx, y: ty, anchor: sx > 0 ? 'start' : 'end', box: s1 });
      for (var q = 0; q < r.name.length; q += 2) fixed.push([tx + sx * (q + 1) * fs * .82, ty - fs * .35, fs * .9]);   // pins keep off the name
    });
    spread(k, nodes, fixed, R);
    labels.forEach(function (lb) {
      var lit = g.places.some(function (p) { var s2 = p.room === lb.r.id && p.mode === 'licht' && sts[p.key]; return s2 && s2.on; });
      var t = sv('text', { x: f1(lb.x), y: f1(lb.y), class: 'pname' + (lit || hl === lb.r.id ? ' lit' : ''), 'text-anchor': lb.anchor, 'font-size': f1(fs), 'letter-spacing': f1(fs * .2) }, svg);
      t.textContent = lb.r.name.toUpperCase();
    });

    var items = [], hits = [], tag = null;
    objs.forEach(function (dv) {
      var c = posOf(dv.p, dv.st);
      items.push({ d: P(k, c[0], c[1], 0)[2] - .5, obj: dv });
    });
    nodes.forEach(function (nd) {
      var b = P(k, nd.a[0], nd.a[1], 0), q = P(k, nd.q[0], nd.q[1], 0);
      items.push({ d: b[2], nd: nd, base: b, pinBase: q, head: [q[0], q[1] - lift() * k.st] });
    });
    if (!LK.flat) walls3d(g, k, svg, items, tint);
    items.sort(function (m, n2) { return m.d - n2.d; });
    var ctx = { k: k, u: u, R: R, mtx: mtx, grad: grad, lite: !!o.lite, focus: focus, real: real, pre: pre, defs: defs, trailDir: tdir };
    items.forEach(function (it) {
      if (it.wall) { it.wall(); return; }
      if (it.obj) {
        var h = drawObject(svg, ctx, it.obj);
        if (h && real) hits.push({ p: it.obj.p, st: it.obj.st, at: h.at, r: h.r });
        if (h && focus === it.obj.p.key && real) tag = { at: h.top, name: it.obj.st.name || it.obj.p.label };
        return;
      }
      hits.push(drawPin(svg, ctx, it));
    });
    if (tag) {                                                              // Echt: the chosen device's name above it
      var tf = fs * 1.15, tw = tag.name.length * tf * .56 + tf * 1.6, th = tf * 2, tx = tag.at[0], ty = tag.at[1] - th * .75 - 6 * u;
      var tg = sv('g', { class: 'ltag', transform: 'translate(' + f1(tx) + ' ' + f1(ty) + ')' }, svg);
      sv('rect', { x: f1(-tw / 2), y: f1(-th / 2), width: f1(tw), height: f1(th), rx: f1(th / 2) }, tg);
      var tt = sv('text', { y: f1(tf * .36), 'text-anchor': 'middle', 'font-size': f1(tf) }, tg); tt.textContent = tag.name;
    }
    if (o.hit) hits.forEach(function (h) { o.hit(h.p, h.st, h.at, svg, h.r); });
    return svg;
  }

  /** A pin: round, the device's icon; on: its colour (lights: a ring showing the brightness), busy: a turning ring. */
  function drawPin(svg, x, it) {
    var nd = it.nd, st = nd.st, p = nd.p, foc = x.focus === p.key, c = st.color || '#9cc0ff', on = !!st.on, R = nd.rr, u = x.u, k = x.k;
    var lead = Math.hypot(it.base[0] - it.pinBase[0], it.base[1] - it.pinBase[1]);
    if (!LK.flat) {
      if (lead > R * .3) sv('line', { x1: f1(it.base[0]), y1: f1(it.base[1]), x2: f1(it.pinBase[0]), y2: f1(it.pinBase[1]), class: 'plead' + (on ? ' on' : ''), style: '--c:' + c }, svg);
      sv('ellipse', { cx: f1(it.pinBase[0]), cy: f1(it.pinBase[1]), rx: f1(R * .32), ry: f1(R * .32 * k.ct), class: 'pfoot' + (on ? ' on' : ''), style: '--c:' + c }, svg);
      sv('line', { x1: f1(it.pinBase[0]), y1: f1(it.pinBase[1]), x2: f1(it.head[0]), y2: f1(it.head[1] + R), class: 'pstem' + (on ? ' on' : ''), style: '--c:' + c }, svg);
    } else if (lead > R * .6) {
      var ux = (it.pinBase[0] - it.base[0]) / lead, uy = (it.pinBase[1] - it.base[1]) / lead;
      sv('line', { x1: f1(it.base[0]), y1: f1(it.base[1]), x2: f1(it.pinBase[0] - ux * R), y2: f1(it.pinBase[1] - uy * R), class: 'plead' + (on ? ' on' : ''), style: '--c:' + c }, svg);
      sv('circle', { cx: f1(it.base[0]), cy: f1(it.base[1]), r: f1(2.6 * u), class: 'panc' + (on ? ' on' : ''), style: '--c:' + c }, svg);
    }
    var m = sv('g', { class: 'pin' + (on ? ' on' : '') + (st.off ? ' gone' : '') + (nd.small === 'dot' ? ' dot' : '') + (x.focus && !foc ? ' dim' : ''), transform: 'translate(' + f1(it.head[0]) + ' ' + f1(it.head[1]) + ')', style: '--c:' + c }, svg);
    if (nd.small === 'dot') { sv('circle', { r: f1(R), class: 'bg' }, m); return { p: p, st: st, at: it.head, r: x.R * .6 }; }
    if (on && !x.lite) sv('circle', { r: f1(R * 2.1), fill: x.grad(c, .5) }, m);
    if (st.busy) sv('circle', { r: f1(R * 1.42), class: 'busy' }, m);
    sv('circle', { r: f1(R), class: 'bg' }, m);
    var isz = R * 1.18, ic = sv('svg', { x: f1(-isz / 2), y: f1(-isz / 2), width: f1(isz), height: f1(isz), viewBox: '0 0 24 24', class: 'pic', 'stroke-width': (1.6 * 24 / (isz / u)).toFixed(2) }, m);
    try { ic.innerHTML = PIC[KIND_IC[p.kind]] || PIC.bulb; } catch (e) { /* very old WebView: no icon */ }
    if (p.mode === 'licht' && on && st.b != null) arc(m, R * 1.2, st.b, 2 * u);
    if (p.kind === 'sonos' && on) eq(m, R * .95, -R * .95, R * .5, c, u);
    nd.members.forEach(function (mb, i) {                                    // the stack: a dot for each device in it
      var ang = (-62 + i * 34) * Math.PI / 180;
      sv('circle', { cx: f1(Math.cos(ang) * R * 1.05), cy: f1(Math.sin(ang) * R * 1.05), r: f1(R * .27), class: 'sat', fill: mb.st.on ? (mb.st.color || '#9cc0ff') : 'rgba(205,214,235,.75)' }, m);
    });
    if (foc) sv('circle', { r: f1(R * 1.36), class: 'ring' }, m);
    return { p: p, st: st, at: it.head, r: R };
  }

  /** The brightness, as an arc round a light (from the top, clockwise). */
  function arc(par, r, b, w) {
    var cf = 2 * Math.PI * r, v = Math.max(3, Math.min(100, b));
    sv('circle', { r: f1(r), class: 'parc', 'stroke-width': f1(w), 'stroke-dasharray': f1(cf * v / 100) + ' ' + f1(cf), transform: 'rotate(-90)' }, par);
  }
  /** Music playing: three little bars on a dark chip. */
  function eq(par, x, y, h, c, u) {
    var g = sv('g', { class: 'eq', transform: 'translate(' + f1(x) + ' ' + f1(y) + ')', style: '--c:' + c }, par), bw = h * .26, pad = 3 * u;
    sv('rect', { x: f1(-bw * 2.2 - pad), y: f1(-h - pad), width: f1(bw * 4.4 + 2 * pad), height: f1(h + 2 * pad), rx: f1(pad + bw / 2), fill: '#141828' }, g);
    [0, 1, 2].forEach(function (i) { sv('rect', { class: 'b', x: f1(-bw * 2.2 + i * bw * 1.7), y: f1(-h), width: f1(bw), height: f1(h), rx: f1(bw / 2), style: 'animation-delay:' + (-i * .27).toFixed(2) + 's' }, g); });
  }

  /** Grows a box [x0, y0, x1, y1] round its middle to at least min (plan units) each way. */
  function grow(b, min) {
    var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, w = Math.max(b[2] - b[0], min), h = Math.max(b[3] - b[1], min);
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  }
  /** A block: its sides (3D only, those that face us) and a rounded top at z1. Returns the top. */
  function block(par, x, b, z0, z1, f) {
    var k = x.k;
    if (!LK.flat && z1 > z0) [[0, -1, [b[0], b[1]], [b[2], b[1]]], [0, 1, [b[2], b[3]], [b[0], b[3]]], [-1, 0, [b[0], b[3]], [b[0], b[1]]], [1, 0, [b[2], b[1]], [b[2], b[3]]]].forEach(function (s) {
      var mx = (s[2][0] + s[3][0]) / 2, my = (s[2][1] + s[3][1]) / 2;
      if (P(k, mx + s[0], my + s[1], 0)[2] <= P(k, mx, my, 0)[2]) return;
      sv('polygon', { points: pts([P(k, s[2][0], s[2][1], z0), P(k, s[3][0], s[3][1], z0), P(k, s[3][0], s[3][1], z1), P(k, s[2][0], s[2][1], z1)]), fill: f.side, class: 'oedge' }, par);
    });
    var tg = sv('g', { transform: x.mtx(z1) }, par);
    return sv('rect', { x: f1(b[0]), y: f1(b[1]), width: f1(b[2] - b[0]), height: f1(b[3] - b[1]), rx: f1(Math.min(f.rx || 0, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2)), fill: f.top, class: 'oedge' }, tg);
  }

  /** A device drawn as itself, where it is. Returns where to tap it: {at, r, top}. */
  function drawObject(svg, x, dv) {
    var p = dv.p, st = dv.st, k = x.k, u = x.u, R = x.R, c = st.color || '#9cc0ff', on = !!st.on, foc = x.focus === p.key, d = p.draw || {};
    var quiet = !x.real && !isLine(p) && p.kind !== 'robot';               // Symbole: the TVs only as quiet furniture
    var g = sv('g', { class: 'obj k-' + p.kind + (st.off ? ' gone' : '') + (x.focus && !foc && x.real ? ' dim' : ''), style: '--c:' + c }, svg);
    if (quiet) g.setAttribute('opacity', '.7');
    var z = function (zz) { return LK.flat ? 0 : zz; }, minB = 12 * u, minT = 6 * u;
    var top = function (b, zz) { return P(k, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, z(zz)); };
    var hitOf = function (b, zz) { var t = top(b, zz); return { at: t, top: t, r: Math.max(R * .8, Math.min(R * 2.2, Math.hypot(b[2] - b[0], b[3] - b[1]) / 2)) }; };
    var focus = function (el) { if (foc && el) el.setAttribute('class', 'ofoc'); };
    if (isLine(p)) {                                                        // light along a wall: a glowing line in its colour
      var zz = { ambi: 72, rope: 36, strip: 30 }[p.kind] || 30, lg = sv('g', { transform: x.mtx(z(zz)) }, g), path = pts(d.line);
      var line = function (a) { a.points = path; a.fill = 'none'; a['stroke-linecap'] = 'round'; a['stroke-linejoin'] = 'round'; return sv('polyline', a, lg); };
      if (foc) line({ stroke: '#fff', 'stroke-width': 11, opacity: .9 });
      if (on) {
        var kk = .45 + .55 * ((st.b == null ? 80 : st.b) / 100);
        if (!x.lite) line({ stroke: c, 'stroke-width': 14, opacity: (.28 * kk).toFixed(2) });
        line({ stroke: c, 'stroke-width': 5, opacity: kk.toFixed(2) });
        line({ stroke: '#fff', 'stroke-width': 1.4, opacity: .85 });
      } else line({ stroke: st.off ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.55)', 'stroke-width': 3, 'stroke-dasharray': st.off ? '2 5' : '1 4' });
      var mm = mid(d.line), t2 = P(k, mm[0], mm[1], z(zz));
      return { at: t2, top: t2, r: R * 1.1 };
    }
    var b;
    if (p.kind === 'tv') {                                                  // a thin screen on the wall; on: the picture glows
      b = grow(d.box || [p.x - 60, p.y - 3, p.x + 60, p.y + 3], minT); if (b[2] - b[0] < minB * 2) b = grow(b, minB * 2);
      var scr = '#0c0e15';
      if (on) {
        scr = 'url(#' + x.pre + 'scr)';
        if (!x.defs.querySelector('#' + x.pre + 'scr')) {
          var lgd = sv('linearGradient', { id: x.pre + 'scr', x1: 0, y1: 0, x2: 1, y2: 1 }, x.defs);
          sv('stop', { offset: 0, 'stop-color': '#8db4ff' }, lgd); sv('stop', { offset: .55, 'stop-color': '#5a46d6' }, lgd); sv('stop', { offset: 1, 'stop-color': '#23307a' }, lgd);
        }
        if (!x.lite && x.real) { var gc = P(k, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 0); sv('ellipse', { cx: f1(gc[0]), cy: f1(gc[1]), rx: f1((b[2] - b[0]) * .62), ry: f1((b[2] - b[0]) * .3 * Math.max(k.ct, .5)), fill: x.grad('#7f9cff', .3) }, g); }
      }
      var t = block(g, x, b, z(22), z(68), { top: LK.flat ? scr : '#2a2e39', side: scr, rx: 2 });
      focus(t);
      return hitOf(b, 45);
    }
    if (p.kind === 'soundbar' || p.kind === 'rear' || p.kind === 'sonos' || p.kind === 'xbox') {
      var Z = { soundbar: [7, 16], rear: [0, 42], sonos: [0, 10], xbox: [0, 8] }[p.kind];
      b = d.box || [p.x - 15, p.y - 6, p.x + 15, p.y + 6];
      b = grow(b, p.kind === 'soundbar' ? minT : minB * (p.kind === 'rear' ? .8 : 1));
      if (p.kind === 'soundbar' && b[2] - b[0] < minB * 1.6) b = grow(b, minB * 1.6);
      var white = p.kind === 'xbox';
      if (white && on && !x.lite) { var xc = top(b, 0); sv('circle', { cx: f1(xc[0]), cy: f1(xc[1]), r: f1(Math.max(40, 16 * u)), fill: x.grad(c, .45) }, g); }
      var tt = block(g, x, b, z(Z[0]), z(Z[1]), { top: white ? '#eef1f5' : p.kind === 'sonos' ? (on ? '#3b4a6e' : '#2c303b') : '#2f333e', side: white ? '#c9ced8' : '#191c24', rx: p.kind === 'sonos' ? 99 : 3 });
      var tg = tt.parentNode, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, sm = Math.min(b[2] - b[0], b[3] - b[1]);
      if (white) {                                                           // the big round vent on top, the light at the front
        sv('circle', { cx: f1(cx + (b[2] - b[0]) * .12), cy: f1(cy), r: f1(sm * .32), fill: '#15161a' }, tg);
        sv('circle', { cx: f1(b[0] + sm * .2), cy: f1(cy), r: f1(Math.max(sm * .09, 1.6 * u)), fill: on ? '#ffffff' : '#9aa0aa' }, tg);
      } else if (p.kind === 'rear') sv('circle', { cx: f1(cx), cy: f1(cy), r: f1(sm * .3), fill: '#15171d', stroke: 'rgba(255,255,255,.3)', 'stroke-width': 1 }, tg);
      else if (p.kind === 'soundbar') sv('circle', { cx: f1(b[2] - sm * .9), cy: f1(cy), r: f1(Math.max(sm * .22, 1.5 * u)), fill: on ? '#86e3a4' : '#5b606b' }, tg);
      focus(tt);
      if (p.kind === 'sonos' && on) {                                        // playing: sound goes out
        var sc2 = top(b, Z[1]);
        [1, 2].forEach(function (w) { sv('circle', { cx: f1(sc2[0]), cy: f1(sc2[1]), r: f1(Math.max(sm, minB) * 1.2), class: 'wave' + (w === 2 ? ' w2' : '') }, g); });
      }
      return hitOf(b, Z[1]);
    }
    if (p.kind === 'robot') {                                                // a disc of its real size, its round laser tower on top
      var at = posOf(p, st), rr = Math.max(30, 8 * u), tr = x.trailDir || [0, -1], rg = sv('g', { transform: x.mtx(z(9)) }, g);
      if (!LK.flat) { var sg = sv('g', { transform: x.mtx(0) }, g); g.insertBefore(sg, rg); sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(rr), fill: '#9aa2b1' }, sg); }
      if (st.busy) sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(rr * 1.45), class: 'busy' }, rg);
      focus(sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(rr), fill: st.busy ? '#e8fbf4' : '#e3e7ee', class: 'oedge' }, rg));
      sv('circle', { cx: f1(at[0] + tr[0] * rr * .32), cy: f1(at[1] + tr[1] * rr * .32), r: f1(rr * .3), fill: '#2a2e38' }, rg);
      if (st.busy) sv('circle', { cx: f1(at[0] - tr[0] * rr * .45), cy: f1(at[1] - tr[1] * rr * .45), r: f1(rr * .12), fill: c }, rg);
      var rt = P(k, at[0], at[1], z(9));
      return { at: rt, top: [rt[0], rt[1] - rr * k.ct], r: Math.max(R, rr) };
    }
    // a lamp (bulb): seen from above, a round shade; on: its colour and a ring for the brightness
    var lz = LK.flat ? 0 : LK.wallH, sr = Math.max(22, 11 * u), h3 = P(k, p.x, p.y, lz);
    if (!LK.flat) { var f0 = P(k, p.x, p.y, 0); sv('line', { x1: f1(f0[0]), y1: f1(f0[1]), x2: f1(h3[0]), y2: f1(h3[1]), class: 'pstem' + (on ? ' on' : '') }, g); }
    var lgp = sv('g', { transform: 'translate(' + f1(h3[0]) + ' ' + f1(h3[1]) + ')' }, g);
    if (on && !x.lite) sv('circle', { r: f1(sr * 2.6), fill: x.grad(c, .55) }, lgp);
    focus(sv('circle', { r: f1(sr), fill: on ? c : 'rgba(255,255,255,.08)', stroke: on ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.5)', 'stroke-width': 1.2, 'stroke-dasharray': st.off ? '3 3' : 'none' }, lgp));
    sv('circle', { r: f1(sr * .42), fill: on ? '#fff' : 'rgba(255,255,255,.35)', opacity: on ? .9 : 1 }, lgp);
    if (on && st.b != null) arc(lgp, sr * 1.3, st.b, 2.2 * u);
    return { at: h3, top: [h3[0], h3[1] - sr], r: Math.max(R * .9, sr * 1.4) };
  }

  /** Doors: the gaps in the inner walls (for the tile look, a little bridge between two rooms). */
  function doors(g) {
    var fb = flatBox(g), lines = {}, out = [];
    g.walls.forEach(function (w) {
      var vert = w[0] === w[2], key = (vert ? 'v' : 'h') + (vert ? w[0] : w[1]);
      if (vert ? (w[0] <= fb[0] || w[0] >= fb[2]) : (w[1] <= fb[1] || w[1] >= fb[3])) return;
      (lines[key] = lines[key] || []).push(vert ? [Math.min(w[1], w[3]), Math.max(w[1], w[3])] : [Math.min(w[0], w[2]), Math.max(w[0], w[2])]);
    });
    Object.keys(lines).forEach(function (key) {
      var segs = lines[key].sort(function (a, b) { return a[0] - b[0]; }), c = +key.slice(1), vert = key[0] === 'v';
      for (var i = 1; i < segs.length; i++) {
        var a = segs[i - 1][1], b = segs[i][0];
        if (b - a < 30) continue;
        out.push(vert ? [c - 9, a + 8, 18, b - a - 16] : [a + 8, c - 9, b - a - 16, 18]);
      }
    });
    return out;
  }

  /** 3D: low glass walls in short pieces (sorted with the devices, far to near); a bright rim on top. */
  function walls3d(g, k, svg, items, tint) {
    var TH = 7, WH = LK.wallH;
    g.walls.forEach(function (w, wi) {
      var vert = w[0] === w[2], c0 = vert ? w[0] : w[1];
      var lo = (vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2])) - TH, hi = (vert ? Math.max(w[1], w[3]) : Math.max(w[0], w[2])) + TH;
      var cnt = Math.max(1, Math.ceil((hi - lo) / 60)), wins = (g.windows || []).filter(function (x) { return x[0] === wi; });
      var w0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
      for (var j = 0; j < cnt; j++) (function (j) {
        var p0 = lo + (hi - lo) * j / cnt, p1 = lo + (hi - lo) * (j + 1) / cnt;
        var bx = vert ? [c0 - TH, p0, c0 + TH, p1] : [p0, c0 - TH, p1, c0 + TH], cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
        items.push({ d: P(k, cx, cy, 0)[2], wall: function () {
          [[0, -1, [[bx[0], bx[1]], [bx[2], bx[1]]], !vert || j === 0], [0, 1, [[bx[2], bx[3]], [bx[0], bx[3]]], !vert || j === cnt - 1],
            [-1, 0, [[bx[0], bx[3]], [bx[0], bx[1]]], vert || j === 0], [1, 0, [[bx[2], bx[1]], [bx[2], bx[3]]], vert || j === cnt - 1]].forEach(function (f) {
            if (!f[3]) return;
            var m = [(f[2][0][0] + f[2][1][0]) / 2, (f[2][0][1] + f[2][1][1]) / 2];
            if (P(k, m[0] + f[0], m[1] + f[1], 0)[2] <= P(k, m[0], m[1], 0)[2]) return;
            var sx = f[0] * k.c - f[1] * k.s, lit = .5 - .5 * sx;
            var q = [P(k, f[2][0][0], f[2][0][1], 0), P(k, f[2][1][0], f[2][1][1], 0), P(k, f[2][1][0], f[2][1][1], WH), P(k, f[2][0][0], f[2][0][1], WH)];
            sv('polygon', { points: pts(q), fill: 'rgba(' + (tint || '205,222,255') + ',' + (.1 + .12 * lit).toFixed(2) + ')' }, svg);
            if ((vert && f[0]) || (!vert && f[1])) wins.forEach(function (ow) {
              var a1 = Math.max(w0 + ow[1], p0), b1 = Math.min(w0 + ow[2], p1);
              if (b1 <= a1) return;
              var pl = vert ? f[2][0][0] : f[2][0][1];
              var gq = vert ? [[pl, a1, 12], [pl, b1, 12], [pl, b1, WH - 8], [pl, a1, WH - 8]] : [[a1, pl, 12], [b1, pl, 12], [b1, pl, WH - 8], [a1, pl, WH - 8]];
              sv('polygon', { points: pts(gq.map(function (v) { return P(k, v[0], v[1], v[2]); })), fill: 'rgba(150,215,255,.32)' }, svg);
            });
          });
          sv('polygon', { points: pts([[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]]].map(function (v) { return P(k, v[0], v[1], WH); })), fill: 'rgba(240,246,255,.82)' }, svg);
        } });
      })(j);
    });
  }

  function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k; }); }

  /** The fixed angle that shows the flat best in a box of aspect w/h (flat looks: always north up). */
  function bestAngle(g, tilt, places, aspect) {
    if (LK.flat) return 0;
    var top = null;
    for (var i = 0; i < 24; i++) {
      var a = Math.floor(i / 6) * 90 + 20 + (i % 6) * 10, view = { a: a, tilt: tilt }, vb = wantVB(g, view, null, true), s = Math.min(1000 * aspect / vb[2], 1000 / vb[3]);
      var q = places.map(function (p) { var h = proj(g, view, p[0], p[1], lift()); return [h[0] * s, h[1] * s]; }), pen = 0;
      for (var x = 0; x < q.length; x++) for (var y = x + 1; y < q.length; y++) { var d = Math.hypot(q[x][0] - q[y][0], q[x][1] - q[y][1]); if (d < 70) pen += (70 - d) * (70 - d); }
      var sc = s * 1000 - pen * .4;
      if (!top || sc > top.sc) top = { a: a, sc: sc };
    }
    return top ? top.a : 32;
  }

  window.Plan3D = {
    render: render, wantVB: wantVB, mix: mix, KIND_IC: KIND_IC, ICONS: PIC, posOf: posOf, bestAngle: bestAngle, look: look, devices: devices,
    looks: [['linie', 'Linie'], ['glas', 'Glas 3D'], ['karte', 'Karte']],
    deviceStyles: [['echt', 'Echt'], ['symbole', 'Symbole']],
    /** Is the current look flat (seen from straight above, turned only in steps of 90°)? */
    isFlat: function () { return !!LK.flat; }
  };
})();
