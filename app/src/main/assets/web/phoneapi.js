/* TV2K – the TV side of the phone app. The phone shows what this TV knows (a "snapshot": lights,
 * music, sound, timers, settings) and sends actions; the TV carries them out with its own modules, so the
 * phone never needs keys or passwords. Snapshots are only made while a phone is looking. */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var watchUntil = 0, pubTimer = null, reloadTimer = null;

  function snapshot() {
    if (Z.spotify && Z.spotify.linked() && !Z.spotify.fresh() && Z.phoneWatching && Z.phoneWatching()) Z.spotify.devices().catch(function () { });
    var bg = Z.bgCfg ? Z.bgCfg() : Z.load('background', {});
    return {
      at: Date.now(),
      meta: Z.meta,
      room: Z.state.room,
      version: N && N.getVersion ? N.getVersion() : 'Vorschau',
      lights: Z.lights ? Z.lights.list().map(function (l) { var h = Z.lights.homeLast ? Z.lights.homeLast(l.id) : null; return h ? Object.assign({ homeLast: h.text }, l) : l; }) : [],
      lightsHome: Z.lights && Z.lights.homeRules ? { note: Z.lights.homeNote(), rules: Z.lights.homeRules('') } : null,   // v49.3
      moods: Z.lights ? Z.lights.moods() : [],
      colors: Z.lights && Z.lights.colors ? Z.lights.colors() : [],
      goveeKey: !!Z.load('goveeKey', ''),
      sonos: Z.sonos ? Z.sonos.list() : [],
      sonosFavs: Z.sonos ? Z.sonos.favs() : [],
      tvMedia: Z.tvMedia ? Z.tvMedia.get() : null,
      audio: Z.audio ? { level: Z.audio.level(), sources: Z.audio.sources(), current: Z.audio.current() } : null,
      sleep: Z.sleep ? { on: Z.sleep.on(), text: Z.sleep.text() } : null,
      timer: Z.kitchenTimer ? { on: Z.kitchenTimer.on(), text: Z.kitchenTimer.text() } : null,
      dim: Z.dim ? Z.dim.text() : '',
      soundbar: Z.soundbar ? Z.soundbar.status() : null,
      robot: Z.robot ? Object.assign(Z.robot.status(), { msg: robotMsg, more: Z.robot.details ? Z.robot.details() : null, zones: Z.robotMap && Z.robotMap.zones ? Z.robotMap.zones() : null }) : null,   // v49.1: + no-go zones on the plan   // v39: care, history, quiet hours …
      spotify: Z.spotify ? Z.spotify.info() : null,
      ton: Z.ton ? Z.ton.rooms() : null,
      speakers: Z.ton && Z.ton.speakers ? Z.ton.speakers() : null,          // v49.2: one per real box (incl. the HomePod), with how it plays
      phoneSource: Z.ton && Z.ton.phoneSource ? Z.ton.phoneSource() : null,
      guestWifi: (Z.load('guestWifi', null) || {}).ssid || '',     // the password stays on the TV
      ble: Z.bleLights ? Z.bleLights.info() : null,
      ambilight: Z.ambilight ? Z.ambilight.status() : null,          // v37.12: the WiZ sync box behind the living-room TV
      hisense: Z.hisense ? Z.hisense.snap() : null,
      // v31: for the phone app's home screen
      plan: Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null,
      strip: Z.lightStrip ? Z.lightStrip.all() : [],                       // v40.6: the Start card's lights on this TV
      weather: Z.weatherNow ? Z.weatherNow() : null,
      next: Z.calendarNext ? Z.calendarNext() : null,
      xbox: Z.xbox ? Z.xbox.status() : null,
      purifier: Z.purifier ? Z.purifier.list() : [],                     // v44: the GoveeLife air purifier
      purStart: Z.purifier && Z.purifier.startModes ? Z.purifier.startModes() : null,   // v50.1
      climate: Z.climate ? Z.climate.history(24, 30) : null,              // v50.1: the last day, every half hour
      levoit: Z.levoit ? Z.levoit.status() : null,                       // v44.9: the VeSync login state – never the token or the hash
      heating: Z.heating ? Object.assign(Z.heating.status(), { rooms: Z.floorplan && Z.floorplan.roomTemps ? Z.floorplan.roomTemps() : {} }) : null,   // v44.8: never the password
      homekit: Z.homekit ? Z.homekit.snap() : null,                     // v48: Apple Home & Siri (the setup code only from the TV running the bridge)
      accounts: N && N.accountSync ? (function () { try { return JSON.parse(N.accountSync()); } catch (e) { return []; } })() : (DEMO ? [{ name: 'Schlafzimmer', at: Date.now() - 120000, msg: '' }] : null),   // v46: shared with the other TVs
      settings: {
        planLook: Z.plan ? Z.plan.look() : '', planDevices: Z.plan ? Z.plan.devices() : '',   // v41: the floor plan's look – the phone draws the same
        widgets: Z.state.widgets, favStyle: Z.state.favStyle, surface: Z.state.surface, glass: Z.state.glass, cardTint: Z.state.tint, perfMode: Z.state.perf, perfInfo: Z.meta && Z.meta.perfInfo ? Z.meta.perfInfo() : '',
        ccMenu: Z.load('ccMenu', true), saverMinutes: Z.state.saverMinutes, weatherFx: Z.state.weatherFx !== false, awakeHours: +Z.load('awakeHours', 4), perfMeter: Z.load('perfMeter', false), newsOutlets: Z.load('newsOutlets', ['tagesschau']), newsTopics: Z.load('newsTopics', ['top', 'inland', 'ausland']),
        background: { source: bg.source, fx: bg.fx, every: bg.every, portrait: bg.portrait, pan: bg.pan !== false, dim: bg.dim, saver: bg.saver !== false },
        calendar: (Z.load('calendarLinks', []) || []).filter(function (l) { return l !== 'demo'; }).length, room: Z.state.room
      }
    };
  }
  function publish() {
    if (!N || !N.setPhoneSnapshot) return;
    try { N.setPhoneSnapshot(JSON.stringify(snapshot())); } catch (e) { /* too big or not ready */ }
  }
  Z.phoneWatching = function () { return Date.now() < watchUntil; };
  Z.phoneSnap = function () { if (Date.now() < watchUntil) { clearTimeout(pubTimer); pubTimer = setTimeout(publish, 150); } };
  function watch() {
    var was = Date.now() < watchUntil;
    watchUntil = Date.now() + 60000;
    publish();
    if (was) return;
    var loop = setInterval(function () { if (Date.now() > watchUntil) clearInterval(loop); else publish(); }, 2500);
  }

  // Settings the phone may change. Most of them are read when TV2K starts, so the page reloads itself
  // a moment after the last change (the phone shows the new state right after).
  var PREFS = ['favStyle', 'surface', 'glass', 'cardTint', 'perfMode', 'ccMenu', 'newsOutlets', 'newsTopics', 'background', 'widgets', 'goveeKey', 'calendarLinks', 'room', 'guestWifi', 'awakeHours', 'saverMinutes', 'weatherFx'];
  function setPref(key, value) {
    if (PREFS.indexOf(key) < 0) return;
    if (key === 'goveeKey' && !/^[A-Za-z0-9-]{20,60}$/.test(String(value || ''))) return Z.toast('Govee-Schlüssel sieht falsch aus');
    if (key === 'calendarLinks' && !(Array.isArray(value) && value.every(function (u) { return /^(webcal|https?):\/\//.test(u); }))) return Z.toast('Kalender-Link ungültig');
    if (key === 'awakeHours') value = [0, 1, 2, 4, 8, 99].indexOf(+value) >= 0 ? +value : 4;
    if (key === 'saverMinutes') value = [0, 2, 5, 10].indexOf(+value) >= 0 ? +value : 5;
    if (key === 'weatherFx') value = !!value;
    if (key === 'background') value = Object.assign(Z.load('background', {}), value || {});
    if (key === 'guestWifi') value = value && value.ssid ? { ssid: String(value.ssid).slice(0, 32), pass: String(value.pass || '').slice(0, 63), open: !value.pass } : null;
    Z.save(key, value);
    if (key === 'goveeKey') Z.save('goveeDevicesV', 0);           // read the lights again with the new key
    Z.toast('Vom Handy geändert');
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(function () { if (!DEMO) location.reload(); }, 1500);
  }

  // v37: the robot vacuum – sign-in steps report back to the phone (robot.msg) as well as on the TV
  var robotMsg = '';
  function robotStep(p, okText) {
    robotMsg = '…';
    publish();
    return p.then(function () { robotMsg = okText || ''; publish(); }, function (e) { robotMsg = '⚠ ' + (e && e.message || e); Z.toast('Saugroboter: ' + (e && e.message || e)); publish(); });
  }

  var ACTIONS = {
    'ton': function (a) { if (Z.ton) Z.ton.act(String(a.id || ''), String(a.what || ''), a.value != null ? +a.value : undefined); },
    'spotify.begin': function (a) { if (Z.spotify) { Z.spotify.begin(a.clientId, a.ip); publish(); } },
    'spotify.code': function (a) { if (Z.spotify) Z.spotify.onCode(String(a.code || ''), String(a.state || '')); },
    'spotify.unlink': function () { if (Z.spotify) { Z.spotify.unlink(); publish(); } },
    'robot': function (a) { if (Z.robot) Z.robot.act(String(a.what || ''), a.rooms).then(publish); },
    // v39: the robot page on the phone
    'robot.details': function () { if (Z.robot.loadDetails) Z.robot.loadDetails(true).then(publish); if (Z.robot.rooms) Z.robot.rooms().then(publish); },
    'robot.clean': function (a) { Z.robot.clean((a.rooms || []).map(Number), +a.repeat || 1).then(publish); },
    'robot.fan': function (a) { Z.robot.setFan(+a.code).then(publish); },
    'robot.water': function (a) { Z.robot.setWater(+a.code).then(publish); },
    'robot.volume': function (a) { Z.robot.setVolume(+a.value).then(publish); },
    'robot.dnd': function (a) { Z.robot.setDnd(!!a.on, a.from, a.to).then(publish); },
    'strip.set': function (a) { if (Z.lightStrip) Z.lightStrip.set(String(a.id), !!a.on); publish(); },     // v40.6
    'strip.move': function (a) { if (Z.lightStrip) Z.lightStrip.move(String(a.id), a.dir < 0 ? -1 : 1); publish(); },
    'robot.name': function (a) { Z.robot.rename(+a.seg, String(a.name || '')); publish(); },          // v40.3: own room name ('' = back to Roborock's)
    'robot.reset': function (a) { Z.robot.resetCare(String(a.key || '')).then(publish); },
    // v49.1: the Roborock app's schedules and settings, written back to the robot
    'robot.timer': function (a) { Z.robot.setTimer(String(a.id || ''), !!a.on).then(publish); },
    'robot.timerdel': function (a) { Z.robot.delTimer(String(a.id || '')).then(publish); },
    'robot.timeradd': function (a) {
      var t = Array.isArray(a.time) ? a.time.map(Number) : [9, 0], days = Array.isArray(a.days) ? a.days.map(Number).filter(function (d) { return d >= 0 && d <= 6; }) : null;
      var rooms = Array.isArray(a.rooms) ? a.rooms.map(Number).filter(function (n) { return n > 0; }) : null;
      Z.robot.addTimer({ time: t, days: days && days.length ? days : null, rooms: rooms && rooms.length ? rooms : null, fan: +a.fan || 0, water: +a.water || 0, repeat: +a.repeat || 1 }).then(publish);
    },
    'robot.carpet': function (a) { Z.robot.setCarpet(!!a.on).then(publish); },
    'robot.lock': function (a) { Z.robot.setChildLock(!!a.on).then(publish); },
    'robot.mop': function (a) { Z.robot.setMopMode(+a.code).then(publish); },
    'robot.code': function (a) { robotStep(Z.robot.code(String(a.email || '')), 'Code ist unterwegs – E-Mail prüfen'); },
    'robot.login': function (a) { robotStep(Z.robot.login(String(a.code || '')), 'Verbunden'); },
    'robot.find': function () { robotStep(Z.robot.find(), ''); },
    'robot.rooms': function () { robotStep(Z.robot.rooms(), ''); },
    'robot.logout': function () { robotStep(Z.robot.logout(), ''); },
    'plan.look': function (a) { if (Z.plan) Z.plan.look(String(a.look || '')); publish(); },     // v41: Linie, Glas or Karte
    'plan.devices': function (a) { if (Z.plan) Z.plan.devices(String(a.devices || '')); publish(); },   // v41: Echt or Symbole
    'light.toggle': function (a) { Z.lights.toggle(a.id); },
    'light.brightness': function (a) { Z.lights.setBrightness(a.id, a.b); },
    'light.color': function (a) { Z.lights.setColor(a.id, a.rgb ? { rgb: a.rgb } : { ct: a.ct }); },
    'light.timer': function (a) { Z.lights.setTimer(a.id, a.minutes, !!a.on); },
    // v49.3: one name (TV2K + Apple Home), its room, shown in Apple Home
    'light.rename': function (a) { if (Z.lights.rename) { Z.lights.rename(String(a.id || ''), String(a.name || '')); publish(); } },
    'light.room': function (a) { if (Z.lights.setRoom) { Z.lights.setRoom(String(a.id || ''), a.room == null ? null : String(a.room)); publish(); } },
    'light.home': function (a) { if (Z.lights.showInHome) { Z.lights.showInHome(String(a.id || ''), !!a.on); publish(); } },
    'purifier.power': function (a) { if (Z.purifier) { var pp = Z.purifier.power(String(a.id), !!a.on); if (pp && pp.then) pp.then(publish); } },   // v44
    'purifier.set': function (a) { if (Z.purifier) { var pp = Z.purifier.set(String(a.id), +a.work, +a.value); if (pp && pp.then) pp.then(publish); } },
    // v44.8: the radiators (Kasa) – the login is entered on the phone and stays on this TV
    'heat.login': function (a) { if (Z.heating) Z.heating.setLogin(a.user, a.pass, a.ip).then(publish); },
    'heat.ip': function (a) { if (Z.heating) { Z.heating.setIp(a.ip); Z.heating.refresh().then(publish); } },
    'heat.logout': function () { if (Z.heating) { Z.heating.logout(); publish(); } },
    'heat.test': function () { if (Z.heating) { var p = Z.heating.test(); publish(); p.then(publish); } },
    'heat.refresh': function () { if (Z.heating) Z.heating.refresh().then(publish); },
    'heat.set': function (a) { if (Z.heating) { var p = Z.heating.set(String(a.id), +a.t); publish(); p.then(publish); } },
    'heat.step': function (a) { if (Z.heating) { var p = Z.heating.step(String(a.id), +a.dir); publish(); p.then(publish); } },
    'heat.boost': function (a) { if (Z.heating) { var p = Z.heating.boost(String(a.id)); publish(); p.then(publish); } },
    // v50.1: comfort / eco / boost settings (shared), one-press targets; the purifier's display, child lock, start mode
    'heat.cfg': function (a) { if (Z.heating && Z.heating.setCfg) { Z.heating.setCfg({ comfort: a.comfort, eco: a.eco, boostC: a.boostC, boostMin: a.boostMin }); publish(); } },
    'heat.comfort': function (a) { if (Z.heating && Z.heating.comfort) { var p = Z.heating.comfort(String(a.id)); publish(); p.then(publish); } },
    'heat.eco': function (a) { if (Z.heating && Z.heating.eco) { var p = Z.heating.eco(String(a.id)); publish(); p.then(publish); } },
    'purifier.display': function (a) { if (Z.purifier && Z.purifier.display) { var p = Z.purifier.display(String(a.id), !!a.on); publish(); if (p && p.then) p.then(publish); } },
    'purifier.lock': function (a) { if (Z.purifier && Z.purifier.childLock) { var p = Z.purifier.childLock(String(a.id), !!a.on); publish(); if (p && p.then) p.then(publish); } },
    'purifier.start': function (a) { if (Z.purifier && Z.purifier.setStart) { Z.purifier.setStart(+a.i); publish(); } },
    'heat.power': function (a) { if (Z.heating) { var p = Z.heating.frost(String(a.id), !a.on); publish(); p.then(publish); } },
    'vs.login': function (a) { if (Z.levoit) { var p = Z.levoit.login(a.user, a.pass); publish(); p.then(publish); } },   // v44.9: Levoit (VeSync)
    'vs.logout': function () { if (Z.levoit) { Z.levoit.logout(); publish(); } },
    'vs.refresh': function () { if (Z.levoit) Z.levoit.refresh().then(publish); },
    'purifier.timer': function (a) { if (Z.purifier) Z.purifier.timer(String(a.id), Math.max(0, Math.min(1440, +a.minutes || 0))); publish(); },
    'lights.all': function (a) { Z.lightsAll(!!a.on); },
    'mood': function (a) { Z.lights.applyMood(a.id); },
    'sonos': function (a) { Z.sonos.act(a.ip, a.what, a.value); },
    'sonos.fav': function (a) { Z.sonos.playFav(a.i, a.ip); },
    'tv.media': function (a) { if (Z.tvMedia) Z.tvMedia.action(a.what); },
    'audio.change': function (a) { Z.audio.change(a.dir > 0 ? 1 : -1); },
    'audio.mute': function () { Z.audio.mute(); },
    // phone remote's sound keys: the Samsung soundbar over Wi-Fi when it is on, else the chosen sound source / this Fire TV
    'sound': function (a) {
      var st = Z.soundbar && Z.soundbar.status(), sb = st && st.devices && st.devices[0];
      if (sb && sb.on && !sb.offline) return (a.what === 'mute' ? Z.soundbar.act('sb', 'mute') : Z.soundbar.act('sb', 'step', a.dir > 0 ? 1 : -1)).then(publish);
      // else the Hisense's own volume keys – it passes them to the soundbar over HDMI (ARC/CEC)
      if (Z.hisense && Z.hisense.ready()) return Z.hisense.key(a.what === 'mute' ? 'KEY_MUTE' : a.dir > 0 ? 'KEY_VOLUMEUP' : 'KEY_VOLUMEDOWN');
      if (a.what === 'mute') Z.audio.mute(); else Z.audio.change(a.dir > 0 ? 1 : -1);
    },
    // the Hisense: inputs, Xbox and back, pairing (PIN on the TV), address, which HDMI is what
    'hs.source': function (a) { Z.hisense.selectId(a.id); },
    'hs.xbox': function () { Z.hisense.xbox(); },
    'xbox.play': function () { if (Z.xbox) Z.xbox.play(); },
    'xbox.room': function (a) { if (Z.xbox && Z.xbox.setRoom) { Z.xbox.setRoom(String(a.room || '')); publish(); } },   // v50.4
    'hs.fire': function () { Z.hisense.fire(); },
    'hs.key': function (a) { Z.hisense.key(String(a.key || '')); },
    'hs.power': function (a) { Z.hisense.power(!!a.on); },
    'hs.pair': function () { Z.hisense.pair(); },
    'hs.pin': function (a) { Z.hisense.pin(a.code); },
    'hs.ip': function (a) { if (Z.hisense.setIp(a.ip) !== 'ok') Z.toast('Adresse ungültig'); },
    'hs.inputs': function (a) { Z.hisense.setInputs(a); },
    'hs.forget': function (a) { Z.hisense.forget(!!a.all); },
    'audio.select': function (a) { Z.audio.select(a.id); },
    'sleep': function (a) { if (a.off) { if (N && N.setAlarm) N.setAlarm('sleep', 0); } else Z.sleep.step(); },
    'timer': function (a) { if (a.off) { if (N && N.setAlarm) N.setAlarm('timer', 0); } else Z.kitchenTimer.step(); },
    'dim': function () { Z.dim.cycle(); },
    'saver': function () { Z.showSaver(); },
    'bg.next': function () { if (Z.bgNext) Z.bgNext(); },
    'cc': function () { if (Z.openControl) Z.openControl(); },
    'pref': function (a) { setPref(a.key, a.value); },
    perf: function (a) { Z.save('perfMeter', !!a.on); if (Z.perfMeter) Z.perfMeter(!!a.on); },
    'sb.scan': function () { Z.soundbar.scan().then(publish); },
    'sb.ip': function (a) { Z.soundbar.useIp(String(a.ip || '')).then(publish); },
    'sb.act': function (a) { Z.soundbar.act('sb', a.what, a.value).then(publish); },
    'sb.forget': function () { Z.soundbar.forget(); },
    'sb.pick': function (a) { Z.soundbar.pick(String(a.ip || '')).then(publish); },   // v50.3
    'ble.scan': function () { var p = Z.bleLights.scan(); publish(); p.then(publish); },
    'ble.perm': function () { Z.bleLights.permission(); },
    'ble.add': function (a) { Z.bleLights.add(a.address, a.name); },
    'ble.rename': function (a) { Z.bleLights.rename(a.id, a.name); },
    'ble.remove': function (a) { Z.bleLights.remove(a.id); },
    'ble.test': function (a) { var p = Z.bleLights.test(a.id); publish(); if (p) p.then(publish); },
    'ble.try': function (a) { var p = Z.bleLights.tryAddress(a.address); publish(); p.then(publish); },
    'wiz.find': function () { var p = Z.ambilight && Z.ambilight.find(); publish(); if (p) p.then(publish); },
    'wiz.scene': function (a) { if (Z.ambilight) Z.ambilight.scene(+a.id); setTimeout(publish, 900); },         // v40.7
    'wiz.color': function (a) { if (Z.ambilight) Z.ambilight.color(+a.rgb); setTimeout(publish, 900); },
    'wiz.temp': function (a) { if (Z.ambilight) Z.ambilight.temp(+a.k); setTimeout(publish, 900); },
    'wiz.speed': function (a) { if (Z.ambilight) Z.ambilight.speed(+a.v); setTimeout(publish, 900); },
    'wiz.fade': function (a) { if (Z.ambilight) Z.ambilight.fade(a.which === 'out' ? 'out' : 'in', +a.ms); setTimeout(publish, 900); },   // v40.8
    'wiz.sync': function (a) { if (Z.ambilight) { var p = Z.ambilight.sync(a.id ? +a.id : 0); if (p && p.then) p.then(publish); } setTimeout(publish, 1200); },
    'wiz.forget': function () { if (Z.ambilight) Z.ambilight.forget(); publish(); },
    'lights.reload': function () { Z.toast('Lichter übernommen – lädt neu'); setTimeout(function () { location.reload(); }, 900); },
    // v48: Apple Home & Siri
    'hk.host': function (a) { if (Z.homekit) { Z.homekit.host(!!a.on); setTimeout(publish, 400); } },
    'hk.mode': function (a) { if (Z.homekit) { Z.homekit.mode(String(a.id || ''), !!a.on); setTimeout(publish, 400); } },
    'hk.solo': function (a) { if (Z.homekit) { Z.homekit.solo(!!a.on); setTimeout(publish, 400); } },
    'hk.reset': function () { if (Z.homekit) { Z.homekit.reset(); setTimeout(publish, 400); } },
    'hk.show': function () { if (Z.homekit) Z.homekit.showCode(); },
    'hk.dev': function (a) { if (Z.homekit) { Z.homekit.device(String(a.key || ''), { name: a.name, shown: a.shown, kind: a.kind }); publish(); } },
    'hk.cmd': function (a) { if (Z.homekit) { Z.homekit.saveCmd(a.cmd); publish(); } },
    'hk.cmddel': function (a) { if (Z.homekit) { Z.homekit.removeCmd(String(a.id || '')); publish(); } },
    'hk.run': function (a) { if (Z.homekit) Z.homekit.runCmd(String(a.id || '')); },
    'accounts.reload': function () { Z.toast('Konten vom anderen Fernseher übernommen'); setTimeout(function () { location.reload(); }, 1200); }   // v46
  };

  // Messages from the phone server (MainActivity → __phoneChanged). Photos and pages stay with background.js.
  var before = window.__phoneChanged;
  window.__phoneChanged = function (what) {
    what = String(what || '');
    if (what === 'snap') return watch();
    if (what.indexOf('act:') === 0) {
      var a;
      try { a = JSON.parse(what.slice(4)); } catch (e) { return; }
      var fn = ACTIONS[a && a.a];
      if (fn) { try { fn(a); } catch (e) { Z.toast('Vom Handy: ' + e.message); } }
      watch();
      setTimeout(publish, 700);
      return;
    }
    if (before) before(what);
  };
  Z.phoneSnapshot = snapshot;                                                          // tests
  Z.phoneAct = function (a) { window.__phoneChanged('act:' + JSON.stringify(a)); };   // browser preview / tests
})();
