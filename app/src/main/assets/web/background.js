/* TV2K – background: built-in Aeros gradients, photos sent from the iPhone into folders on
 * the TV (a folder per page: Start, Licht, Musik, Apps, Einstellungen, Bildschirmschoner), or a
 * shared iCloud album in the old format. Changes on a timer with fade, slow zoom or slide.
 *
 * Cheap on the stick: two layers only; a photo is decoded before it is shown; only opacity and
 * transform animate; the old layer is emptied after the change; nothing runs in the background. */
(function () {
  'use strict';

  var $ = Z.$;
  var native = window.Android;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var MAX_PHOTOS = 200;
  var URL_TTL = 50 * 60 * 1000;
  var PAGES = [['start', 'Start'], ['licht', 'Wohnung'], ['apps', 'Apps'], ['settings', 'Einstellungen'], ['saver', 'Bildschirmschoner']];

  var PRESETS = [
    ['mitternacht', 'Mitternacht', 'radial-gradient(70rem 55rem at 0% 0%, rgba(59,114,237,.30), transparent 70%), radial-gradient(60rem 45rem at 100% 0%, rgba(80,110,170,.18), transparent 70%), #121420'],
    ['oxygen', 'Oxygen', 'radial-gradient(70rem 50rem at 85% 5%, rgba(59,114,237,.42), transparent 70%), radial-gradient(60rem 40rem at 0% 100%, rgba(120,90,220,.18), transparent 70%), #10121e'],
    ['ether', 'Ether', 'radial-gradient(60rem 45rem at 100% 0%, rgba(241,141,116,.26), transparent 70%), radial-gradient(70rem 50rem at 0% 100%, rgba(59,114,237,.22), transparent 70%), #141423'],
    ['aurora', 'Aurora', 'radial-gradient(80rem 40rem at 30% -10%, rgba(59,165,140,.24), transparent 70%), radial-gradient(60rem 45rem at 100% 100%, rgba(59,114,237,.24), transparent 70%), #0f1520'],
    ['tiefsee', 'Tiefsee', 'radial-gradient(90rem 50rem at 50% 120%, rgba(59,114,237,.34), transparent 70%), linear-gradient(180deg, #0c0e19, #10183a)'],
    ['daemmerung', 'Dämmerung', 'radial-gradient(80rem 40rem at 50% 115%, rgba(241,141,116,.30), transparent 70%), radial-gradient(60rem 40rem at 20% 0%, rgba(110,80,200,.22), transparent 70%), #15142a'],
    ['nebel', 'Nebel', 'radial-gradient(60rem 40rem at 20% 20%, rgba(180,190,220,.10), transparent 70%), radial-gradient(60rem 40rem at 80% 70%, rgba(150,160,200,.09), transparent 70%), #16192a']
  ].map(function (p) { return { id: 'p:' + p[0], name: p[1], css: p[2] }; });

  var EVERY = [[0, 'Beim Öffnen'], [1, '1 Min'], [5, '5 Min'], [15, '15 Min'], [60, '1 Std']];
  var FX = [['fade', 'Überblenden'], ['zoom', 'Zoom'], ['iris', 'Kreis'], ['wipe', 'Wischen'], ['slide', 'Schieben'], ['kenburns', 'Langsamer Zoom'], ['mix', 'Gemischt'], ['none', 'Sofort']];
  var MIX = ['fade', 'zoom', 'iris', 'wipe', 'slide'];
  var DIM = [[.18, 'Leicht'], [.36, 'Mittel'], [.55, 'Stark']];
  var SOURCES = [['aeros', 'Aeros-Verläufe'], ['phone', 'Handy-Fotos'], ['icloud', 'iCloud-Album']];
  Z.bgCfg = function () { return cfg; };
  Z.meta.bgSources = SOURCES; Z.meta.bgFx = FX; Z.meta.bgEvery = EVERY; Z.meta.bgDim = DIM;

  var cfg = Z.load('background', null) || {};
  cfg = { source: cfg.source || 'aeros', album: cfg.album || '', every: cfg.every != null ? cfg.every : 15, order: cfg.order || 'random',
    fx: cfg.fx || 'fade', dim: cfg.dim != null ? cfg.dim : .36, saver: cfg.saver !== false, off: cfg.off || [],
    portrait: cfg.portrait || 'cover',         // portrait photos: cover (fill, slowly panned) | contain (whole, on a blurred copy)
    pan: cfg.pan !== false, v: cfg.v || 0 };     // pan: filled photos drift slowly so over time you see all of them
  if (cfg.v < 15) { cfg.portrait = 'cover'; cfg.v = 15; Z.save('background', cfg); }   // "Füllen" with slow panning is the new default
  var phone = { folders: [], pages: {} };   // from the phone page (photos stored on the TV)
  var album = Z.load('bgPhotos', []);       // iCloud: [{id, big, thumb}]
  var urls = {}, urlsAt = 0;
  var host = Z.load('bgAlbumHost', null);
  var layers = [$('bgA'), $('bgB')], front = 0;
  var current = Z.load('bgCurrent', null), poolKey = '';
  var timer = null, changedAt = 0, albumError = '', loading = null;

  function save() { Z.save('background', cfg); }

  // ------------------------------------------------------------ what to show
  function pageNow() { return Z.state.saverOn ? 'saver' : Z.state.page || 'start'; }
  function phonePhotos(folder) {
    var list = [];
    phone.folders.forEach(function (f) {
      if (folder && f.name !== folder) return;
      f.photos.forEach(function (p) { list.push({ id: f.name + '/' + p.file, url: p.url, folder: f.name, x: p.x, y: p.y, fit: p.fit }); });
    });
    return list;
  }
  /** Everything the current page may show (before exclusions). */
  function all(page) {
    if (cfg.source === 'phone') {
      var choice = (phone.pages || {})[page || pageNow()] || '';
      if (choice === '-') return PRESETS;
      var list = phonePhotos(choice);
      if (!list.length) list = phonePhotos('');
      return list.length ? list : PRESETS;
    }
    if (cfg.source === 'icloud' && album.length) return album;
    return PRESETS;
  }
  function keyOf(page) {
    return cfg.source + ':' + (cfg.source === 'phone' ? ((phone.pages || {})[page] || '') : '');
  }
  function pool() {
    var list = all().filter(function (x) { return cfg.off.indexOf(x.id) < 0; });
    return list.length ? list : all();
  }
  function pickNext() {
    var list = pool();
    if (list.length === 1) return list[0];
    if (cfg.order === 'sequence') {
      var i = 0;
      for (var k = 0; k < list.length; k++) if (list[k].id === current) i = k + 1;
      return list[i % list.length];
    }
    var next;
    do { next = list[Math.floor(Math.random() * list.length)]; } while (next.id === current);
    return next;
  }
  function find(id) {
    var list = all();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function isPhoto(item) { return item && !item.css; }

  // ------------------------------------------------------------ drawing
  var fxNow = cfg.fx === 'mix' ? 'fade' : cfg.fx;
  function applyLook() {
    document.body.dataset.bgfx = fxNow;
    var photo = isPhoto(find(current));
    var saverPhotos = photo && cfg.saver && Z.state.saverOn;
    document.body.classList.toggle('saver-photos', !!saverPhotos);
    document.documentElement.style.setProperty('--dim', saverPhotos ? .06 : photo ? cfg.dim : 0);
    document.documentElement.style.setProperty('--bg-hold', (Math.max(1, cfg.every || 15) * 60 + 30) + 's');
  }
  /** Shows an item; photos are loaded and decoded first so the change itself is smooth. */
  function show(item, instant) {
    if (!item) return Promise.resolve();
    var src = item.css ? null : item.url || urls[item.big];
    var ready = item.css ? Promise.resolve() : src ? decode(src) : refreshUrls().then(function () {
      src = urls[item.big];
      if (!src) throw new Error('Kein Link');
      return decode(src);
    });
    return ready.then(function (img) {
      var back = layers[1 - front], old = layers[front];
      if (cfg.fx === 'mix' && !instant) {                       // a different transition every time
        var pick = MIX.filter(function (f) { return f !== fxNow; });
        fxNow = pick[Math.floor(Math.random() * pick.length)];
      } else if (cfg.fx !== 'mix') fxNow = cfg.fx;
      document.body.dataset.bgfx = fxNow;
      back.style.zIndex = 2; old.style.zIndex = 1;               // the new picture always comes in on top
      if (item.css) { back.style.backgroundImage = ''; back.style.background = item.css; place(back, null); }
      else { back.style.background = ''; back.style.backgroundImage = 'url("' + src + '")'; place(back, item, img, src); }
      if (instant || fxNow === 'none') { back.style.transition = 'none'; old.style.transition = 'none'; }
      back.classList.remove('leave');
      void back.offsetWidth;                                   // start the transition from the hidden state
      back.classList.add('show');
      old.classList.remove('show');
      if (fxNow === 'slide') old.classList.add('leave');
      front = 1 - front;
      current = item.id;
      changedAt = Date.now();
      Z.save('bgCurrent', current);
      applyLook();
      setTimeout(function () {                                 // free the old picture once it is invisible
        if (!old.classList.contains('show')) { old.style.background = ''; old.style.backgroundImage = ''; old.classList.remove('leave'); }
        back.style.transition = ''; old.style.transition = '';
      }, instant ? 50 : 2600);
      if (Z.state.settingsOpen) renderThumbs();
    }).catch(function () { urlsAt = 0; });
  }
  function decode(src) {
    var img = new Image();
    img.decoding = 'async';
    img.src = src;
    return (img.decode ? img.decode() : new Promise(function (ok, fail) { img.onload = ok; img.onerror = fail; })).then(function () { return img; });
  }
  /**
   * Which part of a photo fills the screen. Set on the phone per photo (drag the picture in the TV frame);
   * otherwise portrait photos are shown whole on a blurred copy of themselves (or filled with the upper
   * part in view, where faces usually are), landscape photos fill the screen from the middle.
   */
  var dims = {};
  function place(layer, item, img, src) {
    if (!item) { layer.classList.remove('contain'); layer.style.backgroundPosition = ''; layer.style.removeProperty('--img'); return; }
    if (img && img.naturalWidth) dims[item.id] = [img.naturalWidth, img.naturalHeight];
    var d = dims[item.id] || [16, 9], portrait = d[1] > d[0] * .9;
    var fit = item.fit || (portrait ? cfg.portrait : 'cover');
    var x = item.x != null ? item.x : .5, y = item.y != null ? item.y : portrait ? .3 : .5;
    layer.classList.toggle('contain', fit === 'contain');
    layer.style.setProperty('--img', 'url("' + (src || layer.style.backgroundImage.replace(/^url\("?|"?\)$/g, '')) + '")');
    layer.style.backgroundPosition = (x * 100).toFixed(1) + '% ' + (y * 100).toFixed(1) + '%';
    // Slow pan: the picture is drawn at its fill size and glides from one edge to the other and back
    // (transform only, so the TV's graphics chip does the work). It starts at the chosen spot.
    var pan = cfg.pan && fit === 'cover';
    layer.classList.toggle('pan', pan);
    if (!pan) return;
    var W = window.innerWidth, H = window.innerHeight, sc = Math.max(W / d[0], H / d[1]);
    if (Math.max(d[0] * sc - W, d[1] * sc - H) < W * .03) sc *= 1.08;   // same shape as the screen: drift a little
    var rw = d[0] * sc, rh = d[1] * sc, ox = rw - W, oy = rh - H;
    var dur = Math.max(30, Math.min(240, Math.max(ox, oy) / 10));
    var along = ox > oy ? x : y;
    layer.style.setProperty('--pw', rw.toFixed(0) + 'px');
    layer.style.setProperty('--ph', rh.toFixed(0) + 'px');
    layer.style.setProperty('--px', (-ox).toFixed(0) + 'px');
    layer.style.setProperty('--py', (-oy).toFixed(0) + 'px');
    layer.style.setProperty('--pd', dur.toFixed(0) + 's');
    layer.style.setProperty('--pdelay', (-along * dur).toFixed(1) + 's');
  }
  /** After a change on the phone: move the picture on screen right away, without a new transition. */
  function replaceCurrent() {
    var it = null;
    phonePhotos('').forEach(function (p) { if (p.id === current) it = p; });
    it = it || find(current);
    if (it && isPhoto(it) && layers[front].classList.contains('show')) place(layers[front], it, null, it.url);
  }
  function next() { poolKey = keyOf(pageNow()); schedule(); return show(pickNext()); }
  function schedule() {
    clearTimeout(timer);
    if (cfg.every > 0) timer = setTimeout(next, cfg.every * 60000);
  }
  /** Another page or the screensaver may have its own folder. */
  function pageChanged() {
    if (keyOf(pageNow()) !== poolKey) next();
    else applyLook();
  }

  // ------------------------------------------------------------ photos from the phone
  function loadPhone() {
    if (DEMO) { phone = demoPhone(); return; }
    if (!native || !native.phoneState) return;
    try { phone = JSON.parse(native.phoneState()); } catch (e) { phone = { folders: [], pages: {} }; }
    phone.pages = phone.pages || {};
  }
  function savePages() {
    Z.save('bgPages', phone.pages);                           // the same setting the phone page writes
    pageChanged();
  }
  function renderQr() {
    var info = DEMO ? { url: 'http://192.168.1.23:8770', pin: '482915' } : native && native.phoneInfo ? JSON.parse(native.phoneInfo()) : {};
    if (!info.url) { $('bgPhoneUrl').textContent = 'Kein WLAN gefunden'; $('bgQr').textContent = ''; return; }
    $('bgPhoneUrl').innerHTML = '<span>' + info.url + '</span><span>PIN <b>' + info.pin + '</b></span>';
    try {
      var qr = qrcode(0, 'M');
      qr.addData(info.url + '/#pin=' + info.pin + '&fotos');
      qr.make();
      $('bgQr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) { $('bgQr').textContent = ''; }
  }

  // ------------------------------------------------------------ iCloud shared album (old format)
  var B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  function tokenOf(link) { var m = /#([A-Za-z0-9]{10,})(?:[;?&]|$)/.exec((link || '').trim()); return m ? m[1] : null; }
  /** Albums created or upgraded with iOS 27 use a new link (#D1…, much longer) without a public web page. */
  function isNewAlbum(link) { var m = /#([A-Za-z0-9_-]+)/.exec(link || ''); return !!m && (/[-_]/.test(m[1]) || m[1].length > 24); }
  function hostFor(token) {
    var n = token.charAt(0) === 'A' ? B62.indexOf(token.charAt(1)) : B62.indexOf(token.charAt(1)) * 62 + B62.indexOf(token.charAt(2));
    return 'p' + (n < 10 ? '0' : '') + n + '-sharedstreams.icloud.com';
  }
  function post(token, path, body, hops) {
    var h = host || hostFor(token);
    return Z.http('POST', 'https://' + h + '/' + token + '/sharedstreams/' + path, { 'Content-Type': 'text/plain;charset=UTF-8' }, JSON.stringify(body))
      .then(function (r) {
        var moved = r.json && r.json['X-Apple-MMe-Host'];
        if (r.status === 330 && moved && /^p\d+-sharedstreams\.icloud\.com$/.test(moved) && (hops || 0) < 2) {
          host = moved; Z.save('bgAlbumHost', host);
          return post(token, path, body, (hops || 0) + 1);
        }
        if (r.status === 404) throw new Error('Album nicht gefunden – ist „Öffentliche Website“ an?');
        if (r.status >= 400 || !r.json) throw new Error('iCloud antwortet ' + r.status);
        return r.json;
      });
  }
  function loadAlbum() {
    var token = tokenOf(cfg.album);
    if (!token && isNewAlbum(cfg.album)) return Promise.reject(new Error('Das ist ein Album im neuen Format (iOS 27) – dafür gibt Apple keine öffentliche Website mehr. ' +
      'Am einfachsten die Fotos mit „Handy-Fotos“ direkt vom iPhone schicken.'));
    if (!token) return Promise.reject(new Error('Kein gültiger Album-Link (https://www.icloud.com/sharedalbum/#…)'));
    return post(token, 'webstream', { streamCtag: null }).then(function (json) {
      var list = (json.photos || []).filter(function (p) { return p.mediaAssetType !== 'video' && p.derivatives; }).map(function (p) {
        var ds = Object.keys(p.derivatives).map(function (k) { return p.derivatives[k]; }).filter(function (d) { return d.checksum; })
          .sort(function (a, b) { return (+a.width || 0) - (+b.width || 0); });
        if (!ds.length) return null;
        var big = ds.filter(function (d) { return +d.width >= 1920 && +d.width <= 2600; })[0] || ds.filter(function (d) { return +d.width <= 2600; }).pop() || ds[0];
        return { id: p.photoGuid, big: big.checksum, thumb: ds[0].checksum, at: p.dateCreated || '' };
      }).filter(Boolean);
      list.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
      return list.slice(0, MAX_PHOTOS);
    });
  }
  function refreshUrls() {
    if (cfg.source !== 'icloud' || !album.length || Date.now() - urlsAt < URL_TTL) return Promise.resolve();
    if (loading) return loading;
    var token = tokenOf(cfg.album);
    if (!token) return Promise.resolve();
    var ids = album.map(function (p) { return p.id; }), batches = [];
    for (var i = 0; i < ids.length; i += 25) batches.push(ids.slice(i, i + 25));
    var fresh = {};
    loading = batches.reduce(function (chain, batch) {
      return chain.then(function () {
        return post(token, 'webasseturls', { photoGuids: batch }).then(function (json) {
          var items = json.items || {};
          Object.keys(items).forEach(function (ck) {
            var it = items[ck];
            if (it && it.url_location && it.url_path) fresh[ck] = 'https://' + it.url_location + it.url_path;
          });
        });
      });
    }, Promise.resolve()).then(function () { urls = fresh; urlsAt = Date.now(); albumError = ''; })
      .catch(function (e) { albumError = e.message; })
      .then(function () { loading = null; });
    return loading;
  }
  function connectAlbum() {
    $('bgAlbumState').textContent = 'Lade Album …';
    return loadAlbum().then(function (list) {
      if (!list.length) throw new Error('Keine Fotos im Album');
      album = list; Z.save('bgPhotos', album);
      urlsAt = 0; albumError = '';
      cfg.source = 'icloud'; save();
      return refreshUrls().then(next);
    }).catch(function (e) { albumError = e.message; })
      .then(renderSettings);
  }

  // ------------------------------------------------------------ settings tab
  function seg(id, opts, cur, pick) {
    var frag = document.createDocumentFragment();
    opts.forEach(function (o) {
      var b = Z.el('button', 'seg-btn focusable' + (o[0] === cur ? ' on' : ''), o[1]);
      b.dataset.key = id + ':' + o[0];
      b.addEventListener('click', function () { pick(o[0]); Z.keepFocus(renderSettings); });
      frag.appendChild(b);
    });
    Z.replace($(id), frag);
  }
  function thumbUrl(x) { return x.url || urls[x.thumb] || ''; }
  function renderThumbs() {
    var list = all('start').slice(0, 30);
    var frag = document.createDocumentFragment();
    list.forEach(function (x) {
      var b = Z.el('button', 'thumb focusable' + (cfg.off.indexOf(x.id) >= 0 ? ' off' : '') + (x.id === current ? ' current' : ''));
      b.dataset.key = 'bgth:' + x.id;
      if (x.css) { b.style.background = x.css; b.appendChild(Z.el('span', '', x.name)); }
      else if (thumbUrl(x)) b.style.backgroundImage = 'url("' + thumbUrl(x) + '")';
      b.setAttribute('aria-label', (x.name || 'Foto') + (cfg.off.indexOf(x.id) >= 0 ? ', ausgeschlossen' : ''));
      b.addEventListener('click', function () {
        var i = cfg.off.indexOf(x.id);
        if (i >= 0) cfg.off.splice(i, 1); else cfg.off.push(x.id);
        save();
        Z.keepFocus(renderThumbs);
      });
      frag.appendChild(b);
    });
    Z.keepFocus(function () { Z.replace($('bgThumbs'), frag); });
  }
  function folderLabel(v) { return v === '-' ? 'Aeros-Verlauf' : v || 'Alle Fotos'; }
  function renderPages() {
    var choices = [''].concat(phone.folders.map(function (f) { return f.name; })).concat(['-']);
    var frag = document.createDocumentFragment();
    PAGES.forEach(function (p) {
      var b = Z.el('button', 'page-folder focusable');
      b.dataset.key = 'bgpage:' + p[0];
      var cur = phone.pages[p[0]] || '';
      b.innerHTML = '<span class="pf-page">' + p[1] + '</span><span class="pf-folder">' + folderLabel(cur) + '</span>';
      b.addEventListener('click', function () {
        var i = choices.indexOf(phone.pages[p[0]] || '');
        phone.pages[p[0]] = choices[(i + 1) % choices.length];
        savePages();
        Z.keepFocus(renderPages);
      });
      frag.appendChild(b);
    });
    Z.replace($('bgPages'), frag);
  }
  function renderSettings() {
    loadPhone();
    seg('bgSourceSeg', SOURCES, cfg.source, function (v) {
      cfg.source = v; save();
      if (v === 'icloud' && !album.length) { if (cfg.album) connectAlbum(); else $('bgAlbum').focus(); return; }
      refreshUrls().then(next);
    });
    $('bgAlbumRow').hidden = cfg.source !== 'icloud';
    $('bgPhoneRow').hidden = cfg.source !== 'phone';
    $('bgPagesRow').hidden = cfg.source !== 'phone';
    if (cfg.source === 'phone') { renderQr(); renderPages(); }
    var count = phonePhotos('').length;
    $('bgSourceSub').textContent = cfg.source === 'phone' ? (count ? count + ' Fotos in ' + phone.folders.length + ' Ordnern auf dem Fernseher' : 'Noch keine Fotos – mit dem Handy verbinden und Ordner anlegen')
      : cfg.source === 'icloud' ? 'Geteiltes Album mit „Öffentliche Website“ (älteres Format)' : 'Sieben eingebaute Verläufe im Aeros-Stil';
    $('bgAlbumState').textContent = albumError ? 'Fehler: ' + albumError : album.length ? album.length + ' Fotos' : 'Noch kein Album verbunden';
    seg('bgEverySeg', EVERY, cfg.every, function (v) { cfg.every = v; save(); applyLook(); schedule(); });
    seg('bgOrderSeg', [['random', 'Zufällig'], ['sequence', 'Der Reihe nach']], cfg.order, function (v) { cfg.order = v; save(); });
    seg('bgFxSeg', FX, cfg.fx, function (v) { cfg.fx = v; if (v !== 'mix') fxNow = v; save(); applyLook(); next(); });
    seg('bgDimSeg', DIM, cfg.dim, function (v) { cfg.dim = v; save(); applyLook(); });
    seg('bgPortraitSeg', [['cover', 'Füllen'], ['contain', 'Ganz zeigen']], cfg.portrait, function (v) { cfg.portrait = v; save(); replaceCurrent(); });
    seg('bgPanSeg', [[true, 'An'], [false, 'Aus']], cfg.pan, function (v) { cfg.pan = v; save(); replaceCurrent(); });
    seg('bgSaverSeg', [[true, 'An'], [false, 'Aus']], cfg.saver, function (v) { cfg.saver = v; save(); applyLook(); });
    var cur = find(current);
    $('bgNowState').textContent = cur ? 'Jetzt: ' + (cur.name || cur.folder || 'Foto') + (cfg.every ? ' · wechselt alle ' + cfg.every + ' Min' : ' · wechselt beim Öffnen') : '';
    if (cfg.source === 'icloud') refreshUrls().then(renderThumbs); else renderThumbs();
  }

  // ------------------------------------------------------------ wiring
  /** Called by the app when the phone page changed something (photos, folders, page choice, "next"). */
  window.__phoneChanged = function (what) {
    loadPhone();
    if (what === 'next') { next(); return; }
    var m = /^(focus|show):(.+)$/.exec(what || '');
    if (m) {                                                  // the phone is framing a photo: show it on the TV
      var it = null;
      phonePhotos('').forEach(function (p) { if (p.id === m[2]) it = p; });
      if (!it) return;
      if (current === it.id) replaceCurrent();
      else { show(it); schedule(); }
      return;
    }
    if (what === 'photos' && cfg.source !== 'phone') Z.toast('Neue Fotos vom Handy – unter Einstellungen → Hintergrund → Handy-Fotos');
    if (cfg.source === 'phone' && (what === 'pages' || what === 'photos' || what === 'folders')) {
      if (!find(current)) next(); else pageChanged();
    }
    if (Z.state.settingsOpen && Z.state.tab === 'background') Z.keepFocus(renderSettings);
  };
  $('bgAlbum').value = cfg.album;
  $('bgAlbumSave').addEventListener('click', function () { cfg.album = $('bgAlbum').value.trim(); save(); connectAlbum(); });
  $('bgNext').addEventListener('click', function () { next().then(renderSettings); });
  $('bgNewPin').addEventListener('click', function () { if (native && native.newPhonePin) native.newPhonePin(); renderQr(); Z.toast('Neue PIN – alte Verbindungen müssen sie neu eingeben'); });
  Z.bgNext = function () { return next(); };
  /** For the album card and the "Nächstes Bild" card. */
  Z.phone = {
    folders: function () { return phone.folders.map(function (f) { return f.name; }); },
    photos: function (folder) { return phonePhotos(folder || ''); }
  };
  Z.bgFx = {
    name: function () { for (var i = 0; i < FX.length; i++) if (FX[i][0] === cfg.fx) return FX[i][1]; return ''; },
    cycle: function () {
      var i = FX.map(function (f) { return f[0]; }).indexOf(cfg.fx);
      cfg.fx = FX[(i + 1) % FX.length][0];
      if (cfg.fx !== 'mix') fxNow = cfg.fx;
      save(); applyLook();
      return cfg.fx;
    }
  };
  Z.hooks.settings.push(renderSettings);
  Z.hooks.page.push(pageChanged);
  Z.hooks.saver.push(pageChanged);
  if (!Z.isOverlay) Z.hooks.resume.push(function () {
    loadPhone();
    applyLook();
    var due = waitingForPhoto || cfg.every === 0 || (cfg.every > 0 && Date.now() - changedAt > cfg.every * 60000) || keyOf(pageNow()) !== poolKey;
    waitingForPhoto = false;
    refreshUrls().then(function () { return due ? next() : schedule(); });
  });
  Z.hooks.pause.push(function () { clearTimeout(timer); timer = null; });

  // first picture right away, without a transition (photos follow on the first resume)
  if (Z.isOverlay) return;                                  // v35: no background behind the control center over other apps
  loadPhone();
  var first = find(current);
  var waitingForPhoto = !!(first && !first.css);
  poolKey = keyOf('start');
  show(first && first.css ? first : PRESETS[0], true);

  function demoPhone() {
    var hues = [[210, 30], [20, 200], [160, 260], [280, 30], [340, 200], [190, 120]];
    var svg = function (h) {
      return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="hsl(' + h[0] + ',45%,34%)"/><stop offset="1" stop-color="hsl(' + h[1] + ',50%,16%)"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/></svg>');
    };
    var tall = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1400"><rect width="900" height="1400" fill="hsl(225,40%,40%)"/>' +
      '<circle cx="450" cy="400" r="150" fill="hsl(25,60%,78%)"/><rect x="250" y="600" width="400" height="800" fill="hsl(5,50%,55%)"/></svg>');
    return { folders: [{ name: 'Hochformat', photos: [{ file: 'p0.jpg', url: tall }] }, { name: 'Urlaub', photos: hues.slice(0, 3).map(function (h, i) { return { file: 'u' + i + '.jpg', url: svg(h) }; }) },
      { name: 'Natur', photos: hues.slice(3).map(function (h, i) { return { file: 'n' + i + '.jpg', url: svg(h) }; }) }],
      pages: Z.load('bgPages', { start: 'Urlaub', saver: 'Natur' }) };
  }
})();
