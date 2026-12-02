/* Zuhause launcher – core: native bridge, storage, apps, navigation, settings, screensaver.
 * Runs inside the Android WebView (window.Android = native bridge) and, for development,
 * in a normal browser with sample data. Device modules (govee.js …) plug in through Z.hooks. */
var Z = (function () {
  'use strict';

  var native = window.Android || null;
  var $ = function (id) { return document.getElementById(id); };

  // Apps pinned by default if installed (package names on Fire TV).
  var DEFAULT_FAVORITES = [
    'com.netflix.ninja',            // Netflix
    'com.amazon.avod',              // Prime Video
    'com.amazon.firetv.youtube',    // YouTube
    'com.disney.disneyplus',        // Disney+
    'com.spotify.tv.android'        // Spotify
  ];
  var SAVER_OPTIONS = [[0, 'Aus'], [2, '2 Min'], [5, '5 Min'], [10, '10 Min']];
  var ROOMS = ['Wohnzimmer', 'Schlafzimmer', 'Küche', 'Bad'];
  var SECTION_NAMES = { today: 'Heute · Wetter & Kalender', music: 'Musik', lights: 'Licht', favorites: 'Favoriten', apps: 'Alle Apps' };
  var DEFAULT_SECTIONS = ['today', 'music', 'lights', 'favorites', 'apps'];

  var hooks = { resume: [], pause: [], status: [], settings: [], volume: [], cardOptions: {}, fx: [] };
  var state = {
    apps: [],
    appsSignature: '',
    favorites: load('favorites', null),
    lastApp: load('lastApp', null),
    saverMinutes: load('saverMinutes', 5),
    room: load('room', 'Wohnzimmer'),
    showAllApps: load('showAllApps', true),
    liveGlass: load('liveGlass', false),
    weatherFx: load('weatherFx', true),
    sections: loadSections(),
    tab: 'general',
    optionsOpen: false,
    nowPlaying: null,
    allAppsOpen: false,
    lastKey: Date.now(),
    saverOn: false,
    settingsOpen: false,
    sheetOpen: false,
    lastMinute: ''
  };

  /** [{id, on}] in display order; new sections get appended, old "Alle Apps aus" setting is migrated. */
  function loadSections() {
    var saved = load('sections', null) || [];
    var list = saved.filter(function (s) { return SECTION_NAMES[s.id]; });
    DEFAULT_SECTIONS.forEach(function (id) {
      if (!list.some(function (s) { return s.id === id; })) list.push({ id: id, on: !(id === 'apps' && load('showAllApps', true) === false) });
    });
    return list;
  }

  // ------------------------------------------------------------ native calls
  var pending = {};
  var nextId = 1;
  window.__nativeDone = function (id, ok, payload) {
    var p = pending[id];
    if (!p) return;
    delete pending[id];
    ok ? p.resolve(payload) : p.reject(new Error(payload));
  };
  function nativeAsync(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      try { native[fn].apply(native, [id].concat(args)); }
      catch (e) { delete pending[id]; reject(e); }
    });
  }

  /** HTTP through the native side (no CORS, host allow-list). Resolves {status, json, text}. */
  function http(method, url, headers, body) {
    var bodyText = body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
    var done = function (status, text) {
      var json = null;
      try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
      return { status: status, json: json, text: text };
    };
    if (native) {
      return nativeAsync('http', method, url, JSON.stringify(headers || {}), bodyText)
        .then(function (raw) { var r = JSON.parse(raw); return done(r.status, r.body); });
    }
    return fetch(url, { method: method, headers: headers, body: bodyText || undefined })
      .then(function (r) { return r.text().then(function (t) { return done(r.status, t); }); });
  }

  // ------------------------------------------------------------ storage
  function load(key, fallback) {
    try {
      var v = native ? native.getPref(key) : localStorage.getItem('zuhause_' + key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    var v = value == null ? null : JSON.stringify(value);
    try {
      if (native) native.setPref(key, v);
      else if (v == null) localStorage.removeItem('zuhause_' + key);
      else localStorage.setItem('zuhause_' + key, v);
    } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------ apps
  function refreshApps() {
    var p = native ? nativeAsync('requestApps').then(JSON.parse) : Promise.resolve(sampleApps());
    return p.then(function (list) {
      list.sort(function (a, b) { return a.label.localeCompare(b.label, 'de'); });
      var sig = list.map(function (a) { return a.pkg + (a.banner ? a.banner.length : 0); }).join('|');
      state.apps = list;
      if (!state.favorites) {
        state.favorites = DEFAULT_FAVORITES.filter(function (p) { return byPkg(p); });
        save('favorites', state.favorites);
      }
      if (sig !== state.appsSignature) {       // only touch the DOM when something changed
        state.appsSignature = sig;
        keepFocus(renderApps);
        renderContinue();
      }
    }).catch(function () { toast('Apps konnten nicht geladen werden'); });
  }
  function byPkg(pkg) {
    for (var i = 0; i < state.apps.length; i++) if (state.apps[i].pkg === pkg) return state.apps[i];
    return null;
  }
  function launch(pkg) {
    var app = byPkg(pkg);
    state.lastApp = pkg;
    save('lastApp', pkg);
    if (native) { if (!native.launch(pkg)) toast('App konnte nicht gestartet werden'); }
    else toast('Starte ' + (app ? app.label : pkg));
    renderContinue();
    renderAmbient();
  }
  function toggleFavorite(pkg) {
    var app = byPkg(pkg);
    var label = app ? app.label : 'App';
    var i = state.favorites.indexOf(pkg);
    if (i >= 0) { state.favorites.splice(i, 1); toast(label + ' aus Favoriten entfernt'); }
    else { state.favorites.push(pkg); toast(label + ' zu Favoriten hinzugefügt'); }
    save('favorites', state.favorites);
    keepFocus(renderApps, 'app:' + pkg);
  }

  function moveFavorite(pkg, dir) {
    var i = state.favorites.indexOf(pkg), j = i + dir;
    if (i < 0 || j < 0 || j >= state.favorites.length) return;
    state.favorites.splice(i, 1);
    state.favorites.splice(j, 0, pkg);
    save('favorites', state.favorites);
    keepFocus(renderApps, 'fav:' + pkg);
    var f = document.querySelector('[data-key="fav:' + cssEscape(pkg) + '"]');
    if (f) focusEl(f);
  }
  function appImage(app) {
    var img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    if (app.banner) { img.src = app.banner; img.className = 'banner'; return img; }
    if (app.icon) { img.src = app.icon; img.className = 'icon'; return img; }
    var letter = document.createElement('span');
    letter.className = 'letter';
    letter.textContent = (app.label || '?').charAt(0);
    return letter;
  }
  function appTile(app, key, opts) {
    var b = el('button', 'app focusable');
    b.dataset.key = key;
    b.dataset.pkg = app.pkg;
    b.setAttribute('aria-label', app.label);
    var tile = el('span', 'tile');
    tile.appendChild(appImage(app));
    b.appendChild(tile);
    b.appendChild(el('span', 'name', app.label));
    if (opts && opts.star) b.appendChild(el('span', 'star', '★'));
    b.addEventListener('click', function () { (opts && opts.onClick) ? opts.onClick() : launch(app.pkg); });
    return b;
  }
  function renderApps() {
    var favFrag = document.createDocumentFragment();
    (state.favorites || []).forEach(function (pkg) {
      var app = byPkg(pkg);
      if (app) favFrag.appendChild(appTile(app, 'fav:' + pkg));
    });
    if (!sectionOn('apps')) {
      favFrag.appendChild(appTile({ pkg: '', label: 'Alle Apps', icon: iconData('grid') }, 'allapps', { onClick: toggleAllApps }));
    }
    favFrag.appendChild(appTile({ pkg: '', label: 'Einstellungen', icon: iconData('settings') }, 'settings', { onClick: function () { openSettings(); } }));
    replace($('favorites'), favFrag);

    var allFrag = document.createDocumentFragment();
    state.apps.forEach(function (app) {
      allFrag.appendChild(appTile(app, "app:" + app.pkg, { star: (state.favorites || []).indexOf(app.pkg) >= 0 }));
    });
    replace($('allApps'), allFrag);
  }
  // ------------------------------------------------------------ sections (order & visibility)
  function sectionOn(id) {
    for (var i = 0; i < state.sections.length; i++) if (state.sections[i].id === id) return state.sections[i].on;
    return true;
  }
  /** Puts the sections in the saved order and hides switched-off or empty ones. */
  function applySections() {
    var area = $('scrollArea');
    state.sections.forEach(function (s) {
      var sec = area.querySelector('[data-section="' + s.id + '"]');
      if (!sec) return;
      area.appendChild(sec);
      var on = s.on || (s.id === 'apps' && state.allAppsOpen);
      sec.hidden = !on || sec.dataset.empty === '1';
    });
  }
  function moveSection(id, dir) {
    var i = state.sections.map(function (s) { return s.id; }).indexOf(id);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= state.sections.length) return;
    var t = state.sections[i]; state.sections[i] = state.sections[j]; state.sections[j] = t;
    save('sections', state.sections);
    keepFocus(function () { applySections(); if (state.settingsOpen) renderSectionList(); });
  }
  function setSection(id, on) {
    state.sections.forEach(function (s) { if (s.id === id) s.on = on; });
    save('sections', state.sections);
    applySections();
    if (id === 'apps') keepFocus(renderApps);
    if (state.settingsOpen) keepFocus(renderSectionList);
  }
  function renderSectionList() {
    var frag = document.createDocumentFragment();
    state.sections.forEach(function (s, i) {
      var row = el('div', 'setting');
      var left = el('div');
      left.appendChild(el('div', 's-title', SECTION_NAMES[s.id]));
      left.appendChild(el('div', 'sub', s.on ? 'Sichtbar' : 'Ausgeblendet'));
      row.appendChild(left);
      var btns = el('div', 'btns');
      btns.appendChild(iconBtn('sec:' + s.id + ':up', 'moveUp', 'Nach oben', function () { moveSection(s.id, -1); }, i === 0));
      btns.appendChild(iconBtn('sec:' + s.id + ':down', 'moveDown', 'Nach unten', function () { moveSection(s.id, 1); }, i === state.sections.length - 1));
      var t = el('button', 'seg-btn focusable' + (s.on ? ' on' : ''), s.on ? 'An' : 'Aus');
      t.dataset.key = 'sec:' + s.id + ':toggle';
      t.addEventListener('click', function () { setSection(s.id, !s.on); });
      btns.appendChild(t);
      row.appendChild(btns);
      frag.appendChild(row);
    });
    replace($('sectionList'), frag);
  }
  function iconBtn(key, name, label, run, disabled) {
    var b = el('button', 'icon-btn focusable');
    b.dataset.key = key;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon(name);
    if (disabled) b.classList.add('disabled');
    b.addEventListener('click', function () { if (!disabled) run(); });
    return b;
  }
  function sectionOf(e) { var s = e && e.closest && e.closest('[data-section]'); return s ? s.dataset.section : null; }

  function toggleAllApps() {
    state.allAppsOpen = !state.allAppsOpen;
    applySections();
    if (state.allAppsOpen) {
      var first = document.querySelector('#allApps .focusable');
      if (first) focusEl(first);
    }
  }
  function renderContinue() {
    var app = state.lastApp && byPkg(state.lastApp);
    var art = $('continueArt');
    art.innerHTML = '';
    $('continue').dataset.pkg = app ? app.pkg : '';
    if (app) {
      $('continueEyebrow').textContent = 'Weiter mit';
      $('continueTitle').textContent = app.label;
      $('continueSub').textContent = 'Zuletzt geöffnet · OK drücken';
      art.appendChild(appImage(app));
    } else {
      $('continueEyebrow').textContent = 'Willkommen';
      $('continueTitle').textContent = 'Zuhause';
      $('continueSub').textContent = 'Wähle unten eine App';
    }
  }

  // ------------------------------------------------------------ status (filled by device modules)
  function renderStatus() {
    var parts = [];
    hooks.status.forEach(function (fn) { var s = fn(); if (s) parts.push(s); });
    var chips = document.createDocumentFragment();
    var online = navigator.onLine !== false;
    chips.appendChild(chip(online ? '' : 'off', online ? 'Online' : 'Offline'));
    parts.forEach(function (s) { if (s.chip) chips.appendChild(chip(s.chipDot || 'warm', s.chip)); });
    replace($('chips'), chips);

    var main = parts.filter(function (p) { return p.big; })[0];
    $('statusBig').textContent = main ? main.big : 'Bereit';
    $('statusSub').textContent = main ? main.sub : 'Noch keine Geräte verbunden';
    var actions = document.createDocumentFragment();
    (main && main.actions ? main.actions : [{ key: 'status:setup', label: 'Geräte verbinden', run: function () { openSettings('goveeKey'); } }])
      .forEach(function (a) {
        var b = el('button', 'btn focusable' + (a.primary ? ' primary' : ''), a.label);
        b.dataset.key = a.key;
        b.addEventListener('click', a.run);
        actions.appendChild(b);
      });
    keepFocus(function () { replace($('statusActions'), actions); });
    $('saverStatus').textContent = parts.map(function (s) { return s.saver; }).filter(Boolean).join(' · ');
  }
  function chip(dot, text) {
    var c = el('span', 'chip');
    c.appendChild(el('span', 'dot' + (dot ? ' ' + dot : '')));
    c.appendChild(document.createTextNode(text));
    return c;
  }

  // ------------------------------------------------------------ clock & screensaver
  var DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function tick() {
    var d = new Date();
    var t = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (t !== state.lastMinute) {                       // touch the DOM once a minute, not every second
      state.lastMinute = t;
      var date = DAYS[d.getDay()] + ', ' + d.getDate() + '. ' + MONTHS[d.getMonth()];
      $('time').textContent = t; $('saverTime').textContent = t;
      $('date').textContent = date; $('saverDate').textContent = date;
    }
    if (!state.saverOn && !state.settingsOpen && !state.sheetOpen && state.saverMinutes > 0 &&
        Date.now() - state.lastKey > state.saverMinutes * 60000) showSaver();
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function showSaver() { state.saverOn = true; $('saver').hidden = false; }
  function hideSaver() { state.saverOn = false; $('saver').hidden = true; state.lastKey = Date.now(); }

  // ------------------------------------------------------------ settings
  var PANE_OF = { updateBtn: 'system', goveeKey: 'light', goveeSave: 'light', sonosScan: 'music', mediaAccess: 'music', calLinks: 'calendar', glassSeg: 'general', fxSeg: 'general' };
  function openSettings(focusId, tab) {
    state.settingsOpen = true;
    $('settings').hidden = false;
    showTab(tab || PANE_OF[focusId] || state.tab || 'general');
    renderSettings();
    var target = (typeof focusId === 'string' && $(focusId)) || document.querySelector('.tab.on');
    if (target && target.classList.contains('seg')) target = target.querySelector('.focusable') || target;
    if (target) target.focus({ preventScroll: true });
  }
  function showTab(name) {
    state.tab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.pane'), function (p) { p.hidden = p.dataset.pane !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) { t.classList.toggle('on', t.dataset.tab === name); });
    $('settings').scrollTop = 0;
  }
  function renderSettings() {
    var on = native ? native.isOverrideServiceOn() : false;
    var paused = native ? native.isOverridePaused() : false;
    $('overrideState').textContent = !on ? 'Aus – unter Bedienungshilfen „Zuhause“ einschalten'
      : paused ? 'Pausiert – die Home-Taste zeigt den Amazon-Startbildschirm' : 'Aktiv – die Home-Taste führt hierher';
    $('pauseOverride').textContent = paused ? 'Fortsetzen' : 'Pausieren';
    $('pauseOverride').hidden = !on;
    $('version').textContent = 'Version ' + (native ? native.getVersion() : 'Browser-Vorschau');
    var last = native ? native.lastSeenWindow() : '';
    $('lastWindow').textContent = last ? 'Zuletzt erkannt: ' + last : '';
    renderSaverSeg();
    renderRoomSeg();
    renderSectionList();
    renderGlassSeg();
    renderFxSeg();
    renderMediaSetting();
    hooks.settings.forEach(function (fn) { fn(); });
  }
  function closeSettings() {
    state.settingsOpen = false;
    $('settings').hidden = true;
    focusEl(document.querySelector('[data-key="settings"]') || $('continue'));
  }
  function renderRoomSeg() {
    var frag = document.createDocumentFragment();
    ROOMS.forEach(function (name) {
      var b = el('button', 'seg-btn focusable' + (state.room === name ? ' on' : ''), name);
      b.dataset.key = 'room:' + name;
      b.addEventListener('click', function () {
        state.room = name; save('room', name);
        $('roomName').textContent = name;
        keepFocus(renderRoomSeg);
      });
      frag.appendChild(b);
    });
    replace($('roomSeg'), frag);
  }
  function renderSaverSeg() {
    var frag = document.createDocumentFragment();
    SAVER_OPTIONS.forEach(function (o) {
      var b = el('button', 'seg-btn focusable' + (state.saverMinutes === o[0] ? ' on' : ''), o[1]);
      b.dataset.key = 'saver:' + o[0];
      b.addEventListener('click', function () {
        state.saverMinutes = o[0]; save('saverMinutes', o[0]);
        keepFocus(renderSaverSeg);
      });
      frag.appendChild(b);
    });
    replace($('saverSeg'), frag);
  }

  // ------------------------------------------------------------ now playing (media sessions)
  function homeFirst() { return $('nowPlaying').hidden ? $('continue') : $('npToggle'); }
  function pollNowPlaying() {
    var np = null;
    if (native && native.hasMediaAccess()) {
      try { var raw = native.getNowPlaying(); np = raw ? JSON.parse(raw) : null; } catch (e) { np = null; }
    }
    if (np && !np.title) np = null;
    var was = state.nowPlaying;
    var same = was && np && was.pkg === np.pkg && was.title === np.title && was.artist === np.artist && was.playing === np.playing && was.art === np.art;
    if (same || (!was && !np)) return;
    state.nowPlaying = np;
    renderNowPlaying();
  }
  function renderNowPlaying() {
    var np = state.nowPlaying;
    var hadFocus = $('nowPlaying').contains(document.activeElement) || document.activeElement === $('continue');
    $('nowPlaying').hidden = !np;
    $('continue').hidden = !!np;
    if (np) {
      $('npEyebrow').textContent = (np.playing ? 'Läuft gerade · ' : 'Pausiert · ') + np.app;
      $('npTitle').textContent = np.title;
      $('npArtist').textContent = np.artist || '';
      $('npToggle').innerHTML = icon(np.playing ? 'pause' : 'play');
      $('npToggle').setAttribute('aria-label', np.playing ? 'Pause' : 'Abspielen');
      var art = $('npArt');
      art.textContent = '';
      var src = np.art || (byPkg(np.pkg) || {}).banner;
      if (src) { var img = document.createElement('img'); img.alt = ''; img.src = src; art.appendChild(img); }
    }
    if (hadFocus && (document.activeElement === document.body || document.activeElement.offsetParent === null)) homeFirst().focus({ preventScroll: true });
    renderAmbient();
  }
  function renderAmbient() {
    var img = $('ambient');
    var np = state.nowPlaying, last = state.lastApp && byPkg(state.lastApp);
    var src = state.liveGlass ? ((np && np.art) || (last && last.banner) || '') : '';
    if (!src) { img.hidden = true; img.removeAttribute('src'); return; }
    if (img.getAttribute('src') !== src) img.src = src;
    img.hidden = false;
  }
  function media(action) {
    if (!native) return toast('Nur auf dem Fire TV');
    if (!native.mediaAction(action)) return toast('Keine Wiedergabe gefunden');
    setTimeout(pollNowPlaying, 500);
  }
  function applyGlass() { document.body.classList.toggle('live-glass', !!state.liveGlass); renderAmbient(); }
  function renderGlassSeg() {
    var frag = document.createDocumentFragment();
    [[true, 'An'], [false, 'Aus']].forEach(function (o) {
      var b = el('button', 'seg-btn focusable' + (state.liveGlass === o[0] ? ' on' : ''), o[1]);
      b.dataset.key = 'glass:' + o[0];
      b.addEventListener('click', function () {
        state.liveGlass = o[0]; save('liveGlass', o[0]); applyGlass();
        keepFocus(renderGlassSeg);
      });
      frag.appendChild(b);
    });
    replace($('glassSeg'), frag);
  }
  function renderFxSeg() {
    var frag = document.createDocumentFragment();
    [[true, 'An'], [false, 'Aus']].forEach(function (o) {
      var b = el('button', 'seg-btn focusable' + (state.weatherFx === o[0] ? ' on' : ''), o[1]);
      b.dataset.key = 'fx:' + o[0];
      b.addEventListener('click', function () {
        state.weatherFx = o[0]; save('weatherFx', o[0]);
        hooks.fx.forEach(function (fn) { fn(); });
        keepFocus(renderFxSeg);
      });
      frag.appendChild(b);
    });
    replace($('fxSeg'), frag);
  }
  function renderMediaSetting() {
    var ok = native && native.hasMediaAccess();
    $('mediaState').textContent = ok ? 'Erlaubt – Titel und Cover erscheinen oben, wenn eine App sie meldet (z. B. Spotify, YouTube).'
      : 'Noch nicht erlaubt. Im nächsten Fenster „Zuhause“ einschalten. Fehlt der Eintrag dort, siehe README (ein ADB-Befehl).';
    $('mediaAccess').hidden = !!ok;
  }

  // ------------------------------------------------------------ options menu (☰)
  var optionsReturn = null;
  /** actions: [{label, icon, run, keepOpen}] */
  function options(title, actions) {
    optionsReturn = document.activeElement;
    state.optionsOpen = true;
    $('optionsTitle').textContent = title;
    var frag = document.createDocumentFragment();
    actions.forEach(function (a, i) {
      var b = el('button', 'option focusable');
      b.dataset.key = 'opt:' + i;
      b.innerHTML = icon(a.icon || 'info');
      b.appendChild(el('span', '', a.label));
      b.addEventListener('click', function () {
        if (!a.keepOpen) closeOptions(true);
        a.run();
      });
      frag.appendChild(b);
    });
    replace($('optionsList'), frag);
    $('options').hidden = false;
    var first = $('optionsList').querySelector('.focusable');
    if (first) first.focus({ preventScroll: true });
  }
  function closeOptions(silent) {
    state.optionsOpen = false;
    $('options').hidden = true;
    if (optionsReturn && document.body.contains(optionsReturn) && optionsReturn.offsetParent !== null) optionsReturn.focus({ preventScroll: true });
    else if (!silent) homeFirst().focus({ preventScroll: true });
  }
  function menuFor(a) {
    var key = a && a.dataset ? a.dataset.key || '' : '';
    var pkg = a && a.dataset ? a.dataset.pkg : '';
    var app = pkg && byPkg(pkg);
    if (key.indexOf('fav:') === 0) {
      return options(app ? app.label : 'Favorit', [
        { label: 'Öffnen', icon: 'open', run: function () { launch(pkg); } },
        { label: 'Nach links', icon: 'moveLeft', run: function () { moveFavorite(pkg, -1); } },
        { label: 'Nach rechts', icon: 'moveRight', run: function () { moveFavorite(pkg, 1); } },
        { label: 'Aus Favoriten entfernen', icon: 'starOff', run: function () { toggleFavorite(pkg); } }
      ]);
    }
    if (key.indexOf('app:') === 0) {
      var fav = state.favorites.indexOf(pkg) >= 0;
      return options(app ? app.label : 'App', [
        { label: 'Öffnen', icon: 'open', run: function () { launch(pkg); } },
        { label: fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen', icon: fav ? 'starOff' : 'star', run: function () { toggleFavorite(pkg); } }
      ]);
    }
    if (key.indexOf('light:') === 0 && key !== 'light:setup' && Z.openSheet) return Z.openSheet(key.slice(6));
    var sec = sectionOf(a);
    if (sec) {
      var extra = (hooks.cardOptions[sec] || function () { return []; })(a) || [];
      return options(SECTION_NAMES[sec], extra.concat([
        { label: 'Bereich nach oben', icon: 'moveUp', run: function () { moveSection(sec, -1); } },
        { label: 'Bereich nach unten', icon: 'moveDown', run: function () { moveSection(sec, 1); } },
        { label: 'Bereich ausblenden', icon: 'eyeOff', run: function () {
          setSection(sec, false);
          toast(SECTION_NAMES[sec] + ' ausgeblendet – unter Einstellungen → Karten wieder einblendbar');
          homeFirst().focus({ preventScroll: true });
        } },
        { label: 'Alle Einstellungen', icon: 'settings', run: function () { openSettings(null, 'cards'); } }
      ]));
    }
    openSettings();
  }

  // ------------------------------------------------------------ context-sensitive volume keys
  function volumeTarget(e) {
    if (state.sheetOpen) return 'light';
    if (!e || !e.closest) return null;
    if (e.closest('.light') && !e.closest('.setup')) return 'light';
    if (e.closest('.speaker')) return 'speaker';
    return null;
  }
  document.addEventListener('focusin', function () {
    if (native && native.setVolumeContext) native.setVolumeContext(!!volumeTarget(document.activeElement));
  });
  function volumeKey(dir) {
    var a = document.activeElement;
    for (var i = 0; i < hooks.volume.length; i++) if (hooks.volume[i](a, dir)) return true;
    return false;
  }

  // ------------------------------------------------------------ toast
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
  }

  // ------------------------------------------------------------ remote-control navigation
  function activeRoot() {
    return state.optionsOpen ? $('options') : state.sheetOpen ? $('sheet') : state.settingsOpen ? $('settings') : $('home');
  }
  function focusables() {
    return Array.prototype.filter.call(activeRoot().querySelectorAll('.focusable'), function (e) {
      return !e.hidden && e.offsetParent !== null;
    });
  }
  function move(dir) {
    var list = focusables();
    var cur = document.activeElement;
    if (list.indexOf(cur) < 0) { if (list[0]) focusEl(list[0]); return; }
    var a = cur.getBoundingClientRect();
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var horizontal = dir === 'left' || dir === 'right';
    // Sideways, stay on the same line if anything is there (e.g. buttons in a panel header).
    var sameLine = horizontal && list.some(function (e) {
      if (e === cur) return false;
      var r = e.getBoundingClientRect();
      return r.top < a.bottom && r.bottom > a.top && (dir === 'right' ? r.left > ax : r.right < ax);
    });
    var best = null, bestScore = Infinity;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e === cur) continue;
      var r = e.getBoundingClientRect();
      if (sameLine && !(r.top < a.bottom && r.bottom > a.top)) continue;
      var dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay, main, cross;
      // Only elements that lie beyond the current one's centre in that direction.
      if (dir === 'right') { if (r.left <= ax) continue; main = dx; cross = Math.abs(dy); }
      else if (dir === 'left') { if (r.right >= ax) continue; main = -dx; cross = Math.abs(dy); }
      else if (dir === 'down') { if (r.top <= ay) continue; main = dy; cross = Math.abs(dx); }
      else { if (r.bottom >= ay) continue; main = -dy; cross = Math.abs(dx); }
      var score = main + cross * ((dir === 'up' || dir === 'down') ? 1.2 : 3);
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best) focusEl(best);
  }
  function focusEl(e) {
    e.focus({ preventScroll: true });
    var strip = e.closest('.strip');
    if (strip) {                                        // keep the focused tile inside its row
      // The row runs to the screen edge; keep the focused tile inside the safe margin.
      var s = strip.getBoundingClientRect(), r = e.getBoundingClientRect();
      var pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
      var left = s.left + pad, right = s.right - pad;
      if (r.left < left) strip.scrollBy({ left: r.left - left, behavior: 'smooth' });
      else if (r.right > right) strip.scrollBy({ left: r.right - right, behavior: 'smooth' });
    }
    var area = $('scrollArea');
    if (area.contains(e)) {
      var row = e.closest('.row');
      var firstRow = Array.prototype.filter.call(area.children, function (c) { return !c.hidden; })[0];
      if (row && row === firstRow) area.scrollTo({ top: 0, behavior: 'smooth' });
      else (row || e).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (!$('home').contains(e)) {
      e.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  /** Re-render something while keeping the remote's position (by data-key). */
  function keepFocus(render, preferKey) {
    var a = document.activeElement;
    var key = preferKey || (a && a.dataset ? a.dataset.key : null);
    render();
    if (key) {
      var again = document.querySelector('[data-key="' + cssEscape(key) + '"]');
      if (again && again !== document.activeElement) again.focus({ preventScroll: true });
    }
  }
  function cssEscape(s) { return String(s).replace(/["\\]/g, '\\$&'); }

  var ARROWS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down' };
  document.addEventListener('keydown', function (e) {
    state.lastKey = Date.now();
    if (state.saverOn) { hideSaver(); e.preventDefault(); return; }
    var a = document.activeElement;
    var dir = ARROWS[e.key] || ARROWS[e.keyCode];
    var inInput = a && a.tagName === 'INPUT';
    if (dir) {
      if (inInput && (dir === 'left' || dir === 'right')) return;     // move the text cursor
      if (a && a.dataset && a.dataset.slider && (dir === 'left' || dir === 'right')) {
        e.preventDefault();
        a.dispatchEvent(new CustomEvent('slide', { detail: dir === 'right' ? 1 : -1 }));
        return;
      }
      e.preventDefault(); move(dir); return;
    }
    if (e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23) {
      if (inInput) return;                                            // opens the keyboard
      e.preventDefault();
      if (a && a.click) a.click();
      return;
    }
    if (e.key === 'ContextMenu' || e.keyCode === 93 || (!inInput && e.key === 'm')) { e.preventDefault(); window.tvKey('menu'); }
    if (e.key === 'Escape' || (!inInput && e.key === 'Backspace')) { e.preventDefault(); window.tvBack(); }
  });

  // Called from Android (MainActivity)
  window.tvBack = function () {
    state.lastKey = Date.now();
    if (state.saverOn) return hideSaver();
    if (state.optionsOpen) return closeOptions();
    if (state.sheetOpen) return Z.closeSheet && Z.closeSheet();
    if (state.settingsOpen) return closeSettings();
    if (state.allAppsOpen) {
      state.allAppsOpen = false; applySections();
      var t = document.querySelector('[data-key="allapps"]');
      if (t) return focusEl(t);
    }
    $('scrollArea').scrollTo({ top: 0, behavior: 'smooth' });
    homeFirst().focus({ preventScroll: true });
  };
  window.tvKey = function (name) {
    state.lastKey = Date.now();
    if (state.saverOn) return hideSaver();
    if (name === 'volup' || name === 'forward') return volumeKey(1);
    if (name === 'voldown' || name === 'rewind') return volumeKey(-1);
    if (name !== 'menu') return;
    if (state.optionsOpen) return closeOptions();
    if (state.sheetOpen) return Z.closeSheet && Z.closeSheet();
    if (state.settingsOpen) return closeSettings();
    menuFor(document.activeElement);
  };
  window.tvResume = function () {
    hideSaver();
    refreshApps();
    hooks.resume.forEach(function (fn) { fn(); });
    var a = document.activeElement;
    pollNowPlaying();
    if (!activeRoot().contains(a) || a === document.body) homeFirst().focus({ preventScroll: true });
  };
  window.tvPause = function () { hooks.pause.forEach(function (fn) { fn(); }); };

  // ------------------------------------------------------------ small DOM helpers
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function replace(parent, frag) { parent.textContent = ''; parent.appendChild(frag); }

  /** A Lucide icon as an image (for tiles that normally show app banners). */
  function iconData(name) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>');
  }

  function sampleApps() {
    return [['com.netflix.ninja', 'Netflix'], ['com.amazon.avod', 'Prime Video'], ['com.amazon.firetv.youtube', 'YouTube'],
      ['com.disney.disneyplus', 'Disney+'], ['com.spotify.tv.android', 'Spotify'], ['com.zdf.android.mediathek', 'ZDFmediathek'],
      ['de.ard.mediathek.tv', 'ARD Mediathek'], ['com.esaba.downloader', 'Downloader'], ['com.apple.atve.amazon.appletv', 'Apple TV'],
      ['tv.twitch.android.app', 'Twitch'], ['com.amazon.tv.music', 'Amazon Music']]
      .map(function (n) { return { pkg: n[0], label: n[1], banner: '', icon: '' }; });
  }

  // ------------------------------------------------------------ start
  function start() {
    $('continue').addEventListener('click', function () {
      var pkg = $('continue').dataset.pkg;
      if (pkg) launch(pkg);
      else { var f = document.querySelector('#favorites .focusable'); if (f) focusEl(f); }
    });
    $('openA11y').addEventListener('click', function () { native ? native.openAccessibilitySettings() : toast('Nur auf dem Fire TV'); });
    $('pauseOverride').addEventListener('click', function () {
      if (!native) return;
      native.setOverridePaused(!native.isOverridePaused());
      renderSettings();
    });
    $('openSystem').addEventListener('click', function () { native ? native.openSystemSettings() : toast('Nur auf dem Fire TV'); });
    $('closeSettings').addEventListener('click', closeSettings);
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.addEventListener('click', function () { showTab(t.dataset.tab); renderSettings(); });
      t.addEventListener('focus', function () { if (state.tab !== t.dataset.tab) { showTab(t.dataset.tab); renderSettings(); } });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-icon]'), function (e) { e.innerHTML = icon(e.dataset.icon); });
    $('options').addEventListener('click', function (e) { if (e.target === $('options')) closeOptions(); });
    $('mediaAccess').addEventListener('click', function () { native ? native.openMediaAccessSettings() : toast('Nur auf dem Fire TV'); });
    $('npPrev').addEventListener('click', function () { media('previous'); });
    $('npToggle').addEventListener('click', function () { media('toggle'); });
    $('npNext').addEventListener('click', function () { media('next'); });
    $('npOpen').addEventListener('click', function () { if (state.nowPlaying) launch(state.nowPlaying.pkg); });
    window.addEventListener('online', renderStatus);
    window.addEventListener('offline', renderStatus);

    $('roomName').textContent = state.room;
    applySections();
    applyGlass();
    renderApps();
    renderContinue();
    renderStatus();
    refreshApps();
    hooks.resume.forEach(function (fn) { fn(); });
    tick();
    setInterval(tick, 5000);
    pollNowPlaying();
    setInterval(pollNowPlaying, 4000);
    setTimeout(function () { homeFirst().focus({ preventScroll: true }); }, 30);
  }

  return {
    start: start, http: http, load: load, save: save, toast: toast, hooks: hooks, state: state,
    el: el, replace: replace, keepFocus: keepFocus, focusEl: focusEl, renderStatus: renderStatus,
    openSettings: openSettings, isNative: !!native, $: $, nativeAsync: nativeAsync,
    options: options, applySections: applySections, sectionOn: sectionOn
  };
})();
