/* TV2K v47 – the air purifier and the radiators on the start page (cards) and in the control center.
 * Purifier card: OK on/off, ☰ mode (Auto, Schlafmodus, Stufe 1–3, Turbo) and timer.
 * Heating card: this TV's room – its temperature and whether it heats; OK: Boost there, ☰ target, Boost, off.
 * Control center: Z.devSections(grid, tile, refreshSoon) adds both sections (control.js calls it). */
(function () {
  'use strict';

  var $ = Z.$;
  var ROOM_N = { living: 'Wohnzimmer', bed: 'Schlafzimmer', bath: 'Bad', kitchen: 'Küche' };
  var HEAT_C = '#ff9a5c', AIR_C = '#7fd8e8';
  function fmt(t) { return t == null ? '–' : String(t).replace('.', ','); }
  function later(fn, ms) { setTimeout(fn, ms || 500); }

  // ------------------------------------------------------------ the purifier
  function pu() { var l = Z.purifier ? Z.purifier.list() : []; return l.filter(function (x) { return !x.offline; })[0] || l[0] || null; }
  function puState(p) {
    if (!p) return Z.levoit && Z.levoit.status().linked ? 'Nicht gefunden' : 'Am Handy verbinden';
    if (p.offline) return 'Nicht erreichbar';
    return p.on ? (p.mode || 'An') : 'Aus';
  }
  function airWord(p) { return p && p.air ? p.air.split(' · ')[0] : ''; }
  function pmText(p) { return p && p.air && p.air.indexOf('PM2.5') >= 0 ? p.air.split(' · ').slice(1).join(' · ') : ''; }
  function puToggle() {
    var p = pu();
    if (!p) return Z.toast('Luftreiniger: am Handy unter Einstellungen → Geräte & Konten verbinden');
    if (p.offline) return Z.toast(p.name + ' ist nicht erreichbar');
    Z.toast(p.name + (p.on ? ' aus' : ' an'));
    var r = Z.purifier.power(p.id, !p.on);
    later(renderAll, 400); if (r && r.then) r.then(function () { later(renderAll, 300); });
  }
  function puOptions() {
    var p = pu();
    if (!p || p.offline) return [];
    var o = (p.choices || []).map(function (c) {
      return { label: c.label + (c.active ? ' ✓' : ''), icon: /schlaf/i.test(c.label) ? 'moon' : /auto/i.test(c.label) ? 'sparkles' : 'wind',
        run: function () { Z.purifier.set(p.id, c.work, c.value); later(renderAll); } };
    });
    o.push({ label: p.on ? 'Ausschalten' : 'Einschalten', icon: 'power', run: puToggle });
    if (p.on) [60, 120, 240].forEach(function (m) {
      o.push({ label: 'Aus in ' + (m / 60) + ' Std', icon: 'timer', run: function () { Z.purifier.timer(p.id, m); Z.toast(p.name + ': aus in ' + (m / 60) + ' Std'); later(renderAll); } });
    });
    if (p.timer) o.push({ label: 'Timer löschen', icon: 'close', run: function () { Z.purifier.timer(p.id, 0); later(renderAll); } });
    return o;
  }
  function renderPurifier() {
    var c = $('purifierCard');
    if (!c || c.hidden) return;
    var p = pu(), on = !!(p && p.on && !p.offline), big = (+c.dataset.rows || 1) > 1;
    c.classList.toggle('active', on);
    c.innerHTML = '<span class="q-ic">' + icon('wind') + '</span><span class="q-txt"><b>Luftreiniger</b><span></span>' + (big ? '<small></small>' : '') + '</span>';
    var main = puState(p) + (p && !p.offline && airWord(p) ? ' · Luft ' + airWord(p) : '');
    c.querySelector('.q-txt span').textContent = main;
    if (big) c.querySelector('small').textContent = p && !p.offline
      ? [pmText(p), p.filter != null ? 'Filter ' + p.filter + ' %' : '', on ? 'OK: aus' : 'OK: an'].filter(Boolean).join(' · ') : '';
    c.setAttribute('aria-label', 'Luftreiniger: ' + main);
  }

  // ------------------------------------------------------------ the radiators
  function here() { return Z.state && /schlaf|bed/i.test(Z.state.room || '') ? 'bed' : 'living'; }
  function heaters() { return Z.floorplan && Z.floorplan.heaters ? Z.floorplan.heaters() : []; }
  function inRoom(room) { return heaters().filter(function (h) { return h.room === room && !h.d.offline; }); }
  function heatRoom() {                                     // this TV's room, else the first with a thermostat
    var rt = Z.floorplan && Z.floorplan.roomTemps ? Z.floorplan.roomTemps() : {}, h = here();
    if (rt[h]) return { id: h, t: rt[h], all: rt };
    var k = Object.keys(rt)[0];
    return k ? { id: k, t: rt[k], all: rt } : { id: h, t: null, all: rt };
  }
  function heatState(r) {
    if (!r.t) return Z.heating && (Z.heating.linked() || Z.heating.list().length) ? 'Keine Thermostate' : 'Am Handy anmelden';
    var t = r.t, boost = inRoom(r.id).some(function (h) { return h.d.boost; });
    return fmt(t.temp) + ' °C · ' + (t.off ? 'aus' : boost ? 'Boost' : t.heating ? 'heizt' : 'Ziel ' + fmt(t.target) + ' °C');
  }
  function boostRoom(room) {
    var hs = inRoom(room);
    if (!hs.length) return Z.toast(Z.heating && (Z.heating.linked() || Z.heating.list().length) ? 'Kein Thermostat im ' + (ROOM_N[room] || 'Raum') : 'Heizung: am Handy unter Einstellungen → Geräte & Konten anmelden');
    var on = hs.some(function (h) { return h.d.boost; }), st = Z.heating.status();
    hs.forEach(function (h) { if (!!h.d.boost === on) Z.heating.boost(h.id); });
    Z.toast(on ? 'Boost beendet' : 'Boost: ' + st.boostC + ' °C für ' + st.boostMin + ' Min im ' + (ROOM_N[room] || 'Raum'));
    later(renderAll, 600);
  }
  function heatOptions() {
    var r = heatRoom(), hs = inRoom(r.id);
    if (!hs.length) return [];
    var name = ROOM_N[r.id] || 'Raum', off = hs.every(function (h) { return h.d.off; }), o = [];
    [17, 19, 20, 21, 22].forEach(function (t) {
      o.push({ label: name + ': ' + t + ' °C' + (!off && r.t && r.t.target === t ? ' ✓' : ''), icon: 'thermometer',
        run: function () { hs.forEach(function (h) { Z.heating.set(h.id, t); }); later(renderAll, 600); } });
    });
    o.push({ label: hs.some(function (h) { return h.d.boost; }) ? 'Boost beenden' : 'Boost: ' + Z.heating.status().boostC + ' °C für ' + Z.heating.status().boostMin + ' Min',
      icon: 'flame', run: function () { boostRoom(r.id); } });
    o.push({ label: off ? name + ': Heizung ein' : name + ': Heizung aus', icon: 'power', run: function () { hs.forEach(function (h) { Z.heating.frost(h.id, !off); }); later(renderAll, 600); } });
    return o;
  }
  function renderHeating() {
    var c = $('heatCard');
    if (!c || c.hidden) return;
    var r = heatRoom(), big = (+c.dataset.rows || 1) > 1, heat = !!(r.t && r.t.heating);
    c.classList.toggle('active', heat);
    c.innerHTML = '<span class="q-ic">' + icon('thermometer') + '</span><span class="q-txt"><b></b><span></span>' + (big ? '<small></small>' : '') + '</span>';
    c.querySelector('b').textContent = 'Heizung' + (r.t ? ' · ' + (ROOM_N[r.id] || '') : '');
    c.querySelector('.q-txt span').textContent = heatState(r);
    if (big) {
      var others = Object.keys(r.all).filter(function (k) { return k !== r.id; }).map(function (k) { return (ROOM_N[k] || k) + ' ' + fmt(r.all[k].temp) + '°' + (r.all[k].heating ? ' ↑' : ''); });
      c.querySelector('small').textContent = (others.length ? others.join(' · ') + ' · ' : '') + (r.t ? 'OK: Boost' : '');
    }
    c.setAttribute('aria-label', 'Heizung: ' + heatState(r));
  }

  // ------------------------------------------------------------ the control center (control.js asks for these)
  Z.devSections = function (grid, tile, refreshSoon, section) {
    var p = pu();
    if (p || (Z.levoit && Z.levoit.status().linked)) {
      var ps = section('Luftreiniger · ' + puState(p) + (p && !p.offline && p.on && airWord(p) ? ' · Luft ' + airWord(p) : ''), 'cc-purifier');
      var pg = Z.el('div', 'cc-lgrid');
      if (p && !p.offline) {
        var onSt = p.on ? 'style="background:' + AIR_C + ';color:#121420;box-shadow:0 0 1rem ' + AIR_C + '"' : '';
        pg.appendChild(tile('pu:power', 'cc-light' + (p.on ? ' active' : ''), '<span class="cc-ic" ' + onSt + '>' + icon('power') + '</span><span class="cc-txt"><b>' +
          (p.on ? 'An' : 'Aus') + '</b><span>' + (p.filter != null ? 'Filter ' + p.filter + ' %' : p.name) + '</span></span>', function () { puToggle(); refreshSoon(900); }));
        (p.choices || []).forEach(function (ch, i) {
          pg.appendChild(tile('pu:c' + i, 'cc-light' + (ch.active ? ' active' : ''), '<span class="cc-ic">' + icon(/schlaf/i.test(ch.label) ? 'moon' : /auto/i.test(ch.label) ? 'sparkles' : 'wind') +
            '</span><span class="cc-txt"><b>' + ch.label + '</b><span>' + (ch.active ? 'läuft' : '') + '</span></span>', function () { Z.purifier.set(p.id, ch.work, ch.value); refreshSoon(900); }));
        });
      } else pg.appendChild(Z.el('div', 'cc-note', p ? 'Nicht erreichbar – Strom und WLAN prüfen' : 'Im VeSync-Konto nicht gefunden'));
      ps.appendChild(pg);
      grid.appendChild(ps);
    }
    var hs = heaters();
    if (hs.length || (Z.heating && Z.heating.linked())) {
      var r = heatRoom();
      var hsec = section('Heizung · ' + (ROOM_N[r.id] || '') + ' ' + heatState(r), 'cc-heating');
      var hg = Z.el('div', 'cc-lgrid');
      hs.forEach(function (h) {
        var d = h.d, warm = d.heating || d.boost;
        var b = tile('ht:' + h.id, 'cc-light' + (warm ? ' active' : '') + (d.offline ? ' off' : ''),
          '<span class="cc-ic"' + (warm ? ' style="background:' + HEAT_C + ';color:#121420;box-shadow:0 0 1rem ' + HEAT_C + '"' : '') + '>' + icon('thermometer') + '</span>' +
          '<span class="cc-txt"><b></b><span>' + (d.offline ? 'Nicht erreichbar' : d.off ? fmt(d.temp) + ' °C · aus' : fmt(d.temp) + ' → ' + fmt(d.target) + ' °C' + (d.boost ? ' · Boost' : d.heating ? ' · heizt' : '')) + '</span></span>',
          function () { if (d.offline) return; Z.heating.boost(h.id); Z.toast(h.name + (d.boost ? ': Boost beendet' : ': Boost')); refreshSoon(700); });
        b.querySelector('b').textContent = h.name;
        if (!d.offline) {
          b.dataset.hold = '1';
          b.addEventListener('hold', function () {                  // like a light: hold OK, ▲▼ change the target
            Z.toast('▲▼ Zieltemperatur · OK fertig');
            Z.state.capture = function (k) {
              if (k === 'up' || k === 'down') { Z.heating.step(h.id, k === 'up' ? 1 : -1); refreshSoon(250); return true; }
              Z.state.capture = null; return k === 'enter' || k === 'back';
            };
          });
        }
        hg.appendChild(b);
      });
      if (!hs.length) hg.appendChild(Z.el('div', 'cc-note', 'Keine Thermostate gefunden'));
      hsec.appendChild(hg);
      grid.appendChild(hsec);
    }
  };

  // ------------------------------------------------------------ wiring
  function renderAll() { renderPurifier(); renderHeating(); }
  function click(id, fn) { var e = $(id); if (e) e.addEventListener('click', fn); }
  click('purifierCard', puToggle);
  click('heatCard', function () { boostRoom(heatRoom().id); });
  Z.hooks.cardOptions.purifier = puOptions;
  Z.hooks.cardOptions.heating = heatOptions;
  ['purifierCard', 'heatCard'].forEach(function (id) { var e = $(id); if (e) e.addEventListener('wresize', renderAll); });
  if (Z.heating && Z.heating.onChange) Z.heating.onChange(renderAll);
  var tick = null;
  if (!Z.isOverlay) {
    Z.hooks.resume.push(function () {
      renderAll();
      clearInterval(tick);
      tick = setInterval(function () { if (!Z.state.saverOn && Z.state.page === 'start') renderAll(); }, 5000);
    });
    Z.hooks.pause.push(function () { clearInterval(tick); tick = null; });
  }
  Z.devCards = { render: renderAll };
  renderAll();
})();
