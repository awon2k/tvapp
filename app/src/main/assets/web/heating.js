/* TV2K v44.8 – the radiators: TP-Link Kasa thermostats (KE100) behind the Kasa hub (KH100), in our own Wi-Fi.
 * The hub is found by TP-Link's discovery (UDP 20002) or by its fixed address; the TP-Link e-mail and password are
 * entered once in the phone app and stay on this TV (app storage) – the phone only learns that a login exists.
 * Z.heating: list(), get(id), set(id, °C), step(id, ±1), boost(id), frost(id, on), refresh(), test(), status();
 * v50.1: cfg() / setCfg({comfort, eco, boostC, boostMin}) – shared by all TVs – and comfort(id), eco(id). */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var POLL = 60000;
  // v50.1: comfort, eco and the boost as settings, shared by all TVs (heatCfg) – BOOST_C / BOOST_MIN read from it
  var DEF = { comfort: 21, eco: 18, boostC: 23, boostMin: 30 }, cfgC = null, cfgAt = 0;
  function hcfg() { if (!cfgC || Date.now() - cfgAt > 2000) { cfgC = Object.assign({}, DEF, Z.load('heatCfg', {}) || {}); cfgAt = Date.now(); } return cfgC; }
  var BOOST = { get c() { return hcfg().boostC; }, get min() { return hcfg().boostMin; } };
  var devs = [], hub = Z.load('kasa', null), msg = '', busy = false, lastOk = 0, timer = null, fails = 0;
  var hooks = [];

  function login() { return Z.load('kasaLogin', null); }
  function linked() { var l = login(); return !!(l && l.user && l.pass); }

  /** The nickname comes base64-encoded (UTF-8). */
  function nick(s) {
    try { return decodeURIComponent(escape(atob(String(s || '')))); } catch (e) { return String(s || ''); }
  }
  /** Which room a thermostat is in – from its name in the Kasa app (BZ / SZ / WZ / Küche …). */
  function roomOf(name) {
    var n = name.toLowerCase();
    if (/\bbz\b|bad/.test(n)) return 'bath';
    if (/\bsz\b|schlaf/.test(n)) return 'bed';
    if (/\bwz\b|wohn/.test(n)) return 'living';
    if (/küche|kueche|kitchen/.test(n)) return 'kitchen';
    return '';
  }
  function norm(c) {
    var name = nick(c.nickname) || 'Thermostat', st = c.trv_states || [];
    return {
      id: String(c.device_id || ''), name: name, room: roomOf(name), model: c.model || 'KE100',
      temp: typeof c.current_temp === 'number' ? c.current_temp : null,
      target: typeof c.target_temp === 'number' ? c.target_temp : null,
      heating: st.indexOf('heating') >= 0 && !c.frost_protection_on,
      off: !!c.frost_protection_on,                                   // "aus" in the Kasa app = only frost protection
      battery: typeof c.battery_percentage === 'number' ? c.battery_percentage : null, low: !!c.at_low_battery,
      offline: c.status && c.status !== 'online',
      min: c.min_control_temp || 5, max: c.max_control_temp || 30, offset: c.temp_offset || 0,
      boost: boostOf(String(c.device_id || ''))
    };
  }

  // ------------------------------------------------------------ boost: a while warmer, then back to what it was
  function boosts() { return Z.load('kasaBoost', {}) || {}; }
  function boostOf(id) { var b = boosts()[id]; return b && b.until > Date.now() ? b : null; }
  function boostCheck() {
    var all = boosts(), changed = false;
    Object.keys(all).forEach(function (id) {
      var b = all[id];
      if (b.until > Date.now()) return;
      delete all[id]; changed = true;
      var d = get(id);
      if (d && d.target === (b.c || BOOST.c) && b.back != null) call('set', { id: id, params: { target_temp: b.back } }).then(refresh, function () { });   // only if nobody changed it since
    });
    if (changed) Z.save('kasaBoost', all);
  }

  // ------------------------------------------------------------ talking to the hub (WebBridge → KasaHub.java)
  function cfg() {
    var l = login() || {};
    return JSON.stringify({ ip: hub && hub.ip || '', scheme: hub && hub.scheme || '', https: !!(hub && hub.https), port: hub && hub.port || 0, lv: hub && hub.lv || 2, user: l.user || '', pass: l.pass || '' });
  }
  function call(op, arg) {
    if (DEMO) return demoCall(op, arg);
    if (!N || !N.kasaCall) return Promise.reject(new Error('Nur auf dem Fire TV'));
    return Z.nativeAsync('kasaCall', cfg(), op, arg ? JSON.stringify(arg) : '').then(function (t) { return JSON.parse(t); }, function (e) {
      var m = String(e && e.message || e);
      if (m.indexOf('auth:') === 0) { msg = m.slice(5); changed(); }
      throw new Error(m.replace(/^auth:/, ''));
    });
  }
  /** Find the hub: one known address first (it answers discovery directly), else broadcast. */
  function find() {
    if (DEMO) { hub = { ip: '192.168.1.50', model: 'KH100(EU)', scheme: 'KLAP', https: false, port: 80, lv: 2 }; return Promise.resolve(hub); }
    if (!N || !N.kasaDiscover) return Promise.reject(new Error('Nur auf dem Fire TV'));
    var tryOne = function (ip) {
      return Z.nativeAsync('kasaDiscover', ip, 1500).then(JSON.parse).then(function (list) {
        return list.filter(function (d) { return /KASAHUB|TAPOHUB/i.test(d.type) || /^KH|^H1/i.test(d.model); })[0] || null;
      });
    };
    var fixed = Z.load('kasaIp', '');
    return (fixed ? tryOne(fixed) : Promise.resolve(null)).then(function (h) { return h || tryOne(''); }).then(function (h) {
      if (!h && fixed) h = { ip: fixed, model: 'KH100', scheme: '', https: false, port: 80, lv: 2 };   // no answer: try it anyway
      if (!h) throw new Error('Kein Kasa-Hub im WLAN gefunden');
      hub = h; Z.save('kasa', h);
      return h;
    });
  }
  function refresh() {
    if (!linked() && !DEMO) { msg = 'Nicht angemeldet – Handy-App → Mehr → Heizung'; changed(); return Promise.resolve(); }
    if (busy) return Promise.resolve();
    busy = true;
    var p = hub && hub.ip ? Promise.resolve(hub) : find();
    return p.then(function () { return call('children'); }).then(function (list) {
      devs = (list || []).filter(function (c) { return /KE100|trv/i.test((c.model || '') + ' ' + (c.category || '')); }).map(norm);
      lastOk = Date.now(); fails = 0; msg = '';
      boostCheck();
    }).catch(function (e) {
      fails++;
      msg = e.message;
      if (fails === 2 && hub && !Z.load('kasaIp', '')) { hub = null; Z.save('kasa', null); }   // look again (new address?) next time
    }).then(function () { busy = false; changed(); });
  }
  function changed() {
    hooks.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
    if (Z.floorplan && Z.floorplan.update) Z.floorplan.update();
    if (Z.phoneSnap) Z.phoneSnap();
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () { refresh().then(schedule); }, Z.phoneWatching && Z.phoneWatching() ? 20000 : Z.houseMode && Z.houseMode('away') ? POLL * 3 : POLL);
  }

  // ------------------------------------------------------------ actions
  function get(id) { return devs.filter(function (d) { return d.id === id; })[0] || null; }
  function setTarget(id, t) {
    var d = get(id);
    if (!d) return Promise.reject(new Error('Thermostat nicht gefunden'));
    t = Math.round(Math.max(d.min, Math.min(d.max, +t)) * 2) / 2;
    var before = d.target, wasOff = d.off;
    d.target = t; d.heating = d.temp != null && d.temp < t; d.off = false; changed();
    var params = wasOff ? { frost_protection_on: false } : null;          // a new target also switches it back on
    return call('set', { id: id, params: { target_temp: t } }).then(function () {
      if (params) return call('set', { id: id, params: params });
    }).then(function () { setTimeout(refresh, 2500); }, function (e) { d.target = before; changed(); Z.toast(d.name + ': ' + e.message); });
  }
  function step(id, dir) { var d = get(id); if (d && d.target != null) return setTarget(id, d.target + (dir > 0 ? 1 : -1)); return Promise.resolve(); }
  /** Boost: BOOST_C for BOOST_MIN minutes, then back to the target it had (unless it was changed meanwhile). Again = stop. */
  function boost(id) {
    var d = get(id), all = boosts();
    if (!d) return Promise.resolve();
    if (all[id] && all[id].until > Date.now()) { var back = all[id].back; delete all[id]; Z.save('kasaBoost', all); d.boost = null; return setTarget(id, back != null ? back : 20); }
    all[id] = { until: Date.now() + BOOST.min * 60000, back: d.target, c: BOOST.c };
    Z.save('kasaBoost', all);
    d.boost = all[id];
    Z.toast(d.name + ': ' + String(BOOST.c).replace('.', ',') + ' °C für ' + BOOST.min + ' Min');
    return setTarget(id, BOOST.c);
  }
  /** Off = frost protection only (as "aus" in the Kasa app); on = back to its target. */
  function frost(id, on) {
    var d = get(id);
    if (!d) return Promise.resolve();
    d.off = !!on; d.heating = false; changed();
    return call('set', { id: id, params: { frost_protection_on: !!on } }).then(function () { setTimeout(refresh, 2500); }, function (e) { d.off = !on; changed(); Z.toast(d.name + ': ' + e.message); });
  }

  /** v44.8 test: find the hub, sign in, read the thermostats – the steps as text (for the TV and the phone). */
  function test() {
    var steps = [];
    msg = 'Test läuft …'; changed();
    hub = null; Z.save('kasa', null);
    return find().then(function (h) {
      steps.push('Hub gefunden: ' + (h.model || 'KH100') + ' · ' + h.ip + ' · ' + (h.scheme || 'Verschlüsselung unbekannt') + (h.https ? ' (HTTPS)' : ''));
      if (!linked()) throw new Error('Nicht angemeldet – Handy-App → Mehr → Heizung → TP-Link-Anmeldung');
      return call('children');
    }).then(function (list) {
      devs = (list || []).map(norm); lastOk = Date.now(); msg = '';
      steps.push('Angemeldet · ' + devs.length + ' Thermostat' + (devs.length === 1 ? '' : 'e'));
      devs.forEach(function (d) { steps.push(d.name + ': ' + text(d)); });
    }).catch(function (e) {
      msg = e.message;
      steps.push('⚠ ' + e.message);
      if (/unsupported|TPAP|HTTP 4|Handshake/i.test(e.message)) steps.push('Tipp: In der Kasa-App unter Me → Third-Party Compatibility einschalten, dann nochmal testen.');
    }).then(function () { changed(); Z.heating.lastTest = steps; return steps; });
  }

  function fmt(t) { return t == null ? '–' : String(t).replace('.', ','); }
  function text(d) {
    if (!d) return 'nicht gefunden';
    if (d.offline) return 'nicht erreichbar';
    if (d.off) return fmt(d.temp) + ' °C · aus (Frostschutz)';
    return fmt(d.temp) + ' °C · Ziel ' + fmt(d.target) + ' °C' + (d.boost ? ' · Boost' : d.heating ? ' · heizt' : '') + (d.low ? ' · Batterie schwach' : '');
  }

  // ------------------------------------------------------------ preview (browser ?demo)
  var demo = null;
  function demoCall(op, arg) {
    if (!demo) demo = [['BZ Heizung', 20.7, 18, 100], ['SZ Heizung', 21.1, 21, 100], ['WZ Rechts', 22.8, 21, 90]].map(function (x, i) {
      return { device_id: 'demo' + i, model: 'KE100', category: 'kasa.subg.trv', nickname: btoa(x[0]), current_temp: x[1], target_temp: x[2], frost_protection_on: false,
        trv_states: x[1] < x[2] ? ['heating'] : [], battery_percentage: x[3], at_low_battery: false, status: 'online', min_control_temp: 5, max_control_temp: 30 };
    });
    if (op === 'children') return Promise.resolve(JSON.parse(JSON.stringify(demo)));
    if (op === 'set') {
      var c = demo.filter(function (x) { return x.device_id === arg.id; })[0];
      if (c) { Object.assign(c, arg.params); c.trv_states = !c.frost_protection_on && c.current_temp < c.target_temp ? ['heating'] : []; }   // as the KE100 reports it
      return Promise.resolve({ error_code: 0 });
    }
    return Promise.resolve({ error_code: 0 });
  }

  Z.heating = {
    list: function () { return devs.slice(); },
    get: get, text: text, set: setTarget, step: step, boost: boost, frost: frost, test: test,
    // v50.1: the settings (shared) and one-press targets
    cfg: function () { return Object.assign({}, hcfg()); },
    setCfg: function (o) {
      var c = Object.assign({}, hcfg()), lim = { comfort: [15, 26], eco: [10, 22], boostC: [18, 30], boostMin: [10, 180] };
      Object.keys(lim).forEach(function (k) { if (o && o[k] != null && isFinite(+o[k])) c[k] = Math.max(lim[k][0], Math.min(lim[k][1], Math.round(+o[k] * 2) / 2)); });
      if (c.boostMin) c.boostMin = Math.round(c.boostMin);
      Z.save('heatCfg', { comfort: c.comfort, eco: c.eco, boostC: c.boostC, boostMin: c.boostMin }); cfgAt = 0; changed();
    },
    comfort: function (id) { return setTarget(id, hcfg().comfort); },
    eco: function (id) { return setTarget(id, hcfg().eco); },
    refresh: function () { return refresh(); },
    linked: linked,
    /** For the phone: never the password. */
    status: function () {
      return { linked: linked(), user: linked() ? String(login().user).replace(/^(.).*(@.*)$/, '$1…$2') : '', hub: hub ? { ip: hub.ip, model: hub.model || '', scheme: hub.scheme || '' } : null,
        fixedIp: Z.load('kasaIp', ''), msg: msg, at: lastOk, boostC: BOOST.c, boostMin: BOOST.min, comfortC: hcfg().comfort, ecoC: hcfg().eco, test: Z.heating.lastTest || null,
        list: devs.map(function (d) { return Object.assign({ text: text(d) }, d); }) };
    },
    /** From the phone: the TP-Link login (and optionally the hub's fixed address). */
    setLogin: function (user, pass, ip) {
      user = String(user || '').trim(); pass = String(pass || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user) || pass.length < 1 || pass.length > 128) { Z.toast('TP-Link-Anmeldung: E-Mail oder Passwort fehlt'); return Promise.resolve(); }
      Z.save('kasaLogin', { user: user, pass: pass });
      if (ip != null) Z.heating.setIp(ip);
      msg = ''; return test();
    },
    setIp: function (ip) {
      ip = String(ip || '').trim();
      if (ip && !/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return Z.toast('Hub-Adresse ungültig');
      Z.save('kasaIp', ip); hub = null; Z.save('kasa', null);
    },
    logout: function () { Z.save('kasaLogin', null); Z.save('kasa', null); hub = null; devs = []; msg = ''; Z.heating.lastTest = null; changed(); },
    onChange: function (fn) { hooks.push(fn); },
    lastTest: null
  };

  if (linked() || DEMO) setTimeout(function () { refresh().then(schedule); }, DEMO ? 300 : 4000);
  else schedule();

  // ------------------------------------------------------------ v50.1: the climate's history (for the Luft & Temperatur page)
  // Every 10 minutes: each room's temperature and whether it heats, the purifier's PM2.5, outside – 48 hours, on this TV.
  var LOGK = 'climateLog', STEP = 600000, KEEP = 48 * 3600000;
  function logNow() {
    var row = { t: Date.now(), r: {}, h: {} };
    devs.forEach(function (d) { if (d.room && d.temp != null && !d.offline && row.r[d.room] == null) { row.r[d.room] = d.temp; row.h[d.room] = d.heating && !d.off ? 1 : 0; } });
    var pu = Z.purifier && Z.purifier.list ? Z.purifier.list()[0] : null;
    if (pu && !pu.offline && pu.pm && pu.pm.pm25 != null) row.pm = pu.pm.pm25;
    var w = Z.weatherNow ? Z.weatherNow() : null;
    if (w && w.temp != null) row.o = +w.temp;
    if (!Object.keys(row.r).length && row.pm == null && row.o == null) return;
    var l = (Z.load(LOGK, []) || []).filter(function (x) { return row.t - x.t < KEEP; });
    l.push(row); Z.save(LOGK, l);
  }
  function logTick() { var l = Z.load(LOGK, []) || [], last = l.length ? l[l.length - 1].t : 0; if (Date.now() - last >= STEP - 5000) logNow(); }
  setTimeout(function () { logTick(); setInterval(logTick, 60000); }, DEMO ? 1500 : 90000);
  if (DEMO && !(Z.load(LOGK, []) || []).length) {                     // a day of made-up history for the demo
    var dl = [], t0 = Date.now() - 24 * 3600000;
    for (var k = 0; k < 144; k++) {
      var t = t0 + k * STEP, hr = new Date(t).getHours() + new Date(t).getMinutes() / 60, warm = hr > 6 && hr < 23;
      dl.push({ t: t, r: { living: +(21 + (warm ? 1.6 : 0) + Math.sin(k / 9) * .4).toFixed(1), bed: +(19.5 + (hr > 21 || hr < 7 ? 1.4 : 0) + Math.cos(k / 11) * .3).toFixed(1), bath: +(20 + Math.sin(k / 7) * .6).toFixed(1) },
        h: { living: warm && k % 6 < 2 ? 1 : 0, bed: hr > 21 && k % 5 < 2 ? 1 : 0, bath: k % 8 < 2 ? 1 : 0 }, pm: Math.max(1, Math.round(4 + 6 * Math.max(0, Math.sin((hr - 18) / 2)) + (k % 7))), o: +(3 + 4 * Math.sin((hr - 9) / 24 * Math.PI * 2)).toFixed(1) });
    }
    Z.save(LOGK, dl);
  }
  /** {rooms: {id: [[t, °C]…]}, heat: {id: [[t, 0|1]…]}, pm: [[t, µg/m³]…], out: [[t, °C]…]} for the last `hours` (default 24),
   * every `every` minutes (default 10: as recorded; 30 for the phone). */
  Z.climate = {
    history: function (hours, every) {
      var from = Date.now() - (hours || 24) * 3600000, step = (every || 10) * 60000, out = { rooms: {}, heat: {}, pm: [], out: [], from: from, to: Date.now() }, lastT = 0;
      (Z.load(LOGK, []) || []).forEach(function (x) {
        if (x.t < from || x.t - lastT < step - 5000) return;
        lastT = x.t;
        Object.keys(x.r || {}).forEach(function (r) { (out.rooms[r] = out.rooms[r] || []).push([x.t, x.r[r]]); (out.heat[r] = out.heat[r] || []).push([x.t, (x.h || {})[r] || 0]); });
        if (x.pm != null) out.pm.push([x.t, x.pm]);
        if (x.o != null) out.out.push([x.t, x.o]);
      });
      return out;
    }
  };
})();
