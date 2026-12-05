/* TV2K – "Einrichtung ohne Computer" (Einstellungen → System). Since Fire OS 8.1 a Fire TV may not open
 * an ADB connection to itself, so TV2K on one Fire TV sets up the other one over the home network
 * (see SelfSetup.java). */
(function () {
  'use strict';

  var $ = Z.$;
  var N = window.Android || null;
  var DEMO = !Z.isNative;
  var busy = false, found = null;
  var adbOff = Z.load('setupAdbOff', true);

  function has(fn) { return N && typeof N[fn] === 'function'; }
  function checks() {
    var a = DEMO ? false : has('isOverrideServiceOn') && N.isOverrideServiceOn() && (!has('isOverrideRunning') || N.isOverrideRunning());
    var m = DEMO ? false : has('hasMediaAccess') && N.hasMediaAccess();
    var adb = DEMO ? true : has('isAdbOn') && N.isAdbOn();
    return [['Home-Taste, Fernbedienung, Sleep-Timer', a], ['Läuft gerade', m], ['ADB-Debugging', adb, true]];
  }
  function state(text, cls, keep) {
    $('setupState').textContent = text;
    $('setupState').className = 'setup-state' + (cls ? ' ' + cls : '');
    $('setupState').dataset.keep = keep ? '1' : '';
  }
  function render() {
    if (!$('setupChecks')) return;
    var me = DEMO ? '192.168.1.42' : has('localIp') ? N.localIp() : '';
    $('setupMe').textContent = me ? 'Dieser Fernseher: ' + me + '.' : '';
    var list = checks(), done = list[0][1] && list[1][1];
    $('setupChecks').innerHTML = list.map(function (c) {
      var cls = c[2] ? (c[1] ? 'warn' : 'off') : (c[1] ? 'ok' : 'off');
      var txt = c[2] ? (c[1] ? 'an – bereit, vom anderen Fire TV eingerichtet zu werden' : 'aus') : (c[1] ? 'an' : 'noch aus');
      return '<span class="chk ' + cls + '"><i></i>' + c[0] + ' · ' + txt + '</span>';
    }).join('');
    if (!busy && !$('setupState').dataset.keep) {
      state(done ? (list[2][1] ? 'Dieser Fernseher ist eingerichtet. ADB-Debugging kann wieder aus (Entwickleroptionen).' : 'Dieser Fernseher ist eingerichtet.')
        : 'Noch nicht eingerichtet – das geht vom anderen Fire TV aus (Schritte oben).');
    }
    var seg = $('setupAdbOffSeg');
    seg.innerHTML = '';
    [[true, 'Ja'], [false, 'Nein']].forEach(function (o) {
      var b = Z.el('button', 'seg-btn focusable' + (o[0] === adbOff ? ' on' : ''), o[1]);
      b.dataset.key = 'setup:off:' + o[0];
      b.addEventListener('click', function () { adbOff = o[0]; Z.save('setupAdbOff', adbOff); Z.keepFocus(render); });
      seg.appendChild(b);
    });
    renderFound();
  }
  function renderFound() {
    var box = $('setupFound');
    box.innerHTML = '';
    if (!found) return;
    if (!found.length) { box.appendChild(Z.el('span', 'sub', 'Keinen gefunden – ist dort ADB-Debugging an?')); return; }
    found.forEach(function (d) {
      var b = Z.el('button', 'btn focusable', 'Einrichten: ' + d.ip + (d.zuhause ? ' · TV2K' : ''));
      b.dataset.key = 'setup:dev:' + d.ip;
      b.addEventListener('click', function () { run(d.ip); });
      box.appendChild(b);
    });
  }
  window.__setupStep = function (text) { state(text, '', true); };

  function scan() {
    if (busy) return;
    state('Suche Fire TVs mit ADB-Debugging im WLAN …', '', true);
    var job = DEMO ? new Promise(function (ok) { setTimeout(function () { ok('[{"ip":"192.168.1.107","zuhause":true}]'); }, 700); })
      : Z.nativeAsync('findAdbDevices');
    job.then(function (json) {
      found = JSON.parse(json);
      state(found.length ? 'Gefunden – den Fernseher wählen, der eingerichtet werden soll.' : 'Keinen Fire TV mit ADB-Debugging gefunden.', found.length ? '' : 'err', true);
      Z.keepFocus(renderFound);
    }).catch(function (e) { state((e && e.message) || String(e), 'err', true); });
  }
  function run(ip) {
    if (busy) return;
    busy = true;
    state('Verbinde mit ' + ip + ' …', '', true);
    var job = DEMO
      ? new Promise(function (ok) { setTimeout(function () { window.__setupStep('Jetzt am anderen Fernseher (' + ip + ') „Immer zulassen“ ankreuzen und OK – du hast 3 Minuten'); }, 600); setTimeout(function () { ok('Home-Taste, Fernbedienung, Sleep-Timer: an\nLäuft gerade: an\nUpdates ohne Nachfrage: an\nADB-Debugging: wieder aus'); }, 1800); })
      : Z.nativeAsync('selfSetup', ip, adbOff);
    job.then(function (report) {
      busy = false;
      state('Fertig – ' + ip + ' ist eingerichtet. ' + String(report).split('\n').join(' · '), 'ok', true);
      Z.toast('Einrichtung fertig');
    }).catch(function (e) {
      busy = false;
      state((e && e.message) || String(e), 'err', true);
    });
  }

  $('setupScan').addEventListener('click', scan);
  $('setupOpenDev').addEventListener('click', function () {
    if (has('openDeveloperSettings')) N.openDeveloperSettings();
    else Z.toast('Fire TV Einstellungen → Mein Fire TV');
  });
  Z.hooks.settings.push(render);
  if (!Z.isOverlay) Z.hooks.resume.push(function () { if (!busy) $('setupState').dataset.keep = ''; render(); });
  render();
})();
