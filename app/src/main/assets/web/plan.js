/* TV2K v40 – the one floor plan (plan3d.js, the same drawing as on the phone) on the TV: the Wohnung page, the Start
 * card and the screensaver. Data from floorplan.js (rooms, walls, which light sits where, what music devices do) and
 * Z.lights; drawn without the soft blur (cheaper on the Fire TV). A chosen device is zoomed in on, like on the phone. */
(function () {
  'use strict';
  if (!window.Plan3D || !Z.floorplan || !Z.floorplan.geometry) return;
  var look0 = Z.load('planLook', 'dunkel');                            // v41: the look (Einstellungen → Grundriss)
  if (!Z.load('planLook43', false)) { look0 = 'dunkel'; Z.save('planLook', look0); Z.save('planLook43', true); }   // v43: the dark look, once for everyone
  Plan3D.look(look0);
  Plan3D.devices(Z.load('planDevices', 'echt'));                       // v41: devices drawn as they are, or as round pins

  var all = [], tint = null;
  function iconOf(n) { return (window.ICONS && (ICONS[n] || ICONS.bulb)) || ''; }
  /** What each place shows now: lights from Z.lights, the rest from the plan's own state (floorplan.devices). */
  /** v45: each room's temperature and whether it heats (heating.js via floorplan.js) – drawn on the plan and the wall. */
  function temps() { return Z.floorplan && Z.floorplan.roomTemps ? Z.floorplan.roomTemps() : null; }
  function stateFn() {
    var L = {}, D = {};
    (Z.lights ? Z.lights.list() : []).forEach(function (l) { L[l.id] = l; });
    (Z.floorplan.devices ? Z.floorplan.devices() : []).forEach(function (d) { D[d.key] = d; });
    return function (p) {
      if (p.mode === 'licht') {
        var l = p.light && L[p.light];
        return l ? { on: !!l.on && !l.offline, color: l.color || '#ffd27a', b: l.b, off: !!l.offline, name: l.name } : null;
      }
      var d = D[p.key];
      if (p.kind === 'robot' && Z.robot && !Z.robot.status().cleaning) since = 0;
      if (p.kind === 'robot' && Z.robot) {                       // v40.1: cleaning – lit, pulsing, in the room it was sent to (if TV2K sent it)
        var rs = Z.robot.status(), live = Z.robotMap && Z.robotMap.state(), at = null;
        if (live) at = live.at;                                       // v40.2: where it really is (robot map, fitted onto the plan)
        else if (rs.cleaning) at = robotAt();
        var go = !!(rs.cleaning || (live && rs.state === 6));
        return { on: go, busy: go, color: '#7fe3c4', off: !rs.online, name: rs.name, at: at };
      }
      return d ? { on: !!d.on, color: d.color || '#9cc0ff', off: !!d.off, name: d.label } : { on: false, color: '#9cc0ff', name: p.label };
    };
  }

  /** v40.1: where the robot is drawn while it cleans. Its real position is not known here (the robot sends its map only
   * through the Roborock cloud), so it drives lanes in the room TV2K sent it to; on a full clean it goes room by room. */
  var since = 0;
  function lanes(r, d) {
    var pad = Math.min(r.w, r.h) * .2, x0 = r.x + pad, x1 = r.x + r.w - pad, y0 = r.y + pad, y1 = r.y + r.h - pad, n = 4, pts = [], i;
    for (i = 0; i < n; i++) { var y = y0 + (y1 - y0) * i / (n - 1); pts.push(i % 2 ? [x1, y] : [x0, y], i % 2 ? [x0, y] : [x1, y]); }
    var len = 0; for (i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    d = d % (2 * len); if (d > len) d = 2 * len - d;                    // there and back
    for (i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d <= l) return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l];
      d -= l;
    }
    return pts[pts.length - 1];
  }
  function robotAt() {
    var g = Z.floorplan.geometry(), rooms = (g && g.rooms) || [];
    if (!rooms.length) return null;
    if (!since) since = Date.now();
    var t = (Date.now() - since) / 1000, rm = Z.robot.target && Z.robot.target(), r = null;
    if (rm) r = rooms.filter(function (x) { return x.name.toLowerCase() === String(rm).toLowerCase(); })[0];
    if (!r) r = rooms[Math.floor(t / 45) % rooms.length];             // a full clean: 45 s per room, then the next
    return lanes(r, t * 22);                                           // ~22 plan units a second
  }
  Z.plan_robotRoom = function () {                                     // the caption: which room it is in now
    var g = Z.floorplan.geometry(), rooms = (g && g.rooms) || [], rm = Z.robot && Z.robot.target && Z.robot.target();
    var live = Z.robotMap && Z.robotMap.state();
    if (live) { var a = live.at, r = rooms.filter(function (x) { return a[0] >= x.x && a[0] <= x.x + x.w && a[1] >= x.y && a[1] <= x.y + x.h; })[0]; return r ? r.name : ''; }
    if (rm) return rm;
    if (!since) since = Date.now();
    return rooms.length ? rooms[Math.floor((Date.now() - since) / 45000) % rooms.length].name : '';
  };

  /** A plan in host. o: {a, tilt, labels, id, pin (pin radius in px), font (room names in px), ring,
   *  v49: only(p) (a page's devices), lowFront, temps (false: none), after(svg, g) (a page's own marks, drawn after each draw)}.
   * Returns {draw, focusOn(key), setRoom(id), spin(), off()}. */
  function mount(host, o) {
    o = o || {};
    var c = { mode: 'plan', order: null, view: { a: o.a != null ? o.a : Plan3D.VIEW_A, tilt: o.tilt || 54 }, focus: null, room: null, vb: null, svg: null, t: 0, spinT: 0, id: o.id || 'tp' + all.length };
    c.draw = function () {
      if (c.busy) { c.later = true; return; }                            // v43: not while it moves (a new drawing would jump)
      var g = Z.floorplan.geometry();
      if (!g || !g.rooms || !g.rooms.length) return;
      var live = Z.robotMap && Z.robotMap.state();
      var svg = c.mode === 'wall'                                          // v42: the room's wall (Wohnung page)
        ? Plan3D.wall(g, { room: c.room, state: stateFn(), focus: c.focus, box: [host.clientWidth, host.clientHeight], lite: !!Z.lite, tint: tint, id: c.id + 'w', temps: temps() })
        : Plan3D.render(g, { calm: !!o.calm, chips: o.chips !== false, view: c.view, vb: c.vb || null, focus: c.focus, room: c.room, state: stateFn(), icon: iconOf, lite: !!Z.lite, tint: tint,
        labels: o.labels !== false, temps: o.temps === false ? null : temps(), id: c.id, trail: live ? live.trail : null, ring: !!o.ring, ambient: !!o.ambient, box: [host.clientWidth, host.clientHeight], pin: o.pin, font: o.font,
        only: o.only || null, lowFront: !!o.lowFront });                   // v49: a page's plan – only its devices, the near walls low
      if (o.after && c.mode === 'plan') o.after(svg, g);                   // v49: what a page draws on top (rooms to clean, zones …)
      if (c.enter) { svg.classList.add(c.enter); c.enter = null; }       // v43: its first look when it comes in (before it is in the page)
      if (c.svg && c.svg.parentNode === host) host.replaceChild(svg, c.svg); else host.appendChild(svg);
      c.svg = svg; c.order = svg.order || null;
    };
    /** v42: 'plan' or 'wall' (the chosen room's wall): the camera tilts up to the wall and back down – or, when lite, a short fade. */
    c.show = function (mode) {
      if (mode === c.mode) return;
      if (c.busy) { clearTimeout(c.animT); c.busy = false; c.later = false; if (c.gone && c.gone.parentNode) c.gone.parentNode.removeChild(c.gone); if (c.svg) c.svg.setAttribute('class', c.svg.getAttribute('class').replace(/ ?p3-(in|out)-\w+| ?p3-wall-up/g, '')); }
      var old = c.svg, g = Z.floorplan.geometry();
      c.mode = mode; c.vb = null; c.focus = null; c.svg = null;
      host.classList.add('p3-stage'); host.classList.toggle('lite', !!Z.lite);
      var inC = mode === 'wall' ? 'p3-in-wall' : 'p3-in-plan', outC = mode === 'wall' ? 'p3-out-plan' : 'p3-out-wall';
      c.enter = old && old.parentNode ? inC : null;
      c.draw();
      var nw = c.svg;
      if (!old || !old.parentNode || !nw) { if (nw) nw.classList.remove(inC); if (old && old.parentNode && old !== nw) old.parentNode.removeChild(old); return; }
      c.busy = true; c.gone = old;
      // v43: the camera dives into the chosen room (the plan grows from that room's floor and fades), the wall rises out of
      // it; back: the wall sinks away, the plan shrinks back from the room. Lite: a short fade.
      var plan = mode === 'wall' ? old : nw, pt = c.room && Plan3D.roomPoint && Plan3D.roomPoint(g, c.view, c.room), vb = plan.viewBox && plan.viewBox.baseVal;
      if (pt && vb && vb.width) {
        var w = host.clientWidth, h = host.clientHeight, s = Math.min(w / vb.width, h / vb.height);
        plan.style.transformOrigin = ((w - vb.width * s) / 2 + (pt[0] - vb.x) * s).toFixed(1) + 'px ' + ((h - vb.height * s) / 2 + (pt[1] - vb.y) * s).toFixed(1) + 'px';
      }
      void nw.getBoundingClientRect();
      requestAnimationFrame(function () {
        if (mode === 'wall') nw.classList.add('p3-wall-up');
        nw.classList.remove(inC); old.classList.add(outC);
      });
      c.animT = setTimeout(function () {
        if (old.parentNode) old.parentNode.removeChild(old);
        nw.classList.remove('p3-wall-up'); c.busy = false; c.gone = null;
        if (c.later) { c.later = false; c.draw(); }                       // what changed while it moved (the chosen device …)
      }, Z.lite ? 200 : 760);
    };
    /** v41: light up a room's floor (the room chosen on the Wohnung page); drawn with the next draw(). */
    c.setRoom = function (id) { c.room = id || null; };
    /** Zoom to a device's room (null: the whole flat) – a few steps, light on the Fire TV. */
    c.focusOn = function (key) {
      key = key || null;
      if (key === c.focus) return;
      if (c.mode === 'wall') { c.focus = key; c.draw(); return; }          // the wall: the chosen one is outlined, nothing moves
      var g = Z.floorplan.geometry(), from = c.vb || Plan3D.wantVB(g, c.view, c.focus);
      c.focus = key;
      var to = Plan3D.wantVB(g, c.view, key), i = 0, N = 6;
      clearTimeout(c.t);
      (function step() {
        i++;
        var e = 1 - Math.pow(1 - i / N, 3);
        c.vb = i >= N ? null : Plan3D.mix(from, to, e);
        c.draw();
        if (i < N) c.t = setTimeout(step, 55);
      })();
    };
    /** v40.4: the screensaver – no turning: the angle that shows the flat best (big, pins apart) in this box, chosen
     * again when the box changes (bigger while the robot cleans). Redrawn each second only while the robot moves. */
    c.spin = function () {
      var aspectWas = 0;
      function look() {
        var g = Z.floorplan.geometry(), w = host.clientWidth, h = host.clientHeight;
        if (!g || !g.rooms || !g.rooms.length || !w || !h) return;
        var asp = Math.round(w / h * 20) / 20;
        if (asp === aspectWas) return;
        aspectWas = asp;
        var st = stateFn(), places = g.places.filter(function (p) { return st(p); }).map(function (p) { return Plan3D.posOf(p); });
        c.view.a = Plan3D.bestAngle(g, c.view.tilt, places, asp, Plan3D.VIEW_A);   // from the couch's side
      }
      look(); c.draw();
      c.relook = function () { aspectWas = 0; look(); c.draw(); };      // another look: its best angle
      c.spinT = setInterval(function () {
        if (document.hidden) return;
        var was = aspectWas; look();
        if (aspectWas !== was || (Z.robot && (Z.robot.status().cleaning || (Z.robotMap && Z.robotMap.state())))) c.draw();
      }, 1000);
    };
    c.off = function () { clearTimeout(c.t); clearInterval(c.spinT); if (c.svg && c.svg.parentNode) c.svg.parentNode.removeChild(c.svg); all.splice(all.indexOf(c), 1); };
    all.push(c);
    c.draw();
    return c;
  }

  // the Start card: the same plan, small; OK opens the Wohnung page
  var pc = document.getElementById('planCard'), card = null;
  if (pc && !Z.isOverlay) {
    pc.innerHTML = '<span class="plan-head"><span class="plan-title">' + (window.icon ? icon('plan') : '') + 'Wohnung</span><span class="plan-sub"></span></span><span class="p3-box"></span>';
    pc.addEventListener('click', function () { Z.showPage('licht', true); });
    card = mount(pc.querySelector('.p3-box'), { id: 'tpc', pin: 15, font: 10, calm: true, chips: false });   // v42: calm, true scale (v43: no icon markers – they crowd the small card)
  }
  function sub() {
    var s = pc && pc.querySelector('.plan-sub');
    if (!s) return;
    var n = Z.lightsOnCount ? Z.lightsOnCount() : 0;
    s.textContent = n > 0 ? n + (n === 1 ? ' Licht an' : ' Lichter an') : 'alles aus';
  }
  sub();
  [1500, 4000].forEach(function (ms) { setTimeout(function () { if (card) card.draw(); sub(); }, ms); });   // once the lights are known
  Z.hooks.page.push(function (name) { if (name === 'start' && card) { card.draw(); sub(); } });
  setInterval(function () {
    if (document.hidden || (Z.away && Z.away())) return;
    var p0 = document.getElementById('pageStart');
    if (card && p0 && !p0.hidden && !pc.hidden) { card.draw(); sub(); }
  }, 4000);

  Z.plan = {
    mount: mount,
    /** v41: the look of every plan (TV and phone): 'linie', 'glas' or 'karte'. No argument: the current one. */
    look: function (name) {
      if (name && name !== Plan3D.look()) {
        Plan3D.look(name); Z.save('planLook', Plan3D.look());
        all.forEach(function (c) { c.vb = null; if (c.relook) c.relook(); else c.draw(); });
        if (Z.phoneSnap) Z.phoneSnap();                                  // the phone follows
      }
      return Plan3D.look();
    },
    /** v41: how devices are shown on every plan: 'echt' (as they are) or 'symbole' (round pins). */
    devices: function (name) {
      if (name && name !== Plan3D.devices()) {
        Plan3D.devices(name); Z.save('planDevices', Plan3D.devices());
        all.forEach(function (c) { c.draw(); });
        if (Z.phoneSnap) Z.phoneSnap();
      }
      return Plan3D.devices();
    },
    /** The cover's colour for every plan (null: the usual blue). */
    tint: function (rgb) { var t = rgb ? rgb.join(',') : null; if (t === (tint ? tint.join(',') : null)) return; tint = rgb || null; all.forEach(function (c) { c.draw(); }); },
    /** The screensaver's plan: returns a function that takes it away. */
    spin: function (host) { var c = mount(host, { labels: false, id: 'tps', ring: true, ambient: true, calm: true, chips: false, pin: 14 }); c.spin(); return c.off; }
  };
})();
