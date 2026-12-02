/* Zuhause – control center (like iOS): ▲ from the top bar drops it down, Back closes it.
 * Lights, sound of any room (this TV or a speaker/TV elsewhere), music, screen dimming,
 * screensaver, next background, settings. Built fresh each time it opens – nothing runs while closed. */
(function () {
  'use strict';

  var $ = Z.$;
  var DIM = [0, .35, .6, .8];
  var dim = 0;

  function tile(key, cls, html, run) {
    var b = Z.el('button', 'cc-tile focusable ' + (cls || ''));
    b.dataset.key = 'cc:' + key;
    b.innerHTML = html;
    if (run) b.addEventListener('click', run);
    return b;
  }
  function render() {
    var grid = document.createDocumentFragment();
    var on = Z.lightsOnCount ? Z.lightsOnCount() : -1;

    // lights: one big switch
    if (on >= 0) {
      grid.appendChild(tile('lights', 'wide' + (on ? ' active' : ''),
        '<span class="cc-ic">' + icon('bulb') + '</span><span class="cc-txt"><b>Licht</b><span>' + (on ? on + (on === 1 ? ' Licht an · OK alle aus' : ' Lichter an · OK alle aus') : 'Alle aus · OK alle an') + '</span></span>',
        function () { Z.lightsAll(!on); setTimeout(function () { Z.keepFocus(render); }, 600); }));
    }

    // sound: which device, level, − + mute
    if (Z.audio) {
      var lv = Z.audio.level(), sources = Z.audio.sources(), cur = Z.audio.current();
      var box = Z.el('div', 'cc-sound wide');
      box.innerHTML = '<div class="cc-sound-head"><span class="cc-ic">' + icon(lv.muted ? 'volumeOff' : 'volume') + '</span>' +
        '<span class="cc-txt"><b>' + (lv.volume != null && !lv.muted ? lv.volume : lv.muted ? 'Stumm' : '–') + '</b><span>' + lv.name + '</span></span></div>' +
        '<div class="cc-level"><i style="width:' + (lv.volume != null && !lv.muted ? Math.max(2, lv.volume) : 0) + '%"></i></div>';
      var row = Z.el('div', 'cc-row');
      row.appendChild(tile('vol-', 'mini', icon('minus'), function () { Z.audio.change(-1); setTimeout(function () { Z.keepFocus(render); }, 400); }));
      row.appendChild(tile('vol+', 'mini', icon('plus'), function () { Z.audio.change(1); setTimeout(function () { Z.keepFocus(render); }, 400); }));
      row.appendChild(tile('mute', 'mini' + (lv.muted ? ' warn' : ''), icon(lv.muted ? 'volumeOff' : 'volume'), function () { Z.audio.mute(); setTimeout(function () { Z.keepFocus(render); }, 400); }));
      if (sources.length > 1) {
        var i = sources.map(function (s) { return s.id; }).indexOf(cur);
        row.appendChild(tile('src', 'mini src', '<span>' + (sources[(i + 1) % sources.length].name) + ' ›</span>', function () {
          Z.audio.select(sources[(i + 1) % sources.length].id);
          setTimeout(function () { Z.keepFocus(render); }, 500);
        }));
      }
      box.appendChild(row);
      grid.appendChild(box);
    }

    // music (Sonos)
    var sp = Z.sonosMain && Z.sonosMain();
    if (sp) {
      grid.appendChild(tile('music', sp.playing ? 'active' : '',
        '<span class="cc-ic">' + icon(sp.playing ? 'pause' : 'play') + '</span><span class="cc-txt"><b>' + sp.name + '</b><span>' + (sp.title || (sp.playing ? 'Läuft' : 'Pausiert')) + '</span></span>',
        function () { sp.toggle(); setTimeout(function () { Z.keepFocus(render); }, 800); }));
    }

    // screen dimming – handy in bed (inside Zuhause)
    grid.appendChild(tile('dim', dim ? 'active' : '',
      '<span class="cc-ic">' + icon('moon') + '</span><span class="cc-txt"><b>Dunkler</b><span>' + (dim ? Math.round(DIM[dim] * 100) + ' % abgedunkelt' : 'Aus') + '</span></span>',
      function () { Z.dim.cycle(); Z.keepFocus(render); }));
    grid.appendChild(tile('saver', '', '<span class="cc-ic">' + icon('monitor') + '</span><span class="cc-txt"><b>Bildschirmschoner</b><span>Jetzt starten</span></span>',
      function () { Z.closeOverlay(); setTimeout(Z.showSaver, 150); }));
    if (Z.bgNext) grid.appendChild(tile('bg', '', '<span class="cc-ic">' + icon('image') + '</span><span class="cc-txt"><b>Hintergrund</b><span>Nächstes Bild</span></span>', function () { Z.bgNext(); }));
    grid.appendChild(tile('settings', '', '<span class="cc-ic">' + icon('settings') + '</span><span class="cc-txt"><b>Einstellungen</b><span>Alles einrichten</span></span>',
      function () { Z.closeOverlay(); Z.openSettings(); }));
    Z.replace($('controlGrid'), grid);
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
  Z.openControl = function () {
    render();
    Z.overlay($('control'));
    if (Z.audio) Z.audio.refresh().then(function () { if (!$('control').hidden) Z.keepFocus(render); });
  };
})();
