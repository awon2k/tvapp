/* Zuhause – Sonos speakers, directly in the home network (no account, no cloud).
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
    RenderingControl: '/MediaRenderer/RenderingControl/Control'
  };

  // ------------------------------------------------------------ network
  function soap(ip, service, action, args) {
    if (DEMO) return Promise.resolve(demoSoap(action));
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
          return { ip: ip, room: tag(d, 'roomName') || 'Sonos', model: tag(d, 'displayName') || tag(d, 'modelName'), uuid: tag(d, 'UDN') };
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
        if (/^x-sonos-htastream|^x-rincon-stream/.test(tag(d, 'TrackURI'))) { i.title = 'TV / Line-In'; i.artist = ''; }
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
  function refresh() {
    if (!speakers.length) return Promise.resolve();
    return Promise.all(speakers.map(readSpeaker)).then(function () { render(); checkBattery(); });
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
    return { name: sp.room, title: i.title || '', playing: i.state === 'PLAYING', toggle: function () { toggle(sp); }, next: function () { skip(sp, 1); } };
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
    return [{ label: 'Aktualisieren', icon: 'refresh', run: function () { refresh(); } }]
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
  var demoState = 'PLAYING';
  function demoSoap(action) {
    if (action === 'Play') demoState = 'PLAYING';
    if (action === 'Pause') demoState = 'PAUSED_PLAYBACK';
    var meta = '&lt;DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"&gt;&lt;item&gt;&lt;dc:title&gt;Sunset Drive&lt;/dc:title&gt;&lt;dc:creator&gt;Beispiel-Interpret&lt;/dc:creator&gt;&lt;/item&gt;&lt;/DIDL-Lite&gt;';
    return xml('<r><CurrentTransportState>' + demoState + '</CurrentTransportState><TrackMetaData>' + meta + '</TrackMetaData><CurrentVolume>24</CurrentVolume></r>');
  }
  function demoGet(path) {
    if (path.indexOf('battery') >= 0) return xml('<ZPSupportInfo><LocalBatteryStatus><Data name="Level">62</Data><Data name="PowerSource">BATTERY</Data></LocalBatteryStatus></ZPSupportInfo>');
    return xml('<root><device><roomName>Bad</roomName><displayName>Roam 2</displayName><UDN>uuid:RINCON_DEMO</UDN></device></root>');
  }
  if (DEMO && !speakers.length) speakers = [{ ip: '192.168.1.50', room: 'Bad', model: 'Roam 2', uuid: 'demo' }];
})();
