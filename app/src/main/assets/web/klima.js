/* v50: the Luft & Temperatur page (TV) – the plan with the radiators and the purifier only (furniture faint, the near walls low),
 * the room temperatures on it; right: outside, "Lüften", every room with its radiators, the purifier.
 * OK on a room: its target (−/+), Boost, off (frost protection), its radiators. OK on the purifier: PM2.5, modes, timer, filter.
 * Data and actions: Z.heating, Z.purifier, Z.floorplan (geometry, roomTemps), Z.weatherNow, Z.houseMode / Z.homekit.mode – all unchanged. */
(function () {
  if (!window.Z || Z.isOverlay) return;
  var sec = document.getElementById('pageKlima');
  if (!sec || !Z.plan) return;
  var ROOMS = [['living', 'Wohnzimmer'], ['bed', 'Schlafzimmer'], ['bath', 'Bad'], ['kitchen', 'Küche'], ['hall', 'Flur']];
  var TIMERS = [[0, 'Aus'], [60, '1 Std'], [120, '2 Std'], [240, '4 Std'], [480, '8 Std']];
  var ic = function (n) { return window.icon ? icon(n) : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (t) { return t == null ? '–' : (Math.round(t * 10) / 10).toFixed(1).replace('.', ','); };
  sec.innerHTML = '<div class="pg-split"><div class="pg-mapcol"><div class="pg-maphead"><span class="pg-title">Luft &amp; Temperatur</span><span class="pg-sub">Heizkörper, Räume, Luft</span></div>' +
    '<div class="pg-map" id="kpMap"><div class="pg-hint">OK auf einem Raum: Temperatur · auf dem Luftreiniger: Luft</div></div></div><div class="pg-side" id="kpSide"></div></div>';
  var side = document.getElementById('kpSide'), map = null, sig = '', view = null;   // view: null (all) · 'room:<id>' · 'air'

  function plan() {
    if (!map) map = Z.plan.mount(document.getElementById('kpMap'), { id: 'tpk', calm: true, chips: true, lowFront: true,
      only: function (p) { return p.kind === 'radiator' || p.kind === 'purifier'; } });
    return map;
  }
  /** the rooms with radiators: their thermostats, and radiators still without one */
  function rooms() {
    var g = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : { places: [] };
    return ROOMS.map(function (r) {
      var rads = g.places.filter(function (p) { return p.kind === 'radiator' && p.room === r[0]; }).map(function (p) {
        return { p: p, d: p.heat && Z.heating ? Z.heating.get(p.heat) : null };
      });
      if (!rads.length) return null;
      var ths = rads.filter(function (x) { return x.d; }).map(function (x) { return x.d; });
      var on = ths.filter(function (d) { return !d.offline; });
      return { id: r[0], n: r[1], rads: rads, ths: ths, temp: on.length ? on[0].temp : null, target: on.length ? on[0].target : null,
        heating: on.some(function (d) { return d.heating && !d.off; }), off: on.length > 0 && on.every(function (d) { return d.off; }),
        boost: on.some(function (d) { return d.boost; }), low: on.some(function (d) { return d.low; }), offline: ths.length > 0 && !on.length };
    }).filter(Boolean);
  }
  function radText(x) {
    if (!x.d) return x.p.note || 'noch ohne Thermostat';
    var d = x.d;
    if (d.offline) return 'nicht erreichbar';
    return (d.off ? 'aus · Frostschutz' : 'Ziel ' + fmt(d.target) + '°' + (d.boost ? ' · Boost' : d.heating ? ' · heizt' : '')) + (d.battery != null ? ' · Batterie ' + d.battery + ' %' : '') + (d.low ? ' · bald wechseln' : '');
  }
  function roomText(r) {
    if (!r.ths.length) return r.rads[0].p.note || 'kein Thermostat';
    if (r.offline) return 'nicht erreichbar';
    var pend = r.rads.filter(function (x) { return !x.d; });
    return (r.off ? 'aus · Frostschutz' : r.boost ? 'Boost' : r.heating ? 'heizt auf ' + fmt(r.target) + '°' : 'Ziel ' + fmt(r.target) + '°') +
      (r.rads.length > 1 ? ' · ' + r.rads.length + ' Heizkörper' : '') + (pend.length ? ' · ' + pend.map(function (x) { return (x.p.label || 'Heizkörper').replace(/^Heizung /, '') + ': kommt noch'; }).join(', ') : '') +
      (r.low ? ' · Batterie schwach' : '');
  }
  function pur() { return Z.purifier && Z.purifier.list ? Z.purifier.list()[0] || null : null; }
  function back(label) { return '<div class="pg-head" style="margin-bottom:.5rem"><button class="pg-btn focusable" data-key="klima:back">' + ic('left') + esc(label) + '</button></div>'; }

  function outside() {
    var w = Z.weatherNow ? Z.weatherNow() : null, air = Z.houseMode && Z.homekit ? Z.houseMode('air') : null;
    return '<div class="pg-card" style="padding:.7rem .9rem"><div class="pg-head"><span class="pg-row" style="padding:0;flex:1;min-width:0"><span class="ib">' + ic(w ? w.icon : 'cloud') + '</span>' +
      '<span class="tx"><span class="n" style="display:block">' + (w ? 'Draußen ' + w.temp + ' °C · ' + esc(w.text) : 'Draußen') + '</span><span class="s" style="display:block">' + (w ? 'heute ' + w.hi + '° / ' + w.lo + '°' : 'kein Wetter') + '</span></span></span>' +
      (air != null ? '<button class="pg-btn focusable' + (air ? ' on' : '') + '" data-key="klima:air-mode">' + ic('wind') + (air ? 'Lüften an' : 'Lüften') + '</button>' : '') +
      '<button class="pg-btn icon focusable" data-key="klima:set" aria-label="Einstellungen">' + ic('settings') + '</button></div>' +
      (air ? '<div class="pg-note" style="margin-top:.4rem">Apple Home meldet: bitte lüften (Luftfeuchte hoch).</div>' : '') + '</div>';
  }
  function purCard(p) {
    if (!p) return '<div class="pg-card flat"><div class="pg-note">Kein Luftreiniger – anmelden am Handy: Einstellungen → Geräte &amp; Konten.</div></div>';
    var pm = p.pm && p.pm.pm25 != null ? p.pm.pm25 : null, q = String(p.air || '').split(' · ')[0];
    return '<div class="pg-card flat" style="padding:.5rem .6rem"><button class="pg-row focusable' + (p.on ? ' on' : '') + (p.offline ? ' off' : '') + '" data-key="klima:air" data-room="living">' +
      '<span class="ib" style="' + (p.on ? 'background:rgba(127,216,232,.2);color:#7fd8e8' : '') + '">' + ic('wind') + '</span><span class="tx"><span class="n" style="display:block">' + esc(p.name) + ' · ' + (p.offline ? 'nicht erreichbar' : p.on ? esc(p.mode || 'an') : 'aus') + '</span>' +
      '<span class="s" style="display:block">' + esc(p.sku || '') + (p.filter != null ? ' · Filter ' + p.filter + ' %' : '') + '</span></span>' +
      (pm != null ? '<span style="text-align:right"><span style="display:block;font-size:1.05rem">' + pm + ' <span style="font-size:.66rem;color:var(--c3)">µg/m³</span></span><span style="display:block;font-size:.64rem;color:#7fe3c4">PM2.5 · ' + esc(q) + '</span></span>' : '') + '</button>' +
      (p.offline ? '' : '<div class="pg-chips" style="margin:.45rem .2rem .1rem">' + (p.choices || []).map(function (c, i) {
        return '<button class="pg-chip focusable' + (p.on && c.active ? ' on' : '') + '" data-key="klima:mode:' + i + '">' + esc(c.label.replace('Schlafmodus', 'Schlaf').replace('Stufe ', '')) + '</button>';
      }).join('') + '</div>') + '</div>';
  }
  function mainView() {
    return outside() + '<div class="pg-card flat pg-list" style="flex:none;max-height:none">' + rooms().map(function (r) {
      return '<button class="pg-row focusable' + (r.ths.length ? '' : ' off') + '" data-key="klima:room:' + r.id + '" data-room="' + r.id + '">' +
        '<span class="ib" style="' + (r.heating ? 'background:rgba(241,141,116,.22);color:var(--coral)' : '') + '">' + ic(r.heating || r.boost ? 'flame' : 'thermometer') + '</span>' +
        '<span class="tx"><span class="n" style="display:block">' + r.n + '</span><span class="s" style="display:block">' + esc(roomText(r)) + '</span></span>' +
        '<span class="pg-val">' + (r.temp != null ? fmt(r.temp) + '°' : '–') + '</span></button>';
    }).join('') + '</div>' + purCard(pur());
  }
  function roomView(id) {
    var r = rooms().filter(function (x) { return x.id === id; })[0];
    if (!r) { view = null; return mainView(); }
    var can = r.ths.length && !r.offline;
    return '<div class="pg-card">' + back('Alle Räume') +
      '<div class="pg-head" style="align-items:flex-end"><span class="tx"><span class="pg-sec" style="margin:0 0 .3rem">' + r.n + ' · jetzt</span><span class="pg-big">' + fmt(r.temp) + '<small>°C</small></span>' +
      '<span class="pg-note" style="display:block;margin-top:.3rem">' + esc(roomText(r)) + '</span></span>' +
      (can ? '<span><span class="pg-sec" style="margin:0 0 .4rem;justify-content:flex-end">Ziel</span><span class="pg-step"><button class="pg-rb focusable" data-key="klima:minus">' + ic('minus') + '</button>' +
        '<span class="val">' + (r.off ? 'aus' : fmt(r.target) + '°') + '</span><button class="pg-rb focusable" data-key="klima:plus">' + ic('plus') + '</button></span></span>' : '') + '</div>' +
      (can ? '<div class="pg-chips" style="margin-top:.8rem"><button class="pg-btn focusable' + (r.boost ? ' on' : '') + '" data-key="klima:boost">' + ic('flame') + (r.boost ? 'Boost beenden' : 'Boost') + '</button>' +
        '<button class="pg-btn focusable" data-key="klima:frost">' + ic('power') + (r.off ? 'Wieder heizen' : 'Aus · Frostschutz') + '</button>' +
        (Z.heating.cfg ? '<button class="pg-btn focusable" data-key="klima:comfort">Komfort ' + fmt(Z.heating.cfg().comfort) + '°</button><button class="pg-btn focusable" data-key="klima:eco">Eco ' + fmt(Z.heating.cfg().eco) + '°</button>' : '') +   // v50.1
        '</div>' : '') + '</div>' +
      '<div class="pg-card flat pg-list"><div class="pg-sec">Heizkörper</div>' + r.rads.map(function (x) {
        return '<div class="pg-row' + (x.d && !x.d.offline ? '' : ' off') + '"><span class="ib">' + ic('thermometer') + '</span><span class="tx"><span class="n" style="display:block">' + esc(x.p.label || 'Heizung') + '</span>' +
          '<span class="s" style="display:block">' + esc(radText(x)) + '</span></span></div>';
      }).join('') + (can ? '<div class="pg-note" style="margin:.5rem .6rem 0">Der Zeitplan aus der Kasa-App läuft weiter: seine nächste Regel stellt die Temperatur wieder um.</div>' : '') + '</div>';
  }
  function airView() {
    var p = pur();
    if (!p) { view = null; return mainView(); }
    var pm = p.pm || {}, q = String(p.air || '').split(' · ')[0], hm = function (t) { var d = new Date(t); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); };
    return '<div class="pg-card">' + back('Luft & Temperatur') +
      '<div class="pg-head" style="align-items:flex-end"><span class="tx"><span class="pg-sec" style="margin:0 0 .3rem">PM2.5 · ' + esc(p.name) + '</span><span class="pg-big">' + (pm.pm25 != null ? pm.pm25 : '–') + '<small>µg/m³</small></span></span>' +
      '<span style="padding-bottom:.3rem;text-align:right">' + (q ? '<span class="pg-tag good">' + esc(q) + '</span>' : '') + '<span class="pg-note" style="display:block;margin-top:.3rem">' + (pm.pm1 != null ? 'PM1 ' + pm.pm1 + ' · ' : '') + (pm.pm10 != null ? 'PM10 ' + pm.pm10 : '') + '</span></span>' +
      '<button class="pg-btn focusable' + (p.on ? ' on' : '') + '" data-key="klima:power" style="margin-left:.8rem">' + ic('power') + (p.on ? 'Ausschalten' : 'Einschalten') + '</button></div></div>' +
      '<div class="pg-card flat"><div class="pg-sec">Modus</div><div class="pg-chips">' + (p.choices || []).map(function (c, i) {
        return '<button class="pg-chip focusable' + (p.on && c.active ? ' on' : '') + '" data-key="klima:mode:' + i + '">' + esc(c.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="pg-sec" style="margin-top:.9rem">Timer · aus nach <span style="margin-left:auto;letter-spacing:.04rem;text-transform:none">' + (p.timer ? 'aus um ' + hm(p.timer.at) : '') + '</span></div><div class="pg-chips">' + TIMERS.map(function (t) {
        return '<button class="pg-chip focusable' + ((!p.timer && !t[0]) ? ' on' : '') + '" data-key="klima:timer:' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      (p.display != null || p.childLock != null ? '<div class="pg-sec" style="margin-top:.9rem">Am Gerät</div><div class="pg-chips">' +   // v50.1
        (p.display != null ? '<button class="pg-chip focusable' + (p.display ? ' on' : '') + '" data-key="klima:display">Anzeige ' + (p.display ? 'an' : 'aus') + '</button>' : '') +
        (p.childLock != null ? '<button class="pg-chip focusable' + (p.childLock ? ' on' : '') + '" data-key="klima:lock">Kindersicherung ' + (p.childLock ? 'an' : 'aus') + '</button>' : '') + '</div>' : '') +
      (p.filter != null ? '<div class="pg-sec" style="margin-top:.9rem">Filter <span style="margin-left:auto;letter-spacing:.04rem;text-transform:none">noch ' + p.filter + ' %' + (p.filter <= 10 ? ' – bald wechseln' : '') + '</span></div>' +
        '<div class="pg-bar"><i style="width:' + p.filter + '%"></i></div>' : '') + '</div>';
  }
  function render(force) {
    var s2 = JSON.stringify([view, Z.heating ? Z.heating.list() : [], pur(), Z.weatherNow ? Z.weatherNow() : null, Z.houseMode ? Z.houseMode('air') : null]);
    if (s2 === sig && !force) return;
    sig = s2;
    Z.keepFocus(function () { side.innerHTML = view === 'air' ? airView() : view && view.indexOf('room:') === 0 ? roomView(view.slice(5)) : mainView(); });
    if (map) {
      var r = view === 'air' ? 'living' : view && view.indexOf('room:') === 0 ? view.slice(5) : map.room;
      if (r !== map.room) map.setRoom(r);
      map.draw();
    }
  }
  function go(v, focusKey) {
    view = v;
    render(true);
    var f = side.querySelector(focusKey ? '[data-key="' + focusKey + '"]' : '.focusable');
    if (f) f.focus({ preventScroll: true });
  }
  function each(fn) { var id = view && view.indexOf('room:') === 0 ? view.slice(5) : null, r = rooms().filter(function (x) { return x.id === id; })[0]; if (r) r.ths.forEach(function (d) { if (!d.offline) fn(d); }); }

  side.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-key]');
    if (!b) return;
    var k = b.dataset.key, p = pur(), was = view;
    if (k === 'klima:back') return go(null, was === 'air' ? 'klima:air' : 'klima:' + was);
    if (k.indexOf('klima:room:') === 0) return go('room:' + k.slice(11));
    if (k === 'klima:air') return go('air');
    if (k === 'klima:minus' || k === 'klima:plus') each(function (d) { Z.heating.step(d.id, k === 'klima:plus' ? 1 : -1); });
    else if (k === 'klima:boost') each(function (d) { Z.heating.boost(d.id); });
    else if (k === 'klima:frost') { var all = []; each(function (d) { all.push(d); }); var off = all.length && all.every(function (d) { return d.off; }); all.forEach(function (d) { Z.heating.frost(d.id, !off); }); }
    else if (k === 'klima:air-mode' && Z.homekit) Z.homekit.mode('air', !Z.houseMode('air'));
    else if (k === 'klima:power' && p) Z.purifier.power(p.id, !p.on);
    else if (k.indexOf('klima:mode:') === 0 && p) { var c = (p.choices || [])[+k.slice(11)]; if (c) Z.purifier.set(p.id, c.work, c.value); }
    else if (k.indexOf('klima:timer:') === 0 && p) Z.purifier.timer(p.id, +k.slice(12));
    else if (k === 'klima:comfort') each(function (d) { Z.heating.comfort(d.id); });               // v50.1
    else if (k === 'klima:eco') each(function (d) { Z.heating.eco(d.id); });
    else if (k === 'klima:display' && p && Z.purifier.display) Z.purifier.display(p.id, !p.display);
    else if (k === 'klima:lock' && p && Z.purifier.childLock) Z.purifier.childLock(p.id, !p.childLock);
    else if (k === 'klima:set') {
      Z.options('Luft & Temperatur', [
        { label: 'Thermostate neu lesen', icon: 'refresh', run: function () { if (Z.heating) Z.heating.refresh(); } },
        { label: 'Heizung testen', icon: 'thermometer', run: function () { if (Z.heating) Z.heating.test().then(function (s) { Z.toast(s[s.length - 1] || ''); }); } },
        { label: 'Luftreiniger neu lesen', icon: 'wind', run: function () { var q = pur(); if (q) Z.purifier.refresh(q.id); } },
        // v50.1: the settings – shared by all TVs
        { label: 'Komfort ' + cf('comfort') + ' · Eco ' + cf('eco') + ' · Boost ' + cf('boostC') + ' für ' + (Z.heating.cfg ? Z.heating.cfg().boostMin : 30) + ' Min', icon: 'thermometer', run: function () { setMenu(); } },
        { label: 'Luftreiniger startet in: ' + startLabel(), icon: 'wind', run: function () { startMenu(); } },
        { label: 'Anmeldungen: am Handy · Einstellungen → Geräte & Konten', icon: 'info', run: function () { } }
      ]);
      return;
    }
    setTimeout(function () { render(true); }, 300);
  });
  // v50.1: the settings menus (values by steps – the TV has no keyboard)
  function cf(k) { return Z.heating && Z.heating.cfg ? fmt(Z.heating.cfg()[k]) + '°' : '–'; }
  function setMenu(at) {
    if (!Z.heating || !Z.heating.cfg) return;
    var c = Z.heating.cfg(), n = 0, row = function (k, label, d, unit) {
      var i0 = n; n += 2;
      return [{ label: label + ' ' + (unit ? c[k] + unit : fmt(c[k]) + '°') + ' · weniger', icon: 'minus', keepOpen: true, run: function () { var o = {}; o[k] = c[k] - d; Z.heating.setCfg(o); setTimeout(function () { setMenu(i0); }, 60); } },
        { label: label + ' · mehr', icon: 'plus', keepOpen: true, run: function () { var o = {}; o[k] = c[k] + d; Z.heating.setCfg(o); setTimeout(function () { setMenu(i0 + 1); }, 60); } }];
    };
    var gear = side.querySelector('[data-key="klima:set"]'); if (gear) gear.focus({ preventScroll: true });   // Back returns here, not to a menu line
    Z.options('Heizung · Einstellungen', [].concat(row('comfort', 'Komfort', .5), row('eco', 'Eco', .5), row('boostC', 'Boost', .5), row('boostMin', 'Boost-Dauer', 10, ' Min')));
    var f = at != null && document.querySelector('#optionsList [data-key="opt:' + at + '"]');
    if (f) f.focus({ preventScroll: true });
  }
  function startLabel() { var m = Z.purifier && Z.purifier.startModes ? Z.purifier.startModes() : [], p = pur(), cur = p ? p.start : -1; var x = m.filter(function (y) { return y.i === cur; })[0]; return x ? x.label : 'Wie zuletzt'; }
  function startMenu() {
    if (!Z.purifier || !Z.purifier.startModes) return;
    var p = pur(), gear = side.querySelector('[data-key="klima:set"]'); if (gear) gear.focus({ preventScroll: true });
    Z.options('Luftreiniger startet in', Z.purifier.startModes().map(function (m) { return { label: m.label + (p && p.start === m.i ? ' ✓' : ''), icon: 'wind', run: function () { Z.purifier.setStart(m.i); sig = ''; } }; }));
  }
  side.addEventListener('focusin', function (e) {                         // the focused room lights up in the plan
    if (view) return;
    var b = e.target.closest && e.target.closest('[data-room]'), r = b ? b.dataset.room || null : null;
    if (map && map.room !== r) { map.setRoom(r); map.draw(); }
  });
  Z.hooks.page.push(function (name) { if (name === 'klima') { plan(); view = null; render(true); } });
  setInterval(function () { if (!sec.hidden && !document.hidden) render(); }, 3000);
})();
