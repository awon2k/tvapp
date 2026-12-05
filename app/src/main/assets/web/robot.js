/* TV2K – the robot vacuum (Roborock, made for the S5 Max). Status and buttons on the start page, in the control
 * center and in the screensaver; the phone signs in and picks rooms (phoneapi). All the talking to the robot happens
 * on the native side (Roborock.java) – the page only gets status and names, never the robot's key. */
(function () {
  'use strict';

  var N = window.Android;
  var DEMO = !N || !N.robot;
  // the robot's state numbers → what it is doing
  var STATES = {
    1: 'startet', 2: 'Ladestation getrennt', 3: 'bereit', 4: 'Fernsteuerung', 5: 'saugt', 6: 'fährt zur Station', 7: 'manuell',
    8: 'lädt', 9: 'Ladeproblem', 10: 'pausiert', 11: 'saugt punktuell', 12: 'Fehler', 13: 'schaltet aus', 14: 'Update',
    15: 'dockt an', 16: 'fährt zum Ziel', 17: 'saugt Zone', 18: 'saugt Räume', 29: 'kartiert', 100: 'voll geladen', 101: 'offline'
  };
  var ERRORS = {
    1: 'Laser verdeckt', 2: 'Stoßfänger klemmt', 3: 'Rad hängt in der Luft', 4: 'Absturzsensoren verschmutzt', 5: 'Hauptbürste blockiert',
    6: 'Seitenbürste blockiert', 7: 'Rad blockiert', 8: 'Roboter steckt fest', 9: 'Staubbehälter fehlt', 10: 'Filter verstopft',
    12: 'Akku schwach', 13: 'Ladeproblem', 14: 'Akku-Problem', 18: 'Saugleistung zu gering', 22: 'Ladekontakte reinigen',
    23: 'Station nicht erreichbar', 24: 'Sperrzone', 26: 'Wandsensor verschmutzt'
  };
  var FAN = { 101: 'Leise', 102: 'Ausgewogen', 103: 'Turbo', 104: 'Max', 105: 'Wischen' };
  var CLEANING = [5, 11, 16, 17, 18];

  var info = { signedIn: false };                     // what the native side said last (status inside)
  var rooms = [], busy = false, lastAt = 0, timer = null;

  function call(what, arg, extra) {
    if (DEMO) return Promise.resolve(demo(what, arg, extra));
    return Z.nativeAsync('robot', what, arg == null ? '' : String(arg), extra == null ? '' : String(extra));
  }

  // ------------------------------------------------------------ status

  function refresh() {
    if (busy) return Promise.resolve(info);
    busy = true;
    return call('status').then(function (txt) {
      busy = false; lastAt = Date.now();
      try { info = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { }
      render();
      return info;
    }, function () { busy = false; return info; });
  }

  /** {configured, online, name, state, text, battery, area, minutes, cleaning, error, fan} for cards and the phone. */
  function status() {
    var s = info.status || {}, code = +s.state || 0;
    var configured = !!(info.signedIn && info.name);
    var out = {
      configured: configured, signedIn: !!info.signedIn, codeSent: !!info.codeSent, email: info.email || '',
      name: info.name || 'Saugroboter', product: info.product || '', ip: info.ip || '',
      online: !!info.online, problem: info.problem || '', state: code,
      battery: s.battery != null ? +s.battery : null,
      area: s.clean_area != null ? Math.round(+s.clean_area / 1e6 * 10) / 10 : null,       // mm² → m²
      minutes: s.clean_time != null ? Math.round(+s.clean_time / 60) : null,
      cleaning: CLEANING.indexOf(code) >= 0, paused: code === 10, docked: code === 8 || code === 100,
      error: +s.error_code ? (ERRORS[+s.error_code] || 'Fehler ' + s.error_code) : '',
      fan: FAN[+s.fan_power] || '', rooms: rooms
    };
    if (!configured) out.text = info.signedIn ? 'Kein Roboter im Konto' : 'Am Handy einrichten';
    else if (!info.online) out.text = info.ip ? 'nicht erreichbar' : 'noch nicht gefunden';
    else if (out.error) out.text = out.error;
    else out.text = (STATES[code] || 'bereit') + (out.battery != null ? ' · ' + out.battery + ' %' : '');
    if (out.cleaning && out.area != null) out.detail = out.area + ' m² · ' + out.minutes + ' min';
    return out;
  }

  // ------------------------------------------------------------ commands

  function act(what, arg) {
    var st = status();
    if (!st.configured) { Z.toast('Saugroboter: am Handy unter Geräte einrichten'); return Promise.resolve(); }
    if (what === 'toggle') what = st.cleaning ? 'pause' : 'start';
    var say = { start: 'Saugroboter startet', pause: 'Saugroboter pausiert', home: 'Saugroboter fährt zur Station', find: 'Saugroboter piept', stop: 'Saugroboter stoppt' }[what];
    if (what === 'rooms') say = 'Saugroboter saugt ' + (arg || []).length + (arg && arg.length === 1 ? ' Raum' : ' Räume');
    return call('cmd', what, what === 'rooms' ? JSON.stringify(arg || []) : arg).then(function () {
      if (say) Z.toast(say);
      setTimeout(refresh, 1500);
    }, function (e) { Z.toast('Saugroboter: ' + (e && e.message || e)); });
  }

  function loadRooms() {
    return call('rooms').then(function (txt) {
      try { rooms = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { rooms = []; }
      return rooms;
    }, function () { return rooms; });
  }

  // ------------------------------------------------------------ the start-page card

  function render() {
    var c = document.getElementById('robotCard');
    if (c && !c.hidden) {
      var st = status(), big = (+c.dataset.rows || 1) > 1;
      c.classList.toggle('active', st.cleaning);
      c.classList.toggle('warn', !!st.error);
      c.innerHTML = '<span class="q-ic rb-ic">' + icon('vacuum') + (st.battery != null ? '<i class="rb-bat" style="--b:' + st.battery + '%"></i>' : '') + '</span>' +
        '<span class="q-txt"><b></b><span></span>' + (big ? '<small></small>' : '') + '</span>';
      c.querySelector('b').textContent = st.name;
      c.querySelector('.q-txt span').textContent = st.text;
      if (big) c.querySelector('small').textContent = st.detail || (st.configured ? (st.cleaning ? 'OK: Pause' : 'OK: Saugen') : '');
      c.setAttribute('aria-label', 'Saugroboter: ' + st.text);
    }
    if (Z.hooks.robot) Z.hooks.robot.forEach(function (fn) { fn(); });
  }

  function wire() {
    var c = document.getElementById('robotCard');
    if (!c || c.dataset.wired) return;
    c.dataset.wired = '1';
    c.addEventListener('click', function () {                 // OK: start / pause (back to the station: control center or phone)
      var st = status();
      if (!st.configured) { Z.toast('Saugroboter: am Handy unter Mehr → Geräte einrichten'); return; }
      act('toggle');
    });
  }

  // ------------------------------------------------------------ how often to ask

  function schedule() {
    clearTimeout(timer);
    if (Z.isOverlay) return;                                   // the control center over other apps asks when it opens
    var st = status(), watching = Z.phoneWatching && Z.phoneWatching();
    var ms = !st.configured ? 300000 : Z.away() && !watching ? (st.cleaning ? 30000 : 120000) : (st.cleaning || watching ? 6000 : 20000);
    timer = setTimeout(function () { refresh().then(schedule, schedule); }, ms);
  }

  // ------------------------------------------------------------ a pretend robot for ?demo
  var D = { signedIn: true, name: 'Roborock S5 Max', product: 'Roborock S5 Max', ip: '192.168.1.77', online: true,
    status: { state: 8, battery: 87, clean_area: 0, clean_time: 0, error_code: 0, fan_power: 102 } };
  function demo(what, arg) {
    var s = D.status;
    if (what === 'cmd') {
      if (arg === 'start' || arg === 'rooms') { s.state = arg === 'rooms' ? 18 : 5; s.clean_area = 4200000; s.clean_time = 420; }
      else if (arg === 'pause') s.state = 10;
      else if (arg === 'home') s.state = 6;
      return '["ok"]';
    }
    if (what === 'rooms') return JSON.stringify([{ seg: 16, name: 'Wohnzimmer' }, { seg: 17, name: 'Schlafzimmer' }, { seg: 18, name: 'Küche' }, { seg: 19, name: 'Flur' }, { seg: 20, name: 'Bad' }]);
    return JSON.stringify(D);
  }

  Z.hooks.robot = Z.hooks.robot || [];
  Z.robot = {
    status: status, act: act, refresh: refresh, rooms: loadRooms,
    // sign-in from the phone (Mehr → Geräte): e-mail → code → robot; the answers come back as toasts and in the status
    code: function (email) { return call('code', email).then(function () { Z.toast('Code an ' + email + ' geschickt'); return refresh(); }); },
    login: function (code) {
      return call('login', code).then(function () { Z.toast('Roborock verbunden'); return refresh().then(loadRooms); });
    },
    find: function () { Z.toast('Suche den Saugroboter …'); return call('find').then(function (ip) { Z.toast('Saugroboter gefunden: ' + ip); return refresh().then(loadRooms); }); },
    logout: function () { return call('logout').then(function () { info = { signedIn: false }; rooms = []; render(); Z.toast('Roborock abgemeldet'); }); }
  };

  Z.hooks.resume.push(function () { wire(); if (Date.now() - lastAt > 8000) refresh().then(function () { if (!rooms.length && status().online) loadRooms(); }); });
  wire();
  refresh().then(function () { if (status().online) loadRooms(); schedule(); }, schedule);
})();
