/* TV2K v40 – the one floor plan (plan3d.js, the same drawing as on the phone) on the TV: the Wohnung page, the Start
 * card and the screensaver. Data from floorplan.js (rooms, walls, which light sits where, what music devices do) and
 * Z.lights; drawn without the soft blur (cheaper on the Fire TV). A chosen device is zoomed in on, like on the phone. */
(function () {
  'use strict';
  if (!window.Plan3D || !Z.floorplan || !Z.floorplan.geometry) return;

  var all = [], tint = null;
  function iconOf(n) { return (window.ICONS && (ICONS[n] || ICONS.bulb)) || ''; }
  /** What each place shows now: lights from Z.lights, the rest from the plan's own state (floorplan.devices). */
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
      return d ? { on: !!d.on, color: d.color || '#9cc0ff', off: !!d.off, name: d.label } : { on: false, color: '#9cc0ff', name: p.label };
    };
  }

  /** A plan in host. o: {a, tilt, labels, id}. Returns {draw, focusOn(key), spin(still), off()}. */
  function mount(host, o) {
    o = o || {};
    var c = { view: { a: o.a != null ? o.a : 32, tilt: o.tilt || 54 }, focus: null, vb: null, svg: null, t: 0, spinT: 0, id: o.id || 'tp' + all.length };
    c.draw = function () {
      var g = Z.floorplan.geometry();
      if (!g || !g.rooms || !g.rooms.length) return;
      var svg = Plan3D.render(g, { view: c.view, vb: c.vb || null, focus: c.focus, state: stateFn(), icon: iconOf, lite: true, tint: tint, labels: o.labels !== false, id: c.id });
      if (c.svg && c.svg.parentNode === host) host.replaceChild(svg, c.svg); else host.appendChild(svg);
      c.svg = svg;
    };
    /** Zoom to a device (null: the whole flat) – a few steps, light on the Fire TV. */
    c.focusOn = function (key) {
      key = key || null;
      if (key === c.focus) return;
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
    /** Turns slowly (one turn in 4 minutes) – the screensaver; still = just one picture. */
    c.spin = function (still) {
      c.draw();
      if (still) return;
      var last = Date.now();
      c.spinT = setInterval(function () {
        if (document.hidden) { last = Date.now(); return; }
        var now = Date.now();
        c.view.a = (c.view.a + (now - last) * .0015) % 360; last = now;
        c.draw();
      }, 250);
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
    card = mount(pc.querySelector('.p3-box'), { labels: false, id: 'tpc' });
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
    /** The cover's colour for every plan (null: the usual blue). */
    tint: function (rgb) { var t = rgb ? rgb.join(',') : null; if (t === (tint ? tint.join(',') : null)) return; tint = rgb || null; all.forEach(function (c) { c.draw(); }); },
    /** The screensaver's plan: returns a function that takes it away. */
    spin: function (host, still) { var c = mount(host, { labels: false, id: 'tps' }); c.spin(still); return c.off; }
  };
})();
