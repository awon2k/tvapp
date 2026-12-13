/* TV2K – Sonos speakers, directly in the home network (no account, no cloud).
 * Finds speakers with SSDP, shows what is playing with cover, play/pause/skip, volume,
 * and for portable speakers (Roam, Move) the battery – with a reminder below 10 %.
 * A Roam on battery goes to sleep after a while; it then shows as "schläft". */
(function () {
  'use strict';

  var $ = Z.$;
  var POLL_MS = 10000;
  var LOW = 10;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);

  var speakers = Z.load('sonosSpeakers', []);   // [{ip, room, model, uuid}]
  var info = {};                                // ip -> {state, title, artist, art, volume, battery, charging, asleep}
  var pollTimer = null;
  var lastLowWarning = 0;

  var CONTROL = {
    AVTransport: '/MediaRenderer/AVTransport/Control',
    RenderingControl: '/MediaRenderer/RenderingControl/Control',
    ContentDirectory: '/MediaServer/ContentDirectory/Control'
  };

  // ------------------------------------------------------------ network
  function soap(ip, service, action, args) {
    if (DEMO) return Promise.resolve(demoSoap(action, args));
    var body = '<?xml version="1.0" encoding="utf-8"?>' +
      '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
      '<s:Body><u:' + action + ' xmlns:u="urn:schemas-upnp-org:service:' + service + ':1">' + (args || '') +
      '</u:' + action + '></s:Body></s:Envelope>';
    return Z.http('POST', 'http://' + ip + ':1400' + CONTROL[service], {
      'Content-Type': 'text/xml; charset="utf-8"',
      'SOAPACTION': '"urn:schemas-upnp-org:service:' + service + ':1#' + action + '"'
    }, body).then(function (r) {
      if (r.status >= 400) throw new Error('Sonos ' + r.status);
      return xml(r.text);
    });
  }
  function get(ip, path) {
    if (DEMO) return Promise.resolve(demoGet(path));
    return Z.http('GET', 'http://' + ip + ':1400' + path, {}, null).then(function (r) {
      if (r.status >= 400) throw new Error('Sonos ' + r.status);
      return xml(r.text);
    });
  }
  function secs(t) { var p = String(t || '').split(':').map(Number); return p.length === 3 && !p.some(isNaN) ? p[0] * 3600 + p[1] * 60 + p[2] : 0; }
  function xml(text) { return new DOMParser().parseFromString(text || '', 'text/xml'); }
  function tag(doc, name) { var e = doc && doc.getElementsByTagName(name)[0]; return e ? e.textContent : ''; }
  var I0 = '<InstanceID>0</InstanceID>';

  // ------------------------------------------------------------ discovery
  function scan() {
    $('sonosState').textContent = 'Suche im WLAN …';
    var find = DEMO ? Promise.resolve(['http://192.168.1.50:1400/xml/device_description.xml'])
      : Z.nativeAsync('discover', 'urn:schemas-upnp-org:device:ZonePlayer:1', 3500).then(JSON.parse);
    return find.then(function (locations) {
      var ips = [];
      locations.forEach(function (l) {
        var m = /^http:\/\/([\d.]+):1400\//.exec(l);
        if (m && ips.indexOf(m[1]) < 0) ips.push(m[1]);
      });
      return Promise.all(ips.map(function (ip) {
        return get(ip, '/xml/device_description.xml').then(function (d) {
          var icon = /<iconList>[\s\S]*?<url>([^<]+)<\/url>/.exec(d);                 // the speaker's own product picture
          return { ip: ip, room: tag(d, 'roomName') || 'Sonos', model: tag(d, 'displayName') || tag(d, 'modelName'), uuid: tag(d, 'UDN'),
            icon: icon ? 'http://' + ip + ':1400' + (icon[1].charAt(0) === '/' ? '' : '/') + icon[1] : '' };
        }).catch(function () { return null; });
      }));
    }).then(function (list) {
      speakers = list.filter(Boolean).filter(function (s) { return !/sub|bridge|boost/i.test(s.model); });
      Z.save('sonosSpeakers', speakers);
      renderSettings();
      render();
      refresh();
      Z.toast(speakers.length ? speakers.length + ' Sonos-Lautsprecher gefunden' : 'Kein Sonos gefunden – ist der Lautsprecher wach?');
    }).catch(function (e) {
      $('sonosState').textContent = 'Fehler: ' + e.message;
    });
  }

  // ------------------------------------------------------------ state
  function isPortable(sp) { return /roam|move/i.test(sp.model || ''); }
  function readSpeaker(sp) {
    var i = info[sp.ip] || (info[sp.ip] = {});
    var jobs = [
      soap(sp.ip, 'AVTransport', 'GetTransportInfo', I0).then(function (d) { i.state = tag(d, 'CurrentTransportState'); }),
      soap(sp.ip, 'AVTransport', 'GetPositionInfo', I0).then(function (d) {
        var meta = xml(tag(d, 'TrackMetaData'));
        i.title = tag(meta, 'dc:title') || tag(meta, 'r:streamContent');
        i.artist = tag(meta, 'dc:creator') || tag(meta, 'upnp:album');
        var art = tag(meta, 'upnp:albumArtURI');
        i.art = art ? (art.indexOf('http') === 0 ? art : 'http://' + sp.ip + ':1400' + art) : '';
        i.album = tag(meta, 'upnp:album');
        if (tag(meta, 'dc:creator')) i.artist = tag(meta, 'dc:creator');
        i.track = +tag(d, 'Track') || 0;
        i.dur = secs(tag(d, 'TrackDuration'));
        i.rel = secs(tag(d, 'RelTime'));
        i.relAt = Date.now();
        i.radio = /^x-sonosapi-stream|^x-rincon-mp3radio|^aac:|^hls-radio/.test(tag(d, 'TrackURI'));
        if (/^x-sonos-htastream|^x-rincon-stream/.test(tag(d, 'TrackURI'))) { i.title = 'TV / Line-In'; i.artist = ''; i.line = true; } else i.line = false;
        var tu = tag(d, 'TrackURI');                                          // v49.2: how it plays – AirPlay and Spotify Connect both come as x-sonos-vli
        i.via = /airplay/i.test(tu) ? 'airplay' : /bluetooth/i.test(tu) ? 'bluetooth' : i.line ? 'line' : /spotify/i.test(tu) ? 'spotify' : tu ? 'sonos' : '';
      }),
      soap(sp.ip, 'RenderingControl', 'GetVolume', I0 + '<Channel>Master</Channel>').then(function (d) { i.volume = +tag(d, 'CurrentVolume'); })
    ];
    if (isPortable(sp)) {
      jobs.push(get(sp.ip, '/status/batterystatus').then(function (d) {
        var data = d.getElementsByTagName('Data');
        for (var k = 0; k < data.length; k++) {
          var n = data[k].getAttribute('name');
          if (n === 'Level') i.battery = +data[k].textContent;
          if (n === 'PowerSource') i.charging = data[k].textContent !== 'BATTERY';
        }
      }).catch(function () { /* older firmware: no battery page */ }));
    }
    return Promise.all(jobs).then(function () { i.asleep = false; }, function () { i.asleep = true; });
  }
  var awayRead = 0;
  function refresh() {
    if (!speakers.length) return Promise.resolve();
    if (Z.houseMode && Z.houseMode('away')) { if (Date.now() - awayRead < 120000) return Promise.resolve(); awayRead = Date.now(); }   // v48.4
    return Promise.all(speakers.map(readSpeaker)).then(function () {
      render(); checkBattery();
      if (Z.state.page === 'musik' && heroSpeaker()) return readHero(heroSpeaker()).then(renderHero);
    });
  }
  function checkBattery() {
    speakers.forEach(function (sp) {
      var i = info[sp.ip];
      if (!i || i.asleep || i.battery == null || i.charging || i.battery >= LOW) return;
      if (Date.now() - lastLowWarning < 60 * 60 * 1000) return;     // at most once an hour
      lastLowWarning = Date.now();
      Z.toast(sp.room + ': Sonos-Akku bei ' + i.battery + ' % – bitte aufladen');
    });
  }

  // ------------------------------------------------------------ actions
  function act(sp, fn) {
    fn().then(function () { setTimeout(function () { readSpeaker(sp).then(render); }, 400); })
      .catch(function (e) { Z.toast(sp.room + ': ' + e.message); });
  }
  function toggle(sp) {
    var i = info[sp.ip] || {};
    var playing = i.state === 'PLAYING';
    i.state = playing ? 'PAUSED_PLAYBACK' : 'PLAYING';
    render();
    act(sp, function () { return soap(sp.ip, 'AVTransport', playing ? 'Pause' : 'Play', I0 + (playing ? '' : '<Speed>1</Speed>')); });
  }
  Z.sonosMain = function () {
    var sp = speakers[0];
    if (!sp) return null;
    var i = info[sp.ip] || {};
    return { name: sp.room, title: [i.title, i.artist].filter(Boolean).join(' · '), track: i.title || '', artist: i.artist || '', art: i.line ? '' : i.art || '', playing: i.state === 'PLAYING', toggle: function () { toggle(sp); }, next: function () { skip(sp, 1); }, prev: function () { skip(sp, -1); } };
  };
  function skip(sp, dir) { act(sp, function () { return soap(sp.ip, 'AVTransport', dir > 0 ? 'Next' : 'Previous', I0); }); }
  function volume(sp, step) {
    var i = info[sp.ip] || {};
    var v = Math.max(0, Math.min(100, (i.volume || 0) + step));
    i.volume = v;
    render();
    act(sp, function () { return soap(sp.ip, 'RenderingControl', 'SetVolume', I0 + '<Channel>Master</Channel><DesiredVolume>' + v + '</DesiredVolume>'); });
  }

  // ------------------------------------------------------------ UI
  function roundBtn(key, name, label, big, run) {
    var b = Z.el('button', 'round focusable' + (big ? ' big' : ''));
    b.dataset.key = key;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon(name);
    b.addEventListener('click', run);
    return b;
  }
  function card(sp) {
    var i = info[sp.ip] || {};
    var c = Z.el('div', 'speaker' + (i.asleep ? ' asleep' : ''));
    c.dataset.ip = sp.ip;
    var art = Z.el('img', 'sp-art');
    art.alt = '';
    if (i.art && !i.asleep) art.src = i.art;
    art.onerror = function () { art.removeAttribute('src'); };
    c.appendChild(art);

    var text = Z.el('div', 'sp-text');
    var room = Z.el('div', 'sp-room');
    room.appendChild(document.createTextNode(sp.room + (sp.model ? ' · ' + sp.model : '')));
    if (i.battery != null && !i.asleep) {
      var low = i.battery < LOW && !i.charging;
      var bat = Z.el('span', 'bat' + (low ? ' low' : i.charging ? ' charging' : ''));
      bat.innerHTML = icon(i.charging ? 'batteryCharging' : low ? 'batteryLow' : 'battery');
      bat.appendChild(document.createTextNode(i.battery + ' %'));
      room.appendChild(bat);
    }
    text.appendChild(room);
    var playing = i.state === 'PLAYING';
    text.appendChild(Z.el('div', 'sp-title', i.asleep ? 'Schläft' : (i.title || (playing ? 'Läuft' : 'Nichts in der Wiedergabe'))));
    text.appendChild(Z.el('div', 'sp-artist', i.asleep ? 'Zum Aufwecken eine Taste am Lautsprecher drücken oder aufladen' : (i.artist || '')));
    c.appendChild(text);

    if (!i.asleep) {
      var ctr = Z.el('div', 'sp-controls');
      ctr.appendChild(roundBtn('sp:' + sp.ip + ':prev', 'prev', 'Zurück', false, function () { skip(sp, -1); }));
      ctr.appendChild(roundBtn('sp:' + sp.ip + ':toggle', playing ? 'pause' : 'play', playing ? 'Pause' : 'Abspielen', true, function () { toggle(sp); }));
      ctr.appendChild(roundBtn('sp:' + sp.ip + ':next', 'next', 'Weiter', false, function () { skip(sp, 1); }));
      ctr.appendChild(roundBtn('sp:' + sp.ip + ':vdown', 'minus', 'Leiser', false, function () { volume(sp, -3); }));
      ctr.appendChild(Z.el('span', 'vol', i.volume != null ? String(i.volume) : '–'));
      ctr.appendChild(roundBtn('sp:' + sp.ip + ':vup', 'plus', 'Lauter', false, function () { volume(sp, 3); }));
      c.appendChild(ctr);
    }
    return c;
  }
  function render() {
    Z.music.sonos = speakers.length;
    Z.setWidgetEmpty('music', !(Z.music.sonos + Z.music.upnp));
    Z.keepFocus(function () {
      var frag = document.createDocumentFragment();
      speakers.forEach(function (sp) { frag.appendChild(card(sp)); });
      Z.replace($('speakers'), frag);
    });
    Z.renderStatus();
  }
  function renderSettings() {
    $('sonosState').textContent = speakers.length
      ? speakers.map(function (s) { return s.room + ' (' + s.model + ')'; }).join(', ')
      : 'Noch keine gefunden. Lautsprecher muss im WLAN sein (einmal in der Sonos App eingerichtet) und wach.';
    $('sonosScan').textContent = speakers.length ? 'Erneut suchen' : 'Im WLAN suchen';
  }

  Z.hooks.status.push(function () {
    var parts = [];
    var chipDot = 'warm';
    speakers.forEach(function (sp) {
      var i = info[sp.ip];
      if (!i || i.asleep) return;
      if (i.battery != null && i.battery < LOW && !i.charging) { parts.push(sp.room + ': Akku ' + i.battery + ' %'); chipDot = 'off'; }
      else if (i.state === 'PLAYING') parts.push(sp.room + ' · Sonos spielt');
    });
    if (!parts.length) return null;
    var playing = speakers.filter(function (sp) { return info[sp.ip] && info[sp.ip].state === 'PLAYING'; })[0];
    return {
      chip: parts.join(' · '), chipDot: chipDot, secondary: true,
      saver: playing ? playing.room + ': ' + (info[playing.ip].title || 'Musik') : ''
    };
  });

  $('sonosScan').addEventListener('click', scan);

  // Volume keys on a speaker card change that speaker's volume
  Z.hooks.volume.push(function (a, dir) {
    var card = a && a.closest ? a.closest('.speaker') : null;
    if (!card) return false;
    var sp = speakers.filter(function (x) { return x.ip === card.dataset.ip; })[0];
    if (!sp || (info[sp.ip] || {}).asleep) return false;
    volume(sp, dir * 2);
    return true;
  });
  Z.hooks.cardOptions.music = function (a) {
    var card = a && a.closest ? a.closest('.speaker') : null;
    var sp = card && speakers.filter(function (x) { return x.ip === card.dataset.ip; })[0];
    return [{ label: 'Ton-Seite öffnen', icon: 'volume', run: function () { Z.showPage('musik', true); } },
      { label: 'Aktualisieren', icon: 'refresh', run: function () { refresh(); } }]
      .concat(sp ? [] : []);
  };
  Z.hooks.settings.push(renderSettings);
  Z.hooks.resume.push(function () {
    render();
    refresh();
    clearInterval(pollTimer);
    pollTimer = setInterval(refresh, POLL_MS);
  });
  Z.hooks.pause.push(function () { clearInterval(pollTimer); pollTimer = null; });

  // ------------------------------------------------------------ browser demo (?demo)
  var demoState = 'PLAYING', demoVolume = 24;
  // ------------------------------------------------------------ Musik page: big "now playing" with everything a player needs
  var heroTimer = null, queue = [], queueFor = '';
  function heroSpeaker() { return speakers.length ? target() : null; }
  /** Extra details only for the speaker shown big: mute, shuffle/repeat and what comes next. */
  function readHero(sp) {
    var i = info[sp.ip] || (info[sp.ip] = {});
    return Promise.all([
      soap(sp.ip, 'RenderingControl', 'GetMute', I0 + '<Channel>Master</Channel>').then(function (d) { i.muted = tag(d, 'CurrentMute') === '1'; }).catch(function () {}),
      soap(sp.ip, 'AVTransport', 'GetTransportSettings', I0).then(function (d) { i.mode = tag(d, 'PlayMode') || 'NORMAL'; }).catch(function () {}),
      soap(sp.ip, 'ContentDirectory', 'Browse', '<ObjectID>Q:0</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>dc:title,dc:creator,upnp:albumArtURI</Filter>' +
        '<StartingIndex>' + (i.track || 0) + '</StartingIndex><RequestedCount>6</RequestedCount><SortCriteria></SortCriteria>').then(function (d) {
        var didl = xml(tag(d, 'Result'));
        queue = Array.prototype.map.call(didl.getElementsByTagName('item'), function (it) {
          var g = function (n) { var e = it.getElementsByTagName(n)[0]; return e ? e.textContent : ''; };
          var art = g('upnp:albumArtURI');
          return { title: g('dc:title'), artist: g('dc:creator'), art: art ? (art.indexOf('http') === 0 ? art : 'http://' + sp.ip + ':1400' + art) : '' };
        });
        queueFor = sp.ip;
      }).catch(function () { queue = []; })
    ]);
  }
  function fmt(t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  var MODES = { NORMAL: [false, 0], REPEAT_ALL: [false, 1], REPEAT_ONE: [false, 2], SHUFFLE_NOREPEAT: [true, 0], SHUFFLE: [true, 1], SHUFFLE_REPEAT_ONE: [true, 2] };
  function modeFor(shuffle, repeat) { for (var k in MODES) if (MODES[k][0] === shuffle && MODES[k][1] === repeat) return k; return 'NORMAL'; }
  function setMode(sp, shuffle, repeat) {
    var i = info[sp.ip] || {};
    i.mode = modeFor(shuffle, repeat);
    renderHero();
    act(sp, function () { return soap(sp.ip, 'AVTransport', 'SetPlayMode', I0 + '<NewPlayMode>' + i.mode + '</NewPlayMode>'); });
  }
  function hbtn(key, ic, label, run, cls) {
    var b = Z.el('button', 'round focusable' + (cls ? ' ' + cls : ''));
    b.dataset.key = 'np:' + key;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon(ic);
    b.addEventListener('click', run);
    return b;
  }
  function renderHero() {
    var box = $('npHero');
    if (!box) return;
    var sp = heroSpeaker(), tv = Z.tvMedia && Z.tvMedia.get();
    var i = sp ? info[sp.ip] || {} : {};
    // music on this Fire TV (Spotify app …) wins while Sonos is quiet
    var useTv = tv && tv.title && (!sp || i.state !== 'PLAYING') && tv.playing;
    box.hidden = !sp && !tv;
    if (box.hidden) return;
    Z.keepFocus(function () {
      box.innerHTML = '';
      var title = useTv ? tv.title : i.title || (sp ? 'Nichts in der Warteschlange' : '');
      var artist = useTv ? tv.artist || tv.app : [i.artist, i.album].filter(Boolean).join(' · ');
      var art = useTv ? tv.art : i.art;
      var playing = useTv ? tv.playing : i.state === 'PLAYING';
      var left = Z.el('div', 'np-art');
      if (art) { var im = document.createElement('img'); im.alt = ''; im.src = art; im.onerror = function () { im.remove(); }; left.appendChild(im); }
      else left.innerHTML = icon('music');
      box.appendChild(left);
      var mid = Z.el('div', 'np-main');
      mid.innerHTML = '<div class="eyebrow">' + (playing ? 'Läuft gerade' : 'Pausiert') + ' · ' + (useTv ? tv.app + ' auf diesem Fernseher' : sp.room) + '</div>' +
        '<div class="np-title"></div><div class="np-artist"></div>';
      mid.querySelector('.np-title').textContent = title;
      mid.querySelector('.np-artist').textContent = artist;
      if (!useTv && i.dur) {
        var pos = Math.min(i.dur, i.rel + (playing ? (Date.now() - i.relAt) / 1000 : 0));
        var bar = Z.el('div', 'np-progress');
        bar.innerHTML = '<span id="npPos">' + fmt(pos) + '</span><div class="np-bar"><i id="npBar" style="width:' + (pos / i.dur * 100).toFixed(1) + '%"></i></div><span>' + fmt(i.dur) + '</span>';
        mid.appendChild(bar);
      } else if (!useTv && i.radio) mid.appendChild(Z.el('div', 'np-live', 'Radio · live'));
      var ctr = Z.el('div', 'np-controls');
      if (useTv) {
        ctr.appendChild(hbtn('prev', 'prev', 'Zurück', function () { Z.tvMedia.action('previous'); }));
        ctr.appendChild(hbtn('toggle', playing ? 'pause' : 'play', playing ? 'Pause' : 'Abspielen', function () { Z.tvMedia.action('toggle'); }, 'big'));
        ctr.appendChild(hbtn('next', 'next', 'Weiter', function () { Z.tvMedia.action('next'); }));
      } else {
        var m = MODES[i.mode || 'NORMAL'] || [false, 0];
        ctr.appendChild(hbtn('shuffle', 'shuffle', 'Zufall', function () { setMode(sp, !m[0], m[1]); }, m[0] ? 'on' : ''));
        ctr.appendChild(hbtn('prev', 'prev', 'Zurück', function () { skip(sp, -1); }));
        ctr.appendChild(hbtn('toggle', playing ? 'pause' : 'play', playing ? 'Pause' : 'Abspielen', function () { toggle(sp); }, 'big'));
        ctr.appendChild(hbtn('next', 'next', 'Weiter', function () { skip(sp, 1); }));
        ctr.appendChild(hbtn('repeat', 'repeat', 'Wiederholen', function () { setMode(sp, m[0], (m[1] + 1) % 3); }, m[1] ? 'on' : ''));
        ctr.appendChild(Z.el('span', 'np-gap'));
        ctr.appendChild(hbtn('vdown', 'minus', 'Leiser', function () { volume(sp, -3); }));
        ctr.appendChild(Z.el('span', 'np-vol', (i.muted ? 'Stumm' : (i.volume != null ? i.volume : '–'))));
        ctr.appendChild(hbtn('vup', 'plus', 'Lauter', function () { volume(sp, 3); }));
        ctr.appendChild(hbtn('mute', i.muted ? 'volumeOff' : 'volume', 'Stumm', function () {
          i.muted = !i.muted; renderHero();
          act(sp, function () { return soap(sp.ip, 'RenderingControl', 'SetMute', I0 + '<Channel>Master</Channel><DesiredMute>' + (i.muted ? 1 : 0) + '</DesiredMute>'); });
        }, i.muted ? 'on' : ''));
      }
      mid.appendChild(ctr);
      var extra = Z.el('div', 'np-extra');
      if (title && !i.line) extra.appendChild(pill('np:video', 'play', 'Musikvideo auf YouTube', function () { openVideo(title + ' ' + (useTv ? tv.artist || '' : i.artist || '')); }));
      if (sp && speakers.length > 1 && !useTv) extra.appendChild(pill('np:room', 'speaker', 'Raum: ' + sp.room, function () { $('favTarget').click(); renderHero(); }));
      mid.appendChild(extra);
      box.appendChild(mid);
      // up next (Sonos queue)
      var next = queueFor === (sp && sp.ip) && !useTv ? queue.slice(1, 6) : [];
      if (next.length) {
        var q = Z.el('div', 'np-queue');
        q.appendChild(Z.el('div', 'eyebrow', 'Als Nächstes'));
        next.forEach(function (t, k) {
          var r = Z.el('div', 'np-q');
          r.innerHTML = '<span class="np-q-art">' + (t.art ? '<img alt="" src="' + t.art.replace(/"/g, '&quot;') + '">' : icon('music')) + '</span><span class="np-q-t"><b></b><span></span></span>';
          r.querySelector('b').textContent = t.title;
          r.querySelector('.np-q-t span').textContent = t.artist || '';
          var img = r.querySelector('img'); if (img) img.onerror = function () { img.remove(); };
          q.appendChild(r);
        });
        box.appendChild(q);
      }
    });
  }
  function pill(key, ic, label, run) {
    var b = Z.el('button', 'btn focusable');
    b.dataset.key = key;
    b.innerHTML = icon(ic) + '<span>' + label + '</span>';
    b.addEventListener('click', run);
    return b;
  }
  function openVideo(q) {
    if (window.Android && Android.openYouTube) { if (!Android.openYouTube(q)) Z.toast('YouTube-App nicht gefunden'); }
    else Z.toast('YouTube: ' + q);
  }
  function tickHero() {                                     // move the progress bar between two Sonos polls
    var sp = heroSpeaker(); if (!sp) return;
    var i = info[sp.ip] || {};
    if (i.state !== 'PLAYING' || !i.dur || !$('npBar')) return;
    var pos = Math.min(i.dur, i.rel + (Date.now() - i.relAt) / 1000);
    $('npBar').style.width = (pos / i.dur * 100).toFixed(1) + '%';
    $('npPos').textContent = fmt(pos);
  }
  function heroLoop() {
    clearInterval(heroTimer);
    heroTimer = setInterval(function () {
      if (Z.state.page !== 'musik') { clearInterval(heroTimer); heroTimer = null; return; }
      tickHero();
    }, 1000);
  }
  Z.hooks.page.push(function (name) {
    if (name !== 'musik') return;
    renderHero(); heroLoop();
    var sp = heroSpeaker();
    if (sp) readSpeaker(sp).then(function () { return readHero(sp); }).then(renderHero);
  });
  // for the phone
  Z.sonos = {
    list: function () {
      return speakers.map(function (sp) { var i = info[sp.ip] || {}; return { ip: sp.ip, room: sp.room, model: sp.model, icon: sp.icon || '', title: i.title || '', artist: i.artist || '', art: i.art || '',
        playing: i.state === 'PLAYING', volume: i.volume, muted: !!i.muted, battery: i.battery, asleep: !!i.asleep, via: i.via || '' }; });
    },
    favs: function () { return favs.map(function (f) { return { title: f.title, kind: f.kind, art: f.art }; }); },
    playFav: function (k, ip) { var f = favs[k]; if (!f) return; if (ip) { var sp = speakers.filter(function (x) { return x.ip === ip; })[0]; if (sp) favTarget = sp.room; } playFav(f); },
    act: function (ip, what, value) {
      var sp = speakers.filter(function (x) { return x.ip === ip; })[0];
      if (!sp) return;
      if (what === 'toggle') toggle(sp);
      else if (what === 'next') skip(sp, 1);
      else if (what === 'prev') skip(sp, -1);
      else if (what === 'volume') {
        var i = info[sp.ip] || (info[sp.ip] = {}); i.volume = Math.max(0, Math.min(100, +value));
        act(sp, function () { return soap(sp.ip, 'RenderingControl', 'SetVolume', I0 + '<Channel>Master</Channel><DesiredVolume>' + i.volume + '</DesiredVolume>'); });
      }
    }
  };
  Z.sonosHero = { refresh: function () { var sp = heroSpeaker(); if (sp) return readHero(sp).then(renderHero); } };

  // ------------------------------------------------------------ Sonos favourites (radio, playlists, albums – as in the Sonos app)
  var favs = Z.load('sonosFavs', []), favTarget = Z.load('sonosFavTarget', '');
  function esc(v) { return String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function loadFavs() {
    var sp = speakers.filter(function (x) { return !(info[x.ip] || {}).asleep; })[0];
    if (!sp) return Promise.resolve();
    return soap(sp.ip, 'ContentDirectory', 'Browse', '<ObjectID>FV:2</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag>' +
      '<Filter>dc:title,res,upnp:albumArtURI,r:description,r:resMD,upnp:class</Filter><StartingIndex>0</StartingIndex><RequestedCount>60</RequestedCount><SortCriteria></SortCriteria>')
      .then(function (d) {
        var didl = xml(tag(d, 'Result'));
        favs = Array.prototype.map.call(didl.getElementsByTagName('item'), function (it) {
          var g = function (n) { var e = it.getElementsByTagName(n)[0]; return e ? e.textContent : ''; };
          var art = g('upnp:albumArtURI') || g('albumArtURI');
          if (art && art.charAt(0) === '/') art = 'http://' + sp.ip + ':1400' + art;
          return { title: g('dc:title') || g('title'), uri: g('res'), meta: g('r:resMD') || g('resMD'), art: /^https?:/.test(art) ? art : '',
            kind: g('r:description') || g('description') };
        }).filter(function (f) { return f.uri; });
        Z.save('sonosFavs', favs);
        renderFavs();
      }).catch(function () { renderFavs(); });
  }
  function target() {
    return speakers.filter(function (x) { return x.room === favTarget; })[0]
      || speakers.filter(function (x) { return (info[x.ip] || {}).state === 'PLAYING'; })[0] || speakers[0];
  }
  function playFav(f) {
    var sp = target();
    if (!sp) return;
    var uuid = String(sp.uuid || '').replace(/^uuid:/, '');
    var container = /^x-rincon-cpcontainer:/.test(f.uri) || /container/.test(f.meta || '');
    var job = container
      ? soap(sp.ip, 'AVTransport', 'RemoveAllTracksFromQueue', I0)
        .then(function () { return soap(sp.ip, 'AVTransport', 'AddURIToQueue', I0 + '<EnqueuedURI>' + esc(f.uri) + '</EnqueuedURI><EnqueuedURIMetaData>' + esc(f.meta) + '</EnqueuedURIMetaData><DesiredFirstTrackNumberEnqueued>0</DesiredFirstTrackNumberEnqueued><EnqueueAsNext>0</EnqueueAsNext>'); })
        .then(function () { return soap(sp.ip, 'AVTransport', 'SetAVTransportURI', I0 + '<CurrentURI>x-rincon-queue:' + esc(uuid) + '#0</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>'); })
      : soap(sp.ip, 'AVTransport', 'SetAVTransportURI', I0 + '<CurrentURI>' + esc(f.uri) + '</CurrentURI><CurrentURIMetaData>' + esc(f.meta) + '</CurrentURIMetaData>');
    Z.toast(f.title + ' – ' + sp.room);
    act(sp, function () { return job.then(function () { return soap(sp.ip, 'AVTransport', 'Play', I0 + '<Speed>1</Speed>'); }); });
  }
  function renderFavs() {
    var box = $('sonosFavs');
    if (!box) return;
    $('sonosFavHead').hidden = !speakers.length;
    var sp = target();
    $('favTarget').textContent = 'Abspielen auf: ' + (sp ? sp.room : '–');
    Z.keepFocus(function () {
      var frag = document.createDocumentFragment();
      if (!favs.length && speakers.length) frag.appendChild(Z.el('div', 'hint', 'Keine Sonos-Favoriten gefunden – in der Sonos-App unter „Meine Sonos“ welche anlegen.'));
      favs.forEach(function (f, i) {
        var b = Z.el('button', 'sfav focusable');
        b.dataset.key = 'sfav:' + i;
        b.innerHTML = '<span class="sfav-art">' + (f.art ? '<img alt="" src="' + esc(f.art) + '">' : icon(/radio|sender|station/i.test(f.kind) ? 'radio' : 'music')) + '</span>' +
          '<span class="sfav-t">' + esc(f.title) + '</span><span class="sfav-k">' + esc(f.kind || '') + '</span>';
        var img = b.querySelector('img');
        if (img) img.onerror = function () { img.remove(); };
        b.addEventListener('click', function () { playFav(f); });
        frag.appendChild(b);
      });
      Z.replace(box, frag);
    });
  }
  $('favTarget').addEventListener('click', function () {
    if (!speakers.length) return;
    var i = speakers.indexOf(target());
    favTarget = speakers[(i + 1) % speakers.length].room;
    Z.save('sonosFavTarget', favTarget);
    renderFavs();
  });
  Z.hooks.page.push(function (name) { if (name === 'musik') { renderFavs(); loadFavs(); } });

  function demoSoap(action, args) {
    if (action === 'Browse') {
      var item = function (t, k, h) {
        return '<item><dc:title>' + t + '</dc:title><res>x-sonosapi-stream:demo' + h + '</res><r:description>' + k + '</r:description>' +
          '<upnp:albumArtURI>data:x</upnp:albumArtURI></item>';
      };
      if (/Q:0/.test(args || '')) {
        var tr = function (t, a) { return '<item><dc:title>' + t + '</dc:title><dc:creator>' + a + '</dc:creator></item>'; };
        return xml('<r><Result>' + esc('<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">' +
          tr('Sunset Drive', 'Beispiel-Interpret') + tr('Night Lines', 'Neon Coast') + tr('Kreuzberg Rain', 'Lofi Kollektiv') + tr('Warm Static', 'The Paper Hearts') +
          tr('Spree', 'Ostkreuz') + tr('Late Bus', 'Mira Sand') + '</DIDL-Lite>') + '</Result></r>');
      }
      var didl = '<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/">' +
        item('radioeins', 'Radiosender', 1) + item('Deutschlandfunk Kultur', 'Radiosender', 2) + item('Chill Evening', 'Spotify-Playlist', 3) +
        item('Jazz am Abend', 'Spotify-Playlist', 4) + item('FluxFM', 'Radiosender', 5) + item('Lieblingssongs', 'Spotify-Playlist', 6) + '</DIDL-Lite>';
      return xml('<r><Result>' + esc(didl) + '</Result></r>');
    }
    if (action === 'Play') demoState = 'PLAYING';
    if (action === 'Pause') demoState = 'PAUSED_PLAYBACK';
    if (action === 'SetVolume') { var dv = /<DesiredVolume>(\d+)/.exec(args || ''); if (dv) demoVolume = +dv[1]; }
    var meta = '&lt;DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"&gt;&lt;item&gt;&lt;dc:title&gt;Sunset Drive&lt;/dc:title&gt;&lt;dc:creator&gt;Beispiel-Interpret&lt;/dc:creator&gt;&lt;/item&gt;&lt;/DIDL-Lite&gt;';
    return xml('<r><CurrentTransportState>' + demoState + '</CurrentTransportState><TrackMetaData>' + meta + '</TrackMetaData><CurrentVolume>' + demoVolume + '</CurrentVolume>' +
      '<Track>1</Track><TrackDuration>0:03:42</TrackDuration><RelTime>0:01:17</RelTime><CurrentMute>0</CurrentMute><PlayMode>SHUFFLE</PlayMode></r>');
  }
  function demoGet(path) {
    if (path.indexOf('battery') >= 0) return xml('<ZPSupportInfo><LocalBatteryStatus><Data name="Level">62</Data><Data name="PowerSource">BATTERY</Data></LocalBatteryStatus></ZPSupportInfo>');
    return xml('<root><device><roomName>Bad</roomName><displayName>Roam 2</displayName><UDN>uuid:RINCON_DEMO</UDN></device></root>');
  }
  if (DEMO && !speakers.length) speakers = [{ ip: '192.168.1.50', room: 'Bad', model: 'Roam 2', uuid: 'demo' }];
})();
