/* Zuhause – optional frame meter (phone: Mehr → Fernseher → Leistung anzeigen). Shows frames per second and the
 * longest frame of the last second in a corner, so stutter on the Fire TV can be measured instead of guessed. */
(function () {
  'use strict';
  var box = null, raf = 0, frames = 0, worst = 0, last = 0, since = 0;
  function step(t) {
    if (last) { var d = t - last; frames++; if (d > worst) worst = d; }
    last = t;
    if (t - since >= 1000) {
      var fps = Math.round(frames * 1000 / (t - since));
      box.textContent = fps + ' fps · längster Frame ' + Math.round(worst) + ' ms';
      box.className = 'perf-meter' + (worst > 50 ? ' bad' : worst > 25 ? ' meh' : '');
      frames = 0; worst = 0; since = t;
    }
    raf = requestAnimationFrame(step);
  }
  function set(on) {
    if (on && !box) {
      box = document.createElement('div'); box.className = 'perf-meter'; box.textContent = '…';
      document.body.appendChild(box);
      last = 0; since = performance.now(); raf = requestAnimationFrame(step);
    } else if (!on && box) { cancelAnimationFrame(raf); box.remove(); box = null; }
  }
  Z.perfMeter = set;
  set(Z.load('perfMeter', false));
  Z.hooks.pause.push(function () { if (box) { cancelAnimationFrame(raf); raf = 0; } });
  Z.hooks.resume.push(function () { if (box && !raf) { last = 0; since = performance.now(); raf = requestAnimationFrame(step); } });
})();
