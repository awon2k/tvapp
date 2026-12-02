/* Zuhause – background: built-in Aeros gradients or photos from a shared iCloud album,
 * changing on a timer with a fade, slow zoom (Ken Burns) or slide.
 *
 * Cheap on the stick: two layers only; a photo is downloaded and decoded before it is shown;
 * only opacity/transform animate (GPU); the old layer is emptied after the change so only
 * one or two pictures sit in memory; nothing runs while another app is in front.
 *
 * iCloud: a shared album with "Public Website" switched on. Its page talks to two web endpoints
 * (webstream = list of photos, webasseturls = download links that expire after a while);
 * both are on *.icloud.com, so the native allow-list already covers them. */
(function () {
  'use strict';

  var $ = Z.$;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var MAX_PHOTOS = 200;
  var URL_TTL = 50 * 60 * 1000;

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
  var FX = [['fade', 'Überblenden'], ['kenburns', 'Langsamer Zoom'], ['slide', 'Schieben'], ['none', 'Sofort']];
  var DIM = [[.18, 'Leicht'], [.36, 'Mittel'], [.55, 'Stark']];

  var cfg = Z.load('background', null) || {};
  cfg = { source: cfg.source || 'aeros', album: cfg.album || '', every: cfg.every != null ? cfg.every : 15, order: cfg.order || 'random',
    fx: cfg.fx || 'fade', dim: cfg.dim != null ? cfg.dim : .36, saver: cfg.saver !== false, off: cfg.off || [] };
  var photos = Z.load('bgPhotos', []);     // [{id, big, thumb}] (checksums), newest first
  var urls = {};                           // checksum → download link (expires)
  var urlsAt = 0;
  var host = Z.load('bgAlbumHost', null);
  var layers = [$('bgA'), $('bgB')], front = 0;
  var current = Z.load('bgCurrent', null), seqIndex = 0;
  var timer = null, changedAt = 0, albumError = '', loading = null;

  function save() { Z.save('background', cfg); }

  // ------------------------------------------------------------ what to show
  function all() { return cfg.source === 'icloud' && photos.length ? photos : PRESETS; }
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

  // ------------------------------------------------------------ drawing
  function applyLook() {
    document.body.dataset.bgfx = cfg.fx;
    var photo = cfg.source === 'icloud' && photos.length;
    var saverPhotos = photo && cfg.saver && Z.state.saverOn;
    document.body.classList.toggle('saver-photos', !!saverPhotos);
    document.documentElement.style.setProperty('--dim', saverPhotos ? .06 : photo ? cfg.dim : 0);
    document.documentElement.style.setProperty('--bg-hold', (Math.max(1, cfg.every || 15) * 60 + 30) + 's');
  }
  /** Shows an item; photos are fetched and decoded first so the change itself is smooth. */
  function show(item, instant) {
    if (!item) return Promise.resolve();
    var src = item.css ? null : urlFor(item.big);
    var ready = item.css ? Promise.resolve() : src ? decode(src) : refreshUrls().then(function () {
      src = urlFor(item.big);
      if (!src) throw new Error('Kein Link');
      return decode(src);
    });
    return ready.then(function () {
      var back = layers[1 - front], old = layers[front];
      if (item.css) { back.style.backgroundImage = ''; back.style.background = item.css; }
      else { back.style.background = ''; back.style.backgroundImage = 'url("' + src + '")'; }
      if (instant || cfg.fx === 'none') { back.style.transition = 'none'; old.style.transition = 'none'; }
      back.classList.remove('leave');
      void back.offsetWidth;                                   // start the transition from the hidden state
      back.classList.add('show');
      old.classList.remove('show');
      if (cfg.fx === 'slide') old.classList.add('leave');
      front = 1 - front;
      current = item.id;
      changedAt = Date.now();
      Z.save('bgCurrent', current);
      setTimeout(function () {                                 // free the old picture once it is invisible
        if (!old.classList.contains('show')) { old.style.background = ''; old.style.backgroundImage = ''; old.classList.remove('leave'); }
        back.style.transition = ''; old.style.transition = '';
      }, instant ? 50 : 2600);
      if (Z.state.settingsOpen) renderThumbs();
    }).catch(function () {
      urlsAt = 0;                                              // links expired or photo gone: next time fetch new links
    });
  }
  function decode(src) {
    var img = new Image();
    img.decoding = 'async';
    img.src = src;
    return img.decode ? img.decode() : new Promise(function (ok, fail) { img.onload = ok; img.onerror = fail; });
  }
  function next() { schedule(); return show(pickNext()); }
  function schedule() {
    clearTimeout(timer);
    if (cfg.every > 0) timer = setTimeout(next, cfg.every * 60000);
  }

  // ------------------------------------------------------------ iCloud shared album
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
          host = moved; Z.save('bgAlbumHost', host);           // the album lives on another server
          return post(token, path, body, (hops || 0) + 1);
        }
        if (r.status === 404) throw new Error('Album nicht gefunden – ist „Öffentliche Website“ an?');
        if (r.status >= 400 || !r.json) throw new Error('iCloud antwortet ' + r.status);
        return r.json;
      });
  }
  function loadAlbum() {
    var token = tokenOf(cfg.album);
    if (DEMO && cfg.album) return Promise.resolve(demoAlbum());
    if (!token && isNewAlbum(cfg.album)) return Promise.reject(new Error('Das ist ein Album im neuen Format (iOS 27). Apple bietet dafür keine öffentliche Website mehr, ' +
      'daher kann der Fernseher es nicht lesen. Ein älteres geteiltes Album (nicht aktualisiert) mit „Öffentliche Website“ funktioniert.'));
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
  /** Download links for all photos, in small batches; they expire after a while. */
  function refreshUrls() {
    if (DEMO || cfg.source !== 'icloud' || !photos.length) return Promise.resolve();
    if (Date.now() - urlsAt < URL_TTL) return Promise.resolve();
    if (loading) return loading;
    var token = tokenOf(cfg.album);
    if (!token) return Promise.resolve();
    var ids = photos.map(function (p) { return p.id; }), batches = [];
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
  function urlFor(ck) { return urls[ck] || null; }
  function connectAlbum() {
    $('bgAlbumState').textContent = 'Lade Album …';
    return loadAlbum().then(function (list) {
      if (!list.length) throw new Error('Keine Fotos im Album');
      photos = list; Z.save('bgPhotos', photos);
      urlsAt = 0; albumError = '';
      cfg.source = 'icloud'; save(); applyLook();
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
  function renderThumbs() {
    var list = all().slice(0, 30);
    var frag = document.createDocumentFragment();
    list.forEach(function (x) {
      var b = Z.el('button', 'thumb focusable' + (cfg.off.indexOf(x.id) >= 0 ? ' off' : '') + (x.id === current ? ' current' : ''));
      b.dataset.key = 'bgth:' + x.id;
      if (x.css) { b.style.background = x.css; b.appendChild(Z.el('span', '', x.name)); }
      else if (urlFor(x.thumb)) b.style.backgroundImage = 'url("' + urlFor(x.thumb) + '")';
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
  function renderSettings() {
    seg('bgSourceSeg', [['aeros', 'Aeros-Verläufe'], ['icloud', 'iCloud-Fotos']], cfg.source, function (v) {
      cfg.source = v; save(); applyLook();
      if (v === 'icloud' && !photos.length) { if (cfg.album) connectAlbum(); else $('bgAlbum').focus(); return; }
      refreshUrls().then(next);
    });
    $('bgAlbumRow').hidden = cfg.source !== 'icloud';
    $('bgAlbumState').textContent = albumError ? 'Fehler: ' + albumError
      : photos.length ? photos.length + ' Fotos' + (cfg.off.length ? ' · ' + cfg.off.length + ' ausgeschlossen' : '') : 'Noch kein Album verbunden';
    seg('bgEverySeg', EVERY, cfg.every, function (v) { cfg.every = v; save(); applyLook(); schedule(); });
    seg('bgOrderSeg', [['random', 'Zufällig'], ['sequence', 'Der Reihe nach']], cfg.order, function (v) { cfg.order = v; save(); });
    seg('bgFxSeg', FX, cfg.fx, function (v) { cfg.fx = v; save(); applyLook(); next(); });
    seg('bgDimSeg', DIM, cfg.dim, function (v) { cfg.dim = v; save(); applyLook(); });
    seg('bgSaverSeg', [[true, 'An'], [false, 'Aus']], cfg.saver, function (v) { cfg.saver = v; save(); applyLook(); });
    var cur = find(current);
    $('bgNowState').textContent = cur ? 'Jetzt: ' + (cur.name || 'Foto') + (cfg.every ? ' · wechselt alle ' + cfg.every + ' Min' : ' · wechselt beim Öffnen') : '';
    if (cfg.source === 'icloud') refreshUrls().then(renderThumbs); else renderThumbs();
  }

  // ------------------------------------------------------------ wiring
  $('bgAlbum').value = cfg.album;
  $('bgAlbumSave').addEventListener('click', function () {
    cfg.album = $('bgAlbum').value.trim();
    save();
    connectAlbum();
  });
  $('bgNext').addEventListener('click', function () { next().then(renderSettings); });
  Z.hooks.settings.push(renderSettings);
  Z.hooks.resume.push(function () {
    applyLook();
    var due = waitingForPhoto || cfg.every === 0 || (cfg.every > 0 && Date.now() - changedAt > cfg.every * 60000);
    waitingForPhoto = false;
    refreshUrls().then(function () { return due ? next() : schedule(); });
  });
  Z.hooks.pause.push(function () { clearTimeout(timer); timer = null; });
  Z.hooks.saver.push(function () { applyLook(); });

  // first picture right away, without a transition
  // (a saved photo needs fresh links first: start with a gradient, the photo follows on the first resume)
  applyLook();
  var first = find(current);
  var waitingForPhoto = !!(first && !first.css);
  show(first && first.css ? first : PRESETS[0], true);

  function demoAlbum() {
    var hues = [[210, 30], [20, 200], [160, 260], [280, 30], [340, 200], [190, 120], [40, 220], [250, 330]];
    return hues.map(function (h, i) {
      return { id: 'demo' + i, name: 'Foto ' + (i + 1), css: 'linear-gradient(135deg, hsl(' + h[0] + ',45%,32%), hsl(' + h[1] + ',50%,18%))' };
    });
  }
})();
