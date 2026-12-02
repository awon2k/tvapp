/* Zuhause – "Einrichtung ohne Computer" (Einstellungen → System). Zuhause connects to the Fire TV's own
 * debugging port and switches on what Fire TV offers no switch for; see SelfSetup.java. */
(function () {
  'use strict';

  var $ = Z.$;
  var N = window.Android || null;
  var DEMO = !Z.isNative;
  var busy = false;
  var adbOff = Z.load('setupAdbOff', true);

  function has(fn) { return N && typeof N[fn] === 'function'; }
  function checks() {
    var a = DEMO ? false : has('isOverrideServiceOn') && N.isOverrideServiceOn();
    var m = DEMO ? false : has('hasMediaAccess') && N.hasMediaAccess();
    var adb = DEMO ? true : has('isAdbOn') && N.isAdbOn();
    return [['Home-Taste, Fernbedienung, Sleep-Timer', a], ['Läuft gerade', m], ['ADB-Debugging', adb, true]];
  }
  function render() {
    if (!$('setupChecks')) return;
    var list = checks(), done = list[0][1] && list[1][1];
    $('setupChecks').innerHTML = list.map(function (c) {
      var cls = c[2] ? (c[1] ? 'warn' : 'off') : (c[1] ? 'ok' : 'off');
      var txt = c[2] ? (c[1] ? 'an' : 'aus') : (c[1] ? 'an' : 'noch aus');
      return '<span class="chk ' + cls + '"><i></i>' + c[0] + ' · ' + txt + '</span>';
    }).join('');
    $('setupRun').textContent = done ? 'Noch einmal einrichten' : 'Jetzt einrichten';
    if (!busy && !$('setupState').dataset.keep) {
      $('setupState').textContent = done ? (list[2][1] ? 'Alles an. ADB-Debugging kannst du jetzt in den Entwickleroptionen ausschalten.' : 'Alles eingerichtet.') :
        list[2][1] ? 'ADB-Debugging ist an – bereit.' : 'Schritt 1 und 2 zuerst, dann „Jetzt einrichten“.';
    }
    var seg = $('setupAdbOffSeg');
    seg.innerHTML = '';
    [[true, 'Ja'], [false, 'Nein']].forEach(function (o) {
      var b = Z.el('button', 'seg-btn focusable' + (o[0] === adbOff ? ' on' : ''), o[1]);
      b.dataset.key = 'setup:off:' + o[0];
      b.addEventListener('click', function () { adbOff = o[0]; Z.save('setupAdbOff', adbOff); Z.keepFocus(render); });
      seg.appendChild(b);
    });
  }
  window.__setupStep = function (text) { $('setupState').textContent = text; };

  function run() {
    if (busy) return;
    busy = true;
    $('setupState').dataset.keep = '';
    $('setupState').className = 'setup-state';
    $('setupState').textContent = 'Verbinde mit dem Fire TV …';
    var job = DEMO
      ? new Promise(function (ok) { setTimeout(function () { window.__setupStep('Auf dem Fernseher „Zulassen“ wählen'); }, 600); setTimeout(function () { ok('Home-Taste, Fernbedienung, Sleep-Timer: an\nLäuft gerade: an\nUpdates ohne Nachfrage: an\nADB-Debugging: wieder aus'); }, 1800); })
      : Z.nativeAsync('selfSetup', adbOff);
    job.then(function (report) {
      busy = false;
      $('setupState').className = 'setup-state ok';
      $('setupState').dataset.keep = '1';
      $('setupState').textContent = 'Fertig. ' + String(report).split('\n').join(' · ');
      Z.toast('Einrichtung fertig');
      setTimeout(function () { Z.keepFocus(render); }, 2500);   // the service needs a moment to start
    }).catch(function (e) {
      busy = false;
      $('setupState').className = 'setup-state err';
      $('setupState').dataset.keep = '1';
      $('setupState').textContent = (e && e.message) || String(e);
    });
  }

  $('setupRun').addEventListener('click', run);
  $('setupOpenDev').addEventListener('click', function () {
    if (has('openDeveloperSettings')) N.openDeveloperSettings();
    else Z.toast('Fire TV Einstellungen → Mein Fire TV');
  });
  Z.hooks.settings.push(render);
  Z.hooks.resume.push(function () { $('setupState').dataset.keep = ''; render(); });
  render();
})();
