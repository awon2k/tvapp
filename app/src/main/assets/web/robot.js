/* TV2K – the robot vacuum (Roborock, made for the S5 Max). Status and buttons on the start page, in the control
 * center and in the screensaver; the phone signs in and picks rooms (phoneapi). All the talking to the robot happens
 * on the native side (Roborock.java) – the page only gets status and names, never the robot's key. */
(function () {
  'use strict';

  var N = window.Android;
  var DEMO = !N || !N.robot;
  // the robot's state numbers → what it is doing
  var STATES = {
    1: 'startet', 2: 'Ladestation getrennt', 3: 'bereit', 4: 'Fernsteuerung', 5: 'saugt', 6: 'fährt zur Station', 7: 'manuell',
    8: 'lädt', 9: 'Ladeproblem', 10: 'pausiert', 11: 'saugt punktuell', 12: 'Fehler', 13: 'schaltet aus', 14: 'Update',
    15: 'dockt an', 16: 'fährt zum Ziel', 17: 'saugt Zone', 18: 'saugt Räume', 29: 'kartiert', 100: 'voll geladen', 101: 'offline'
  };
  var ERRORS = {
    1: 'Laser verdeckt', 2: 'Stoßfänger klemmt', 3: 'Rad hängt in der Luft', 4: 'Absturzsensoren verschmutzt', 5: 'Hauptbürste blockiert',
    6: 'Seitenbürste blockiert', 7: 'Rad blockiert', 8: 'Roboter steckt fest', 9: 'Staubbehälter fehlt', 10: 'Filter verstopft',
    12: 'Akku schwach', 13: 'Ladeproblem', 14: 'Akku-Problem', 18: 'Saugleistung zu gering', 22: 'Ladekontakte reinigen',
    23: 'Station nicht erreichbar', 24: 'Sperrzone', 26: 'Wandsensor verschmutzt'
  };
  var FAN = { 101: 'Leise', 102: 'Ausgewogen', 103: 'Turbo', 104: 'Max', 105: 'Wischen' };
  var CLEANING = [5, 11, 16, 17, 18];

  var info = { signedIn: false };                     // what the native side said last (status inside)
  var rooms = [], busy = false, lastAt = 0, timer = null;

  function call(what, arg, extra) {
    if (DEMO) { try { return Promise.resolve(demo(what, arg, extra)); } catch (e) { return Promise.reject(e); } }
    return Z.nativeAsync('robot', what, arg == null ? '' : String(arg), extra == null ? '' : String(extra));
  }

  // ------------------------------------------------------------ status

  function refresh() {
    if (busy) return Promise.resolve(info);
    busy = true;
    return call('status').then(function (txt) {
      busy = false; lastAt = Date.now();
      try { info = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { }
      render();
      return info;
    }, function () { busy = false; return info; });
  }

  /** {configured, online, name, state, text, battery, area, minutes, cleaning, error, fan} for cards and the phone. */
  function status() {
    var s = info.status || {}, code = +s.state || 0;
    var configured = !!(info.signedIn && info.name);
    var out = {
      configured: configured, signedIn: !!info.signedIn, codeSent: !!info.codeSent, email: info.email || '',
      name: info.name || 'Saugroboter', product: info.product || '', ip: info.ip || '',
      online: !!info.online, problem: info.problem || '', state: code,
      battery: s.battery != null ? +s.battery : null,
      area: s.clean_area != null ? Math.round(+s.clean_area / 1e6 * 10) / 10 : null,       // mm² → m²
      minutes: s.clean_time != null ? Math.round(+s.clean_time / 60) : null,
      cleaning: CLEANING.indexOf(code) >= 0, paused: code === 10, docked: code === 8 || code === 100,
      error: +s.error_code ? (ERRORS[+s.error_code] || 'Fehler ' + s.error_code) : '',
      fan: FAN[+s.fan_power] || '', fanCode: +s.fan_power || 0, mop: +s.water_box_status === 1, dnd: +s.dnd_enabled === 1, rooms: rooms
    };
    if (!configured) out.text = info.signedIn ? 'Kein Roboter im Konto' : 'Am Handy einrichten';
    else if (!info.online) out.text = info.ip ? 'nicht erreichbar' : 'noch nicht gefunden';
    else if (out.error) out.text = out.error;
    else out.text = (STATES[code] || 'bereit') + (out.battery != null ? ' · ' + out.battery + ' %' : '');
    if (out.cleaning && out.area != null) out.detail = out.area + ' m² · ' + out.minutes + ' min';
    return out;
  }

  // ------------------------------------------------------------ commands

  function act(what, arg) {
    var st = status();
    if (!st.configured) { Z.toast('Saugroboter: am Handy unter Geräte einrichten'); return Promise.resolve(); }
    if (what === 'toggle') what = st.cleaning ? 'pause' : 'start';
    var say = { start: 'Saugroboter startet', pause: 'Saugroboter pausiert', home: 'Saugroboter fährt zur Station', find: 'Saugroboter piept', stop: 'Saugroboter stoppt' }[what];
    if (what === 'rooms') say = 'Saugroboter saugt ' + (arg || []).length + (arg && arg.length === 1 ? ' Raum' : ' Räume');
    return call('cmd', what, what === 'rooms' ? JSON.stringify(arg || []) : arg).then(function () {
      if (say) Z.toast(say);
      setTimeout(refresh, 1500);
    }, function (e) { Z.toast('Saugroboter: ' + (e && e.message || e)); });
  }

  function loadRooms() {
    return call('rooms').then(function (txt) {
      try { cloudRooms = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { cloudRooms = []; }
      named();
      if (Z.robotMap && Z.robotMap.once) Z.robotMap.once();               // the map tells which room is which
      return rooms;
    }, function () { return rooms; });
  }

  /** v40.3: room names – the own name (set on TV or phone) first, then the Roborock app's, then what the map shows
   * ("Raum 16" that lies where the plan has the kitchen is "Küche"), then "Raum 16". */
  var cloudRooms = [], own = Z.load('robotNames', {});
  function named() {
    rooms = (cloudRooms || []).map(function (r) {
      var o = own[r.seg], auto = !o && !r.cloud && Z.robotMap && Z.robotMap.nameOf ? Z.robotMap.nameOf(r.seg) : '';
      return { seg: r.seg, name: o || (r.cloud ? r.name : auto || r.name), roborock: r.cloud ? r.name : '', own: !!o, auto: !!auto && !o,
        m2: Z.robotMap && Z.robotMap.areaOf ? Z.robotMap.areaOf(r.seg) : 0 };
    });
    return rooms;
  }
  function rename(seg, name) {
    name = String(name || '').trim().slice(0, 30);
    if (name) own[seg] = name; else delete own[seg];
    Z.save('robotNames', own);
    named(); render();                                            // render tells the hooks (phone, panel, plan)
  }

  // ------------------------------------------------------------ the start-page card

  function render() {
    var c = document.getElementById('robotCard');
    if (c && !c.hidden) {
      var st = status(), big = (+c.dataset.rows || 1) > 1;
      c.classList.toggle('active', st.cleaning);
      c.classList.toggle('warn', !!st.error);
      c.innerHTML = '<span class="q-ic rb-ic">' + icon('vacuum') + (st.battery != null ? '<i class="rb-bat" style="--b:' + st.battery + '%"></i>' : '') + '</span>' +
        '<span class="q-txt"><b></b><span></span>' + (big ? '<small></small>' : '') + '</span>';
      c.querySelector('b').textContent = st.name;
      c.querySelector('.q-txt span').textContent = st.text;
      if (big) c.querySelector('small').textContent = st.detail || (st.configured ? (st.cleaning ? 'OK: Pause' : 'OK: Saugen') : '');
      c.setAttribute('aria-label', 'Saugroboter: ' + st.text);
    }
    if (Z.hooks.robot) Z.hooks.robot.forEach(function (fn) { fn(); });
  }

  function wire() {
    var c = document.getElementById('robotCard');
    if (!c || c.dataset.wired) return;
    c.dataset.wired = '1';
    c.addEventListener('click', function () {                 // OK: start / pause (back to the station: control center or phone)
      var st = status();
      if (!st.configured) { Z.toast('Saugroboter: am Handy unter Einstellungen → Geräte & Konten einrichten'); return; }
      if (Z.robotPanel) return Z.robotPanel.open();             // v39: the robot's own page
      act('toggle');
    });
  }

  // ------------------------------------------------------------ how often to ask

  function schedule() {
    clearTimeout(timer);
    if (Z.isOverlay) return;                                   // the control center over other apps asks when it opens
    var st = status(), watching = Z.phoneWatching && Z.phoneWatching();
    var ms = !st.configured ? 300000 : Z.away() && !watching ? (st.cleaning ? 30000 : 120000) : (st.cleaning || watching ? 6000 : 20000);
    timer = setTimeout(function () { refresh().then(schedule, schedule); }, ms);
  }

  // ------------------------------------------------------------ a pretend robot for ?demo
  var D = { signedIn: true, name: 'Roborock S5 Max', product: 'Roborock S5 Max', ip: '192.168.1.77', online: true,
    status: { state: 8, battery: 87, clean_area: 0, clean_time: 0, error_code: 0, fan_power: 102, water_box_status: 1, dnd_enabled: 1 },
    timers: [['1733000000000', 'on', ['0 10 * * 1,3,5', ['start_clean', { segments: '16,19', repeat: 1, fan_power: 102, water_box_mode: 202 }]]],
      ['1733000000001', 'off', ['30 14 * * 6', ['start_clean', { segments: '0', repeat: 1, fan_power: 103, water_box_mode: 200 }]]]], carpet: 1, lock: 0 };
  function demo(what, arg, extra) {
    var s = D.status;
    if (what === 'cmd') {
      if (arg === 'start' || arg === 'rooms') { s.state = arg === 'rooms' ? 18 : 5; s.clean_area = 4200000; s.clean_time = 420; }
      else if (arg === 'pause') s.state = 10;
      else if (arg === 'home') s.state = 6;
      return '["ok"]';
    }
    if (what === 'raw') {
      var R = { get_consumable: [{ main_brush_work_time: 610000, side_brush_work_time: 610000, filter_work_time: 610000, sensor_dirty_time: 90000 }],
        get_clean_summary: [540000, 1210000000, 42, [1733650000, 1733560000, 1733390000]], get_clean_record: [[1733650000, 1733652300, 2280, 42000000, 0, 1]],
        get_dnd_timer: [{ start_hour: 22, start_minute: 0, end_hour: 8, end_minute: 0, enabled: 1 }], get_sound_volume: [70], get_water_box_custom_mode: [202],
        get_timer: D.timers, get_carpet_mode: [{ enable: D.carpet, current_integral: 450, current_high: 500, current_low: 400, stall_time: 10 }],
        get_child_lock_status: { lock_status: D.lock } };
      if (arg === 'get_mop_mode' || arg === 'get_carpet_clean_mode') throw new Error('unknown_method');   // like an S5 Max
      var X = extra ? JSON.parse(extra) : null;
      if (arg === 'set_timer') D.timers.push([X[0][0], 'on', X[0][1]]);
      if (arg === 'upd_timer') D.timers.forEach(function (t) { if (t[0] === X[0]) t[1] = X[1]; });
      if (arg === 'del_timer') D.timers = D.timers.filter(function (t) { return t[0] !== X[0]; });
      if (arg === 'set_carpet_mode') D.carpet = X[0].enable;
      if (arg === 'set_child_lock_status') D.lock = X.lock_status;
      if (arg === 'set_custom_mode') s.fan_power = JSON.parse(extra)[0];
      return JSON.stringify(R[arg] || ['ok']);
    }
    if (what === 'cmd' && arg === 'roomsx') { s.state = 18; return '["ok"]'; }
    if (what === 'map') return JSON.stringify(demoMap());
    if (what === 'rooms') return JSON.stringify([16, 17, 18, 19, 20].map(function (n) { return { seg: n, name: 'Raum ' + n, cloud: false }; }));   // like an S5 without names
    return JSON.stringify(D);
  }

  /** v40.2 demo: a robot map made from the plan, turned and mirrored like a real one, the robot driving lanes. */
  var demoT0 = Date.now(), demoPath = [];
  function demoMap() {
    var g = Z.floorplan.geometry(), T = function (x, y) { return [Math.round(25000 + (y - 520) * 11), Math.round(25000 + (x - 500) * 11)]; };
    var seg = { living: 16, bed: 17, kitchen: 18, hall: 19, bath: 20 }, out = { rooms: {} };
    g.rooms.forEach(function (r, i) {
      var c = T(r.x + r.w / 2 + (i % 2 ? 18 : -14), r.y + r.h / 2 + (i % 3 ? -12 : 15)), a = T(r.x, r.y), b = T(r.x + r.w, r.y + r.h);
      out.rooms[seg[r.id] || 21 + i] = [c[0], c[1], Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.round(r.w * r.h * 121 / 2500 * .85)];
    });
    var dock = g.places.filter(function (p) { return p.kind === 'robot'; })[0];
    out.charger = T(dock.x, dock.y);
    var lr = g.rooms[0], t = (Date.now() - demoT0) / 1000, lane = Math.floor(t / 6) % 5, k = (t % 6) / 6;
    var x = lr.x + 70 + (lane % 2 ? 1 - k : k) * (lr.w - 140), y = lr.y + 80 + lane * (lr.h - 160) / 4;
    out.robot = T(x, y).concat([90]);
    var k1 = g.rooms.filter(function (r) { return r.id === 'kitchen'; })[0] || lr, z0 = T(k1.x + 20, k1.y + 20), z1 = T(k1.x + 120, k1.y + 90);   // v49.1: a no-go zone and a wall, as the app draws them
    out.nogo = [[z0[0], z0[1], z1[0], z0[1], z1[0], z1[1], z0[0], z1[1]]];
    var w0 = T(lr.x + lr.w - 60, lr.y + 40), w1 = T(lr.x + lr.w - 60, lr.y + 200);
    out.walls = [[w0[0], w0[1], w1[0], w1[1]]];
    demoPath.push(out.robot.slice(0, 2)); if (demoPath.length > 400) demoPath.shift();
    out.path = demoPath.slice();
    out.room = 16;
    return out;
  }

  // ------------------------------------------------------------ v39: everything the Roborock app shows and sets
  // care parts: how long they last (hours), as the Roborock app counts them
  var CARE = [['main_brush_work_time', 'Hauptbürste', 300], ['side_brush_work_time', 'Seitenbürste', 200], ['filter_work_time', 'Filter', 150], ['sensor_dirty_time', 'Sensoren', 30]];
  var FANS = [[101, 'Leise'], [102, 'Ausgewogen'], [103, 'Turbo'], [104, 'Max']];
  var WATER = [[200, 'Aus'], [201, 'Wenig'], [202, 'Mittel'], [203, 'Viel']];
  var more = { at: 0 };                                   // details, read when a robot page opens
  function raw(method, params) {
    return call('raw', method, params == null ? '' : JSON.stringify(params)).then(function (t) { try { return typeof t === 'string' ? JSON.parse(t) : t; } catch (e) { return t; } });
  }
  function first(x) { return Array.isArray(x) ? x[0] : x; }
  function details(force) {
    if (!force && Date.now() - more.at < 30000) return Promise.resolve(more);
    if (!status().online) return Promise.resolve(more);
    var jobs = [
      raw('get_consumable').then(function (r) {
        var c = first(r) || {};
        more.care = CARE.map(function (k) { var used = (+c[k[0]] || 0) / 3600; return { key: k[0], name: k[1], left: Math.max(0, Math.round(100 - used / k[2] * 100)), hours: Math.max(0, Math.round(k[2] - used)) }; });
      }),
      raw('get_clean_summary').then(function (r) {
        var sum = Array.isArray(r) ? { clean_time: r[0], clean_area: r[1], clean_count: r[2], records: r[3] } : (r || {});
        more.total = { hours: Math.round((+sum.clean_time || 0) / 3600), area: Math.round((+sum.clean_area || 0) / 1e6), count: +sum.clean_count || 0 };
        var ids = (sum.records || []).slice(0, 10);                          // v49.1: the last ten, like the app's history
        return Promise.all(ids.map(function (id) {
          return raw('get_clean_record', [id]).then(function (rr) {
            var e = first(rr);
            if (Array.isArray(e)) e = { begin: e[0], end: e[1], duration: e[2], area: e[3], error: e[4], complete: e[5] };
            return e ? { begin: +e.begin * 1000, minutes: Math.round((+e.duration || 0) / 60), area: Math.round((+e.area || 0) / 1e6 * 10) / 10, done: +e.complete === 1, error: +e.error || 0 } : null;
          }, function () { return null; });
        })).then(function (list) { more.history = list.filter(Boolean); });
      }),
      raw('get_dnd_timer').then(function (r) { var d = first(r) || {}; more.dnd = { on: +d.enabled === 1, from: [+d.start_hour || 22, +d.start_minute || 0], to: [+d.end_hour || 8, +d.end_minute || 0] }; }),
      raw('get_sound_volume').then(function (r) { more.volume = +first(r); }),
      raw('get_water_box_custom_mode').then(function (r) { var w = first(r); more.water = +(w && w.water_box_mode != null ? w.water_box_mode : w); }),
      // v49.1: what else the Roborock app sets – each only where this robot answers (an S5 Max has no mop route)
      raw('get_timer').then(function (r) { more.timersRaw = r; more.timers = timers(r, 'robot'); }),
      raw('get_carpet_mode').then(function (r) { var c = first(r); if (c && c.enable != null) more.carpet = { on: +c.enable === 1, raw: c }; }),
      raw('get_child_lock_status').then(function (r) { var c = first(r); if (c && c.lock_status != null) more.childLock = +c.lock_status === 1; }),
      raw('get_mop_mode').then(function (r) { var m = +first(r); if (m >= 300 && m < 400) more.mopMode = m; }),
      raw('get_carpet_clean_mode').then(function (r) { var c = first(r); var m = c && c.carpet_clean_mode != null ? +c.carpet_clean_mode : null; if (m != null) more.carpetClean = m; })
    ].map(function (p) { return p.catch(function () { }); });
    return Promise.all(jobs).then(function () { more.at = Date.now(); render(); return more; });
  }
  function setting(method, params, done, say) {
    return raw(method, params).then(function () { if (say) Z.toast(say); if (done) done(); more.at = 0; setTimeout(function () { refresh(); details(true); }, 900); },
      function (e) { Z.toast('Saugroboter: ' + (e && e.message || e)); });
  }

  // ------------------------------------------------------------ v49.1: the Roborock app's schedules (stored on the robot)
  // get_timer: [[id, 'on'|'off', [cron, [action, params]]], …] – params: '' (whole home), a number, or {segments: '16,17', fan_power, water_box_mode, repeat, …}
  var DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  function cronDays(f) {                                              // '1,3,5' · '1-5' · '*' → [1,3,5] (0 = Sunday) or null (every day)
    if (!f || f === '*') return null;
    var out = [];
    String(f).split(',').forEach(function (p) {
      var m = /^(\d)-(\d)$/.exec(p);
      if (m) for (var d = +m[1]; d <= +m[2]; d++) out.push(d % 7); else if (/^\d$/.test(p)) out.push(+p % 7);
    });
    out = out.filter(function (d, i) { return out.indexOf(d) === i; }).sort();
    return out.length === 7 ? null : out;
  }
  function timers(r, src) {
    var list = Array.isArray(r) ? r : [];
    if (list.length === 1 && Array.isArray(list[0]) && Array.isArray(list[0][0])) list = list[0];
    return list.map(function (t) {
      if (!Array.isArray(t) || t.length < 3 || !Array.isArray(t[2])) return null;
      var cron = String(t[2][0] || '').trim().split(/\s+/), job = Array.isArray(t[2][1]) ? t[2][1] : [], p = job[1];
      if (cron.length < 5) return null;
      if (typeof p === 'string' && p.charAt(0) === '{') { try { p = JSON.parse(p); } catch (e) { /* as it is */ } }
      var segs = p && typeof p === 'object' && p.segments != null ? String(p.segments).split(',').map(Number).filter(function (n) { return n > 0; }) : [];
      var days = cronDays(cron[4]), once = cron[2] !== '*' && cron[3] !== '*';
      var names = segs.map(function (n) { var r = rooms.filter(function (x) { return x.seg === n; })[0]; return r ? r.name : 'Raum ' + n; });
      var hm = [+cron[1] || 0, +cron[0] || 0];
      return {
        id: String(t[0]), on: t[1] === 'on', src: src, action: job[0] || '', time: hm, days: days, once: once,
        rooms: segs.length ? segs : null, roomNames: names,
        fan: p && typeof p === 'object' && p.fan_power ? FAN[+p.fan_power] || '' : '', water: p && typeof p === 'object' ? +p.water_box_mode || 0 : 0,
        repeat: p && typeof p === 'object' ? +p.repeat || 1 : 1,
        text: pad(hm) + ' · ' + (once ? 'einmal am ' + cron[2] + '.' + cron[3] + '.' : !days ? 'täglich' : days.join() === '1,2,3,4,5' ? 'Mo–Fr' : days.join() === '0,6' ? 'Sa + So' : days.map(function (d) { return DAYS[d]; }).join(', ')) +
          ' · ' + (names.length ? names.join(', ') : 'ganze Wohnung'),
        params: p
      };
    }).filter(Boolean).sort(function (a, b) { return a.time[0] * 60 + a.time[1] - b.time[0] * 60 - b.time[1]; });
  }
  /** A new schedule {time: [h, m], days: [1, 3] | null, rooms: [16] | null, fan, water, repeat} – in the form of the
   * robot's own timers if it has any (so the Roborock app reads it like its own), else the documented one. */
  function addTimer(o) {
    var h = Math.max(0, Math.min(23, +o.time[0] || 0)), m = Math.max(0, Math.min(59, +o.time[1] || 0));
    var days = o.days && o.days.length && o.days.length < 7 ? o.days.slice().sort().join(',') : '*';
    var cron = m + ' ' + h + ' * * ' + days, like = (more.timers || []).filter(function (t) { return t.action === 'start_clean'; })[0];
    var p;
    if (like && like.params && typeof like.params === 'object') {
      p = Object.assign({}, like.params);
      p.segments = o.rooms && o.rooms.length ? o.rooms.join(',') : '0';
      if (o.fan) p.fan_power = +o.fan; if (o.water) p.water_box_mode = +o.water; if (o.repeat) p.repeat = +o.repeat;
      if (typeof like.params === 'string') p = JSON.stringify(p);
    } else if (like && !o.rooms) p = like.params;                    // the robot's timers are whole-home only ('' or a number): the same
    else p = { segments: o.rooms && o.rooms.length ? o.rooms.join(',') : '0', repeat: +o.repeat || 1, fan_power: +o.fan || +(info.status || {}).fan_power || 102,
      water_box_mode: +o.water || more.water || 202 };
    var id = String(Date.now());
    return raw('set_timer', [[id, [cron, ['start_clean', p]]]]).then(function (r) {
      if (first(r) !== 'ok' && !(Array.isArray(r) && r.indexOf('ok') >= 0)) throw new Error(JSON.stringify(r));
      Z.toast('Zeitplan angelegt: ' + pad([h, m]));
      more.at = 0; return details(true);
    }, function (e) {
      if (o.rooms || like) throw e;
      return raw('set_timer', [[id, [cron, ['start_clean', '']]]]).then(function () { Z.toast('Zeitplan angelegt: ' + pad([h, m])); more.at = 0; return details(true); });   // older firmware: whole home only
    }).catch(function (e) { Z.toast('Zeitplan: ging nicht (' + (e && e.message || e) + ')'); });
  }
  var ext = {
    details: function () { return more; }, loadDetails: details, fans: FANS, waters: WATER,
    setFan: function (code) { info.status = info.status || {}; info.status.fan_power = code; render(); return setting('set_custom_mode', [code], null, 'Saugkraft: ' + (FAN[code] || code)); },
    setWater: function (code) { more.water = code; render(); return setting('set_water_box_custom_mode', [code], null, 'Wischen: ' + (WATER.filter(function (w) { return w[0] === code; })[0] || [0, code])[1]); },
    setVolume: function (v) { v = Math.max(0, Math.min(100, Math.round(v))); more.volume = v; render(); return setting('change_sound_volume', [v], function () { raw('test_sound_volume').catch(function () { }); }); },
    setDnd: function (on, from, to) {
      if (!on) { more.dnd = Object.assign(more.dnd || {}, { on: false }); render(); return setting('close_dnd_timer', null, null, 'Nicht stören: aus'); }
      from = from || [22, 0]; to = to || [8, 0];
      more.dnd = { on: true, from: from, to: to }; render();
      return setting('set_dnd_timer', [from[0], from[1], to[0], to[1]], null, 'Nicht stören: ' + pad(from) + '–' + pad(to));
    },
    resetCare: function (key) { return setting('reset_consumable', [key], null, 'Zurückgesetzt'); },
    // v49.1: schedules, carpet, child lock, mop route – written back to the robot, the Roborock app shows the same
    timers: function () { return more.timers || []; },
    addTimer: addTimer,
    setTimer: function (id, on) {
      var t = (more.timers || []).filter(function (x) { return x.id === String(id); })[0];
      if (t) { t.on = !!on; render(); }
      return setting('upd_timer', [String(id), on ? 'on' : 'off'], null, 'Zeitplan ' + (t ? pad(t.time) + ' ' : '') + (on ? 'an' : 'aus'));
    },
    delTimer: function (id) {
      more.timers = (more.timers || []).filter(function (x) { return x.id !== String(id); }); render();
      return setting('del_timer', [String(id)], null, 'Zeitplan gelöscht');
    },
    setCarpet: function (on) {
      var c = Object.assign({ current_integral: 450, current_high: 500, current_low: 400, stall_time: 10 }, (more.carpet || {}).raw || {}, { enable: on ? 1 : 0 });
      more.carpet = { on: !!on, raw: c }; render();
      return setting('set_carpet_mode', [c], null, 'Teppich-Boost ' + (on ? 'an' : 'aus'));
    },
    setChildLock: function (on) { more.childLock = !!on; render(); return setting('set_child_lock_status', { lock_status: on ? 1 : 0 }, null, 'Kindersicherung ' + (on ? 'an' : 'aus')); },
    mopModes: [[300, 'Standard'], [301, 'Gründlich'], [303, 'Gründlich+'], [304, 'Schnell']],
    setMopMode: function (code) { more.mopMode = +code; render(); return setting('set_mop_mode', [+code], null, 'Wischroute geändert'); },
    clean: function (segs, repeat) {
      target = (rooms.filter(function (r) { return segs && segs.indexOf(r.seg) >= 0; })[0] || {}).name || null;   // v40.1: for the plan
      if (!segs || !segs.length) return act('start');
      return call('cmd', 'roomsx', JSON.stringify({ rooms: segs, repeat: repeat || 1 })).then(function () {
        Z.toast('Saugroboter saugt ' + segs.length + (segs.length === 1 ? ' Raum' : ' Räume') + (repeat > 1 ? ' · ' + repeat + '×' : ''));
        setTimeout(refresh, 1500);
      }, function (e) { Z.toast('Saugroboter: ' + (e && e.message || e)); });
    },
    roomList: function () { return rooms; },
    rename: rename, renamed: named,                               // v40.3
    map: function () { return call('map'); },                    // v40.2: position, way and rooms from the cloud (robotmap.js)
    target: function () { return status().cleaning ? target : (target = null); }   // the room TV2K sent it to, while it cleans
  };
  var target = null;
  function pad(t) { return t[0] + ':' + ('0' + t[1]).slice(-2); }

  Z.hooks.robot = Z.hooks.robot || [];
  Z.robot = {
    status: status, act: act, refresh: refresh, rooms: loadRooms,
    // sign-in from the phone (Mehr → Geräte): e-mail → code → robot; the answers come back as toasts and in the status
    code: function (email) { return call('code', email).then(function () { Z.toast('Code an ' + email + ' geschickt'); return refresh(); }); },
    login: function (code) {
      return call('login', code).then(function () { Z.toast('Roborock verbunden'); return refresh().then(loadRooms); });
    },
    find: function () { Z.toast('Suche den Saugroboter …'); return call('find').then(function (ip) { Z.toast('Saugroboter gefunden: ' + ip); return refresh().then(loadRooms); }); },
    logout: function () { return call('logout').then(function () { info = { signedIn: false }; rooms = []; render(); Z.toast('Roborock abgemeldet'); }); }
  };
  Object.assign(Z.robot, ext);

  Z.hooks.resume.push(function () { wire(); if (Date.now() - lastAt > 8000) refresh().then(function () { if (!rooms.length && status().online) loadRooms(); }); });
  wire();
  refresh().then(function () { if (status().online) loadRooms(); schedule(); }, schedule);
})();
