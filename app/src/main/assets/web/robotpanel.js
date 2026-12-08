/* TV2K v39 – the robot vacuum's own page on the TV: everything the Roborock app lets you see and set.
 * Battery and what it does, start / pause / station / find, rooms with passes, suction, mopping water, care parts
 * (with reset), the last cleanings, quiet hours and voice volume. Opens from the Wohnung tile, the Start card and the
 * control center; Zurück closes it. Built from Z.robot (robot.js) – the talking happens on the native side. */
(function () {
  'use strict';
  if (!Z.robot) return;

  var box = Z.el('div', 'control rp');
  box.id = 'robotPanel'; box.hidden = true;
  box.innerHTML = '<div class="control-card scroller"><div class="control-grid" id="rpGrid"></div></div>';
  document.body.appendChild(box);
  var grid = box.querySelector('#rpGrid');
  var pick = {}, repeat = 1, open = false;

  function tile(key, cls, html, run) {
    var b = Z.el('button', 'cc-tile focusable ' + (cls || ''));
    b.dataset.key = 'rp:' + key;
    b.innerHTML = html;
    if (run) b.addEventListener('click', run);
    return b;
  }
  function sec(title, cls) {
    var s = Z.el('div', 'cc-section wide ' + (cls || ''));
    if (title) s.appendChild(Z.el('div', 'cc-head', title));
    return s;
  }
  function row(cls) { return Z.el('div', 'rp-row ' + (cls || '')); }
  function ic(n) { return '<span class="cc-ic">' + icon(n) + '</span>'; }
  function txt(b, s) { return '<span class="cc-txt"><b>' + esc(b) + '</b>' + (s != null ? '<span>' + esc(s) + '</span>' : '') + '</span>'; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function soon(ms) { setTimeout(function () { if (open) Z.keepFocus(render); }, ms || 900); }

  function render() {
    var st = Z.robot.status(), more = Z.robot.details(), f = document.createDocumentFragment();

    // head: battery, what it does
    var head = Z.el('div', 'rp-head wide');
    head.innerHTML = '<span class="eyebrow">Saugroboter</span><div class="rp-top"><span class="rp-bat"><b></b><i>%</i></span><span class="rp-st"><b></b><span></span></span></div>' +
      '<div class="rp-batbar"><s></s></div>';
    head.querySelector('.rp-bat b').textContent = st.battery != null ? st.battery : '–';
    head.querySelector('.rp-st b').textContent = st.name;
    head.querySelector('.rp-st span').textContent = st.text + (st.detail ? ' · ' + st.detail : '');
    head.querySelector('.rp-batbar s').style.width = (st.battery || 0) + '%';
    head.classList.toggle('warn', !!st.error);
    f.appendChild(head);
    if (!st.configured || !st.online) {
      var s0 = sec('');
      s0.appendChild(Z.el('div', 'hint', st.configured ? 'Der Roboter antwortet gerade nicht. Am Handy: Einstellungen → Geräte & Konten → Saugroboter → Neu suchen.' : 'Am Handy einrichten: Einstellungen → Geräte & Konten → Saugroboter.'));
      f.appendChild(s0);
      Z.replace(grid, f);
      return;
    }

    // what to do now
    var go = sec('');
    var r0 = row('three');
    r0.appendChild(tile('toggle', st.cleaning ? 'active' : '', ic(st.cleaning ? 'pause' : 'play') + txt(st.cleaning ? 'Pause' : st.paused ? 'Weiter' : 'Alles saugen', st.fan || ''), function () { Z.robot.act('toggle'); soon(1800); }));
    r0.appendChild(tile('home', st.state === 6 || st.docked ? 'active' : '', ic('home') + txt('Zur Station', st.docked ? 'steht dort' : ''), function () { Z.robot.act('home'); soon(1800); }));
    r0.appendChild(tile('find', '', ic('volume') + txt('Finden', 'piept'), function () { Z.robot.act('find'); }));
    go.appendChild(r0);
    f.appendChild(go);

    // rooms with passes
    var rooms = Z.robot.roomList() || [];
    if (rooms.length) {
      var rs = sec('Räume saugen');
      var rr = row('rooms');
      rooms.forEach(function (r) {
        rr.appendChild(tile('room:' + r.seg, pick[r.seg] ? 'active' : '', ic(pick[r.seg] ? 'star' : 'grid') + txt(r.name), function () { if (pick[r.seg]) delete pick[r.seg]; else pick[r.seg] = true; Z.keepFocus(render); }));
      });
      rs.appendChild(rr);
      var rn = rr;                                                   // v40.3: give the rooms names (the plan's rooms) – or the Roborock app's
      rn.appendChild(tile('names', '', ic('pencil') + txt('Räume benennen', rooms.some(function (r) { return /^Raum \d+$/.test(r.name); }) ? 'Namen fehlen' : 'Namen ändern'), function () {
        Z.options('Welcher Raum?', rooms.map(function (r) {
          return { icon: 'grid', label: r.name + (r.m2 ? ' · ' + r.m2 + ' m²' : '') + (r.auto ? ' · aus der Karte' : r.own ? ' · eigener Name' : ''), run: function () { setTimeout(function () { nameFor(r); }, 60); } };
        }));
      }));
      var rp = row('three');
      [1, 2, 3].forEach(function (n) { rp.appendChild(tile('rep:' + n, 'small' + (repeat === n ? ' active' : ''), txt(n + '×', n === 1 ? 'einmal' : n + ' Durchgänge'), function () { repeat = n; Z.keepFocus(render); })); });
      rs.appendChild(rp);
      var ids = Object.keys(pick).map(Number);
      rs.appendChild(tile('clean', 'primary wide-tile', ic('vacuum') + txt(ids.length ? (ids.length === 1 ? '1 Raum saugen' : ids.length + ' Räume saugen') : 'Räume oben wählen', ids.length ? rooms.filter(function (r) { return pick[r.seg]; }).map(function (r) { return r.name; }).join(', ') : ''), function () {
        if (!ids.length) return Z.toast('Erst Räume wählen');
        Z.robot.clean(ids, repeat); pick = {}; soon(1800);
      }));
      f.appendChild(rs);
    }

    // suction, mopping
    var fs = sec('Saugkraft');
    var fr = row('four');
    Z.robot.fans.forEach(function (x) { fr.appendChild(tile('fan:' + x[0], 'small' + (st.fanCode === x[0] ? ' active' : ''), txt(x[1]), function () { Z.robot.setFan(x[0]); soon(); })); });
    fs.appendChild(fr);
    f.appendChild(fs);
    if (st.mop || more.water) {
      var ws = sec('Wischen' + (st.mop ? '' : ' · Wassertank nicht eingesetzt'));
      var wr = row('four');
      Z.robot.waters.forEach(function (x) { wr.appendChild(tile('water:' + x[0], 'small' + (more.water === x[0] ? ' active' : ''), txt(x[1]), function () { Z.robot.setWater(x[0]); soon(); })); });
      ws.appendChild(wr);
      f.appendChild(ws);
    }

    // care parts
    if (more.care) {
      var cs = sec('Wartung · OK: nach dem Wechsel zurücksetzen');
      var cr = row('two');
      more.care.forEach(function (c) {
        var t = tile('care:' + c.key, 'rp-care' + (c.left <= 10 ? ' warn' : ''), txt(c.name, c.left + ' % · noch ' + c.hours + ' Std') + '<span class="rp-bar"><s style="width:' + c.left + '%"></s></span>', function () {
          Z.options(c.name + ' (' + c.left + ' %)', [{ icon: 'refresh', label: 'Neu eingesetzt – auf 100 % setzen', run: function () { Z.robot.resetCare(c.key); soon(1500); } }]);
        });
        cr.appendChild(t);
      });
      cs.appendChild(cr);
      f.appendChild(cs);
    }

    // last cleanings
    if (more.history && more.history.length) {
      var hs = sec('Zuletzt' + (more.total ? ' · insgesamt ' + more.total.count + '× · ' + more.total.area + ' m² · ' + more.total.hours + ' Std' : ''));
      more.history.forEach(function (h, i) {
        var d = new Date(h.begin), when = d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        var l = Z.el('div', 'rp-hist');
        l.innerHTML = '<b></b><span></span>';
        l.querySelector('b').textContent = when;
        l.querySelector('span').textContent = h.area + ' m² · ' + h.minutes + ' Min' + (h.error ? ' · mit Fehler' : h.done ? '' : ' · abgebrochen');
        hs.appendChild(l);
      });
      f.appendChild(hs);
    }

    // quiet hours, voice
    var es = sec('Einstellungen');
    var er = row('two');
    var dnd = more.dnd || { on: st.dnd, from: [22, 0], to: [8, 0] };
    var p2 = function (t) { return t[0] + ':' + ('0' + t[1]).slice(-2); };
    er.appendChild(tile('dnd', dnd.on ? 'active' : '', ic('moon') + txt('Nicht stören', dnd.on ? p2(dnd.from) + '–' + p2(dnd.to) : 'aus'), function () { Z.robot.setDnd(!dnd.on, dnd.from, dnd.to); soon(); }));
    var vol = tile('vol', '', ic('volume') + txt('Sprache', more.volume != null ? more.volume + ' % · ◀▶' : '◀▶'), null);
    vol.dataset.slider = '1';
    vol.addEventListener('slide', function (e) { Z.robot.setVolume((more.volume != null ? more.volume : 50) + e.detail * 10); soon(400); });
    er.appendChild(vol);
    es.appendChild(er);
    f.appendChild(es);

    Z.replace(grid, f);
  }

  function show() {
    open = true;
    render();
    Z.overlay(box, function () { open = false; });
    Z.robot.refresh().then(function () { Z.keepFocus(render); });
    Z.robot.rooms().then(function () { Z.keepFocus(render); });
    Z.robot.loadDetails(true).then(function () { if (open) Z.keepFocus(render); });
  }
  function nameFor(r) {
    var plan = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry().rooms : [];
    var items = plan.map(function (p) { return { icon: p.name === r.name ? 'star' : 'grid', label: p.name, run: function () { Z.robot.rename(r.seg, p.name); Z.toast('Raum ' + r.seg + ' heißt jetzt ' + p.name); } }; });
    if (r.own || r.auto) items.push({ icon: 'refresh', label: r.roborock ? 'Wie in der Roborock-App: ' + r.roborock : 'Ohne eigenen Namen', run: function () { Z.robot.rename(r.seg, ''); } });
    Z.options(r.name + ' heißt …', items);
  }
  Z.hooks.robot.push(function () { if (open) Z.keepFocus(render); });
  Z.robotPanel = { open: show };
})();
