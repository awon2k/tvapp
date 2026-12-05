/* TV2K – a pet in the screensaver (Einstellungen → Allgemein): Leo the lion – a cub that sleeps, wakes, yawns and bobs
 * to music, and grows into a grown lion over about six weeks – or the lucky cat (maneki-neko): white porcelain, red
 * ears and collar, golden bell, beckoning with its raised paw. Vector art, animated with transforms only. */
(function () {
  'use strict';

  if (Z.isOverlay) return;
  var GROW_DAYS = 42;
  // v36.1: only in the screensaver; which one: Leo the lion, the lucky cat, or none
  var kind = Z.load('petKind', Z.load('pet', true) === false ? 'off' : 'lion');
  if (['lion', 'cat', 'off'].indexOf(kind) < 0) kind = 'lion';
  var born = Z.load('petBorn', 0);
  if (!born) { born = Date.now(); Z.save('petBorn', born); }

  function ageDays() { return (Date.now() - born) / 86400000; }
  function grown() { return Math.max(0, Math.min(1, ageDays() / GROW_DAYS)); }
  function stage() { var t = grown(); return t < .25 ? 'Baby' : t < .6 ? 'Jungtier' : t < 1 ? 'Halbstark' : 'Ausgewachsen'; }

  // ------------------------------------------------------------ the drawing (facing right, feet on y = 141)
  var NS = 'http://www.w3.org/2000/svg', uid = 0;
  function svgLion() {
    var p = 'ln' + (++uid) + '-';
    var petals = '';
    for (var i = 0; i < 18; i++) {
      var a = i / 18 * 360, r = 31, x = 150 + Math.cos(a * Math.PI / 180) * r, y = 66 + Math.sin(a * Math.PI / 180) * r;
      petals += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="12.5" ry="19" transform="rotate(' + (a + 90).toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>';
    }
    var leg = function (cls, x, far) {
      return '<g class="ln-leg ' + cls + '"><rect x="' + (x - 7.5) + '" y="104" width="15" height="37" rx="7.5" fill="' + (far ? 'url(#' + p + 'far)' : 'url(#' + p + 'fur)') + '"/>' +
        '<ellipse cx="' + (x + 1.5) + '" cy="138.5" rx="9.5" ry="4.6" fill="' + (far ? '#d9954e' : '#f7cf8f') + '"/>' +
        (far ? '' : '<path d="M' + (x - 2) + ' 136.5v3.2M' + (x + 2.5) + ' 136.5v3.2" stroke="#c8823e" stroke-width="1.1" stroke-linecap="round"/>') + '</g>';
    };
    return '<svg class="lion" viewBox="0 0 200 150" xmlns="' + NS + '" aria-hidden="true"><defs>' +
      '<radialGradient id="' + p + 'fur" cx="42%" cy="30%" r="80%"><stop offset="0" stop-color="#fbd089"/><stop offset=".55" stop-color="#eda650"/><stop offset="1" stop-color="#cf7f30"/></radialGradient>' +
      '<radialGradient id="' + p + 'far" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#e09a4c"/><stop offset="1" stop-color="#b8692a"/></radialGradient>' +
      '<radialGradient id="' + p + 'head" cx="40%" cy="32%" r="75%"><stop offset="0" stop-color="#fde0a6"/><stop offset=".6" stop-color="#f0ad58"/><stop offset="1" stop-color="#d88a3a"/></radialGradient>' +
      '<radialGradient id="' + p + 'mane" cx="50%" cy="50%" r="55%"><stop offset=".45" stop-color="#c46a2c"/><stop offset=".8" stop-color="#9a4b1e"/><stop offset="1" stop-color="#7a3816"/></radialGradient>' +
      '<linearGradient id="' + p + 'belly" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe2b4" stop-opacity="0"/><stop offset=".5" stop-color="#fde8c2"/><stop offset="1" stop-color="#fbe2b4"/></linearGradient>' +
      '</defs>' +
      '<ellipse class="ln-shadow" cx="100" cy="141.5" rx="60" ry="5" fill="rgba(0,0,0,.32)"/>' +
      '<g class="ln-all">' +
        '<g class="ln-tail"><path d="M56 98C40 95 31 84 29 70C28 62 31 55 36 52" fill="none" stroke="url(#' + p + 'fur)" stroke-width="7" stroke-linecap="round"/>' +
          '<path d="M36 52c-6-2-10-9-6-14c3 4 6 3 8 0c2 5 5 6 8 4c0 6-5 11-10 10z" fill="#8a431b"/></g>' +
        '<g class="ln-legs far">' + leg('ln-bf', 82, true) + leg('ln-ff', 138, true) + '</g>' +
        '<g class="ln-torso"><ellipse cx="98" cy="101" rx="47" ry="25" fill="url(#' + p + 'fur)"/>' +
          '<ellipse cx="104" cy="113" rx="33" ry="11" fill="url(#' + p + 'belly)"/>' +
          '<ellipse cx="70" cy="104" rx="19" ry="21" fill="url(#' + p + 'fur)"/></g>' +
        '<ellipse class="ln-haunch" cx="72" cy="124" rx="22" ry="17" fill="url(#' + p + 'fur)"/>' +
        '<g class="ln-legs near">' + leg('ln-bn', 70, false) + leg('ln-fn', 127, false) + '</g>' +
        '<g class="ln-head">' +
          '<g class="ln-mane" fill="url(#' + p + 'mane)">' + petals + '<circle cx="150" cy="66" r="31"/></g>' +
          '<g class="ln-tuft" fill="#c46a2c"><ellipse cx="146" cy="38" rx="4" ry="8" transform="rotate(-18 146 38)"/><ellipse cx="152" cy="36" rx="4" ry="9"/><ellipse cx="158" cy="38" rx="4" ry="8" transform="rotate(18 158 38)"/></g>' +
          '<circle cx="127" cy="45" r="10.5" fill="url(#' + p + 'head)"/><circle cx="127.5" cy="46" r="5.6" fill="#f3a9a0"/>' +
          '<circle cx="173" cy="45" r="10.5" fill="url(#' + p + 'head)"/><circle cx="172.5" cy="46" r="5.6" fill="#f3a9a0"/>' +
          '<circle cx="150" cy="67" r="28.5" fill="url(#' + p + 'head)"/>' +
          '<ellipse cx="135" cy="80" rx="5.5" ry="3.2" fill="#ff8a80" opacity=".38"/><ellipse cx="165" cy="80" rx="5.5" ry="3.2" fill="#ff8a80" opacity=".38"/>' +
          '<ellipse cx="143.5" cy="81" rx="8.6" ry="6.8" fill="#fff1d6"/><ellipse cx="156.5" cy="81" rx="8.6" ry="6.8" fill="#fff1d6"/><ellipse cx="150" cy="88" rx="6.5" ry="4" fill="#fbe6c4"/>' +
          '<circle cx="141" cy="80" r=".9" fill="#b07a4a"/><circle cx="138.5" cy="83" r=".9" fill="#b07a4a"/><circle cx="159" cy="80" r=".9" fill="#b07a4a"/><circle cx="161.5" cy="83" r=".9" fill="#b07a4a"/>' +
          '<g class="ln-eyes"><ellipse cx="139" cy="64" rx="4.9" ry="5.9" fill="#2a170c"/><circle cx="140.7" cy="61.8" r="1.8" fill="#fff"/><circle cx="137.8" cy="66.2" r=".8" fill="#fff"/>' +
            '<ellipse cx="161" cy="64" rx="4.9" ry="5.9" fill="#2a170c"/><circle cx="162.7" cy="61.8" r="1.8" fill="#fff"/><circle cx="159.8" cy="66.2" r=".8" fill="#fff"/></g>' +
          '<path class="ln-shut" d="M134 65q5 4 10 0M156 65q5 4 10 0" fill="none" stroke="#2a170c" stroke-width="1.8" stroke-linecap="round"/>' +
          '<path d="M144 75q6-3.6 12 0q-2.6 6-6 6t-6-6z" fill="#4a2617"/>' +
          '<path class="ln-mouth" d="M150 81v2.6m0 0q-3.6 4-7 1m7-1q3.6 4 7 1" fill="none" stroke="#4a2617" stroke-width="1.5" stroke-linecap="round"/>' +
          '<g class="ln-yawn"><ellipse cx="150" cy="87" rx="5" ry="6.5" fill="#5b1e1e"/><ellipse cx="150" cy="91" rx="3.4" ry="2.4" fill="#f08a8a"/></g>' +
        '</g>' +
      '</g>' +
      '<g class="ln-zzz" fill="#fff"><text x="172" y="34" font-size="11">z</text><text x="180" y="24" font-size="14">z</text><text x="189" y="12" font-size="17">Z</text></g>' +
      '<g class="ln-heart"><path d="M180 26c-3-5-11-2-8 4l8 7l8-7c3-6-5-9-8-4z" fill="#ff6b8a"/></g>' +
      '</svg>';
  }

  /** One lion on the page: an element that walks to a spot and does something there. */
  function Lion(host, opts) {
    var w = document.createElement('div');
    w.className = 'pet' + (opts && opts.cls ? ' ' + opts.cls : '');
    w.innerHTML = '<div class="pet-flip">' + svgLion() + '</div>';
    host.appendChild(w);
    var me = { el: w, x: 0, y: 0, face: 1, act: 'idle', moving: null, actT: 0 };
    me.size = function () {
      var t = grown();
      var s = (opts && opts.scale || 1) * (.7 + .5 * t);                    // cub ~ 140 px wide, grown ~ 240 px
      w.style.setProperty('--t', t.toFixed(3));
      w.style.setProperty('--s', s.toFixed(3));
      w.style.width = (200 * s).toFixed(0) + 'px';
      w.style.height = (150 * s).toFixed(0) + 'px';
      me.w = 200 * s; me.h = 150 * s;
      return s;
    };
    me.place = function (x, y) {
      me.x = x; me.y = y;
      w.style.transform = 'translate(' + (x - me.w / 2).toFixed(1) + 'px,' + (y - me.h * 141 / 150).toFixed(1) + 'px)';
    };
    me.facing = function (dir) { me.face = dir < 0 ? -1 : 1; w.classList.toggle('left', me.face < 0); };
    me.doing = function (act, ms) {
      clearTimeout(me.actT);
      me.act = act; w.dataset.act = act;
      if (ms) me.actT = setTimeout(function () { me.doing('idle'); }, ms);
    };
    /** Walk (same height) or jump (another card) to x, y. */
    me.go = function (x, y, done) {
      if (me.moving) me.moving.cancel();
      var dx = x - me.x, dy = y - me.y, dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 4) { if (done) done(); return; }
      if (Math.abs(dx) > 2) me.facing(dx);
      var jump = Math.abs(dy) > 10;
      var from = 'translate(' + (me.x - me.w / 2).toFixed(1) + 'px,' + (me.y - me.h * 141 / 150).toFixed(1) + 'px)';
      var to = 'translate(' + (x - me.w / 2).toFixed(1) + 'px,' + (y - me.h * 141 / 150).toFixed(1) + 'px)';
      var frames, ms;
      if (jump) {
        var top = Math.min(me.y, y) - 60 - me.h * .25;
        var mid = 'translate(' + ((me.x + x) / 2 - me.w / 2).toFixed(1) + 'px,' + (top - me.h * 141 / 150).toFixed(1) + 'px)';
        frames = [{ transform: from }, { transform: mid, offset: .5, easing: 'ease-in' }, { transform: to }];
        ms = 700 + Math.min(900, dist * .9);
        me.doing('jump');
      } else {
        frames = [{ transform: from }, { transform: to }];
        ms = dist / (70 + 40 * grown()) * 1000;
        me.doing('walk');
      }
      var anim = w.animate(frames, { duration: ms, easing: jump ? 'ease-out' : 'linear', fill: 'forwards' });
      me.moving = anim;
      anim.onfinish = function () {
        me.moving = null; anim.cancel(); me.place(x, y); me.doing(jump ? 'land' : 'idle', jump ? 350 : 0);
        if (done) done();
      };
    };
    me.size();
    return me;
  }

  // ------------------------------------------------------------ the lucky cat (maneki-neko), front view, sitting
  function svgCat() {
    var p = 'mk' + (++uid) + '-';
    var claws = function (x, y, n, w) {
      var out = '';
      for (var i = 0; i < n; i++) { var cx = x - w / 2 + w * (i + .5) / n; out += '<path d="M' + cx.toFixed(1) + ' ' + y + 'q.8 6 0 9" stroke="#c8202a" stroke-width="2.3" stroke-linecap="round" fill="none"/>'; }
      return out;
    };
    return '<svg class="mkcat" viewBox="0 0 200 250" xmlns="' + NS + '" aria-hidden="true"><defs>' +
      '<radialGradient id="' + p + 'por" cx="38%" cy="28%" r="80%"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f5f4f1"/><stop offset=".85" stop-color="#e3e1dc"/><stop offset="1" stop-color="#cfccc6"/></radialGradient>' +
      '<radialGradient id="' + p + 'head" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#f6f5f2"/><stop offset="1" stop-color="#dcd9d3"/></radialGradient>' +
      '<radialGradient id="' + p + 'gold" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff0b8"/><stop offset=".5" stop-color="#e2b04a"/><stop offset="1" stop-color="#a8761e"/></radialGradient>' +
      '<radialGradient id="' + p + 'iris" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#f2e15a"/><stop offset="1" stop-color="#b9a21c"/></radialGradient>' +
      '<linearGradient id="' + p + 'gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '</defs>' +
      '<ellipse cx="100" cy="242" rx="58" ry="6" fill="rgba(0,0,0,.35)"/>' +
      '<g class="mk-all">' +
        // body (a pear shape), feet, resting paw
        '<path d="M50 238C42 196 52 150 100 136C148 150 158 196 150 238Z" fill="url(#' + p + 'por)"/>' +
        '<ellipse cx="80" cy="236" rx="16" ry="7" fill="url(#' + p + 'head)"/><ellipse cx="120" cy="236" rx="16" ry="7" fill="url(#' + p + 'head)"/>' +
        '<path d="M73 233v4M80 233v5M87 233v4M113 233v4M120 233v5M127 233v4" stroke="#d4d0ca" stroke-width="1.2" stroke-linecap="round"/>' +
        '<g class="mk-rest"><ellipse cx="128" cy="184" rx="15" ry="13" fill="url(#' + p + 'head)"/>' + claws(128, 172, 3, 18) + '</g>' +
        '<path d="M70 158q-8 30 2 64" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".7"/>' +
        // collar and bell
        '<path d="M58 140Q100 168 142 140" fill="none" stroke="#c41f28" stroke-width="10" stroke-linecap="round"/>' +
        '<path d="M60 137Q100 162 140 137" fill="none" stroke="#e0464d" stroke-width="2.5" stroke-linecap="round" opacity=".6"/>' +
        '<g class="mk-bell"><circle cx="100" cy="162" r="9" fill="url(#' + p + 'gold)"/><path d="M93 160h14M100 164v5" stroke="#7a5414" stroke-width="1.4" stroke-linecap="round"/><circle cx="97" cy="158" r="2" fill="#fff" opacity=".7"/></g>' +
        // head
        '<g class="mk-head">' +
          '<path d="M46 76L52 26Q55 18 62 24L90 50Z" fill="url(#' + p + 'head)"/><path d="M53 66L57 32Q59 27 63 31L82 52Z" fill="#c8202a"/>' +
          '<path d="M154 76L148 26Q145 18 138 24L110 50Z" fill="url(#' + p + 'head)"/><path d="M147 66L143 32Q141 27 137 31L118 52Z" fill="#c8202a"/>' +
          '<ellipse cx="100" cy="92" rx="58" ry="48" fill="url(#' + p + 'head)"/>' +
          '<ellipse cx="78" cy="62" rx="16" ry="8" fill="url(#' + p + 'gloss)" opacity=".8" transform="rotate(-18 78 62)"/>' +
          '<path d="M68 74q8-5 16-1M116 73q8-4 16 1" fill="none" stroke="#8d8a86" stroke-width="1.6" stroke-linecap="round"/>' +
          '<g class="mk-eyes">' +
            '<path d="M66 92q11-12 23 0q-11 8-23 0z" fill="url(#' + p + 'iris)" stroke="#2b2622" stroke-width="1.6"/><ellipse cx="78" cy="91.5" rx="2.6" ry="5.2" fill="#1d1916"/><circle cx="81" cy="89" r="1.3" fill="#fff"/>' +
            '<path d="M111 92q11-12 23 0q-11 8-23 0z" fill="url(#' + p + 'iris)" stroke="#2b2622" stroke-width="1.6"/><ellipse cx="122" cy="91.5" rx="2.6" ry="5.2" fill="#1d1916"/><circle cx="125" cy="89" r="1.3" fill="#fff"/></g>' +
          '<path class="mk-shut" d="M66 93q11 6 23 0M111 93q11 6 23 0" fill="none" stroke="#2b2622" stroke-width="1.8" stroke-linecap="round"/>' +
          '<path d="M95 104q5-3 10 0q-2 5-5 5t-5-5z" fill="#f08c9a"/>' +
          '<path d="M100 109v3m0 0q-4 4-8 1m8-1q4 4 8 1" fill="none" stroke="#9a5560" stroke-width="1.4" stroke-linecap="round"/>' +
          '<path d="M84 106l-26-5M84 110l-27 1M85 114l-24 7M116 106l26-5M116 110l27 1M115 114l24 7" stroke="#6d6a66" stroke-width="1" stroke-linecap="round"/>' +
          '<ellipse cx="72" cy="108" rx="7" ry="4" fill="#f7a8b4" opacity=".35"/><ellipse cx="128" cy="108" rx="7" ry="4" fill="#f7a8b4" opacity=".35"/>' +
        '</g>' +
        // the beckoning arm (the cat's right paw, raised beside its face), bends at the elbow and the wrist
        '<g class="mk-arm"><path d="M72 176C58 166 44 148 40 126" fill="none" stroke="#f2f0ec" stroke-width="24" stroke-linecap="round"/>' +
          '<path d="M66 170C55 160 46 146 43 130" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>' +
          '<g class="mk-paw"><ellipse cx="40" cy="112" rx="16" ry="18" fill="url(#' + p + 'head)" stroke="#e2dfda" stroke-width="1"/>' + claws(40, 96, 4, 24) +
          '<ellipse cx="40" cy="117" rx="6" ry="5" fill="#f4b8bf" opacity=".75"/></g></g>' +
      '</g></svg>';
  }

  // ------------------------------------------------------------ in the screensaver
  var nap = null, napT = null;
  function napStart() {
    var s = document.getElementById('saver');
    if (!s || kind === 'off' || nap) return;
    if (kind === 'cat') {                                                     // the lucky cat beckons, now and then a little faster
      var el = document.createElement('div');
      el.className = 'pet pet-saver pet-cat';
      el.innerHTML = '<div class="pet-flip">' + svgCat() + '</div>';
      s.appendChild(el);
      el.style.width = '250px'; el.style.height = '312px';
      el.style.transform = 'translate(' + (window.innerWidth * .5 - 125) + 'px,' + (window.innerHeight - 330) + 'px)';
      nap = { el: el, doing: function (a) { el.dataset.act = a; } };
      nap.doing('beckon');
      var n = 0;
      napT = setInterval(function () { n++; nap.doing(n % 6 === 3 || music() ? 'beckon-fast' : 'beckon'); }, 6000);
      return;
    }
    nap = Lion(s, { cls: 'pet-saver', scale: 1.1 });
    nap.place(window.innerWidth * .5, window.innerHeight - 40);
    nap.doing('sleep');
    var step = 0;
    napT = setInterval(function () {                                          // now and then: wakes, yawns, back to sleep
      step++;
      if (step % 9 === 4) { nap.doing('sit', 0); setTimeout(function () { if (nap) nap.doing('yawn', 1800); }, 2500); setTimeout(function () { if (nap) nap.doing('sleep'); }, 6500); }
      if (music() && step % 9 === 7) { nap.doing('dance', 5000); setTimeout(function () { if (nap) nap.doing('sleep'); }, 5200); }
    }, 5000);
  }
  function napStop() { clearInterval(napT); napT = null; if (nap) { nap.el.remove(); nap = null; } }
  function music() {
    var np = Z.tvMedia && Z.tvMedia.get(), sp = Z.sonosMain && Z.sonosMain();
    return !!((np && np.playing) || (sp && sp.playing));
  }

  Z.hooks.saver.push(function (shown) { if (shown) napStart(); else napStop(); });

  var NAMES = { lion: 'Löwe Leo', cat: 'Glückskatze', off: 'Aus' };
  /** For the settings (TV and phone): which pet, and a line about it. */
  Z.pet = {
    kinds: [['lion', NAMES.lion], ['cat', NAMES.cat], ['off', NAMES.off]],
    kind: function () { return kind; },
    on: function () { return kind !== 'off'; },
    set: function (v) {
      if (v === true) v = 'lion'; else if (v === false) v = 'off';
      if (!NAMES[v]) return;
      kind = v; Z.save('petKind', kind);
      if (Z.state.saverOn) { napStop(); napStart(); }
    },
    info: function () {
      if (kind === 'off') return 'Kein Haustier im Bildschirmschoner';
      if (kind === 'cat') return 'Glückskatze · winkt im Bildschirmschoner';
      var d = Math.floor(ageDays());
      return 'Leo · ' + (d === 0 ? 'heute geboren' : d === 1 ? '1 Tag alt' : d + ' Tage alt') + ' · ' + stage() + ' · schläft im Bildschirmschoner';
    }
  };
})();
