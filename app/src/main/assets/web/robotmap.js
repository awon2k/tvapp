/* TV2K v40.2 – where the robot really is, on our own floor plan. The robot's map (through the Roborock cloud, see
 * RoborockMqtt.java) has its position, the way it went and its rooms – in its own coordinates. Those are fitted
 * onto the plan by itself: each robot room's middle onto the plan room of the same name (Wohnzimmer = "Living room"
 * too), the dock onto the robot's place; with too few names it tries which plan room each robot room fits best.
 * The fit is turn + size + shift (and mirrored, if that fits better) – no setup. Asked every 5 s while the robot
 * works; between two answers the robot glides. Nothing from the robot: plan.js falls back to its lanes. */
(function () {
  'use strict';
  if (!window.Z || !Z.robot || !Z.floorplan || !Z.floorplan.geometry) return;

  var EVERY = 5000, map = null, mapAt = 0, fails = 0, busy = false, fit = null, fitSig = '';
  var from = null, to = null, moveAt = 0, trail = [];
  var SYN = { living: ['wohn', 'living', 'lounge', 'salon', 'stube'], kitchen: ['küche', 'kueche', 'kitchen', 'koch'], bed: ['schlaf', 'bed', 'sleep'],
    hall: ['flur', 'diele', 'hall', 'corridor', 'gang', 'eingang', 'entr'], bath: ['bad', 'bath', 'wc', 'dusch', 'toilet', 'shower'] };

  function log(line) { try { if (window.Android && Android.log) Android.log(String(line).slice(0, 290)); } catch (e) { /* no log */ } }
  function low(s) { return String(s || '').toLowerCase(); }
  function planRoomFor(name, rooms) {
    var n = low(name);
    if (!n) return null;
    return rooms.filter(function (r) { return low(r.name) === n; })[0] ||
      rooms.filter(function (r) { return (SYN[r.id] || [low(r.name)]).some(function (k) { return n.indexOf(k) >= 0; }); })[0] || null;
  }

  /** Least squares: plan = s·turn(robot) + shift (robot y flipped first if mirror). P robot, Q plan, W weights. */
  function sim(P, Q, W, mirror) {
    var sw = 0, mx = 0, my = 0, MX = 0, MY = 0, i;
    var p = P.map(function (v) { return [v[0], mirror ? -v[1] : v[1]]; });
    for (i = 0; i < p.length; i++) { sw += W[i]; mx += W[i] * p[i][0]; my += W[i] * p[i][1]; MX += W[i] * Q[i][0]; MY += W[i] * Q[i][1]; }
    mx /= sw; my /= sw; MX /= sw; MY /= sw;
    var sxx = 0, sa = 0, sb = 0;
    for (i = 0; i < p.length; i++) {
      var x = p[i][0] - mx, y = p[i][1] - my, X = Q[i][0] - MX, Y = Q[i][1] - MY;
      sxx += W[i] * (x * x + y * y); sa += W[i] * (x * X + y * Y); sb += W[i] * (x * Y - y * X);
    }
    if (!sxx) return null;
    var f = { a: sa / sxx, b: sb / sxx, mirror: mirror };
    f.c = MX - f.a * mx + f.b * my; f.d = MY - f.b * mx - f.a * my; f.s = Math.hypot(f.a, f.b);
    var e = 0;
    for (i = 0; i < p.length; i++) { var q = apply(f, P[i][0], P[i][1]); e += W[i] * ((q[0] - Q[i][0]) * (q[0] - Q[i][0]) + (q[1] - Q[i][1]) * (q[1] - Q[i][1])); }
    f.rms = Math.sqrt(e / sw);
    return f;
  }
  function apply(f, x, y) { if (f.mirror) y = -y; return [f.a * x - f.b * y + f.c, f.b * x + f.a * y + f.d]; }
  function best(P, Q, W) {
    var a = sim(P, Q, W, false), b = sim(P, Q, W, true);
    return !a ? b : !b ? a : a.rms <= b.rms ? a : b;
  }

  /** Which robot room is which plan room, and the fit that follows. */
  function solve(m) {
    var g = Z.floorplan.geometry(), rooms = g.rooms, names = {}, dock = g.places.filter(function (p) { return p.kind === 'robot'; })[0];
    (Z.robot.roomList() || []).forEach(function (r) { if (!r.auto) names[r.seg] = r.name; });
    var segs = Object.keys(m.rooms || {}).map(function (k) { var v = m.rooms[k]; return { seg: +k, c: [v[0], v[1]], area: v[6] * 2500 }; })
      .filter(function (s) { return s.area >= 1e6; })                          // ≥ 1 m²
      .sort(function (x, y) { return y.area - x.area; }).slice(0, 7);
    var centre = function (r) { return [r.x + r.w / 2, r.y + r.h / 2]; };
    var fixed = {};
    segs.forEach(function (s) { var r = planRoomFor(names[s.seg], rooms); if (r) fixed[s.seg] = r; });
    var base = { P: [], Q: [], W: [] };
    if (m.charger && dock) { base.P.push(m.charger); base.Q.push([dock.x, dock.y]); base.W.push(2); }    // the dock: an exact point
    function score(pairs) {
      var P = base.P.slice(), Q = base.Q.slice(), W = base.W.slice();
      pairs.forEach(function (pr) { P.push(pr[0].c); Q.push(centre(pr[1])); W.push(1); });
      if (P.length < 3) return null;
      var f = best(P, Q, W);
      if (!f || !f.s) return null;
      f.pairs = pairs.map(function (pr) { return [pr[0].seg, pr[1].name]; });
      var la = 0;
      pairs.forEach(function (pr) { la += Math.abs(Math.log(pr[0].area * f.s * f.s / (pr[1].w * pr[1].h))); });
      var left = segs.filter(function (s) { return s.area > 4e6 && !pairs.some(function (pr) { return pr[0] === s; }); }).length;
      f.score = f.rms + 60 * la / Math.max(1, pairs.length) + 90 * left;
      return f;
    }
    var named = segs.filter(function (s) { return fixed[s.seg]; }).map(function (s) { return [s, fixed[s.seg]]; });
    var f0 = named.length >= 3 || (named.length >= 2 && base.P.length) ? score(named) : null;
    if (f0 && f0.rms < 90) { f0.how = 'names'; return f0; }
    // not enough names that fit: try each plan room for each robot room (the names that matched stay)
    var top = null, used = {};
    (function walk(i, pairs) {
      if (i === segs.length) { var f = score(pairs); if (f && (!top || f.score < top.score)) top = f; return; }
      var s = segs[i];
      if (fixed[s.seg] && !used[fixed[s.seg].id]) { used[fixed[s.seg].id] = 1; walk(i + 1, pairs.concat([[s, fixed[s.seg]]])); used[fixed[s.seg].id] = 0; return; }
      rooms.forEach(function (r) { if (used[r.id]) return; used[r.id] = 1; walk(i + 1, pairs.concat([[s, r]])); used[r.id] = 0; });
      walk(i + 1, pairs);                                                         // or none (a balcony the plan does not have)
    })(0, []);
    if (top) top.how = 'form';
    return top;
  }

  function sigOf(m) { return Object.keys(m.rooms || {}).sort().join(',') + '|' + (Z.robot.roomList() || []).filter(function (r) { return !r.auto; }).map(function (r) { return r.seg + r.name; }).join(','); }

  function clampIn(p) {
    var g = Z.floorplan.geometry();
    return [Math.max(10, Math.min(g.w - 10, p[0])), Math.max(10, Math.min(g.h - 10, p[1]))];
  }

  function take(m) {
    map = m; mapAt = Date.now(); fails = 0;
    var sig = sigOf(m);
    if (!fit || sig !== fitSig) {
      fit = solve(m); fitSig = sig;
      if (Z.robot.renamed) { Z.robot.renamed(); Z.hooks.robot.forEach(function (f) { try { f(); } catch (e) { /* one hook */ } }); }   // rooms without names get the plan's
      log('Roboter-Karte: ' + (fit ? 'ausgerichtet (' + (fit.how === 'names' ? 'Raumnamen' : 'Raumformen') + ', ±' + Math.round(fit.rms) + ')' : 'passt nicht auf den Plan'));
    }
    if (!fit || !m.robot) { to = null; trail = []; return; }
    var now = clampIn(apply(fit, m.robot[0], m.robot[1]));
    from = to ? cur() : now; to = now; moveAt = Date.now();
    trail = (m.path || []).map(function (p) { return apply(fit, p[0], p[1]); });
  }
  function cur() {
    if (!to) return null;
    var k = Math.min(1, (Date.now() - moveAt) / EVERY);
    k = k * k * (3 - 2 * k);
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
  }

  function wanted() {
    var s = Z.robot.status();
    return s.configured !== false && (s.cleaning || s.state === 6 || s.paused) && !document.hidden && !(Z.away && Z.away());
  }
  function poll() {
    if (busy || !wanted()) { if (!wanted()) { to = null; trail = []; } return; }
    busy = true;
    Z.robot.map().then(function (m) { busy = false; take(typeof m === 'string' ? JSON.parse(m) : m); },
      function () { busy = false; if (++fails >= 3) { to = null; trail = []; } });
  }
  setInterval(poll, EVERY);
  Z.hooks.robot.push(function () { if (wanted() && !to) setTimeout(poll, 300); });

  /** Once (robot panel opened, rooms loaded): the map, so rooms without names can be named – also when it is docked. */
  var onceAt = 0;
  function once() {
    if (busy || (fit && map) || Date.now() - onceAt < 5 * 60000) return;
    onceAt = Date.now(); busy = true;
    Z.robot.map().then(function (m) { busy = false; m = typeof m === 'string' ? JSON.parse(m) : m; var keep = to; take(m); if (!wanted()) { to = keep; } },
      function () { busy = false; });
  }

  /** v49.1: the Roborock app's no-go zones, no-mop zones and invisible walls, on the plan (once the map is fitted). */
  function zones() {
    if (!fit || !map) return null;
    var pts = function (a) { var out = []; for (var i = 0; i + 1 < a.length; i += 2) out.push(apply(fit, a[i], a[i + 1])); return out; };
    return { nogo: (map.nogo || []).map(pts), nomop: (map.nomop || []).map(pts), walls: (map.walls || []).map(pts) };
  }

  Z.robotMap = {
    once: once, zones: zones,
    nameOf: function (seg) { var p = fit && fit.pairs && fit.pairs.filter(function (x) { return x[0] === +seg; })[0]; return p ? p[1] : ''; },
    areaOf: function (seg) { var r = map && map.rooms && map.rooms[seg]; return r ? Math.round(r[6] * .0025) : 0; },
    /** {at: [x, y] on the plan, trail: [[x, y]…], fit} while the real position is known – else null. */
    state: function () {
      if (!to || Date.now() - mapAt > 4 * EVERY) return null;
      return { at: cur(), trail: trail, fit: fit };
    },
    solve: solve, apply: apply
  };
})();
