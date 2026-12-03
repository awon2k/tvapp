/* Zuhause – Wi-Fi for guests. Name and password are set in the phone app (Mehr → Start-Seite → Gäste-WLAN) and stay
 * on this TV. The app dock gets a tile at its end; OK on it shows a large QR code that phones join the network with. */
(function () {
  'use strict';

  function cfg() { var g = Z.load('guestWifi', null); return g && g.ssid ? g : null; }
  function esc(v) { return String(v).replace(/([\;,:"])/g, '\\$1'); }

  /** The QR code as SVG (WIFI:T:WPA;S:…;P:…;; – what phone cameras understand). */
  function qrSvg(g) {
    if (typeof qrcode !== 'function') return '';
    var text = 'WIFI:T:' + (g.pass ? 'WPA' : 'nopass') + ';S:' + esc(g.ssid) + ';' + (g.pass ? 'P:' + esc(g.pass) + ';' : '') + ';';
    if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    var q = qrcode(0, 'M');
    q.addData(text, 'Byte');
    q.make();
    var n = q.getModuleCount(), d = '', r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" aria-label="QR-Code für das Gäste-WLAN"><path d="' + d + '" fill="#0b0e18"/></svg>';
  }

  var pop = null;
  function show() {
    var g = cfg();
    if (!g) return Z.toast('Kein Gäste-WLAN eingetragen (Handy-App → Mehr → Start-Seite)');
    pop = Z.el('div', 'guest-pop');
    pop.innerHTML = '<div class="guest-card"><div class="guest-qr">' + qrSvg(g) + '</div>' +
      '<div class="guest-text"><span class="guest-ic">' + (window.icon ? icon('wifi') : '') + '</span>' +
      '<h2>WLAN für Gäste</h2><p>Einfach die Handy-Kamera auf den Code richten – das Handy verbindet sich von selbst.</p>' +
      '<div class="guest-steps"><span><b>iPhone:</b> Kamera öffnen, auf „Mit Netzwerk verbinden“ tippen</span>' +
      '<span><b>Android:</b> Kamera oder Google Lens, dann „Verbinden“</span></div>' +
      '<button class="guest-close focusable" data-key="guest:close">Schließen</button></div></div>';
    document.body.appendChild(pop);
    var close = function () { if (pop) { pop.remove(); pop = null; } };
    pop.querySelector('.guest-close').addEventListener('click', function () { Z.closeOverlay(); });
    pop.addEventListener('click', function (e) { if (e.target === pop) Z.closeOverlay(); });
    Z.overlay(pop, close);
  }

  window.guestWifi = { ready: function () { return !!cfg(); }, show: show, qr: function () { var g = cfg(); return g ? qrSvg(g) : ''; } };   // loaded before app.js; Z is there when used
})();
