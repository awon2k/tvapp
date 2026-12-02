/* Zuhause – Samsung SmartThings (soundbars): volume, mute, on/off, input and sound mode from any TV.
 *
 * Connecting needs no computer: a short-lived personal token (made on the phone at
 * account.smartthings.com/tokens) is used once to register a small private "API access" app for Zuhause;
 * then you sign in at Samsung once, and Zuhause keeps its own access going (it renews itself every day;
 * if the TV is off for about a month you sign in again).
 * The sign-in returns through a small page on GitHub (https is required by Samsung), which hands the
 * code straight on to this TV in the home network. */
(function () {
  'use strict';

  var API = 'https://api.smartthings.com/v1';
  var REDIRECT = 'https://awon2k.github.io/tvapp/st.html';
  var SCOPES = ['r:devices:*', 'x:devices:*', 'r:locations:*'];
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var cfg = Z.load('st', {});                      // {appId, clientId, clientSecret, access, refresh, expires, nonce}
  var status = { state: cfg.refresh ? 'connected' : cfg.clientId ? 'authorize' : 'off', message: '', devices: [] };
  var devices = [];                                // [{id, name, room, caps:{volume, mute, power, input, mode}}]
  var st = {};                                     // id -> {volume, muted, on, input, inputs, mode, modes}

  function save() { Z.save('st', cfg); }
  function set(state, message) { status.state = state; status.message = message || ''; if (Z.phoneSnap) Z.phoneSnap(); }

  // ------------------------------------------------------------ connecting
  /** Step 1 (from the phone): the personal token registers Zuhause's own app and returns the sign-in link. */
  function setup(pat) {
    pat = String(pat || '').trim();
    if (!/^[0-9a-f-]{30,40}$/i.test(pat)) { set('error', 'Das sieht nicht wie ein SmartThings-Token aus.'); return Promise.resolve(); }
    set('working', 'Registriere Zuhause bei SmartThings …');
    var body = {
      appName: 'zuhause-' + Math.random().toString(36).slice(2, 10),
      displayName: 'Zuhause (Fire TV)',
      description: 'Private Steuerung der Soundbars vom Fire TV',
      singleInstance: true,
      appType: 'API_ONLY',
      classifications: ['CONNECTED_SERVICE'],
      apiOnly: {},
      oauth: { clientName: 'Zuhause', scope: SCOPES, redirectUris: [REDIRECT] }
    };
    var job = DEMO ? Promise.resolve({ status: 200, json: { app: { appId: 'demo-app' }, oauthClientId: 'demo-client', oauthClientSecret: 'demo-secret' } })
      : Z.http('POST', API + '/apps', { 'Authorization': 'Bearer ' + pat, 'Content-Type': 'application/json' }, body);
    return job.then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('Token abgelehnt – beim Erstellen „Geräte“ und „Standorte“ ankreuzen (alle Rechte) und neu versuchen.');
      if (r.status >= 300 || !r.json || !r.json.oauthClientId) throw new Error('SmartThings sagt: ' + (r.json && r.json.error ? r.json.error.message || r.json.error.code : 'Fehler ' + r.status));
      cfg = { appId: r.json.app && r.json.app.appId, clientId: r.json.oauthClientId, clientSecret: r.json.oauthClientSecret };
      save();
      set('authorize', '');
    }).catch(function (e) { set('error', e.message); });
  }
  /** Step 2: the link the phone opens to sign in at Samsung (state = where to come back to + a one-time code). */
  function authUrl() {
    if (!cfg.clientId) return '';
    if (!cfg.nonce) { cfg.nonce = Math.random().toString(36).slice(2) + Date.now().toString(36); save(); }
    var ip = window.Android && Android.localIp ? Android.localIp() : '192.168.1.23';
    return API + '/oauth/authorize?client_id=' + encodeURIComponent(cfg.clientId) + '&response_type=code' +
      '&redirect_uri=' + encodeURIComponent(REDIRECT) + '&scope=' + encodeURIComponent(SCOPES.join(' ')) +
      '&state=' + encodeURIComponent(ip + ':8770~' + cfg.nonce);
  }
  /** Step 3: the code comes back (GitHub page → this TV) and becomes Zuhause's own access. */
  function callback(code, state) {
    if (!cfg.clientId || !cfg.nonce || state !== cfg.nonce) { set('error', 'Anmeldung passt nicht – bitte noch einmal „Bei Samsung anmelden“.'); return; }
    cfg.nonce = '';
    set('working', 'Anmeldung wird übernommen …');
    token('grant_type=authorization_code&code=' + encodeURIComponent(code) + '&client_id=' + encodeURIComponent(cfg.clientId) +
      '&redirect_uri=' + encodeURIComponent(REDIRECT))
      .then(function () { set('connected'); return loadDevices(); })
      .catch(function (e) { set('error', e.message); });
  }
  function token(form) {
    if (DEMO) { cfg.access = 'demo'; cfg.refresh = 'demo'; cfg.expires = Date.now() + 864e5; save(); return Promise.resolve(); }
    return Z.http('POST', API + '/oauth/token', {
      'Authorization': 'Basic ' + btoa(cfg.clientId + ':' + cfg.clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json'
    }, form).then(function (r) {
      if (r.status >= 300 || !r.json || !r.json.access_token) throw new Error('SmartThings-Anmeldung abgelehnt (' + r.status + ')');
      cfg.access = r.json.access_token;
      if (r.json.refresh_token) cfg.refresh = r.json.refresh_token;
      cfg.expires = Date.now() + ((r.json.expires_in || 86400) - 600) * 1000;
      save();
    });
  }
  /** Fresh access when needed (it lasts a day; the refresh keeps working while it is used at least monthly). */
  function ensure() {
    if (!cfg.refresh) return Promise.reject(new Error('Nicht verbunden'));
    if (cfg.access && cfg.expires > Date.now()) return Promise.resolve();
    return token('grant_type=refresh_token&client_id=' + encodeURIComponent(cfg.clientId) + '&refresh_token=' + encodeURIComponent(cfg.refresh))
      .catch(function (e) { set('error', 'Samsung-Anmeldung abgelaufen – am Handy neu anmelden.'); throw e; });
  }
  function call(method, path, body) {
    if (DEMO) return Promise.resolve(demo(method, path, body));
    return ensure().then(function () {
      return Z.http(method, API + path, { 'Authorization': 'Bearer ' + cfg.access, 'Content-Type': 'application/json' }, body || null);
    }).then(function (r) {
      if (r.status === 401) { cfg.expires = 0; save(); throw new Error('Anmeldung erneuern …'); }
      if (r.status >= 300) throw new Error('SmartThings ' + r.status);
      return r.json || {};
    });
  }

  // ------------------------------------------------------------ devices (only things with sound)
  function loadDevices() {
    return call('GET', '/devices').then(function (j) {
      devices = (j.items || []).map(function (d) {
        var caps = {};
        ((d.components || [])[0] || { capabilities: [] }).capabilities.forEach(function (c) {
          if (c.id === 'audioVolume') caps.volume = true;
          if (c.id === 'audioMute') caps.mute = true;
          if (c.id === 'switch') caps.power = true;
          if (c.id === 'mediaInputSource' || c.id === 'samsungvd.audioInputSource') caps.input = c.id;
          if (c.id === 'samsungvd.soundMode' || c.id === 'custom.soundmode') caps.mode = c.id;
          if (c.id === 'mediaPlayback') caps.playback = true;
        });
        return { id: d.deviceId, name: d.label || d.name, caps: caps };
      }).filter(function (d) { return d.caps.volume; });
      status.devices = devices.map(function (d) { return { id: d.id, name: d.name }; });
      Z.save('stDevices', status.devices);
      publishAudio();
      return Promise.all(devices.map(readState));
    }).catch(function (e) { set('error', e.message); });
  }
  function readState(d) {
    return call('GET', '/devices/' + encodeURIComponent(d.id) + '/status').then(function (j) {
      var m = (j.components || {}).main || {}, s = st[d.id] || (st[d.id] = {});
      var v = function (cap, attr) { return m[cap] && m[cap][attr] ? m[cap][attr].value : undefined; };
      s.volume = v('audioVolume', 'volume');
      s.muted = v('audioMute', 'mute') === 'muted';
      s.on = v('switch', 'switch') !== 'off';
      if (d.caps.input) { s.input = v(d.caps.input, 'inputSource'); s.inputs = v(d.caps.input, 'supportedInputSources') || []; }
      if (d.caps.mode) { s.mode = v(d.caps.mode, 'soundMode'); s.modes = v(d.caps.mode, 'supportedSoundModes') || []; }
      var i = Z.audioInfo(d.id);
      i.volume = s.on ? s.volume : null; i.muted = s.muted; i.offline = false;
    }).catch(function () { Z.audioInfo(d.id).offline = true; });
  }
  function command(d, capability, cmd, args) {
    return call('POST', '/devices/' + encodeURIComponent(d.id) + '/commands', { commands: [{ component: 'main', capability: capability, command: cmd, arguments: args || [] }] })
      .catch(function (e) { Z.toast(d.name + ': ' + e.message); });
  }
  /** The soundbars join the sound sources (top bar, control center, phone): "Soundbar Wohnzimmer (Samsung)". */
  function publishAudio() {
    if (!Z.audioExtra) return;
    Z.audioExtra(devices.map(function (d) {
      return {
        id: 'st:' + d.id, name: d.name + ' (Samsung)',
        read: function () { return readState(d).then(function () { var i = Z.audioInfo('st:' + d.id), s = st[d.id] || {}; i.volume = s.on ? s.volume : null; i.muted = s.muted; }); },
        setVolume: function (delta) {
          var s = st[d.id] || (st[d.id] = {}), v = Math.max(0, Math.min(100, (s.volume || 0) + (delta > 0 ? 1 : -1)));
          s.volume = v; Z.audioInfo('st:' + d.id).volume = v;
          return command(d, 'audioVolume', 'setVolume', [v]);
        },
        toggleMute: function () {
          var s = st[d.id] || (st[d.id] = {});
          s.muted = !s.muted; Z.audioInfo('st:' + d.id).muted = s.muted;
          return command(d, 'audioMute', s.muted ? 'mute' : 'unmute');
        }
      };
    }));
  }

  // ------------------------------------------------------------ for the phone
  Z.smartthings = {
    status: function () {
      return { state: status.state, message: status.message, authUrl: status.state === 'authorize' ? authUrl() : '',
        devices: devices.map(function (d) { var s = st[d.id] || {}; return { id: d.id, name: d.name, on: s.on, volume: s.volume, muted: s.muted, input: s.input, inputs: s.inputs || [], mode: s.mode, modes: s.modes || [] }; }) };
    },
    setup: setup,
    callback: callback,
    disconnect: function () { cfg = {}; save(); devices = []; publishAudio(); set('off'); },
    act: function (id, what, value) {
      var d = devices.filter(function (x) { return x.id === id; })[0];
      if (!d) return Promise.resolve();
      var s = st[d.id] || (st[d.id] = {}), job;
      if (what === 'volume') { s.volume = Math.max(0, Math.min(100, +value)); job = command(d, 'audioVolume', 'setVolume', [s.volume]); }
      else if (what === 'mute') { s.muted = !s.muted; job = command(d, 'audioMute', s.muted ? 'mute' : 'unmute'); }
      else if (what === 'power') { s.on = !s.on; job = command(d, 'switch', s.on ? 'on' : 'off'); }
      else if (what === 'input' && d.caps.input) { s.input = value; job = command(d, d.caps.input, 'setInputSource', [value]); }
      else if (what === 'mode' && d.caps.mode) { s.mode = value; job = command(d, d.caps.mode, 'setSoundMode', [value]); }
      return Promise.resolve(job).then(function () { setTimeout(function () { readState(d); }, 1200); });
    }
  };
  Z.hooks.resume.push(function () { if (cfg.refresh) loadDevices(); });
  if (cfg.refresh || DEMO && Z.load('stDemo', false)) loadDevices();

  function demo(method, path) {
    if (path === '/devices') return { items: [{ deviceId: 'sb1', label: 'Soundbar Wohnzimmer', components: [{ capabilities: [{ id: 'audioVolume' }, { id: 'audioMute' }, { id: 'switch' }, { id: 'samsungvd.audioInputSource' }, { id: 'samsungvd.soundMode' }] }] }] };
    if (/status$/.test(path)) return { components: { main: { audioVolume: { volume: { value: 14 } }, audioMute: { mute: { value: 'unmuted' } }, switch: { switch: { value: 'on' } },
      'samsungvd.audioInputSource': { inputSource: { value: 'HDMI_ARC' }, supportedInputSources: { value: ['HDMI_ARC', 'BT', 'WIFI', 'digital'] } },
      'samsungvd.soundMode': { soundMode: { value: 'standard' }, supportedSoundModes: { value: ['standard', 'surround', 'game', 'adaptive sound'] } } } } };
    return {};
  }
})();
