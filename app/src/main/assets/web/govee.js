/* TV2K – Govee lights (cloud API v2, key from the Govee Home app).
 * Shows every Govee light as a tile, OK toggles it, ☰ opens brightness and colour.
 * Keeps well inside Govee's limit of 10,000 requests a day: state is read on start,
 * when returning to the launcher (at most once a minute) and every 5 minutes while visible. */
(function () {
  'use strict';

  var API = 'https://openapi.api.govee.com/router/api/v1';
  var POLL_MS = 5 * 60 * 1000;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);

  var key = Z.load('goveeKey', '');
  var bleDevs = Z.load('bleLights', []);       // lights that only speak Bluetooth: [{id: 'ble:MAC', ble: MAC, sku, name, caps}]
  function withBle(list) { return list.filter(function (d) { return !d.ble; }).concat(bleDevs); }
  // v44: appliances (the GoveeLife air purifier …) are not lights – kept apart, shown as devices of their own
  var APPLIANCE = /air_purifier|humidifier|heater|\bfan\b|\.fan|aroma|diffuser/i;
  function isAppliance(d) { return APPLIANCE.test(d.type || '') || /^H71[0-9]{2}$/.test(d.sku || ''); }
  var appliances = Z.load('goveeAppliances', []) || [];
  var devices = withBle((Z.load('goveeDevices', []) || []).filter(function (d) { return !isAppliance(d); }));   // [{id, sku, name, caps:{power, brightness, rgb, ct}}]
  var states = {};                             // id -> {on, brightness, rgb, ct, online}
  var hidden = Z.load('goveeHidden', []);      // device ids hidden on this TV (v40.6: emptied – see stripOff)
  var order = Z.load('goveeOrder', []);        // light ids in the order chosen on this TV (also the Start card's order)
  // v40.6: which lights the Start page's light card shows – per TV. stripOff: Govee/Bluetooth lights left off the card;
  // stripOn: other lights (the Ambilight) put on it. "Ausblenden" used to hide a light on this TV everywhere – now it
  // only means "not on the card", so the plan, the Wohnung page and the counts show the whole flat.
  var stripOff = Z.load('stripOff', null), stripOn = Z.load('stripOn', []);
  if (stripOff === null) { stripOff = hidden.slice(); hidden = []; Z.save('stripOff', stripOff); Z.save('goveeHidden', hidden); }
  var lastRefresh = 0;
  var pollTimer = null;
  var sheetId = null;
  var sendTimer = null;
  var $ = Z.$;

  var COLORS = [
    { label: 'Warmweiß', ct: 2700, css: '#ffd2a1' }, { label: 'Neutral', ct: 4000, css: '#fff1dc' }, { label: 'Kaltweiß', ct: 6500, css: '#e6efff' },
    { label: 'Rot', rgb: 0xff3b30 }, { label: 'Orange', rgb: 0xff8a00 }, { label: 'Gelb', rgb: 0xffd60a }, { label: 'Grün', rgb: 0x30d158 },
    { label: 'Türkis', rgb: 0x40e0d0 }, { label: 'Blau', rgb: 0x0a84ff }, { label: 'Lila', rgb: 0xbf5af2 }, { label: 'Pink', rgb: 0xff375f }
  ];

  // ------------------------------------------------------------ API
  function request(method, path, payload) {
    if (DEMO) return Promise.resolve(demoResponse(path, payload));
    var body = payload ? { requestId: uuid(), payload: payload } : null;
    return Z.http(method, API + path, { 'Govee-API-Key': key, 'Content-Type': 'application/json' }, body)
      .then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error('API-Schlüssel ungültig');
        if (r.status === 429) throw new Error('Zu viele Anfragen – bitte kurz warten');
        var j = r.json;
        if (r.status >= 400 || !j || (j.code != null && j.code !== 200)) {
          throw new Error((j && (j.msg || j.message)) || ('Fehler ' + r.status));
        }
        return j;
      });
  }
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  function loadDevices() {
    return request('GET', '/user/devices').then(function (json) {
      var all = (json.data || []).map(parseDevice).filter(function (d) { return d.caps.power && !d.group; });
      var cloud = all.filter(function (d) { return !isAppliance(d); });
      appliances = all.filter(isAppliance);
      Z.save('goveeDevices', cloud);
      Z.save('goveeAppliances', appliances);
      devices = withBle(cloud);
      Z.save('goveeDevicesV', 5);                // version 18: toggles (DreamView …), own scenes and snapshots too; v44: appliances apart
      return devices;
    });
  }
  function parseDevice(d) {
    var caps = {};
    (d.capabilities || []).forEach(function (c) {
      var range = c.parameters && c.parameters.range;
      if (c.instance === 'powerSwitch') caps.power = true;
      else if (c.instance === 'brightness') caps.brightness = range ? [range.min, range.max] : [1, 100];
      else if (c.instance === 'colorRgb') caps.rgb = true;
      else if (c.instance === 'colorTemperatureK') caps.ct = range ? [range.min, range.max] : [2700, 6500];
      else if (c.instance === 'lightScene') caps.scenes = true;
      else if (c.instance === 'diyScene') caps.diy = true;
      else if (c.instance === 'snapshot') caps.snapshots = ((c.parameters && c.parameters.options) || []).map(function (o) { return { name: o.name, value: o.value }; });
      else if (c.type === 'devices.capabilities.toggle') (caps.toggles = caps.toggles || []).push(c.instance);
      else if (c.instance === 'workMode') caps.work = workModes(c);                    // v44: the purifier's modes and fan levels
      else if (c.instance === 'filterLifeTime') caps.filter = true;
      else if (c.instance === 'airQuality') caps.air = true;
      else if (c.instance === 'musicMode') {
        var f = ((c.parameters && c.parameters.fields) || []).filter(function (x) { return x.fieldName === 'musicMode'; })[0];
        caps.music = f && f.options ? f.options.map(function (o) { return { name: o.name, value: o.value }; }) : [];
      }
    });
    // Groups from the Govee app ("Basic Group Control") have no state of their own and always look
    // unreachable. They show up with a group SKU/type, or with a plain number as id instead of a MAC-style one.
    var group = /group/i.test(d.sku || '') || /group/i.test(d.type || '') ||
      /^\d+$/.test(String(d.device || ''));
    return { id: d.device, sku: d.sku, name: d.deviceName || d.sku, caps: caps, group: group, type: d.type || '' };
  }
  /** v44: workMode as a flat list of choices: [{work, value, mode, name}] – a mode with levels (gearMode: Sleep, Low, High)
   * gives one choice per level, the others (Custom, Auto) one each with their default value. */
  function workModes(c) {
    var fields = (c.parameters && c.parameters.fields) || [];
    var f = function (n) { return fields.filter(function (x) { return x.fieldName === n; })[0] || {}; };
    var modes = f('workMode').options || [], vals = f('modeValue').options || [], out = [];
    modes.forEach(function (m) {
      var v = vals.filter(function (x) { return x.name === m.name; })[0] || {};
      if (v.options && v.options.length) v.options.forEach(function (o) { out.push({ work: m.value, value: o.value, mode: m.name, name: o.name }); });
      else out.push({ work: m.value, value: v.defaultValue != null ? v.defaultValue : 0, mode: m.name, name: m.name });
    });
    return out;
  }

  function fetchState(dev) {
    return request('POST', '/device/state', { sku: dev.sku, device: dev.id }).then(function (json) {
      var s = { on: false, online: true };
      var caps = (json.payload && json.payload.capabilities) || [];
      caps.forEach(function (c) {
        var v = c.state ? c.state.value : undefined;
        if (c.instance === 'powerSwitch') s.on = v === 1 || v === true;
        else if (c.instance === 'brightness') s.brightness = v;
        else if (c.instance === 'colorRgb') s.rgb = v;
        else if (c.instance === 'colorTemperatureK') s.ct = v;
        else if (c.instance === 'online') s.online = v !== false;
        else if (c.type === 'devices.capabilities.toggle') (s.toggles = s.toggles || {})[c.instance] = v === 1 || v === true;
        else if (c.instance === 'workMode' && v && typeof v === 'object') s.work = { work: +v.workMode, value: +v.modeValue };   // v44
        else if (c.instance === 'filterLifeTime') s.filter = num(v);
        else if (c.instance === 'airQuality') s.air = num(v);
      });
      states[dev.id] = s;
    });
  }
  /** A property's value: Govee sends a number, or {value: n}; '' or nothing is null. */
  function num(v) { if (v && typeof v === 'object') v = v.value; return v === '' || v == null || isNaN(+v) ? null : +v; }
  function refreshStates() {
    if (!key || !(devices.length || appliances.length)) return Promise.resolve();
    if (Z.houseMode && Z.houseMode('away') && Date.now() - lastRefresh < 20 * 60000) return Promise.resolve();   // v48.4: nobody home – every 20 min is enough
    lastRefresh = Date.now();
    // One after another – gentle on Govee's per-device limits.
    return devices.filter(function (d) { return !d.ble; }).concat(appliances).reduce(function (p, dev) {
      return p.then(function () { return fetchState(dev).catch(function () { states[dev.id] = { on: false, online: false }; }); });
    }, Promise.resolve()).then(render);
  }

  // v50.5: one command at a time. Apple Home switches a whole room at once (power and brightness for every light, all in
  // the same moment): sent in parallel, Govee's cloud answered most of them with "too many requests" and the Bluetooth
  // radio can only talk to one strip at a time – one light went on, Home showed all of them on. Now: a queue, a short
  // gap, retries when Govee says "too many", and the real state read back afterwards, so Home and TV2K show the truth.
  var cq = Promise.resolve(), cqN = 0, touched = {}, recheckTimer = null;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function sendOnce(dev, type, instance, value) {
    if (dev.ble) return bleControl(dev, instance, value);
    return request('POST', '/device/control', {
      sku: dev.sku, device: dev.id, capability: { type: type, instance: instance, value: value }
    });
  }
  function sendRetry(dev, type, instance, value, n) {
    return sendOnce(dev, type, instance, value).catch(function (e) {
      var busy = /Zu viele|429|timeout|zeitüberschreitung|GATT|133|busy|connect/i.test(String(e && e.message || e));
      if (n >= (dev.ble ? 1 : 2) || !busy) throw e;                    // Bluetooth already tries the other TVs itself
      return wait(dev.ble ? 700 : 1300 * (n + 1)).then(function () { return sendRetry(dev, type, instance, value, n + 1); });
    });
  }
  function control(dev, type, instance, value) {
    cqN++;
    var job = cq.then(function () { return sendRetry(dev, type, instance, value, 0); });
    cq = job.catch(function () { }).then(function () { return wait(dev.ble ? 150 : 250); }).then(function () { cqN--; });
    if (!dev.ble) { touched[dev.id] = dev; clearTimeout(recheckTimer); recheckTimer = setTimeout(recheck, 4000); }
    return job;
  }
  /** after a burst: read what the lights really are now (cloud lights; Bluetooth strips cannot be asked) */
  function recheck() {
    if (cqN > 0) { recheckTimer = setTimeout(recheck, 1500); return; }
    var list = Object.keys(touched).map(function (k) { return touched[k]; }); touched = {};
    list.reduce(function (p, dev) { return p.then(function () { return fetchState(dev).catch(function () { }); }).then(function () { return wait(200); }); }, Promise.resolve())
      .then(function () { render(); if (Z.phoneSnap) Z.phoneSnap(); });
  }
  function setPower(dev, on) {
    var s = states[dev.id] || (states[dev.id] = {});
    var before = s.on;
    s.on = on;                                   // optimistic: the tile reacts immediately
    render();
    return control(dev, 'devices.capabilities.on_off', 'powerSwitch', on ? 1 : 0)
      .catch(function (e) { s.on = before; render(); Z.toast(dev.name + ': ' + e.message); });
  }
  function setAll(on) {
    var list = visible().filter(function (d) { return (states[d.id] || {}).online !== false; });
    list.reduce(function (p, d) { return p.then(function () { return setPower(d, on); }); }, Promise.resolve())
      .then(function () { Z.toast(on ? 'Alle Lichter an' : 'Alle Lichter aus'); });
  }

  // ------------------------------------------------------------ Bluetooth (H6125 strips): Govee's packets, sent by the Fire TV
  // 20 bytes: 0x33, command, data, zeros, XOR of the first 19. Power 0x01, brightness 0x04 (1–100 %), colour 0x05 – sent
  // both as plain colour (0x02, older firmware) and as colour for all segments (0x15 0x01 … mask, newer RGBIC firmware).
  var bleStates = Z.load('bleStates', {});
  bleDevs.forEach(function (d) { states[d.id] = bleStates[d.id] || { on: false, online: true }; });
  function pkt(bytes) {
    var a = bytes.slice(0, 19), x = 0;
    while (a.length < 19) a.push(0);
    a.forEach(function (b) { x ^= b & 255; });
    a.push(x);
    return a.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  }
  function kelvinRgb(k) {                                       // colour temperature → RGB (Tanner Helland's approximation)
    var t = k / 100, r, g, b;
    r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    var c = function (v) { return Math.max(0, Math.min(255, Math.round(v))); };
    return [c(r), c(g), c(b)];
  }
  function colorPackets(rgb) {
    return [pkt([0x33, 0x05, 0x02, rgb[0], rgb[1], rgb[2]]),
      pkt([0x33, 0x05, 0x15, 0x01, rgb[0], rgb[1], rgb[2], 0, 0, 0, 0, 0, 0xff, 0xff])];
  }
  // v50.7: a strip too far from this TV is sent to by another TV2K TV – the first one that reaches it is remembered
  // (bleVia: {address: ip | 'here'}, this TV only) and tried first next time. The other TV needs no setup for it.
  var bleVia = Z.load('bleVia', {}) || {}, peerCache = null, peerAt = 0;
  function peers() {
    if (peerCache && Date.now() - peerAt < 10 * 60000) return Promise.resolve(peerCache);
    if (!window.Android || !Android.peerList) return Promise.resolve([]);
    return Z.nativeAsync('peerList').then(function (t) { peerCache = (JSON.parse(t || '[]') || []).filter(function (p) { return p.ip && !p.old; }); peerAt = Date.now(); return peerCache; }, function () { return []; });
  }
  function bleHere(address, hex) { return Z.nativeAsync('bleSend', address, hex); }
  function blePeer(ip, address, hex) { return window.Android && Android.peerBle ? Z.nativeAsync('peerBle', ip, address, hex) : Promise.reject(new Error('alt')); }
  function remember(address, via) { if (bleVia[address] !== via) { bleVia[address] = via; Z.save('bleVia', bleVia); try { if (window.Android && Android.log) Android.log('Bluetooth ' + address.slice(-5) + ': über ' + (via === 'here' ? 'diesen Fernseher' : 'den Fernseher ' + via)); } catch (e) { /* no log */ } } }
  function bleSend(address, packets) {
    if (DEMO || !Z.isNative) return new Promise(function (res) { setTimeout(res, 120); });
    var hex = packets.join(','), via = bleVia[address];
    var first = via && via !== 'here' ? blePeer(via, address, hex) : bleHere(address, hex);
    return first.then(function () { remember(address, via || 'here'); }, function (e1) {
      // the remembered way failed: this TV (if it was not tried), then every other TV2K TV
      var tried = { }; tried[via || 'here'] = 1;
      return peers().then(function (ps) {
        var ways = (tried.here ? [] : ['here']).concat(ps.map(function (p) { return p.ip; }).filter(function (ip) { return !tried[ip]; }));
        var next = function (i) {
          if (i >= ways.length) throw e1;
          var w = ways[i];
          return (w === 'here' ? bleHere(address, hex) : blePeer(w, address, hex)).then(function () { remember(address, w); }, function () { return next(i + 1); });
        };
        return next(0);
      });
    });
  }
  function bleControl(dev, instance, value) {
    var p;
    if (instance === 'powerSwitch') p = [pkt([0x33, 0x01, value ? 1 : 0])];
    else if (instance === 'brightness') p = [pkt([0x33, 0x04, Math.max(1, Math.min(100, Math.round(value)))])];
    else if (instance === 'colorRgb') p = colorPackets([(value >> 16) & 255, (value >> 8) & 255, value & 255]);
    else if (instance === 'colorTemperatureK') p = colorPackets(kelvinRgb(value));
    else return Promise.reject(new Error('über Bluetooth nicht möglich'));
    return bleSend(dev.ble, p).then(function () {
      var s = states[dev.id] || {};
      bleStates[dev.id] = { on: !!s.on, brightness: s.brightness, rgb: s.rgb, ct: s.ct, online: true };
      Z.save('bleStates', bleStates);
    });
  }
  /** Setup of Bluetooth lights (from the phone app: Mehr → Geräte). */
  var bleScan = { state: 'idle', found: [], message: '' };
  var bleTried = {};                                  // v37.2: address -> 'sending' | 'sent' | error text (test before adding)
  function bleInfo() {
    var st = {};
    try { st = Z.isNative && window.Android && Android.bleStatus ? JSON.parse(Android.bleStatus()) : { bluetooth: true, on: true, permission: true, location: true }; } catch (e) { /* old app */ }
    return { status: st, lights: bleDevs.map(function (d) { return { id: d.id, name: d.name, address: d.ble }; }),
      scan: bleScan.state, found: bleScan.found, message: bleScan.message, tried: bleTried };
  }
  function bleSaveDevs() {
    Z.save('bleLights', bleDevs);
    devices = withBle(devices);
    render();
  }
  Z.bleLights = {
    info: bleInfo,
    permission: function () { if (window.Android && Android.blePermission) Android.blePermission(); },
    scan: function () {
      if (bleScan.state === 'searching') return Promise.resolve();
      if (Date.now() - (bleScan.at || 0) < 30000) {                          // Android silently returns nothing if asked too often
        bleScan.message = 'Bitte ' + Math.ceil((30000 - (Date.now() - bleScan.at)) / 1000) + ' s warten – Android sperrt zu häufiges Suchen.';
        return Promise.resolve();
      }
      bleScan = { state: 'searching', found: [], message: 'Suche Bluetooth-Lichter (20 s) …', at: Date.now() };
      var run = DEMO || !Z.isNative ? new Promise(function (res) {
        setTimeout(function () { res('[{"address":"A4:C1:38:12:34:56","name":"GBK_H6125_3456","rssi":-62,"govee":true},{"address":"A4:C1:38:65:43:21","name":"GBK_H6125_4321","rssi":-70,"govee":true}]'); }, 1500);
      }) : Z.nativeAsync('bleScan', 20000);
      var at = bleScan.at;
      return run.then(JSON.parse).then(function (list) {
        var known = bleDevs.map(function (d) { return d.ble; });
        var fresh = list.filter(function (f) { return f.govee && known.indexOf(f.address) < 0; });
        bleScan = { state: 'done', found: list, at: at, message: fresh.length ? fresh.length + ' neue Govee-Lichter gefunden' :
          'Kein neues Govee-Licht gefunden. Ein Streifen, der gerade mit einem Handy verbunden ist, ist unsichtbar: Govee-App ganz schließen ' +
          '(wegwischen) oder am Handy Bluetooth kurz aus, den Streifen 10 s vom Strom nehmen, dann in 30 s noch einmal suchen.' };
      }).catch(function (e) {
        var m = String(e && e.message || e);
        if (m === 'permission') { Z.bleLights.permission(); m = 'Bitte am Fernseher „Zulassen“ wählen und dann noch einmal suchen.'; bleScan.at = 0; }
        bleScan = { state: 'done', found: [], message: m, at: bleScan.at };
      });
    },
    add: function (address, name) {
      address = String(address || '').trim().toUpperCase().replace(/-/g, ':');
      if (!/^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/.test(address)) { Z.toast('Bluetooth-Adresse wie A4:C1:38:12:34:56'); return; }
      var id = 'ble:' + address;
      bleDevs = bleDevs.filter(function (d) { return d.id !== id; });
      bleDevs.push({ id: id, ble: address, sku: 'H6125', name: String(name || 'Bluetooth-Licht').slice(0, 40),
        caps: { power: true, brightness: [1, 100], rgb: true, ct: [2700, 6500] } });
      states[id] = bleStates[id] || { on: false, online: true };
      bleSaveDevs();
      Z.toast(name + ' hinzugefügt');
    },
    rename: function (id, name) { bleDevs.forEach(function (d) { if (d.id === id && name) d.name = String(name).slice(0, 40); }); bleSaveDevs(); },
    remove: function (id) { bleDevs = bleDevs.filter(function (d) { return d.id !== id; }); delete bleStates[id]; Z.save('bleStates', bleStates); bleSaveDevs(); },
    /** v37.2: test a light that is not added yet – switch it on, full white; the phone then asks "does it light up?". */
    tryAddress: function (address) {
      address = String(address || '').trim().toUpperCase().replace(/-/g, ':');
      if (!/^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/.test(address)) { bleTried[address] = 'Adresse wie A4:C1:38:12:34:56'; return Promise.resolve(); }
      if (!bleScan.found.some(function (f) { return f.address === address; })) bleScan.found.push({ address: address, name: 'Eingegebene Adresse', rssi: 0, govee: true });
      bleTried[address] = 'sending';
      return bleSend(address, [pkt([0x33, 0x01, 1]), pkt([0x33, 0x04, 100])].concat(colorPackets([255, 255, 255])))
        .then(function () { bleTried[address] = 'sent'; }, function (e) { bleTried[address] = String(e && e.message || e || 'nicht erreichbar'); });
    },
    test: function (id) {                                       // switch on and flash white – which strip is it?
      var d = byId(id); if (!d) return;
      var s = states[id] || (states[id] = {});
      s.on = true; s.rgb = 0xffffff; s.brightness = 100; render();
      return bleSend(d.ble, [pkt([0x33, 0x01, 1]), pkt([0x33, 0x04, 100])].concat(colorPackets([255, 255, 255])))
        .then(function () { bleScan.message = d.name + ': gesendet – leuchtet er jetzt weiß?'; Z.toast(d.name + ': sollte jetzt weiß leuchten'); })
        .catch(function (e) { bleScan.message = d.name + ': ' + (e.message || e); Z.toast(bleScan.message); });
    }
  };

  // ------------------------------------------------------------ helpers
  /** On = switched on AND reachable. Govee reports the last known state for devices that are offline. */
  function isOn(id) { var s = states[id]; return !!(s && s.on && s.online !== false); }
  function isOffline(id) { var s = states[id]; return !!(s && s.online === false); }
  /** Devices shown on this TV: not hidden, reachable first, then in the chosen order (else Govee's). */
  function rank(d, i) { var p = order.indexOf(d.id); return p < 0 ? 1000 + i : p; }
  function visible() {
    var list = devices.filter(function (d) { return hidden.indexOf(d.id) < 0; });
    return list.map(function (d, i) { return [d, rank(d, i)]; })
      .sort(function (a, b) { return (isOffline(a[0].id) - isOffline(b[0].id)) || (a[1] - b[1]); })
      .map(function (x) { return x[0]; });
  }
  /** v40.6: every light that can go on the Start card (Govee, Bluetooth, the Ambilight …), in this TV's order. */
  function extras() { return (Z.lights && Z.lights.list ? Z.lights.list() : []).filter(function (l) { return !byId(l.id); }); }
  function stripAll() {
    var all = devices.map(function (d) { return { id: d.id, name: d.name, dev: d }; })
      .concat(extras().map(function (l) { return { id: l.id, name: l.name, extra: l }; }));
    return all.map(function (x, i) { return [x, rank(x, i)]; }).sort(function (a, b) { return a[1] - b[1]; }).map(function (x) { return x[0]; });
  }
  function onStrip(x) { return x.extra ? stripOn.indexOf(x.id) >= 0 : stripOff.indexOf(x.id) < 0; }
  /** What the card shows: the chosen lights in the chosen order, unreachable ones last. */
  function stripItems() {
    var off = function (x) { return x.extra ? !!x.extra.offline : isOffline(x.id); };
    return stripAll().filter(onStrip).map(function (x, i) { return [x, i]; })
      .sort(function (a, b) { return (off(a[0]) - off(b[0])) || (a[1] - b[1]); }).map(function (x) { return x[0]; });
  }
  function setStrip(id, on) {
    var x = stripAll().filter(function (y) { return y.id === id; })[0];
    if (!x) return;
    var list = x.extra ? stripOn : stripOff, want = x.extra ? on : !on, at = list.indexOf(id);
    if (want && at < 0) list.push(id); else if (!want && at >= 0) list.splice(at, 1);
    Z.save('stripOff', stripOff); Z.save('stripOn', stripOn);
    render(); stripChanged();
  }
  /** Moves a light one place – among the card's lights (all: among every light, as in the picker). */
  function moveLight(id, dir, all) {
    var list = (all ? stripAll() : stripItems()).map(function (d) { return d.id; });
    var i = list.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    list.splice(i, 1); list.splice(j, 0, id);
    var every = stripAll().map(function (d) { return d.id; });
    order = list.concat(every.filter(function (x) { return list.indexOf(x) < 0; }));
    Z.save('goveeOrder', order);
    render(); stripChanged();
  }
  function stripChanged() { renderPicker(); if (Z.phoneSnap) Z.phoneSnap(); }
  /** Settings → Start-Seite: every light, OK puts it on the card or takes it off, ▲▼ move it. */
  function renderPicker() {
    var box = $('stripPick');
    if (!box) return;
    Z.keepFocus(function () {
      var f = document.createDocumentFragment(), all = stripAll();
      if (!all.length) f.appendChild(Z.el('div', 'sub', 'Noch keine Lichter – Govee am Handy verbinden (Mehr → Geräte).'));
      all.forEach(function (x, i) {
        var on = onStrip(x), row = Z.el('div', 'sp-row' + (on ? ' on' : ''));
        var t = Z.el('button', 'sp-tog focusable');
        t.dataset.key = 'sp:' + x.id;
        t.innerHTML = '<span class="sp-box">' + (on ? '✓' : '') + '</span><span class="sp-name"></span><span class="sp-st"></span>';
        t.querySelector('.sp-name').textContent = x.name;
        t.querySelector('.sp-st').textContent = on ? 'auf der Karte' : 'nicht auf der Karte';
        t.addEventListener('click', function () { setStrip(x.id, !onStrip(x)); });
        row.appendChild(t);
        [[-1, 'moveUp', 'Nach oben'], [1, 'moveDown', 'Nach unten']].forEach(function (m) {
          var b = Z.el('button', 'sp-mv focusable');
          b.dataset.key = 'sp' + (m[0] < 0 ? 'u' : 'd') + ':' + x.id;
          b.setAttribute('aria-label', m[2]);
          b.innerHTML = window.icon ? icon(m[1]) : (m[0] < 0 ? '▲' : '▼');
          b.disabled = m[0] < 0 ? i === 0 : i === all.length - 1;
          b.addEventListener('click', function () { moveLight(x.id, m[0], true); });
          row.appendChild(b);
        });
        f.appendChild(row);
      });
      Z.replace(box, f);
    });
    var st = $('stripPickState');
    if (st) { var n = stripItems().length; st.textContent = n + ' von ' + stripAll().length + ' auf der Karte · OK: zeigen oder nicht · ▲▼: Reihenfolge · gilt für diesen Fernseher'; }
  }
  (function () {                                     // in the picker the Start page picture stops floating on top (it would cover it)
    var box = $('stripPick'), pane = box && box.closest('.pane');
    if (!pane) return;
    pane.addEventListener('focusin', function (e) { pane.classList.toggle('sp-active', !!(e.target.closest && e.target.closest('#stripPick'))); });
  })();
  Z.lightStrip = {
    /** [{id, name, on (on the card), offline, icon}] – every light, in this TV's order (for the phone). */
    all: function () {
      return stripAll().map(function (x) {
        return { id: x.id, name: x.name, on: onStrip(x), offline: x.extra ? !!x.extra.offline : isOffline(x.id), icon: x.extra ? x.extra.icon || 'bulb' : iconFor(x.dev) };
      });
    },
    set: setStrip,
    move: function (id, dir) { moveLight(id, dir, true); },
    render: function () { render(); renderPicker(); }
  };

  // ------------------------------------------------------------ tiles
  function iconFor(dev) {
    var n = (dev.name + ' ' + dev.sku).toLowerCase();
    if (/rope|neon|schlauch/.test(n)) return 'rope';
    if (/tv|backlight|ambi|sync|kamera|camera/.test(n)) return 'tv';
    if (/strip|streifen|led|schrank/.test(n)) return 'strip';   // v35.1: the wardrobe lights are LED strips
    if (/plug|stecker|steckdose/.test(n)) return 'plug';
    if (/lamp|lampe/.test(n)) return 'lamp';
    return 'bulb';
  }
  function colorOf(s) {
    if (s && s.rgb != null && s.rgb > 0) return '#' + ('000000' + s.rgb.toString(16)).slice(-6);
    if (s && s.ct) return s.ct < 3500 ? '#ffc078' : s.ct < 5000 ? '#ffe2b8' : '#dfe9ff';
    return '#ffc078';
  }
  function stateText(dev, s) {
    if (!s) return 'Wird geladen …';
    if (s.online === false) return 'Nicht erreichbar';
    if (!s.on) return 'Aus';
    var t = timers && timers[dev.id], tt = t && t.at > Date.now() ? ' · ' + (t.on ? 'an ' : 'aus ') + new Date(t.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
    return (s.brightness != null ? 'An · ' + s.brightness + ' %' : 'An') + tt;
  }

  function render() {
    renderMoods();
    var row = $('lights');
    Z.keepFocus(function () {
      var frag = document.createDocumentFragment();
      if (!key) {
        frag.appendChild(setupTile('Govee verbinden', 'Am Handy: Mehr → Geräte → Govee-Schlüssel', function () { Z.toast('Den Govee-Schlüssel am Handy eintragen: Mehr → Geräte'); }));
      } else if (!visible().length) {
        frag.appendChild(setupTile('Keine Govee-Geräte gefunden', 'OK sucht erneut', function () { Z.save('goveeDevicesV', 0); location.reload(); }));
      } else if (!stripItems().length) {
        frag.appendChild(setupTile('Keine Lichter gewählt', 'OK: Einstellungen → Start-Seite → Lichter', function () { if (Z.openSettings) Z.openSettings(null, 'cards'); }));
      } else {
        stripItems().forEach(function (x) { frag.appendChild(x.extra ? extraTile(x.extra) : lightTile(x.dev)); });
      }
      Z.replace(row, frag);
    });
    var on = visible().filter(function (d) { return isOn(d.id); }).length;
    $('lightsHint').textContent = key && devices.length ? 'OK schaltet · OK halten, dann ▲▼ dimmt · ☰ Farbe, Szenen, Timer' : '';
    Z.renderStatus();
    if (sheetId) fillSheet();
    if (Z.floorplan) Z.floorplan.update();
    $('pageLicht').classList.toggle('has-plan', !!(key && devices.length));
    return on;
  }
  /** v40.6: a light that is not Govee's (the Ambilight) on the card: OK switches it, ◀▶ dims (if it can). */
  function extraTile(l) {
    var b = Z.el('button', 'light focusable' + (l.on ? ' on' : '') + (l.offline ? ' offline' : ''));
    b.dataset.key = 'xlight:' + l.id;
    var st = l.offline ? 'Nicht erreichbar' : l.on ? (l.b != null ? 'An · ' + l.b + ' %' : 'An') + (l.synced ? ' · Farben vom Bild' : '') : 'Aus';
    b.setAttribute('aria-label', l.name + ', ' + st);
    var dot = Z.el('span', 'ldot');
    dot.innerHTML = icon(l.icon || 'bulb');
    if (l.on) { dot.style.background = l.color; dot.style.boxShadow = '0 0 1.2rem ' + l.color; b.style.setProperty('--lc', l.color); b.style.setProperty('--lcs', l.color + '3d'); b.style.setProperty('--lb', l.b != null ? l.b : 100); }
    b.appendChild(dot);
    var text = Z.el('span', 'ltext');
    text.appendChild(Z.el('span', 'lname', l.name));
    text.appendChild(Z.el('span', 'lstate', st));
    b.appendChild(text);
    b.addEventListener('click', function () {
      if (l.offline) return Z.toast(l.name + ' ist nicht erreichbar');
      Promise.resolve(Z.lights.toggle(l.id)).then(function () { setTimeout(render, 400); });
      setTimeout(render, 80);
    });
    return b;
  }
  function lightTile(dev) {
    var s = states[dev.id];
    var b = Z.el('button', 'light focusable' + (isOn(dev.id) ? ' on' : '') + (isOffline(dev.id) ? ' offline' : ''));
    b.dataset.key = 'light:' + dev.id;
    b.setAttribute('aria-label', dev.name + ', ' + stateText(dev, s));
    var dot = Z.el('span', 'ldot');
    dot.innerHTML = icon(iconFor(dev));
    if (isOn(dev.id)) {
      var c = colorOf(s); dot.style.background = c; dot.style.boxShadow = '0 0 1.2rem ' + c;
      b.style.setProperty('--lc', c);                         // v35.4: the ring around the icon shows the brightness
      b.style.setProperty('--lcs', c + '3d');                 // v35.5: a soft glow of the light's colour in the card
      b.style.setProperty('--lb', s && s.brightness != null ? s.brightness : 100);
    }
    b.appendChild(dot);
    var text = Z.el('span', 'ltext');
    text.appendChild(Z.el('span', 'lname', dev.name));
    text.appendChild(Z.el('span', 'lstate', stateText(dev, s)));
    b.appendChild(text);
    b.addEventListener('click', function () {
      var st = states[dev.id];
      if (st && st.online === false) return Z.toast(dev.name + ' ist nicht erreichbar');
      setPower(dev, !(st && st.on));
    });
    if (dev.caps.brightness) {
      b.dataset.hold = '1';                                   // hold OK: dim with ▲▼
      b.addEventListener('hold', function () { startDim(dev); });
    }
    if (dimId === dev.id) {
      b.classList.add('dimming');
      var lvl = Z.el('span', 'ldim');
      lvl.innerHTML = '<i style="height:' + ((s && s.brightness) || 0) + '%"></i><b>' + ((s && s.brightness) || 0) + ' %</b>';
      b.appendChild(lvl);
    }
    return b;
  }
  // ------------------------------------------------------------ dimming on the tile: hold OK, then ▲▼
  var dimId = null;
  function startDim(dev) {
    if (isOffline(dev.id)) return Z.toast(dev.name + ' ist nicht erreichbar');
    dimId = dev.id;
    if (!isOn(dev.id)) setPower(dev, true);
    Z.toast('▲▼ dimmen · OK oder Zurück: fertig');
    render();
    Z.state.capture = function (k) {
      if (k === 'up' || k === 'down') { slide(k === 'up' ? 1 : -1, dev.id); return true; }
      stopDim();
      return k === 'enter' || k === 'back';                 // ◀▶ leave the tile as usual
    };
  }
  function stopDim() {
    dimId = null;
    Z.state.capture = null;
    flushBrightness();
    render();
  }
  function setupTile(title, sub, run) {
    var b = Z.el('button', 'light setup focusable');
    b.dataset.key = 'light:setup';
    var dot = Z.el('span', 'ldot');
    dot.innerHTML = icon('bulb');
    b.appendChild(dot);
    var text = Z.el('span', 'ltext');
    text.appendChild(Z.el('span', 'lname', title));
    text.appendChild(Z.el('span', 'lstate', sub));
    b.appendChild(text);
    b.addEventListener('click', run);
    return b;
  }

  // ------------------------------------------------------------ status card / chips / screensaver
  Z.hooks.status.push(function () {
    if (!key || !visible().length) return null;
    var all = Z.lights.list();                                   // v37.12: with the Ambilight (wiz.js) when there is one
    var onList = all.filter(function (d) { return d.on && !d.offline; });
    var offline = all.filter(function (d) { return d.offline; }).length;
    var n = onList.length;
    return {
      big: n === 0 ? 'Alle Lichter aus' : n === 1 ? '1 Licht an' : n + ' Lichter an',
      sub: (n ? onList.map(function (d) { return d.name; }).join(', ') : (all.length - offline) + ' Lichter bereit') +
        (offline ? ' · ' + offline + ' nicht erreichbar' : ''),
      chip: n ? (n === 1 ? '1 Licht an' : n + ' Lichter an') : null,
      saver: n ? (n === 1 ? '1 Licht an' : n + ' Lichter an') : '',
      actions: [
        { key: 'status:alloff', label: 'Alle aus', run: function () { Z.lightsAll(false); } },
        { key: 'status:allon', label: 'Alle an', run: function () { Z.lightsAll(true); } }
      ]
    };
  });

  // ------------------------------------------------------------ sheet (brightness & colour)
  Z.lightsAll = function (on) { setAll(on); };
  Z.lightsOnCount = function () { return key ? visible().filter(function (d) { return isOn(d.id); }).length : -1; };
  Z.openSheet = function (id) {
    var dev = byId(id);
    if (!dev) return;
    sheetId = id;
    Z.state.sheetOpen = true;
    $('sheet').hidden = false;
    fillSheet();
    fillExtras(dev);
    loadScenes(dev).then(function () { if (sheetId === dev.id) Z.keepFocus(function () { fillExtras(dev); }); });
    $(dev.caps.brightness ? 'sheetBrightness' : 'sheetPower').focus({ preventScroll: true });
  };
  Z.closeSheet = function () {
    flushBrightness();
    var id = sheetId;
    sheetId = null;
    Z.state.sheetOpen = false;
    $('sheet').hidden = true;
    var back = document.querySelector('[data-key="light:' + id + '"]');
    if (back) back.focus({ preventScroll: true });
  };
  function byId(id) {
    for (var i = 0; i < devices.length; i++) if (devices[i].id === id) return devices[i];
    return null;
  }
  function fillSheet() {
    var dev = byId(sheetId);
    if (!dev) return;
    var s = states[dev.id] || {};
    var c = colorOf(s);
    $('sheetTitle').textContent = dev.name;
    $('sheetSub').textContent = stateText(dev, s);
    $('sheetDot').style.background = s.on ? c : 'rgba(255,255,255,.15)';
    $('sheetDot').style.boxShadow = s.on ? '0 0 1.4rem ' + c : 'none';
    $('sheetDot').style.color = s.on ? '#121420' : 'rgba(255,255,255,.55)';
    $('sheetDot').innerHTML = icon(iconFor(dev));
    $('sheetPower').textContent = isOn(dev.id) ? 'Ausschalten' : 'Einschalten';
    var hasB = !!dev.caps.brightness;
    $('sheetBrightness').hidden = !hasB;
    $('sheetBrightness').previousElementSibling.hidden = !hasB;
    var b = s.brightness != null ? s.brightness : 50;
    $('sheetFill').style.width = b + '%';
    $('sheetValue').textContent = b + ' %';
    $('sheetBrightness').classList.toggle('low', b < 18);
    $('sheetBrightness').setAttribute('aria-valuenow', b);

    var options = COLORS.filter(function (o) { return o.ct ? dev.caps.ct : dev.caps.rgb; });
    $('sheetColorLabel').hidden = !options.length;
    Z.keepFocus(function () {
      var frag = document.createDocumentFragment();
      options.forEach(function (o, i) {
        var active = o.ct ? (s.ct && Math.abs(s.ct - o.ct) < 400 && !s.rgb) : s.rgb === o.rgb;
        var sw = Z.el('button', 'swatch focusable' + (active ? ' active' : ''));
        sw.dataset.key = 'swatch:' + i;
        sw.style.background = o.css || '#' + ('000000' + o.rgb.toString(16)).slice(-6);
        sw.setAttribute('aria-label', o.label);
        sw.addEventListener('click', function () { setColor(dev, o); });
        frag.appendChild(sw);
      });
      Z.replace($('sheetSwatches'), frag);
    });
  }
  function setColor(dev, o) {
    var s = states[dev.id] || (states[dev.id] = {});
    var p;
    if (o.ct) {
      var ct = Math.max(dev.caps.ct[0], Math.min(dev.caps.ct[1], o.ct));
      s.ct = ct; s.rgb = 0;
      p = control(dev, 'devices.capabilities.color_setting', 'colorTemperatureK', ct);
    } else {
      s.rgb = o.rgb;
      p = control(dev, 'devices.capabilities.color_setting', 'colorRgb', o.rgb);
    }
    s.on = true;
    render();
    p.catch(function (e) { Z.toast(dev.name + ': ' + e.message); });
  }
  var sendDevice = null;
  function slide(step, id) {
    var dev = byId(id || sheetId);
    if (!dev || !dev.caps.brightness) return false;
    if (isOffline(dev.id)) { Z.toast(dev.name + ' ist nicht erreichbar'); return true; }
    if (sendTimer && sendDevice !== dev.id) flushBrightness();
    sendDevice = dev.id;
    var s = states[dev.id] || (states[dev.id] = {});
    var min = dev.caps.brightness[0], max = dev.caps.brightness[1];
    var cur = s.brightness != null ? s.brightness : 50;
    var next = Math.round(cur / 10) * 10 + step * 10;   // 10-%-steps, ending at 1 % instead of 0
    next = Math.max(min || 1, Math.min(max || 100, next < 1 ? 1 : next));
    s.brightness = next;
    s.on = true;
    if (sheetId) fillSheet(); else render();
    clearTimeout(sendTimer);
    sendTimer = setTimeout(flushBrightness, 450);       // one request after the key presses stop
    return true;
  }
  function flushBrightness() {
    if (!sendTimer) return;
    clearTimeout(sendTimer);
    sendTimer = null;
    var dev = byId(sendDevice);
    if (!dev) return;
    var s = states[dev.id];
    render();
    if (!s.on) { setPower(dev, true); }
    control(dev, 'devices.capabilities.range', 'brightness', s.brightness)
      .catch(function (e) { Z.toast(dev.name + ': ' + e.message); });
  }
  $('sheetBrightness').addEventListener('slide', function (e) { slide(e.detail); });
  $('sheetHide').addEventListener('click', function () {
    var dev = byId(sheetId);
    if (!dev) return;
    var was = stripOff.indexOf(dev.id) < 0;
    setStrip(dev.id, !was);
    Z.closeSheet();
    Z.toast(was ? dev.name + ' ist nicht mehr auf der Start-Seite – Einstellungen → Start-Seite → Lichter' : dev.name + ' ist wieder auf der Start-Seite');
    var first = document.querySelector('#lights .focusable');
    if (first) first.focus({ preventScroll: true });
  });
  $('sheetLeft').addEventListener('click', function () { if (sheetId) moveLight(sheetId, -1); });
  $('sheetRight').addEventListener('click', function () { if (sheetId) moveLight(sheetId, 1); });
  [['sheetLeft', 'moveLeft'], ['sheetRight', 'moveRight'], ['sheetHide', 'eyeOff'], ['sheetPower', 'power']].forEach(function (p) {
    var b = $(p[0]); b.insertAdjacentHTML('afterbegin', icon(p[1]));
  });

  // Volume keys: brightness of the light that is open in the sheet or focused in the row
  Z.hooks.volume.push(function (a, dir) {
    if (Z.state.sheetOpen) return slide(dir);
    var k = a && a.dataset ? a.dataset.key || '' : '';
    if (k.indexOf('light:') !== 0 || k === 'light:setup') return false;
    return slide(dir, k.slice(6));
  });
  $('sheetPower').addEventListener('click', function () {
    var dev = byId(sheetId);
    if (dev) setPower(dev, !(states[dev.id] || {}).on);
  });

  // ------------------------------------------------------------ moods: one press sets all lights
  var MOODS = [
    { id: 'hell', name: 'Hell', icon: 'sun', b: 100, ct: 4500 },
    { id: 'gemuetlich', name: 'Gemütlich', icon: 'flame', b: 35, ct: 2700 },
    { id: 'lesen', name: 'Lesen', icon: 'book', b: 80, ct: 4000 },
    { id: 'kino', name: 'Kino', icon: 'film', kino: true },
    { id: 'nacht', name: 'Nachtlicht', icon: 'moon', b: 5, rgb: 0xff4a1c },
    { id: 'bunt', name: 'Bunt', icon: 'sparkles', b: 70, party: [0xff375f, 0x0a84ff, 0xbf5af2, 0x30d158, 0xff8a00, 0x40e0d0] },
    { id: 'aus', name: 'Alles aus', icon: 'power', off: true }
  ];
  var mood = Z.load('goveeMood', '');
  var moodCfg = Z.load('goveeMoodCfg', {});        // mood id -> { light id -> {on, b, rgb | ct | scene} } once edited
  function isBacklight(d) { return /backlight|tv|fernseh/i.test(d.name); }
  function moodById(id) { return MOODS.filter(function (m) { return m.id === id; })[0]; }
  function clampB(d, b) { return d.caps.brightness ? Math.max(d.caps.brightness[0] || 1, Math.min(d.caps.brightness[1] || 100, b)) : b; }
  /** What a mood does with one light: null = leave as it is, {on:false}, or {on:true, b, rgb|ct|scene}. */
  function planFor(m, d, i) {
    var cfg = moodCfg[m.id];
    if (cfg) return cfg[d.id] || null;
    if (m.off || (m.kino && !isBacklight(d))) return { on: false };
    var p = { on: true, b: m.kino ? 20 : m.b };
    var rgb = m.party ? m.party[i % m.party.length] : m.rgb, ct = m.kino ? 2700 : m.ct;
    if (rgb && d.caps.rgb) p.rgb = rgb; else if (ct && d.caps.ct) p.ct = ct;
    return p;
  }
  function planText(p) {
    if (!p) return 'Unverändert';
    if (!p.on) return 'Aus';
    var c = p.scene ? 'Szene „' + p.scene.name + '“' : p.rgb ? colorName(p.rgb) : p.ct ? p.ct + ' K' : '';
    return 'An · ' + (p.b != null ? p.b + ' %' : '') + (c ? ' · ' + c : '');
  }
  function colorName(rgb) { var c = COLORS.filter(function (o) { return o.rgb === rgb; })[0]; return c ? c.label : '#' + ('000000' + rgb.toString(16)).slice(-6); }
  function moodSummary(m) {
    var on = 0, off = 0;
    visible().forEach(function (d, i) { var p = planFor(m, d, i); if (p) { if (p.on) on++; else off++; } });
    return (on ? on + ' an' : '') + (on && off ? ' · ' : '') + (off ? off + ' aus' : '') || 'nichts';
  }
  function applyMood(m) {
    var list = visible().filter(function (d) { return !isOffline(d.id); });
    mood = m.id; Z.save('goveeMood', mood); renderMoods();
    Z.toast(m.name);
    var jobs = list.map(function (d, i) {
      return function () {
        var s = states[d.id] || (states[d.id] = {}), p = planFor(m, d, i);
        if (!p) return Promise.resolve();
        if (!p.on) {
          if (!s.on) return Promise.resolve();
          s.on = false; render();
          return control(d, 'devices.capabilities.on_off', 'powerSwitch', 0);
        }
        var steps = [];
        if (!s.on) steps.push(function () { return control(d, 'devices.capabilities.on_off', 'powerSwitch', 1); });
        if (p.scene) steps.push(function () { return control(d, 'devices.capabilities.dynamic_scene', p.scene.diy ? 'diyScene' : 'lightScene', p.scene.value); });
        else {
          if (p.b != null && d.caps.brightness) steps.push(function () { return control(d, 'devices.capabilities.range', 'brightness', clampB(d, p.b)); });
          if (p.rgb && d.caps.rgb) steps.push(function () { return control(d, 'devices.capabilities.color_setting', 'colorRgb', p.rgb); });
          else if (p.ct && d.caps.ct) steps.push(function () { return control(d, 'devices.capabilities.color_setting', 'colorTemperatureK', Math.max(d.caps.ct[0], Math.min(d.caps.ct[1], p.ct))); });
        }
        s.on = true; if (p.b != null) s.brightness = p.b; if (p.rgb) { s.rgb = p.rgb; } else if (p.ct) { s.ct = p.ct; s.rgb = 0; }
        render();
        return steps.reduce(function (q, f) { return q.then(f); }, Promise.resolve());
      };
    });
    // one light after the other – gentle on Govee's limits
    jobs.reduce(function (q, job) { return q.then(job).catch(function (e) { Z.toast(e.message); }); }, Promise.resolve())
      .then(function () { setTimeout(refreshStates, 4000); });
  }
  function renderMoods() {
    var box = $('moods');
    if (!box) return;
    box.parentNode.hidden = !key || !devices.length;
    Z.keepFocus(function () {
      var frag = document.createDocumentFragment();
      MOODS.forEach(function (m) {
        var b = Z.el('button', 'mood focusable' + (mood === m.id ? ' active' : '') + ' mood-' + m.id);
        b.dataset.key = 'mood:' + m.id;
        b.innerHTML = '<span class="mood-ic">' + icon(m.icon) + '</span><span class="mood-name">' + m.name + '</span><span class="mood-sum">' + moodSummary(m) + (moodCfg[m.id] ? ' · eigene' : '') + '</span>';
        b.addEventListener('click', function () { applyMood(m); });
        frag.appendChild(b);
      });
      Z.replace(box, frag);
    });
  }
  // ☰ on a mood: edit it, take over the lights as they are now, or back to the original
  Z.hooks.menu.push(function (a) {
    var k = a && a.dataset ? a.dataset.key || '' : '';
    if (k.indexOf('mood:') !== 0) return null;
    var m = moodById(k.slice(5));
    if (!m) return null;
    return { title: m.name, items: [
      { label: 'Bearbeiten – was jedes Licht macht', icon: 'sliders', run: function () { openEditor(m.id); } },
      { label: 'So wie das Licht gerade ist speichern', icon: 'image', run: function () { captureMood(m); } }
    ].concat(moodCfg[m.id] ? [{ label: 'Zurücksetzen', icon: 'refresh', run: function () { delete moodCfg[m.id]; Z.save('goveeMoodCfg', moodCfg); renderMoods(); Z.toast(m.name + ' zurückgesetzt'); } }] : []) };
  });
  function materialize(m) {
    if (moodCfg[m.id]) return moodCfg[m.id];
    var cfg = {};
    visible().forEach(function (d, i) { var p = planFor(m, d, i); if (p) cfg[d.id] = p; });
    moodCfg[m.id] = cfg;
    return cfg;
  }
  function captureMood(m) {
    var cfg = {};
    visible().forEach(function (d) {
      var s = states[d.id];
      if (!s || s.online === false) return;
      cfg[d.id] = s.on ? { on: true, b: s.brightness, rgb: s.rgb || undefined, ct: !s.rgb && s.ct ? s.ct : undefined } : { on: false };
    });
    moodCfg[m.id] = cfg; Z.save('goveeMoodCfg', moodCfg); renderMoods();
    Z.toast(m.name + ': so gespeichert');
  }

  // ------------------------------------------------------------ mood editor: every light in a row, what it does
  var edMood = null;
  var ED_B = [5, 10, 25, 50, 75, 100];
  function edColors(d) {
    var list = [];
    if (d.caps.ct) list.push({ ct: 2700, label: 'Warmweiß' }, { ct: 4000, label: 'Neutral' }, { ct: 6500, label: 'Kaltweiß' });
    if (d.caps.rgb) COLORS.forEach(function (o) { if (o.rgb) list.push({ rgb: o.rgb, label: o.label }); });
    (scenes[d.id] || []).forEach(function (o) { list.push({ scene: { name: o.name, value: o.value }, label: 'Szene „' + o.name + '“' }); });
    (diy[d.id] || []).forEach(function (o) { list.push({ scene: { name: o.name, value: o.value, diy: true }, label: 'Eigene „' + o.name + '“' }); });
    return list;
  }
  function sameColor(p, o) { return o.scene ? !!(p.scene && p.scene.name === o.scene.name) : o.rgb ? p.rgb === o.rgb && !p.scene : !!(o.ct && p.ct === o.ct && !p.rgb && !p.scene); }
  function openEditor(id) {
    edMood = id;
    renderEditor();
    Z.overlay($('moodEditor'), function () { renderMoods(); });
    visible().reduce(function (q, d) { return q.then(function () { return loadScenes(d); }); }, Promise.resolve())
      .then(function () { if (!$('moodEditor').hidden) Z.keepFocus(renderEditor); });
  }
  function renderEditor() {
    var m = moodById(edMood);
    $('meTitle').textContent = m.name;
    $('meSub').textContent = moodCfg[m.id] ? 'Eigene Einstellung' : 'Voreinstellung – jede Änderung macht daraus eine eigene';
    var frag = document.createDocumentFragment();
    visible().forEach(function (d, i) {
      var p = planFor(m, d, i);
      var row = Z.el('div', 'me-row' + (p && p.on ? ' on' : ''));
      var dot = Z.el('span', 'me-dot');
      dot.innerHTML = icon(iconFor(d));
      if (p && p.on) { var c = p.rgb ? '#' + ('000000' + p.rgb.toString(16)).slice(-6) : p.ct ? colorOf({ ct: p.ct }) : p.scene ? '#bf5af2' : '#ffc078'; dot.style.background = c; dot.style.color = '#121420'; }
      row.appendChild(dot);
      var t = Z.el('div', 'me-name');
      t.innerHTML = '<b></b><span></span>';
      t.firstChild.textContent = d.name;
      t.lastChild.textContent = planText(p);
      row.appendChild(t);
      var act = Z.el('button', 'pill-btn focusable', !p ? 'Unverändert' : p.on ? 'An' : 'Aus');
      act.dataset.key = 'me:' + d.id + ':act';
      act.addEventListener('click', function () {
        var cfg = materialize(m), cur = cfg[d.id];
        if (!cur) cfg[d.id] = { on: false };
        else if (!cur.on) cfg[d.id] = { on: true, b: 50, ct: d.caps.ct ? 2700 : undefined };
        else delete cfg[d.id];
        changed();
      });
      row.appendChild(act);
      if (p && p.on && d.caps.brightness && !p.scene) {
        var bb = Z.el('button', 'pill-btn focusable', (p.b != null ? p.b : 50) + ' %');
        bb.dataset.key = 'me:' + d.id + ':b';
        bb.addEventListener('click', function () {
          var cfg = materialize(m), cur = cfg[d.id], k = ED_B.indexOf(cur.b);
          cur.b = ED_B[(k + 1) % ED_B.length];
          changed();
        });
        row.appendChild(bb);
      }
      var cols = edColors(d);
      if (p && p.on && cols.length) {
        var ci = -1;
        cols.forEach(function (o, k) { if (sameColor(p, o)) ci = k; });
        var cb = Z.el('button', 'pill-btn focusable me-color', ci >= 0 ? cols[ci].label : 'Farbe');
        cb.dataset.key = 'me:' + d.id + ':c';
        cb.addEventListener('click', function () {
          var cfg = materialize(m), cur = cfg[d.id], o = cols[(ci + 1) % cols.length];
          delete cur.rgb; delete cur.ct; delete cur.scene;
          if (o.scene) cur.scene = o.scene; else if (o.rgb) cur.rgb = o.rgb; else cur.ct = o.ct;
          changed();
        });
        row.appendChild(cb);
      }
      frag.appendChild(row);
    });
    Z.replace($('meRows'), frag);
  }
  function changed() { Z.save('goveeMoodCfg', moodCfg); Z.keepFocus(renderEditor); }
  $('mePrev').addEventListener('click', function () { var i = MOODS.indexOf(moodById(edMood)); edMood = MOODS[(i + MOODS.length - 1) % MOODS.length].id; Z.keepFocus(renderEditor); });
  $('meNext').addEventListener('click', function () { var i = MOODS.indexOf(moodById(edMood)); edMood = MOODS[(i + 1) % MOODS.length].id; Z.keepFocus(renderEditor); });
  $('meTry').addEventListener('click', function () { applyMood(moodById(edMood)); });
  $('meCapture').addEventListener('click', function () { captureMood(moodById(edMood)); Z.keepFocus(renderEditor); });
  $('meReset').addEventListener('click', function () { delete moodCfg[edMood]; Z.save('goveeMoodCfg', moodCfg); Z.keepFocus(renderEditor); });
  $('meDone').addEventListener('click', function () { Z.closeOverlay(); });
  $('moodEdit').addEventListener('click', function () { openEditor(mood || MOODS[0].id); });

  // for the control center and the phone
  Z.lights = {
    list: function () { return visible().map(function (d) { var s = states[d.id] || {}; return { id: d.id, name: d.name, on: isOn(d.id), offline: isOffline(d.id), b: s.brightness, color: colorOf(s), icon: iconFor(d) }; }); },
    toggle: function (id) { var d = byId(id); if (d && !isOffline(id)) return setPower(d, !isOn(id)); },
    setOn: function (id, on) { var d = byId(id); if (d && !isOffline(id)) return setPower(d, !!on); },   // v50.5: on/off as asked (Home), not a flip of what TV2K believes
    refreshAll: function () { lastRefresh = 0; return refreshStates(); },          // v48.4: after "Abwesend" ends
    dim: function (id, dir) { return slide(dir, id); },
    moods: function () { return MOODS.map(function (m) { return { id: m.id, name: m.name, icon: m.icon, active: mood === m.id }; }); },
    applyMood: function (id) { var m = moodById(id); if (m) applyMood(m); },
    setBrightness: function (id, b) {
      var d = byId(id); if (!d || !d.caps.brightness) return;
      var s = states[id] || (states[id] = {});
      var wasOn = s.on;
      s.brightness = clampB(d, Math.round(b)); s.on = true; render();
      return control(d, 'devices.capabilities.range', 'brightness', s.brightness).catch(function (e) { s.on = wasOn; render(); Z.toast(d.name + ': ' + e.message); });
    },
    setColor: function (id, o) { var d = byId(id); if (d) setColor(d, o); },
    colors: function () { return COLORS.map(function (o) { return { label: o.label, rgb: o.rgb || 0, ct: o.ct || 0, css: o.css || '#' + ('000000' + (o.rgb || 0).toString(16)).slice(-6) }; }); },
    setTimer: function (id, minutes, on) { var d = byId(id); if (d) setTimer(d, minutes, on); }
  };

  // ------------------------------------------------------------ v44: the GoveeLife air purifier (H7127 …): on/off, levels, modes, filter, timer
  var GEAR_DE = { sleep: 'Schlafmodus', low: 'Niedrig', medium: 'Mittel', mid: 'Mittel', high: 'Hoch', custom: 'Eigenes Programm', auto: 'Auto', gearmode: 'Stufe' };
  function gearDe(n) { var k = String(n || '').toLowerCase().replace(/[^a-z]/g, ''); return GEAR_DE[k] || n; }
  function appById(id) { for (var i = 0; i < appliances.length; i++) if (appliances[i].id === id) return appliances[i]; return null; }
  function choices(dev) { return (dev.caps.work || []).map(function (c) { return Object.assign({ label: gearDe(c.name) }, c); }); }
  function choiceNow(dev) {
    var w = (states[dev.id] || {}).work;
    if (!w) return null;
    var cs = choices(dev);
    return cs.filter(function (c) { return c.work === w.work && (c.value === w.value || c.name === c.mode); })[0] || null;
  }
  function levels(dev) { return choices(dev).filter(function (c) { return c.name !== c.mode; }); }   // the fan levels (Sleep, Low, High)
  function purifierInfo(dev) {
    var s = states[dev.id] || {}, ch = choiceNow(dev), t = timers[dev.id], on = isOn(dev.id);
    return { id: dev.id, sku: dev.sku, name: dev.name, on: on, offline: isOffline(dev.id), mode: ch ? ch.label : null,
      level: ch && ch.name !== ch.mode ? levels(dev).map(function (x) { return x.name; }).indexOf(ch.name) : -1, levels: levels(dev).length,
      filter: dev.caps.filter ? (s.filter != null ? s.filter : null) : undefined, air: dev.caps.air && s.air ? s.air : null,
      timer: t && t.at > Date.now() ? { at: t.at, on: t.on } : null,
      choices: choices(dev).map(function (c) { return { label: c.label, work: c.work, value: c.value, active: !!(on && ch && ch.work === c.work && ch.value === c.value) }; }) };
  }
  function setWork(dev, work, value) {
    var s = states[dev.id] || (states[dev.id] = {}), before = s.work, wasOn = s.on;
    s.work = { work: +work, value: +value }; s.on = true; render(); purifierChanged();
    return (wasOn ? Promise.resolve() : control(dev, 'devices.capabilities.on_off', 'powerSwitch', 1))
      .then(function () { return control(dev, 'devices.capabilities.work_mode', 'workMode', { workMode: +work, modeValue: +value }); })
      .catch(function (e) { s.work = before; s.on = wasOn; render(); purifierChanged(); Z.toast(dev.name + ': ' + e.message); });
  }
  function purifierChanged() { if (Z.floorplan && Z.floorplan.update) Z.floorplan.update(); if (Z.phoneSnap) Z.phoneSnap(); }
  Z.purifier = {
    list: function () { return appliances.filter(function (d) { return /air_purifier/i.test(d.type || '') || /^H712\d$/.test(d.sku || ''); }).map(purifierInfo); },
    get: function (id) { var d = appById(id); return d ? purifierInfo(d) : null; },
    power: function (id, on) { var d = appById(id); if (d) return setPower(d, on == null ? !isOn(id) : !!on).then(purifierChanged); },
    set: function (id, work, value) { var d = appById(id); if (d) return setWork(d, work, value); },
    /** ▲▼ on its tile: one fan level up or down (off and ▲: on, at the lowest level). */
    step: function (id, dir) {
      var d = appById(id); if (!d) return;
      var ls = levels(d), ch = choiceNow(d), i = ch ? ls.map(function (x) { return x.name; }).indexOf(ch.name) : -1;
      if (!isOn(id)) { if (dir > 0 && ls[0]) setWork(d, ls[0].work, ls[0].value); else if (dir > 0) setPower(d, true); return; }
      var j = Math.max(0, Math.min(ls.length - 1, i < 0 ? 0 : i + dir));
      if (ls[j] && j !== i) setWork(d, ls[j].work, ls[j].value);
    },
    timer: function (id, minutes) { var d = appById(id); if (d) { setTimer(d, minutes, false); purifierChanged(); } },
    refresh: function (id) { var d = appById(id); return d ? fetchState(d).then(function () { render(); purifierChanged(); }) : Promise.resolve(); }
  };

  // ------------------------------------------------------------ scenes and music mode of one light (in its sheet)
  var scenes = {};                                   // id -> [{name, value}]
  var diy = {};                                     // id -> own scenes made in the Govee app
  function loadScenes(dev) {
    var jobs = [];
    if (dev.caps.scenes && !scenes[dev.id]) jobs.push(request('POST', '/device/scenes', { sku: dev.sku, device: dev.id }).then(function (json) {
      var caps = (json.payload && json.payload.capabilities) || [];
      var c = caps.filter(function (x) { return x.instance === 'lightScene'; })[0];
      scenes[dev.id] = c && c.parameters && c.parameters.options ? c.parameters.options : [];
    }).catch(function () { scenes[dev.id] = []; }));
    if (dev.caps.diy && !diy[dev.id]) jobs.push(request('POST', '/device/diy-scenes', { sku: dev.sku, device: dev.id }).then(function (json) {
      var caps = (json.payload && json.payload.capabilities) || [];
      var c = caps.filter(function (x) { return x.instance === 'diyScene'; })[0];
      diy[dev.id] = c && c.parameters && c.parameters.options ? c.parameters.options : [];
    }).catch(function () { diy[dev.id] = []; }));
    return Promise.all(jobs);
  }
  Z.lightScenes = function (id) { return (scenes[id] || []).concat(diy[id] || []); };
  function chips(boxId, labelId, list, active, run) {
    $(labelId).hidden = !list.length;
    $(boxId).hidden = !list.length;
    var frag = document.createDocumentFragment();
    list.forEach(function (o, i) {
      var b = Z.el('button', 'chip focusable' + (active === o.name ? ' on' : ''), o.name);
      b.dataset.key = boxId + ':' + i;
      b.addEventListener('click', function () { run(o); });
      frag.appendChild(b);
    });
    Z.replace($(boxId), frag);
  }
  var lastScene = {};
  var TOGGLE_NAMES = { dreamViewToggle: 'DreamView (Ambilight)', gradientToggle: 'Farbverlauf', nightlightToggle: 'Nachtlicht',
    sceneStageToggle: 'Szenen-Bühne', airDeflectorToggle: 'Luftklappe', oscillationToggle: 'Schwenken', thermostatToggle: 'Thermostat', warmMistToggle: 'Warmnebel' };
  var CT_STEPS = [2200, 2700, 3500, 4500, 5500, 6500];
  var TIMER_STEPS = [[15, false], [30, false], [60, false], [120, false], [30, true], [60, true]];
  function fillMore(dev) {
    var s = states[dev.id] || {};
    // colour temperature in steps
    chips('sheetCt', 'sheetCtLabel', dev.caps.ct ? CT_STEPS.filter(function (k) { return k >= dev.caps.ct[0] - 300 && k <= dev.caps.ct[1] + 300; })
      .map(function (k) { return { name: k + ' K', value: k }; }) : [], s.ct && !s.rgb ? (Math.round(s.ct / 100) * 100) + ' K' : '', function (o) {
      setColor(dev, { ct: o.value }); Z.keepFocus(function () { fillMore(dev); });
    });
    // switches the light has (DreamView = ambilight of the TV backlight, gradient, night light …)
    var tg = (dev.caps.toggles || []).map(function (t) { return { name: (TOGGLE_NAMES[t] || t.replace(/Toggle$/, '')) + ((s.toggles || {})[t] ? ' · an' : ' · aus'), value: t, on: !!(s.toggles || {})[t] }; });
    chips('sheetToggles', 'sheetTogglesLabel', tg, null, function (o) {
      var st = states[dev.id] || (states[dev.id] = {});
      st.toggles = st.toggles || {};
      st.toggles[o.value] = !o.on;
      control(dev, 'devices.capabilities.toggle', o.value, o.on ? 0 : 1).catch(function (e) { Z.toast(dev.name + ': ' + e.message); });
      Z.keepFocus(function () { fillMore(dev); });
    });
    Array.prototype.forEach.call($('sheetToggles').children, function (b, i) { b.classList.toggle('on', tg[i] && tg[i].on); });
    chips('sheetDiy', 'sheetDiyLabel', (diy[dev.id] || []).concat(dev.caps.snapshots || []), lastScene[dev.id], function (o) {
      lastScene[dev.id] = o.name;
      var isSnap = (dev.caps.snapshots || []).indexOf(o) >= 0;
      control(dev, 'devices.capabilities.dynamic_scene', isSnap ? 'snapshot' : 'diyScene', o.value)
        .then(function () { Z.toast(dev.name + ': ' + o.name); }).catch(function (e) { Z.toast(dev.name + ': ' + e.message); });
      Z.keepFocus(function () { fillMore(dev); });
    });
    // timers (kept by TV2K itself – they go off even while Netflix is open)
    var t = timers[dev.id];
    var list = TIMER_STEPS.map(function (x) { return { name: (x[1] ? 'An in ' : 'Aus in ') + (x[0] >= 60 ? x[0] / 60 + ' Std' : x[0] + ' Min'), value: x }; });
    if (t && t.at > Date.now()) list.unshift({ name: 'Timer löschen', value: null });
    chips('sheetTimers', 'sheetTimersLabel', list, null, function (o) {
      setTimer(dev, o.value ? o.value[0] : 0, o.value ? o.value[1] : false);
      Z.keepFocus(function () { fillMore(dev); });
    });
    $('sheetTimerState').textContent = t && t.at > Date.now() ? (t.on ? 'Geht an um ' : 'Geht aus um ') + new Date(t.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  }
  // ------------------------------------------------------------ timers per light
  var timers = Z.load('lightTimers', {});
  function setTimer(dev, minutes, on) {
    var at = 0, N = window.Android;
    if (N && N.setLightTimer && !dev.ble) at = N.setLightTimer(dev.id, dev.sku, minutes, on);
    else if (minutes) {                                 // browser preview
      at = Date.now() + minutes * 60000;
      setTimeout(function () { setPower(dev, on); }, minutes * 60000);
    }
    if (minutes) { timers[dev.id] = { at: at || Date.now() + minutes * 60000, on: on }; Z.toast(dev.name + (on ? ': geht in ' : ': geht in ') + minutes + ' Min ' + (on ? 'an' : 'aus')); }
    else { delete timers[dev.id]; Z.toast(dev.name + ': Timer gelöscht'); }
    Z.save('lightTimers', timers);
    render();
  }
  function fillExtras(dev) {
    fillMore(dev);
    chips('sheetScenes', 'sheetSceneLabel', scenes[dev.id] || [], lastScene[dev.id], function (o) {
      lastScene[dev.id] = o.name;
      var s = states[dev.id] || (states[dev.id] = {}); s.on = true; render();
      control(dev, 'devices.capabilities.dynamic_scene', 'lightScene', o.value).then(function () { Z.toast(dev.name + ': ' + o.name); })
        .catch(function (e) { Z.toast(dev.name + ': ' + e.message); });
      Z.keepFocus(function () { fillExtras(dev); });
    });
    chips('sheetMusic', 'sheetMusicLabel', dev.caps.music || [], lastScene[dev.id], function (o) {
      lastScene[dev.id] = o.name;
      control(dev, 'devices.capabilities.music_setting', 'musicMode', { musicMode: o.value, sensitivity: 80 })
        .then(function () { Z.toast(dev.name + ': Musik ' + o.name); }).catch(function (e) { Z.toast(dev.name + ': ' + e.message); });
      Z.keepFocus(function () { fillExtras(dev); });
    });
  }

  // ------------------------------------------------------------ settings
  // v29: the Govee key is entered on the phone (Mehr → Geräte); the TV only shows the hidden lights
  function renderSettingsState() { renderPicker(); }
  if (DEMO && !key) key = 'demo';
  Z.hooks.settings.push(function () { renderSettingsState(); });

  // ------------------------------------------------------------ lifecycle
  Z.hooks.resume.push(function () {
    if (!key) return render();
    var ready = devices.length && Z.load('goveeDevicesV', 0) >= 5 ? Promise.resolve() : loadDevices();
    render();
    ready.then(function () {
      if (Date.now() - lastRefresh > 60000) return refreshStates();
      render();
    }).catch(function (e) { render(); Z.toast('Govee: ' + e.message); });
    clearInterval(pollTimer);
    pollTimer = setInterval(refreshStates, POLL_MS);
  });
  Z.hooks.pause.push(function () { clearInterval(pollTimer); pollTimer = null; });

  // ------------------------------------------------------------ browser demo (?demo)
  function demoResponse(path, payload) {
    if (path === '/user/devices') {
      var mk = function (id, name, sku) {
        return { device: id, sku: sku, deviceName: name, capabilities: [
          { instance: 'powerSwitch' }, { instance: 'brightness', parameters: { range: { min: 1, max: 100 } } },
          { instance: 'colorRgb' }, { instance: 'colorTemperatureK', parameters: { range: { min: 2000, max: 9000 } } },
          { type: 'devices.capabilities.dynamic_scene', instance: 'lightScene' },
          { type: 'devices.capabilities.dynamic_scene', instance: 'diyScene' },
          { type: 'devices.capabilities.toggle', instance: 'dreamViewToggle' }, { type: 'devices.capabilities.toggle', instance: 'gradientToggle' },
          { type: 'devices.capabilities.music_setting', instance: 'musicMode', parameters: { fields: [{ fieldName: 'musicMode',
            options: [{ name: 'Energisch', value: 1 }, { name: 'Rhythmus', value: 2 }, { name: 'Spektrum', value: 3 }, { name: 'Rolling', value: 4 }] }] } }] };
      };
      return { code: 200, data: [mk('a', 'Neon Rope', 'H61A0'), mk('b', 'LED-Streifen 1', 'H6159'), mk('c', 'LED-Streifen 2', 'H6159'),
        mk('d', 'Glühbirne Schlafzimmer', 'H6008'), mk('e', 'Glühbirne Küche', 'H6008'), mk('f', 'TV Backlight', 'H6199'), mk('g', 'Regal LED', 'H612F'),
        { device: '11825917', sku: 'H6xxx', deviceName: 'Basic Group Control', capabilities: [{ instance: 'powerSwitch' }] }] };   // v44.9: the H7127 went back – the Levoit is in levoit.js
    }
    if (path === '/device/state' && payload.device === 'p') {
      return { code: 200, payload: { capabilities: [{ instance: 'online', state: { value: true } }, { instance: 'powerSwitch', state: { value: 1 } },
        { instance: 'workMode', state: { value: { workMode: 1, modeValue: 2 } } }, { instance: 'filterLifeTime', state: { value: { value: 73 } } },
        { instance: 'airQuality', state: { value: '' } }] } };
    }
    if (path === '/device/state') {
      var on = { a: [1, 40, 0xff375f], b: [1, 65, 0], d: [1, 30, 0], e: [0, 80, 0] }[payload.device] || [0, 50, 0];
      return { code: 200, payload: { capabilities: [
        { instance: 'online', state: { value: payload.device !== 'e' } }, { instance: 'powerSwitch', state: { value: payload.device === 'e' ? 1 : on[0] } },
        { instance: 'brightness', state: { value: on[1] } }, { instance: 'colorRgb', state: { value: on[2] } },
        { instance: 'colorTemperatureK', state: { value: on[2] ? 0 : 2700 } }] } };
    }
    if (path === '/device/diy-scenes') {
      return { code: 200, payload: { capabilities: [{ instance: 'diyScene', parameters: { options: [{ name: 'Mein Abend', value: 9001 }, { name: 'Gaming', value: 9002 }] } }] } };
    }
    if (path === '/device/scenes') {
      return { code: 200, payload: { capabilities: [{ instance: 'lightScene', parameters: { options:
        ['Sonnenuntergang', 'Polarlicht', 'Kerzenlicht', 'Ozean', 'Wald', 'Feuerwerk', 'Romantik', 'Kino', 'Lesen', 'Party', 'Regenbogen', 'Schlafen']
          .map(function (n, i) { return { name: n, value: { id: 100 + i, paramId: 200 + i } }; }) } }] } };
    }
    return { code: 200 };
  }
})();
