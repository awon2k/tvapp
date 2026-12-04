/* TV2K – v30: the side panel of the home screen (Zuhause). Next to the live plan: weather, the next appointment,
 * what plays (OK pauses), the Xbox and one line about the flat (OK: control center). Built again only when its
 * content changed; refreshed while the home screen is on, not behind other apps. */
(function () {
  'use strict';

  var $ = Z.$, sig = '';

  function item(key, ic, eyebrow, main, sub, run, extra) {
    var b = Z.el('button', 'hs-item focusable' + (extra && extra.cls ? ' ' + extra.cls : ''));
    b.dataset.key = 'home:' + key;
    if (extra && extra.color) b.style.setProperty('--c', extra.color);
    b.innerHTML = '<span class="hs-ic">' + icon(ic) + '</span><span class="hs-txt"><i></i><b></b><span></span></span>' +
      (extra && extra.action ? '<span class="hs-act">' + icon(extra.action) + '</span>' : '');
    b.querySelector('i').textContent = eyebrow;
    b.querySelector('b').textContent = main;
    b.querySelector('.hs-txt span').textContent = sub || '';
    b.addEventListener('click', run);
    return b;
  }

  /** What plays: this Fire TV, then Sonos, then the Xbox on the Hisense. */
  function playing() {
    var tv = Z.tvMedia && Z.tvMedia.get();
    if (tv && tv.title) return { ic: 'tv', eyebrow: tv.playing ? 'Läuft · ' + (tv.app || 'Fernseher') : 'Pausiert · ' + (tv.app || 'Fernseher'), main: tv.title, sub: tv.artist || '',
      action: tv.playing ? 'pause' : 'play', run: function () { Z.tvMedia.action('toggle'); setTimeout(render, 600); } };
    var sp = Z.sonosMain && Z.sonosMain();
    if (sp && sp.title) return { ic: 'music', eyebrow: (sp.playing ? 'Läuft · Sonos ' : 'Pausiert · Sonos ') + sp.name, main: sp.title, sub: '',
      action: sp.playing ? 'pause' : 'play', run: function () { sp.toggle(); setTimeout(render, 900); } };
    return null;
  }

  function model() {
    var out = [];
    var w = Z.weatherNow && Z.weatherNow();
    if (w) out.push(['weather', w.icon, w.place, w.temp + '° · ' + w.text, 'H ' + w.hi + '° · T ' + w.lo + '°', 'today']);
    var c = Z.calendarNext && Z.calendarNext();
    out.push(c ? ['cal', 'calendar', 'Als Nächstes', c.title, c.when, 'today', c.color] : ['cal', 'calendar', 'Kalender', 'Nichts mehr heute', 'Termine auf „Heute“', 'today']);
    var p = playing();
    if (p) out.push(['play', p.ic, p.eyebrow, p.main, p.sub, 'play', null, p.action]);
    var x = Z.xbox && Z.xbox.status();
    if (x && (x.known || x.on)) out.push(['xbox', 'gamepad', 'Xbox', x.onTv ? 'Am Fernseher' : x.on ? 'An' : 'Schläft', 'OK: spielen', 'xbox', '#5ee07a']);
    var lights = Z.lights ? Z.lights.list() : [], on = lights.filter(function (l) { return l.on; }).length;
    var parts = [on ? (on === 1 ? '1 Licht an' : on + ' Lichter an') : 'Alle Lichter aus'];
    var sb = Z.soundbar && Z.soundbar.status && Z.soundbar.status().devices[0];
    if (sb && sb.on && !sb.offline) parts.push('Soundbar an');
    out.push(['flat', 'plan', 'Wohnung', parts[0], parts.slice(1).join(' · ') || 'OK: Kontrollzentrum', 'control']);
    return out;
  }

  function render() {
    var box = $('homeSide');
    if (!box || box.offsetParent === null) return;
    var m = model(), s = JSON.stringify(m);
    if (s === sig) return;
    sig = s;
    var p = playing();
    Z.keepFocus(function () {
      var f = document.createDocumentFragment();
      m.forEach(function (r) {
        var run = r[5] === 'today' ? function () { Z.showPage('start', true); }
          : r[5] === 'play' ? (p ? p.run : function () {})
          : r[5] === 'xbox' ? function () { Z.xbox.play(); }
          : function () { if (Z.openControl) Z.openControl(); };
        f.appendChild(item(r[0], r[1], r[2], r[3], r[4], run, { color: r[6], action: r[7], cls: 'hs-' + r[0] }));
      });
      Z.replace(box, f);
    });
  }

  Z.homeSide = { render: render };
  Z.hooks.page.push(function (name) { if (name === 'licht') { sig = ''; render(); } });
  Z.hooks.resume.push(function () { sig = ''; render(); });
  if (Z.hisense) Z.hisense.onChange(render);
  setInterval(function () { if (!(Z.away && Z.away()) && !Z.state.saverOn) render(); }, 5000);
  setTimeout(render, 800);                                // weather and calendar arrive a moment after the start
})();
