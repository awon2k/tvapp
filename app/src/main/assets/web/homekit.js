/* TV2K – v48: Apple Home & Siri. One TV of the house runs a HomeKit bridge (HomeKit.java); this file decides what
 * it shows – lights, moods, radiators, the air purifier, the Ambilight, the Hisense, the Xbox, the robot and the own
 * commands – and carries out what Home or Siri switches. Which devices are shown, their Siri names and the own commands
 * are set on the phone (Einstellungen → Apple Home & Siri) and kept in "hapCfg", which every TV of the house shares. */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var NATIVE = !!(N && N.hapInfo);
  var demoInfo = { tv: 'demo-tv', running: false, code: '482-61-937', uri: 'X-HM://0026ACUBNTV2K', pairings: [], paired: false, sessions: 0, error: '' };

  // ------------------------------------------------------------ the shared settings
  // { host: tv id running the bridge ('' = none), aids: {key: n}, next: n, names: {key: text}, hidden: {key: true},
  //   kinds: {key: 'light'|'switch'|'purifier'}, cmds: [{id, name, steps: [...]}] }
  function cfg() {
    var c = Z.load('hapCfg', null) || {};
    return { host: c.host || '', aids: c.aids || {}, next: c.next || 2, names: c.names || {}, hidden: c.hidden || {}, kinds: c.kinds || {}, cmds: Array.isArray(c.cmds) ? c.cmds : [] };
  }
  function saveCfg(c) { Z.save('hapCfg', c); }
  function info() {
    if (!NATIVE) return demoInfo;
    try { return JSON.parse(N.hapInfo()); } catch (e) { return {}; }
  }
  function here() { var c = cfg(), i = info(); return !!c.host && c.host === i.tv; }
  /** v48.2: a TV that does not run the house's bridge can show itself on its own ("TV2K Schlafzimmer"): its TV, sound, sleep timer. */
  function solo() { return !here() && !!Z.load('hapSolo', false); }
  function running() { return here() || solo(); }
  var LOCAL = /^(tv:|music:here$|soundbar$|sleep$|saver$)/;

  // ------------------------------------------------------------ v48.4: house modes Home sets (HomePod automations)
  var MODES = [['away', 'Abwesend'], ['night', 'Nacht'], ['air', 'Lüften']];
  var modeCache = null, modeAt = 0;
  function modes() { if (Date.now() - modeAt > 1000) { modeCache = Z.load('hapModes', {}) || {}; modeAt = Date.now(); } return modeCache; }
  Z.houseMode = function (id) { return !!modes()[id]; };
  function setMode(id, on) {
    var m = modes();
    if (!!m[id] === !!on) return;
    m = Object.assign({}, m);
    m[id] = !!on;
    Z.save('hapModes', m);
    modeCache = m; modeAt = Date.now();                                     // shared: every TV follows
    applyModes();
  }
  var lastModes = null;
  function applyModes() {
    var m = modes(), was = lastModes;
    lastModes = { away: !!m.away, night: !!m.night, air: !!m.air };
    document.body.classList.toggle('night-mode', lastModes.night);
    if (!was) return;                                           // the page just loaded: no switching
    if (lastModes.away && !was.away) {
      logLine('Abwesend an – Fernseher aus, weniger Abfragen');
      var hi = Z.hisense && Z.hisense.snap();
      if (hi && hi.paired && hi.connected) Z.hisense.power(false);
      if (screenOn() && N && N.hapKey) N.hapKey('poweroff');
    }
    if (!lastModes.away && was.away) {
      logLine('Abwesend aus – alles wird frisch gelesen');
      if (Z.lights && Z.lights.refreshAll) Z.lights.refreshAll();
      [Z.purifier, Z.heating, Z.robot].forEach(function (x) { if (x && x.refresh) x.refresh(); });
    }
    if (lastModes.night && !was.night) {
      logLine('Nacht an');
      var amb = Z.ambilight && Z.ambilight.status();
      if (amb && amb.on) Z.lights.toggle('wiz-ambilight');
      var sb = sbDev();
      if (sb && sb.on && sb.volume > 15) Z.soundbar.act('sb', 'volume', 15);
    }
    if (lastModes.air !== was.air) { logLine(lastModes.air ? 'Lüften an' : 'Lüften aus'); if (lastModes.air) Z.toast('Bitte lüften – Luftfeuchte hoch'); }
    markDirty(300);
  }

  // ------------------------------------------------------------ v48.4: what Home/Siri did (phone: Apple Home & Siri)
  /** v50.5: Home asks which device an accessory is (accessory settings → "Identify accessory"): TV2K says it and blinks a light. */
  function identify(aid, name) {
    var key = aidKey[aid] || '', id = key.indexOf('light:') === 0 ? key.slice(6) : '';
    logLine('Home: „Identifizieren“ Nr. ' + aid + ' → ' + name + (key ? ' (' + key + ')' : ''));
    Z.toast('Apple Home zeigt auf: ' + name + ' (Nr. ' + aid + ')');
    if (id && Z.lights && Z.lights.toggle) { Z.lights.toggle(id); setTimeout(function () { Z.lights.toggle(id); }, 1500); }
  }
  function logLine(text) {
    var l = Z.load('hapLog', []) || [];
    l.unshift({ t: Date.now(), x: String(text).slice(0, 90) });
    Z.save('hapLog', l.slice(0, 40));
  }
  var labels = {}, aidKey = {};                                // "aid.iid" → [device name, what]; aid → device key
  /** v49.3: Home's light switching, kept 3 weeks (shared) – the Licht page shows the rules it follows from it. */
  function lightLog(key, on) {
    var l = (Z.load('hapLightLog', []) || []).filter(function (e) { return Date.now() - e.t < 21 * 864e5; });
    l.unshift({ k: key, on: !!on, t: Date.now() });
    Z.save('hapLightLog', l.slice(0, 400));
  }
  var WHAT = { '25': '', 'B0': '', '8': 'Helligkeit', '13': 'Farbe', '2F': 'Farbe', '35': 'Ziel', '33': 'Modus', '29': 'Stufe', 'A8': 'Auto', 'E7': 'Eingang', 'E1': 'Taste', '11A': 'Stumm', 'EA': 'Lautstärke', 'E3': 'Name' };
  function describe(aid, iid, v) {
    var lb = labels[aid + '.' + iid];
    if (!lb) return 'Gerät ' + aid + '.' + iid + ' = ' + v;
    var w = lb[1], val = typeof v === 'boolean' || ((w === '' || w === 'Stumm') && (v === 0 || v === 1)) ? (+v ? 'an' : 'aus')
      : w === 'Ziel' ? String(v).replace('.', ',') + ' °C' : w === 'Helligkeit' || w === 'Stufe' ? v + ' %' : String(v);
    return lb[0] + ' · ' + (w ? w + ' ' : '') + val;
  }

  // ------------------------------------------------------------ v48.4: update Home when something changed, not every 3 s
  var dirtyTimer = null;
  function markDirty(ms) {
    if (dirtyTimer) return;
    dirtyTimer = setTimeout(function () { dirtyTimer = null; push(); }, ms || 800);
  }

  // ------------------------------------------------------------ what TV2K has, as HomeKit sees it
  // each: { key, kind, kinds, def (TV2K's name), type label for the phone, state getters, write handler }
  function devices() {
    var out = [];
    var L = Z.lights;
    (L ? L.list() : []).forEach(function (l) {
      out.push({ key: 'light:' + l.id, kind: 'light', kinds: ['light', 'switch'], def: l.name, label: l.id === 'wiz-ambilight' ? 'Ambilight' : 'Licht', d: l });
    });
    (L && L.moods ? L.moods() : []).forEach(function (m) {
      if (m.id === 'aus') return;                                  // "Alles aus" is the "Alle Lichter" switch
      out.push({ key: 'mood:' + m.id, kind: 'momentary', kinds: ['momentary'], def: 'Stimmung ' + m.name, label: 'Stimmung', d: m, defHidden: true });   // v48.1: owner – no scenes in Home
    });
    if (L && L.list().length) out.push({ key: 'lights:all', kind: 'switch', kinds: ['switch'], def: 'Alle Lichter', label: 'Alle Lichter', d: null });
    var hs = Z.floorplan && Z.floorplan.heaters ? Z.floorplan.heaters() : [];
    hs.forEach(function (h) { out.push({ key: 'heat:' + h.id, kind: 'thermostat', kinds: ['thermostat'], def: h.name, label: 'Heizung', d: h.d }); });
    var airs = Z.purifier ? Z.purifier.list() : [], hasLevoit = airs.some(function (p) { return p.brand === 'levoit'; });
    airs.forEach(function (p) {   // v48.1: with a Levoit there, the returned Govee purifier (still in the Govee account) starts hidden
      var old = p.brand !== 'levoit' && (hasLevoit || p.offline);
      out.push({ key: 'air:' + p.id, kind: 'purifier', kinds: ['purifier', 'switch'], def: p.name, label: 'Luftreiniger', d: p, defHidden: old });
      if ((p.choices || []).some(function (c) { return /schlaf|sleep/i.test(c.label); }))
        out.push({ key: 'air:sleep:' + p.id, kind: 'switch', kinds: ['switch'], def: p.name + ' Schlafmodus', label: 'Luftreiniger', d: p, defHidden: old });
    });
    var amb = Z.ambilight && Z.ambilight.status();
    if (amb && amb.known) {
      out.push({ key: 'amb:sync', kind: 'switch', kinds: ['switch'], def: 'TV-Sync', label: 'Ambilight', d: amb });
      (amb.scenes || []).forEach(function (sc) { out.push({ key: 'amb:scene:' + sc.id, kind: 'momentary', kinds: ['momentary'], def: 'Ambilight ' + sc.name, label: 'Ambilight', d: sc, defHidden: true }); });
    }
    hs.forEach(function (h) { out.push({ key: 'heat:boost:' + h.id, kind: 'switch', kinds: ['switch'], def: 'Boost ' + h.name, label: 'Heizung', d: h.d }); });
    var hi = Z.hisense && Z.hisense.snap();
    if (!(hi && hi.paired)) out.push({ key: 'tv:firetv', kind: 'television', kinds: ['television'], def: 'Fernseher', label: 'Fernseher', d: null });
    if (hi && hi.paired) {
      // v48.1: a real TV in Home – on/off, the inputs (Fire TV, Xbox, HDMI …), volume and the iPhone's remote
      out.push({ key: 'tv:power', kind: 'television', kinds: ['television', 'switch'], def: 'Fernseher', label: 'Fernseher', d: hi });
      if (Z.xbox) out.push({ key: 'tv:xbox', kind: 'switch', kinds: ['switch'], def: 'Xbox', label: 'Fernseher', d: Z.xbox.status() });
    }
    var rb = Z.robot && Z.robot.status();
    if (rb && rb.configured) {
      out.push({ key: 'robot', kind: 'switch', kinds: ['switch'], def: 'Saugroboter', label: 'Saugroboter', d: rb });
      out.push({ key: 'robot:pause', kind: 'switch', kinds: ['switch'], def: 'Saugroboter Pause', label: 'Saugroboter', d: rb });
      out.push({ key: 'robot:find', kind: 'momentary', kinds: ['momentary'], def: 'Saugroboter finden', label: 'Saugroboter', d: rb });
      // v48.1: one switch per room – "Küche saugen"; rooms without an own name start hidden
      (rb.rooms || []).forEach(function (r) {
        out.push({ key: 'robot:room:' + r.seg, kind: 'switch', kinds: ['switch'], def: r.name + ' saugen', label: 'Saugroboter', d: { robot: rb, room: r }, defHidden: /^Raum \d+$/.test(r.name) });
      });
    }
    // v48.2: music – one per room TV2K plays in (this TV, Sonos, Spotify devices); kept once seen, so Home keeps its room
    var mus = musicRooms();
    mus.forEach(function (r) { out.push({ key: 'music:' + r.id, kind: 'speaker', kinds: ['speaker', 'switch'], def: 'Musik ' + r.name, label: 'Musik', d: r }); });
    var sb = sbDev();
    if (sb) out.push({ key: 'soundbar', kind: 'speaker', kinds: ['speaker', 'switch'], def: 'Soundbar', label: 'Musik', d: sb });
    // v48.3: the outside temperature (TV2K's weather) – for Home automations once a home hub is there ("Draußen unter 0 °C")
    var wx = Z.weatherNow && Z.weatherNow();
    if (wx && wx.temp != null) out.push({ key: 'weather:temp', kind: 'sensor', kinds: ['sensor'], def: 'Draußen', label: 'Wetter', d: wx });
    out.push({ key: 'sleep', kind: 'switch', kinds: ['switch'], def: 'Sleep-Timer', label: 'Fernseher', d: null });
    out.push({ key: 'saver', kind: 'momentary', kinds: ['momentary'], def: 'Bildschirmschoner', label: 'Fernseher', d: null });
    if (window.guestWifi && guestWifi.ready()) out.push({ key: 'guest', kind: 'momentary', kinds: ['momentary'], def: 'Gäste-WLAN', label: 'Fernseher', d: null });
    MODES.forEach(function (md) { out.push({ key: 'mode:' + md[0], kind: 'switch', kinds: ['switch'], def: md[1], label: 'Modus', d: null }); });
    if (solo()) out = out.filter(function (x) { return LOCAL.test(x.key); });
    if (!solo()) cfg().cmds.forEach(function (c) { out.push({ key: 'cmd:' + c.id, kind: 'momentary', kinds: ['momentary'], def: c.name, label: 'Eigener Befehl', d: c }); });
    var c = cfg();
    out.forEach(function (x) {
      if (c.kinds[x.key] && x.kinds.indexOf(c.kinds[x.key]) >= 0) x.kind = c.kinds[x.key];
      x.name = clean(c.names[x.key] || x.def);
      x.shown = c.hidden[x.key] != null ? !c.hidden[x.key] : !x.defHidden;
    });
    return out;
  }
  /** Siri names: letters, digits, spaces – no emoji or symbols (Home refuses them). */
  function clean(s) { return String(s || '').replace(/[^\p{L}\p{N} '’.,-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 64) || 'Gerät'; }

  // ------------------------------------------------------------ the accessory database
  var pulse = {};          // momentary switches: on for a moment after Home switched them
  var handlers = {};       // "aid.iid" → function (value)

  function hexToHs(hex) {
    var n = parseInt(String(hex || '#ffffff').slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = Math.round(h * 60); if (h < 0) h += 360;
    return [h, mx ? Math.round(d / mx * 100) : 0];
  }
  function hsToRgb(h, s) {
    s /= 100; var c = s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = 1 - c, rgb;
    rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return Math.round((rgb[0] + m) * 255) << 16 | Math.round((rgb[1] + m) * 255) << 8 | Math.round((rgb[2] + m) * 255);
  }
  function pmQuality(pm) { return pm == null ? 0 : pm <= 12 ? 1 : pm <= 35 ? 2 : pm <= 55 ? 3 : pm <= 150 ? 4 : 5; }
  function manual(p) { return (p.choices || []).filter(function (c) { return !/auto/i.test(c.label); }); }
  function autoChoice(p) { return (p.choices || []).filter(function (c) { return /auto/i.test(c.label); })[0] || null; }

  var colorWait = {};
  function setHueSat(id, which, v) {
    var w = colorWait[id] || (colorWait[id] = {});
    w[which] = v;
    clearTimeout(w.t);
    w.t = setTimeout(function () {                                  // Home sends hue and saturation as two values: one colour
      var l = (Z.lights.list().filter(function (x) { return x.id === id; })[0]) || {};
      var hs = hexToHs(l.color);
      var h = w.h != null ? w.h : hs[0], s = w.s != null ? w.s : hs[1];
      delete colorWait[id];
      if (s < 8) Z.lights.setColor(id, { ct: 4000 }); else Z.lights.setColor(id, { rgb: hsToRgb(h, s) });
    }, 150);
  }

  function sbDev() { var st = Z.soundbar && Z.soundbar.status(); return st && st.devices && st.devices[0] || null; }
  /** Music rooms from Ton; once seen they stay (as "off") so Home does not drop them when a speaker sleeps. */
  function musicRooms() {
    var now = Z.ton ? Z.ton.rooms() : [], key = solo() ? 'hapSoloMusic' : 'hapMusic', seen = Z.load(key, {}) || {}, changed = false;
    now.forEach(function (r) { if (seen[r.id] !== r.name) { seen[r.id] = r.name; changed = true; } });
    if (changed) Z.save(key, seen);
    return Object.keys(seen).map(function (id) {
      var r = now.filter(function (x) { return x.id === id; })[0];
      return r || { id: id, name: seen[id], playing: false, volume: null, gone: true };
    }).filter(function (r) { return !solo() || r.id === 'here'; });
  }
  /** Apps as TV inputs: the TV2K start page and the favourites (stable numbers from the package name). */
  function appInputs(firstIdent) {
    var favs = (Z.state.favorites || []).slice(0, 10), apps = Z.state.apps || [];
    var list = [{ id: '', kind: 'home', label: 'TV2K', ident: firstIdent }];
    favs.forEach(function (pkg) {
      var a = apps.filter(function (x) { return x.pkg === pkg; })[0];
      if (!a) return;
      var n = 0; for (var i = 0; i < pkg.length; i++) n = (n * 31 + pkg.charCodeAt(i)) % 90000;
      list.push({ id: pkg, kind: 'app', label: clean(a.label), ident: 1000 + n });
    });
    return list;
  }
  /** v48.9: inputs Home has seen stay (labels updated), new ones are added at the end – at most 18. */
  function stableInputs(key, now) {
    var old = Z.load(key, []) || [], out = old.slice(), changed = false;
    now.forEach(function (q) {
      var at = -1;
      out.forEach(function (o, i) { if (o.ident === q.ident) at = i; });
      if (at < 0) { if (out.length < 18) { out.push(q); changed = true; } }
      else if (out[at].label !== q.label || out[at].id !== q.id || out[at].kind !== q.kind) { out[at] = q; changed = true; }
    });
    if (changed) Z.save(key, out);
    return out;
  }
  function openApp(pkg, viaHisense) {
    var go = function () { if (pkg) Z.launch(pkg); else if (N && N.openZuhause) N.openZuhause(''); };
    var cur = viaHisense && Z.hisense.current ? Z.hisense.current() : null;
    if (viaHisense && !(cur && cur.kind === 'fire')) { Z.hisense.fire(); setTimeout(go, 1500); } else go();
  }
  function screenOn() { return N && N.screenOn ? !!N.screenOn() : true; }
  function tvService(a, x, on, ins, activeIdent, onPower, onInput) {
    var linked = ins.map(function (q, k) { return 50 + k * 10; }).concat([40]);
    var out = [{ iid: 8, type: 'D8', primary: true, linked: linked, characteristics: [
      ch(a, 9, 'B0', 'uint8', RW, on ? 1 : 0, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }, function (v) { onPower(!!+v); }),
      ch(a, 10, 'E7', 'uint32', RW, activeIdent, null, function (v) { var q = ins.filter(function (y) { return y.ident === +v; })[0]; if (q) onInput(q); }),
      ch(a, 11, 'E3', 'string', RW, x.name, { maxLen: 64 }, function (v) { rename(x.key, v); }),
      ch(a, 12, 'E8', 'uint8', ['pr', 'ev'], 1, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }),
      ch(a, 13, 'E1', 'uint8', ['pw'], null, { minValue: 0, maxValue: 16 }, function (v) { remoteKey(+v); }),
      ch(a, 14, '23', 'string', ['pr'], x.name)] }];
    out.push({ iid: 40, type: '113', characteristics: [
      ch(a, 41, '11A', 'bool', RW, false, null, function () { Z.phoneAct({ a: 'sound', what: 'mute' }); }),
      ch(a, 42, 'E9', 'uint8', ['pr', 'ev'], 1, { minValue: 0, maxValue: 3 }),
      ch(a, 43, 'EA', 'uint8', ['pw'], null, { minValue: 0, maxValue: 1 }, function (v) { Z.phoneAct({ a: 'sound', dir: +v === 0 ? 1 : -1 }); })] });
    ins.forEach(function (q, k) {
      var b = 50 + k * 10;
      out.push({ iid: b, type: 'D9', characteristics: [
        ch(a, b + 1, '23', 'string', ['pr'], q.label),
        ch(a, b + 2, 'E3', 'string', RW, q.label, { maxLen: 64 }, function () { }),
        ch(a, b + 3, 'DB', 'uint8', ['pr', 'ev'], q.kind === 'tv' ? 2 : q.kind === 'home' ? 1 : q.kind === 'app' ? 10 : 3, { minValue: 0, maxValue: 10 }),
        ch(a, b + 4, 'D6', 'uint8', RW, 1, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }, function () { }),
        ch(a, b + 5, '135', 'uint8', ['pr', 'ev'], 0, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }),
        ch(a, b + 6, 'E6', 'uint32', ['pr'], q.ident)] });
    });
    return out;
  }
  var ch = null, RW = ['pr', 'pw', 'ev'], R = ['pr', 'ev'];   // set by build()
  var robotRoom = null;                       // the room Home last sent the robot to (its switch shows on while it cleans)
  /** The Hisense's inputs for Home: stable numbers from the TV's source ids; the soundbar input is left out. */
  function tvInputs(hi) {
    return (hi.sources || []).filter(function (q) { return q.kind !== 'sound' && q.kind !== 'off'; }).map(function (q) {
      var n = parseInt(q.id, 10);
      if (!(n >= 0)) { n = 0; for (var i = 0; i < String(q.id).length; i++) n = (n * 31 + String(q.id).charCodeAt(i)) % 100000; }
      return { id: q.id, kind: q.kind, label: clean(q.kind === 'xbox' ? 'Xbox' : q.kind === 'fire' ? 'Fire TV' : q.label), ident: n + 1 };
    }).slice(0, 12);
  }
  /** Home's remote keys → this Fire TV (Control Center → Remote). */
  var KEYS = { 0: 'rewind', 1: 'forward', 4: 'up', 5: 'down', 6: 'left', 7: 'right', 8: 'ok', 9: 'back', 10: 'back', 11: 'playpause', 15: 'menu' };
  function remoteKey(k) {
    var name = KEYS[k];
    if (name && N && N.hapKey) N.hapKey(name);
  }

  function build() {
    var c = cfg(), all = devices(), list = all.filter(function (x) { return x.shown; }), changed = false, isSolo = solo();
    var hiddenNow = {};
    all.forEach(function (x) { if (!x.shown) hiddenNow[x.key] = true; });
    if (isSolo) { var la = Z.load('hapSoloAids', {}) || {}; c.aids = la.aids || {}; c.next = la.next || 2; }
    else {
      // v50.5: the accessory numbers belong to the TV running the bridge, kept here only (hapAids). Before, they sat in the
      // shared settings: another TV saving an older copy (a rename on the phone, a hide) brought old numbers back and a
      // lower "next", so a new device got a number Home already knew for another one – Home then switched the wrong device.
      var own = Z.load('hapAids', null);
      if (!own) { own = { aids: c.aids || {}, next: c.next || 2 }; Z.save('hapAids', own); }   // once: take over what there is
      c.aids = Object.assign({}, own.aids || {}); c.next = own.next || 2;
    }
    var maxUsed = 1;                                               // v50.5: a number is never given twice – above all ever used
    Object.keys(c.aids).forEach(function (k) { maxUsed = Math.max(maxUsed, +c.aids[k] || 0); });
    var stk = sticky || Z.load(isSolo ? 'hapSoloSticky' : 'hapSticky', {}) || {};
    Object.keys(stk).forEach(function (k) { var st0 = stk[k]; if (st0 && st0.acc) maxUsed = Math.max(maxUsed, +st0.acc.aid || 0); });
    c.next = Math.max(c.next, maxUsed + 1, +(Z.load(isSolo ? 'hapSoloMax' : 'hapMax', 0)) + 1);
    handlers = {}; labels = {};
    var acc = [], vals = [];
    var keyOfAid = {};
    if (!sticky) sticky = Z.load(isSolo ? 'hapSoloSticky' : 'hapSticky', {}) || {};
    function aidOf(key) {
      // v48.7: a number Home already knows comes back (e.g. the other TV wrote an older copy of the settings)
      if (!c.aids[key] && sticky[key] && sticky[key].acc && !Object.keys(c.aids).some(function (k) { return c.aids[k] === sticky[key].acc.aid; })) { c.aids[key] = sticky[key].acc.aid; c.next = Math.max(c.next, c.aids[key] + 1); changed = true; }
      if (!c.aids[key]) { c.aids[key] = c.next++; changed = true; Z.save(isSolo ? 'hapSoloMax' : 'hapMax', c.next - 1); }
      keyOfAid[c.aids[key]] = key; aidKey[c.aids[key]] = key;
      return c.aids[key];
    }
    ch = function (a, iid, type, format, perms, value, extra, onWrite) {
      var o = { iid: iid, type: type, perms: perms, format: format };
      if (perms.indexOf('pr') >= 0) {
        if (value == null || (typeof value === 'number' && !isFinite(value))) value = format === 'string' ? '' : format === 'bool' ? false : extra && extra.minValue > 0 ? extra.minValue : 0;   // v48.9
        if (format === 'string') value = String(value);
        o.value = value; vals.push(a + '.' + iid + '=' + JSON.stringify(value));
      }
      if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      if (onWrite) { handlers[a + '.' + iid] = onWrite; labels[a + '.' + iid] = [curName, WHAT[type] != null ? WHAT[type] : type]; }
      return o;
    };
    function infoSvc(a, name, model, serial) {
      return { iid: 1, type: '3E', characteristics: [
        ch(a, 2, '14', 'bool', ['pw'], null, null, function () { identify(a, name); }),   // v50.5: Home's "Identify accessory" 
        ch(a, 3, '20', 'string', ['pr'], 'TV2K'),
        ch(a, 4, '21', 'string', ['pr'], model),
        ch(a, 5, '23', 'string', ['pr'], name),
        ch(a, 6, '30', 'string', ['pr'], serial),
        ch(a, 7, '52', 'string', ['pr'], '50.5')] };
    }
    function names(a, x, from) {                                  // the service's name, and the one Home may change
      return [ch(a, from, '23', 'string', ['pr'], x.name),
        ch(a, from + 1, 'E3', 'string', RW, x.name, { maxLen: 64 }, function (v) { rename(x.key, v); })];
    }

    acc.push({ aid: 1, services: [infoSvc(1, bridgeName(), 'TV2K Bridge', 'tv2k'), { iid: 8, type: 'A2', characteristics: [ch(1, 9, '37', 'string', ['pr'], '1.1.0')] }] });

    var curName = 'TV2K';
    list.forEach(function (x) {
      curName = x.name;
      var a = aidOf(x.key), svc = [infoSvc(a, x.name, x.label, x.key.replace(/[^\w:-]/g, '').slice(0, 40) || 'tv2k')];
      var d = x.d || {};
      if (x.key.indexOf('light:') === 0) {
        var id = x.key.slice(6);
        var onW = function (v) {                                    // v50.5: as asked – also when TV2K's picture of the light is wrong
          if (Z.lights.setOn) return Z.lights.setOn(id, !!v);
          var l = Z.lights.list().filter(function (y) { return y.id === id; })[0]; if (l && !!l.on !== !!v) Z.lights.toggle(id);
        };
        if (x.kind === 'switch') svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!d.on, null, onW)].concat(names(a, x, 13)) });
        else {
          var hsv = hexToHs(d.color), chars = [ch(a, 9, '25', 'bool', RW, !!d.on, null, onW)];
          if (d.b != null) chars.push(ch(a, 10, '8', 'int', RW, Math.max(1, Math.min(100, Math.round(d.b) || 1)), { minValue: 0, maxValue: 100, minStep: 1, unit: 'percentage' },
            function (v) { if (+v <= 0) onW(false); else Z.lights.setBrightness(id, +v); }));
          chars.push(ch(a, 11, '13', 'float', RW, hsv[0], { minValue: 0, maxValue: 360, minStep: 1, unit: 'arcdegrees' }, function (v) { setHueSat(id, 'h', +v); }));
          chars.push(ch(a, 12, '2F', 'float', RW, hsv[1], { minValue: 0, maxValue: 100, minStep: 1, unit: 'percentage' }, function (v) { setHueSat(id, 's', +v); }));
          svc.push({ iid: 8, type: '43', primary: true, characteristics: chars.concat(names(a, x, 13)) });
        }
      } else if (x.kind === 'momentary') {
        var on = (pulse[x.key] || 0) > Date.now();
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, on, null, function (v) { if (v) momentary(x); })].concat(names(a, x, 13)) });
      } else if (x.key === 'lights:all') {
        var any = Z.lights.list().some(function (l) { return l.on && !l.offline; });
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, any, null, function (v) { Z.lightsAll(!!v); })].concat(names(a, x, 13)) });
      } else if (x.kind === 'thermostat') {
        var hid = x.key.slice(5), off = !!d.off;
        svc.push({ iid: 8, type: '4A', primary: true, characteristics: [
          ch(a, 9, 'F', 'uint8', R, d.heating && !off ? 1 : 0, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }),
          ch(a, 10, '33', 'uint8', RW, off ? 0 : 1, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }, function (v) { Z.heating.frost(hid, +v === 0); }),
          ch(a, 11, '11', 'float', R, d.temp != null ? Math.round(d.temp * 10) / 10 : (d.target || 20), { minValue: -20, maxValue: 60, minStep: 0.1, unit: 'celsius' }),
          ch(a, 12, '35', 'float', RW, Math.max(d.min || 5, Math.min(d.max || 30, d.target || 20)), { minValue: d.min || 5, maxValue: d.max || 30, minStep: 0.5, unit: 'celsius' },
            function (v) { Z.heating.set(hid, +v); }),
          ch(a, 13, '36', 'uint8', RW, 0, { minValue: 0, maxValue: 1, 'valid-values': [0] }, function () { }),
          ch(a, 14, '23', 'string', ['pr'], x.name),
          ch(a, 15, 'E3', 'string', RW, x.name, { maxLen: 64 }, function (v) { rename(x.key, v); })] });
        if (d.battery != null) svc.push({ iid: 20, type: '96', characteristics: [
          ch(a, 21, '68', 'uint8', R, Math.max(0, Math.min(100, d.battery)), { minValue: 0, maxValue: 100, unit: 'percentage' }),
          ch(a, 22, '8F', 'uint8', R, 2, { minValue: 0, maxValue: 2 }),
          ch(a, 23, '79', 'uint8', R, d.low ? 1 : 0, { minValue: 0, maxValue: 1 })] });
      } else if (x.key.indexOf('air:') === 0 && x.key.indexOf('air:sleep:') !== 0) {
        var pid = x.key.slice(4), m = manual(d), au = autoChoice(d), act = (d.choices || []).filter(function (q) { return q.active; })[0];
        var isAuto = !!(act && au && act.label === au.label), lvl = act && !isAuto ? m.map(function (q) { return q.label; }).indexOf(act.label) : -1;
        var powerW = function (v) { Z.purifier.power(pid, !!+v); };
        if (x.kind === 'switch') {
          svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!d.on, null, powerW)].concat(names(a, x, 13)) });
        } else {
          var step = m.length ? Math.round(100 / m.length * 100) / 100 : 25;
          svc.push({ iid: 8, type: 'BB', primary: true, characteristics: [
            ch(a, 9, 'B0', 'uint8', RW, d.on ? 1 : 0, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }, powerW),
            ch(a, 10, 'A9', 'uint8', R, d.on ? 2 : 0, { minValue: 0, maxValue: 2, 'valid-values': [0, 1, 2] }),
            ch(a, 11, 'A8', 'uint8', RW, isAuto ? 1 : 0, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }, function (v) {
              var q = +v === 1 ? au : (m[Math.max(0, lvl)] || m[Math.floor(m.length / 2)]);
              if (q) Z.purifier.set(pid, q.work, q.value);
            }),
            ch(a, 12, '29', 'float', RW, lvl >= 0 ? Math.min(100, Math.round((lvl + 1) * step)) : (d.on ? 50 : 0), { minValue: 0, maxValue: 100, minStep: step, unit: 'percentage' }, function (v) {
              v = +v;
              if (v <= 0) return powerW(false);
              var q = m[Math.max(0, Math.min(m.length - 1, Math.ceil(v / step - 0.001) - 1))];
              if (q) Z.purifier.set(pid, q.work, q.value);
            }),
            ch(a, 13, '23', 'string', ['pr'], x.name),
            ch(a, 14, 'E3', 'string', RW, x.name, { maxLen: 64 }, function (v) { rename(x.key, v); })] });
          if (d.pm || d.air) svc.push({ iid: 20, type: '8D', characteristics: [
            ch(a, 21, '95', 'uint8', R, pmQuality(d.pm && d.pm.pm25), { minValue: 0, maxValue: 5 }),
            ch(a, 22, 'C6', 'float', R, d.pm && d.pm.pm25 != null ? +d.pm.pm25 : 0, { minValue: 0, maxValue: 1000, minStep: 1 })] });
          if (d.filter != null) svc.push({ iid: 30, type: 'BA', characteristics: [
            ch(a, 31, 'AC', 'uint8', R, d.filter < 10 ? 1 : 0, { minValue: 0, maxValue: 1 }),
            ch(a, 32, 'AB', 'float', R, Math.max(0, Math.min(100, +d.filter)), { minValue: 0, maxValue: 100, minStep: 1 })] });
        }
      } else if (x.key === 'amb:sync') {
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!(d.on && d.mode === 'sync'), null, function (v) {
          if (v) Z.ambilight.sync(); else if (Z.ambilight.status().on) Z.lights.toggle('wiz-ambilight');   // v48.5: never switch it on by "aus"
        })].concat(names(a, x, 13)) });
      } else if (x.key === 'tv:power') {
        var cur = Z.hisense.current ? Z.hisense.current() : null, tvOn = !!(d.connected && !(cur && cur.kind === 'off'));
        if (x.kind === 'switch') {
          svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, tvOn, null, function (v) { Z.hisense.power(!!v); })].concat(names(a, x, 13)) });
        } else {
          // the Hisense's inputs, then the Fire TV's favourite apps (choosing one switches to the Fire TV and opens it)
          var ins = stableInputs('hapTvIns', tvInputs(d).concat(appInputs(90000).filter(function (q) { return q.kind === 'app'; })));
          var lastApp = Z.state.lastApp, active = cur && cur.kind === 'fire' ? ins.filter(function (q) { return q.kind === 'app' && q.id === lastApp; })[0] : null;
          active = active || ins.filter(function (q) { return cur && q.id === cur.id; })[0];
          svc = svc.concat(tvService(a, x, tvOn, ins, active ? active.ident : (ins[0] ? ins[0].ident : 1), function (on) { Z.hisense.power(on); }, function (q) {
            if (q.kind === 'app') return openApp(q.id, true);
            if (q.kind === 'xbox' && Z.xbox) Z.xbox.play(); else if (q.kind === 'fire') Z.hisense.fire(); else Z.hisense.selectId(q.id);
          }));
        }
      } else if (x.key === 'tv:firetv') {
        // a TV without a Hisense link (e.g. the bedroom): on/off over HDMI-CEC like the Fire TV's power key, apps as inputs
        var fins = stableInputs('hapFireIns', appInputs(1)), fla = fins.filter(function (q) { return q.id && q.id === Z.state.lastApp; })[0];
        svc = svc.concat(tvService(a, x, screenOn(), fins, fla ? fla.ident : 1, function (on) { if (N && N.hapKey) N.hapKey(on ? 'poweron' : 'poweroff'); }, function (q) { openApp(q.id, false); }));
      } else if (x.key === 'tv:xbox') {
        // on while the Xbox is awake on the LAN or the Hisense shows it; on = wake it and switch to it, off = back to the Fire TV
        var xOn = !!(Z.xbox.on() || Z.xbox.onTv());
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, xOn, null, function (v) {
          if (v) Z.xbox.play(); else if (Z.xbox.onTv()) Z.hisense.fire();
        })].concat(names(a, x, 13)) });
      } else if (x.key.indexOf('heat:boost:') === 0) {
        var bid = x.key.slice(11);
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!d.boost, null, function (v) {
          var now = (Z.heating.status().list || []).filter(function (y) { return y.id === bid; })[0];
          if (!!(now && now.boost) !== !!v) Z.heating.boost(bid);
        })].concat(names(a, x, 13)) });
      } else if (x.key.indexOf('air:sleep:') === 0) {
        var sid = x.key.slice(10), sl = (d.choices || []).filter(function (q) { return /schlaf|sleep/i.test(q.label); })[0], au2 = autoChoice(d);
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!(d.on && sl && (d.choices || []).some(function (q) { return q.active && q.label === sl.label; })), null, function (v) {
          var now2 = (Z.purifier.list() || []).filter(function (y) { return y.id === sid; })[0] || d;
          var inSleep = !!(now2.on && sl && (now2.choices || []).some(function (q) { return q.active && q.label === sl.label; }));
          if (v) { if (sl && !inSleep) Z.purifier.set(sid, sl.work, sl.value); }
          else if (inSleep) { if (au2) Z.purifier.set(sid, au2.work, au2.value); else Z.purifier.power(sid, false); }   // v48.5: only out of sleep mode
        })].concat(names(a, x, 13)) });
      } else if (x.key === 'robot:pause') {
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!d.paused, null, function (v) {
          var st = Z.robot.status();                          // v48.5: only change what is really so ("alles aus" must not start it)
          if (v && st.cleaning && !st.paused) Z.robot.act('pause'); else if (!v && st.paused) Z.robot.act('start');
        })].concat(names(a, x, 13)) });
      } else if (x.key.indexOf('music:') === 0 || x.key === 'soundbar') {
        var isSb = x.key === 'soundbar', mid = x.key.slice(6);
        var play = isSb ? !!(d.on && !d.offline) : !!d.playing, vol = d.volume != null ? Math.max(0, Math.min(100, Math.round(+d.volume))) : 0;
        var onW2 = function (v) {
          v = !!+v;
          if (isSb) { var sbn = sbDev(); if (sbn && !!sbn.on !== v) Z.soundbar.act('sb', 'power'); return; }
          var r = (Z.ton.rooms() || []).filter(function (y) { return y.id === mid; })[0];
          if (!r || !!r.playing === v) return;
          // v48.12: "Musik an" in a room where nothing plays: Spotify moves there (on this TV: the Fire TV's Spotify app, the
          // Hisense switched to the Fire TV first) – instead of resuming whatever played last on that device
          var S = Z.spotify && Z.spotify.linked && Z.spotify.linked();
          if (v && S && r.spotifyId) {
            if (r.here && Z.hisense && Z.hisense.snap().paired) { var cur = Z.hisense.current ? Z.hisense.current() : null; if (!(cur && cur.kind === 'fire')) Z.hisense.fire(); }
            return Z.ton.act(mid, 'spotify');
          }
          Z.ton.act(mid, 'toggle');
        };
        var volW = function (v) { if (+v <= 0) return onW2(false); if (isSb) Z.soundbar.act('sb', 'volume', +v); else Z.ton.act(mid, 'volume', +v); };
        if (x.kind === 'switch') svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, play, null, onW2)].concat(names(a, x, 13)) });
        else svc.push({ iid: 8, type: 'B7', primary: true, characteristics: [
          ch(a, 9, 'B0', 'uint8', RW, play ? 1 : 0, { minValue: 0, maxValue: 1, 'valid-values': [0, 1] }, onW2),
          ch(a, 10, '29', 'float', RW, vol, { minValue: 0, maxValue: 100, minStep: 1, unit: 'percentage' }, volW),
          ch(a, 11, '23', 'string', ['pr'], x.name),
          ch(a, 12, 'E3', 'string', RW, x.name, { maxLen: 64 }, function (v) { rename(x.key, v); })] });
      } else if (x.key.indexOf('mode:') === 0) {
        var mdId = x.key.slice(5);
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, Z.houseMode(mdId), null, function (v) { setMode(mdId, !!+v); })].concat(names(a, x, 13)) });
        labels[a + '.9'].push('mode');                          // the mode itself writes the log line
      } else if (x.key === 'weather:temp') {
        svc.push({ iid: 8, type: '8A', primary: true, characteristics: [
          ch(a, 9, '11', 'float', R, Math.round(+d.temp * 10) / 10, { minValue: -50, maxValue: 60, minStep: 0.1, unit: 'celsius' }),
          ch(a, 10, '23', 'string', ['pr'], x.name)] });
      } else if (x.key === 'sleep') {
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!(Z.sleep && Z.sleep.on()), null, function (v) {
          if (v) { if (!(Z.sleep && Z.sleep.on())) Z.sleep.step(); } else if (N && N.setAlarm) N.setAlarm('sleep', 0);
        })].concat(names(a, x, 13)) });
      } else if (x.key === 'robot') {
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, !!d.cleaning, null, function (v) {
          var st = Z.robot.status();
          if (v) { if (!st.cleaning) { robotRoom = null; Z.robot.act('start'); } } else if (st.cleaning || st.paused) { robotRoom = null; Z.robot.act('home'); }
        })].concat(names(a, x, 13)) });
        if (d.battery != null) svc.push({ iid: 20, type: '96', characteristics: [
          ch(a, 21, '68', 'uint8', R, Math.max(0, Math.min(100, +d.battery)), { minValue: 0, maxValue: 100, unit: 'percentage' }),
          ch(a, 22, '8F', 'uint8', R, d.docked && d.battery < 100 ? 1 : 0, { minValue: 0, maxValue: 2 }),
          ch(a, 23, '79', 'uint8', R, d.battery < 20 ? 1 : 0, { minValue: 0, maxValue: 1 })] });
      } else if (x.key.indexOf('robot:room:') === 0) {
        var seg = +x.key.slice(11), busy = !!(d.robot.cleaning && robotRoom === seg);
        svc.push({ iid: 8, type: '49', primary: true, characteristics: [ch(a, 9, '25', 'bool', RW, busy, null, function (v) {
          if (v) { robotRoom = seg; Z.robot.clean([seg], 1); }
          else if (robotRoom === seg && Z.robot.status().cleaning) { robotRoom = null; Z.robot.act('home'); }   // only if it cleans this room
        })].concat(names(a, x, 13)) });
      } else return;
      acc.push({ aid: a, services: svc });
    });
    if (changed) {
      if (isSolo) Z.save('hapSoloAids', { aids: c.aids, next: c.next });
      else Z.save('hapAids', { aids: c.aids, next: c.next });          // v50.5: here only – no longer in the shared settings
    }
    // v48.7: a device that is only missing for a while (its app still loading after a start, offline, asleep) stays in Home as
    // it was – Home would delete it and forget its room. It goes only when hidden on the phone, deleted, or gone for 2 days.
    var now = Date.now(), keys = {}, stickyKey = isSolo ? 'hapSoloSticky' : 'hapSticky', dirtySticky = false;
    list.forEach(function (x) { keys[x.key] = true; });
    if (!sticky) sticky = Z.load(stickyKey, {}) || {};
    acc.forEach(function (o) {
      var k = keyOfAid[o.aid];
      if (!k) return;
      var was = sticky[k];
      if (!was || now - was.seen > 3600000 || was.sig !== shapeOf(o)) dirtySticky = true;
      sticky[k] = { seen: now, acc: o, sig: shapeOf(o) };
    });
    Object.keys(sticky).forEach(function (k) {
      if (keys[k]) return;
      var gone = c.hidden[k] === true || hiddenNow[k] || (k.indexOf('cmd:') === 0 && !c.cmds.some(function (x) { return 'cmd:' + x.id === k; }))
        || (isSolo && !LOCAL.test(k)) || now - sticky[k].seen > 2 * 86400000 || !c.aids[k] || c.aids[k] !== sticky[k].acc.aid;
      if (gone) { delete sticky[k]; dirtySticky = true; return; }
      var o = sticky[k].acc;
      acc.push(o);
      o.services.forEach(function (sv) { sv.characteristics.forEach(function (q) { if (q.perms.indexOf('pr') >= 0) vals.push(o.aid + '.' + q.iid + '=' + JSON.stringify(q.value)); }); });
    });
    if (dirtySticky) Z.save(stickyKey, sticky);
    acc.sort(function (p1, p2) { return p1.aid - p2.aid; });
    var doc = JSON.stringify({ accessories: acc });
    var shape = doc.replace(/"value":("(?:[^"\\]|\\.)*"|[^,}\]]*)/g, '');
    return { doc: doc, sig: hash(shape), values: vals.join('\n'), count: acc.length - 1 };
  }
  var sticky = null;
  function shapeOf(o) { return hash(JSON.stringify(o).replace(/"value":("(?:[^"\\]|\\.)*"|[^,}\]]*)/g, '')); }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(16) + '.' + s.length; }

  // ------------------------------------------------------------ what Home switches
  function momentary(x) {
    pulse[x.key] = Date.now() + 1500;
    setTimeout(push, 1600);
    if (x.key.indexOf('mood:') === 0) return Z.lights.applyMood(x.key.slice(5));
    if (x.key === 'tv:xbox') return Z.xbox ? Z.xbox.play() : Z.hisense.xbox();
    if (x.key === 'tv:fire') return Z.hisense.fire();
    if (x.key.indexOf('cmd:') === 0) return run(x.d);
    if (x.key === 'robot:find') return Z.robot.act('find');
    if (x.key === 'saver') return Z.showSaver && Z.showSaver();
    if (x.key === 'guest') return window.guestWifi && guestWifi.show();
    if (x.key.indexOf('amb:scene:') === 0) return Z.ambilight && Z.ambilight.scene(+x.key.slice(10));
  }
  function rename(key, v) {
    var name = clean(v);
    var c = Z.load('hapCfg', {}) || {};
    c.names = c.names || {};
    c.names[key] = name;
    saveCfg(c);
  }

  // ------------------------------------------------------------ own commands: steps one after the other
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function stepRun(s) {
    var t = s && s.t;
    if (t === 'wait') return wait(Math.max(0, Math.min(600, +s.s || 0)) * 1000);
    if (t === 'light') {
      var l = Z.lights.list().filter(function (y) { return y.id === s.id; })[0];
      if (!l) return;
      if (s.on === false) { if (l.on) Z.lights.toggle(s.id); return; }
      if (!l.on && s.b == null) Z.lights.toggle(s.id);
      if (s.b != null) Z.lights.setBrightness(s.id, Math.max(1, Math.min(100, +s.b)));
      if (s.rgb != null) Z.lights.setColor(s.id, { rgb: +s.rgb });
      else if (s.ct) Z.lights.setColor(s.id, { ct: +s.ct });
      return;
    }
    if (t === 'lights') return Z.lightsAll(!!s.on);
    if (t === 'mood') return Z.lights.applyMood(String(s.id));
    if (t === 'heat') {
      var ids = s.id === 'all' ? (Z.floorplan.heaters() || []).map(function (h) { return h.id; }) : [String(s.id)];
      return Promise.all(ids.map(function (id) {
        if (s.mode === 'boost') return Z.heating.boost(id);
        if (s.mode === 'off') return Z.heating.frost(id, true);
        if (s.mode === 'on') return Z.heating.frost(id, false);
        return Z.heating.set(id, Math.max(5, Math.min(30, +s.temp || 20)));
      }));
    }
    if (t === 'air') {
      if (s.on === false) return Z.purifier.power(String(s.id), false);
      var p = (Z.purifier.list() || []).filter(function (q) { return q.id === s.id; })[0];
      var q = p && (p.choices || []).filter(function (x) { return x.label === s.choice; })[0];
      return q ? Z.purifier.set(p.id, q.work, q.value) : Z.purifier.power(String(s.id), true);
    }
    if (t === 'amb') {
      if (!Z.ambilight) return;
      if (s.what === 'sync') return Z.ambilight.sync();
      if (s.what === 'scene') return Z.ambilight.scene(+s.id);
      var st = Z.ambilight.status();
      if ((s.what === 'on') !== !!st.on) Z.lights.toggle('wiz-ambilight');
      return;
    }
    if (t === 'tv') {
      if (!Z.hisense) return;
      if (s.what === 'on' || s.what === 'off') return Z.hisense.power(s.what === 'on');
      if (s.what === 'xbox') return Z.xbox ? Z.xbox.play() : Z.hisense.xbox();
      if (s.what === 'fire') return Z.hisense.fire();
      return;
    }
    if (t === 'robot') {
      if (!Z.robot) return;
      if (s.what === 'rooms' && s.rooms && s.rooms.length) return Z.robot.clean(s.rooms.map(Number), 1);
      return Z.robot.act(s.what === 'home' ? 'home' : 'start');
    }
    if (t === 'music') {
      if (!Z.ton) return;
      var mr = (Z.ton.rooms() || []).filter(function (y) { return y.id === s.id; })[0];
      if (s.what === 'vol') return Z.ton.act(s.id, 'volume', Math.max(0, Math.min(100, +s.v || 0)));
      if (s.what === 'spotify') return Z.ton.act(s.id, 'spotify');
      if (mr && !!mr.playing !== (s.what === 'play')) Z.ton.act(s.id, 'toggle');
      return;
    }
    if (t === 'soundbar') {
      var sbs = sbDev();
      if (!sbs) return;
      if (s.what === 'vol') return Z.soundbar.act('sb', 'volume', Math.max(0, Math.min(100, +s.v || 0)));
      if ((s.what === 'on') !== !!sbs.on) return Z.soundbar.act('sb', 'power');
      return;
    }
    if (t === 'sleep') { var mins = Math.max(0, Math.min(240, +s.minutes || 0)); if (N && N.setAlarm) N.setAlarm('sleep', mins); Z.toast(mins ? 'Fernseher geht in ' + mins + ' Min aus' : 'Sleep-Timer aus'); return; }
    if (t === 'saver') return Z.showSaver && Z.showSaver();
  }
  function run(c) {
    if (!c || !Array.isArray(c.steps)) return Promise.resolve();
    Z.toast(c.name || 'Befehl');
    return c.steps.slice(0, 30).reduce(function (p, s) {
      return p.then(function () { try { return Promise.resolve(stepRun(s)).catch(function () { }); } catch (e) { return null; } })
        .then(function () { return s && s.t === 'wait' ? null : wait(350); });
    }, Promise.resolve()).then(function () { setTimeout(push, 900); });
  }

  // ------------------------------------------------------------ keeping the bridge up to date
  var last = '', lastInfo = null;
  function bridgeName() { return solo() ? clean('TV2K ' + (Z.state.room || 'Fernseher')) : 'TV2K'; }
  var lastPush = 0;
  var loadedAt = Date.now(), settleSig = '', settleN = 0;
  function settled() {                                           // v48.7: after a start, the device apps load one by one
    if (Date.now() - loadedAt > 90000) return true;
    var sig = devices().map(function (x) { return x.key; }).join('|');
    if (sig === settleSig) settleN++; else { settleSig = sig; settleN = 0; }
    return settleN >= 4 && Date.now() - loadedAt > 25000;
  }
  var isSettled = false;
  function push() {
    if (!running()) return;
    if (!isSettled) { if (!settled()) return; isSettled = true; }
    lastPush = Date.now();
    var m = build(), key = m.sig + '|' + m.values;
    if (key === last) return;
    last = key;
    if (NATIVE) N.hapModel(m.doc, m.sig, m.values);
  }
  function tick() {
    var on = running();
    if (NATIVE && N.hapName) N.hapName(bridgeName());
    if (NATIVE) {
      var i = info();
      if (!!i.running !== on) { N.hapEnable(on); last = ''; }
      lastInfo = i;
    } else demoInfo.running = on;
    var m = modes();
    if (!lastModes || !!m.away !== lastModes.away || !!m.night !== lastModes.night || !!m.air !== lastModes.air) applyModes();   // also from the other TV
    if (on && Date.now() - lastPush > 30000) push();             // a safety net; changes come through markDirty
    if (on && !replayed) { replayed = true; replay(); }
  }
  // commands Home sent while the page reloaded – HomeKit.java keeps them until the page confirms them
  var replayed = false;
  function replay() {
    if (!NATIVE || !N.hapPending) return;
    var list; try { list = JSON.parse(N.hapPending()) || []; } catch (e) { list = []; }
    if (!list.length) return;
    build();
    list.forEach(function (w) { apply(w, true); });
  }
  function apply(m, late) {
    if (!Object.keys(handlers).length) build();
    var fn = handlers[m.aid + '.' + m.iid];
    if (m.seq != null && NATIVE && N.hapAck) N.hapAck(m.seq);
    if (fn) {
      try { fn(m.v); } catch (e) { Z.toast('Apple Home: ' + e.message); }
      var lb = labels[m.aid + '.' + m.iid];
      if (lb && lb[1] !== 'Taste' && lb[2] !== 'mode') logLine(describe(m.aid, m.iid, m.v) + (late ? ' (nachgeholt)' : ''));
      var lk = aidKey[m.aid] || '';
      if (lb && lb[1] === '' && !late && (lk.indexOf('light:') === 0 || lk === 'lights:all')) lightLog(lk, m.v === true || m.v === 1 || m.v === '1');   // v49.3
    }
    markDirty(700);
    setTimeout(push, 2500);
  }

  // the TV shows the code (and the QR for the iPhone's camera) when the phone asks
  var pop = null;
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    var q = qrcode(0, 'M'); q.addData(text); q.make();
    var n = q.getModuleCount(), d = '', r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    return '<svg viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges" aria-label="HomeKit-Code"><path d="' + d + '" fill="#0b0e18"/></svg>';
  }
  function showCode() {
    var i = info();
    if (!running() || !i.code) return Z.toast('Apple Home ist auf diesem Fernseher nicht an');
    if (pop) Z.closeOverlay();
    pop = Z.el('div', 'guest-pop hk-pop');
    pop.innerHTML = '<div class="guest-card"><div class="guest-qr">' + qrSvg(i.uri || '') + '</div>' +
      '<div class="guest-text"><span class="guest-ic">' + (window.icon ? icon('home') : '') + '</span>' +
      '<h2>TV2K zu Apple Home hinzufügen</h2><p>iPhone: Home-App → + → Gerät hinzufügen, dann diesen Code mit der Kamera erfassen.</p>' +
      '<div class="hk-code">' + String(i.code).replace(/-/g, ' ') + '</div>' +
      '<div class="guest-steps"><span>Ohne Kamera: „Weitere Optionen …“ → TV2K → Code eintippen</span></div>' +
      '<button class="guest-close focusable" data-key="hk:close">Schließen</button></div></div>';
    document.body.appendChild(pop);
    var close = function () { if (pop) { pop.remove(); pop = null; } };
    pop.querySelector('.guest-close').addEventListener('click', function () { Z.closeOverlay(); });
    pop.addEventListener('click', function (e) { if (e.target === pop) Z.closeOverlay(); });
    Z.overlay(pop, close);
    setTimeout(function () { if (pop) Z.closeOverlay(); }, 180000);
  }

  // ------------------------------------------------------------ for the phone
  function catalog() {
    var L = Z.lights;
    return {
      lights: (L ? L.list() : []).map(function (l) { return { id: l.id, name: l.name }; }),
      colors: L && L.colors ? L.colors().map(function (c) { return { label: c.label, rgb: c.rgb, ct: c.ct, css: c.css }; }) : [],
      moods: (L && L.moods ? L.moods() : []).filter(function (m) { return m.id !== 'aus'; }).map(function (m) { return { id: m.id, name: m.name }; }),
      heaters: (Z.floorplan && Z.floorplan.heaters ? Z.floorplan.heaters() : []).map(function (h) { return { id: h.id, name: h.name }; }),
      air: (Z.purifier ? Z.purifier.list() : []).map(function (p) { return { id: p.id, name: p.name, choices: (p.choices || []).map(function (c) { return c.label; }) }; }),
      amb: !!(Z.ambilight && Z.ambilight.status().known),
      scenes: Z.ambilight && Z.ambilight.status().known ? (Z.ambilight.status().scenes || []).map(function (s) { return { id: s.id, name: s.name }; }) : [],
      tv: !!(Z.hisense && Z.hisense.snap().paired),
      robot: !!(Z.robot && Z.robot.status().configured),
      music: (Z.ton ? Z.ton.rooms() : []).map(function (r) { return { id: r.id, name: r.name, spotify: !!r.spotifyId }; }),
      soundbar: !!sbDev(),
      rooms: Z.robot && Z.robot.status().rooms ? Z.robot.status().rooms.map(function (r) { return { seg: r.seg, name: r.name }; }) : []
    };
  }
  function snap() {
    var c = cfg(), i = info(), me = !!c.host && c.host === i.tv;
    var hostName = '';
    if (c.host && !me) hostName = (c.hostName || 'anderer Fernseher');
    var raw = Z.load('hapCfg', {}) || {};
    return {
      on: !!c.host, here: me, hostName: me ? (Z.state.room || 'dieser Fernseher') : (raw.hostName || hostName),
      running: !!i.running, error: i.error || '',
      solo: solo(), soloName: bridgeName(),
      code: me || solo() ? i.code || '' : '', uri: me || solo() ? i.uri || '' : '',
      paired: !!i.paired, pairings: me || solo() ? i.pairings || [] : [], sessions: i.sessions || 0,
      devices: devices().map(function (x) { return { key: x.key, name: x.name, def: x.def, kind: x.kind, kinds: x.kinds, shown: x.shown, label: x.label, renamed: !!c.names[x.key] }; }),
      cmds: c.cmds, catalog: catalog(),
      modes: MODES.map(function (md) { return { id: md[0], name: md[1], on: Z.houseMode(md[0]) }; }),
      log: (Z.load('hapLog', []) || []).slice(0, 15)
    };
  }
  function update(fn) { var c = Z.load('hapCfg', {}) || {}; fn(c); delete c.aids; delete c.next; saveCfg(c); last = ''; setTimeout(tick, 50); }   // v50.5: numbers stay with the bridge
  function newId() { return Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

  Z.homekit = {
    snap: snap, build: build, run: run, showCode: showCode, tick: tick,
    host: function (on) {
      var i = info();
      update(function (c) { c.host = on ? i.tv : ''; c.hostName = on ? (Z.state.room || '') : ''; });
      Z.toast(on ? 'Apple Home: Bridge läuft auf diesem Fernseher' : 'Apple Home aus');
    },
    /** v49.3: is this device in Apple Home (null: no bridge) – read from the settings only, so Z.lights.list() can ask */
    isShown: function (key) { var c = cfg(); return !c.host && !solo() ? null : !c.hidden[key]; },
    /** v48.6: for the HomePod on the plan – the bridge's link to Home */
    hub: function () {
      var c = cfg(), i = info(), me = running();
      return { on: !!c.host || solo(), here: me, hostName: (Z.load('hapCfg', {}) || {}).hostName || '', paired: !!i.paired, sessions: i.sessions || 0 };
    },
    mode: function (id, on) { if (MODES.some(function (md) { return md[0] === id; })) setMode(id, on); },
    solo: function (on) { Z.save('hapSolo', !!on); last = ''; setTimeout(tick, 50); Z.toast(on ? 'Apple Home: dieser Fernseher einzeln' : 'Apple Home aus'); },
    reset: function () {
      if (NATIVE) N.hapReset(); else { demoInfo.pairings = []; demoInfo.paired = false; }
      last = '';
      Z.toast('Apple Home: Kopplung zurückgesetzt – TV2K neu hinzufügen');
    },
    device: function (key, o) {
      update(function (c) {
        c.names = c.names || {}; c.hidden = c.hidden || {}; c.kinds = c.kinds || {};
        if (o.name != null) { var n = String(o.name).trim(); if (n) c.names[key] = clean(n); else delete c.names[key]; }
        if (o.shown != null) c.hidden[key] = !o.shown;
        if (o.kind != null) c.kinds[key] = String(o.kind);
      });
    },
    saveCmd: function (cmd) {
      if (!cmd || !String(cmd.name || '').trim()) return Z.toast('Befehl braucht einen Namen');
      var steps = (Array.isArray(cmd.steps) ? cmd.steps : []).slice(0, 30).filter(function (s) { return s && typeof s.t === 'string'; });
      update(function (c) {
        c.cmds = Array.isArray(c.cmds) ? c.cmds : [];
        var id = cmd.id || newId(), at = -1;
        c.cmds.forEach(function (x, k) { if (x.id === id) at = k; });
        var o = { id: id, name: clean(cmd.name), steps: steps };
        if (at >= 0) c.cmds[at] = o; else c.cmds.push(o);
      });
      Z.toast('Befehl gespeichert');
    },
    removeCmd: function (id) {
      update(function (c) {
        c.cmds = (c.cmds || []).filter(function (x) { return x.id !== id; });
        if (c.aids) delete c.aids['cmd:' + id];
        if (c.names) delete c.names['cmd:' + id];
      });
    },
    runCmd: function (id) { var x = cfg().cmds.filter(function (c) { return c.id === id; })[0]; if (x) run(x); }
  };

  // Home / Siri → here (HomeKit.java → MainActivity → __phoneChanged("hap:{aid,iid,v}"))
  var before = window.__phoneChanged;
  window.__phoneChanged = function (what) {
    what = String(what || '');
    if (what.indexOf('hap:') === 0) {
      var m; try { m = JSON.parse(what.slice(4)); } catch (e) { return; }
      apply(m, false);
      if (Z.phoneSnap) Z.phoneSnap();
      return;
    }
    markDirty(1500);
    if (before) before(what);
  };

  // changes elsewhere: the device modules announce them to the phone – Home hears it too; and the TV's remote
  if (Z.phoneSnap) { var ps = Z.phoneSnap; Z.phoneSnap = function () { markDirty(800); return ps.apply(this, arguments); }; }
  document.addEventListener('keydown', function () { markDirty(2000); }, true);

  setTimeout(tick, 4000);                        // after the devices have loaded
  setInterval(tick, 3000);
})();
