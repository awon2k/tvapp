/* Zuhause – Govee lights (cloud API v2, key from the Govee Home app).
 * Shows every Govee light as a tile, OK toggles it, ☰ opens brightness and colour.
 * Keeps well inside Govee's limit of 10,000 requests a day: state is read on start,
 * when returning to the launcher (at most once a minute) and every 5 minutes while visible. */
(function () {
  'use strict';

  var API = 'https://openapi.api.govee.com/router/api/v1';
  var POLL_MS = 5 * 60 * 1000;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);

  var key = Z.load('goveeKey', '');
  var devices = Z.load('goveeDevices', []);   // [{id, sku, name, caps:{power, brightness, rgb, ct}}]
  var states = {};                             // id -> {on, brightness, rgb, ct, online}
  var hidden = Z.load('goveeHidden', []);      // device ids hidden on this TV
  var order = Z.load('goveeOrder', []);        // device ids in the order chosen on this TV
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
      devices = (json.data || []).map(parseDevice).filter(function (d) { return d.caps.power && !d.group; });
      Z.save('goveeDevices', devices);
      Z.save('goveeDevicesV', 2);                // version 15: scenes and music mode are read too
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
      else if (c.instance === 'musicMode') {
        var f = ((c.parameters && c.parameters.fields) || []).filter(function (x) { return x.fieldName === 'musicMode'; })[0];
        caps.music = f && f.options ? f.options.map(function (o) { return { name: o.name, value: o.value }; }) : [];
      }
    });
    // Groups from the Govee app ("Basic Group Control") have no state of their own and always look
    // unreachable. They show up with a group SKU/type, or with a plain number as id instead of a MAC-style one.
    var group = /group/i.test(d.sku || '') || /group/i.test(d.type || '') ||
      /^\d+$/.test(String(d.device || ''));
    return { id: d.device, sku: d.sku, name: d.deviceName || d.sku, caps: caps, group: group };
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
      });
      states[dev.id] = s;
    });
  }
  function refreshStates() {
    if (!key || !devices.length) return Promise.resolve();
    lastRefresh = Date.now();
    // One after another – gentle on Govee's per-device limits.
    return devices.reduce(function (p, dev) {
      return p.then(function () { return fetchState(dev).catch(function () { states[dev.id] = { on: false, online: false }; }); });
    }, Promise.resolve()).then(render);
  }

  function control(dev, type, instance, value) {
    return request('POST', '/device/control', {
      sku: dev.sku, device: dev.id, capability: { type: type, instance: instance, value: value }
    });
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
  function moveLight(id, dir) {
    var list = visible().map(function (d) { return d.id; });
    var i = list.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    list.splice(i, 1); list.splice(j, 0, id);
    order = list.concat(order.filter(function (x) { return list.indexOf(x) < 0; }));
    Z.save('goveeOrder', order);
    render();
  }

  // ------------------------------------------------------------ tiles
  function iconFor(dev) {
    var n = (dev.name + ' ' + dev.sku).toLowerCase();
    if (/rope|neon|schlauch/.test(n)) return 'rope';
    if (/tv|backlight|ambi|sync|kamera|camera/.test(n)) return 'tv';
    if (/strip|streifen|led/.test(n)) return 'strip';
    if (/plug|stecker|steckdose/.test(n)) return 'plug';
    if (/lamp|lampe|schrank/.test(n)) return 'lamp';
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
    return s.brightness != null ? 'An · ' + s.brightness + ' %' : 'An';
  }

  function render() {
    renderMoods();
    var row = $('lights');
    Z.keepFocus(function () {
      var frag = document.createDocumentFragment();
      if (!key) {
        frag.appendChild(setupTile('Govee verbinden', 'API-Schlüssel in den Einstellungen eintragen', function () { Z.openSettings('goveeKey'); }));
      } else if (!visible().length) {
        frag.appendChild(setupTile('Keine Govee-Geräte gefunden', 'Einstellungen öffnen und erneut suchen', function () { Z.openSettings('goveeKey'); }));
      } else {
        visible().forEach(function (dev) { frag.appendChild(lightTile(dev)); });
      }
      Z.replace(row, frag);
    });
    var on = visible().filter(function (d) { return isOn(d.id); }).length;
    $('lightsHint').textContent = key && devices.length ? 'OK schaltet · ☰ Helligkeit, Farbe, Position · Lautstärke dimmt' : '';
    Z.renderStatus();
    if (sheetId) fillSheet();
    return on;
  }
  function lightTile(dev) {
    var s = states[dev.id];
    var b = Z.el('button', 'light focusable' + (isOn(dev.id) ? ' on' : '') + (isOffline(dev.id) ? ' offline' : ''));
    b.dataset.key = 'light:' + dev.id;
    b.setAttribute('aria-label', dev.name + ', ' + stateText(dev, s));
    var dot = Z.el('span', 'ldot');
    dot.innerHTML = icon(iconFor(dev));
    if (isOn(dev.id)) { var c = colorOf(s); dot.style.background = c; dot.style.boxShadow = '0 0 1.2rem ' + c; }
    b.appendChild(dot);
    b.appendChild(Z.el('span', 'tgl'));
    var text = Z.el('span', 'ltext');
    text.appendChild(Z.el('span', 'lname', dev.name));
    text.appendChild(Z.el('span', 'lstate', stateText(dev, s)));
    b.appendChild(text);
    b.addEventListener('click', function () {
      var st = states[dev.id];
      if (st && st.online === false) return Z.toast(dev.name + ' ist nicht erreichbar');
      setPower(dev, !(st && st.on));
    });
    return b;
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
    var onList = visible().filter(function (d) { return isOn(d.id); });
    var offline = visible().filter(function (d) { return isOffline(d.id); }).length;
    var n = onList.length;
    return {
      big: n === 0 ? 'Alle Lichter aus' : n === 1 ? '1 Licht an' : n + ' Lichter an',
      sub: (n ? onList.map(function (d) { return d.name; }).join(', ') : (visible().length - offline) + ' Lichter bereit') +
        (offline ? ' · ' + offline + ' nicht erreichbar' : ''),
      chip: n ? (n === 1 ? '1 Licht an' : n + ' Lichter an') : null,
      saver: n ? (n === 1 ? '1 Licht an' : n + ' Lichter an') : '',
      actions: [
        { key: 'status:alloff', label: 'Alle aus', run: function () { setAll(false); } },
        { key: 'status:allon', label: 'Alle an', run: function () { setAll(true); } }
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
    hidden.push(dev.id);
    Z.save('goveeHidden', hidden);
    Z.closeSheet();
    render();
    Z.toast(dev.name + ' ausgeblendet – in den Einstellungen wieder einblendbar');
    var first = document.querySelector('#lights .focusable');
    if (first) first.focus({ preventScroll: true });
  });
  $('goveeUnhide').addEventListener('click', function () {
    hidden = []; Z.save('goveeHidden', hidden);
    renderSettingsState(); render();
    Z.toast('Alle Lichter werden wieder gezeigt');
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
  function isBacklight(d) { return /backlight|tv|fernseh/i.test(d.name); }
  function applyMood(m) {
    var list = visible().filter(function (d) { return !isOffline(d.id); });
    mood = m.id; Z.save('goveeMood', mood); renderMoods();
    Z.toast(m.name);
    var jobs = list.map(function (d, i) {
      return function () {
        var s = states[d.id] || (states[d.id] = {});
        if (m.off || (m.kino && !isBacklight(d))) {
          if (!s.on) return Promise.resolve();
          s.on = false; render();
          return control(d, 'devices.capabilities.on_off', 'powerSwitch', 0);
        }
        var b = m.kino ? 20 : m.b, steps = [];
        if (!s.on) steps.push(function () { return control(d, 'devices.capabilities.on_off', 'powerSwitch', 1); });
        if (d.caps.brightness) steps.push(function () { return control(d, 'devices.capabilities.range', 'brightness', Math.max(d.caps.brightness[0] || 1, Math.min(d.caps.brightness[1] || 100, b))); });
        var rgb = m.party ? m.party[i % m.party.length] : m.rgb, ct = m.kino ? 2700 : m.ct;
        if (rgb && d.caps.rgb) steps.push(function () { return control(d, 'devices.capabilities.color_setting', 'colorRgb', rgb); });
        else if (ct && d.caps.ct) steps.push(function () { return control(d, 'devices.capabilities.color_setting', 'colorTemperatureK', Math.max(d.caps.ct[0], Math.min(d.caps.ct[1], ct))); });
        s.on = true; s.brightness = b; if (rgb && d.caps.rgb) { s.rgb = rgb; } else if (ct) { s.ct = ct; s.rgb = 0; }
        render();
        return steps.reduce(function (p, f) { return p.then(f); }, Promise.resolve());
      };
    });
    // one light after the other – gentle on Govee's limits
    jobs.reduce(function (p, job) { return p.then(job).catch(function (e) { Z.toast(e.message); }); }, Promise.resolve())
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
        b.innerHTML = '<span class="mood-ic">' + icon(m.icon) + '</span><span>' + m.name + '</span>';
        b.addEventListener('click', function () { applyMood(m); });
        frag.appendChild(b);
      });
      Z.replace(box, frag);
    });
  }

  // ------------------------------------------------------------ scenes and music mode of one light (in its sheet)
  var scenes = {};                                   // id -> [{name, value}]
  function loadScenes(dev) {
    if (!dev.caps.scenes || scenes[dev.id]) return Promise.resolve();
    return request('POST', '/device/scenes', { sku: dev.sku, device: dev.id }).then(function (json) {
      var caps = (json.payload && json.payload.capabilities) || [];
      var c = caps.filter(function (x) { return x.instance === 'lightScene'; })[0];
      scenes[dev.id] = c && c.parameters && c.parameters.options ? c.parameters.options : [];
    }).catch(function () { scenes[dev.id] = []; });
  }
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
  function fillExtras(dev) {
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
  function renderSettingsState(msg) {
    $('goveeState').textContent = msg || (key
      ? (devices.length ? devices.length + ' Geräte verbunden: ' + devices.map(function (d) { return d.name; }).join(', ') : 'Schlüssel gespeichert, keine Geräte gefunden')
      : 'Noch nicht verbunden');
    $('goveeUnhide').hidden = !hidden.length;
    $('hiddenLightsState').textContent = hidden.length
      ? devices.filter(function (d) { return hidden.indexOf(d.id) >= 0; }).map(function (d) { return d.name; }).join(', ')
      : 'Keine';
  }
  if (DEMO && !key) key = 'demo';
  $('goveeKey').value = key;
  Z.hooks.settings.push(function () { renderSettingsState(); });
  $('goveeSave').addEventListener('click', function () {
    var v = $('goveeKey').value.trim();
    if (!v) {
      key = ''; devices = []; states = {};
      Z.save('goveeKey', null); Z.save('goveeDevices', null);
      renderSettingsState(); render();
      return;
    }
    key = v;
    Z.save('goveeKey', key);
    renderSettingsState('Suche Geräte …');
    loadDevices()
      .then(function () { renderSettingsState(); render(); return refreshStates(); })
      .then(function () { Z.toast(devices.length + ' Govee-Geräte verbunden'); })
      .catch(function (e) { renderSettingsState('Fehler: ' + e.message); });
  });

  // ------------------------------------------------------------ lifecycle
  Z.hooks.resume.push(function () {
    if (!key) return render();
    var ready = devices.length && Z.load('goveeDevicesV', 0) >= 2 ? Promise.resolve() : loadDevices();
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
          { type: 'devices.capabilities.music_setting', instance: 'musicMode', parameters: { fields: [{ fieldName: 'musicMode',
            options: [{ name: 'Energisch', value: 1 }, { name: 'Rhythmus', value: 2 }, { name: 'Spektrum', value: 3 }, { name: 'Rolling', value: 4 }] }] } }] };
      };
      return { code: 200, data: [mk('a', 'Neon Rope', 'H61A0'), mk('b', 'LED-Streifen 1', 'H6159'), mk('c', 'LED-Streifen 2', 'H6159'),
        mk('d', 'Glühbirne Schlafzimmer', 'H6008'), mk('e', 'Glühbirne Küche', 'H6008'), mk('f', 'TV Backlight', 'H6199'),
        { device: '11825917', sku: 'H6xxx', deviceName: 'Basic Group Control', capabilities: [{ instance: 'powerSwitch' }] }] };
    }
    if (path === '/device/state') {
      var on = { a: [1, 40, 0xff375f], b: [1, 65, 0], d: [1, 30, 0], e: [0, 80, 0] }[payload.device] || [0, 50, 0];
      return { code: 200, payload: { capabilities: [
        { instance: 'online', state: { value: payload.device !== 'e' } }, { instance: 'powerSwitch', state: { value: payload.device === 'e' ? 1 : on[0] } },
        { instance: 'brightness', state: { value: on[1] } }, { instance: 'colorRgb', state: { value: on[2] } },
        { instance: 'colorTemperatureK', state: { value: on[2] ? 0 : 2700 } }] } };
    }
    if (path === '/device/scenes') {
      return { code: 200, payload: { capabilities: [{ instance: 'lightScene', parameters: { options:
        ['Sonnenuntergang', 'Polarlicht', 'Kerzenlicht', 'Ozean', 'Wald', 'Feuerwerk', 'Romantik', 'Kino', 'Lesen', 'Party', 'Regenbogen', 'Schlafen']
          .map(function (n, i) { return { name: n, value: { id: 100 + i, paramId: 200 + i } }; }) } }] } };
    }
    return { code: 200 };
  }
})();
