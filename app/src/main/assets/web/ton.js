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

  // ------------------------------------------------------------ v49.2: one entry per real speaker, and how it plays
  // Spotify lists the same box more than once (the soundbar as "Hier" through the Fire TV and as its own "Q-Series"),
  // groups that do not play in sync ("Überall") and the phones that send. Here: each real speaker once, its Spotify
  // ways merged into it, groups and phones left out, and for each the way it plays now:
  //   firetv   – the Fire TV's Spotify app (Spotify Connect to this TV; the picture and the TV's sound stay on)
  //   connect  – Spotify Connect straight to the speaker (the soundbar's or the Sonos' own Spotify)
  //   airplay  – AirPlay from an iPhone (the Hisense's or the soundbar's or the Sonos' own AirPlay receiver)
  //   app      – another app on the Fire TV · tv – a TV input (Xbox, TV channels) · line – TV / line-in on a Sonos
  var GROUP = /überall|everywhere|alle räume|all rooms|gruppe|group|\+/i;
  var SB_SPOTIFY = /q-?series|q\d{3}|hw-|soundbar|samsung/i;
  var HOW = {
    firetv: 'Fire TV · Spotify-App', connect: 'Spotify Connect · direkt am Lautsprecher', airplay: 'AirPlay vom iPhone',
    app: 'Fire TV', tv: 'Fernseher', line: 'TV / Line-In', bluetooth: 'Bluetooth', sonos: 'Sonos-App / Radio'
  };
  function planRoom(name) {
    var g = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null, n = norm(name);
    var r = g && (g.rooms || []).filter(function (x) { return n && (norm(x.name) === n || n.indexOf(norm(x.name)) >= 0); })[0];
    return r ? r.id : '';
  }
  var loggedHi = '';
  function hisenseAirplay() {                                       // the Hisense's own AirPlay receiver is on screen
    var cur = Z.hisense && Z.hisense.ready && Z.hisense.ready() && Z.hisense.current ? Z.hisense.current() : null;
    if (cur && (cur.kind === 'app' || cur.kind === 'other' || cur.kind === 'home') && cur.label !== loggedHi) {   // which names VIDAA uses – once each, for checking
      loggedHi = cur.label; try { if (native && native.log) native.log('Ton: Hisense zeigt „' + cur.label + '“'); } catch (e) { /* no log */ }
    }
    return !!(cur && /airplay/i.test(cur.label));
  }
  function speakers() {
    var list = [], S = sp(), devs = S ? S.cached() : [], act = S ? S.active() : null, hereId = S ? S.hereId() : '';
    var used = {}, actDev = act ? devs.filter(function (d) { return d.id === act.id; })[0] : null;
    var phone = !!(act && act.playing && actDev && /smartphone|computer|tablet/i.test(actDev.type || ''));
    devs.forEach(function (d) { if (GROUP.test(d.name) || /smartphone|computer|tablet/i.test(d.type || '')) used[d.id] = 1; });
    var sbAirplay = false, tvAirplay = hisenseAirplay();
    // this TV's room
    var np = Z.state.nowPlaying, local = np && !np.remote ? np : null, sb = sbDev();
    var au = null;
    if (!sb && native && native.audioInfo) { try { au = JSON.parse(native.audioInfo()); } catch (e) { au = null; } }
    var sbSp = devs.filter(function (d) { return !used[d.id] && d.id !== hereId && (SB_SPOTIFY.test(d.name) || (sb && norm(d.name) === norm(sb.name))); })[0] || null;
    var g0 = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null, hereRoom = planRoom(Z.state.room);
    var sbPlace = g0 && (g0.places || []).filter(function (p) { return p.kind === 'soundbar' && sbSp && (!hereRoom || p.room !== hereRoom); })[0];
    var otherSb = !sb && sbSp && sbPlace ? sbSp : null;                // the soundbar's own Spotify, but the soundbar is at another TV: its own entry there
    if (otherSb) sbSp = null;
    if (sbSp) used[sbSp.id] = 1;
    if (hereId) used[hereId] = 1;
    var here = { id: 'here', room: Z.state.room || 'Hier', roomId: planRoom(Z.state.room), here: true, kind: sb ? 'soundbar' : 'tv', icon: sb ? 'speaker' : 'tv',
      name: sb ? (sb.name || 'Soundbar') : 'Fernseher',
      dev: sb ? (sb.name || 'Soundbar') + (sb.offline ? ' · nicht erreichbar' : !sb.on ? ' · aus' : '') : 'Fire TV',
      title: local ? local.title : '', artist: local ? (local.artist || local.app || '') : '', art: local ? local.art || '' : '', playing: !!(local && local.playing),
      volume: sb ? (sb.on ? sb.volume : null) : au && !au.fixed ? Math.round(au.volume / Math.max(1, au.max) * 100) : null,
      muted: sb ? !!sb.muted : !!(au && au.muted), power: sb ? !!sb.on : null,
      extra: sb && sb.on ? [sb.labels[sb.input] || sb.input, sb.labels[sb.mode] || sb.mode].filter(Boolean).join(' · ') : '',
      spotifyId: hereId || 'here', ways: ['firetv'].concat(sbSp ? ['connect'] : []).concat(['airplay']), how: '' };
    var onFire = act && hereId && act.id === hereId, onSbSp = act && sbSp && act.id === sbSp.id;
    var localSp = !!(local && /spotify/i.test(local.pkg || local.app || ''));
    if ((onFire || onSbSp) && !(local && local.playing && !localSp)) { here.title = act.title; here.artist = act.artist; here.art = act.art; here.playing = act.playing; }
    here.spotifyActive = !!(onFire || onSbSp);
    if (sb && sb.on && /wifi|airplay|network|spotify/i.test(String(sb.input || ''))) { if (onSbSp) here.how = 'connect'; else { here.how = 'airplay'; sbAirplay = true; } }
    else if (onFire && act.playing) here.how = 'firetv';
    else if (tvAirplay) here.how = 'airplay';
    else if (local && local.playing) here.how = localSp ? 'firetv' : 'app';
    else if (onSbSp && act.playing) here.how = 'connect';
    if (here.how === 'airplay' && phone) { here.title = act.title; here.artist = act.artist; here.art = act.art; here.playing = true; }
    if (here.how === 'airplay') here.target = sbAirplay ? 'Soundbar' : 'Fernseher';
    var cur = Z.hisense && Z.hisense.ready && Z.hisense.ready() && Z.hisense.current ? Z.hisense.current() : null;
    if (!here.how && cur && (cur.kind === 'xbox' || cur.kind === 'tv' || cur.kind === 'hdmi')) { here.how = 'tv'; here.howExtra = cur.label; }
    list.push(here);
    // Sonos – its own Spotify (same room name or model) merged in
    (Z.sonos ? Z.sonos.list() : []).forEach(function (s) {
      var d = devs.filter(function (x) { return !used[x.id] && (norm(x.name) === norm(s.room) || (s.model && norm(x.name).indexOf(norm(s.model)) >= 0)); })[0];
      if (d) used[d.id] = 1;
      var e = { id: 'sonos:' + s.ip, room: s.room, roomId: planRoom(s.room), kind: 'sonos', icon: 'speaker', name: 'Sonos' + (s.model ? ' ' + s.model : ''),
        dev: 'Sonos' + (s.model ? ' ' + s.model : '') + (s.asleep ? ' · schläft' : ''),
        title: s.title, artist: s.artist, art: s.art, playing: s.playing, volume: s.asleep ? null : s.volume, muted: s.muted, battery: s.battery,
        spotifyId: d ? d.id : '', spotifyActive: !!(d && act && act.id === d.id), ways: ['connect', 'airplay'], how: '' };
      if (s.playing) e.how = s.via === 'airplay' ? 'airplay' : s.via === 'bluetooth' ? 'bluetooth' : s.via === 'line' ? 'line' : e.spotifyActive || s.via === 'spotify' ? 'connect' : 'sonos';
      list.push(e);
    });
    // the other TVs' Fire TVs ("Fire TV Schlafzimmer") and any other real speaker Spotify knows
    devs.forEach(function (d) {
      if (used[d.id] || (otherSb && d.id === otherSb.id)) return;
      used[d.id] = 1;
      var isAct = act && act.id === d.id, nm = d.name.replace(/^Fire ?TV\s*/i, '') || d.name, tv = /tv|stb/i.test(d.type || '') || /fire ?tv/i.test(d.name);
      list.push({ id: 'sp:' + d.id, room: nm, roomId: planRoom(nm), kind: tv ? 'firetv' : 'speaker', icon: tv ? 'tv' : 'speaker', name: tv ? 'Fire TV' : d.name, dev: 'Spotify · ' + d.name,
        title: isAct ? act.title : '', artist: isAct ? act.artist : '', art: isAct ? act.art : '', playing: !!(isAct && act.playing),
        volume: d.supports_volume === false ? null : d.volume_percent, muted: false, spotifyId: d.id, spotifyActive: !!isAct, spotifyOnly: true,
        ways: [tv ? 'firetv' : 'connect'], how: isAct && act.playing ? (tv ? 'firetv' : 'connect') : '' });
    });
    if (otherSb) {                                                      // that room's Fire TV and soundbar are one speaker: the Fire TV's way first
      var oa2 = act && act.id === otherSb.id, ft = list.filter(function (e) { return e.kind === 'firetv' && e.roomId === sbPlace.room; })[0];
      if (ft) {
        ft.kind = 'soundbar'; ft.icon = 'speaker'; ft.name = 'Soundbar'; ft.dev = 'Fire TV + Soundbar'; ft.ways = ['firetv', 'connect', 'airplay']; ft.alsoSpotifyId = otherSb.id;
        if (oa2) { ft.title = act.title; ft.artist = act.artist; ft.art = act.art; ft.playing = act.playing; ft.spotifyActive = true; ft.how = act.playing ? 'connect' : ''; }
        otherSb = null;
      }
    }
    if (otherSb) {                                                      // no Fire TV of that room in Spotify: the soundbar alone
      var oa = act && act.id === otherSb.id;
      list.push({ id: 'sp:' + otherSb.id, room: roomName(sbPlace.room), roomId: sbPlace.room, kind: 'soundbar', icon: 'speaker', name: 'Soundbar', dev: 'Soundbar · Spotify Connect',
        title: oa ? act.title : '', artist: oa ? act.artist : '', art: oa ? act.art : '', playing: !!(oa && act.playing),
        volume: otherSb.supports_volume === false ? null : otherSb.volume_percent, muted: false, spotifyId: otherSb.id, spotifyActive: !!oa, spotifyOnly: true,
        ways: ['connect', 'airplay'], how: oa && act.playing ? 'connect' : '' });
    }
    // the HomePod: AirPlay and Siri only – TV2K cannot see what it plays, so no state is claimed
    var hp = Z.floorplan && Z.floorplan.geometry ? (Z.floorplan.geometry().places || []).filter(function (p) { return p.kind === 'homepod'; })[0] : null;
    if (hp) list.push({ id: 'homepod', room: roomName(hp.room), roomId: hp.room, kind: 'homepod', icon: 'homepod', name: 'HomePod mini', dev: 'HomePod mini · AirPlay & Siri',
      passive: true, title: '', artist: '', art: '', playing: false, volume: null, ways: ['airplay'], how: '', note: 'Spielt nur per AirPlay vom iPhone oder mit Siri – was gerade läuft, sieht TV2K nicht.' });
    list.forEach(function (e) {
      e.howText = e.how ? HOW[e.how] + (e.how === 'airplay' && e.target ? ' → ' + e.target : '') + (e.how === 'tv' && e.howExtra ? ' · ' + e.howExtra : '') + (e.how === 'app' && e.artist ? ' · ' + (local && local.app || '') : '') : '';
      if (e.how === 'airplay' && e.here && e.target === 'Fernseher') e.warn = 'Der Fire TV ist dabei stumm – „Auf den Fire TV holen“ spielt über die Spotify-App weiter.';
    });
    return list;
  }
  function roomName(id) {
    var g = Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null, r = g && (g.rooms || []).filter(function (x) { return x.id === id; })[0];
    return r ? r.name : '';
  }
  /** What plays from a phone (Spotify on the iPhone, also when it sends over AirPlay) – the target only when one reports it. */
  function phoneSource() {
    var S = sp(), act = S ? S.active() : null, devs = S ? S.cached() : [];
    var d = act ? devs.filter(function (x) { return x.id === act.id; })[0] : null;
    if (!act || !act.playing || !d || !/smartphone|computer|tablet/i.test(d.type || '')) return null;
    var target = speakers().filter(function (e) { return e.how === 'airplay'; })[0];
    return { device: d.name, title: act.title, artist: act.artist, art: act.art, target: target ? target.room + ' · ' + (target.target || target.name) : '',
      text: target ? 'AirPlay vom ' + d.name + ' → ' + (target.target || target.name) : 'Vom ' + d.name + ' (AirPlay oder am Gerät)' };
  }

  /** The rooms as plain data for the Ton page, the phone and Apple Home (ids stay: here · sonos:<ip> · sp:<id>). */
  function rooms() {
    return speakers().filter(function (e) { return !e.passive; }).map(function (e) {
      return Object.assign({}, e, { name: e.room });
    });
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
      else if (r.spotifyOnly && S) {
        var a0 = S.active(), vid = r.alsoSpotifyId && a0 && a0.id === r.alsoSpotifyId ? r.alsoSpotifyId : r.spotifyId;   // v49.2: the merged soundbar plays through its own Spotify
        S.volume(vid, what === 'volume' ? value : (r.volume || 0) + d * 5);
      }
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
      } else if (r.spotifyActive) row.appendChild(Z.el('span', 'ton-badge', r.howText || 'Spotify spielt hier'));
      if (r.how === 'airplay' && !r.spotifyActive) row.appendChild(Z.el('span', 'ton-badge', r.howText));          // v49.2: how it plays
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
  // ------------------------------------------------------------ v50.8: the cover of what plays fills the Ton page's background
  var cover = null, coverArt = '';
  function playingArt() {
    var tv = Z.tvMedia && Z.tvMedia.get();
    if (tv && tv.playing && tv.art) return tv.art;                    // this Fire TV (Spotify app …) first
    var l = speakers().filter(function (e) { return e.playing && e.art; });
    var h = l.filter(function (e) { return e.here; })[0] || l[0];
    if (h) return h.art;
    var S = sp(), a = S && S.active();
    return a && a.playing && a.art ? a.art : '';
  }
  function paintCover() {
    var bg = document.querySelector('.bg');
    if (!bg) return;
    if (!cover) { cover = document.createElement('div'); cover.className = 'ton-cover'; cover.innerHTML = '<i></i><b></b>'; bg.appendChild(cover); }
    var art = Z.state.page === 'musik' ? playingArt() : '';
    if (art !== coverArt) {
      coverArt = art;
      if (art) cover.firstChild.style.backgroundImage = 'url("' + String(art).replace(/["\\]/g, '') + '")';
    }
    cover.classList.toggle('show', !!art);
  }
  Z.hooks.page.push(function () { paintCover(); });
  setInterval(function () { if (Z.state.page === 'musik' || coverArt) paintCover(); }, 2000);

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

  Z.ton = { rooms: rooms, act: act, speakers: speakers, phoneSource: phoneSource, HOW: HOW };   // v49.2: speakers – one per real box, with how it plays
})();
