/* TV2K – v37.4: where Spotify plays. Through Spotify's own Web API (Spotify Connect): list the speakers and TVs
 * Spotify knows (Sonos im Bad, the Fire TV im Schlafzimmer while Spotify is open there, this TV) and move the music.
 * While it plays somewhere else, the "Läuft gerade" card keeps showing it, with its controls.
 *
 * Sign-in once from the phone (Authorization Code with PKCE, no secret): the phone opens Spotify's sign-in,
 * Spotify sends the browser to a small page on GitHub Pages, which forwards code + state to this TV
 * (PhoneServer /spotify/cb). The PKCE verifier never leaves this TV. Tokens stay in the app's own storage. */
(function () {
  'use strict';
  var REDIRECT = 'https://awon2k.github.io/tvapp/spotify.html';
  var SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';
  var SPOTIFY_PKG = 'com.spotify.tv.android';
  var cfg = Z.load('spotify', null) || {};               // {clientId, refresh, access, exp, user}
  var pending = Z.load('spotifyPending', null);          // {state, verifier, clientId, at}
  var here = Z.load('spotifyHere', '');                  // id of this Fire TV as a Spotify device (learned)
  var remote = null, lastErr = '', pollT = null, busy = false;
  var active = null;                                     // v37.6: {id, playing, title, artist, art, volume} of the active Spotify device
  var devCache = [], devAt = 0;

  // ------------------------------------------------------------ SHA-256 (the WebView page is not a secure context)
  function sha256(ascii) {
    var K = [], H = [], i, j, isP = {}, n = 2, c = 0;
    function frac(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
    while (c < 64) {
      if (!isP[n]) { for (i = n * n; i < 313; i += n) isP[i] = 1; if (c < 8) H[c] = frac(Math.pow(n, 1 / 2)); K[c++] = frac(Math.pow(n, 1 / 3)); }
      n++;
    }
    var bytes = [];
    for (i = 0; i < ascii.length; i++) bytes.push(ascii.charCodeAt(i) & 255);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bitLen >>> (i * 8)) & 255);
    function rot(v, s) { return (v >>> s) | (v << (32 - s)); }
    for (j = 0; j < bytes.length; j += 64) {
      var w = [], a = H.slice();
      for (i = 0; i < 64; i++) {
        if (i < 16) w[i] = (bytes[j + i * 4] << 24) | (bytes[j + i * 4 + 1] << 16) | (bytes[j + i * 4 + 2] << 8) | bytes[j + i * 4 + 3];
        else {
          var s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        var t1 = (a[7] + (rot(a[4], 6) ^ rot(a[4], 11) ^ rot(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[i] + w[i]) | 0;
        var t2 = ((rot(a[0], 2) ^ rot(a[0], 13) ^ rot(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]))) | 0;
        a = [(t1 + t2) | 0, a[0], a[1], a[2], (a[3] + t1) | 0, a[4], a[5], a[6]];
      }
      for (i = 0; i < 8; i++) H[i] = (H[i] + a[i]) | 0;
    }
    var out = [];
    H.forEach(function (h) { for (var k = 3; k >= 0; k--) out.push((h >>> (k * 8)) & 255); });
    return out;
  }
  function b64url(byteArr) {
    var bin = ''; byteArr.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function randomText(len) {
    var abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', a = new Uint8Array(len), s = '';
    crypto.getRandomValues(a);
    for (var i = 0; i < len; i++) s += abc[a[i] % abc.length];
    return s;
  }
  Z.sha256 = sha256;   // for the self-test

  // ------------------------------------------------------------ sign-in
  function form(o) { return Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }
  function begin(clientId, ip) {
    clientId = String(clientId || cfg.clientId || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(clientId)) { lastErr = 'Client-ID sieht falsch aus (32 Zeichen aus dem Spotify-Dashboard)'; return; }
    if (!/^(10|172|192)\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(String(ip || ''))) { lastErr = 'Adresse des Fernsehers unbekannt'; return; }
    var verifier = randomText(64);
    pending = { state: ip + '~' + randomText(24), verifier: verifier, clientId: clientId, at: Date.now() };
    Z.save('spotifyPending', pending);
    lastErr = '';
  }
  function authUrl() {
    if (!pending || Date.now() - pending.at > 15 * 60000) return '';
    return 'https://accounts.spotify.com/authorize?' + form({
      response_type: 'code', client_id: pending.clientId, scope: SCOPES, redirect_uri: REDIRECT,
      code_challenge_method: 'S256', code_challenge: b64url(sha256(pending.verifier)), state: pending.state
    });
  }
  function onCode(code, state) {
    if (!pending || state !== pending.state || Date.now() - pending.at > 15 * 60000) return;   // not the sign-in we started
    var p = pending; pending = null; Z.save('spotifyPending', null);
    Z.http('POST', 'https://accounts.spotify.com/api/token', { 'Content-Type': 'application/x-www-form-urlencoded' },
      form({ grant_type: 'authorization_code', code: code, redirect_uri: REDIRECT, client_id: p.clientId, code_verifier: p.verifier }))
      .then(function (r) {
        if (r.status !== 200 || !r.json || !r.json.access_token) throw new Error((r.json && (r.json.error_description || r.json.error)) || 'Spotify antwortet ' + r.status);
        cfg = { clientId: p.clientId, access: r.json.access_token, refresh: r.json.refresh_token, exp: Date.now() + (r.json.expires_in || 3600) * 1000 };
        Z.save('spotify', cfg);
        lastErr = '';
        return api('GET', '/me').then(function (me) { if (me && me.display_name) { cfg.user = me.display_name; Z.save('spotify', cfg); } }, function () { });
      })
      .then(function () { Z.toast('Spotify verbunden'); poll(); if (Z.phoneSnap) Z.phoneSnap(); },
        function (e) { lastErr = e.message || String(e); Z.toast('Spotify: ' + lastErr); if (Z.phoneSnap) Z.phoneSnap(); });
  }
  // v46: the login is shared by all TVs (AccountSync): read what is stored – another TV may have renewed it – and renew at a
  // different moment on each TV, so two TVs do not turn the same refresh token over at once
  var JITTER = 60000 + Math.floor(Math.random() * 15 * 60000), deadRefresh = '';
  function fresh() {
    var s = Z.load('spotify', null);
    if (s && s.refresh && (s.refresh !== cfg.refresh || (s.exp || 0) > (cfg.exp || 0))) { cfg = s; if (s.refresh !== deadRefresh) deadRefresh = ''; }
    else if (s === null && cfg.refresh && !pending) cfg = {};                 // signed out on another TV
  }
  function token(again) {
    fresh();
    if (!cfg.refresh || cfg.refresh === deadRefresh) return Promise.reject(new Error(cfg.refresh ? lastErr : 'Spotify nicht verbunden'));
    if (cfg.access && Date.now() < cfg.exp - JITTER) return Promise.resolve(cfg.access);
    var used = cfg.refresh;
    return Z.http('POST', 'https://accounts.spotify.com/api/token', { 'Content-Type': 'application/x-www-form-urlencoded' },
      form({ grant_type: 'refresh_token', refresh_token: used, client_id: cfg.clientId }))
      .then(function (r) {
        if (r.status !== 200 || !r.json || !r.json.access_token) {
          if (r.status === 400) {                                               // turned over meanwhile on another TV? then use that
            fresh();
            if (!again && cfg.refresh && cfg.refresh !== used) return token(true);
            deadRefresh = used; lastErr = 'Bitte am Handy neu mit Spotify verbinden';   // kept stored: one TV's failure must not sign out the others
          }
          throw new Error(lastErr || 'Spotify antwortet ' + r.status);
        }
        cfg.access = r.json.access_token; cfg.exp = Date.now() + (r.json.expires_in || 3600) * 1000;
        if (r.json.refresh_token) cfg.refresh = r.json.refresh_token;            // PKCE refresh tokens rotate
        Z.save('spotify', cfg);
        return cfg.access;
      });
  }
  function api(method, path, body, again) {
    return token().then(function (t) {
      return Z.http(method, 'https://api.spotify.com/v1' + path, { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body === undefined ? (method === 'GET' ? '' : '{}') : JSON.stringify(body));
    }).then(function (r) {
      if (r.status === 401 && !again) { cfg.exp = 0; return api(method, path, body, true); }
      if (r.status === 204 || r.status === 202) return null;
      if (r.status >= 400) {
        var m = r.json && r.json.error && (r.json.error.message || r.json.error);
        if (r.status === 403 && /premium/i.test(String(m))) m = 'Dafür braucht Spotify Premium';
        if (r.status === 404) m = 'Kein aktives Spotify-Gerät';
        throw new Error(m || 'Spotify antwortet ' + r.status);
      }
      return r.json;
    });
  }

  // ------------------------------------------------------------ devices, player
  function devices() {
    return api('GET', '/me/player/devices').then(function (j) {
      devCache = ((j && j.devices) || []).filter(function (d) { return d.id && !d.is_restricted; });
      devAt = Date.now();
      return devCache;
    });
  }
  /** v37.6 Ton page: move Spotify to a device id ('here' = this TV, opened first if Spotify sleeps here). */
  function transferTo(id) {
    if (id === 'here') id = here;
    var d = devCache.filter(function (x) { return x.id === id; })[0];
    if (d) return transfer(d);
    if (id && id === here) {
      Z.launch(SPOTIFY_PKG);
      var n = 0;
      (function again() {
        api('PUT', '/me/player', { device_ids: [here], play: true }).then(function () { setTimeout(poll, 1500); },
          function () { if (++n < 6) setTimeout(again, 2500); });
      })();
    }
  }
  function localSpotify() {
    var np = Z.state.nowPlaying;
    return np && np.pkg === SPOTIFY_PKG && !np.remote ? np : null;
  }
  function poll() {
    clearTimeout(pollT);
    if (!cfg.refresh || Z.state.away) return;
    api('GET', '/me/player').then(function (p) {
      var item = p && p.item, dev = p && p.device;
      var loc = localSpotify();
      if (loc && loc.playing && p && p.is_playing && dev && dev.id && dev.id !== here) { here = dev.id; Z.save('spotifyHere', here); }   // learn which device is this TV
      remote = null;
      active = null;
      if (item && dev && dev.id) {
        var aimgs = (item.album && item.album.images) || (item.show && item.show.images) || [];
        active = { id: dev.id, playing: !!p.is_playing, title: item.name, artist: (item.artists || []).map(function (a) { return a.name; }).join(', '),
          art: aimgs.length ? aimgs[aimgs.length > 1 ? 1 : 0].url : '', volume: dev.volume_percent };
      }
      if (item && dev && dev.id !== here) {
        var imgs = (item.album && item.album.images) || (item.show && item.show.images) || [];
        remote = {
          pkg: SPOTIFY_PKG, app: 'Spotify', remote: true, where: dev.name, deviceId: dev.id,
          title: item.name, artist: (item.artists || []).map(function (a) { return a.name; }).join(', ') || (item.show && item.show.name) || '',
          art: imgs.length ? imgs[0].url : '', playing: !!p.is_playing, volume: dev.volume_percent
        };
      }
      lastErr = '';
    }, function (e) { lastErr = e.message; remote = null; })
      .then(function () {
        if (Z.pollNowPlaying) Z.pollNowPlaying();
        var fast = (remote && remote.playing) || localSpotify();
        pollT = setTimeout(poll, fast ? 5000 : 20000);
      });
  }
  /** Used by the start page: what plays on another Spotify device (or null). */
  Z.spotifyRemote = function (local) {
    if (!remote) return null;
    if (local && local.playing) return null;                 // something plays right here – that wins
    if (!remote.playing && local) return null;
    return remote;
  };
  function control(action) {
    var r = remote;
    var call = action === 'next' ? api('POST', '/me/player/next') : action === 'previous' ? api('POST', '/me/player/previous')
      : api('PUT', '/me/player/' + ((r ? r.playing : false) ? 'pause' : 'play'));
    if (r && action === 'toggle') { r.playing = !r.playing; if (Z.pollNowPlaying) Z.pollNowPlaying(); }
    return call.then(function () { setTimeout(poll, 700); }, function (e) { Z.toast('Spotify: ' + e.message); });
  }
  function transfer(d) {
    if (busy) return;
    busy = true;
    Z.toast('Spotify wechselt zu ' + d.name + ' …');
    api('PUT', '/me/player', { device_ids: [d.id], play: true })
      .then(function () { setTimeout(poll, 1200); setTimeout(poll, 3500); },
        function (e) { Z.toast('Spotify: ' + e.message); })
      .then(function () { busy = false; });
  }
  function label(d) {
    if (d.id === here) return 'Hier – ' + (Z.state.room || 'dieser Fernseher');
    return d.name;
  }
  /** The picker behind the speaker button on the "Läuft gerade" card. */
  function choose() {
    if (!Z.spotify.linked()) return Z.toast('Spotify erst am Handy verbinden: Einstellungen → Geräte & Konten → Spotify');
    Z.spotify.devices().then(function (list) {
      var acts = list.map(function (d) {
        return { label: label(d) + (d.is_active ? '  ✓' : ''), icon: /tv|stb|castvideo/i.test(d.type) ? 'tv' : 'speaker', run: function () { if (!d.is_active) transfer(d); } };
      });
      if (here && !list.some(function (d) { return d.id === here; })) {          // this TV is not awake in Spotify: open it, then move
        acts.unshift({ label: 'Hier – ' + (Z.state.room || 'dieser Fernseher') + ' (öffnet Spotify)', icon: 'tv', run: function () {
          Z.launch(SPOTIFY_PKG);
          var n = 0;
          (function again() {
            api('PUT', '/me/player', { device_ids: [here], play: true }).then(function () { setTimeout(poll, 1500); },
              function () { if (++n < 6) setTimeout(again, 2500); });
          })();
        } });
      }
      acts.push({ label: 'Nicht dabei? Spotify dort einmal öffnen', icon: 'info', run: function () { } });
      Z.options('Spotify spielt auf', acts);
    }, function (e) { Z.toast('Spotify: ' + e.message); });
  }

  Z.spotify = {
    linked: function () { fresh(); return !!cfg.refresh && cfg.refresh !== deadRefresh; },
    choose: choose, control: control, devices: devices, transfer: transfer, transferTo: transferTo,
    hereId: function () { return here; },
    active: function () { return active; },
    cached: function () { return devCache; },
    fresh: function () { return Date.now() - devAt < 15000; },
    volume: function (id, pct) {
      pct = Math.max(0, Math.min(100, Math.round(pct)));
      devCache.forEach(function (d) { if (d.id === id) d.volume_percent = pct; });
      return api('PUT', '/me/player/volume?volume_percent=' + pct + '&device_id=' + encodeURIComponent(id)).catch(function (e) { Z.toast('Spotify: ' + e.message); });
    },
    pause: function () { return api('PUT', '/me/player/pause').then(function () { setTimeout(poll, 600); }, function () { }); },
    begin: begin, onCode: onCode,
    unlink: function () { cfg = { clientId: cfg.clientId }; Z.save('spotify', cfg); remote = null; if (Z.pollNowPlaying) Z.pollNowPlaying(); },
    info: function () {
      fresh();
      return { linked: !!cfg.refresh && cfg.refresh !== deadRefresh, user: cfg.user || '', clientId: cfg.clientId ? '…' + cfg.clientId.slice(-4) : '', hasClientId: !!cfg.clientId,
        authUrl: authUrl(), error: lastErr, playingOn: remote && remote.playing ? remote.where : '' };
    }
  };
  if (Z.isOverlay) return;
  Z.hooks.resume.push(function () { poll(); });
  Z.hooks.pause.push(function () { clearTimeout(pollT); pollT = null; });
  setTimeout(poll, 2500);
})();
