/* v49: the Licht page (TV) – the plan with the lights only (furniture faint behind them), and every light by room.
 * OK on a light: on/off · hold OK or ☰: its sheet (brightness, colour, white, scenes, timer) · moods · all on/off.
 * Data and actions: Z.lights, Z.lightsAll, Z.openSheet (unchanged). The page id is 'lampen' ('licht' is the Wohnung page). */
(function () {
  if (!window.Z || Z.isOverlay) return;
  var sec = document.getElementById('pageLampen');
  if (!sec || !Z.plan) return;
  var ROOMS = [['living', 'Wohnzimmer'], ['kitchen', 'Küche'], ['bed', 'Schlafzimmer'], ['hall', 'Flur'], ['bath', 'Bad']];
  var ic = function (n) { return window.icon ? icon(n) : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  sec.innerHTML = '<div class="pg-split"><div class="pg-mapcol"><div class="pg-maphead"><span class="pg-title">Licht</span><span class="pg-sub" id="lpSub"></span></div>' +
    '<div class="pg-map" id="lpMap"><div class="pg-hint">OK: an/aus · OK halten + ▲▼: dimmen · ☰: Farbe, Szenen</div></div></div><div class="pg-side" id="lpSide"></div></div>';
  var side = document.getElementById('lpSide'), map = null, sig = '';

  function plan() {
    if (!map) map = Z.plan.mount(document.getElementById('lpMap'), { id: 'tpl', calm: true, chips: true, temps: false, lowFront: true,
      only: function (p) { return p.mode === 'licht'; } });
    return map;
  }
  /** each light with its room (from the plan's places) */
  function lights() {
    var g = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null, roomOf = {};
    (g && g.places || []).forEach(function (p) { if (p.mode === 'licht' && p.light) roomOf[p.light] = p.room; });
    return (Z.lights ? Z.lights.list() : []).map(function (l) { return { l: l, room: l.room != null ? l.room : roomOf[l.id] || '' }; });   // v49.3: its own room first
  }
  function roomName(id) { var r = Z.lights.rooms ? Z.lights.rooms().filter(function (x) { return x.id === id; })[0] : null; return r ? r.name : ''; }
  function state(l) {
    if (l.offline) return l.ble ? 'nicht erreichbar · Bluetooth, nur am eigenen Fernseher' : 'nicht erreichbar';
    var last = Z.lights.homeLast ? Z.lights.homeLast(l.id) : null;                // v49.3: what Home did last, today
    return (l.on ? 'an' + (l.b != null ? ' · ' + l.b + ' %' : '') : 'aus') + (l.ble ? ' · Bluetooth' : '') + (last && Date.now() - last.t < 12 * 36e5 ? ' · ' + last.text : '');
  }
  function row(x) {
    var l = x.l, on = l.on && !l.offline;
    return '<button class="pg-row focusable' + (on ? ' on' : '') + (l.offline ? ' off' : '') + '" data-key="lampe:' + esc(l.id) + '" data-hold="1" data-room="' + x.room + '">' +
      '<span class="ib"' + (on ? ' style="background:' + l.color + '44;box-shadow:0 0 .9rem ' + l.color + '55"' : '') + '>' + ic(l.icon || 'bulb') + '</span>' +
      '<span class="tx"><span class="n" style="display:block">' + esc(l.name) + '</span><span class="s" style="display:block">' + state(l) + '</span></span>' +
      (l.offline ? '' : '<span class="pg-tg' + (on ? ' on' : '') + '"></span>') + '</button>';
  }
  function render() {
    var all = lights(), n = all.filter(function (x) { return x.l.on && !x.l.offline; }).length, off = all.filter(function (x) { return x.l.offline; }).length;
    var moods = Z.lights && Z.lights.moods ? Z.lights.moods().filter(function (m) { return m.id !== 'aus'; }) : [];
    var rules = Z.lights.homeRules ? Z.lights.homeRules('') : [];          // v49.3: Apple Home is where schedules live – shown, not changed here
    var s2 = JSON.stringify([all, moods, rules]);
    if (s2 === sig) return;
    sig = s2;
    document.getElementById('lpSub').textContent = 'nur die Lampen' + (all.length ? ' · ' + all.length : '');
    var groups = ROOMS.concat([['', 'Ohne Raum']]).map(function (r) { return { id: r[0], n: r[1], list: all.filter(function (x) { return x.room === r[0]; }) }; }).filter(function (g) { return g.list.length; });
    Z.keepFocus(function () {
      side.innerHTML = '<div class="pg-card"><div class="pg-head"><span class="tx"><span class="pg-count" style="display:block">' + (n ? n + (n === 1 ? ' Licht an' : ' Lichter an') : 'Alles aus') + '</span>' +
        '<span class="pg-note">' + (off ? off + ' nicht erreichbar' : 'alle erreichbar') + '</span></span>' +
        '<button class="pg-btn focusable" data-key="lampen:aus">' + ic('power') + 'Alle aus</button><button class="pg-btn focusable" data-key="lampen:an">Alle an</button>' +
        '<button class="pg-btn icon focusable" data-key="lampen:set" aria-label="Einstellungen">' + ic('settings') + '</button></div>' +
        (moods.length ? '<div class="pg-sec" style="margin-top:.8rem">Stimmungen</div><div class="pg-chips">' + moods.map(function (m) {
          return '<button class="pg-chip focusable' + (m.active ? ' on' : '') + '" data-key="stimmung:' + esc(m.id) + '">' + ic(m.icon) + esc(m.name) + '</button>';
        }).join('') + '</div>' : '') +
        '<div class="pg-sec" style="margin-top:.8rem">Zeitpläne · Apple Home</div><div class="pg-note">' + esc(Z.lights.homeNote ? Z.lights.homeNote() : '') +
        (rules.length ? '<br>' + rules.map(function (r) { return esc(r.text); }).join('<br>') : '') + '</div></div>' +
        '<div class="pg-card flat pg-list">' + (groups.length ? groups.map(function (g) {
          var any = g.list.some(function (x) { return x.l.on && !x.l.offline; }), can = g.list.filter(function (x) { return !x.l.offline; }).length > 1;
          return '<div class="pg-grp">' + g.n + (can && g.id ? '<button class="pg-mini focusable" data-key="raum:' + g.id + '">' + (any ? 'Raum aus' : 'Raum an') + '</button>' : '') + '</div>' + g.list.map(row).join('');
        }).join('') : '<div class="pg-note" style="padding:1rem">Noch keine Lampen – einrichten am Handy unter Licht.</div>') + '</div>';
    });
    if (map) map.draw();
  }

  side.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-key]');
    if (!b) return;
    var k = b.dataset.key, id = k.slice(k.indexOf(':') + 1);
    if (k.indexOf('lampe:') === 0) Z.lights.toggle(id);
    else if (k === 'lampen:aus' || k === 'lampen:an') Z.lightsAll(k === 'lampen:an');
    else if (k.indexOf('stimmung:') === 0) Z.lights.applyMood(id);
    else if (k.indexOf('raum:') === 0) {
      var here = lights().filter(function (x) { return x.room === id && !x.l.offline; }), any = here.some(function (x) { return x.l.on; });
      here.forEach(function (x) { if (!!x.l.on === any) Z.lights.toggle(x.l.id); });
    } else if (k === 'lampen:set') {
      Z.options('Licht', [
        { label: 'Stimmungen bearbeiten', icon: 'sparkles', run: function () { var m = document.getElementById('moodEdit'); if (m) m.click(); } },
        { label: 'Lampen im Plan: Wohnung', icon: 'plan', run: function () { Z.showPage('licht', true); } }
      ]);
      return;
    }
    setTimeout(function () { sig = ''; render(); }, 400);
  });
  side.addEventListener('hold', function (e) {                           // v50.8: hold OK on a light: dim with ▲▼, as everywhere (☰: its sheet)
    var b = e.target.closest && e.target.closest('[data-key^="lampe:"]');
    if (!b) return;
    var id = b.dataset.key.slice(6), l = (Z.lights ? Z.lights.list() : []).filter(function (x) { return x.id === id; })[0];
    if (!l || l.offline) { if (l) Z.toast(l.name + ' ist nicht erreichbar'); return; }
    if (!l.on) Z.lights.toggle(id);
    b.classList.add('dimming');
    Z.toast('▲▼ heller / dunkler · OK oder Zurück: fertig');
    Z.state.capture = function (k) {
      if (k === 'up' || k === 'down') { Z.lights.dim(id, k === 'up' ? 1 : -1); setTimeout(function () { sig = ''; render(); var r = side.querySelector('[data-key="lampe:' + id + '"]'); if (r) r.classList.add('dimming'); }, 120); return true; }
      Z.state.capture = null; b.classList.remove('dimming'); sig = ''; setTimeout(render, 300);
      return k === 'enter' || k === 'back';
    };
  }, true);
  side.addEventListener('focusin', function (e) {                         // v50.8: coming down from the bar – straight to the first light, not the moods
    var from = e.relatedTarget;
    if (from && from.closest && from.closest('.nav, .shell') && !e.target.closest('.pg-list')) {
      var first = side.querySelector('.pg-list [data-key^="lampe:"]');
      if (first && first !== e.target) { setTimeout(function () { first.focus({ preventScroll: true }); }, 0); return; }
    }
  });
  side.addEventListener('focusin', function (e) {                         // the chosen light's room lights up in the plan
    var b = e.target.closest && e.target.closest('[data-room]'), r = b ? b.dataset.room || null : null;
    var lst = e.target.closest && e.target.closest('.pg-list');
    if (lst) {                                                              // keep the focused row in view (the list scrolls, the page does not)
      var rb = e.target.getBoundingClientRect(), rl = lst.getBoundingClientRect();
      if (rb.top < rl.top + 8) lst.scrollTop -= rl.top + 30 - rb.top; else if (rb.bottom > rl.bottom - 8) lst.scrollTop += rb.bottom - rl.bottom + 30;
    }
    if (map && map.room !== r) { map.setRoom(r); map.draw(); }
  });
  Z.hooks.menu.push(function (a) {                                        // ☰ on a light: what it can do
    var k = a && a.dataset ? a.dataset.key || '' : '';
    if (k.indexOf('lampe:') !== 0) return null;
    var id = k.slice(6), l = (Z.lights ? Z.lights.list() : []).filter(function (x) { return x.id === id; })[0];
    if (!l) return null;
    var items = [{ label: 'Helligkeit, Farbe & Szenen', icon: 'sliders', run: function () { Z.openSheet(id); } }];
    if (!l.offline) items.push({ label: l.on ? 'Ausschalten' : 'Einschalten', icon: 'power', run: function () { Z.lights.toggle(id); setTimeout(function () { sig = ''; render(); }, 400); } });
    // v49.3: its settings – room, Apple Home; the name is typed on the phone (no keyboard on the TV)
    if (Z.lights.setRoom) items.push({ label: 'Raum: ' + (roomName(l.room) || 'ohne') + (l.roomOwn ? '' : ' (aus dem Plan)'), icon: 'plan', run: function () {
      var rs = Z.lights.rooms().map(function (r) { return { label: r.name + (r.id === l.room ? ' ✓' : ''), icon: 'plan', run: function () { Z.lights.setRoom(id, r.id); sig = ''; render(); } }; });
      rs.push({ label: 'Ohne Raum', icon: 'close', run: function () { Z.lights.setRoom(id, ''); sig = ''; render(); } });
      if (l.roomOwn) rs.push({ label: 'Wie im Plan' + (l.planRoom ? ' (' + roomName(l.planRoom) + ')' : ''), icon: 'refresh', run: function () { Z.lights.setRoom(id, null); sig = ''; render(); } });
      setTimeout(function () { Z.options(l.name + ' · Raum', rs); }, 50);
    } });
    if (l.home != null) items.push({ label: l.home ? 'In Apple Home ausblenden' : 'In Apple Home zeigen', icon: 'homepod', run: function () { Z.lights.showInHome(id, !l.home); sig = ''; setTimeout(render, 300); } });
    items.push({ label: 'Umbenennen: am Handy unter Licht' + (l.orig ? ' (App: ' + l.orig + ')' : ''), icon: 'pencil', run: function () { } });
    return { title: l.name, items: items };
  });
  Z.hooks.page.push(function (name) { if (name === 'lampen') { plan(); sig = ''; render(); } });
  setInterval(function () { if (!sec.hidden && !document.hidden) render(); }, 2500);
})();
