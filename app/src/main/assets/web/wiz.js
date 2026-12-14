/* TV2K – the Ambilight behind the living-room TV (Philips HDMI sync box, "Connected by WiZ") as one more light.
 *
 * Straight over the home network, no account: WiZ devices answer small JSON messages on UDP port 38899
 * (Wiz.java). TV2K finds the box by itself (it asks the whole network, then every address), remembers its
 * address and MAC, reads its state every few seconds and can switch it on/off and dim it. v40.7: also the WiZ scenes
 * (with tempo), own colours and white tones. v40.9: TV-Sync is a scene from 200 up – its four modes (Cinematic, Vibrant,
 * Relaxation, Rhythmic) are chosen like a scene.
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
  if (/[?&]demo\b/.test(location.search) && !cfg.user) cfg.user = { fadeIn: 1000, fadeOut: 500 };
  var st = DEMO ? { on: true, dim: 62, offline: false, raw: { state: true, sceneId: 202, dimming: 62 } } : { on: false, dim: null, offline: false };
  var fails = 0, finding = null, lastFind = 0, readAt = 0, described = cfg.described === 2;   // v40.8: once more after the update (and the questions below)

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
      return Promise.resolve({ method: method, result: method === 'getPilot' ? Object.assign({}, st.raw || {}, { state: st.on, dimming: st.dim }) : { success: true } });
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
    described = true; cfg.described = 2; Z.save('wiz', cfg);
    var missing = [];
    ['getSystemConfig', 'getModelConfig', 'getUserConfig'].concat(PROBE).reduce(function (p, m) {
      return p.then(function () {
        return call(m).then(function (r) {
          var res = r.result || r, txt = JSON.stringify(res);
          for (var i = 0; i < txt.length; i += 260) log('Ambilight ' + m + (i ? ' (weiter)' : '') + ': ' + txt.slice(i, i + 260));
          if (m === 'getUserConfig') { cfg.user = res; Z.save('wiz', cfg); changed(); }
        }, function (e) { if (PROBE.indexOf(m) >= 0) missing.push(m); else log('Ambilight ' + m + ': ' + e.message); });
      });
    }, Promise.resolve()).then(function () { if (missing.length) log('Ambilight kennt nicht: ' + missing.join(', ')); });
  }
  // v40.8: questions the WiZ app may ask a sync box – only reading; what it answers shows how its sync settings work
  var PROBE = ['getSyncConfig', 'getSyncState', 'getSyncPilot', 'getSyncMode', 'getSyncSettings', 'getTvSyncConfig', 'getTvSync', 'getHdmiConfig',
    'getHdmiState', 'getVideoSync', 'getAutoSyncConfig', 'getPowerConfig', 'getWcConfig', 'getFadeConfig', 'getEffectConfig', 'getStripConfig',
    'getZoneConfig', 'getSceneConfig', 'getPower'];
  /** Fading (like the WiZ app's settings): fadeIn / fadeOut in ms, if the box reports them in getUserConfig. */
  function setFade(which, ms) {
    var k = which === 'out' ? 'fadeOut' : 'fadeIn', p = {}; p[k] = Math.max(0, Math.min(10000, Math.round(ms)));
    if (DEMO) { cfg.user = Object.assign(cfg.user || {}, p); changed(); return Promise.resolve(); }
    return call('setUserConfig', p).then(function () { cfg.user = Object.assign(cfg.user || {}, p); Z.save('wiz', cfg); log('Ambilight: ' + k + ' ' + p[k] + ' ms'); changed(); },
      function (e) { log('Ambilight lehnt ab: setUserConfig ' + JSON.stringify(p) + ' → ' + e.message); Z.toast('Ambilight: Überblenden geht nur in der WiZ-App'); });
  }

  function take(r) {
    if (!r) return;
    var before = JSON.stringify([st.on, st.dim, st.offline, modeOf(st.raw), st.raw && st.raw.sceneId]);
    if (r.state != null) st.on = !!r.state;
    if (r.dimming != null) st.dim = Math.round(+r.dimming);
    st.raw = r;
    var shape = Object.keys(r).filter(function (k) { return !/^(mac|rssi|src|dimming|state)$/.test(k); }).sort().join(',') + '|' + (r.sceneId || '');
    if (shape !== lastShape) { lastShape = shape; log('Ambilight meldet: ' + JSON.stringify(r)); }     // v40.7: to learn how the box says "TV-Sync"
    if (isSyncId(r.sceneId) && cfg.syncScene !== +r.sceneId) { cfg.syncScene = +r.sceneId; Z.save('wiz', cfg); }     // the sync mode last used
    if (before !== JSON.stringify([st.on, st.dim, st.offline, modeOf(st.raw), st.raw && st.raw.sceneId])) changed();
  }
  var lastShape = '';

  // ------------------------------------------------------------ v40.7: scenes, colours, white, tempo – what WiZ lights take over the network
  var SCENES = [[1, 'Ozean', 1], [2, 'Romantik', 1], [3, 'Sonnenuntergang', 1], [4, 'Party', 1], [5, 'Kaminfeuer', 1], [6, 'Gemütlich', 1],
    [7, 'Wald', 1], [8, 'Pastell', 1], [9, 'Aufwachen', 1], [10, 'Schlafenszeit', 1], [11, 'Warmweiß', 0], [12, 'Tageslicht', 0],
    [13, 'Kaltweiß', 0], [14, 'Nachtlicht', 0], [15, 'Fokus', 0], [16, 'Entspannen', 0], [17, 'Echte Farben', 0], [18, 'TV-Zeit', 0],
    [19, 'Pflanzenlicht', 0], [20, 'Frühling', 1], [21, 'Sommer', 1], [22, 'Herbst', 1], [23, 'Tiefsee', 1], [24, 'Dschungel', 1],
    [25, 'Mojito', 1], [26, 'Club', 1], [27, 'Weihnachten', 1], [28, 'Halloween', 1], [29, 'Kerzenlicht', 1], [30, 'Goldweiß', 0],
    [31, 'Puls', 1], [32, 'Steampunk', 1]].map(function (x) { return { id: x[0], name: x[1], dyn: !!x[2] }; });
  var TEMPS = [2200, 2700, 3500, 4500, 5500, 6500];
  var SPEEDS = [[30, 'Langsam'], [100, 'Mittel'], [180, 'Schnell']];
  var FADES = [0, 250, 500, 1000, 2000, 3000];
  function sceneOf(id) { return SCENES.filter(function (x) { return x.id === +id; })[0] || null; }
  // v40.9: the box reports TV-Sync as a scene from 200 up – the WiZ app's sync modes (202 = Vibrant and 203 seen on the box;
  // 201 and 204 follow the app's order: Cinematic, Vibrant, Relaxation, Rhythmic)
  var SYNC = [{ id: 201, name: 'Cinematic', de: 'ruhig wie im Kino' }, { id: 202, name: 'Vibrant', de: 'schnell, kräftig' },
    { id: 203, name: 'Relaxation', de: 'eine sanfte Farbe' }, { id: 204, name: 'Rhythmic', de: 'zur Musik (Mikrofon)' }];
  function syncOf(id) { return SYNC.filter(function (x) { return x.id === +id; })[0] || null; }
  function isSyncId(id) { return +id >= 200 && +id < 300; }
  /** What the box does now: 'sync' (a scene from 200 up, or nothing set), 'scene', 'color', 'white'. */
  function modeOf(r) {
    if (!r) return 'sync';
    if (isSyncId(r.sceneId)) return 'sync';
    if (+r.sceneId > 0) return 'scene';
    if (r.r != null || r.g != null || r.b != null) return 'color';
    if (+r.temp > 0) return 'white';
    return 'sync';
  }
  function pilotOnly(r) { var o = {}; Object.keys(r || {}).forEach(function (k) { if (!/^(mac|rssi|state|dimming|src)$/.test(k)) o[k] = r[k]; }); return o; }
  function pilot(params, label) {
    if (!cfg.ip && !DEMO) { Z.toast('Ambilight nicht gefunden – am Handy: Licht → Einrichten'); return Promise.resolve(); }
    var p = Object.assign({ state: true }, params);
    if (DEMO) { st.raw = Object.assign({ state: true, dimming: st.dim }, params); st.on = true; changed(); return Promise.resolve(); }
    return call('setPilot', p).then(function () { log('Ambilight: ' + label + ' ' + JSON.stringify(p)); setTimeout(read, 500); },
      function (e) { log('Ambilight lehnt ab: setPilot ' + JSON.stringify(p) + ' → ' + e.message); Z.toast('Ambilight: ' + label + ' geht nicht (' + e.message + ')'); });
  }
  function setScene(id) { var sc = sceneOf(id); if (!sc) return; var p = { sceneId: sc.id }; if (sc.dyn) p.speed = cfg.speed || 100; return pilot(p, 'Szene ' + sc.name); }
  function setColorRgb(rgb) { return pilot({ r: (rgb >> 16) & 255, g: (rgb >> 8) & 255, b: rgb & 255 }, 'Farbe'); }
  function setTemp(k) { return pilot({ temp: Math.max(2200, Math.min(6500, Math.round(k))) }, 'Weiß ' + k + ' K'); }
  function setSpeed(v) {
    cfg.speed = Math.max(10, Math.min(200, Math.round(v))); Z.save('wiz', cfg);
    var sc = st.raw && sceneOf(st.raw.sceneId);
    if (sc && sc.dyn) return pilot({ sceneId: sc.id, speed: cfg.speed }, 'Tempo');
  }
  /** Back to following the picture – in the sync mode used last (or the one asked for). */
  function toSync(id) {
    var m = syncOf(id) || syncOf(cfg.syncScene) || syncOf(202);
    return pilot({ sceneId: m.id }, 'TV-Sync ' + m.name).then(function () { if (DEMO) { cfg.syncScene = m.id; } });
  }
  function info() {
    var r = st.raw || {}, m = modeOf(r), sc = sceneOf(r.sceneId), sy = syncOf(r.sceneId);
    return { mode: m, sceneId: sc ? sc.id : 0, scene: sc ? sc.name : '', sync: sy ? sy.id : 0, syncName: sy ? sy.name : '', speed: r.speed || cfg.speed || 100, temp: +r.temp || 0,
      rgb: m === 'color' ? ((+r.r || 0) << 16) + ((+r.g || 0) << 8) + (+r.b || 0) : 0,
      text: !st.on ? 'aus' : m === 'sync' ? 'TV-Sync' + (sy ? ' ' + sy.name : isSyncId(r.sceneId) ? ' ' + r.sceneId : '') : m === 'scene' ? 'Szene ' + (sc ? sc.name : r.sceneId) : m === 'white' ? 'Weiß ' + r.temp + ' K' : 'eigene Farbe' };
  }
  /** ☰ on the Ambilight (TV): everything it can do, in small menus. */
  function menu() {
    var i = info(), back = function () { setTimeout(menu, 120); };
    var items = [
      { icon: 'power', label: st.on ? 'Ausschalten' : 'Einschalten', run: function () { toggle(); } },
      { icon: 'tv', label: 'TV-Sync' + (i.mode === 'sync' ? ': ' + (i.syncName || 'an') + ' ✓' : ' …'), run: function () { setTimeout(function () {
        Z.options('Ambilight · TV-Sync', SYNC.map(function (m) { return { icon: m.id === i.sync ? 'star' : 'tv', label: m.name + ' · ' + m.de, run: function () { toSync(m.id); } }; }));
      }, 60); } },
      { icon: 'sparkles', label: 'Szene' + (i.scene ? ': ' + i.scene : ' …'), run: function () { setTimeout(function () {
        Z.options('Ambilight · Szene', SCENES.map(function (sc) { return { icon: sc.id === i.sceneId ? 'star' : sc.dyn ? 'sparkles' : 'sun', label: sc.name, run: function () { setScene(sc.id); } }; }));
      }, 60); } },
      { icon: 'palette', label: 'Farbe …', run: function () { setTimeout(function () {
        var cs = (Z.lights && Z.lights.colors ? Z.lights.colors() : []).filter(function (c) { return c.rgb; });
        Z.options('Ambilight · Farbe', cs.map(function (c) { return { icon: 'palette', label: c.label, run: function () { setColorRgb(c.rgb); } }; }));
      }, 60); } },
      { icon: 'sun', label: 'Weißton' + (i.mode === 'white' ? ': ' + i.temp + ' K' : ' …'), run: function () { setTimeout(function () {
        Z.options('Ambilight · Weißton', TEMPS.map(function (k) { return { icon: 'sun', label: k + ' K' + (k <= 2700 ? ' · warm' : k >= 5500 ? ' · kalt' : ''), run: function () { setTemp(k); } }; }));
      }, 60); } }
    ];
    var sc = sceneOf(i.sceneId);
    if (sc && sc.dyn) items.push({ icon: 'timer', label: 'Tempo: ' + (SPEEDS.filter(function (x) { return Math.abs(x[0] - i.speed) < 40; })[0] || [0, i.speed + ' %'])[1], run: function () { setTimeout(function () {
      Z.options('Ambilight · Tempo', SPEEDS.map(function (x) { return { icon: 'timer', label: x[1], run: function () { setSpeed(x[0]); } }; }));
    }, 60); } });
    var u = cfg.user || {};
    ['in', 'out'].forEach(function (w) {
      var k = w === 'out' ? 'fadeOut' : 'fadeIn';
      if (u[k] == null) return;
      items.push({ icon: 'timer', label: (w === 'out' ? 'Ausblenden: ' : 'Einblenden: ') + (u[k] / 1000).toFixed(2).replace('.', ',') + ' s', run: function () { setTimeout(function () {
        Z.options('Ambilight · ' + (w === 'out' ? 'Ausblenden' : 'Einblenden'), FADES.map(function (ms) { return { icon: 'timer', label: (ms / 1000).toString().replace('.', ',') + ' s', run: function () { setFade(w, ms); } }; }));
      }, 60); } });
    });
    if (!cfg.noDim) items.push({ icon: 'sliders', label: 'Helligkeit: ' + (st.dim || '–') + ' %', run: function () { setTimeout(function () {
      Z.options('Ambilight · Helligkeit', [10, 25, 50, 75, 100].map(function (b) { return { icon: 'sun', label: b + ' %', run: function () { setBrightness(b); } }; }));
    }, 60); } });
    if (N && N.syncTest && cfg.ip) items.push({ icon: 'info', label: 'Test: Regal LED mitsyncen (1 Min.)', run: function () { setTimeout(syncTest, 60); } });
    Z.options(NAME + ' · ' + i.text, items);
  }

  // ------------------------------------------------------------ v44.7: can the Regal LED (Govee, "LAN-Steuerung" on) follow the box?
  // One minute: TV2K shows changing colours full-screen (they pass through the box when the Fire TV is plugged into it),
  // asks the box several times a second what it shows, listens for what it pushes, and sends every colour it reveals to
  // the light over the LAN. The result goes to a small menu, the box's answers to the event log.
  var TEST_S = 60, TEST_COLS = ['#ff1e1e', '#1eff3c', '#1e5aff', '#ffd21e', '#ff1ee6', '#1ee6ff', '#ff8c1e', '#ffffff'];
  function syncTest() {
    if (!N || !N.syncTest || !N.goveeLanScan) return Z.toast('Der Test geht nur auf dem Fire TV');
    if (!cfg.ip) return Z.toast('Ambilight nicht gefunden');
    Z.toast('Suche die Regal LED im WLAN …');
    Z.nativeAsync('goveeLanScan', 2500).then(JSON.parse).then(function (list) {
      log('Govee im LAN: ' + JSON.stringify(list || []));
      var light = (list || []).filter(function (d) { return /^H612F$/i.test(d.sku || ''); })[0] || null;
      if (!light) Z.toast((list && list.length ? 'Regal LED nicht dabei' : 'Kein Govee-Licht im LAN') + ' – der Test prüft nur die Box');
      var run = function () {
        var hide = colourShow();
        return Z.nativeAsync('syncTest', cfg.ip, light ? light.ip : '', TEST_S).then(function (t) { hide(); testReport(JSON.parse(t), light); },
          function (e) { hide(); Z.toast('Sync-Test: ' + e.message); });
      };
      if (modeOf(st.raw) === 'sync') return run();
      return toSync().then(function () { return new Promise(function (ok) { setTimeout(ok, 1500); }); }).then(run);
    }).catch(function (e) { Z.toast('Sync-Test: ' + e.message); });
  }
  /** Full-screen colours for the test; any key or ZURÜCK hides them (the test goes on). Returns hide(). */
  function colourShow() {
    var d = document.createElement('div'), n = 0, left = TEST_S, gone = false;
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-end;justify-content:center;padding-bottom:3rem;transition:background .4s;font:600 1.3rem/1.4 sans-serif;color:#000;text-shadow:0 0 6px rgba(255,255,255,.7)';
    var cap = document.createElement('div'); d.appendChild(cap); document.body.appendChild(d);
    var tick = function () { d.style.background = TEST_COLS[n++ % TEST_COLS.length]; cap.textContent = 'Sync-Test läuft · noch ' + left + ' s · eine Taste blendet das Bild aus, der Test läuft weiter'; };
    tick();
    var t1 = setInterval(tick, 2500), t2 = setInterval(function () { left = Math.max(0, left - 1); }, 1000);
    var backWas = window.tvBack;
    var hide = function () {
      if (gone) return; gone = true;
      clearInterval(t1); clearInterval(t2); window.removeEventListener('keydown', key, true);
      if (window.tvBack === back) window.tvBack = backWas;
      if (d.parentNode) d.parentNode.removeChild(d);
    };
    var key = function (e) { e.preventDefault(); e.stopImmediatePropagation(); hide(); };
    var back = function () { hide(); };
    window.addEventListener('keydown', key, true);
    window.tvBack = back;
    return hide;
  }
  function testReport(r, light) {
    var pk = r.packets || {}, total = Object.keys(pk).reduce(function (s, k) { return s + pk[k]; }, 0);
    var lines = [];
    if (!total) lines.push(['close', 'Die Box hat nicht geantwortet']);
    else if (r.colours > 3) lines.push(['star', 'Die Box verrät ihre Farben: ' + r.colours + ' verschiedene in ' + r.seconds + ' s']);
    else if (r.withColour) lines.push(['info', 'Die Box meldet eine Farbe, die sich kaum ändert (' + r.colours + ') – wohl nicht das Bild']);
    else lines.push(['close', 'Die Box verrät während TV-Sync keine Farben']);
    if (light) lines.push(['palette', r.sent ? 'An die Regal LED geschickt: ' + r.sent + ' Farben' : 'An die Regal LED ging nichts']);
    else lines.push(['palette', 'Regal LED nicht im LAN gefunden – LAN-Steuerung an?']);
    lines.push(['info', 'Antworten: ' + (Object.keys(pk).map(function (k) { return k + ' ' + pk[k]; }).join(' · ') || 'keine')]);
    lines.push(['info', 'Einzelheiten: Handy → Dieser Fernseher → Protokoll']);
    log('Sync-Test Ergebnis: ' + JSON.stringify({ packets: pk, withColour: r.withColour, colours: r.colours, sent: r.sent, light: !!light }));
    Z.options('Sync-Test · Ergebnis', lines.map(function (x) { return { icon: x[0], label: x[1], run: function () { } }; }));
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
    var i = info();
    return { id: ID, name: NAME, on: !!st.on, offline: !!st.offline, b: cfg.noDim ? null : st.dim, color: i.mode === 'color' && i.rgb ? '#' + ('000000' + i.rgb.toString(16)).slice(-6) : GLOW,
      icon: 'tv', kind: 'wiz', synced: i.mode === 'sync', modeText: i.text };
  }
  function known() { return DEMO || !!cfg.ip; }

  // ------------------------------------------------------------ joins the lights
  var base = Z.lights;
  if (base) {
    Z.lights = Object.assign({}, base, {
      list: function () { var l = base.list(); return known() ? l.concat([item()]) : l; },
      toggle: function (id) { return id === ID ? toggle() : base.toggle(id); },
      setOn: function (id, on) { if (id === ID) { if (!!st.on !== !!on) return toggle(); return; } return base.setOn ? base.setOn(id, on) : base.toggle(id); },   // v50.5
      dim: function (id, dir) { return id === ID ? dim(dir) : base.dim(id, dir); },
      setBrightness: function (id, b) { return id === ID ? setBrightness(b) : base.setBrightness(id, b); },
      setColor: function (id, o) { if (id === ID) return o && o.rgb ? setColorRgb(o.rgb) : setTemp(o && o.ct || 2700); return base.setColor(id, o); },
      setTimer: function (id, m, on) { if (id === ID) return Z.toast('Beim Ambilight gibt es keinen Timer'); return base.setTimer(id, m, on); }
    });
  }
  var allBase = Z.lightsAll;
  if (allBase) Z.lightsAll = function (on) { if (!on && known() && st.on && !st.offline) toggle(); return allBase(on); };   // "alle aus" includes it
  var countBase = Z.lightsOnCount;
  if (countBase) Z.lightsOnCount = function () { var n = countBase(); return n < 0 ? n : n + (known() && st.on && !st.offline ? 1 : 0); };

  // ☰ / "Mehr" on the Ambilight anywhere on the TV opens its menu (the Govee sheet is for Govee lights)
  var sheetBase = Z.openSheet;
  Z.openSheet = function (id) { if (id === ID) return menu(); return sheetBase ? sheetBase(id) : null; };
  // v44.8: the sync box only sees this Fire TV – while the Xbox is on the Hisense it would keep following TV2K's picture.
  // So: Xbox on the screen → calm, dimmed warm white; back to the Fire TV → the sync mode (and brightness) it had.
  // Only if it was syncing before, and back only if nobody changed it meanwhile.
  var XBOX_K = 2700, XBOX_DIM = 35, xboxCalm = Z.load('wizXbox', null);
  // v46.2: is the Xbox on screen? The Hisense says which input it shows; when it says nothing (not connected, or a set
  // that never reports its input), the Xbox being awake on the network counts instead – it switches the TV to itself.
  function xboxOnScreen() {
    var c = Z.hisense && Z.hisense.current ? Z.hisense.current() : null;
    if (c && c.kind) return { on: c.kind === 'xbox', why: 'Hisense zeigt ' + (c.label || c.kind) };
    if (Z.xbox && Z.xbox.on && Z.xbox.on() && (!Z.xbox.here || Z.xbox.here())) return { on: true, why: 'Xbox ist an, die Hisense meldet keinen Eingang' };   // v50.4: only where it is
    return { on: false, why: 'Hisense meldet keinen Eingang, Xbox aus' };
  }
  var xbWas = null, xbSkip = '';
  function xboxWatch() {
    if (Z.isOverlay || !Z.xbox) return;
    var seen = xboxOnScreen(), onTv = seen.on;
    if (onTv !== xbWas) { if (xbWas !== null || onTv) log('Ambilight: ' + (onTv ? 'Xbox am Fernseher' : 'nicht mehr auf der Xbox') + ' (' + seen.why + ')'); xbWas = onTv; xbSkip = ''; }
    if (onTv && !xboxCalm) {
      var why = !known() ? 'Ambilight nicht gefunden' : st.offline ? 'Ambilight nicht erreichbar' : !st.on ? 'Ambilight ist aus' : modeOf(st.raw) !== 'sync' ? 'Ambilight ist nicht im TV-Sync (' + modeOf(st.raw) + ')' : '';
      if (why) { if (why !== xbSkip) { xbSkip = why; log('Ambilight: Xbox – bleibt so, ' + why); } return; }
      xboxCalm = { at: Date.now(), back: st.raw && isSyncId(st.raw.sceneId) ? +st.raw.sceneId : cfg.syncScene || 202, dim: st.dim };
      Z.save('wizXbox', xboxCalm);
      var p = { temp: XBOX_K };
      if (!cfg.noDim) p.dimming = XBOX_DIM;
      pilot(p, 'Xbox läuft – ruhiges Licht');
    } else if (!onTv && xboxCalm) {
      var was = xboxCalm, i = info();
      xboxCalm = null; Z.save('wizXbox', null);
      if (!known() || !st.on || st.offline || i.mode !== 'white' || i.temp !== XBOX_K) return;      // changed by hand: leave it
      var m = syncOf(was.back) || syncOf(cfg.syncScene) || syncOf(202), q = { sceneId: m.id };
      if (!cfg.noDim && was.dim != null) q.dimming = Math.max(10, Math.min(100, was.dim));
      pilot(q, 'Zurück am Fire TV – TV-Sync ' + m.name);
    }
  }
  setTimeout(function () {                                                // xbox.js and hisense.js load after this file
    if (Z.xbox && Z.xbox.onChange) Z.xbox.onChange(xboxWatch);
    if (Z.hisense && Z.hisense.onChange) Z.hisense.onChange(xboxWatch);
    // v46.2: also every 15 s – a change can come before the box's status is known (after a restart: no change event at
    // all), and the Xbox is looked for here too (xbox.js only looks while the Start page is visible, not behind the saver)
    if (!Z.isOverlay && !DEMO) setInterval(function () {
      if (!known()) return;
      var c = Z.hisense && Z.hisense.current ? Z.hisense.current() : null;
      if (!(c && c.kind) && Z.xbox && Z.xbox.scan && st.on && (modeOf(st.raw) === 'sync' || xboxCalm)) Z.xbox.scan();
      xboxWatch();
    }, 15000);
  }, 0);

  Z.ambilight = {
    id: ID, menu: menu, xboxWatch: xboxWatch, scene: setScene, color: setColorRgb, temp: setTemp, speed: setSpeed, sync: toSync, fade: setFade,
    status: function () { var i = info(); return { known: known(), ip: cfg.ip || '', on: !!st.on, dim: st.dim, offline: !!st.offline, raw: st.raw || null, noDim: !!cfg.noDim,
      mode: i.mode, sceneId: i.sceneId, speed: i.speed, temp: i.temp, rgb: i.rgb, text: i.text,
      scenes: SCENES, temps: TEMPS, speeds: SPEEDS, syncModes: SYNC, sync: i.sync, syncName: i.syncName, fadeIn: (cfg.user || {}).fadeIn, fadeOut: (cfg.user || {}).fadeOut, fades: FADES }; },
    find: function () { return find(true); },
    forget: function () { cfg = {}; described = false; /* ways and noDim go too */ Z.save('wiz', cfg); st = { on: false, dim: null, offline: false }; changed(); }
  };

  // ------------------------------------------------------------ rhythm: every 15 s while TV2K is in front or the phone looks, else every minute
  if (!DEMO && N && N.wizCall) {
    setTimeout(function () { if (cfg.ip) { read(); if (!Z.isOverlay) setTimeout(describe, 4000); } else if (!Z.isOverlay) find(false); }, Z.isOverlay ? 300 : 8000);
    setInterval(function () {
      if (!cfg.ip) { if (!Z.isOverlay && Date.now() - lastFind > 30 * 60 * 1000) find(false); return; }
      var busy = !(Z.away && Z.away()) || (Z.phoneWatching && Z.phoneWatching());
      if (Date.now() - readAt >= (busy ? 15000 : 60000)) read();
    }, 5000);
  }
})();
