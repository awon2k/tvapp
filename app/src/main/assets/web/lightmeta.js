/* v49.3: what TV2K knows about each light beyond its maker's app – for the Licht page (TV and phone).
 * - name:  one name for TV2K and Apple Home (the Siri name in hapCfg.names, shared by all TVs). The Govee and WiZ apps keep theirs.
 * - room:  the room it belongs to (own choice in lightMeta.rooms, shared; else its place on the plan; '' = none).
 * - ble:   a Bluetooth light – it only works at the TV that talks to it.
 * - home:  whether Apple Home shows it (null: no bridge).
 * - Home's schedules: Apple Home is where the rules live (owner, 2026-12-13). TV2K cannot read them, so it shows what
 *   Home did: switching that recurs at about the same time on several days (from homekit.js' hapLightLog). */
(function () {
  if (!window.Z || !Z.lights) return;
  var L = Z.lights, base = L.list, metaC = null, metaAt = 0, namesC = null, planC = null;
  var DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

  function meta() { if (!metaC || Date.now() - metaAt > 2000) { metaC = Z.load('lightMeta', {}) || {}; namesC = ((Z.load('hapCfg', {}) || {}).names) || {}; planC = null; metaAt = Date.now(); } return metaC; }
  function names() { meta(); return namesC; }
  function geo() { return Z.floorplan && Z.floorplan.geometry ? Z.floorplan.geometry() : null; }
  function planRooms() {
    if (planC) return planC;
    planC = {};
    var g = geo();
    ((g && g.places) || []).forEach(function (p) { if (p.mode === 'licht' && p.light) planC[p.light] = p.room; });
    return planC;
  }
  function rooms() { var g = geo(); return ((g && g.rooms) || []).map(function (r) { return { id: r.id, name: r.name }; }); }

  L.list = function () {
    var m = meta(), n = names(), pr = planRooms(), own = m.rooms || {};
    var shown = Z.homekit && Z.homekit.isShown ? Z.homekit.isShown : null;
    return base.apply(L, arguments).map(function (l) {
      var x = Object.assign({}, l), nm = n['light:' + l.id];
      if (nm && nm !== l.name) { x.orig = l.name; x.name = nm; }
      x.planRoom = pr[l.id] || '';
      x.room = own[l.id] != null ? own[l.id] : x.planRoom;
      x.roomOwn = own[l.id] != null;
      if (/^ble:/.test(l.id) || l.ble) { x.ble = true; x.bleNote = 'Bluetooth · nur an diesem Fernseher'; }
      x.home = shown ? shown('light:' + l.id) : null;
      return x;
    });
  };
  /** A name for TV2K and Apple Home ('' = the maker app's name again). */
  L.rename = function (id, name) {
    var v = String(name || '').trim().slice(0, 40);
    if (Z.homekit && Z.homekit.device) Z.homekit.device('light:' + id, { name: v });
    else { var c = Z.load('hapCfg', {}) || {}; c.names = c.names || {}; if (v) c.names['light:' + id] = v; else delete c.names['light:' + id]; delete c.aids; delete c.next; Z.save('hapCfg', c); }   // v50.5: numbers stay with the bridge
    metaAt = 0;
    Z.toast(v ? 'Heißt jetzt „' + v + '“ – auch in Apple Home' : 'Name wie in der App');
  };
  /** Its room (a plan room id; '' = none; null = back to its place on the plan). */
  L.setRoom = function (id, room) {
    var m = Z.load('lightMeta', {}) || {};
    m.rooms = m.rooms || {};
    if (room == null) delete m.rooms[id]; else m.rooms[id] = String(room);
    Z.save('lightMeta', m); metaAt = 0;
  };
  L.showInHome = function (id, on) { if (Z.homekit && Z.homekit.device) Z.homekit.device('light:' + id, { shown: !!on }); metaAt = 0; };
  L.rooms = rooms;

  // ------------------------------------------------------------ Home's rules, as far as TV2K can see them
  function pad(m) { var h = Math.floor(m / 60), mm = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm; }
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  /** [{on, time: 'hh:mm', days: [0–6] | null (every day), n, text}] for one light (or all lights when id is empty). */
  function homeRules(id) {
    var log = (Z.load('hapLightLog', []) || []).filter(function (e) {
      return Date.now() - e.t < 21 * 864e5 && (!id || e.k === 'light:' + id || e.k === 'lights:all');
    });
    var out = [];
    [true, false].forEach(function (on) {
      var ev = log.filter(function (e) { return e.on === on; }).map(function (e) { var d = new Date(e.t); return { m: d.getHours() * 60 + d.getMinutes(), t: e.t, wd: d.getDay(), k: e.k }; })
        .sort(function (a, b) { return a.m - b.m; });
      var used = {};
      ev.forEach(function (e, i) {
        if (used[i]) return;
        var grp = ev.filter(function (f, j) { return !used[j] && Math.abs(f.m - e.m) <= 12; });
        var days = {}; grp.forEach(function (f) { days[dayKey(f.t)] = f.wd; });
        if (Object.keys(days).length < 3) return;                      // three different days at about the same time: a rule
        ev.forEach(function (f, j) { if (Math.abs(f.m - e.m) <= 12) used[j] = 1; });
        var ms = grp.map(function (f) { return f.m; }).sort(function (a, b) { return a - b; }), mid = ms[Math.floor(ms.length / 2)];
        var wds = Object.keys(days).map(function (k) { return days[k]; }).filter(function (d, k, a) { return a.indexOf(d) === k; }).sort(function (a, b) { return (a + 6) % 7 - (b + 6) % 7; });   // Mo first
        var ts = grp.map(function (f) { return f.t; }), span = Math.round((Math.max.apply(null, ts) - Math.min.apply(null, ts)) / 864e5) + 1;
        var every = wds.length >= 5 && Object.keys(days).length >= .7 * span;   // most days in the time seen – else the weekdays it was on
        var all = grp.every(function (f) { return f.k === 'lights:all'; });
        out.push({ on: on, time: pad(mid), days: every ? null : wds, n: Object.keys(days).length, all: all,
          text: 'Home schaltet ' + (all && id ? 'alle Lichter ' : '') + (every ? 'täglich' : wds.map(function (d) { return DAYS[d]; }).join(', ')) + ' gegen ' + pad(mid) + (on ? ' an' : ' aus') });
      });
    });
    return out.sort(function (a, b) { return a.time < b.time ? -1 : 1; });
  }
  /** The last time Home switched it: {on, t, text} or null. */
  function homeLast(id, withAll) {                                   // withAll: also "Alle Lichter" from Home
    var e = (Z.load('hapLightLog', []) || []).filter(function (x) { return x.k === 'light:' + id || (withAll && x.k === 'lights:all'); })[0];
    if (!e) return null;
    var d = new Date(e.t), today = dayKey(Date.now()) === dayKey(e.t);
    return { on: e.on, t: e.t, text: 'zuletzt von Home ' + (e.on ? 'an' : 'aus') + ': ' + (today ? 'heute ' : DAYS[d.getDay()] + ' ') + pad(d.getHours() * 60 + d.getMinutes()) };
  }
  L.homeRules = homeRules;
  L.homeLast = homeLast;
  /** For the pages' note: the rules live in Apple Home. */
  L.homeNote = function () {
    var on = Z.homekit && Z.homekit.hub ? Z.homekit.hub().on : false;
    return on ? 'Zeitpläne laufen in Apple Home (HomePod) – ändern in der Home-App. Hier steht, was Home regelmäßig schaltet.'
      : 'Zeitpläne laufen in Apple Home – dafür Apple Home in den Einstellungen am Handy einschalten.';
  };

  // demo: three weeks of a living-room evening rule, so the page has something to show
  if (!Z.isNative && /[?&]demo\b/.test(location.search) && !(Z.load('hapLightLog', []) || []).length) {
    var demo = [], first = (L.list()[0] || {}).id;
    for (var i = 1; i <= 9 && first; i++) {
      var d = new Date(Date.now() - i * 864e5); d.setHours(23, (i * 3) % 7, 0, 0); demo.push({ k: 'lights:all', on: false, t: d.getTime() });
      if (i % 2) { var e = new Date(Date.now() - i * 864e5); e.setHours(17, 40 + i % 5, 0, 0); demo.push({ k: 'light:' + first, on: true, t: e.getTime() }); }
    }
    Z.save('hapLightLog', demo.sort(function (a, b) { return b.t - a.t; }));
  }
})();
