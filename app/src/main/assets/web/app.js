/* TV2K launcher – core: native bridge, storage, apps, shell & pages, widget grid, navigation,
 * settings, screensaver. Runs inside the Android WebView (window.Android = native bridge) and, for
 * development, in a normal browser with sample data. Device modules (govee.js …) plug in through Z.hooks. */
var Z = (function () {
  'use strict';

  var native = window.Android || null;
  var $ = function (id) { return document.getElementById(id); };

  // Apps pinned by default if installed (package names on Fire TV).
  var DEFAULT_FAVORITES = ['com.netflix.ninja', 'com.amazon.avod', 'com.amazon.firetv.youtube', 'com.disney.disneyplus', 'com.spotify.tv.android'];
  var SAVER_OPTIONS = [[0, 'Aus'], [2, '2 Min'], [5, '5 Min'], [10, '10 Min']];
  var ROOMS = ['Wohnzimmer', 'Schlafzimmer', 'Küche', 'Bad'];
  var SIZE_NAMES = { S: 'Klein', M: 'Mittel', L: 'Groß' };
  /** Start-page widgets: sizes in grid cells (12 columns × rows of 7.2rem). */
  var WIDGETS = {
    playing: { name: 'Läuft gerade', icon: 'play', sizes: { S: [3, 1], M: [4, 2], L: [6, 2] } },
    weather: { name: 'Wetter', icon: 'cloudSun', sizes: { S: [3, 1], M: [3, 2], L: [3, 4] } },
    calendar: { name: 'Kalender', icon: 'calendar', sizes: { S: [3, 1], M: [3, 2], L: [5, 2] } },
    plan: { name: 'Wohnung', icon: 'plan', sizes: { S: [3, 2], M: [5, 3], L: [7, 4] }, def: 'M' },
    lights: { name: 'Licht', icon: 'bulb', sizes: { S: [6, 1], M: [12, 1] }, fit: ['lights', '.light'] },
    news: { name: 'Nachrichten', icon: 'newspaper', sizes: { S: [4, 1], M: [6, 1], L: [4, 4] } },
    favorites: { name: 'Favoriten', icon: 'star', sizes: { S: [6, 1], M: [12, 1] }, fit: ['favorites', '.app'] },
    music: { name: 'Musik', icon: 'speaker', sizes: { S: [6, 1], M: [12, 1] }, fit: ['speakersWrap', '.speaker, .renderer'] },
    album: { name: 'Album', icon: 'image', sizes: { S: [3, 2], M: [4, 2], L: [6, 3] }, def: 'M' },
    sleep: { name: 'Sleep-Timer', icon: 'moon', sizes: { S: [2, 1], M: [3, 1] }, def: 'S', flat: true },
    timer: { name: 'Timer', icon: 'timer', sizes: { S: [2, 1], M: [3, 1] }, def: 'S', flat: true },
    dim: { name: 'Dunkler', icon: 'moon', sizes: { S: [2, 1], M: [3, 1] }, def: 'S', flat: true },
    saver: { name: 'Bildschirmschoner', icon: 'monitor', sizes: { S: [2, 1], M: [3, 1] }, def: 'S', flat: true },
    nextbg: { name: 'Nächstes Bild', icon: 'image', sizes: { S: [2, 1], M: [3, 1] }, def: 'S', flat: true },
    xbox: { name: 'Xbox', icon: 'gamepad', sizes: { S: [3, 1], M: [4, 2], L: [5, 2] }, def: 'M' },
    robot: { name: 'Saugroboter', icon: 'vacuum', sizes: { S: [3, 1], M: [4, 2] }, def: 'S' },
    purifier: { name: 'Luftreiniger', icon: 'wind', sizes: { S: [3, 1], M: [4, 2] }, def: 'S' },          // v47 (devcards.js)
    heating: { name: 'Heizung', icon: 'thermometer', sizes: { S: [3, 1], M: [4, 2] }, def: 'S' }          // v47 (devcards.js)
  };
  var DEFAULT_WIDGETS = ['playing', 'weather', 'calendar', 'plan', 'lights', 'news', 'sleep', 'timer', 'dim', 'saver', 'nextbg', 'album', 'favorites', 'music', 'xbox', 'robot', 'heating', 'purifier'];
  var SURFACES = [['solid', 'Deckend'], ['glass', 'Glas']];
  // v35.3: card colours – [id, name, top colour, bottom colour]; glass and solid both use them
  var TINTS = [['night', 'Nacht', [44, 48, 80], [24, 27, 46]], ['graphite', 'Graphit', [58, 60, 66], [28, 29, 33]],
    ['beige', 'Beige', [130, 114, 92], [80, 68, 54]], ['sepia', 'Sepia', [106, 80, 54], [60, 43, 29]],
    ['mocha', 'Mokka', [86, 64, 50], [46, 34, 27]], ['sage', 'Salbei', [72, 90, 76], [38, 50, 42]],
    ['petrol', 'Petrol', [34, 76, 88], [16, 42, 50]], ['bordeaux', 'Bordeaux', [94, 40, 54], [50, 20, 30]],
    ['lavender', 'Lavendel', [84, 72, 114], [44, 38, 64]]];
  function tintOf(id) { for (var i = 0; i < TINTS.length; i++) if (TINTS[i][0] === id) return TINTS[i]; return TINTS[0]; }   // v29: no live blur any more – "Milchglas" became "Glas"

  var hooks = { resume: [], pause: [], status: [], settings: [], volume: [], cardOptions: {}, fx: [], saver: [], page: [], menu: [] };
  var state = {
    apps: [], appsSignature: '',
    favorites: load('favorites', null),
    lastApp: load('lastApp', null),
    saverMinutes: load('saverMinutes', 5),
    room: load('room', 'Wohnzimmer'),
    weatherFx: load('weatherFx', true),
    surface: load('surface', 'glass') === 'solid' ? 'solid' : 'glass',
    favStyle: load('favStyle', 'dock'),          // dock (icons, bottom) | left | right (vertical dock) | banner
    hiddenApps: load('hiddenApps', []), showHidden: false,
    glass: load('glass', 50),                   // how see-through the glass cards are, 0–100 %
    tint: load('cardTint', 'night'),            // v35.3: card colour (TINTS)
    perf: load('perfMode', 'auto'),             // v37.1: effects – auto (by the device), full, lite
    overlay: null, overlayClose: null,
    widgets: loadWidgets(),
    empty: {},
    page: 'start', lastPage: 'start', tab: 'general',
    moving: null,
    optionsOpen: false, settingsOpen: false, sheetOpen: false,
    nowPlaying: null,
    lastKey: Date.now(), saverOn: false, lastMinute: ''
  };

  /** [{id, on, size}] in display order; new widgets are appended. */
  function loadWidgets() {
    var saved = load('widgets', null);
    var list = (saved || []).filter(function (w) { return WIDGETS[w.id]; });
    if (!saved) {                                           // carry over "Heute aus" from version 6
      var old = load('sections', []) || [];
      var todayOff = old.some(function (s) { return s.id === 'today' && !s.on; });
      DEFAULT_WIDGETS.forEach(function (id) { list.push({ id: id, on: !(todayOff && (id === 'weather' || id === 'calendar')), size: WIDGETS[id].def || 'M' }); });
    }
    DEFAULT_WIDGETS.forEach(function (id) { if (!list.some(function (w) { return w.id === id; })) list.push({ id: id, on: true, size: WIDGETS[id].def || 'M' }); });
    list.forEach(function (w) { if (!WIDGETS[w.id].sizes[w.size]) w.size = 'M'; });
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
  /** Dock style: just the app's icon (falls back to its banner), the name appears above when selected. */
  function dockIcon(app, key) {
    var b = el('button', 'app dock-app focusable');
    b.dataset.key = key;
    b.dataset.pkg = app.pkg;
    b.setAttribute('aria-label', app.label);
    var ic = el('span', 'dock-ic');
    if (app.icon) { var img = document.createElement('img'); img.src = app.icon; img.alt = ''; ic.appendChild(img); }
    else if (app.banner) { ic.classList.add('from-banner'); ic.style.backgroundImage = 'url("' + app.banner + '")'; }
    else ic.appendChild(el('span', 'letter', (app.label || '?').charAt(0)));
    b.appendChild(ic);
    b.appendChild(el('span', 'dock-name', app.label));
    b.addEventListener('click', function () { launch(app.pkg); });
    return b;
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
    b.addEventListener('click', function () { launch(app.pkg); });
    return b;
  }
  function isSideDock() { return state.favStyle === 'left' || state.favStyle === 'right'; }
  /** Bottom dock / banner live in the start grid; the side dock stays put at the screen edge on every page. */
  function placeFavorites() {
    var side = isSideDock(), box = $('favorites'), dock = $('sideDock');
    if (side && box.parentNode !== dock) dock.appendChild(box);
    if (!side && box.parentNode !== $('favWidget')) $('favWidget').appendChild(box);
    dock.className = 'side-dock' + (side ? ' at-' + state.favStyle : '');
    var away = state.page !== 'start';                                       // v50.8: the side dock only on Start – on the other pages the remote goes straight to their content
    dock.hidden = !side || away;
    document.body.classList.toggle('dock-left', side && !away && state.favStyle === 'left');
    document.body.classList.toggle('dock-right', side && !away && state.favStyle === 'right');
  }
  /** Side dock: open shows every app under the favourites (a thin line between); closing returns to the favourites. */
  function toggleDock(open) {
    if (open && !state.dockOpen) closedBox = $('favorites').getBoundingClientRect();   // the dock as it is now
    state.dockOpen = open;
    keepFocus(renderApps, 'fav:more');
  }
  document.addEventListener('focusin', function (e) {
    if (state.dockOpen && !$('favorites').contains(e.target)) toggleDock(false);
  });
  /** The blur at the bottom of an open dock disappears once the last row is in view. */
  $('favorites').addEventListener('scroll', fadeEnd, { passive: true });
  function fadeEnd() {
    var f = $('favorites'), end = f.scrollTop + f.clientHeight >= f.scrollHeight - 4;
    f.parentNode.classList.toggle('at-end', end);
  }
  /** The open dock keeps its width and place; it grows from its edge towards the free side of the screen. */
  var closedBox = null;
  function placePanel(fw) {
    var r = closedBox || $('favorites').getBoundingClientRect(), vh = window.innerHeight, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    var want = Math.min(28 * rem, vh * .6), top = 6.4 * rem, margin = 1.2 * rem, up = r.top + r.height / 2 > vh / 2, pt, pb, ph;
    if (up) { pb = Math.max(vh - r.bottom, margin); ph = Math.min(want, vh - pb - top); pt = vh - pb - ph; }
    else { pt = Math.max(r.top, top); ph = Math.min(want, vh - pt - margin); pb = vh - pt - ph; }
    fw.classList.toggle('grow-down', !up);
    [['--pt', pt], ['--pb', pb], ['--ph', ph], ['--pl', r.left], ['--pw', r.width]].forEach(function (v) { fw.style.setProperty(v[0], v[1] + 'px'); });
  }
  /** Name of the selected app while the dock is open, floating beside it like the closed dock's label. */
  var floatName = null;
  function showFloat(e) {
    if (!floatName) { floatName = el('span', 'dock-name dock-float'); document.body.appendChild(floatName); }
    var nm = e && state.dockOpen && $('favorites').contains(e) && e.querySelector('.dock-name');
    if (!nm) { floatName.hidden = true; return; }
    floatName.textContent = nm.textContent; floatName.hidden = false;
    var r = e.getBoundingClientRect(), f = floatName.getBoundingClientRect(), gap = 12, x, y;
    if (state.favStyle === 'right') { x = r.left - f.width - gap; y = r.top + r.height / 2 - f.height / 2; }
    else if (state.favStyle === 'left') { x = r.right + gap; y = r.top + r.height / 2 - f.height / 2; }
    else { x = r.left + r.width / 2 - f.width / 2; y = r.top - f.height - gap; }
    floatName.style.left = Math.max(8, x) + 'px'; floatName.style.top = Math.max(8, y) + 'px';
  }
  document.addEventListener('focusin', function (e) { showFloat(e.target); setTimeout(function () { showFloat(document.activeElement); }, 260); });
  $('favorites').addEventListener('scroll', function () { showFloat(document.activeElement); }, { passive: true });
  function renderApps() {
    var favFrag = document.createDocumentFragment();
    var side = isSideDock(), dock = state.favStyle !== 'banner';
    placeFavorites();
    (state.favorites || []).forEach(function (pkg) {
      var app = byPkg(pkg);
      if (app) favFrag.appendChild(dock ? dockIcon(app, 'fav:' + pkg) : appTile(app, 'fav:' + pkg));
    });
    var more = el('button', 'app more focusable' + (dock ? ' dock-app' : ''));   // "all apps" at the end
    more.dataset.key = 'fav:more';
    more.setAttribute('aria-label', 'Alle Apps');
    more.innerHTML = dock ? '<span class="dock-ic glyph">' + icon('grid') + '</span><span class="dock-name">Alle Apps</span>' : '<span class="tile">' + icon('grid') + '</span>';
    $('favWidget').classList.toggle('dock', dock && !side);
    // "all apps" opens the favourites' own container – it grows and lists every app under the favourites
    var open = !!state.dockOpen;
    if (dock) more.innerHTML = '<span class="dock-ic glyph">' + icon(open ? 'close' : 'grid') + '</span><span class="dock-name">' + (open ? 'Weniger' : 'Alle Apps') + '</span>';
    else more.innerHTML = '<span class="tile">' + icon(open ? 'close' : 'grid') + '</span><span class="name">' + (open ? 'Weniger' : 'Alle Apps') + '</span>';
    more.addEventListener('click', function () { toggleDock(!state.dockOpen); });
    favFrag.appendChild(more);
    if (Z.hisense && Z.hisense.status().cert) {                                // Xbox: switches the Hisense to its input (game sound on the soundbar)
      var xb = el('button', 'app xbox-tile focusable' + (dock ? ' dock-app' : ''));
      xb.dataset.key = 'fav:xbox';
      xb.setAttribute('aria-label', 'Xbox');
      var xic = Z.xbox && Z.xbox.appIcon() ? '<img alt="" src="' + Z.xbox.appIcon().replace(/"/g, '&quot;') + '">' : icon('gamepad');   // the Xbox app's own icon, if installed
      xb.innerHTML = dock ? '<span class="dock-ic' + (Z.xbox && Z.xbox.appIcon() ? '' : ' glyph') + '">' + xic + '</span><span class="dock-name">Xbox</span>'
        : '<span class="tile">' + xic + '</span><span class="name">Xbox</span>';
      xb.addEventListener('click', function () { if (Z.xbox) Z.xbox.play(); else Z.hisense.xbox(); });   // v50.4: Z.xbox knows which TV it is at
      favFrag.appendChild(xb);
    }
    var guest = window.guestWifi && window.guestWifi.ready();               // guest Wi-Fi: last tile of the dock, OK shows the code
    if (guest) {
      var gw = el('button', 'app guest-wifi focusable' + (dock ? ' dock-app' : ''));
      gw.dataset.key = 'fav:wifi';
      gw.setAttribute('aria-label', 'WLAN für Gäste');
      var gq = '<span class="gw-qr">' + window.guestWifi.qr() + '</span>';          // selected: the wifi sign turns into the code itself
      gw.innerHTML = dock ? '<span class="dock-ic glyph"><span class="gw-ic">' + icon('wifi') + '</span>' + gq + '</span><span class="dock-name">WLAN für Gäste</span>'
        : '<span class="tile"><span class="gw-ic">' + icon('wifi') + '</span>' + gq + '</span><span class="name">WLAN für Gäste</span>';
      gw.addEventListener('click', function () { window.guestWifi.show(); });
      favFrag.appendChild(gw);
    }
    if (open) {
      favFrag.appendChild(el('i', 'dock-sep'));
      state.apps.forEach(function (app) {
        if ((state.favorites || []).indexOf(app.pkg) >= 0 || state.hiddenApps.indexOf(app.pkg) >= 0) return;
        favFrag.appendChild(dock ? dockIcon(app, 'dock:' + app.pkg) : appTile(app, 'dock:' + app.pkg));
      });
    }
    $('sideDock').classList.toggle('open', side && open);
    document.body.classList.toggle('dock-open', open);
    var fw = $('favWidget');
    fw.classList.toggle('open', !side && open);
    fw.classList.toggle('banner', !dock);
    if (!side && open) placePanel(fw);
    var shown = (state.favorites || []).filter(byPkg).length + 1 + (guest ? 1 : 0);   // icons keep the size of the closed dock
    $('favorites').style.setProperty('--n', shown);
    $('favorites').style.setProperty('--cols', shown);
    replace($('favorites'), favFrag);
    $('favorites').scrollTop = 0;
    fadeEnd();

    var allFrag = document.createDocumentFragment();
    state.apps.forEach(function (app) {
      var hidden = state.hiddenApps.indexOf(app.pkg) >= 0;
      if (hidden && !state.showHidden) return;
      var t = appTile(app, 'app:' + app.pkg, { star: (state.favorites || []).indexOf(app.pkg) >= 0 });
      if (hidden) t.classList.add('hidden-app');
      allFrag.appendChild(t);
    });
    if ($('appsHidden')) {
      $('appsHidden').hidden = !state.hiddenApps.length;
      $('appsHidden').textContent = state.showHidden ? 'Ausgeblendete verstecken' : 'Ausgeblendete zeigen (' + state.hiddenApps.length + ')';
    }
    replace($('allApps'), allFrag);
  }

  // ------------------------------------------------------------ shell & pages
  var SLOTS = { licht: [['lights', 'slotLicht', 'lightsWidget']], musik: [['speakersWrap', 'slotMusik', 'musicWidget']] };   // v37.6: speakers on the Ton page
  /** Shows a page. Lights and speakers are rendered once and move between the Start widget and their page. */
  function showPage(name, focusFirst) {
    if (state.moving) endMove();
    var prev = state.page;
    if (name !== prev) {
      (SLOTS[prev] || []).forEach(function (s) { $(s[2]).appendChild($(s[0])); });
      (SLOTS[name] || []).forEach(function (s) { $(s[1]).appendChild($(s[0])); });
      if (name === 'settings') state.lastPage = prev;
      state.page = name;
      state.settingsOpen = name === 'settings';
      Array.prototype.forEach.call(document.querySelectorAll('.page'), function (p) { p.hidden = p.dataset.page !== name; });
      Array.prototype.forEach.call(document.querySelectorAll('.nav-btn, .nav-icon'), function (b) {
        b.classList.toggle('on', b.dataset.page === name);
      });
      if (window.Z && Z.floorplan) Z.floorplan.page(name);
      var page = document.querySelector('.page[data-page="' + name + '"]');
      if (page && page.scrollTop) page.scrollTop = 0;
      if (name === 'settings') { showTab(state.tab); renderSettings(); }
      if (name === 'start') layoutWidgets();
      placeFavorites();
      hooks.page.forEach(function (fn) { fn(name); });
    }
    if (focusFirst) {
      var item = name === 'licht' && navBtn('licht');                     // Wohnung: no device chosen yet – the focus waits in the menu
      var first = name === 'start' ? homeFirst() : item && visible(item) ? item : firstIn(document.querySelector('.page[data-page="' + name + '"]'));
      if (first) focusEl(first);
    }
  }
  function firstIn(root) {
    var list = Array.prototype.filter.call(root.querySelectorAll('.focusable'), visible);
    list.sort(function (a, b) { var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return (ra.top - rb.top) || (ra.left - rb.left); });
    return list[0] || null;
  }
  function homeFirst() { return firstIn($('pageStart')) || navBtn('start'); }
  function navBtn(page) { return document.querySelector('[data-key="nav:' + page + '"]'); }

  // ------------------------------------------------------------ widgets (Start page grid)
  function widgetEl(id) { return $('widgets').querySelector('[data-w="' + id + '"]'); }
  function widgetOf(e) { var w = e && e.closest && e.closest('.w'); return w && $('widgets').contains(w) ? w.dataset.w : null; }
  function wstate(id) { for (var i = 0; i < state.widgets.length; i++) if (state.widgets[i].id === id) return state.widgets[i]; return null; }
  function setWidgetEmpty(id, empty) {
    if (!!state.empty[id] === !!empty) return;
    state.empty[id] = !!empty;
    applyWidgets();
  }
  /** Order, size and visibility of every widget, then a gap-free layout. */
  function applyWidgets() {
    state.widgets.forEach(function (w, i) {
      var e = widgetEl(w.id);
      if (!e) return;
      e.style.order = i;
      var resized = e.dataset.size !== w.size;
      e.dataset.size = w.size;
      e.hidden = !w.on || !!state.empty[w.id] || (w.id === 'favorites' && isSideDock());
      if (resized) e.dispatchEvent(new CustomEvent('wresize'));
    });
    layoutWidgets();
  }
  /** Rows a strip of light switches, favourites or speakers needs at a width of w grid columns. */
  var TILE_MIN = { lights: 12.4, favorites: 12.4, music: 36 };
  function stripRows(id, w) {
    if (id === 'favorites' && state.favStyle !== 'banner') return 1;
    var fit = WIDGETS[id].fit, box = $(fit[0]);
    if (!box) return 1;
    var n = 0;
    Array.prototype.forEach.call(box.querySelectorAll(fit[1]), function (t) { n += t.classList.contains('setup') ? 2 : 1; });
    var rem = window.innerWidth / 96, gap = 1.2 * rem, grid = $('widgets').clientWidth || window.innerWidth * .9;
    var col = (grid - 11 * gap) / 12, width = col * w + gap * (w - 1);
    var cols = Math.max(1, Math.floor((width + gap) / (TILE_MIN[id] * rem + gap)));
    return Math.max(1, Math.ceil(n / cols));
  }
  /**
   * Places the widgets on the 12-column grid ourselves (instead of CSS auto-flow), then lets neighbours
   * grow into every hole, so the start page never has empty patches. Strips (lights, favourites,
   * speakers) keep their size and get exactly as many rows as their tiles need. If a hole is left
   * next to a half-width strip, the strips are tried at full width instead.
   */
  function layoutWidgets() {
    if (state.page !== 'start') { layoutDirty = true; return; }
    layoutDirty = false;
    var visibleList = [];
    state.widgets.forEach(function (w) {
      var e = widgetEl(w.id);
      if (e && !e.hidden) visibleList.push(w);
    });
    // Try the chosen order, and the same order with the small one-row cards last (they then fill the gaps
    // the big ones leave); also with the strips at full width. The arrangement with the fewest gaps and the
    // least stretching wins.
    var small = function (w) { var sz = WIDGETS[w.id].sizes[w.size] || WIDGETS[w.id].sizes.M; return !WIDGETS[w.id].fit && sz[1] === 1 && sz[0] <= 3; };
    var orders = [visibleList, visibleList.filter(function (w) { return !small(w); }).concat(visibleList.filter(small))];
    var best = null;
    orders.forEach(function (list, oi) {
      [false, true].forEach(function (full) {
        var r = pack(list, full, oi === 1);
        r.score = r.holes * 100 + r.stretch;
        if (!best || r.score < best.score) best = r;
      });
    });
    best.items.forEach(function (it) {
      var c = (it.x + 1) + ' / span ' + it.w, r = (it.y + 1) + ' / span ' + it.h;
      if (it.e.style.gridColumn !== c) it.e.style.gridColumn = c;
      if (it.e.style.gridRow !== r) it.e.style.gridRow = r;
      if (it.e.dataset.cols !== String(it.w) || it.e.dataset.rows !== String(it.h)) {
        it.e.dataset.cols = it.w; it.e.dataset.rows = it.h;
        it.e.dispatchEvent(new CustomEvent('wresize'));
      }
    });
  }
  function pack(list, stripsFull, bestFit) {
    var COLS = 12, grid = [], items = [];
    list.forEach(function (w) {
      var def = WIDGETS[w.id], span = def.sizes[w.size] || def.sizes.M;
      var width = Math.min(COLS, def.fit && stripsFull ? COLS : span[0]);
      items.push({ id: w.id, e: widgetEl(w.id), w: width, h: def.fit ? stripRows(w.id, width) : span[1], fixed: !!def.fit, flat: !!def.flat, x: 0, y: 0, w0: width, h0: def.fit ? 0 : span[1] });
      items[items.length - 1].a0 = items[items.length - 1].w * items[items.length - 1].h;
    });
    function at(y, x) { return grid[y] ? grid[y][x] : null; }
    function free(y, x, w, h) { for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++) if (at(j, i)) return false; return true; }
    function rebuild() {                                                // false if two widgets would overlap
      grid = [];
      for (var k = 0; k < items.length; k++) {
        var it = items[k];
        if (it.x < 0 || it.x + it.w > COLS || it.y < 0 || it.y + it.h > bottom) return false;
        for (var y = it.y; y < it.y + it.h; y++) { grid[y] = grid[y] || []; for (var x = it.x; x < it.x + it.w; x++) { if (grid[y][x]) return false; grid[y][x] = it; } }
      }
      return true;
    }
    var bottom = 1e6;
    function place(it, x, y) { it.x = x; it.y = y; for (var j = y; j < y + it.h; j++) { grid[j] = grid[j] || []; for (var i = x; i < x + it.w; i++) grid[j][i] = it; } }
    function contact(x, y, w, h) {                                      // how snugly a spot is surrounded (grid edges count)
      var n = 0, i;
      for (i = x; i < x + w; i++) { n += y === 0 || at(y - 1, i) ? 1 : 0; n += at(y + h, i) ? 1 : 0; }
      for (i = y; i < y + h; i++) { n += x === 0 || at(i, x - 1) ? 1 : 0; n += x + w === COLS || at(i, x + w) ? 1 : 0; }
      return n;
    }
    items.forEach(function (it) {
      var smallOne = bestFit && !it.fixed && it.h === 1 && it.w <= 3;
      if (smallOne) {                                                   // small cards: the snuggest gap among the rows so far
        var used = 0, best = null;
        for (var k = 0; k < grid.length; k++) if (grid[k] && grid[k].some(Boolean)) used = k + 1;
        for (var yy = 0; yy < used; yy++) for (var xx = 0; xx + it.w <= COLS; xx++) {
          if (!free(yy, xx, it.w, it.h)) continue;
          var c = contact(xx, yy, it.w, it.h);
          if (!best || c > best[2]) best = [xx, yy, c];
        }
        if (best) { place(it, best[0], best[1]); return; }
      }
      for (var y = 0; ; y++) for (var x = 0; x + it.w <= COLS; x++) if (free(y, x, it.w, it.h)) { place(it, x, y); return; }   // dense, reading order
    });
    bottom = items.reduce(function (m, it) { return Math.max(m, it.y + it.h); }, 0);
    function attempt(change) {                                          // apply, keep only if nothing overlaps
      var saved = items.map(function (it) { return [it.x, it.y, it.w, it.h]; });
      change();
      if (rebuild()) return true;
      items.forEach(function (it, k) { it.x = saved[k][0]; it.y = saved[k][1]; it.w = saved[k][2]; it.h = saved[k][3]; });
      rebuild();
      return false;
    }
    /** Hole in a row: the narrowest card of that row grows by one column, the ones between slide over. */
    function growRow(y, x) {
      for (var dir = -1; dir <= 1; dir += 2) {
        var chain = [], cx = x + dir, it;
        while ((it = at(y, cx))) { chain.push(it); cx = dir < 0 ? it.x - 1 : it.x + it.w; }
        var order = chain.map(function (c, k) { return k; }).filter(function (k) { return !chain[k].fixed && chain[k].w < chain[k].w0 * 2; })   // at most twice as wide
          .sort(function (p, q) { return (chain[p].w - chain[q].w) || (p - q); });
        for (var o = 0; o < order.length; o++) {
          var k = order[o];
          if (attempt(function () {
            for (var m = 0; m < k; m++) chain[m].x -= dir;               // the ones nearer the hole slide into it
            chain[k].w++;
            if (dir > 0) chain[k].x--;
          })) return true;
        }
      }
      return false;
    }
    function growCol(y, x) {                                            // otherwise the card above or below gets taller
      var u = at(y - 1, x), d = at(y + 1, x);
      if (u && !u.fixed && (!u.flat || allowFlat) && u.h < u.h0 + 2 && attempt(function () { u.h++; })) return true;
      if (d && !d.fixed && (!d.flat || allowFlat) && d.h < d.h0 + 2 && attempt(function () { d.y--; d.h++; })) return true;
      return false;
    }
    rebuild();
    var allowFlat = false;                                              // small one-row cards grow taller only as a last resort
    for (var pass = 0; pass < 2; pass++) {
      for (var guard = 0, grew = true; grew && guard < 300; guard++) {
        grew = false;
        for (var y = 0; y < bottom && !grew; y++) for (var x = 0; x < COLS && !grew; x++) {
          if (!at(y, x)) grew = growRow(y, x) || growCol(y, x);
        }
      }
      allowFlat = true;
    }
    var holes = 0, stretch = 0;
    for (var hy = 0; hy < bottom; hy++) for (var hx = 0; hx < COLS; hx++) if (!at(hy, hx)) holes++;
    items.forEach(function (it) { stretch += it.w * it.h - it.a0; });
    return { items: items, holes: holes, stretch: stretch };
  }
  var layoutDirty = false;
  function fitWidgets() { if (state.page === 'start') layoutWidgets(); }
  var fitQueued = false;
  function queueFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(function () { fitQueued = false; fitWidgets(); });
  }
  if (window.MutationObserver) {
    var mo = new MutationObserver(queueFit);
    ['lights', 'favorites', 'speakers', 'renderers'].forEach(function (id) { if ($(id)) mo.observe($(id), { childList: true }); });
  }
  window.addEventListener('resize', queueFit);
  function saveWidgets() { save('widgets', state.widgets); if (state.settingsOpen && !gridMoving) keepFocus(renderWidgetList); }
  function setWidget(id, change) {
    var w = wstate(id);
    if (!w) return;
    flip(function () { change(w); applyWidgets(); });
    saveWidgets();
  }
  /** FLIP: the other widgets glide to their new places instead of jumping (transform only). */
  function flip(change) {
    var els = Array.prototype.slice.call($('widgets').children);
    var before = els.map(function (e) { return e.getBoundingClientRect(); });
    change();
    els.forEach(function (e, i) {
      var a = before[i], b = e.getBoundingClientRect();
      var dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) return;
      e.style.transition = 'none';
      e.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    });
    requestAnimationFrame(function () {
      els.forEach(function (e) {
        if (!e.style.transform) return;
        e.style.transition = 'transform .3s cubic-bezier(.2,.8,.2,1)';
        e.style.transform = '';
      });
    });
  }

  // Move mode: the widget lifts, the arrows place it, the others make room.
  function startMove(id) {
    if (state.page !== 'start') showPage('start');
    state.moving = id;
    widgetEl(id).classList.add('moving');
    $('widgets').classList.add('arranging');
    $('moveHint').hidden = false;
    var inside = widgetEl(id).querySelector('.focusable') || widgetEl(id);
    if (!widgetEl(id).contains(document.activeElement)) inside.focus({ preventScroll: true });
  }
  function endMove() {
    if (!state.moving) return;
    var e = widgetEl(state.moving);
    if (e) e.classList.remove('moving');
    $('widgets').classList.remove('arranging');
    $('moveHint').hidden = true;
    state.moving = null;
    saveWidgets();
  }
  function moveWidget(dir) {
    var id = state.moving;
    var vis = state.widgets.filter(function (w) { return !widgetEl(w.id).hidden; });
    var vi = vis.map(function (w) { return w.id; }).indexOf(id);
    var target = null;
    if (dir === 'left') target = vis[vi - 1];
    else if (dir === 'right') target = vis[vi + 1];
    else {                                                 // up/down: the nearest widget above/below
      var a = widgetEl(id).getBoundingClientRect(), ax = a.left + a.width / 2, best = Infinity;
      vis.forEach(function (w) {
        if (w.id === id) return;
        var r = widgetEl(w.id).getBoundingClientRect();
        var ok = dir === 'up' ? r.bottom <= a.top + 4 : r.top >= a.bottom - 4;
        if (!ok) return;
        var d = Math.abs(r.left + r.width / 2 - ax) + Math.abs(dir === 'up' ? a.top - r.bottom : r.top - a.bottom) * 2;
        if (d < best) { best = d; target = w; }
      });
    }
    if (!target) return;
    flip(function () {
      var i = state.widgets.indexOf(wstate(id)), j = state.widgets.indexOf(target);
      var t = state.widgets[i]; state.widgets[i] = state.widgets[j]; state.widgets[j] = t;
      applyWidgets();
    });
    var e = widgetEl(id);
    setTimeout(function () { scrollIntoPage(e); }, 320);
  }
  function widgetMenu(id) {
    var w = wstate(id), def = WIDGETS[id];
    var items = [{ label: 'Verschieben', icon: 'moveRight', run: function () { startMove(id); } }];
    Object.keys(def.sizes).forEach(function (s) {
      if (s !== w.size) items.push({ label: 'Größe: ' + SIZE_NAMES[s], icon: 'layers', run: function () { setWidget(id, function (x) { x.size = s; }); } });
    });
    items.push({ label: 'Ausblenden', icon: 'eyeOff', run: function () {
      setWidget(id, function (x) { x.on = false; });
      toast(def.name + ' ausgeblendet – unter Einstellungen → Start-Seite wieder einblendbar');
      homeFirst().focus({ preventScroll: true });
    } });
    items.push({ label: 'Start-Seite einrichten', icon: 'settings', run: function () { openSettings(null, 'cards'); } });
    return items;
  }

  // v37.2 Settings → Start-Seite: the grid itself is the editor. Each card is a tile you can reach with the arrows;
  // OK opens its options (move, size, hide), "+" brings hidden cards back. No more one row per card.
  var gridMoving = null;
  function renderWidgetList() {
    var box = $('widgetPreview'), frag = document.createDocumentFragment();
    state.widgets.forEach(function (w) {
      if (!w.on) return;
      var def = WIDGETS[w.id], span = def.sizes[w.size];
      var b = el('button', 'pv focusable' + (span[1] < 2 ? ' short' : '') + (state.empty[w.id] ? ' empty' : '') + (gridMoving === w.id ? ' lifted' : ''));
      b.dataset.key = 'wg:' + w.id;
      b.style.gridColumn = 'span ' + span[0];
      b.style.gridRow = 'span ' + span[1];
      b.innerHTML = icon(def.icon);
      var t = el('span', 'pv-t');
      t.appendChild(el('b', '', def.name));
      t.appendChild(el('small', '', state.empty[w.id] ? 'gerade leer' : SIZE_NAMES[w.size]));
      b.appendChild(t);
      b.addEventListener('click', function () { if (gridMoving) return; gridCardMenu(w.id); });
      frag.appendChild(b);
    });
    var hidden = state.widgets.filter(function (w) { return !w.on; });
    var add = el('button', 'pv pv-add focusable');
    add.dataset.key = 'wg:+';
    add.style.gridColumn = 'span 3';
    add.classList.add('short');
    add.innerHTML = icon('plus');
    var at = el('span', 'pv-t');
    at.appendChild(el('b', '', hidden.length ? 'Karte hinzufügen' : 'Alle Karten sind da'));
    if (hidden.length) at.appendChild(el('small', '', hidden.length + ' ausgeblendet'));
    add.appendChild(at);
    add.addEventListener('click', function () {
      if (!hidden.length) return toast('Alle Karten sind schon auf der Start-Seite');
      options('Karte hinzufügen', hidden.map(function (w) {
        return { label: WIDGETS[w.id].name, icon: WIDGETS[w.id].icon, run: function () {
          w.on = true; applyWidgets(); saveWidgets();
          setTimeout(function () { var e = document.querySelector('[data-key="wg:' + w.id + '"]'); if (e) e.focus({ preventScroll: true }); }, 30);
        } };
      }));
    });
    frag.appendChild(add);
    replace(box, frag);
    box.classList.toggle('arranging', !!gridMoving);
    $('sectionList').textContent = '';
  }
  function gridCardMenu(id) {
    var w = wstate(id), def = WIDGETS[id], acts = [];
    acts.push({ label: 'Verschieben', icon: 'moveRight', run: function () { gridMove(id); } });
    Object.keys(def.sizes).forEach(function (sz) {
      if (sz !== w.size) acts.push({ label: 'Größe: ' + SIZE_NAMES[sz], icon: 'layers', run: function () { w.size = sz; applyWidgets(); saveWidgets(); refocusTile(id); } });
    });
    acts.push({ label: 'Ausblenden', icon: 'eyeOff', run: function () {
      var vis = state.widgets.filter(function (x) { return x.on; }), i = vis.indexOf(w), next = vis[i + 1] || vis[i - 1];
      w.on = false; applyWidgets(); saveWidgets();
      toast(def.name + ' ausgeblendet – mit „+“ wieder holen');
      refocusTile(next ? next.id : '+');
    } });
    options(def.name, acts);
  }
  function refocusTile(id) {
    setTimeout(function () { var e = document.querySelector('[data-key="wg:' + id + '"]'); if (e) e.focus({ preventScroll: true }); }, 30);
  }
  /** Move mode in the grid: the tile lifts, the arrows swap it with its neighbour, OK or Back puts it down. */
  function gridMove(id) {
    gridMoving = id;
    renderWidgetList(); refocusTile(id);
    toast('Mit den Pfeilen verschieben, OK zum Ablegen');
    state.capture = function (k) {
      if (k === 'enter' || k === 'back') { gridMoving = null; state.capture = null; saveWidgets(); renderWidgetList(); refocusTile(id); return true; }
      var vis = state.widgets.filter(function (x) { return x.on; }), me = wstate(id), vi = vis.indexOf(me), target = null;
      if (k === 'left') target = vis[vi - 1];
      else if (k === 'right') target = vis[vi + 1];
      else {
        var tile = function (x) { return document.querySelector('[data-key="wg:' + x + '"]'); };
        var a = tile(id).getBoundingClientRect(), ax = a.left + a.width / 2, best = Infinity;
        vis.forEach(function (x) {
          if (x.id === id) return;
          var r = tile(x.id).getBoundingClientRect();
          if (k === 'up' ? r.bottom > a.top + 4 : r.top < a.bottom - 4) return;
          var d = Math.abs(r.left + r.width / 2 - ax) + Math.abs(k === 'up' ? a.top - r.bottom : r.top - a.bottom) * 2;
          if (d < best) { best = d; target = x; }
        });
      }
      if (target) {
        var i = state.widgets.indexOf(me), j = state.widgets.indexOf(target);
        state.widgets[i] = target; state.widgets[j] = me;
        applyWidgets(); renderWidgetList(); refocusTile(id);
      }
      return true;
    };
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

  function renderContinue() {
    var app = state.lastApp && byPkg(state.lastApp);
    var art = $('continueArt');
    art.innerHTML = '';
    $('continue').dataset.pkg = app ? app.pkg : '';
    if (app) {
      $('continueTitle').textContent = app.label;
      art.appendChild(appImage(app));
    }
    $('continue').hidden = !app || !!state.nowPlaying;
    setWidgetEmpty('playing', !app && !state.nowPlaying);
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

    var main = parts.filter(function (p) { return p.actions; })[0];
    var actions = document.createDocumentFragment();
    (main ? main.actions : []).forEach(function (a) {
      var b = el('button', 'btn focusable' + (a.primary ? ' primary' : ''), a.label);
      b.dataset.key = a.key;
      b.addEventListener('click', a.run);
      actions.appendChild(b);
    });
    keepFocus(function () { replace($('statusActions'), actions); });
    $('saverStatus').textContent = parts.map(function (s) { return s.saver; }).filter(Boolean).join(' · ');
  }
  function chip(dot, text) {
    var c = el('span', 'chip' + (dot === 'warn' || dot === 'off' ? ' warn' : ''));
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
      $('time').textContent = t; $('saverTime').textContent = t;
      $('date').textContent = DAYS[d.getDay()].slice(0, 2) + ' · ' + d.getDate() + '. ' + MONTHS[d.getMonth()].slice(0, 3);
      $('saverDate').textContent = DAYS[d.getDay()] + ' · ' + d.getDate() + '. ' + MONTHS[d.getMonth()];
    }
    if (!state.saverOn && !state.settingsOpen && !state.sheetOpen && !state.moving && state.saverMinutes > 0 &&
        Date.now() - state.lastKey > state.saverMinutes * 60000) showSaver();
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function showSaver(from) {
    state.saverReturn = typeof from === 'string' && from && from.indexOf('com.amazon.') !== 0 ? from : null;   // v35.8: started over Spotify: a key goes back there
    if (state.saverReturn && Z.touchAwake) Z.touchAwake();
    state.saverAt = Date.now();
    state.saverOn = true; $('saver').hidden = false; document.body.classList.add('saver-on');
    hooks.saver.forEach(function (fn) { fn(true); });
  }
  function hideSaver() {
    state.lastKey = Date.now();
    if (!state.saverOn) return;
    state.saverOn = false; $('saver').hidden = true; document.body.classList.remove('saver-on');
    hooks.saver.forEach(function (fn) { fn(false); });
    var back = state.saverReturn; state.saverReturn = null;
    if (back) launch(back);
  }

  // ------------------------------------------------------------ settings (a page of the shell)
  var PANE_OF = { updateBtn: 'system', sonosScan: 'music', mediaAccess: 'music',
    fxSeg: 'general', saverSeg: 'saver', roomSeg: 'tv', bgSourceSeg: 'background', adbGuide: 'system' };
  function openSettings(focusId, tab) {
    state.tab = tab || PANE_OF[focusId] || state.tab || 'general';
    if (state.page === 'settings') { showTab(state.tab); renderSettings(); }
    else showPage('settings');
    var target = (typeof focusId === 'string' && $(focusId)) || document.querySelector('.tab.on');
    if (target && target.classList.contains('seg')) target = target.querySelector('.focusable') || target;
    if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'nearest' }); }
  }
  function showTab(name) {
    state.tab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.pane'), function (p) { p.hidden = p.dataset.pane !== name; });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) { t.classList.toggle('on', t.dataset.tab === name); });
    $('settings').querySelector('.panes').scrollTop = 0;
  }
  function renderSettings() {
    var on = native ? native.isOverrideServiceOn() : false;
    var paused = native ? native.isOverridePaused() : false;
    var running = native && native.isOverrideRunning ? native.isOverrideRunning() : on;
    $('overrideState').textContent = !on ? 'Aus – Fire TV zeigt diesen Schalter nicht an. Einmalig einschalten: System → Einrichtung ohne Computer.'
      : !running ? 'Eingeschaltet, läuft aber nicht – Fire TV hat den Dienst gestoppt. Bedienungshilfen öffnen und TV2K aus- und wieder einschalten, oder die Einrichtung wiederholen.'
      : paused ? 'Pausiert – die Home-Taste zeigt den Amazon-Startbildschirm' : 'Aktiv – die Home-Taste führt hierher';
    $('pauseOverride').textContent = paused ? 'Fortsetzen' : 'Pausieren';
    $('pauseOverride').hidden = !on;
    $('openA11y').textContent = on ? 'Bedienungshilfen' : 'Anleitung';
    $('version').textContent = 'Version ' + (native ? native.getVersion() : 'Browser-Vorschau');
    var last = native ? native.lastSeenWindow() : '';
    $('lastWindow').textContent = last ? 'Zuletzt erkannt (neueste zuerst): ' + last : (on ? 'Noch nichts erkannt – Home drücken und zurückkommen.' : '');
    var ip = (native && native.localIp && native.localIp()) || '<IP des Fernsehers>';
    $('adbGuide').textContent = 'adb connect ' + ip + '\n' +
      'adb shell settings put secure enabled_accessibility_services de.awon2k.tvapp/de.awon2k.tvapp.HomeOverrideService\n' +
      'adb shell settings put secure accessibility_enabled 1\n' +
      'adb shell cmd notification allow_listener de.awon2k.tvapp/de.awon2k.tvapp.MediaListener';
    renderSeg('saverSeg', SAVER_OPTIONS, state.saverMinutes, function (v) { state.saverMinutes = v; save('saverMinutes', v); });
    renderSeg('ccMenuSeg', [[true, 'An'], [false, 'Aus']], load('ccMenu', true), function (v) { save('ccMenu', v); });
    renderSeg('roomSeg', ROOMS.map(function (r) { return [r, r]; }), state.room, function (v) { state.room = v; save('room', v); $('roomName').textContent = v; });
    renderSeg('surfaceSeg', SURFACES, state.surface, function (v) { state.surface = v; save('surface', v); applySurface(); });
    renderSeg('favStyleSeg', [['dock', 'Dock unten'], ['left', 'Leiste links'], ['right', 'Leiste rechts'], ['banner', 'Banner']], state.favStyle, function (v) { state.favStyle = v; save('favStyle', v); renderApps(); applyWidgets(); });
    renderSeg('perfSeg', [['auto', 'Automatisch'], ['full', 'Alle'], ['lite', 'Sparsam']], state.perf, function (v) {
      state.perf = v; save('perfMode', v); applyPerf(); $('perfInfo').textContent = perfInfo();
    });
    $('perfInfo').textContent = perfInfo();
    if (Z.plan && window.Plan3D) {                                       // v41: the floor plan everywhere
      renderSeg('planLookSeg', Plan3D.looks, Z.plan.look(), function (v) { Z.plan.look(v); });
      renderSeg('planDevSeg', Plan3D.deviceStyles, Z.plan.devices(), function (v) { Z.plan.devices(v); });
    }
    renderSeg('fxSeg', [[true, 'An'], [false, 'Aus']], state.weatherFx, function (v) {
      state.weatherFx = v; save('weatherFx', v); hooks.fx.forEach(function (fn) { fn(); });
    });
    renderWidgetList();
    renderMediaSetting();
    hooks.settings.forEach(function (fn) { fn(); });
  }
  function renderSeg(id, opts, cur, pick) {
    var frag = document.createDocumentFragment();
    opts.forEach(function (o) {
      var b = el('button', 'seg-btn focusable' + (cur === o[0] ? ' on' : ''), o[1]);
      b.dataset.key = id + ':' + o[0];
      b.addEventListener('click', function () { pick(o[0]); keepFocus(renderSettings); });
      frag.appendChild(b);
    });
    replace($(id), frag);
  }
  function closeSettings() {
    var back = state.lastPage && state.lastPage !== 'settings' ? state.lastPage : 'start';
    showPage(back);
    navBtn('settings').focus({ preventScroll: true });
  }
  /** TikTok has its own TV app on Fire TV – the bar opens it (its feed cannot be shown inside another app). */
  function openTikTok() {
    var app = state.apps.filter(function (a) { return /tiktok/i.test(a.label) || /tiktok|musically/i.test(a.pkg); })[0];
    if (app) return launch(app.pkg);
    toast('TikTok ist nicht installiert – im Amazon Appstore „TikTok“ suchen und installieren');
  }
  function applySurface() {
    document.documentElement.style.setProperty('--glass', (1 - state.glass / 100).toFixed(2));
    if ($('glassFill')) {
      $('glassFill').style.width = state.glass + '%';
      $('glassState').textContent = state.glass + ' % · ◀ ▶ ändern';
      $('glassRow').hidden = state.surface === 'solid';
    }
    document.body.classList.remove('surface-solid', 'surface-glass');
    document.body.classList.add('surface-' + state.surface);
    var t = tintOf(state.tint), a = t[2], b = t[3], root = document.documentElement.style;
    root.setProperty('--tint-a', a.join(', '));
    root.setProperty('--tint-b', b.join(', '));
    root.setProperty('--card', 'rgb(' + b.map(function (v, i) { return Math.round(v + (a[i] - v) * .2); }).join(', ') + ')');
    if ($('tintSwatches')) renderTints();
  }
  // v37.1: lighter drawing for slow devices (the Fire TV 4-Series TV and the like) – solid when needed, no moving
  // background, no weather animation, no sound waves, a simpler focus. "Automatisch" decides by the device.
  var DEVICE = (function () { try { return JSON.parse(native && native.deviceClass ? native.deviceClass() : '{}'); } catch (e) { return {}; } })();
  function liteNow() { return state.perf === 'lite' || (state.perf === 'auto' && !!DEVICE.low); }
  function applyPerf() {
    var lite = liteNow();
    Z.lite = lite;
    document.body.classList.toggle('lite', lite);
    hooks.fx.forEach(function (fn) { fn(); });
  }
  function perfInfo() {
    var d = DEVICE.ghz ? DEVICE.cores + ' × ' + String(DEVICE.ghz).replace('.', ',') + ' GHz · ' + String(DEVICE.ramGb).replace('.', ',') + ' GB' : 'Gerät unbekannt';
    return d + (state.perf === 'auto' ? (DEVICE.low ? ' → sparsam' : ' → alle Effekte') : '');
  }
  function renderTints() {
    var box = $('tintSwatches'), frag = document.createDocumentFragment();
    TINTS.forEach(function (t) {
      var b = el('button', 'swatch tint focusable' + (t[0] === state.tint ? ' active' : ''));
      b.dataset.key = 'tint:' + t[0];
      b.setAttribute('aria-label', t[1]);
      b.style.background = 'linear-gradient(160deg, rgb(' + t[2].join(',') + '), rgb(' + t[3].join(',') + '))';
      b.addEventListener('click', function () { state.tint = t[0]; save('cardTint', t[0]); keepFocus(applySurface); });
      b.addEventListener('focus', function () { $('tintName').textContent = t[1] + (t[0] === state.tint ? ' · gewählt' : ' · OK wählen'); });
      frag.appendChild(b);
    });
    replace(box, frag);
    $('tintName').textContent = tintOf(state.tint)[1];
  }
  function renderMediaSetting() {
    var ok = native && native.hasMediaAccess();
    $('mediaState').textContent = ok ? 'Erlaubt – Titel und Cover erscheinen oben, wenn eine App sie meldet (z. B. Spotify, YouTube).'
      : 'Noch nicht erlaubt. Fire TV hat dafür meist keinen Schalter – dann einmalig: System → Einrichtung ohne Computer.';
    $('mediaAccess').hidden = !!ok;
  }
  /** Opens a system screen; when Fire TV has none, shows the computer guide instead. */
  function systemScreen(fn) {
    if (!native) return toast('Nur auf dem Fire TV');
    var opened = false;
    try { opened = native[fn](); } catch (e) { opened = false; }
    if (opened === false) {
      openSettings('adbGuide', 'system');
      toast('Fire TV hat dafür keinen Schalter – Anleitung für den Computer');
    }
  }

  // ------------------------------------------------------------ now playing (media sessions)
  function pollNowPlaying() {
    var np = null;
    if (native && native.hasMediaAccess()) {
      try { var raw = native.getNowPlaying(); np = raw ? JSON.parse(raw) : null; } catch (e) { np = null; }
    }
    if (np && !np.title) np = null;
    if (window.Z && Z.spotifyRemote) { var rem = Z.spotifyRemote(np); if (rem) np = rem; }   // v37.4: Spotify plays in another room
    var was = state.nowPlaying;
    var same = was && np && was.pkg === np.pkg && was.title === np.title && was.artist === np.artist && was.playing === np.playing && was.art === np.art &&
      was.where === np.where;
    if (same || (!was && !np)) return;
    state.nowPlaying = np;
    renderNowPlaying();
  }
  function renderNowPlaying() {
    var np = state.nowPlaying;
    var hadFocus = widgetEl('playing').contains(document.activeElement);
    $('nowPlaying').hidden = !np;
    if (np) {
      $('npEyebrow').textContent = (np.playing ? 'Läuft gerade · ' : 'Pausiert · ') + np.app + (np.where ? ' · ' + np.where : '');
      var spot = np.pkg === 'com.spotify.tv.android' && window.Z && Z.spotify && Z.spotify.linked();
      $('npOut').hidden = !spot;
      $('npTitle').textContent = np.title;
      $('npArtist').textContent = np.artist || '';
      $('npToggle').innerHTML = icon(np.playing ? 'pause' : 'play');
      $('npToggle').setAttribute('aria-label', np.playing ? 'Pause' : 'Abspielen');
      var art = $('npArt');
      art.textContent = '';
      var src = np.art || (byPkg(np.pkg) || {}).banner;
      if (src) { var img = document.createElement('img'); img.alt = ''; img.src = src; art.appendChild(img); }
      // v35.8: no blue button – the app's own small icon opens it
      var appIc = (byPkg(np.pkg) || {}).icon, open = $('npOpen');
      open.setAttribute('aria-label', (np.app || 'App') + ' öffnen');
      if (open.dataset.pkg !== np.pkg + !!appIc) {
        open.dataset.pkg = np.pkg + !!appIc;
        open.innerHTML = appIc ? '<img alt="" src="' + appIc + '">' : icon('grid');
      }
    }
    renderContinue();
    if (hadFocus && !visible(document.activeElement)) homeFirst().focus({ preventScroll: true });
  }
  function media(action) {
    if (state.nowPlaying && state.nowPlaying.remote && window.Z && Z.spotify) return Z.spotify.control(action);
    if (!native) return toast('Nur auf dem Fire TV');
    if (!native.mediaAction(action)) return toast('Keine Wiedergabe gefunden');
    setTimeout(pollNowPlaying, 500);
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
    if (optionsReturn && document.body.contains(optionsReturn) && visible(optionsReturn)) optionsReturn.focus({ preventScroll: true });
    else if (!silent) homeFirst().focus({ preventScroll: true });
  }
  var CARD_OPTIONS = { weather: 'today', calendar: 'today', music: 'music', favorites: 'favorites', news: 'news', album: 'album', nextbg: 'nextbg', sleep: 'sleep', timer: 'timer', purifier: 'purifier', heating: 'heating' };
  function menuFor(a) {
    if (window.Z && Z.floorplan && Z.floorplan.menu && Z.floorplan.menu(a)) return;   // ☰ on a light in the plan: its settings
    var key = a && a.dataset ? a.dataset.key || '' : '';
    var pkg = a && a.dataset ? a.dataset.pkg : '';
    var app = pkg && byPkg(pkg);
    var wid = state.page === 'start' ? widgetOf(a) : null;
    var own = [], title = wid ? WIDGETS[wid].name : 'Optionen';
    if (key.indexOf('fav:') === 0 && key !== 'fav:more' && key !== 'fav:wifi' && key !== 'fav:xbox') {
      title = app ? app.label : 'Favorit';
      own = [
        { label: 'Öffnen', icon: 'open', run: function () { launch(pkg); } },
        { label: 'Nach links', icon: 'moveLeft', run: function () { moveFavorite(pkg, -1); } },
        { label: 'Nach rechts', icon: 'moveRight', run: function () { moveFavorite(pkg, 1); } },
        { label: 'Aus Favoriten entfernen', icon: 'starOff', run: function () { toggleFavorite(pkg); } }
      ];
    } else if (hooks.menu.some(function (fn) { var r = fn(a); if (r) { options(r.title, r.items); return true; } return false; })) {
      return;
    } else if (key.indexOf('app:') === 0 || key.indexOf('dock:') === 0) {
      var fav = state.favorites.indexOf(pkg) >= 0;
      var hid = state.hiddenApps.indexOf(pkg) >= 0;
      return options(app ? app.label : 'App', [
        { label: 'Öffnen', icon: 'open', run: function () { launch(pkg); } },
        { label: fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen', icon: fav ? 'starOff' : 'star', run: function () { toggleFavorite(pkg); } },
        { label: hid ? 'Wieder zeigen' : 'Ausblenden', icon: hid ? 'eye' : 'eyeOff', run: function () {
          if (hid) state.hiddenApps.splice(state.hiddenApps.indexOf(pkg), 1); else state.hiddenApps.push(pkg);
          save('hiddenApps', state.hiddenApps);
          keepFocus(renderApps);
          if (!visible(document.activeElement)) { var f = firstIn($('pageApps')); if (f) f.focus({ preventScroll: true }); }
        } }
      ]);
    } else if ((key.indexOf('light:') === 0 || key.indexOf('xlight:') === 0) && key !== 'light:setup' && Z.openSheet) {
      var id = key.slice(key.indexOf(':') + 1);
      if (!wid) return Z.openSheet(id);
      title = (a.getAttribute('aria-label') || 'Licht').split(',')[0];
      own = [{ label: 'Helligkeit, Farbe & Position', icon: 'sliders', run: function () { Z.openSheet(id); } }];
    }
    if (wid === 'lights') own.push({ label: 'Lichter wählen & sortieren', icon: 'bulb', run: function () { openSettings(null, 'cards'); setTimeout(function () { var f = document.querySelector('#stripPick .focusable'); if (f) f.focus(); }, 250); } });   // v40.6
    if (wid && CARD_OPTIONS[wid] && hooks.cardOptions[CARD_OPTIONS[wid]]) own = own.concat(hooks.cardOptions[CARD_OPTIONS[wid]](a) || []);
    if (wid) return options(title, own.concat(widgetMenu(wid)));
    if (own.length) return options(title, own);
    openSettings();
  }

  // ------------------------------------------------------------ context-sensitive volume keys
  function volumeTarget(e) {
    if (state.sheetOpen) return 'light';
    if (!e || !e.closest) return null;
    if (e.closest('.light') && !e.closest('.setup')) return 'light';
    if (e.closest('.speaker') || e.closest('.renderer') || e.closest('.ton-room')) return 'speaker';
    if (e.closest('.fp-spot') || e.closest('.fpl-item')) return 'plan';   // Wohnung: a light dims, a speaker / TV gets louder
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
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  // ------------------------------------------------------------ remote-control navigation
  function activeRoot() { return state.optionsOpen ? $('options') : state.sheetOpen ? $('sheet') : state.overlay || $('app'); }
  /** A modal layer (e.g. the news reader): the remote stays inside until Back or its close button. */
  var overlayReturn = null;
  function overlay(e, onClose) {
    if (!state.overlay) overlayReturn = document.activeElement;
    state.overlay = e; state.overlayClose = onClose || null;
    e.hidden = false;
    var first = firstIn(e);
    if (first) first.focus({ preventScroll: true });
  }
  function closeOverlay() {
    var e = state.overlay;
    if (!e) return;
    e.hidden = true;
    state.overlay = null;
    if (state.overlayClose) state.overlayClose();
    if (overlayReturn && visible(overlayReturn)) overlayReturn.focus({ preventScroll: true });
  }
  function visible(e) { return !!e && !e.hidden && e.offsetParent !== null; }
  function focusables() { return Array.prototype.filter.call(activeRoot().querySelectorAll('.focusable'), visible); }
  /** Groups that are entered at their active item, not at whatever happens to be nearest:
   * the shell (current page, or ⚙ in the settings) and the settings tabs (current tab). */
  function entryPoint(target, cur) {
    // from the tabs into a settings page: start at its top, not wherever the tab happens to be level with
    var pane = target.closest && target.closest('.pane');
    if (pane && $('tabs').contains(cur)) { var top = firstIn(pane); if (top) return top; }
    var groups = [$('shell'), $('tabs')];
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (!g.contains(target) || g.contains(cur)) continue;
      var active = g === $('shell') ? navBtn(state.page) || navBtn('start') : g.querySelector('.tab.on');
      return active && visible(active) ? active : target;
    }
    return target;
  }
  function move(dir) {
    var list = focusables();
    var cur = document.activeElement;
    if (list.indexOf(cur) < 0) { if (list[0]) focusEl(list[0]); return; }
    var horizontal = dir === 'left' || dir === 'right';
    // Sideways: first within the same row; if that row has nothing more, the nearest element in that
    // direction – but never up into the top bar (that is what ▲ is for).
    // ▲ in the top bar: nothing is above it – pull down the control center
    if (dir === 'up' && $('shell').contains(cur) && !state.overlay) { if (Z.openControl && state.page !== 'licht' && state.page !== 'settings') Z.openControl(); return; }   // v35.1/35.2: not on the Wohnung page or in the settings
    if (cur.classList.contains('fp-spot') && (dir === 'up' || dir === 'down')) {   // floor plan: ▲▼ go to the next light in the plan
      var spot = pick(list.filter(function (e) { return e.classList.contains('fp-spot'); }), cur, dir, false);
      if (spot) return focusEl(spot);
    }
    var rotB = document.querySelector('[data-key="fp:rotate"]');
    if (cur.classList.contains('fp-spot') && dir === 'up') {   // ▲ in the plan: the device above, at the top the Drehen button
      var above = pick(list.filter(function (e) { return e.classList.contains('fp-spot'); }), cur, 'up', false);
      if (above) return focusEl(above);
      if (rotB && visible(rotB)) return focusEl(rotB);
    }
    if (cur === rotB) {                                         // Drehen: ▼ into the plan, ▲ to the menu
      if (dir === 'down') { var d0 = pick(list.filter(function (e) { return e.classList.contains('fp-spot'); }), cur, 'down', false); if (d0) return focusEl(d0); }
      if (dir === 'up') return focusEl(navBtn(state.page) || cur);
    }
    if (cur.classList.contains('fp-spot') && horizontal) {      // ◀▶ in the plan: the next device that way
      var side = pick(list.filter(function (e) { return e.classList.contains('fp-spot'); }), cur, dir, false);
      if (side) return focusEl(side);
    }
    var fpCard = cur.closest && cur.closest('.fp-pop');
    if (fpCard) {                                             // inside the open card: stay in it; ◀ at its edge closes it
      var inCard = list.filter(function (e) { return fpCard.contains(e); });
      var nx = pick(inCard, cur, dir, true) || (horizontal ? null : pick(inCard, cur, dir, false));
      if (nx) return focusEl(nx);
      if (dir === 'left' && Z.floorplan) Z.floorplan.collapse();
      return;
    }
    if (state.dockOpen && $('favorites').contains(cur)) {   // open dock: stay inside; leaving skips what it covers
      var box = $('favorites'), inside = list.filter(function (e) { return box.contains(e); });
      var b = pick(inside, cur, dir, true) || (dir === 'left' || dir === 'right' ? pick(inside, cur, dir, false) : null);
      if (b) return focusEl(b);
      if (dir !== 'up') return;                            // only ▲ from the top row leaves the open dock (◀ closes it)
      var pr = box.getBoundingClientRect();
      list = list.filter(function (e) {
        if (box.contains(e)) return false;
        var r = e.getBoundingClientRect();
        return r.bottom <= pr.top || r.top >= pr.bottom || r.right <= pr.left || r.left >= pr.right;
      });
      list.push(cur);
    }
    var best = pick(list, cur, dir, true);
    if (!best && horizontal) best = pick(list, cur, dir, false);
    if (best) focusEl(entryPoint(best, cur));
  }
  /** Where an element sits without its focus zoom (dock icons grow and shift when selected). */
  function restingRect(e) {
    if (!e.classList.contains('dock-app')) return e.getBoundingClientRect();
    var t = e.style.transform, tr = e.style.transition;
    e.style.transition = 'none'; e.style.transform = 'none';
    var r = e.getBoundingClientRect();
    e.style.transform = t; e.style.transition = tr;
    return r;
  }
  /**
   * The next element in a direction, the way Android TV's own focus search does it: something in line with
   * the current element (overlapping it sideways) wins – unless something off to the side is entirely
   * closer; otherwise the nearest by distance, where going straight counts much more than going sideways.
   * So a whole settings card is never skipped just because something further down happens to line up.
   */
  function pick(list, cur, dir, sameRow) {
    var a = restingRect(cur);
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var horizontal = dir === 'left' || dir === 'right';
    var inShell = $('shell').contains(cur), tabs = $('tabs');
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e === cur) continue;
      if (horizontal && !sameRow && !inShell && $('shell').contains(e)) continue;
      // settings: up/down stays in the column it is in (the tab list or the page next to it)
      if (!horizontal && tabs.contains(cur) !== tabs.contains(e)) continue;
      if (!horizontal && state.page === 'settings' && !inShell && $('shell').contains(e)) continue;   // v35.2: ▲▼ stay in the settings
      var r = e.getBoundingClientRect();
      // sideways with nothing more in this row: only the row right next to it, never a jump far up or down
      if (horizontal && !sameRow && !inShell && !tabs.contains(cur) && Math.max(r.top - a.bottom, a.top - r.bottom) > Math.max(a.height, 40)) continue;
      var c = { e: e };
      // must lie beyond the current element's centre in that direction
      if (dir === 'right') { if (r.left + r.width / 2 <= ax + 1 || r.left < a.left + 4) continue; c.major = Math.max(0, r.left - a.right); c.far = Math.max(1, r.right - a.right); }
      else if (dir === 'left') { if (r.left + r.width / 2 >= ax - 1 || r.right > a.right - 4) continue; c.major = Math.max(0, a.left - r.right); c.far = Math.max(1, a.left - r.left); }
      else if (dir === 'down') { if (r.top + r.height / 2 <= ay + 1 || r.top < a.top + 4) continue; c.major = Math.max(0, r.top - a.bottom); c.far = Math.max(1, r.bottom - a.bottom); }
      else { if (r.top + r.height / 2 >= ay - 1 || r.bottom > a.bottom - 4) continue; c.major = Math.max(0, a.top - r.bottom); c.far = Math.max(1, a.top - r.top); }
      c.inBeam = horizontal ? r.bottom > a.top + 1 && r.top < a.bottom - 1 : r.right > a.left + 1 && r.left < a.right - 1;
      c.minor = horizontal ? Math.abs(r.top + r.height / 2 - ay) : Math.abs(r.left + r.width / 2 - ax);
      if (horizontal && sameRow && !c.inBeam) continue;
      if (!best || better(c, best, horizontal)) best = c;
    }
    return best ? best.e : null;
  }
  function better(c1, c2, horizontal) {
    if (c1.inBeam !== c2.inBeam) {
      var beam = c1.inBeam ? c1 : c2, side = c1.inBeam ? c2 : c1;
      // in line wins sideways always; up/down only if it starts before the other one ends
      if (horizontal || beam.major < side.far) return beam === c1;
    }
    return 13 * c1.major * c1.major + c1.minor * c1.minor < 13 * c2.major * c2.major + c2.minor * c2.minor;
  }
  function focusEl(e) {
    e.focus({ preventScroll: true });
    var strip = e.closest('.lights-strip, .music-strip, .fav-strip, .chips');
    if (strip && strip.scrollWidth > strip.clientWidth) {   // keep the focused tile inside its strip
      var s = strip.getBoundingClientRect(), r = e.getBoundingClientRect();
      if (r.left < s.left + 8) strip.scrollBy({ left: r.left - s.left - 24, behavior: 'smooth' });
      else if (r.right > s.right - 8) strip.scrollBy({ left: r.right - s.right + 24, behavior: 'smooth' });
    }
    if (strip && strip.scrollHeight > strip.clientHeight + 4) {   // side dock: scroll up/down with the focus
      var sv = strip.getBoundingClientRect(), rv = e.getBoundingClientRect();
      if (rv.top < sv.top + 8) strip.scrollBy({ top: rv.top - sv.top - 24, behavior: 'smooth' });
      else if (rv.bottom > sv.bottom - 70) strip.scrollBy({ top: rv.bottom - sv.bottom + 90, behavior: 'smooth' });   // clear of the blur
    }
    // up into the top bar: the page under it goes back to its top too, so nothing stays hidden above
    if ($('shell').contains(e)) {
      var pg = document.querySelector('.page.scroller:not([hidden])');
      if (pg && pg.scrollTop > 0) pg.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    var w = e.closest('.w') || e.closest('.setting');
    scrollIntoPage(w && w.getBoundingClientRect().height < window.innerHeight * .55 ? w : e);
  }
  /** Scrolls the page (or settings pane) so the element is fully visible, with room for the focus ring. */
  function scrollIntoPage(e) {
    var box = e.closest('.scroller');
    if (!box) return;
    var b = box.getBoundingClientRect(), r = e.getBoundingClientRect(), pad = 24;
    var sticky = Array.prototype.filter.call(box.querySelectorAll('.preview-wrap'), visible)[0];   // keep rows clear of a sticky header
    var top = pad + (sticky && !sticky.contains(e) ? sticky.getBoundingClientRect().height : 0);
    // v33.1: the first row of a page brings back everything above it (titles, headings), not just the row itself
    var above = Array.prototype.some.call(box.querySelectorAll('.focusable'), function (f) {
      if (f === e || e.contains(f) || f.contains(e)) return false;
      var fr = f.getBoundingClientRect();
      return fr.height > 0 && fr.bottom <= r.top + 4;
    });
    // absolute targets: several quick presses in a row add up correctly even while the page is still gliding
    if (!above && r.top < b.bottom) return box.scrollTo({ top: 0, behavior: 'smooth' });
    if (r.top < b.top + top) box.scrollTo({ top: Math.max(0, box.scrollTop + r.top - b.top - top), behavior: 'smooth' });
    else if (r.bottom > b.bottom - pad) box.scrollTo({ top: box.scrollTop + r.bottom - b.bottom + pad, behavior: 'smooth' });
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
  // Hold OK: elements with data-hold get a "hold" event instead of a click (lights: dim with ▲▼).
  var holdTimer = null, holdFired = false, holdEl = null;
  document.addEventListener('keyup', function (e) {
    var enter = e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23;
    if (!enter || !holdEl) return;
    clearTimeout(holdTimer);
    var el = holdEl; holdEl = null;
    if (!holdFired && el === document.activeElement) el.click();
  });
  var moveQueued = false, lastRepeatMove = 0;
  document.addEventListener('keydown', function (e) {
    state.lastKey = Date.now();
    if (state.saverOn) { e.preventDefault(); if (Date.now() - (state.saverAt || 0) > 1200) hideSaver(); return; }   // v36.1: the OK that started it does not end it
    var a = document.activeElement;
    var dir = ARROWS[e.key] || ARROWS[e.keyCode];
    var inInput = a && a.tagName === 'INPUT';
    var enter = e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23;
    // a mode that takes the keys for itself (e.g. dimming a light with ▲▼)
    if (state.capture && (dir || enter)) {
      if (state.capture(dir || 'enter')) { e.preventDefault(); return; }
    }
    if (enter && a && a.dataset && a.dataset.hold && !inInput) {
      e.preventDefault();
      if (e.repeat || holdEl === a) return;
      holdEl = a; holdFired = false;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () { if (holdEl === a) { holdFired = true; a.dispatchEvent(new CustomEvent('hold')); } }, 450);
      return;
    }
    if (state.moving) {
      e.preventDefault();
      if (dir) moveWidget(dir);
      else if (enter || e.key === 'Escape' || e.key === 'Backspace' || e.key === 'm') endMove();
      return;
    }
    if (dir) {
      if (inInput && (dir === 'left' || dir === 'right')) {            // inside the text: move the cursor; at its end: move on
        var len = (a.value || '').length, st = a.selectionStart, en = a.selectionEnd;
        if (st != null && !(dir === 'right' ? en >= len : st <= 0)) return;
      }
      if (a && a.dataset && a.dataset.scroll && (dir === 'up' || dir === 'down')) {   // long text: scroll first, then move on
        var room = dir === 'down' ? a.scrollHeight - a.clientHeight - a.scrollTop : a.scrollTop;
        if (room > 2) { e.preventDefault(); a.scrollBy({ top: (dir === 'down' ? 1 : -1) * a.clientHeight * .7, behavior: 'smooth' }); return; }
      }
      if (a && a.id === 'readerText' && (dir === 'left' || dir === 'right')) { e.preventDefault(); $(dir === 'left' ? 'readerPrev' : 'readerNext').click(); return; }
      if (a && a.dataset && a.dataset.slider && (dir === 'left' || dir === 'right')) {
        e.preventDefault();
        a.dispatchEvent(new CustomEvent('slide', { detail: dir === 'right' ? 1 : -1 }));
        return;
      }
      e.preventDefault();
      if (e.repeat) {                                         // held arrow: at most one step per frame, never a backlog
        var t = performance.now();
        if (moveQueued || t - lastRepeatMove < 70) return;
        lastRepeatMove = t; moveQueued = true;
        requestAnimationFrame(function () { moveQueued = false; move(dir); });
        return;
      }
      move(dir); return;
    }
    if (enter) {
      if (inInput) {                                                  // first OK: keyboard; after typing: its save button
        if (a.dataset.typed) { e.preventDefault(); var save = saveFor(a); if (save) save.click(); return; }
        return;
      }
      e.preventDefault();
      if (a && a.click) a.click();
      return;
    }
    if (e.key === 'ContextMenu' || e.keyCode === 93 || (!inInput && e.key === 'm')) { e.preventDefault(); window.tvKey('menu'); }
    if (e.key === 'Escape' || (!inInput && e.key === 'Backspace')) { e.preventDefault(); window.tvBack(); }
  });
  /** The button that saves a text field: the next button in its settings row. */
  function saveFor(input) {
    var row = input.closest('.setting, .row, .input-row') || input.parentNode;
    var b = row && row.querySelector('button.focusable');
    return b && visible(b) ? b : null;
  }
  // Text fields: the cursor starts at the end (so ▶ goes straight on to the save button), and once something
  // was typed, OK saves.
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && t.tagName === 'INPUT' && t.type !== 'range') {
      delete t.dataset.typed;
      try { var n = (t.value || '').length; t.setSelectionRange(n, n); } catch (err) { /* number fields */ }
    }
  });
  document.addEventListener('input', function (e) { if (e.target && e.target.tagName === 'INPUT') e.target.dataset.typed = '1'; });

  // Pages switch when the remote rests on their entry in the shell (like Fire TV).
  document.addEventListener('focusin', function (e) {
    var b = e.target, from = e.relatedTarget;
    if (!b.classList || !b.classList.contains('nav-btn') || !b.dataset.page || state.page === 'settings') return;
    if (from && $('shell').contains(from)) showPage(b.dataset.page);
  });

  // Called from Android (MainActivity)
  window.tvBack = function () {
    state.lastKey = Date.now();
    if (state.saverOn) return hideSaver();
    if (state.capture && state.capture('back')) return;
    if (state.moving) return endMove();
    if (state.optionsOpen) return closeOptions();
    if (state.sheetOpen) return Z.closeSheet && Z.closeSheet();
    if (state.overlay) return closeOverlay();
    if (state.dockOpen) return toggleDock(false);
    var inCard = document.activeElement && document.activeElement.closest && document.activeElement.closest('.fp-pop');
    if (inCard && Z.floorplan && Z.floorplan.collapse()) return;          // Back in an open device card: close it up
    if (OVERLAY) return native && native.finishOverlay ? native.finishOverlay() : null;
    if (state.page === 'settings') return closeSettings();
    var a = document.activeElement;
    var onNav = a && a.closest && a.closest('#shell');
    if (state.page !== 'start') {
      if (onNav || !navBtn(state.page)) {
        var from = state.page;
        showPage('start');
        var more = from === 'apps' && document.querySelector('[data-key="fav:more"]');
        return (more && visible(more) ? focusEl(more) : navBtn('start').focus({ preventScroll: true }));
      }
      return navBtn(state.page).focus({ preventScroll: true });
    }
    var first = homeFirst();
    if (a === first || onNav) return navBtn('start').focus({ preventScroll: true });
    $('pageStart').scrollTo({ top: 0, behavior: 'smooth' });
    first.focus({ preventScroll: true });
  };
  window.tvKey = function (name) {
    state.lastKey = Date.now();
    if (state.saverOn) return hideSaver();
    if (state.moving) { if (name === 'menu') endMove(); return; }
    if ((name === 'forward' || name === 'rewind') && state.nowPlaying) return media(name === 'forward' ? 'next' : 'previous');   // v35.4: ⏪ ⏩ skip tracks while music plays
    if (name === 'volup' || name === 'forward') return volumeKey(1);
    if (name === 'voldown' || name === 'rewind') return volumeKey(-1);
    if (name === 'chup' || name === 'chdown') return volumeKey(name === 'chup' ? 1 : -1);   // CH +/− next to the volume keys
    if (name !== 'menu') return;
    if (state.optionsOpen) return closeOptions();
    if (state.sheetOpen) return Z.closeSheet && Z.closeSheet();
    menuFor(document.activeElement);
  };
  window.tvResume = function (home) {
    state.away = false;
    state.saverReturn = null;
    hideSaver();
    if (!OVERLAY) refreshApps();
    hooks.resume.forEach(function (fn) { fn(); });
    var a = document.activeElement;
    pollNowPlaying();
    if (home) return window.tvHome();
    if (!activeRoot().contains(a) || a === document.body || !visible(a)) homeFirst().focus({ preventScroll: true });
  };
  /** Home button (or Home on the phone remote): always the start page, scrolled to the top, nothing open. */
  window.tvHome = function () {
    if (state.moving) endMove();
    if (state.optionsOpen) closeOptions();
    if (state.sheetOpen && Z.closeSheet) Z.closeSheet();
    if (state.overlay) closeOverlay();
    if (state.page === 'settings') closeSettings();
    if (state.page !== 'start') showPage('start');
    var sc = $('pageStart');
    if (sc) sc.scrollTop = 0;
    homeFirst().focus({ preventScroll: true });
  };
  // v35: the control center over other apps stays loaded between openings – OverlayActivity only shows and hides it
  window.tvShow = function () { window.tvResume(); if (Z.openControl) Z.openControl(); };
  window.tvHide = function () { state.hiding = true; if (state.overlay) closeOverlay(); state.hiding = false; window.tvPause(); };
  // v29: another app is in front – TV2K only keeps up with what the phone needs, more slowly
  window.tvPause = function () { state.away = true; state.saverReturn = null; if (state.saverOn) hideSaver(); if (state.moving) endMove(); hooks.pause.forEach(function (fn) { fn(); }); };

  // ------------------------------------------------------------ small DOM helpers
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function replace(parent, frag) { parent.textContent = ''; parent.appendChild(frag); }

  function sampleApps() {
    return [['com.netflix.ninja', 'Netflix'], ['com.amazon.avod', 'Prime Video'], ['com.amazon.firetv.youtube', 'YouTube'],
      ['com.disney.disneyplus', 'Disney+'], ['com.spotify.tv.android', 'Spotify'], ['com.zdf.android.mediathek', 'ZDFmediathek'],
      ['de.ard.mediathek.tv', 'ARD Mediathek'], ['com.esaba.downloader', 'Downloader'], ['com.apple.atve.amazon.appletv', 'Apple TV'],
      ['tv.twitch.android.app', 'Twitch'], ['com.amazon.tv.music', 'Amazon Music'], ['de.prosiebensat1digital.joyn', 'Joyn'],
      ['de.cbc.vp2gen.rtlplus', 'RTL+'], ['de.sky.online', 'WOW'], ['com.dazn', 'DAZN'], ['com.plexapp.android', 'Plex'],
      ['org.videolan.vlc', 'VLC'], ['org.xbmc.kodi', 'Kodi'], ['tv.arte.plus7', 'ARTE'], ['de.telekom.magentatv.firetv', 'MagentaTV'],
      ['com.cbs.ott', 'Paramount+'], ['com.crunchyroll.crunchyroid', 'Crunchyroll'], ['de.exaring.waipu.firetv.live', 'waipu.tv'],
      ['com.amazon.cloud9', 'Silk Browser'], ['com.zhiliaoapp.musically.go', 'TikTok']]
      .map(function (n) { return { pkg: n[0], label: n[1], banner: '', icon: '' }; });
  }

  // ------------------------------------------------------------ start
  function start() {
    $('continue').addEventListener('click', function () { var pkg = $('continue').dataset.pkg; if (pkg) launch(pkg); });
    $('openA11y').addEventListener('click', function () {
      if (native && native.isOverrideServiceOn()) systemScreen('openAccessibilitySettings');
      else openSettings('adbGuide', 'system');
    });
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
    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn, .nav-icon'), function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.action === 'tiktok') return openTikTok();
        b.dataset.page === 'settings' ? openSettings() : showPage(b.dataset.page, true);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-icon]'), function (e) { e.innerHTML = icon(e.dataset.icon); });
    $('options').addEventListener('click', function (e) { if (e.target === $('options')) closeOptions(); });
    $('appsHidden').addEventListener('click', function () { state.showHidden = !state.showHidden; keepFocus(renderApps); });
    $('glassSlider').addEventListener('slide', function (e) {
      state.glass = Math.max(0, Math.min(100, state.glass + e.detail * 10));
      save('glass', state.glass);
      applySurface();
    });
    $('mediaAccess').addEventListener('click', function () { systemScreen('openMediaAccessSettings'); });
    $('npPrev').addEventListener('click', function () { media('previous'); });
    $('npToggle').addEventListener('click', function () { media('toggle'); });
    $('npNext').addEventListener('click', function () { media('next'); });
    $('npOpen').addEventListener('click', function () { if (state.nowPlaying) launch(state.nowPlaying.pkg); });
    $('npOut').addEventListener('click', function () { if (window.Z && Z.spotify) Z.spotify.choose(); });
    window.addEventListener('online', renderStatus);
    window.addEventListener('offline', renderStatus);

    $('roomName').textContent = state.room;
    applySurface();
    Z.lite = liteNow(); document.body.classList.toggle('lite', Z.lite);
    if (OVERLAY) {                                     // on top of another app: only the control center – no app grid,
      hooks.resume.forEach(function (fn) { fn(); });   // widgets, clock or screensaver (v35: much quicker to open)
      pollNowPlaying();
      setInterval(function () { if (!state.away) pollNowPlaying(); }, 4000);
      setTimeout(function () { if (Z.openControl) Z.openControl(); }, 30);
      return;
    }
    applyWidgets();
    navBtn('start').classList.add('on');
    renderApps();
    renderContinue();
    renderStatus();
    refreshApps();
    hooks.resume.forEach(function (fn) { fn(); });
    tick();
    setInterval(function () { if (!state.away) tick(); }, 5000);   // no clock, no screensaver behind another app
    pollNowPlaying();
    var npAt = 0;
    setInterval(function () { if (state.away && Date.now() - npAt < 15000) return; npAt = Date.now(); pollNowPlaying(); }, 4000);
    setTimeout(function () { homeFirst().focus({ preventScroll: true }); }, 30);
  }
  /** Started by OverlayActivity: the control center over Netflix & co. */
  var OVERLAY = /[?&]overlay\b/.test(location.search);
  if (OVERLAY) document.documentElement.classList.add('overlay-mode');

  var tvMedia = { get: function () { return state.nowPlaying; }, action: function (a) { media(a); } };
  /** Option lists for the phone app (names as shown on the TV). Other modules add theirs. */
  var meta = {
    rooms: ROOMS, surfaces: SURFACES, saverOptions: SAVER_OPTIONS, perfModes: [['auto', 'Automatisch'], ['full', 'Alle'], ['lite', 'Sparsam']], perfInfo: function () { return perfInfo(); }, tints: TINTS.map(function (t) { return [t[0], t[1], 'rgb(' + t[2].join(',') + ')']; }), favStyles: [['dock', 'Dock unten'], ['left', 'Leiste links'], ['right', 'Leiste rechts'], ['banner', 'Banner']],
    widgets: Object.keys(WIDGETS).map(function (id) { return { id: id, name: WIDGETS[id].name, sizes: Object.keys(WIDGETS[id].sizes), dims: WIDGETS[id].sizes, icon: WIDGETS[id].icon }; })
  };
  return {
    tvMedia: tvMedia, isOverlay: OVERLAY, meta: meta, away: function () { return !!state.away || !!(Z.houseMode && Z.houseMode('away')); },   // v48.4: + Home's "Abwesend"
    start: start, http: http, load: load, save: save, toast: toast, hooks: hooks, state: state,
    el: el, replace: replace, keepFocus: keepFocus, focusEl: focusEl, renderStatus: renderStatus,
    openSettings: openSettings, isNative: !!native, $: $, nativeAsync: nativeAsync,
    music: { sonos: 0, upnp: 0 },
    showSaver: showSaver, launch: launch, pollNowPlaying: function () { pollNowPlaying(); }, media: function (a) { media(a); },
    options: options, homeFirst: homeFirst, overlay: overlay, closeOverlay: closeOverlay, setWidgetEmpty: setWidgetEmpty, showPage: showPage,
    applySections: function () { /* v6 name, kept for modules */ }
  };
})();
