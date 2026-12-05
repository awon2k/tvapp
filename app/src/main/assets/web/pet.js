/* TV2K – Leo, the lion. A cub that lives on the start page: walks along the tops of the cards, jumps from one to the
 * next, paws at the card you select, sits, yawns, bobs to music and naps. He grows into a grown lion over about six
 * weeks (mane, proportions, size). In the screensaver he sleeps at the bottom. Drawn as vector art; moves on the
 * graphics chip (transforms only) and rests whenever TV2K is not on screen or the remote is moving the focus. */
(function () {
  'use strict';

  if (Z.isOverlay) return;
  var GROW_DAYS = 42;
  var on = Z.load('pet', true);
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

  // ------------------------------------------------------------ on the start page
  var page = document.getElementById('pageStart'), leo = null, timer = null, perch = null, lastFocus = 0;
  function cards() {
    var sr = page.getBoundingClientRect(), out = [];
    Array.prototype.forEach.call(document.querySelectorAll('#widgets > .w'), function (e) {
      if (e.hidden || e.offsetParent === null) return;
      var r = e.getBoundingClientRect();
      if (r.width < 160 || r.top < sr.top + 40 || r.top > sr.bottom - 30) return;   // only tops that can be seen
      out.push({ el: e, x0: r.left - sr.left + page.scrollLeft, x1: r.right - sr.left + page.scrollLeft, y: r.top - sr.top + page.scrollTop });
    });
    return out;
  }
  function spotOn(c, frac) {
    var m = leo.w * .4;
    return { x: c.x0 + m + (c.x1 - c.x0 - 2 * m) * frac, y: c.y + 1 };
  }
  function music() {
    var np = Z.tvMedia && Z.tvMedia.get(), sp = Z.sonosMain && Z.sonosMain();
    return !!((np && np.playing) || (sp && sp.playing));
  }
  function pokeCard(el) {
    if (!el) return;
    el.classList.remove('pet-poke'); void el.offsetWidth; el.classList.add('pet-poke');
    setTimeout(function () { el.classList.remove('pet-poke'); }, 700);
  }
  function busy() { return !leo || !!leo.moving || /^(jump|land|paw|yawn)$/.test(leo.act); }
  function pickNext() {
    if (!leo || !visibleNow()) return;
    if (Z.navBusy && Z.navBusy()) return;
    if (busy()) return;
    var cs = cards();
    if (!cs.length) return;
    // still standing on something? (cards move when the page changes)
    if (perch && perch.el) {
      var c0 = cs.filter(function (c) { return c.el === perch.el; })[0];
      if (!c0) perch = null;
      else if (Math.abs(c0.y + 1 - leo.y) > 4 || leo.x < c0.x0 || leo.x > c0.x1) { var p0 = spotOn(c0, .5); leo.go(p0.x, p0.y); return; }
    }
    if (!perch) { var c1 = cs[Math.floor(Math.random() * cs.length)], p1 = spotOn(c1, Math.random()); perch = { el: c1.el }; leo.place(p1.x, p1.y); leo.doing('land', 350); return; }
    var idleMin = (Date.now() - (Z.state.lastKey || 0)) / 60000, r = Math.random();
    if (leo.act === 'sleep' && idleMin > 1 && r < .8) return;                // let him sleep
    if (music() && r < .12) { leo.doing('dance', 5000); return; }
    if (idleMin > 2 && r < .3) { leo.doing('sleep'); return; }
    if (r < .62) {                                                           // walk along this card or jump to a neighbour
      var here = cs.filter(function (c) { return c.el === perch.el; })[0] || cs[0];
      var near = cs.filter(function (c) { return c !== here && Math.abs(c.y - here.y) < 420 && Math.min(Math.abs(c.x0 - here.x1), Math.abs(here.x0 - c.x1), Math.abs(c.x0 - here.x0)) < 700; });
      var target = Math.random() < .55 || !near.length ? here : near[Math.floor(Math.random() * near.length)];
      var p = spotOn(target, Math.random());
      perch = { el: target.el };
      leo.go(p.x, p.y, function () { if (Math.random() < .3) leo.doing('sit', 5000); });
      return;
    }
    if (r < .74) { leo.doing('sit', 6000); return; }
    if (r < .8) { leo.doing('yawn', 1800); return; }
    if (r < .88) { leo.doing('paw', 1300); pokeCard(perch.el); return; }
    if (r < .94) { leo.doing('happy', 2200); return; }
    leo.doing('idle');
  }
  // selecting a card now and then makes him come over and paw at it
  document.addEventListener('focusin', function (e) {
    if (!leo || !visibleNow() || Date.now() - lastFocus < 6000) return;
    var card = e.target.closest && e.target.closest('#widgets > .w');
    if (!card || Math.random() > .5) return;
    lastFocus = Date.now();
    setTimeout(function () {
      if (!leo || busy() || (Z.navBusy && Z.navBusy())) return;
      var c = cards().filter(function (x) { return x.el === card; })[0];
      if (!c) return;
      var p = spotOn(c, leo.x < c.x0 ? .15 : leo.x > c.x1 ? .85 : .5);
      perch = { el: card };
      leo.go(p.x, p.y, function () { leo.facing(c.x0 + (c.x1 - c.x0) / 2 - leo.x || 1); leo.doing('paw', 1300); pokeCard(card); });
    }, 1000);
  });
  function visibleNow() { return on && !Z.state.saverOn && !Z.away() && !page.hidden && Z.state.page === 'start'; }
  function mount() {
    if (leo || !on) return;
    leo = Lion(page, { cls: 'pet-home' });
    perch = null;
    clearInterval(timer);
    timer = setInterval(function () { if (leo) { leo.el.classList.toggle('rest', !visibleNow()); pickNext(); } }, 4500);
    setTimeout(pickNext, 1500);
  }
  function unmount() {
    clearInterval(timer); timer = null;
    if (leo) { if (leo.moving) leo.moving.cancel(); leo.el.remove(); leo = null; }
  }

  // ------------------------------------------------------------ asleep in the screensaver
  var nap = null, napT = null;
  function napStart() {
    var s = document.getElementById('saver');
    if (!s || !on || nap) return;
    nap = Lion(s, { cls: 'pet-saver', scale: 1.1 });
    nap.place(window.innerWidth * .5, window.innerHeight - 40);
    nap.doing('sleep');
    var step = 0;
    napT = setInterval(function () {                                          // now and then: wakes, yawns, stretches, back to sleep
      step++;
      if (step % 9 === 4) { nap.doing('sit', 0); setTimeout(function () { if (nap) nap.doing('yawn', 1800); }, 2500); setTimeout(function () { if (nap) nap.doing('sleep'); }, 6500); }
      if (music() && step % 9 === 7) { nap.doing('dance', 5000); setTimeout(function () { if (nap) nap.doing('sleep'); }, 5200); }
    }, 5000);
  }
  function napStop() { clearInterval(napT); napT = null; if (nap) { nap.el.remove(); nap = null; } }

  Z.hooks.saver.push(function (shown) { if (shown) napStart(); else napStop(); });
  Z.hooks.resume.push(function () { if (on) mount(); if (leo) leo.size(); });
  window.addEventListener('resize', function () { perch = null; });

  /** For the settings (TV and phone): on/off, name, age. */
  Z.pet = {
    on: function () { return on; },
    set: function (v) { on = !!v; Z.save('pet', on); if (on) mount(); else { unmount(); napStop(); } },
    info: function () { var d = Math.floor(ageDays()); return 'Leo · ' + (d === 0 ? 'heute geboren' : d === 1 ? '1 Tag alt' : d + ' Tage alt') + ' · ' + stage(); }
  };
  if (on) mount();
})();
