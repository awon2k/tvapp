/* TV2K – the Xbox: found on the home network without an account (name, on or asleep), woken from sleep, and
 * "Spielen" = wake it + Hisense to its HDMI + game sound. Start-page card "Xbox" and the console on the plan.
 * Also here: keeping the Fire TV awake while TV2K is in use (Einstellung "Wach bleiben"). */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !N || !N.xboxDiscover;
  var known = Z.load('xbox', null);                          // {ip, name, liveid} – remembered, so it can be woken while asleep
  var seen = 0, busy = false, hooks = [], wakeAt = 0;

  function fire() { hooks.forEach(function (fn) { try { fn(); } catch (e) { /* gone */ } }); if (Z.phoneSnap) Z.phoneSnap(); }
  function scan() {
    if (DEMO) { known = known || { ip: '192.168.1.60', name: 'Xbox Series S', liveid: 'FD00DEMO0000' }; seen = Date.now(); fire(); return Promise.resolve(); }
    if (busy) return Promise.resolve();
    busy = true;
    return Z.nativeAsync('xboxDiscover', known ? known.ip : '', 1500).then(function (t) {
      busy = false;
      var list = JSON.parse(t || '[]'), x = list[0];
      var was = on();
      if (x) {
        seen = Date.now();
        if (!known || known.ip !== x.ip || known.liveid !== x.liveid || known.name !== x.name) { known = { ip: x.ip, name: x.name || 'Xbox', liveid: x.liveid }; Z.save('xbox', known); }
      }
      if (was !== on() || x) fire();
    }).catch(function () { busy = false; });
  }
  function on() { return Date.now() - seen < 50000; }
  function onTv() { var c = Z.hisense && Z.hisense.current(); return !!(c && c.kind === 'xbox'); }
  function text() {
    if (onTv()) return on() || !known ? 'Läuft am Fernseher' : 'Am Fernseher · Xbox schläft';
    if (on()) return 'An · OK: spielen';
    if (Date.now() - wakeAt < 40000) return 'Wird geweckt …';
    return known ? 'Schläft · OK weckt sie' : 'Noch nicht gefunden';
  }
  function wake() {
    if (!known || !known.liveid) { Z.toast('Xbox noch nicht gefunden – einmal einschalten, dann merkt TV2K sie sich'); return Promise.resolve(false); }
    wakeAt = Date.now(); fire();
    setTimeout(scan, 6000); setTimeout(scan, 15000); setTimeout(scan, 30000);
    if (DEMO) { seen = Date.now(); return Promise.resolve(true); }
    return Z.nativeAsync('xboxWake', known.ip, known.liveid).then(function () { return true; }, function (e) { Z.toast('Xbox wecken: ' + e.message); return false; });
  }
  /** Spielen: wake the console (if asleep), then the Hisense to its input and the soundbar to game sound. */
  function play() {
    if (!on()) wake();
    if (Z.hisense && Z.hisense.ready()) Z.hisense.xbox();
    else Z.toast(on() ? 'Hisense nicht verbunden – bitte am Fernseher auf HDMI 4 schalten' : 'Xbox wird geweckt …');
  }

  /** The Xbox app's own icon, when the app is installed on this Fire TV (Android hands it over like every app icon). */
  function appIcon() {
    var a = ((Z.state && Z.state.apps) || []).filter(function (x) { return /xbox/i.test((x.label || '') + ' ' + (x.pkg || '')) && x.icon; })[0];
    return a ? a.icon : '';
  }
  function iconHtml() {
    var src = appIcon();
    return src ? '<img class="xb-appic" alt="" src="' + src.replace(/"/g, '&quot;') + '">' : icon('gamepad');
  }

  Z.xbox = {
    appIcon: appIcon, iconHtml: iconHtml,
    status: function () { return { known: !!known, name: known ? known.name : 'Xbox', on: on(), onTv: onTv(), text: text() }; },
    on: on, onTv: onTv, text: text, wake: wake, play: play, scan: scan,
    onChange: function (fn) { hooks.push(fn); }
  };

  // ------------------------------------------------------------ start-page card
  function render() {
    var c = document.getElementById('xboxCard');
    if (!c || c.hidden) return;
    var st = Z.xbox.status(), lit = st.on || st.onTv;
    var cols = +c.dataset.cols || 3, small = cols <= 3 && (+c.dataset.rows || 1) === 1;
    c.classList.toggle('active', lit);
    c.innerHTML = (small ? '' : '<span class="xb-art">' + (Z.productArt ? Z.productArt('xbox', { on: lit }) : '') + '</span>') +
      '<span class="q-ic xb-ic' + (appIcon() ? ' has-app' : '') + '">' + iconHtml() + '</span>' +
      '<span class="q-txt"><b></b><span></span></span>';
    c.querySelector('b').textContent = small ? 'Xbox' : st.name;
    c.querySelector('.q-txt span').textContent = st.text;
    c.setAttribute('aria-label', 'Xbox: ' + st.text);
  }
  var card = document.getElementById('xboxCard');
  if (card) { card.addEventListener('click', play); card.addEventListener('wresize', render); }
  hooks.push(function () { if (Z.floorplan && Z.floorplan.update) Z.floorplan.update(); });
  hooks.push(render);
  if (Z.hisense) Z.hisense.onChange(render);

  // look now and then while the start page or the plan is visible (one small UDP question)
  if (!Z.isOverlay) scan().then(render);
  if (!Z.isOverlay) setInterval(function () {
    if (document.hidden || (Z.away && Z.away())) return;
    var p0 = document.getElementById('pageStart'), p1 = document.getElementById('pageLicht');
    if ((p0 && !p0.hidden) || (p1 && !p1.hidden) || Date.now() - wakeAt < 60000) scan();
    render();
  }, 20000);

  // ------------------------------------------------------------ keep the Fire TV awake while TV2K is in use
  // Fire OS sends the stick to sleep after its idle time – also while the Xbox is on screen, which ends the phone
  // remote and the Hisense connection. "Wach bleiben" (phone: Einstellungen → Fernseher): hours after the last key press.
  var lastInput = Date.now(), awake = null;
  document.addEventListener('keydown', function () { lastInput = Date.now(); }, true);
  var prev = window.__phoneChanged;
  window.__phoneChanged = function (w) { if (String(w).indexOf('act:') === 0) lastInput = Date.now(); if (prev) return prev(w); };
  var lastKind = null;
  function keepAwake() {
    var h = +Z.load('awakeHours', 4), c = Z.hisense && Z.hisense.current();
    var otherInput = !!(c && /^(xbox|hdmi|tv|app|home)$/.test(c.kind));        // TV shows something else (not standby)
    // v37.7: music playing on this stick (Spotify behind the screensaver …) counts as use – before, the stick fell
    // asleep after "Wach bleiben" hours of pure listening, because TV2K's screensaver had taken Spotify's place in front.
    var np = Z.state && Z.state.nowPlaying, music = !!(np && np.playing && !np.remote);
    if (music) lastInput = Math.max(lastInput, Date.now() - 60000);
    var want = !(c && c.kind === 'off') && (h >= 99 || music || (h > 0 && (Date.now() - lastInput < h * 3600000 || otherInput)));
    if (c && c.kind !== lastKind) {
      if (lastKind !== null && N && N.log) N.log('Hisense: ' + (c.kind === 'off' ? 'Standby (aus)' : c.kind === 'tv' ? 'an' : 'Eingang ' + (c.name || c.kind)));
      lastKind = c.kind;
    }
    if (want !== awake && N && N.keepAwake) {
      if (N.log) N.log(want ? 'Grund: ' + (music ? 'Musik läuft' : otherInput ? 'Fernseher zeigt einen anderen Eingang' : 'Taste vor weniger als ' + h + ' Std')
        : 'Grund: ' + (c && c.kind === 'off' ? 'Hisense ist aus' : h === 0 ? '„Wach bleiben“ ist aus' : h + ' Std ohne Taste und keine Musik'));
      awake = want; N.keepAwake(want);
    }
  }
  if (Z.isOverlay) return;                       // v35: the TV2K page behind does this
  keepAwake();
  setInterval(keepAwake, 60000);
  Z.touchAwake = function () { lastInput = Date.now(); keepAwake(); };   // v35.8: the screensaver started over Spotify counts as use
})();
