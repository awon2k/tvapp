/* TV2K v44.9 – the Levoit Eleva 300X air purifier, over the VeSync cloud (Levoit has no control in our own Wi-Fi).
 * Joins Z.purifier (govee.js): the same list, the same calls, so the plan, the Wohnung page and the phone show it
 * like the Govee one before. The VeSync e-mail is entered once on the phone; the password is hashed on the TV
 * (VeSync.java) and only the hash and the token are kept, in the app's storage – the phone never sees them.
 * The status from VeSync can lag a few minutes behind a change, so a change is shown at once and kept for 3 minutes. */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var HOLD = 180000, POLL = 60000;
  var acct = Z.load('vesync', null);                         // {user, pwHash, token, accountId, country, region}
  if (DEMO && !acct) acct = { user: 'demo@example.org', pwHash: '0', token: 'demo', accountId: 'demo', country: 'DE', region: 'EU' };
  var terminal = Z.load('vsTerminal', '');
  if (!terminal) { terminal = '2'; for (var i = 0; i < 32; i++) terminal += '0123456789abcdef'[Math.floor(Math.random() * 16)]; Z.save('vsTerminal', terminal); }
  var devs = [], st = {}, held = {}, timers = Z.load('vsTimers', {}) || {}, msg = '', lastOk = 0, timer = null, busy = false;

  function linked() { return !!(acct && acct.pwHash && acct.user); }
  function authJson() { return JSON.stringify({ token: acct && acct.token || '', accountId: acct && acct.accountId || '', country: acct && acct.country || 'DE', region: acct && acct.region || 'EU', terminal: terminal }); }
  function raw(op, p1, p2, p3, p4) {
    if (DEMO) return demoCall(op, p1, p2, p3, p4);
    if (!N || !N.vesyncCall) return Promise.reject(new Error('Nur auf dem Fire TV'));
    return Z.nativeAsync('vesyncCall', op, authJson(), p1 || '', p2 || '', p3 || '', p4 || '').then(JSON.parse);
  }
  function relogin() {
    if (!linked()) return Promise.reject(new Error('VeSync nicht angemeldet'));
    return raw('relogin', acct.user, acct.pwHash, acct.country || 'DE', terminal).then(function (a) { acct = Object.assign(acct, a); Z.save('vesync', acct); });
  }
  /** A call; a rejected token: log in again with the stored hash, then once more. */
  function call(op, p1, p2, p3, p4) {
    var go = function () { return raw(op, p1, p2, p3, p4); };
    var p = acct && acct.token ? go() : relogin().then(go);
    return p.catch(function (e) {
      var m = String(e && e.message || e);
      if (m.indexOf('token:') === 0) return relogin().then(go);
      throw e;
    }).catch(function (e) {
      var m = String(e && e.message || e).replace(/^(auth|token):/, '');
      if (/^auth:/.test(String(e && e.message))) msg = m;
      throw new Error(m);
    });
  }
  function inner(r) { var x = r && r.result; if (x && x.code != null && x.code !== 0) throw new Error('Luftreiniger meldet Fehler ' + x.code); return x && x.result ? x.result : x || {}; }
  function bypass(d, method, data) { return call('bypass', d.cid, d.configModule, method, JSON.stringify(data || {})).then(inner); }

  // ------------------------------------------------------------ reading
  function refresh() {
    if (!linked() && !DEMO) return Promise.resolve();
    if (busy) return Promise.resolve();
    busy = true;
    return call('devices').then(function (r) {
      var list = (r && r.result && r.result.list) || [];
      devs = list.filter(function (d) { return /^LAP-|^Core|^LV-/i.test(d.deviceType || '') || /purif|luft|eleva/i.test(d.deviceName || ''); })
        .map(function (d) { return { cid: d.cid, name: d.deviceName || 'Luftreiniger', type: d.deviceType || '', configModule: d.configModule || '', online: d.connectionStatus !== 'offline' }; });
      return Promise.all(devs.map(function (d) {
        if (!d.online) return null;
        return bypass(d, 'getPurifierStatus').then(function (s) { st[d.cid] = s; }, function () { /* keep the last */ });
      }));
    }).then(function () { lastOk = Date.now(); msg = ''; }, function (e) { msg = e.message; }).then(function () { busy = false; changed(); });
  }
  function changed() { if (Z.floorplan && Z.floorplan.update) Z.floorplan.update(); if (Z.phoneSnap) Z.phoneSnap(); }
  function schedule() { clearTimeout(timer); timer = setTimeout(function () { refresh().then(schedule); }, Z.phoneWatching && Z.phoneWatching() ? 20000 : Z.houseMode && Z.houseMode('away') ? POLL * 5 : POLL); }

  // ------------------------------------------------------------ what it shows (the shape govee.js uses)
  var LEVELS = [{ label: 'Schlafmodus', work: 1, value: 0 }, { label: 'Stufe 1', work: 2, value: 1 }, { label: 'Stufe 2', work: 2, value: 2 },
    { label: 'Stufe 3', work: 2, value: 3 }, { label: 'Turbo', work: 2, value: 4 }];
  var CHOICES = LEVELS.concat([{ label: 'Auto', work: 3, value: 0 }]);
  var AQ = { 1: 'sehr gut', 2: 'gut', 3: 'mäßig', 4: 'schlecht' };
  function now(d) {
    var s = Object.assign({}, st[d.cid] || {}), h = held[d.cid];
    if (h && h.until > Date.now()) Object.keys(h.v).forEach(function (k) { s[k] = h.v[k]; });
    return s;
  }
  function choiceOf(s) {
    if (!s.powerSwitch) return null;
    if (s.workMode === 'sleep') return CHOICES[0];
    if (s.workMode === 'auto') return CHOICES[5];
    return LEVELS[Math.max(1, Math.min(4, +s.manualSpeedLevel || 1))];
  }
  function info(d) {
    var s = now(d), on = !!s.powerSwitch, ch = choiceOf(s), t = timers[d.cid];
    return { id: 'vs:' + d.cid, sku: 'Eleva 300X', name: d.name, on: on, offline: !d.online, mode: ch ? ch.label : null, brand: 'levoit',
      level: ch ? LEVELS.indexOf(ch) : -1, levels: LEVELS.length,
      filter: s.filterLifePercent != null ? s.filterLifePercent : null,
      air: s.AQLevel ? (AQ[s.AQLevel] || '–') + (s.PM25 != null ? ' · PM2.5 ' + s.PM25 + ' µg/m³' : '') : null,
      pm: { pm1: s.PM1, pm25: s.PM25, pm10: s.PM10 },
      timer: t && t.at > Date.now() ? { at: t.at, on: false } : null,
      choices: CHOICES.map(function (c) { return { label: c.label, work: c.work, value: c.value, active: !!(on && ch === c) }; }),
      // v50.1: the display, the child lock, what it starts in
      display: s.screenSwitch != null ? !!+s.screenSwitch : null, childLock: s.childLockSwitch != null ? !!+s.childLockSwitch : null,
      start: startMode() };
  }
  /** v50.1: the mode it starts in when TV2K, Home or Siri switch it on (-1: as it was) – shared (purCfg). */
  function startMode() { var c = Z.load('purCfg', {}) || {}; return c.start != null ? +c.start : -1; }
  function devOf(id) { var cid = String(id).replace(/^vs:/, ''); return devs.filter(function (d) { return d.cid === cid; })[0] || null; }

  // ------------------------------------------------------------ changes
  function hold(d, v) { held[d.cid] = { until: Date.now() + HOLD, v: Object.assign(held[d.cid] && held[d.cid].until > Date.now() ? held[d.cid].v : {}, v) }; changed(); }
  function fail(d, e) { delete held[d.cid]; changed(); Z.toast(d.name + ': ' + e.message); }
  function power(d, on) {
    var sm = startMode(), c = on && sm >= 0 ? CHOICES[sm] : null;
    if (c) return setWork(d, c.work, c.value);                         // v50.1: on → straight into its start mode
    hold(d, { powerSwitch: on ? 1 : 0 });
    return bypass(d, 'setSwitch', { powerSwitch: on ? 1 : 0, switchIdx: 0 }).catch(function (e) { fail(d, e); });
  }
  /** v50.1: the display on/off and the child lock (the Eleva's own buttons) */
  function setDisplay(d, on) { hold(d, { screenSwitch: on ? 1 : 0 }); return bypass(d, 'setDisplay', { screenSwitch: on ? 1 : 0 }).catch(function (e) { fail(d, e); }); }
  function setLock(d, on) { hold(d, { childLockSwitch: on ? 1 : 0 }); return bypass(d, 'setChildLock', { childLockSwitch: on ? 1 : 0 }).catch(function (e) { fail(d, e); }); }
  function setWork(d, work, value) {
    var c = CHOICES.filter(function (x) { return x.work === +work && x.value === +value; })[0];
    if (!c) return Promise.resolve();
    var s = now(d), first = s.powerSwitch ? Promise.resolve() : bypass(d, 'setSwitch', { powerSwitch: 1, switchIdx: 0 });
    if (c.work === 2) {
      hold(d, { powerSwitch: 1, workMode: 'manual', manualSpeedLevel: c.value });
      return first.then(function () { return bypass(d, 'setLevel', { levelIdx: 0, manualSpeedLevel: c.value, levelType: 'wind' }); }).catch(function (e) { fail(d, e); });
    }
    var mode = c.work === 1 ? 'sleep' : 'auto';
    hold(d, { powerSwitch: 1, workMode: mode });
    return first.then(function () { return bypass(d, 'setPurifierMode', { workMode: mode }); }).catch(function (e) { fail(d, e); });
  }
  /** Off after some minutes (0: the timer away). VeSync's timers only switch it off. */
  function setTimer(d, minutes) {
    var t = timers[d.cid];
    var away = t && t.id ? bypass(d, 'delTimerV2', { id: t.id, subDeviceNo: 0 }).catch(function () { }) : Promise.resolve();
    delete timers[d.cid]; Z.save('vsTimers', timers);
    if (!minutes) { changed(); return away; }
    return away.then(function () {
      return bypass(d, 'addTimerV2', { enabled: true, startAct: [{ type: 'powerSwitch', act: 0 }], tmgEvt: { clkSec: minutes * 60 }, type: 0, subDeviceNo: 0, repeat: 0 });
    }).then(function (r) {
      timers[d.cid] = { at: Date.now() + minutes * 60000, id: r && r.id };
      Z.save('vsTimers', timers); changed();
    }, function (e) { Z.toast(d.name + ': Timer geht nicht (' + e.message + ')'); });
  }

  // ------------------------------------------------------------ joins Z.purifier
  var base = Z.purifier || null;
  var mine = function (id) { return /^vs:/.test(String(id)); };
  Z.purifier = {
    // v46.3: the Levoit first, and what answers before what does not – a returned Govee purifier still in the Govee account
    // (offline) must not take the plan's place or the phone's first slot
    list: function () { var all = devs.map(info).concat(base ? base.list() : []); return all.filter(function (x) { return !x.offline; }).concat(all.filter(function (x) { return x.offline; })); },
    get: function (id) { if (!mine(id)) return base ? base.get(id) : null; var d = devOf(id); return d ? info(d) : null; },
    power: function (id, on) { if (!mine(id)) return base && base.power(id, on); var d = devOf(id); if (d) return power(d, on == null ? !now(d).powerSwitch : !!on); },
    set: function (id, work, value) { if (!mine(id)) return base && base.set(id, work, value); var d = devOf(id); if (d) return setWork(d, work, value); },
    step: function (id, dir) {
      if (!mine(id)) return base && base.step(id, dir);
      var d = devOf(id); if (!d) return;
      var s = now(d), ch = choiceOf(s), i = ch ? LEVELS.indexOf(ch) : -1;
      if (!s.powerSwitch) { if (dir > 0) setWork(d, LEVELS[1].work, LEVELS[1].value); return; }
      var j = Math.max(0, Math.min(LEVELS.length - 1, i < 0 ? 1 : i + dir));        // from Auto: ▲▼ starts at Stufe 1
      if (j !== i) setWork(d, LEVELS[j].work, LEVELS[j].value);
    },
    timer: function (id, minutes) { if (!mine(id)) return base && base.timer(id, minutes); var d = devOf(id); if (d) setTimer(d, minutes); },
    refresh: function (id) { if (!mine(id)) return base ? base.refresh(id) : Promise.resolve(); return refresh(); },
    // v50.1 (Levoit only)
    display: function (id, on) { var d = mine(id) && devOf(id); if (d) return setDisplay(d, on == null ? !+now(d).screenSwitch : !!on); },
    childLock: function (id, on) { var d = mine(id) && devOf(id); if (d) return setLock(d, on == null ? !+now(d).childLockSwitch : !!on); },
    startModes: function () { return [{ i: -1, label: 'Wie zuletzt' }].concat(CHOICES.map(function (c, i) { return { i: i, label: c.label }; })); },
    setStart: function (i) { i = +i; Z.save('purCfg', Object.assign({}, Z.load('purCfg', {}) || {}, { start: i >= 0 && i < CHOICES.length ? i : -1 })); changed(); }
  };

  /** For the phone's settings: never the password, its hash or the token. */
  Z.levoit = {
    status: function () { return { linked: linked(), user: linked() ? String(acct.user).replace(/^(.).*(@.*)$/, '$1…$2') : '', msg: msg, at: lastOk, devices: devs.map(function (d) { return { name: d.name, type: d.type, online: d.online }; }) }; },
    login: function (user, pass) {
      user = String(user || '').trim(); pass = String(pass || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user) || !pass || pass.length > 128) { Z.toast('VeSync: E-Mail oder Passwort fehlt'); return Promise.resolve(); }
      msg = 'Melde an …'; changed();
      return raw('login', user, pass, 'DE', terminal).then(function (a) {
        acct = Object.assign({ user: user }, a); Z.save('vesync', acct); msg = '';
        return refresh();
      }).then(function () {
        if (!devs.length && !msg) msg = 'Angemeldet – aber noch kein Luftreiniger im VeSync-Konto. In der VeSync-App hinzufügen, dann „Neu laden“.';
        changed(); schedule();
      }, function (e) { msg = String(e.message || e).replace(/^(auth|token):/, ''); changed(); });
    },
    logout: function () { acct = null; Z.save('vesync', null); devs = []; st = {}; held = {}; msg = ''; changed(); },
    refresh: function () { return refresh(); }
  };

  // ------------------------------------------------------------ preview (browser ?demo)
  var demo = { powerSwitch: 1, workMode: 'auto', manualSpeedLevel: 2, fanSpeedLevel: 2, AQLevel: 1, PM25: 3, PM1: 2, PM10: 5, filterLifePercent: 97, screenSwitch: 1, childLockSwitch: 0 };
  function demoCall(op, p1, p2, p3, p4) {
    if (op === 'devices') return Promise.resolve({ code: 0, result: { list: [{ cid: 'demo-eleva', deviceName: 'Luftreiniger', deviceType: 'LAP-C341S-WEU', configModule: 'demo', connectionStatus: 'online' }] } });
    if (op === 'bypass') {
      var data = JSON.parse(p4 || '{}');
      if (p3 === 'setSwitch') demo.powerSwitch = data.powerSwitch;
      if (p3 === 'setDisplay') demo.screenSwitch = data.screenSwitch;
      if (p3 === 'setChildLock') demo.childLockSwitch = data.childLockSwitch;
      if (p3 === 'setPurifierMode') demo.workMode = data.workMode;
      if (p3 === 'setLevel') { demo.workMode = 'manual'; demo.manualSpeedLevel = data.manualSpeedLevel; }
      return Promise.resolve({ code: 0, result: { code: 0, result: p3 === 'addTimerV2' ? { id: 1 } : JSON.parse(JSON.stringify(demo)) } });
    }
    return Promise.resolve({ token: 'demo', accountId: 'demo', country: 'DE', region: 'EU', pwHash: '0' });
  }

  if (linked() || DEMO) setTimeout(function () { refresh().then(schedule); }, DEMO ? 200 : 5000);
})();
