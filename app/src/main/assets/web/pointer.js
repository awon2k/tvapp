/* Zuhause – the phone as a remote while Zuhause is in front: a pointer that selects what it is over,
 * taps, scrolling, and typing into the selected text field. (In other apps the same remote works through
 * the accessibility switch, see HomeOverrideService.) Also the QR code for it under Einstellungen → System. */
(function () {
  'use strict';

  var $ = Z.$;
  var DEMO = !Z.isNative && /[?&]demo\b/.test(location.search);
  var dot = document.createElement('div');
  dot.className = 'pointer';
  dot.hidden = true;
  document.body.appendChild(dot);
  var hideTimer = null, hovered = null;

  var nativeDot = false, activeUntil = 0;
  /** What is under the pointer. The TV app draws the dot itself (smooth, in step with the display);
   *  only without it (demo in a browser) the page draws one. */
  function at(x, y) {
    var px = x * window.innerWidth, py = y * window.innerHeight;
    activeUntil = performance.now() + 8000;
    if (nativeDot) { dot.hidden = true; return document.elementFromPoint(px, py); }
    dot.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px)';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { dot.hidden = true; }, 4000);
    dot.hidden = true;                                       // look underneath the pointer, not at it
    var el = document.elementFromPoint(px, py);
    dot.hidden = false;
    return el;
  }
  function hScroller(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      if (e.scrollWidth > e.clientWidth + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowX)) return e;
    }
    return null;
  }
  function target(el) { return el && el.closest ? el.closest('.focusable, button, input, textarea, select, a') : null; }
  function scroller(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      var s = getComputedStyle(e);
      if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(s.overflowY)) return e;
    }
    return document.querySelector('.page:not([hidden])');
  }
  function typeInto(text, mode) {
    var f = document.activeElement;
    if (!f || !/^(INPUT|TEXTAREA)$/.test(f.tagName)) { Z.toast('Kein Textfeld ausgewählt – mit dem Zeiger ein Feld anklicken'); return; }
    if (mode === 'enter') {
      f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      f.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    f.value = mode === 'backspace' ? f.value.slice(0, -1) : String(text || '').slice(0, 500);
    f.dispatchEvent(new Event('input', { bubbles: true }));
    f.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ------------------------------------------------------------ resting near an edge scrolls
  // Top/bottom (10 %) scroll the page, left/right (5 %) a row that scrolls sideways – faster the closer to the edge.
  var edgeY = 0, edgeX = .5, edgeRaf = 0, edgeSince = 0;
  function depth(v, z) { return v < z ? -(z - v) / z : v > 1 - z ? (v - (1 - z)) / z : 0; }
  function edge(x, y) {
    edgeX = x; edgeY = y;
    if (!depth(y, .1) && !depth(x, .05)) { edgeSince = 0; return; }
    if (!edgeSince) edgeSince = performance.now();
    if (!edgeRaf) edgeRaf = requestAnimationFrame(edgeStep);
  }
  function edgeStep(now) {
    var dy = depth(edgeY, .1), dx = depth(edgeX, .05);
    if ((!dy && !dx) || now > activeUntil || now - edgeSince > 30000) { edgeRaf = 0; return; }
    if (now - edgeSince > 250) {                             // a short rest first, so passing by does not scroll
      var hid = dot.hidden;
      dot.hidden = true;
      var el = document.elementFromPoint(Math.min(.95, Math.max(.05, edgeX)) * window.innerWidth, Math.min(.92, Math.max(.08, edgeY)) * window.innerHeight);
      dot.hidden = hid;
      if (dy) { var sc = scroller(el); if (sc) sc.scrollTop += (dy < 0 ? -1 : 1) * (3 + 22 * Math.abs(dy)); }
      else { var hs = hScroller(el); if (hs) hs.scrollLeft += (dx < 0 ? -1 : 1) * (3 + 20 * Math.abs(dx)); }
    }
    edgeRaf = requestAnimationFrame(edgeStep);
  }

  window.__remote = function (o) {
    if (!o) return;
    Z.state.lastKey = Date.now();                            // counts as activity (no screensaver)
    if (Z.state.saverOn && o.t !== 'text') { if (window.tvBack) window.tvBack(); return; }
    if (o.t === 'text') { typeInto(o.text, o.mode); return; }
    nativeDot = !!o.native;
    dot.classList.toggle('laser', !!o.laser);
    dot.classList.toggle('target', !!o.target);
    var el = at(o.x, o.y), t = target(el);
    if (o.t === 'move') {                                    // the pointer selects what it is over, like hovering
      if (o.target) return;                                  // calibration: just the rings in the middle
      if (t && t !== hovered && t.classList.contains('focusable')) { hovered = t; Z.focusEl(t); }
      edge(o.x, o.y);
    } else if (o.t === 'click') {
      if (!nativeDot) { dot.classList.remove('press'); void dot.offsetWidth; dot.classList.add('press'); }
      if (!t) return;
      if (t.classList.contains('focusable') || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) Z.focusEl(t);
      if (!/^(INPUT|TEXTAREA)$/.test(t.tagName)) t.click();
    } else if (o.t === 'scroll') {
      var s = scroller(el);
      if (s) s.scrollBy({ top: o.dy * 1.4, behavior: 'auto' });
    }
  };

  // ------------------------------------------------------------ settings: QR code for the phone remote
  function renderSettings() {
    if (!$('remoteQr')) return;
    var info = DEMO ? { url: 'http://192.168.1.23:8770', pin: '482915' } : window.Android && Android.phoneInfo ? JSON.parse(Android.phoneInfo()) : {};
    if (!info.url) { $('remoteUrl').textContent = 'Kein WLAN gefunden'; $('remoteQr').textContent = ''; return; }
    $('remoteUrl').innerHTML = '<span>' + info.url + '</span><span>PIN <b>' + info.pin + '</b></span>';
    try {
      var qr = qrcode(0, 'M');
      qr.addData(info.url + '/#pin=' + info.pin + '&remote');
      qr.make();
      $('remoteQr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) { $('remoteQr').textContent = ''; }
    var all = Z.isNative && window.Android && Android.isOverrideServiceOn && Android.isOverrideServiceOn();
    $('remoteMode').textContent = all ? 'Funktioniert in Zuhause und in allen anderen Apps.'
      : 'Funktioniert in Zuhause. Für andere Apps (Netflix, YouTube …) einmalig „Einrichtung ohne Computer“ (unten); Ton und Wiedergabe gehen überall.';
  }
  Z.hooks.settings.push(renderSettings);
})();
