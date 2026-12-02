/* Zuhause – news card (tagesschau.de, free public API, no account) with topics to choose in the
 * settings, and a reader on the TV: OK opens the story, ▲▼ scroll, ◀▶ next/previous story. */
(function () {
  'use strict';

  var $ = Z.$;
  var BASE = 'https://www.tagesschau.de/api2u/';
  var TOPICS = [['top', 'Startseite'], ['inland', 'Inland'], ['ausland', 'Ausland'], ['wirtschaft', 'Wirtschaft'], ['sport', 'Sport'],
    ['wissen', 'Wissen'], ['investigativ', 'Investigativ'], ['berlin', 'Berlin']];
  var REFRESH_MS = 15 * 60 * 1000, ROTATE_MS = 15000;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);

  /** More outlets via their public RSS/Atom feeds (headline, teaser, picture; the full text opens on the phone). */
  var OUTLETS = [['tagesschau', 'tagesschau', ''], ['spiegel', 'SPIEGEL', 'https://www.spiegel.de/schlagzeilen/index.rss'],
    ['zeit', 'ZEIT', 'https://newsfeed.zeit.de/index'], ['sz', 'Süddeutsche', 'https://rss.sueddeutsche.de/rss/Topthemen'],
    ['faz', 'FAZ', 'https://www.faz.net/rss/aktuell/'], ['tsp', 'Tagesspiegel', 'https://www.tagesspiegel.de/contentexport/feed/home'],
    ['rbb', 'rbb24', 'https://www.rbb24.de/aktuell/index.xml/feed=rss.xml'], ['heise', 'heise', 'https://www.heise.de/rss/heise-top-atom.xml'],
    ['bbc', 'BBC', 'https://feeds.bbci.co.uk/news/rss.xml'], ['guardian', 'Guardian', 'https://www.theguardian.com/world/rss']];
  var outlets = Z.load('newsOutlets', ['tagesschau']);
  var topics = Z.load('newsTopics', ['top', 'inland', 'ausland']);
  var items = [], index = 0, lastLoad = 0, error = '';
  var timer = null, rotate = null, readerAt = -1;

  function urlFor(t) {
    return t === 'top' ? BASE + 'homepage/' : t === 'berlin' ? BASE + 'news/?regions=3' : BASE + 'news/?ressort=' + t;
  }
  function image(it, wide) {
    if (it._image) return it._image;
    var v = it.teaserImage && it.teaserImage.imageVariants;
    if (!v) return '';
    return wide ? v['16x9-960'] || v['16x9-640'] || v['16x9-1280'] || '' : v['16x9-640'] || v['16x9-512'] || v['16x9-960'] || '';
  }
  function text(node, names) {
    for (var i = 0; i < names.length; i++) {
      var n = node.getElementsByTagName(names[i])[0];
      if (n && n.textContent.trim()) return n.textContent.trim();
    }
    return '';
  }
  /** RSS 2.0 or Atom → our item shape. */
  function parseFeed(xmlText, name) {
    var xml = new DOMParser().parseFromString(xmlText || '', 'text/xml');
    var nodes = xml.getElementsByTagName('item');
    if (!nodes.length) nodes = xml.getElementsByTagName('entry');
    return Array.prototype.slice.call(nodes, 0, 25).map(function (n) {
      var link = text(n, ['link']);
      var ln = n.getElementsByTagName('link')[0];
      if (!link && ln) link = ln.getAttribute('href') || '';
      var desc = text(n, ['description', 'summary', 'content:encoded', 'content']);
      var img = '';
      var enc = n.getElementsByTagName('enclosure')[0];
      if (enc && /image/.test(enc.getAttribute('type') || 'image')) img = enc.getAttribute('url') || '';
      ['content', 'thumbnail'].forEach(function (t) {
        var m = n.getElementsByTagNameNS('*', t)[0];
        if (!img && m && m.getAttribute('url')) img = m.getAttribute('url');
      });
      if (!img) { var mm = /<img[^>]+src="([^"]+)"/i.exec(desc); if (mm) img = mm[1]; }
      var date = text(n, ['pubDate', 'published', 'updated', 'dc:date']);
      var d = new Date(date);
      return { title: clean(text(n, ['title'])), firstSentence: clean(desc).slice(0, 280), date: isNaN(d) ? '' : d.toISOString(),
        link: link.trim(), _image: /^https:/.test(img) ? img : '', _topic: name, source: name, details: '' };
    }).filter(function (it) { return it.title; });
  }
  function load() {
    lastLoad = Date.now();
    if (DEMO) { items = demo(); error = ''; render(); return Promise.resolve(); }
    var names = {};
    TOPICS.forEach(function (t) { names[t[0]] = t[1]; });
    var jobs = [];
    if (outlets.indexOf('tagesschau') >= 0) {
      topics.forEach(function (t) {
        jobs.push(Z.http('GET', urlFor(t), { Accept: 'application/json' }, null).then(function (r) {
          if (r.status >= 400 || !r.json) throw new Error('Nachrichten ' + r.status);
          return (r.json.news || []).filter(function (it) { return it.details && it.type !== 'video'; })
            .map(function (it) { it._topic = names[t]; it.source = 'tagesschau'; return it; });
        }).catch(function () { return []; }));
      });
    }
    OUTLETS.forEach(function (o) {
      if (!o[2] || outlets.indexOf(o[0]) < 0) return;
      jobs.push(Z.http('GET', o[2], { Accept: 'application/rss+xml, application/atom+xml, text/xml' }, null)
        .then(function (r) { return r.status < 400 ? parseFeed(r.text, o[1]) : []; }).catch(function () { return []; }));
    });
    return Promise.all(jobs).then(function (lists) {
      // newest first, but mix the outlets so one feed does not take every place
      var seen = {}, all = [];
      lists.forEach(function (list) { list.sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); }); });
      for (var round = 0; round < 25; round++) {
        lists.forEach(function (list) {
          var it = list[round];
          var id = it && (it.sophoraId || it.title);
          if (!it || seen[id]) return;
          seen[id] = true;
          all.push(it);
        });
      }
      if (all.length) { items = all.slice(0, 30); error = ''; } else if (!items.length) error = 'Keine Nachrichten erreichbar';
      index = 0;
      render();
    });
  }

  // ------------------------------------------------------------ card
  function esc(s) { return String(s || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ago(date) {
    var m = Math.round((Date.now() - new Date(date).getTime()) / 60000);
    if (!(m >= 0)) return '';
    return m < 60 ? 'vor ' + m + ' Min' : m < 1440 ? 'vor ' + Math.round(m / 60) + ' Std' : new Date(date).toLocaleDateString('de-DE');
  }
  function render() {
    var card = $('newsCard');
    if (!items.length) {
      card.innerHTML = '<div class="news-head"><span class="eyebrow">Nachrichten</span></div><div class="news-empty">' + (error || 'Wird geladen …') + '</div>';
      return;
    }
    if (card.dataset.size === 'L') {                      // tall: a list with pictures, like the iOS news widget
      card.innerHTML = '<div class="news-list-head"><span class="eyebrow">Nachrichten</span><span class="news-ago">OK lesen</span></div>' +
        items.slice(0, 6).map(function (it, k) {
          var img = image(it, false);
          return '<div class="news-row' + (k === index % 6 ? ' on' : '') + '"><span class="news-thumb"' + (img ? ' style="background-image:url(&quot;' + esc(img) + '&quot;)"' : '') + '></span>' +
            '<span class="news-row-text"><span class="news-src">' + esc(it.source || it._topic) + ' · ' + ago(it.date) + '</span><span class="news-row-title">' + esc(it.title) + '</span></span></div>';
        }).join('');
      card.setAttribute('aria-label', 'Nachrichten: ' + items[index % items.length].title + ' – OK zum Lesen');
      return;
    }
    var top = items[index % items.length], more = [];
    for (var i = 1; i <= 3; i++) more.push(items[(index + i) % items.length]);
    var img = image(top, card.dataset.size === 'L');
    card.innerHTML =
      (img && card.dataset.size !== 'S' ? '<div class="news-img" style="background-image:url(&quot;' + esc(img) + '&quot;)"></div>' : '') +
      '<div class="news-body">' +
        '<div class="news-meta"><span class="eyebrow accent">' + esc((top.source && top.source !== 'tagesschau' ? top.source + ' · ' : '') + (top.topline || top._topic || '')) + '</span><span class="news-ago">' + ago(top.date) + '</span></div>' +
        '<div class="news-title">' + esc(top.title) + '</div>' +
        '<div class="news-first">' + esc(top.firstSentence || '') + '</div>' +
        '<div class="news-more">' + more.map(function (m) { return '<span>' + esc(m.title) + '</span>'; }).join('') + '</div>' +
        '<div class="news-dots">' + items.slice(0, 6).map(function (_, k) { return '<i' + (k === index % 6 ? ' class="on"' : '') + '></i>'; }).join('') +
        '<span>OK lesen</span></div>' +
      '</div>';
    card.setAttribute('aria-label', 'Nachrichten: ' + top.title + ' – OK zum Lesen');
  }
  function startRotate() {
    clearInterval(rotate);
    rotate = setInterval(function () {
      if (Z.state.saverOn || document.activeElement === $('newsCard') || readerAt >= 0 || !items.length) return;
      index = (index + 1) % Math.min(items.length, 6);
      render();
    }, ROTATE_MS);
  }

  // ------------------------------------------------------------ reader
  function clean(html) {
    var d = document.createElement('div');
    d.innerHTML = html || '';
    return d.textContent.replace(/\s+/g, ' ').trim();
  }
  function openReader(i) {
    readerAt = (i + items.length) % items.length;
    var it = items[readerAt];
    var img = image(it, true);
    $('readerImg').style.backgroundImage = img ? 'url("' + img + '")' : '';
    $('readerImg').hidden = !img;
    $('readerTop').textContent = (it.topline || it._topic || '') + (it.date ? ' · ' + ago(it.date) : '');
    $('readerTitle').textContent = it.title;
    $('readerText').innerHTML = '<p class="lead">' + esc(it.firstSentence || '') + '</p><p class="sub">Lädt …</p>';
    $('readerText').scrollTop = 0;
    Z.overlay($('reader'), closeReader);
    var fill = function (content) {
      if (readerAt < 0 || items[readerAt] !== it) return;
      var html = (content || []).filter(function (c) { return c.value && (c.type === 'text' || c.type === 'headline'); }).map(function (c) {
        var t = clean(c.value);
        return t ? (c.type === 'headline' ? '<h3>' + esc(t) + '</h3>' : '<p>' + esc(t) + '</p>') : '';
      }).join('');
      $('readerText').innerHTML = html || '<p>' + esc(it.firstSentence || '') + '</p>';
    };
    $('readerQr').hidden = true;
    if (!it.details) {
      $('readerText').innerHTML = '<p class="lead">' + esc(it.firstSentence || '') + '</p><p class="sub">Den ganzen Artikel auf dem Handy lesen: QR-Code scannen.</p>';
      if (it.link && window.qrcode) {
        var qr = qrcode(0, 'M'); qr.addData(it.link); qr.make();
        $('readerQr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
        $('readerQr').hidden = false;
      }
      return;
    }
    if (DEMO) return fill(it.content);
    Z.http('GET', it.details, { Accept: 'application/json' }, null).then(function (r) { fill(r.json && r.json.content); })
      .catch(function () { fill(null); });
  }
  function closeReader() { readerAt = -1; }

  // ------------------------------------------------------------ settings
  function renderSettings() {
    var frag = document.createDocumentFragment();
    TOPICS.forEach(function (t) {
      var on = topics.indexOf(t[0]) >= 0;
      var b = Z.el('button', 'seg-btn focusable' + (on ? ' on' : ''), t[1]);
      b.dataset.key = 'news:' + t[0];
      b.addEventListener('click', function () {
        var i = topics.indexOf(t[0]);
        if (i >= 0) { if (topics.length > 1) topics.splice(i, 1); } else topics.push(t[0]);
        Z.save('newsTopics', topics);
        Z.keepFocus(renderSettings);
        load();
      });
      frag.appendChild(b);
    });
    Z.replace($('newsTopics'), frag);
    var of = document.createDocumentFragment();
    OUTLETS.forEach(function (o) {
      var on = outlets.indexOf(o[0]) >= 0;
      var b = Z.el('button', 'seg-btn focusable' + (on ? ' on' : ''), o[1]);
      b.dataset.key = 'outlet:' + o[0];
      b.addEventListener('click', function () {
        var i = outlets.indexOf(o[0]);
        if (i >= 0) { if (outlets.length > 1) outlets.splice(i, 1); } else outlets.push(o[0]);
        Z.save('newsOutlets', outlets);
        Z.keepFocus(renderSettings);
        load();
      });
      of.appendChild(b);
    });
    Z.replace($('newsOutlets'), of);
    $('newsTopicsRow').hidden = outlets.indexOf('tagesschau') < 0;
    $('newsState').textContent = items.length ? items.length + ' Meldungen · zuletzt ' + new Date(lastLoad).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : error || '–';
  }

  // ------------------------------------------------------------ wiring
  $('newsCard').addEventListener('click', function () { if (items.length) openReader(index); else load(); });
  $('newsCard').addEventListener('wresize', render);
  $('readerPrev').addEventListener('click', function () { openReader(readerAt - 1); });
  $('readerNext').addEventListener('click', function () { openReader(readerAt + 1); });
  $('readerClose').addEventListener('click', function () { Z.closeOverlay(); });
  Z.hooks.settings.push(renderSettings);
  Z.hooks.cardOptions.news = function () {
    return [{ label: 'Nächste Meldung', icon: 'moveRight', run: function () { index = (index + 1) % items.length; render(); } },
      { label: 'Themen wählen', icon: 'sliders', run: function () { Z.openSettings(null, 'news'); } },
      { label: 'Aktualisieren', icon: 'refresh', run: load }];
  };
  Z.hooks.resume.push(function () {
    render();
    if (Date.now() - lastLoad > REFRESH_MS) load();
    clearInterval(timer);
    timer = setInterval(load, REFRESH_MS);
    startRotate();
  });
  Z.hooks.pause.push(function () { clearInterval(timer); clearInterval(rotate); timer = rotate = null; });

  function demo() {
    var t = Date.now();
    var lorem = [{ type: 'text', value: '<p>Beispieltext für die Vorschau im Browser. Auf dem Fernseher steht hier der vollständige Artikel von tagesschau.de.</p>' },
      { type: 'headline', value: '<h2>Zwischenüberschrift</h2>' }, { type: 'text', value: '<p>Mit ▲ und ▼ scrollen, mit ◀ und ▶ zur vorherigen oder nächsten Meldung.</p>' }];
    return [['Inland', 'Bundestag berät über den Haushalt für das kommende Jahr'], ['Ausland', 'Gipfeltreffen in Brüssel beginnt'],
      ['Wirtschaft', 'Inflation sinkt leicht im November'], ['Sport', 'Union Berlin gewinnt Heimspiel'], ['Wissen', 'Neue Daten zum Klimawandel'],
      ['Berlin', 'BVG erweitert Nachtverkehr am Wochenende']].map(function (a, i) {
      return { title: a[1], topline: a[0], firstSentence: 'Kurzfassung der Meldung als erster Satz – so erscheint sie auch auf dem Fernseher.', date: new Date(t - (i + 1) * 23 * 60000).toISOString(),
        details: 'demo', content: lorem, teaserImage: { imageVariants: {
          '16x9-640': 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="hsl(' + (210 + i * 30) + ',35%,32%)"/></svg>'),
          '16x9-960': 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="hsl(' + (210 + i * 30) + ',35%,32%)"/></svg>') } } };
    });
  }
})();
