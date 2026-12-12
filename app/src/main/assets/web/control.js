/* TV2K – control center (like iOS): ▲ from the top bar drops it down, Back closes it.
 * Lights, sound of any room (this TV or a speaker/TV elsewhere), music, screen dimming,
 * screensaver, next background, settings. Built fresh each time it opens – nothing runs while closed. */
(function () {
  'use strict';

  var $ = Z.$;
  var DIM = [0, .35, .6, .8];
  var dim = 0;
  var planOff = null, planBox = null;                     // the small plan in the light section (taken away on close)

  function tile(key, cls, html, run) {
    var b = Z.el('button', 'cc-tile focusable ' + (cls || ''));
    b.dataset.key = 'cc:' + key;
    b.innerHTML = html;
    if (run) b.addEventListener('click', run);
    return b;
  }
  function refreshSoon(ms) { setTimeout(function () { if (!$('control').hidden) Z.keepFocus(render); }, ms || 600); }
  function section(title, cls) {
    var box = Z.el('div', 'cc-section wide ' + (cls || ''));
    if (title) box.appendChild(Z.el('div', 'cc-head', title));
    return box;
  }
  function render() {
    var grid = document.createDocumentFragment();
    var over = Z.isOverlay;

    // what is playing: on this TV (Netflix, Spotify …) and on Sonos
    var tv = Z.tvMedia && Z.tvMedia.get(), sp = Z.sonosMain && Z.sonosMain();
    if ((tv && tv.title) || sp) {
      var play = section('', 'cc-players');
      if (tv && tv.title) play.appendChild(player('tv', tv.app, tv.title + (tv.artist ? ' · ' + tv.artist : ''), tv.playing, tv.art,
        function () { Z.tvMedia.action('previous'); refreshSoon(); }, function () { Z.tvMedia.action('toggle'); refreshSoon(); }, function () { Z.tvMedia.action('next'); refreshSoon(); }));
      if (sp) play.appendChild(player('sonos', 'Sonos · ' + sp.name, sp.title || (sp.playing ? 'Läuft' : 'Pausiert'), sp.playing, '',
        sp.prev || null, function () { sp.toggle(); refreshSoon(800); }, function () { sp.next(); refreshSoon(800); }));
      grid.appendChild(play);
    }

    // lights: the small live plan, then every light on its own (OK switches, hold OK: ▲▼ dims) and all on/off
    var lights = Z.lights ? Z.lights.list() : [];
    if (lights.length) {
      var on = lights.filter(function (l) { return l.on; }).length;
      var ls = section('Licht · ' + (on ? on + ' an' : 'alle aus'), 'cc-lights');
      // v34: no plan here any more – the control center is a slim dock; the plan lives on its own page
      var lg = Z.el('div', 'cc-lgrid');
      lights.forEach(function (l) {
        var b = tile('l:' + l.id, 'cc-light' + (l.on ? ' active' : '') + (l.offline ? ' off' : ''),
          '<span class="cc-ic"' + (l.on ? ' style="background:' + l.color + ';color:#121420;box-shadow:0 0 1rem ' + l.color + '"' : '') + '>' + icon(l.icon) + '</span>' +
          '<span class="cc-txt"><b></b><span>' + (l.offline ? 'Nicht erreichbar' : l.on ? 'An' + (l.b != null ? ' · ' + l.b + ' %' : '') : 'Aus') + '</span></span>',
          function () { Z.lights.toggle(l.id); refreshSoon(300); });
        b.querySelector('b').textContent = l.name;
        if (!l.offline) {
          b.dataset.hold = '1';
          b.addEventListener('hold', function () {
            Z.toast('▲▼ dimmen · OK fertig');
            Z.state.capture = function (k) {
              if (k === 'up' || k === 'down') { Z.lights.dim(l.id, k === 'up' ? 1 : -1); refreshSoon(150); return true; }
              Z.state.capture = null; return k === 'enter' || k === 'back';
            };
          });
        }
        lg.appendChild(b);
      });
      lg.appendChild(tile('lights', 'cc-light' + (on ? '' : ' active'), '<span class="cc-ic">' + icon('power') + '</span><span class="cc-txt"><b>' + (on ? 'Alle aus' : 'Alle an') + '</b><span>' + lights.length + ' Lichter</span></span>',
        function () { Z.lightsAll(!on); refreshSoon(800); }));
      ls.appendChild(lg);
      grid.appendChild(ls);
    }

    // the Hisense: what is on screen and the inputs to switch to (Fire TV, Xbox, other HDMI, TV channels)
    var hs = Z.hisense && Z.hisense.status();
    if (hs && hs.cert) {
      var cur = Z.hisense.current(), list = Z.hisense.sources();
      var ins = section('Fernseher · ' + (hs.connected && hs.paired ? (cur.label || 'Verbunden') : hs.paired ? 'Nicht erreichbar' : 'Am Handy verbinden'), 'cc-inputs');
      var ig = Z.el('div', 'cc-lgrid');
      list.forEach(function (s) {
        var k = Z.hisense.kind(s), here = cur.id === String(s.sourceid);
        var b = tile('in:' + s.sourceid, 'cc-light' + (here ? ' active' : '') + (hs.connected ? '' : ' off'),
          '<span class="cc-ic' + (k === 'xbox' && Z.xbox && Z.xbox.appIcon() ? ' has-app' : '') + '">' + (k === 'xbox' && Z.xbox ? Z.xbox.iconHtml() : icon(k === 'tv' ? 'tv' : k === 'fire' ? 'home' : 'monitor')) + '</span><span class="cc-txt"><b></b><span>' + (here ? 'Läuft' : s.sourcename) + '</span></span>',
          function () { if (k === 'xbox') Z.hisense.xbox(); else if (k === 'fire') Z.hisense.fire(); else Z.hisense.select(s); refreshSoon(1500); });
        b.querySelector('b').textContent = Z.hisense.label(s);
        ig.appendChild(b);
      });
      if (!list.length) ig.appendChild(Z.el('div', 'cc-note', hs.error || 'Verbinde …'));
      ins.appendChild(ig);
      grid.appendChild(ins);
    }

    // v37: the robot vacuum – what it does, start/pause, back to the station
    var rb = Z.robot && Z.robot.status();
    if (rb && rb.configured) {
      var rs = section('Saugroboter · ' + rb.text, 'cc-robot');
      var rg = Z.el('div', 'cc-lgrid');
      rg.appendChild(tile('robot:toggle', 'cc-light' + (rb.cleaning ? ' active' : ''), '<span class="cc-ic">' + icon(rb.cleaning ? 'pause' : 'play') + '</span><span class="cc-txt"><b>' +
        (rb.cleaning ? 'Pause' : rb.paused ? 'Weiter' : 'Saugen') + '</b><span>' + (rb.detail || (rb.fan || rb.name)) + '</span></span>', function () { Z.robot.act('toggle'); refreshSoon(1800); }));
      rg.appendChild(tile('robot:home', 'cc-light' + (rb.state === 6 ? ' active' : ''), '<span class="cc-ic">' + icon('home') + '</span><span class="cc-txt"><b>Zur Station</b><span>' +
        (rb.battery != null ? rb.battery + ' % Akku' : '') + '</span></span>', function () { Z.robot.act('home'); refreshSoon(1800); }));
      if (!over && Z.robotPanel) rg.appendChild(tile('robot:more', 'cc-light', '<span class="cc-ic">' + icon('sliders') + '</span><span class="cc-txt"><b>Mehr</b><span>Räume · Saugkraft · Wartung</span></span>', function () { Z.closeOverlay(); setTimeout(Z.robotPanel.open, 60); }));   // v39
      rs.appendChild(rg);
      grid.appendChild(rs);
    }

    // v47: the air purifier and the radiators (devcards.js)
    if (Z.devSections) Z.devSections(grid, tile, refreshSoon, section);

    // small switches in one row of round buttons, like on a phone
    var qs = Z.el('div', 'cc-quick wide');
    var q = function (key, ic, name, sub, active, run) {
      var b = tile(key, 'cc-q' + (active ? ' active' : ''), '<span class="cc-ic">' + icon(ic) + '</span><b>' + name + '</b><span>' + sub + '</span>', run);
      qs.appendChild(b);
    };
    if (Z.sleep) q('sleep', 'moon', 'Sleep-Timer', Z.sleep.text(), Z.sleep.on(), function () { Z.sleep.step(); Z.keepFocus(render); });
    if (Z.kitchenTimer) q('timer', 'timer', 'Timer', Z.kitchenTimer.text(), Z.kitchenTimer.on(), function () { Z.kitchenTimer.step(); Z.keepFocus(render); });
    if (!over) {
      q('dim', 'moon', 'Dunkler', dim ? Math.round(DIM[dim] * 100) + ' %' : 'Aus', !!dim, function () { Z.dim.cycle(); Z.keepFocus(render); });
      q('saver', 'monitor', 'Schoner', 'Jetzt', false, function () { Z.closeOverlay(); setTimeout(Z.showSaver, 150); });
      if (Z.bgNext) q('bg', 'image', 'Hintergrund', 'Nächstes', false, function () { Z.bgNext(); });
    } else {
      q('home', 'home', 'TV2K', 'Start-Seite', false, function () { if (window.Android && Android.openZuhause) Android.openZuhause(''); });
    }
    if (Z.update) q('update', 'refresh', 'Update', Z.update.busy() ? 'Lädt …' : Z.update.ready() ? 'Installieren' : Z.isNative ? 'Suchen' : '–', Z.update.ready(),
      function () { Z.update.run(); Z.toast(Z.update.ready() ? 'Update wird geladen …' : 'Suche nach einem Update …'); refreshSoon(2500); });
    q('settings', 'settings', 'Einstellungen', 'Alles', false,
      function () { if (over && window.Android && Android.openZuhause) Android.openZuhause('settings'); else { Z.closeOverlay(); Z.openSettings(); } });
    grid.appendChild(qs);
    Z.replace($('controlGrid'), grid);
  }
  function player(key, src, title, playing, art, prev, toggle, next) {
    var box = Z.el('div', 'cc-player');
    box.innerHTML = '<span class="cc-art">' + (art ? '<img alt="" src="' + String(art).replace(/"/g, '&quot;') + '">' : icon('music')) + '</span>' +
      '<span class="cc-txt"><span class="cc-src"></span><b></b></span>';
    box.querySelector('.cc-src').textContent = src;
    box.querySelector('b').textContent = title;
    var img = box.querySelector('img'); if (img) img.onerror = function () { img.remove(); };
    var ctr = Z.el('div', 'cc-row');
    if (prev) ctr.appendChild(tile(key + ':prev', 'mini', icon('prev'), prev));
    ctr.appendChild(tile(key + ':toggle', 'mini play', icon(playing ? 'pause' : 'play'), toggle));
    if (next) ctr.appendChild(tile(key + ':next', 'mini', icon('next'), next));
    box.appendChild(ctr);
    return box;
  }
  function applyDim() {
    $('dimmer').hidden = !dim;
    $('dimmer').style.opacity = DIM[dim];
  }

  /** Shared with the "Dunkler" card on the start page. */
  Z.dim = {
    level: function () { return dim; },
    text: function () { return dim ? Math.round(DIM[dim] * 100) + ' % dunkler' : 'Aus'; },
    cycle: function () { dim = (dim + 1) % DIM.length; applyDim(); if (Z.hooks.dim) Z.hooks.dim.forEach(function (f) { f(); }); }
  };
  var hsOff = null;
  Z.openControl = function () {
    render();
    if (Z.hisense && !hsOff) hsOff = Z.hisense.onChange(function () { if (!$('control').hidden) Z.keepFocus(render); });
    document.body.classList.add('cc-open');
    Z.overlay($('control'), function () { if (hsOff) { hsOff(); hsOff = null; } if (planOff) { planOff(); planOff = null; planBox = null; } Z.state.capture = null; document.body.classList.remove('cc-open'); if (Z.isOverlay && !Z.state.hiding && window.Android && Android.finishOverlay) Android.finishOverlay(); });
    if (Z.audio) Z.audio.refresh().then(function () { if (!$('control').hidden) Z.keepFocus(render); });
  };
})();
