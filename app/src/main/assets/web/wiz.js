/* TV2K – the Ambilight behind the living-room TV (Philips HDMI sync box, "Connected by WiZ") as one more light.
 *
 * Straight over the home network, no account: WiZ devices answer small JSON messages on UDP port 38899
 * (Wiz.java). TV2K finds the box by itself (it asks the whole network, then every address), remembers its
 * address and MAC, reads its state every few seconds and can switch it on/off and dim it. Colours and the sync
 * mode stay with the WiZ app – the box takes the colours from the picture.
 *
 * It joins the Govee lights in Z.lights, so the control center, the plan and the phone show it like any light.
 * The box's own descriptions (getSystemConfig, getModelConfig) go to the event log once, so later versions can
 * learn what else it can do. */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var ID = 'wiz-ambilight', NAME = 'Ambilight Wohnzimmer', GLOW = '#b48cff';
  var cfg = Z.load('wiz', {});                       // {ip, mac, at}
  var st = DEMO ? { on: true, dim: 62, offline: false } : { on: false, dim: null, offline: false };
  var fails = 0, finding = null, lastFind = 0, readAt = 0, described = !!cfg.described;

  function log(line) { try { if (N && N.log) N.log(String(line).slice(0, 290)); } catch (e) { /* no log */ } }
  function changed() {
    if (Z.floorplan && Z.floorplan.update) { try { Z.floorplan.update(); } catch (e) { /* plan not there */ } }
    if (Z.phoneSnap) Z.phoneSnap();
    if (Z.lightStrip) Z.lightStrip.render();                  // v40.6: when it is on the Start card
  }

  // ------------------------------------------------------------ talking to the box
  function call(method, params, ip) {
    if (DEMO) {
      if (method === 'setPilot') { if (params.state != null) st.on = params.state; if (params.dimming != null) st.dim = params.dimming; }
      return Promise.resolve({ method: method, result: method === 'getPilot' ? { state: st.on, dimming: st.dim } : { success: true } });
    }
    var to = ip || cfg.ip;
    if (!to) return Promise.reject(new Error('Ambilight nicht gefunden'));
    return Z.nativeAsync('wizCall', to, JSON.stringify({ method: method, params: params || {} })).then(function (t) {
      var r = JSON.parse(t);
      if (r.error) throw new Error((r.error.message || 'Fehler vom Ambilight') + (r.error.code != null ? ' (' + r.error.code + ')' : ''));
      return r;
    });
  }

  /** Looks for the box: the one we knew (same MAC), else the one that calls itself a sync box, else the only WiZ device. */
  function find(manual) {
    if (DEMO || !N || !N.wizDiscover) return Promise.resolve(false);
    if (finding) return finding;
    lastFind = Date.now();
    finding = Z.nativeAsync('wizDiscover', cfg.ip || '', 2500).then(JSON.parse).then(function (list) {
      var found = (list || []).map(function (d) {
        var r = {}; try { r = JSON.parse(d.reply).result || {}; } catch (e) { /* odd answer */ }
        return { ip: d.ip, mac: r.mac || '', pilot: r };
      });
      if (!found.length) { if (manual) Z.toast('Kein WiZ-Gerät im WLAN gefunden'); log('Ambilight: kein WiZ-Gerät gefunden'); return false; }
      var same = cfg.mac && found.filter(function (d) { return d.mac === cfg.mac; })[0];
      if (same) return use(same, manual);
      // more than one WiZ device: ask each what it is
      return Promise.all(found.map(function (d) {
        return call('getSystemConfig', {}, d.ip).then(function (r) { d.sys = r.result || {}; }, function () { d.sys = {}; });
      })).then(function () {
        var box = found.filter(function (d) { return /sync|hdmi|tv/i.test(String(d.sys.moduleName || '') + ' ' + String(d.sys.typeId || '')); })[0];
        var pick = box || (found.length === 1 ? found[0] : null);
        if (!pick) { log('Ambilight: ' + found.length + ' WiZ-Geräte, keins sicher die Sync Box: ' + found.map(function (d) { return d.ip + ' ' + (d.sys.moduleName || '?'); }).join(', ')); if (manual) Z.toast('Mehrere WiZ-Geräte – siehe Ereignisprotokoll'); return false; }
        return use(pick, manual);
      });
    }).catch(function (e) {
      if (manual) Z.toast('Suche ging nicht: ' + e.message);
      return false;
    }).then(function (ok) { finding = null; return ok; });
    return finding;
  }
  function use(d, manual) {
    var moved = cfg.ip && cfg.ip !== d.ip;
    cfg.ip = d.ip; cfg.mac = d.mac || cfg.mac; cfg.at = Date.now();
    Z.save('wiz', cfg);
    log('Ambilight gefunden: ' + d.ip + (moved ? ' (neue Adresse)' : '') + ' · ' + JSON.stringify(d.pilot));
    if (manual) Z.toast('Ambilight gefunden');
    fails = 0; st.offline = false;
    take(d.pilot);
    describe();
    changed();
    return true;
  }
  /** Once: what the box says about itself – for the event log, to learn what else it can do. */
  function describe() {
    if (described || !cfg.ip) return;
    described = true; cfg.described = true; Z.save('wiz', cfg);
    ['getSystemConfig', 'getModelConfig', 'getUserConfig'].reduce(function (p, m) {
      return p.then(function () {
        return call(m).then(function (r) { log('Ambilight ' + m + ': ' + JSON.stringify(r.result || r)); }, function (e) { log('Ambilight ' + m + ': ' + e.message); });
      });
    }, Promise.resolve());
  }

  function take(r) {
    if (!r) return;
    var before = JSON.stringify([st.on, st.dim, st.offline]);
    if (r.state != null) st.on = !!r.state;
    if (r.dimming != null) st.dim = Math.round(+r.dimming);
    st.raw = r;
    if (before !== JSON.stringify([st.on, st.dim, st.offline])) changed();
  }
  function read() {
    if (DEMO || !cfg.ip) return;
    readAt = Date.now();
    call('getPilot').then(function (r) {
      if (st.offline) { st.offline = false; changed(); }
      fails = 0; take(r.result);
    }, function () {
      fails++;
      if (fails >= 3 && !st.offline) { st.offline = true; log('Ambilight antwortet nicht unter ' + cfg.ip); changed(); }
      if (fails >= 3 && Date.now() - lastFind > 5 * 60 * 1000) find(false);      // new address from the router?
    });
  }

  // ------------------------------------------------------------ actions
  // v37.13: the sync box is no normal WiZ lamp – it answered {"state":…} with "Invalid params". So each action has a few
  // ways to say it; the first that the box takes is remembered (cfg.ways), every refusal goes to the event log.
  var WAYS = {
    power: [function (on) { return ['setPilot', { state: on }]; }, function (on) { return ['setState', { state: on }]; },
      function (on) { return ['setPilot', { state: on ? 1 : 0 }]; }, function (on) { return ['setState', { state: on ? 1 : 0 }]; }],
    dim: [function (b) { return ['setPilot', { dimming: b }]; }, function (b) { return ['setPilot', { state: true, dimming: b }]; },
      function (b) { return ['setPilot', { brightness: b }]; }]
  };
  function attempt(kind, value, from) {
    var list = WAYS[kind], start = cfg.ways && cfg.ways[kind] != null ? cfg.ways[kind] : 0;
    var order = [start].concat(list.map(function (_, i) { return i; }).filter(function (i) { return i !== start; }));
    var i = from || 0;
    if (i >= order.length) return Promise.reject(new Error(kind === 'dim' ? 'Helligkeit geht nur in der WiZ-App' : 'Die Box nimmt den Befehl nicht an'));
    var m = list[order[i]](value);
    return call(m[0], m[1]).then(function () {
      if (!cfg.ways || cfg.ways[kind] !== order[i]) { cfg.ways = cfg.ways || {}; cfg.ways[kind] = order[i]; Z.save('wiz', cfg); log('Ambilight nimmt ' + m[0] + ' ' + JSON.stringify(m[1])); }
    }, function (e) {
      log('Ambilight lehnt ab: ' + m[0] + ' ' + JSON.stringify(m[1]) + ' → ' + e.message);
      if (!/param|method|invalid/i.test(e.message)) throw e;                        // no answer: do not try the others
      return attempt(kind, value, i + 1);
    });
  }
  function set(kind, value, undo) {
    return attempt(kind, value).then(function () { setTimeout(read, 600); }, function (e) {
      undo(); changed(); Z.toast('Ambilight: ' + e.message);
      if (kind === 'dim' && /WiZ-App/.test(e.message)) { cfg.noDim = true; Z.save('wiz', cfg); changed(); }
    });
  }
  function toggle() {
    if (!cfg.ip && !DEMO) return find(true);
    if (st.offline) { Z.toast('Ambilight ist nicht erreichbar'); return; }
    var was = st.on; st.on = !was; changed();
    return set('power', st.on, function () { st.on = was; });
  }
  function setBrightness(b) {
    if (cfg.noDim) return Z.toast('Helligkeit des Ambilights: in der WiZ-App');
    var was = [st.on, st.dim];
    st.dim = Math.max(10, Math.min(100, Math.round(b))); changed();
    return set('dim', st.dim, function () { st.on = was[0]; st.dim = was[1]; });
  }
  function dim(dir) { return setBrightness((st.dim || 50) + (dir > 0 ? 10 : -10)); }

  function item() {
    return { id: ID, name: NAME, on: !!st.on, offline: !!st.offline, b: cfg.noDim ? null : st.dim, color: GLOW, icon: 'tv', kind: 'wiz', synced: true };
  }
  function known() { return DEMO || !!cfg.ip; }

  // ------------------------------------------------------------ joins the lights
  var base = Z.lights;
  if (base) {
    Z.lights = Object.assign({}, base, {
      list: function () { var l = base.list(); return known() ? l.concat([item()]) : l; },
      toggle: function (id) { return id === ID ? toggle() : base.toggle(id); },
      dim: function (id, dir) { return id === ID ? dim(dir) : base.dim(id, dir); },
      setBrightness: function (id, b) { return id === ID ? setBrightness(b) : base.setBrightness(id, b); },
      setColor: function (id, o) { if (id === ID) return Z.toast('Die Farben kommen vom Fernsehbild'); return base.setColor(id, o); },
      setTimer: function (id, m, on) { if (id === ID) return Z.toast('Beim Ambilight gibt es keinen Timer'); return base.setTimer(id, m, on); }
    });
  }
  var allBase = Z.lightsAll;
  if (allBase) Z.lightsAll = function (on) { if (!on && known() && st.on && !st.offline) toggle(); return allBase(on); };   // "alle aus" includes it
  var countBase = Z.lightsOnCount;
  if (countBase) Z.lightsOnCount = function () { var n = countBase(); return n < 0 ? n : n + (known() && st.on && !st.offline ? 1 : 0); };

  Z.ambilight = {
    id: ID,
    status: function () { return { known: known(), ip: cfg.ip || '', on: !!st.on, dim: st.dim, offline: !!st.offline, raw: st.raw || null }; },
    find: function () { return find(true); },
    forget: function () { cfg = {}; described = false; /* ways and noDim go too */ Z.save('wiz', cfg); st = { on: false, dim: null, offline: false }; changed(); }
  };

  // ------------------------------------------------------------ rhythm: every 15 s while TV2K is in front or the phone looks, else every minute
  if (!DEMO && N && N.wizCall) {
    setTimeout(function () { if (cfg.ip) read(); else if (!Z.isOverlay) find(false); }, Z.isOverlay ? 300 : 8000);
    setInterval(function () {
      if (!cfg.ip) { if (!Z.isOverlay && Date.now() - lastFind > 30 * 60 * 1000) find(false); return; }
      var busy = !(Z.away && Z.away()) || (Z.phoneWatching && Z.phoneWatching());
      if (Date.now() - readAt >= (busy ? 15000 : 60000)) read();
    }, 5000);
  }
})();
