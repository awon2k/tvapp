/* Zuhause launcher – interface logic.
 * Runs inside the Android WebView (window.Android = native bridge) and,
 * for development, in a normal browser with sample data. */
(function () {
  'use strict';

  var native = window.Android || null;
  var $ = function (id) { return document.getElementById(id); };

  // Apps pinned by default if they are installed (package names on Fire TV).
  var DEFAULT_FAVORITES = [
    'com.netflix.ninja',             // Netflix
    'com.amazon.avod',               // Prime Video
    'com.amazon.firetv.youtube',     // YouTube
    'com.disney.disneyplus',         // Disney+
    'com.spotify.tv.android',        // Spotify
    'com.amazon.firetv.youtube.tv'   // YouTube (alternative build)
  ];
  var SAVER_OPTIONS = [[0, 'Aus'], [2, '2 Min'], [5, '5 Min'], [10, '10 Min']];

  var state = {
    apps: [],
    favorites: load('favorites', null),
    lastApp: load('lastApp', null),
    saverMinutes: load('saverMinutes', 5),
    lastKey: Date.now(),
    saverOn: false,
    settingsOpen: false
  };

  // ---------- storage ----------
  function load(key, fallback) {
    try {
      var v = native ? native.getPref(key) : localStorage.getItem('zuhause_' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    var v = JSON.stringify(value);
    try { native ? native.setPref(key, v) : localStorage.setItem('zuhause_' + key, v); } catch (e) {}
  }

  // ---------- apps ----------
  function readApps() {
    var list = [];
    try {
      list = native ? JSON.parse(native.getApps()) : sampleApps();
    } catch (e) { list = []; }
    list.sort(function (a, b) { return a.label.localeCompare(b.label, 'de'); });
    state.apps = list;
    if (!state.favorites) {
      state.favorites = DEFAULT_FAVORITES.filter(function (p) { return byPkg(p); });
      save('favorites', state.favorites);
    }
  }
  function byPkg(pkg) {
    for (var i = 0; i < state.apps.length; i++) if (state.apps[i].pkg === pkg) return state.apps[i];
    return null;
  }
  function launch(pkg) {
    var app = byPkg(pkg);
    state.lastApp = pkg;
    save('lastApp', pkg);
    if (native) {
      if (!native.launch(pkg)) toast('App konnte nicht gestartet werden');
    } else {
      toast('Starte ' + (app ? app.label : pkg));
    }
    renderContinue();
  }
  function toggleFavorite(pkg) {
    var i = state.favorites.indexOf(pkg);
    var app = byPkg(pkg);
    if (i >= 0) { state.favorites.splice(i, 1); toast((app ? app.label : 'App') + ' aus Favoriten entfernt'); }
    else { state.favorites.push(pkg); toast((app ? app.label : 'App') + ' zu Favoriten hinzugefügt'); }
    save('favorites', state.favorites);
    var focusedPkg = document.activeElement && document.activeElement.dataset.pkg;
    renderApps();
    if (focusedPkg) {
      var again = document.querySelector('#allApps [data-pkg="' + focusedPkg + '"]');
      if (again) again.focus();
    }
  }

  // ---------- rendering ----------
  function appTile(app, opts) {
    var b = document.createElement('button');
    b.className = 'app focusable';
    b.dataset.pkg = app.pkg;
    b.setAttribute('aria-label', app.label);
    var tile = document.createElement('span');
    tile.className = 'tile';
    var img = document.createElement('img');
    img.alt = '';
    if (app.banner) { img.src = app.banner; img.className = 'banner'; }
    else if (app.icon) { img.src = app.icon; img.className = 'icon'; }
    if (img.src) tile.appendChild(img);
    b.appendChild(tile);
    var name = document.createElement('span');
    name.className = 'name';
    name.textContent = app.label;
    b.appendChild(name);
    if (opts && opts.star) {
      var s = document.createElement('span');
      s.className = 'star'; s.textContent = '★';
      b.appendChild(s);
    }
    b.addEventListener('click', function () {
      if (opts && opts.onClick) opts.onClick(); else launch(app.pkg);
    });
    return b;
  }

  function renderApps() {
    var fav = $('favorites');
    fav.innerHTML = '';
    state.favorites.forEach(function (pkg) {
      var app = byPkg(pkg);
      if (app) fav.appendChild(appTile(app));
    });
    fav.appendChild(appTile({ pkg: '__settings', label: 'Einstellungen', icon: gearIcon() }, { onClick: openSettings }));

    var all = $('allApps');
    all.innerHTML = '';
    state.apps.forEach(function (app) {
      all.appendChild(appTile(app, { star: state.favorites.indexOf(app.pkg) >= 0 }));
    });
  }

  function renderContinue() {
    var app = state.lastApp && byPkg(state.lastApp);
    var btn = $('continue');
    if (app) {
      btn.dataset.pkg = app.pkg;
      $('continueEyebrow').textContent = 'Weiter mit';
      $('continueTitle').textContent = app.label;
      $('continueSub').textContent = 'Zuletzt geöffnet · OK drücken';
      $('continueArt').src = app.banner || app.icon || '';
    } else {
      btn.dataset.pkg = '';
      $('continueEyebrow').textContent = 'Willkommen';
      $('continueTitle').textContent = 'Zuhause';
      $('continueSub').textContent = 'Wähle unten eine App';
      $('continueArt').removeAttribute('src');
    }
  }

  function renderChips() {
    var chips = $('chips');
    chips.innerHTML = '';
    var c = document.createElement('span');
    c.className = 'chip glass';
    c.innerHTML = '<span class="dot"></span>';
    c.appendChild(document.createTextNode(navigator.onLine === false ? 'Offline' : 'Online'));
    if (navigator.onLine === false) c.firstChild.style.background = '#ff453a';
    chips.appendChild(c);
  }

  var DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function tick() {
    var d = new Date();
    var t = pad(d.getHours()) + ':' + pad(d.getMinutes());
    var date = DAYS[d.getDay()] + ', ' + d.getDate() + '. ' + MONTHS[d.getMonth()];
    $('time').textContent = t; $('saverTime').textContent = t;
    $('date').textContent = date; $('saverDate').textContent = date;
    if (!state.saverOn && !state.settingsOpen && state.saverMinutes > 0 &&
        Date.now() - state.lastKey > state.saverMinutes * 60000) showSaver();
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // ---------- settings ----------
  function openSettings() {
    state.settingsOpen = true;
    $('settings').hidden = false;
    var on = native ? native.isOverrideServiceOn() : false;
    $('overrideState').textContent = on ? 'Aktiv – die Home-Taste führt hierher' : 'Aus – in den Bedienungshilfen einschalten';
    $('version').textContent = native ? native.getVersion() : 'Browser-Vorschau';
    var last = native ? native.lastSeenWindow() : '';
    $('lastWindow').textContent = last ? 'Zuletzt erkannt: ' + last : '';
    renderSaverSeg();
    $('openA11y').focus();
  }
  function closeSettings() {
    state.settingsOpen = false;
    $('settings').hidden = true;
    var first = document.querySelector('#favorites .focusable');
    (first || $('continue')).focus();
  }
  function renderSaverSeg() {
    var seg = $('saverSeg');
    seg.innerHTML = '';
    SAVER_OPTIONS.forEach(function (o) {
      var b = document.createElement('button');
      b.className = 'seg-btn focusable' + (state.saverMinutes === o[0] ? ' on' : '');
      b.textContent = o[1];
      b.addEventListener('click', function () {
        state.saverMinutes = o[0]; save('saverMinutes', o[0]); renderSaverSeg();
        seg.children[SAVER_OPTIONS.indexOf(o)].focus();
      });
      seg.appendChild(b);
    });
  }

  // ---------- screensaver ----------
  function showSaver() { state.saverOn = true; $('saver').hidden = false; }
  function hideSaver() { state.saverOn = false; $('saver').hidden = true; state.lastKey = Date.now(); }

  // ---------- toast ----------
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  // ---------- remote control navigation ----------
  function activeRoot() { return state.settingsOpen ? $('settings') : $('home'); }
  function focusables() {
    return Array.prototype.filter.call(activeRoot().querySelectorAll('.focusable'), function (el) {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }
  function move(dir) {
    var list = focusables();
    var cur = document.activeElement;
    if (list.indexOf(cur) < 0) { if (list[0]) focusEl(list[0]); return; }
    var a = cur.getBoundingClientRect();
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, bestScore = Infinity;
    list.forEach(function (el) {
      if (el === cur) return;
      var r = el.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      var dx = x - ax, dy = y - ay, main, cross;
      // Only elements that lie beyond the current one's centre in that direction.
      if (dir === 'right') { if (r.left <= ax) return; main = dx; cross = Math.abs(dy); }
      else if (dir === 'left') { if (r.right >= ax) return; main = -dx; cross = Math.abs(dy); }
      else if (dir === 'down') { if (r.top <= ay) return; main = dy; cross = Math.abs(dx); }
      else { if (r.bottom >= ay) return; main = -dy; cross = Math.abs(dx); }
      if (main <= 0) return;
      var score = main + cross * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) focusEl(best);
  }
  function focusEl(el) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  var KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  document.addEventListener('keydown', function (e) {
    state.lastKey = Date.now();
    if (state.saverOn) { hideSaver(); e.preventDefault(); return; }
    var dir = KEYS[e.keyCode] || { ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down' }[e.key];
    if (dir) { e.preventDefault(); move(dir); return; }
    if (e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23) {
      e.preventDefault();
      if (document.activeElement && document.activeElement.click) document.activeElement.click();
      return;
    }
    if (e.key === 'ContextMenu' || e.keyCode === 93 || e.key === 'm') { window.tvKey('menu'); e.preventDefault(); }
    if (e.key === 'Escape' || e.key === 'Backspace') { window.tvBack(); e.preventDefault(); }
  });

  // Called from Android (MainActivity)
  window.tvBack = function () {
    state.lastKey = Date.now();
    if (state.saverOn) return hideSaver();
    if (state.settingsOpen) return closeSettings();
    var first = document.querySelector('#favorites .focusable');
    if (first && document.activeElement !== first) focusEl(first);
  };
  window.tvKey = function (name) {
    state.lastKey = Date.now();
    if (state.saverOn) return hideSaver();
    if (name === 'menu') {
      var el = document.activeElement;
      var pkg = el && el.dataset ? el.dataset.pkg : '';
      if (pkg && pkg !== '__settings' && !state.settingsOpen) toggleFavorite(pkg);
      else if (!state.settingsOpen) openSettings();
      else closeSettings();
    }
  };
  window.tvResume = function () {
    hideSaver();
    readApps();
    renderApps();
    renderContinue();
    renderChips();
    if (!state.settingsOpen && !activeRoot().contains(document.activeElement)) {
      var first = $('continue');
      if (first) first.focus();
    }
  };

  // ---------- wiring ----------
  $('continue').addEventListener('click', function () {
    var pkg = $('continue').dataset.pkg;
    if (pkg) launch(pkg);
    else { var f = document.querySelector('#favorites .focusable'); if (f) focusEl(f); }
  });
  $('openA11y').addEventListener('click', function () { if (native) native.openAccessibilitySettings(); else toast('Nur auf dem Fire TV'); });
  $('openSystem').addEventListener('click', function () { if (native) native.openSystemSettings(); else toast('Nur auf dem Fire TV'); });
  $('closeSettings').addEventListener('click', closeSettings);
  window.addEventListener('online', renderChips);
  window.addEventListener('offline', renderChips);

  function gearIcon() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function sampleApps() {
    var names = [['com.netflix.ninja', 'Netflix'], ['com.amazon.avod', 'Prime Video'], ['com.amazon.firetv.youtube', 'YouTube'],
      ['com.disney.disneyplus', 'Disney+'], ['com.spotify.tv.android', 'Spotify'], ['com.zdf.android.mediathek', 'ZDFmediathek'],
      ['de.ard.mediathek.tv', 'ARD Mediathek'], ['com.esaba.downloader', 'Downloader'], ['com.apple.atve.amazon.appletv', 'Apple TV'],
      ['tv.twitch.android.app', 'Twitch'], ['com.amazon.tv.music', 'Amazon Music']];
    return names.map(function (n) { return { pkg: n[0], label: n[1], banner: '', icon: '' }; });
  }

  // ---------- start ----------
  readApps();
  renderApps();
  renderContinue();
  renderChips();
  tick();
  setInterval(tick, 1000);
  setTimeout(function () { $('continue').focus(); }, 50);
})();
