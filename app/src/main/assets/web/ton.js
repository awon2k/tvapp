/* TV2K – v37.6 "Ton": every room's sound on one page (TV and phone). Per room: what plays, louder/quieter, mute,
 * pause/skip, and "Spotify hierher" – the music moves there through Spotify Connect.
 *   Hier (this TV): the soundbar if there is one, else the Fire TV's own volume (HDMI-CEC).
 *   Sonos (Bad): from sonos.js.   Other Spotify devices (Fire TV Schlafzimmer …): Spotify's own volume.
 * Volume keys on a focused room change that room. Cheap: drawn only while the page is open, and only when something changed. */
(function () {
  'use strict';
  var $ = Z.$, native = window.Android || null;
  var lastKey = '', timer = null;

  function sbDev() { var st = Z.soundbar && Z.soundbar.status(); return st && st.devices && st.devices[0] || null; }
  function sp() { return Z.spotify && Z.spotify.linked() ? Z.spotify : null; }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-zäöüß0-9]/g, ''); }

  /** The rooms as plain data (also sent to the phone). */
  function rooms() {
    var list = [], S = sp(), devs = S ? S.cached() : [], act = S ? S.active() : null, hereId = S ? S.hereId() : '';
    var used = {};
    // this TV
    var np = Z.state.nowPlaying, local = np && !np.remote ? np : null, sb = sbDev();
    var au = null;
    if (!sb && native && native.audioInfo) { try { au = JSON.parse(native.audioInfo()); } catch (e) { au = null; } }
    var here = { id: 'here', name: Z.state.room || 'Hier', here: true, icon: sb ? 'speaker' : 'tv',
      dev: sb ? (sb.name || 'Soundbar') + (sb.offline ? ' · nicht erreichbar' : !sb.on ? ' · aus' : '') : 'Fire TV',
      title: local ? local.title : '', artist: local ? (local.artist || local.app || '') : '', art: local ? local.art || '' : '', playing: !!(local && local.playing),
      volume: sb ? (sb.on ? sb.volume : null) : au && !au.fixed ? Math.round(au.volume / Math.max(1, au.max) * 100) : null,
      muted: sb ? !!sb.muted : !!(au && au.muted), power: sb ? !!sb.on : null,
      extra: sb && sb.on ? [sb.labels[sb.input] || sb.input, sb.labels[sb.mode] || sb.mode].filter(Boolean).join(' · ') : '',
      spotifyId: hereId || 'here' };
    if (hereId) used[hereId] = 1;
    if (act && act.id === hereId && !local) { here.title = act.title; here.artist = act.artist; here.art = act.art; here.playing = act.playing; }
    here.spotifyActive = !!(act && hereId && act.id === hereId);
    list.push(here);
    // Sonos
    (Z.sonos ? Z.sonos.list() : []).forEach(function (s) {
      var d = devs.filter(function (x) { return norm(x.name) === norm(s.room) && !used[x.id]; })[0];
      if (d) used[d.id] = 1;
      list.push({ id: 'sonos:' + s.ip, name: s.room, icon: 'speaker', dev: 'Sonos' + (s.model ? ' ' + s.model : '') + (s.asleep ? ' · schläft' : ''),
        title: s.title, artist: s.artist, art: s.art, playing: s.playing, volume: s.asleep ? null : s.volume, muted: s.muted,
        spotifyId: d ? d.id : '', spotifyActive: !!(d && act && act.id === d.id) });
    });
    // other Spotify devices (the TV in the Schlafzimmer while Spotify is open there, …)
    devs.forEach(function (d) {
      if (used[d.id] || /smartphone|computer/i.test(d.type)) return;
      var isAct = act && act.id === d.id;
      list.push({ id: 'sp:' + d.id, name: d.name.replace(/^Fire ?TV\s*/i, '') || d.name, icon: /tv|stb/i.test(d.type) ? 'tv' : 'speaker', dev: 'Spotify · ' + d.name,
        title: isAct ? act.title : '', artist: isAct ? act.artist : '', art: isAct ? act.art : '', playing: !!(isAct && act.playing),
        volume: d.supports_volume === false ? null : d.volume_percent, muted: false, spotifyId: d.id, spotifyActive: !!isAct, spotifyOnly: true });
    });
    return list;
  }

  /** what: toggle | next | prev | up | down | mute | power | spotify | volume (value 0–100) | quiet (all rooms) */
  function act(id, what, value) {
    var r = rooms().filter(function (x) { return x.id === id; })[0], S = sp();
    if (what === 'quiet') return quiet();
    if (!r) return;
    var sb = sbDev(), ip = id.indexOf('sonos:') === 0 ? id.slice(6) : null;
    if (what === 'spotify') {
      if (!S) return Z.toast('Spotify erst am Handy verbinden: Einstellungen → Geräte & Konten → Spotify');
      if (!r.spotifyId) return Z.toast(r.name + ': in Spotify nicht gefunden – Spotify dort einmal öffnen');
      Z.toast('Spotify wechselt zu ' + r.name + ' …');
      S.transferTo(r.spotifyId);
      return later(1500);
    }
    if (what === 'toggle' || what === 'next' || what === 'prev') {
      if (r.spotifyActive && S && !(r.here && Z.state.nowPlaying && !Z.state.nowPlaying.remote)) S.control(what === 'prev' ? 'previous' : what);
      else if (r.here) Z.media(what === 'prev' ? 'previous' : what);
      else if (ip) Z.sonos.act(ip, what);
      return later(800);
    }
    if (what === 'up' || what === 'down' || what === 'volume') {
      var d = what === 'up' ? 1 : what === 'down' ? -1 : 0;
      if (r.here) {
        if (sb && sb.on) Z.soundbar.act('sb', 'volume', what === 'volume' ? value : (sb.volume || 0) + d * 2);
        else if (native && native.volumeStep && d) native.volumeStep(d);
      } else if (ip) Z.sonos.act(ip, 'volume', what === 'volume' ? value : (r.volume || 0) + d * 3);
      else if (r.spotifyOnly && S) S.volume(r.spotifyId, what === 'volume' ? value : (r.volume || 0) + d * 5);
      return later(400);
    }
    if (what === 'mute') {
      if (r.here) { if (sb) Z.soundbar.act('sb', 'mute'); else if (native && native.volumeStep) native.volumeStep(0); }
      else if (ip) Z.sonos.act(ip, 'volume', r.volume ? 0 : 20);
      return later(400);
    }
    if (what === 'power' && r.here && sb) { Z.soundbar.act('sb', 'power'); return later(1200); }
  }
  function quiet() {
    var np = Z.state.nowPlaying;
    if (np && !np.remote && np.playing) Z.media('toggle');
    (Z.sonos ? Z.sonos.list() : []).forEach(function (s) { if (s.playing) Z.sonos.act(s.ip, 'toggle'); });
    var S = sp(), a = S && S.active();
    if (a && a.playing) S.pause();
    Z.toast('Überall leise');
    later(1200);
  }
  function later(ms) { setTimeout(render, ms || 500); if (Z.phoneSnap) setTimeout(Z.phoneSnap, (ms || 500) + 200); }

  // ------------------------------------------------------------ TV page
  function btn(key, iconName, label, run, cls) {
    var b = Z.el('button', 'icon-btn focusable' + (cls ? ' ' + cls : ''));
    b.dataset.key = key; b.setAttribute('aria-label', label); b.innerHTML = icon(iconName);
    b.addEventListener('click', run);
    return b;
  }
  function render() {
    var box = $('tonRooms');
    if (!box || Z.state.page !== 'musik') return;
    var list = rooms();
    var key = JSON.stringify(list);
    if (key === lastKey && box.children.length) return;
    lastKey = key;
    var frag = document.createDocumentFragment();
    list.forEach(function (r) {
      var card = Z.el('div', 'card ton-room' + (r.playing ? ' on' : '') + (r.spotifyActive ? ' sp' : ''));
      card.dataset.room = r.id;
      var head = Z.el('div', 'ton-head');
      var art = Z.el('span', 'ton-art');
      if (r.art) { var im = document.createElement('img'); im.alt = ''; im.src = r.art; im.onerror = function () { im.remove(); art.innerHTML = icon(r.icon); }; art.appendChild(im); }
      else art.innerHTML = icon(r.icon);
      head.appendChild(art);
      var t = Z.el('div', 'ton-text');
      t.appendChild(Z.el('span', 'eyebrow' + (r.playing ? ' accent' : ''), r.name + (r.here ? ' · hier' : '')));
      t.appendChild(Z.el('b', 'ton-title', r.title || (r.playing ? 'Läuft' : 'Ruhig')));
      t.appendChild(Z.el('span', 'ton-sub', r.title ? r.artist : r.dev + (r.extra ? ' · ' + r.extra : '')));
      head.appendChild(t);
      card.appendChild(head);
      var row = Z.el('div', 'ton-ctl');
      var k = 'ton:' + r.id + ':';
      if (r.title || r.spotifyActive) {
        row.appendChild(btn(k + 'prev', 'prev', 'Zurück', function () { act(r.id, 'prev'); }));
        row.appendChild(btn(k + 'toggle', r.playing ? 'pause' : 'play', r.playing ? 'Pause' : 'Abspielen', function () { act(r.id, 'toggle'); }));
        row.appendChild(btn(k + 'next', 'next', 'Weiter', function () { act(r.id, 'next'); }));
      }
      if (r.volume != null || r.here) {
        row.appendChild(btn(k + 'down', 'minus', 'Leiser', function () { act(r.id, 'down'); }));
        row.appendChild(Z.el('span', 'ton-vol' + (r.muted ? ' muted' : ''), r.muted ? 'Stumm' : r.volume != null ? String(r.volume) : '±'));
        row.appendChild(btn(k + 'up', 'plus', 'Lauter', function () { act(r.id, 'up'); }));
        if (!r.spotifyOnly) row.appendChild(btn(k + 'mute', r.muted ? 'volumeOff' : 'volume', r.muted ? 'Ton an' : 'Stumm', function () { act(r.id, 'mute'); }));
      }
      if (r.power != null) row.appendChild(btn(k + 'power', 'power', r.power ? 'Soundbar aus' : 'Soundbar an', function () { act(r.id, 'power'); }, r.power ? 'on' : ''));
      if (sp() && !r.spotifyActive) {
        var s = Z.el('button', 'btn focusable ton-sp', 'Spotify hierher');
        s.dataset.key = k + 'spotify';
        s.addEventListener('click', function () { act(r.id, 'spotify'); });
        row.appendChild(s);
      } else if (r.spotifyActive) row.appendChild(Z.el('span', 'ton-badge', 'Spotify spielt hier'));
      card.appendChild(row);
      frag.appendChild(card);
    });
    Z.keepFocus(function () { Z.replace(box, frag); });
  }
  function refresh() {
    var S = sp();
    var go = S && !S.fresh() ? S.devices().catch(function () { }) : Promise.resolve();
    go.then(render);
    if (Z.soundbar && Z.soundbar.status().ip && Z.sonosHero) Z.sonosHero.refresh();
  }
  Z.hooks.page.push(function (name) {
    clearInterval(timer); timer = null;
    if (name !== 'musik') return;
    lastKey = ''; refresh();
    timer = setInterval(function () { if (!Z.state.away && Z.state.page === 'musik') refresh(); }, 4000);
  });
  if ($('tonQuiet')) $('tonQuiet').addEventListener('click', quiet);
  // volume keys on a focused room change that room
  Z.hooks.volume.push(function (a, dir) {
    var card = a && a.closest ? a.closest('.ton-room') : null;
    if (!card) return false;
    act(card.dataset.room, dir > 0 ? 'up' : 'down');
    return true;
  });

  Z.ton = { rooms: rooms, act: act };
})();
