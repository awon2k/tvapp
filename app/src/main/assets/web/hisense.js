/* TV2K – the Hisense TV itself (VIDAA): which input is on screen, switching to the Xbox and back to the Fire TV,
 * its volume keys and standby. The connection lives in Java (VidaaClient); here the status is read every few
 * seconds, the inputs get friendly names, and the actions are passed on. Set up from the phone (Einstellungen → Geräte). */
(function () {
  'use strict';

  var N = window.Android || null;
  var DEMO = !N || !N.hisenseStatus;
  var st = DEMO ? demo() : {};
  var sig = '', hooks = [];

  function demo() {
    return {
      cert: true, certName: 'VidaaAppAndroidV01', ip: '192.168.1.50', connected: true, paired: true, pin: false, error: '', mac: true,
      state: { statetype: 'sourceswitch', sourceid: '3', sourcename: 'HDMI1', displayname: 'Amazon Fire TV' },
      sources: [{ sourceid: '0', sourcename: 'TV', displayname: 'TV Channels' }, { sourceid: '3', sourcename: 'HDMI1', displayname: 'Amazon Fire TV' },
        { sourceid: '6', sourcename: 'HDMI4', displayname: 'HDMI4' }, { sourceid: '4', sourcename: 'HDMI2', displayname: 'HDMI2' },
        { sourceid: '5', sourcename: 'HDMI3', displayname: 'HW-Q930H' }, { sourceid: '99', sourcename: 'Musikfreigabe', displayname: 'Musikfreigabe' }],
      volume: 12, muted: false
    };
  }

  function read() {
    if (!DEMO) { try { st = JSON.parse(N.hisenseStatus()) || {}; } catch (e) { /* keep the last one */ } }
    if (!DEMO && !st.ip) autoIp();
    var now = JSON.stringify([st.cert, st.connected, st.paired, st.pin, st.error, st.state, (st.sources || []).length, st.volume, st.muted]);
    if (now !== sig) {
      sig = now;
      hooks.forEach(function (fn) { try { fn(); } catch (e) { /* a view went away */ } });
      if (Z.phoneSnap) Z.phoneSnap();
    }
    return st;
  }
  /** The TV announces itself on the network as a media renderer (found for the sound settings) – take its address. */
  var autoTried = false;
  function autoIp() {
    if (autoTried) return;
    var tv = (Z.load('renderers', []) || []).filter(function (d) { return d && d.tv && /hisense|vidaa/i.test((d.name || '') + ' ' + (d.model || '')); })[0];
    if (!tv) return;
    autoTried = true;
    try { cmd({ cmd: 'ip', ip: new URL(tv.control).hostname }); } catch (e) { /* bad url */ }
  }
  function cmd(o) {
    if (DEMO) { demoDo(o); return 'ok'; }
    var r = N.hisenseDo(JSON.stringify(o));
    setTimeout(read, 350); setTimeout(read, 1200); setTimeout(read, 3000);
    return r;
  }
  function demoDo(o) {
    if (o.cmd === 'source') st.state = Object.assign({ statetype: 'sourceswitch' }, o.source);
    if (o.cmd === 'pair') st.pin = true;
    if (o.cmd === 'pin') { st.pin = false; st.paired = true; }
    if (o.cmd === 'power') st.state = o.on ? { statetype: 'remote_launcher' } : { statetype: 'fake_sleep_0' };
    sig = ''; read();
  }

  // ------------------------------------------------------------ inputs
  function inputs() { return Object.assign({ xbox: 'HDMI4', fire: 'HDMI1' }, Z.load('hisenseInputs', {})); }
  function kind(s) {
    var c = inputs(), n = String(s.sourcename || '').toUpperCase().replace(/\s+/g, ''), d = String(s.displayname || '');   // v46.2: "HDMI 4" too
    if (n === c.xbox.toUpperCase() || /xbox/i.test(d)) return 'xbox';
    if (n === c.fire.toUpperCase() || /fire ?tv|amazon/i.test(d)) return 'fire';
    if (n === 'TV' || String(s.sourceid) === '0') return 'tv';
    if (/^HW-|soundbar/i.test(d)) return 'sound';                           // the soundbar sits on the eARC input – nothing to watch
    if (/^(HDMI\d|AV|COMPONENT|YPBPR|VGA)$/.test(n)) return 'hdmi';
    return 'other';                                                          // music sharing and the like
  }
  function label(s) {
    var k = kind(s);
    if (k === 'xbox') return 'Xbox';
    if (k === 'fire') return 'Fire TV';
    if (k === 'tv') return 'Fernsehen';
    var d = String(s.displayname || ''), n = String(s.sourcename || '');
    return d && d.toUpperCase() !== n.toUpperCase() ? d + ' · ' + n : n || d || 'Eingang ' + s.sourceid;
  }
  var ORDER = { fire: 0, xbox: 1, hdmi: 2, tv: 3 };
  // VIDAA's usual numbers – used while the TV has not sent its own list (some sets never answer that question)
  var USUAL = [{ sourceid: '3', sourcename: 'HDMI1', displayname: 'HDMI1' }, { sourceid: '4', sourcename: 'HDMI2', displayname: 'HDMI2' },
    { sourceid: '5', sourcename: 'HDMI3', displayname: 'HDMI3' }, { sourceid: '6', sourcename: 'HDMI4', displayname: 'HDMI4' }, { sourceid: '0', sourcename: 'TV', displayname: 'TV' }];
  function all() { return st.sources && st.sources.length ? st.sources : st.connected ? USUAL : []; }
  /** Inputs worth switching to: Fire TV, Xbox, the other HDMI ports, TV channels. */
  function sources() {
    return all().filter(function (s) { return s && s.sourceid != null && ORDER[kind(s)] != null; })
      .sort(function (a, b) { return ORDER[kind(a)] - ORDER[kind(b)] || String(a.sourcename).localeCompare(String(b.sourcename)); });
  }
  function find(k) { return sources().filter(function (s) { return kind(s) === k; })[0] || null; }
  /** What is on screen: {kind: fire|xbox|hdmi|tv|home|app|off|'', id, label}. */
  function current() {
    var s = st.state || {}, t = s.statetype || '';
    if (/^fake_sleep_0/.test(t)) return { kind: 'off', id: '', label: 'Standby' };
    if (t === 'sourceswitch') {
      var src = all().filter(function (x) { return String(x.sourceid) === String(s.sourceid); })[0] || s;
      return { kind: kind(src), id: String(s.sourceid), label: label(src) };
    }
    if (t === 'livetv') return { kind: 'tv', id: '0', label: 'Fernsehen' + (s.channel_name ? ' · ' + s.channel_name : '') };
    if (t === 'remote_launcher') return { kind: 'home', id: '', label: 'Hisense-Startseite' };
    if (t === 'app') return { kind: 'app', id: '', label: s.name || 'App am Fernseher' };
    return { kind: '', id: '', label: '' };
  }
  function ready() { return !!(st.paired && st.connected); }
  function notReady() {
    Z.toast(!st.cert || !st.paired ? 'Hisense noch nicht verbunden – am Handy: Einstellungen → Geräte → Hisense' : 'Hisense gerade nicht erreichbar');
  }
  function select(s, quiet) {
    if (!ready()) return notReady();
    if (!s) return;
    cmd({ cmd: 'source', source: s });
    if (!quiet) Z.toast(label(s));
  }

  // ------------------------------------------------------------ Xbox: input, game sound; and back to the Fire TV
  function xbox() {
    if (!ready()) return notReady();
    var s = find('xbox');
    if (!s) return Z.toast('Kein Xbox-Eingang (' + inputs().xbox + ') am Fernseher gefunden');
    var sb = Z.soundbar && Z.soundbar.status && Z.soundbar.status().devices[0];
    if (sb && sb.on && !sb.offline && sb.mode && sb.mode !== 'GAME') { Z.save('hisenseSbMode', sb.mode); Z.soundbar.act('sb', 'mode', 'GAME'); }
    select(s, true);
    Z.toast('Xbox · zurück: Home auf der Fire-TV-Fernbedienung oder am Handy');
  }
  function fire() {
    if (!ready()) return notReady();
    var s = find('fire');
    if (!s) return;
    var prev = Z.load('hisenseSbMode', '');
    if (prev && Z.soundbar) { Z.soundbar.act('sb', 'mode', prev); Z.save('hisenseSbMode', ''); }
    select(s, true);
  }

  function snap() {
    return {
      cert: !!st.cert, certName: st.certName || '', ip: st.ip || '', connected: !!st.connected, connecting: !!st.connecting, paired: !!st.paired,
      pin: !!st.pin, error: st.error || '', mac: !!st.mac, volume: st.volume, muted: !!st.muted, inputs: inputs(),
      received: st.received || 0, log: st.log || [], listFromTv: !!(st.sources && st.sources.length),
      current: current(), ports: all().filter(function (s) { return /^HDMI\d$/i.test(s.sourcename || ''); }).map(function (s) { return s.sourcename; }),
      sources: sources().map(function (s) { return { id: String(s.sourceid), label: label(s), kind: kind(s) }; })
    };
  }

  Z.hisense = {
    status: read, ready: ready, sources: sources, label: label, kind: kind, current: current, snap: snap,
    onChange: function (fn) { hooks.push(fn); return function () { hooks = hooks.filter(function (h) { return h !== fn; }); }; },
    select: select, selectId: function (id) { select(all().filter(function (s) { return String(s.sourceid) === String(id); })[0]); },
    xbox: xbox, fire: fire,
    key: function (k) { if (ready()) cmd({ cmd: 'key', key: k }); },
    power: function (on) { cmd({ cmd: 'power', on: !!on }); },
    pair: function () { return cmd({ cmd: 'pair' }); },
    pin: function (code) { return cmd({ cmd: 'pin', code: String(code || '') }); },
    setIp: function (ip) { return cmd({ cmd: 'ip', ip: String(ip || '').trim() }); },
    forget: function (all) { return cmd({ cmd: 'forget', all: !!all }); },
    setInputs: function (o) {
      var c = inputs();
      ['xbox', 'fire'].forEach(function (k) { if (o && /^HDMI\d$/i.test(o[k] || '')) c[k] = String(o[k]).toUpperCase(); });
      Z.save('hisenseInputs', c); sig = ''; read();
    }
  };
  read();
  // every 3 s while TV2K is in front or the phone looks; behind another app every 15 s
  var readAt = 0;
  if (!DEMO) setInterval(function () {
    if (Z.isOverlay && Z.away && Z.away()) return;                 // v35: hidden control center: the TV2K page reads
    if (Z.away && Z.away() && !(Z.phoneWatching && Z.phoneWatching()) && Date.now() - readAt < 15000) return;
    readAt = Date.now(); read();
  }, 3000);
})();
