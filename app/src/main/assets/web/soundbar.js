/* TV2K – Samsung soundbar straight over the home network: volume, mute, on/off, input, sound mode.
 *
 * No Samsung account, no token, no cloud. Samsung soundbars from 2024 on answer on port 1516 once
 * "IP control" is switched on for them in the SmartThings app. TV2K looks for them in the WLAN,
 * asks the soundbar for its own local key (createAccessToken) and keeps it in memory.
 * Protocol: JSON-RPC 2.0 over HTTPS (self-signed certificate) – the TV side is Soundbar.java. */
(function () {
  'use strict';

  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var INPUTS = [['E_ARC', 'TV (HDMI eARC)'], ['HDMI_IN1', 'HDMI 1'], ['HDMI_IN2', 'HDMI 2'], ['D_IN', 'Optisch'], ['BT', 'Bluetooth']];
  var MODES = [['STANDARD', 'Standard'], ['SURROUND', 'Surround'], ['GAME', 'Spiel'], ['ADAPTIVE', 'Adaptiv']];
  var cfg = Z.load('soundbar', {});                 // {ip, name}
  var status = { state: cfg.ip ? 'found' : 'none', message: '' };
  var s = {};                                       // {on, volume, muted, input, mode}
  var token = '', tokenAt = 0, queue = Promise.resolve(), timer = null;

  function save() { Z.save('soundbar', cfg); }
  function set(state, message) { status.state = state; status.message = message || ''; if (Z.phoneSnap) Z.phoneSnap(); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ------------------------------------------------------------ talking to the soundbar (one request at a time)
  function raw(ip, method, params) {
    var body = { jsonrpc: '2.0', method: method, id: 1 };
    if (params && Object.keys(params).length) body.params = params;
    if (DEMO) return Promise.resolve(demo(method, params || {}));
    return Z.nativeAsync('soundbarRpc', ip, JSON.stringify(body)).then(JSON.parse).then(function (r) {
      if (r.status === 400) { var e = new Error('token'); e.token = true; throw e; }
      if (r.status !== 200 || !r.body) throw new Error('Soundbar antwortet nicht (' + r.status + ')');
      var j = JSON.parse(r.body);
      if (j.error) throw new Error(j.error.message || 'Fehler');
      return j.result || {};
    });
  }
  function enqueue(fn) {
    var run = function () { return fn().then(function (v) { return wait(120).then(function () { return v; }); },
      function (e) { return wait(120).then(function () { throw e; }); }); };
    var p = queue.then(run, run);
    queue = p.catch(function () {});
    return p;
  }
  function newToken(ip) {                            // the soundbar hands out a key at most every ~4 s
    var gap = 4200 - (Date.now() - tokenAt);
    return wait(Math.max(0, gap)).then(function () {
      tokenAt = Date.now();
      return raw(ip, 'createAccessToken');
    }).then(function (r) {
      if (!r.AccessToken) throw new Error('Keine IP-Steuerung');
      token = r.AccessToken;
      return token;
    });
  }
  function call(method, params) {
    var ip = cfg.ip;
    if (!ip) return Promise.reject(new Error('Keine Soundbar'));
    return enqueue(function () {
      var go = function () { return raw(ip, method, Object.assign({}, params || {}, { AccessToken: token })); };
      return (token ? Promise.resolve() : newToken(ip)).then(go).catch(function (e) {
        if (!e.token) throw e;
        token = '';
        return newToken(ip).then(go);
      });
    });
  }

  // ------------------------------------------------------------ finding it
  // v50.3: every soundbar that answers, not just the first – with two TVs each has its own. Which TV uses which
  // is shared (sbUsed: {ip: room}), so the list can say "am TV Wohnzimmer" and the search prefers a free one.
  var foundList = [];
  function used() { return Z.load('sbUsed', {}) || {}; }
  function markUsed(ip) {
    var u = used(), room = Z.state.room || 'Fernseher';
    Object.keys(u).forEach(function (k) { if (u[k] === room) delete u[k]; });
    if (ip) u[ip] = room;
    Z.save('sbUsed', u);
  }
  function scan() {
    if (!DEMO && !Z.isNative) return Promise.resolve();
    set('searching', 'Suche im WLAN …');
    var found = DEMO ? Promise.resolve(['192.168.1.60', '192.168.1.61']) : Z.nativeAsync('soundbarScan').then(JSON.parse);
    return found.then(function (ips) {
      var all = [], next = function (i) {
        if (i >= ips.length) return all;
        return probe(ips[i]).then(function (sb) { all.push(sb); }, function () { }).then(function () { return next(i + 1); });
      };
      return next(0);
    }).then(function (all) {
      var u = used(), room = Z.state.room || 'Fernseher';
      foundList = all.map(function (x) { return Object.assign({ usedBy: u[x.ip] && u[x.ip] !== room ? u[x.ip] : '' }, x); });
      if (!all.length) throw new Error('none');
      var free = foundList.filter(function (x) { return !x.usedBy; });
      if (foundList.length === 1 || free.length === 1 && !cfg.ip) return pick(free.length === 1 ? free[0] : foundList[0]);
      set('choose', foundList.length + ' Soundbars gefunden – welche gehört zu diesem Fernseher?');
    }).catch(function (e) {
      set(cfg.ip ? 'found' : 'none', e.message === 'none' ? 'Keine Soundbar mit IP-Steuerung gefunden.' : e.message);
    });
  }
  function pick(sb) { token = ''; cfg = { ip: sb.ip, name: sb.name }; save(); markUsed(sb.ip); foundList = []; set('found'); publishAudio(); return read(); }
  /** Is there a soundbar at this address? It must hand out a key and name itself. */
  function probe(ip) {
    tokenAt = 0;
    return raw(ip, 'createAccessToken').then(function (r) {
      if (!r.AccessToken) throw new Error('no');
      token = r.AccessToken; tokenAt = Date.now();
      return raw(ip, 'getIdentifier', { AccessToken: token });
    }).then(function (r) {
      var model = String(r.identifier || '').replace(/^.*_(HW-[\w-]+)$/, '$1');
      return { ip: ip, name: 'Soundbar' + (/^HW-/.test(model) ? ' ' + model : '') };
    });
  }
  function useIp(ip) {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip || '')) { set('none', 'Bitte eine Adresse wie 192.168.1.60 eingeben.'); return Promise.resolve(); }
    set('searching', 'Verbinde mit ' + ip + ' …');
    token = '';
    return probe(ip).then(function (sb) { return pick(sb); })
      .catch(function () { set('none', 'Unter ' + ip + ' antwortet keine Soundbar – ist die IP-Steuerung an?'); });
  }

  // ------------------------------------------------------------ state
  var reading = null, detailsAt = 0;
  /** Power, volume and mute every time; input and sound mode only every half minute (fewer requests). */
  function read() {
    if (!cfg.ip) return Promise.resolve();
    if (reading) return reading;
    var details = Date.now() - detailsAt > 30000;
    reading = call('powerControl').then(function (r) {
      s.on = r.power !== 'powerOff';
      if (!s.on) return;
      return call('getVolume').then(function (r) { s.volume = parseInt(r.volume, 10); })
        .then(function () { return call('getMute'); }).then(function (r) { s.muted = !!r.mute; })
        .then(function () {
          if (!details) return;
          detailsAt = Date.now();
          return call('inputSelectControl').then(function (r) { s.input = r.inputSource; })
            .then(function () { return call('soundModeControl'); }).then(function (r) { s.mode = r.soundMode; });
        });
    }).then(function () {
      s.offline = false;
      if (!used()[cfg.ip]) markUsed(cfg.ip);                            // v50.3: an existing setup fills the list once (no tug of war between TVs)
      if (status.state !== 'found' && status.state !== 'choose') set('found');
    }, function () {
      s.offline = true; s.on = false;                 // in standby the soundbar closes port 1516
    }).then(function () {
      reading = null;
      var i = Z.audioInfo('sb');
      i.volume = s.on ? s.volume : null; i.muted = !!s.muted; i.offline = !!s.offline;
      if (Z.phoneSnap) Z.phoneSnap();
    });
    return reading;
  }
  /** Something short and German instead of Java exception names. */
  function why(e) {
    var m = String(e && e.message || e);
    if (/SSL|Connect|Socket|closed|refused|timeout|reset|Unreachable/i.test(m)) return 'gerade nicht erreichbar – ist sie an?';
    return m;
  }
  function later() { clearTimeout(timer); timer = setTimeout(read, 700); }
  function act(what, value) {
    if (!cfg.ip) return Promise.resolve();
    var job;
    if (what === 'volume') { s.volume = Math.max(0, Math.min(100, Math.round(+value))); job = call('volumeControl', { volume: s.volume }); }
    else if (what === 'step') { s.volume = Math.max(0, Math.min(100, (s.volume || 0) + (value > 0 ? 1 : -1))); job = call('volumeControl', { volume: s.volume }); }
    else if (what === 'mute') { s.muted = !s.muted; job = call('muteControl', { mute: s.muted }); }
    else if (what === 'power') { s.on = !s.on; job = call('powerControl', { power: s.on ? 'powerOn' : 'powerOff' }); }
    else if (what === 'input' && INPUTS.some(function (x) { return x[0] === value; })) { s.input = value; detailsAt = Date.now(); job = call('inputSelectControl', { inputSource: value }); }
    else if (what === 'mode' && MODES.some(function (x) { return x[0] === value; })) { s.mode = value; detailsAt = Date.now(); job = call('soundModeControl', { soundMode: value }); }
    var i = Z.audioInfo('sb'); i.volume = s.on ? s.volume : null; i.muted = !!s.muted;
    return Promise.resolve(job).then(function (r) {
      if (r && r.success === false) Z.toast('Die Soundbar hat das abgelehnt');
    }, function (e) { Z.toast((cfg.name || 'Soundbar') + ': ' + why(e)); }).then(later);
  }

  /** The soundbar joins the sound sources (top bar, control center, phone). */
  function publishAudio() {
    if (!Z.audioExtra) return;
    Z.audioExtra(cfg.ip ? [{
      id: 'sb', name: cfg.name || 'Soundbar',
      read: read,
      setVolume: function (delta) { return act('step', delta); },
      toggleMute: function () { return act('mute'); }
    }] : []);
  }

  // ------------------------------------------------------------ for the phone and the TV settings
  Z.soundbar = {
    status: function () {
      return { state: status.state, message: status.message, ip: cfg.ip || '', found: foundList, room: Z.state.room || '',   // v50.3
        devices: cfg.ip ? [{ id: 'sb', name: cfg.name || 'Soundbar', on: !!s.on, offline: !!s.offline, volume: s.volume, muted: !!s.muted,
          input: s.input, inputs: INPUTS.map(function (x) { return x[0]; }), mode: s.mode, modes: MODES.map(function (x) { return x[0]; }),
          labels: INPUTS.concat(MODES).reduce(function (o, x) { o[x[0]] = x[1]; return o; }, {}) }] : [] };
    },
    scan: scan,
    useIp: useIp,
    pick: function (ip) { var sb = foundList.filter(function (x) { return x.ip === ip; })[0]; return sb ? pick(sb) : useIp(ip); },
    forget: function () { cfg = {}; token = ''; save(); markUsed(''); s = {}; publishAudio(); set('none'); },
    act: function (id, what, value) { return act(what, value); }
  };
  Z.hooks.resume.push(function () { if (cfg.ip) read(); });
  if (cfg.ip) { publishAudio(); read(); }
  else if (Z.isNative || DEMO && Z.load('sbDemo', false)) setTimeout(scan, 6000);   // look once after start

  var fake = { power: 'powerOn', volume: 14, mute: false, inputSource: 'E_ARC', soundMode: 'ADAPTIVE' };
  function demo(method, p) {
    if (method === 'createAccessToken') return { AccessToken: 'demo' };
    if (method === 'getIdentifier') return { identifier: '22_AV_HW-Q935GH' };
    if (method === 'powerControl') { if (p.power) fake.power = p.power; return p.power ? { success: true } : { power: fake.power }; }
    if (method === 'getVolume') return { volume: String(fake.volume) };
    if (method === 'volumeControl') { fake.volume = p.volume; return { success: true }; }
    if (method === 'getMute') return { mute: fake.mute };
    if (method === 'muteControl') { fake.mute = p.mute; return { success: true }; }
    if (method === 'inputSelectControl') { if (p.inputSource) fake.inputSource = p.inputSource; return p.inputSource ? { success: true } : { inputSource: fake.inputSource }; }
    if (method === 'soundModeControl') { if (p.soundMode) fake.soundMode = p.soundMode; return p.soundMode ? { success: true } : { soundMode: fake.soundMode }; }
    return {};
  }
})();
