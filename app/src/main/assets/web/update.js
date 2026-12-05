/* TV2K – "App aktualisieren": looks for a newer release on GitHub and installs it,
 * so the Downloader link is only needed once. */
(function () {
  'use strict';

  var $ = Z.$;
  var native = window.Android;
  var CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
  var info = null;          // last answer from GitHub
  var busy = false;
  var lastCheck = 0;
  var progressTimer = null;

  function setState(text) { $('updateState').textContent = text; }
  function renderButton() {
    var btn = $('updateBtn');
    btn.textContent = busy ? 'Lädt …' : info && info.available ? 'Installieren' : 'Suchen';
    btn.classList.toggle('accent', !!(info && info.available));
    document.body.classList.toggle('update-ready', !!(info && info.available));
  }
  function describe() {
    if (!Z.isNative) return 'In der Browser-Vorschau nicht verfügbar';
    if (!info) return 'Noch nicht gesucht';
    if (info.available) return 'Neu: Version 1.0.' + info.latest + ' (installiert: 1.0.' + info.current + ')';
    return 'Aktuell – Version 1.0.' + info.current;
  }

  function check(quiet) {
    if (!Z.isNative || busy) return Promise.resolve();
    lastCheck = Date.now();
    if (!quiet) setState('Suche …');
    return Z.nativeAsync('checkUpdate').then(function (text) {
      info = JSON.parse(text);
      setState(describe());
      renderButton();
      if (info.available && quiet && Z.load('updateToastFor', 0) !== info.latest) {
        Z.save('updateToastFor', info.latest);
        Z.toast('Update verfügbar: ☰ auf Einstellungen → App aktualisieren');
      }
    }).catch(function (e) {
      if (!quiet) setState('Suche fehlgeschlagen: ' + (e && e.message || e));
    });
  }

  function install() {
    if (!Z.isNative) { Z.toast('Nur auf dem Fire TV'); return; }
    if (busy) return;
    if (!info || !info.available) { check(false); return; }
    busy = true;
    renderButton();
    setState('Lade Update …');
    progressTimer = setInterval(function () {
      var p = native.updateProgress();
      if (p >= 0) setState(p >= 100 ? 'Installiere … bitte bestätigen' : 'Lade Update … ' + p + ' %');
    }, 400);
    Z.nativeAsync('installUpdate').then(function () {
      setState('Installiere … „Installieren“ bestätigen, danach startet TV2K neu');
    }).catch(function (e) {
      var msg = e && e.message || String(e);
      if (msg === 'permission') {
        setState('Einmalig erlauben: bei „TV2K“ das Installieren unbekannter Apps einschalten, zurück, dann nochmal');
        Z.toast('Bitte „TV2K“ erlauben, Apps zu installieren – danach nochmal');
      } else {
        setState('Update fehlgeschlagen: ' + msg);
      }
    }).then(function () {
      busy = false;
      clearInterval(progressTimer);
      renderButton();
    });
  }

  function run() {
    if (info && info.available) install();
    else check(false).then(function () { if (info && info.available) setState(describe() + ' – OK zum Installieren'); });
  }

  $('updateBtn').addEventListener('click', run);
  Z.hooks.settings.push(function () { setState(describe()); renderButton(); });
  if (!Z.isOverlay) Z.hooks.resume.push(function () {
    if (Date.now() - lastCheck > CHECK_EVERY_MS) setTimeout(function () { check(true); }, 5000);
  });
  var previous = Z.hooks.cardOptions.favorites;
  Z.hooks.cardOptions.favorites = function (a) {
    var extra = previous ? previous(a) || [] : [];
    if (a && a.dataset && a.dataset.key === 'settings') {
      extra = extra.concat([{ label: info && info.available ? 'Update installieren (1.0.' + info.latest + ')' : 'App aktualisieren',
        icon: 'refresh', run: function () { Z.openSettings('updateBtn', 'system'); run(); } }]);
    }
    return extra;
  };
  Z.update = { check: check, install: install, run: run, text: describe, ready: function () { return !!(info && info.available); }, busy: function () { return busy; } };
  renderButton();
})();
