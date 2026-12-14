/* TV2K v41 – THE floor plan, one renderer for everything: the phone, the TV's Wohnung page, the Start card and the
 * screensaver. Pure drawing – who is on, what a tap does and how it turns comes from outside. Drawing code only, no data
 * (served without the PIN). Plain ES5, no globals but Plan3D. No SVG filters: cheap on the Fire TV.
 *
 * Two settings (Einstellungen; the phone follows the TV):
 *  - the look: Linie (flat, thin light lines), Glas (3D, low glass walls with a bright rim), Karte (flat, coloured room tiles);
 *  - the devices: Echt – every device drawn as it is, where it is (the TV on the wall, the soundbar under it, the Xbox with
 *    its round vent, lamps, the neon rope and the strips as light, the robot as a disc of its real size) – or Symbole: round
 *    pins with an icon, pushed apart inside their room so none pile up (a thin line leads back to the device), the TV
 *    wall as one stacked pin until its room is chosen, small pins for the rear speakers.
 * Pins and the smallest devices keep a readable size on screen whatever the zoom (o.box: the box in CSS px).
 * A chosen device zooms to its whole room, so you always see where you are. */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var LOOKS = {
    dunkel: { flat: false, wallH: 118, lift: 62, slab: 16, solid: true },   // v43: Roborock-like (v37.11/v40): dark floor, high solid walls
    linie: { flat: true },
    glas: { flat: false, wallH: 54, lift: 62, slab: 14 },
    karte: { flat: true, tiles: true }
  };
  var LOOK = 'dunkel', LK = LOOKS[LOOK], DEV = 'echt', LOWF = false;   // v49: LOWF – a page's plan: the walls towards us lower
  var VIEW_A = 212;                                                        // v41.1: the usual view – from the living-room couch towards its TV
  /** The look for every plan from now on (unknown names are ignored); returns the current one. */
  function look(name) { if (name && LOOKS[name]) { LOOK = name; LK = LOOKS[name]; } return LOOK; }
  /** How devices are shown: 'echt' or 'symbole'; returns the current one. */
  function devices(name) { if (name === 'echt' || name === 'symbole') DEV = name; return DEV; }
  var HUE = { living: '120,150,255', kitchen: '86,200,186', bed: '170,140,255', hall: '150,168,196', bath: '100,180,240' };

  // ------------------------------------------------------------------ device icons (24 grid, one line) – their real shapes
  var PIC = {
    bulb: '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.7 10.7c.8.7 1.2 1.4 1.2 2.3h5c0-.9.4-1.6 1.2-2.3A6 6 0 0 0 12 3z"/>',
    ambi: '<rect x="7" y="8" width="10" height="7.5" rx="1.2"/><rect x="3" y="4.5" width="18" height="14.5" rx="4.5" stroke-dasharray="1.6 2.6"/>',
    rope: '<path d="M3 13c1.5-3.5 3-3.5 4.5 0s3 3.5 4.5 0 3-3.5 4.5 0 3 3.5 4.5 0"/>',
    strip: '<rect x="2.5" y="9" width="19" height="6" rx="3"/><path d="M6.5 12h.01M10 12h.01M14 12h.01M17.5 12h.01"/>',
    tv: '<rect x="2.5" y="5.5" width="19" height="11.5" rx="1.2"/><path d="M12 17v2.5M8.5 19.5h7"/>',
    soundbar: '<rect x="2" y="10" width="20" height="4.5" rx="2.25"/><path d="M5.5 12.25h.01M18.5 12.25h.01"/>',
    rear: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><circle cx="12" cy="14.5" r="3"/><path d="M12 7.5h.01"/>',
    xbox: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><circle cx="12" cy="9.5" r="3.6"/><circle cx="12" cy="9.5" r="1.3"/><path d="M8 17h.01"/>',
    sonos: '<path d="M12 4.5c.8 0 1.5.4 1.9 1.1l6.2 10.8c.8 1.4-.2 3.1-1.9 3.1H5.8c-1.6 0-2.7-1.7-1.9-3.1l6.2-10.8c.4-.7 1.1-1.1 1.9-1.1z"/><circle cx="12" cy="14.6" r="2.2"/>',
    robot: '<circle cx="12" cy="12.5" r="8.5"/><circle cx="12" cy="8.6" r="2.4"/><path d="M5.3 16a8.5 8.5 0 0 0 13.4 0"/>',
    homepod: '<path d="M5.6 7.2C2.9 9.2 2.4 13 4.2 15.9 6.3 19.3 17.7 19.3 19.8 15.9 21.6 13 21.1 9.2 18.4 7.2"/><ellipse cx="12" cy="7.2" rx="6.4" ry="1.8"/><ellipse cx="12" cy="7.2" rx="2.6" ry=".7"/>',   // v48.11: the HomePod mini (as icons.js)
    radiator: '<rect x="3.5" y="10" width="17" height="10" rx="1.5"/><path d="M7.7 10v10M12 10v10M16.3 10v10M8 7.2c-.8-.8.8-1.6 0-2.4M12 7.2c-.8-.8.8-1.6 0-2.4M16 7.2c-.8-.8.8-1.6 0-2.4"/>',   // v45: a panel radiator, heat rising
    shelf: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9.7 3v18M14.3 3v18M5 9h14M5 15h14"/>',   // v44.3: the shelf (Regal) – open cubes
    purifier: '<path d="M6.5 11v7.6c0 1.4 2.5 2.4 5.5 2.4s5.5-1 5.5-2.4V11"/><ellipse cx="12" cy="11" rx="5.5" ry="2"/><path d="M9.5 15.5h.01M12 15.5h.01M14.5 15.5h.01M8.2 6c1.3-1.3 2.5-1.3 3.8 0s2.5 1.3 3.8 0"/>'   // v44: the air purifier – a cylinder, air rising
  };
  function shade(hex, k) {                                                     // darker (k < 1) or lighter (k > 1) version of a colour
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    var v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    var f = function (c) { c = k < 1 ? c * k : c + (255 - c) * (k - 1); return Math.max(0, Math.min(255, Math.round(c))); };
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }

  var ART = {                                                                 // v41.1: moved here from products.js – the one set of product pictures
    // Govee Wi-Fi bulb (A19, E27): frosted glass that takes the light colour, white neck, metal thread
    bulb: function (id, c, on, o) {
      var glass = on ? '<stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="' + shade(c, 1.45) + '"/><stop offset="1" stop-color="' + c + '"/>'
        : '<stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#eef1f5"/><stop offset="1" stop-color="#c9d0da"/>';
      return '<defs><radialGradient id="' + id + 'g" cx=".42" cy=".36" r=".7">' + glass + '</radialGradient>' +
        '<linearGradient id="' + id + 'm" x2="1"><stop offset="0" stop-color="#8d96a3"/><stop offset=".45" stop-color="#eef1f5"/><stop offset="1" stop-color="#7e8794"/></linearGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="10"/></filter></defs>' +
        (on && o.fx ? '<circle cx="100" cy="50" r="44" fill="' + c + '" opacity=".55" filter="url(#' + id + 'b)"/>' : '') +
        '<path d="M100 10C127 10 141 30 141 50 141 68 129 78 122 90H78C71 78 59 68 59 50 59 30 73 10 100 10Z" fill="url(#' + id + 'g)"/>' +
        '<path d="M80 52C78 36 88 24 101 21" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>' +
        '<rect x="78" y="88" width="44" height="9" rx="3" fill="#f3f5f8"/>' +
        '<rect x="83" y="97" width="34" height="15" rx="2" fill="url(#' + id + 'm)"/>' +
        '<path d="M83 101.5h34M83 106h34" stroke="#6f7884" stroke-width="1.3" opacity=".7"/>' +
        '<path d="M92 112h16l-3 5h-10z" fill="#3a3f48"/>';
    },
    // TV backlight with camera: a light strip round the back of the TV, a small camera on top
    ambi: function (id, c, on, o) {
      var col = on ? c : '#9aa3b2';
      return '<defs><filter id="' + id + 'b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>' +
        '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2e3546"/><stop offset=".5" stop-color="#0c0e15"/><stop offset="1" stop-color="#05060a"/></linearGradient></defs>' +
        (on && o.fx ? '<rect x="36" y="18" width="128" height="76" rx="6" fill="none" stroke="' + col + '" stroke-width="18" opacity=".8" filter="url(#' + id + 'b)"/>' : '') +
        '<rect x="44" y="24" width="112" height="64" rx="3" fill="none" stroke="' + col + '" stroke-width="2.5" opacity="' + (on ? 1 : .6) + '"/>' +
        '<rect x="40" y="20" width="120" height="72" rx="3" fill="url(#' + id + 's)" stroke="#2b2f38" stroke-width="1.5"/>' +
        '<path d="M48 26h44l-22 58H48z" fill="#fff" opacity=".05"/>' +
        '<rect x="88" y="11" width="24" height="10" rx="4" fill="#1d2027" stroke="#3a3f4a"/><circle cx="100" cy="16" r="3" fill="#4a6aa8"/><circle cx="99" cy="15" r="1" fill="#cfe0ff"/>' +
        '<path d="M86 92l-6 14h40l-6-14z" fill="#22252d"/>';
    },
    // neon rope: a soft silicone tube, glowing all along when on
    rope: function (id, c, on, o) {
      var d = 'M24 86C44 30 70 24 88 54S128 98 148 62 170 22 180 30';
      return '<defs><filter id="' + id + 'b" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="7"/></filter></defs>' +
        (on && o.fx ? '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="22" stroke-linecap="round" opacity=".7" filter="url(#' + id + 'b)"/>' : '') +
        '<path d="' + d + '" fill="none" stroke="' + (on ? shade(c, 1.15) : '#dfe4ec') + '" stroke-width="11" stroke-linecap="round"/>' +
        '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="' + (on ? .85 : .6) + '"/>' +
        '<rect x="14" y="84" width="18" height="12" rx="3" fill="#e9edf2" stroke="#b9c1cc"/><path d="M23 96v14" stroke="#cfd5de" stroke-width="3"/>';
    },
    // LED strip with its little controller (H6125, Bluetooth)
    strip: function (id, c, on, o) {
      var leds = '', i;
      for (i = 0; i < 9; i++) leds += '<rect x="' + (44 + i * 15) + '" y="57" width="7" height="6" rx="1" fill="' + (on ? shade(c, 1.3) : '#f6f1e3') + '" stroke="#c9c2ad" stroke-width=".6"/>';
      return '<defs><filter id="' + id + 'b" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="8"/></filter></defs>' +
        (on && o.fx ? '<rect x="36" y="44" width="148" height="32" rx="12" fill="' + c + '" opacity=".75" filter="url(#' + id + 'b)"/>' : '') +
        '<rect x="38" y="52" width="146" height="16" rx="3" fill="#f4f5f7" stroke="#cdd2da"/>' + leds +
        '<path d="M38 60H24" stroke="#d6dbe2" stroke-width="3"/>' +
        '<rect x="6" y="50" width="20" height="22" rx="4" fill="#1f2229" stroke="#3b404b"/><circle cx="16" cy="61" r="4" fill="#2d323c" stroke="#59606e"/>';
    },
    // large TV on two slim feet
    tv: function (id, c, on, o) {
      if (o.back) return '<rect x="16" y="10" width="168" height="94" rx="3" fill="#25282f" stroke="#3a3e47" stroke-width="1.5"/>' +   // seen from behind
        '<rect x="66" y="34" width="68" height="46" rx="4" fill="#1c1e24" stroke="#33363e"/><circle cx="84" cy="48" r="2" fill="#3a3e47"/><circle cx="116" cy="48" r="2" fill="#3a3e47"/>' +
        '<circle cx="84" cy="68" r="2" fill="#3a3e47"/><circle cx="116" cy="68" r="2" fill="#3a3e47"/>' +
        '<path d="M40 104l-8 12h6l8-12zM160 104l8 12h-6l-8-12z" fill="#2a2d34"/>';
      return '<defs><linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1">' +
        (on ? '<stop offset="0" stop-color="#7aa7ff"/><stop offset=".5" stop-color="#5a3fd0"/><stop offset="1" stop-color="#1d2a6e"/>'
          : '<stop offset="0" stop-color="#2e3546"/><stop offset=".5" stop-color="#0c0e15"/><stop offset="1" stop-color="#05060a"/>') + '</linearGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="9"/></filter></defs>' +
        (on && o.fx ? '<rect x="22" y="14" width="156" height="86" fill="#6b8cff" opacity=".35" filter="url(#' + id + 'b)"/>' : '') +
        '<rect x="16" y="10" width="168" height="94" rx="3" fill="#0b0c10" stroke="#2c3038" stroke-width="1.5"/>' +
        '<rect x="19" y="13" width="162" height="88" rx="1.5" fill="url(#' + id + 's)"/>' +
        '<path d="M19 13h70L48 101H19z" fill="#fff" opacity=".06"/>' +
        '<path d="M40 104l-8 12h6l8-12zM160 104l8 12h-6l-8-12z" fill="#2a2d34"/>';
    },
    // soundbar with fabric front and its subwoofer
    soundbar: function (id, c, on, o) {
      return '<defs><pattern id="' + id + 'p" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#000" opacity=".45"/></pattern>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3e47"/><stop offset="1" stop-color="#1a1c22"/></linearGradient>' +
        '<linearGradient id="' + id + 'w" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2d35"/><stop offset="1" stop-color="#15171c"/></linearGradient></defs>' +
        (o.bar ? '' : '<rect x="140" y="18" width="50" height="88" rx="6" fill="url(#' + id + 'w)" stroke="#3a3f49"/><circle cx="165" cy="70" r="13" fill="#0e0f13" stroke="#3a3f49"/>') +   // v42: bar only – the sub stands elsewhere
        '<path d="M10 78H172L174 88H8Z" fill="url(#' + id + 'f)" stroke="#454a55" stroke-width=".6" stroke-linejoin="round"/>' +   // v42: the Q930 bar, flat and squared
        '<path d="M11.5 79.6H170.5L172 86.6H10Z" fill="url(#' + id + 'p)"/>' +
        '<path d="M10.5 78.5H171.5" stroke="#fff" stroke-width=".7" opacity=".28"/>' +
        '<rect x="150" y="81.6" width="9" height="2.2" rx=".4" fill="' + (on ? '#9fd8ff' : '#2a2d33') + '"/>';
    },
    // rear speaker of the Samsung Q930 set: a compact black box, fabric front, its top slanted back with the up-firing grille
    rear: function (id, c, on, o) {
      return '<defs><pattern id="' + id + 'p" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#000" opacity=".45"/></pattern>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a3e47"/><stop offset="1" stop-color="#1e2026"/></linearGradient></defs>' +
        '<ellipse cx="103" cy="112" rx="28" ry="4" fill="#000" opacity=".35"/>' +
        '<path d="M118 50L130 42V102L118 110Z" fill="#15171c" stroke="#3a3f49" stroke-width=".6"/>' +
        '<path d="M80 50H118L130 42L120 30H92Z" fill="#2b2e36" stroke="#454a55" stroke-width=".6"/>' +
        '<path d="M86 47H116L124 41L117 33H95Z" fill="url(#' + id + 'p)"/>' +
        '<rect x="80" y="50" width="38" height="60" rx="3" fill="url(#' + id + 'f)" stroke="#454a55"/>' +
        '<rect x="83" y="53" width="32" height="54" rx="2" fill="url(#' + id + 'p)"/>' +
        '<circle cx="99" cy="105" r="1.4" fill="' + (on ? '#86e3a4' : '#59606e') + '"/>';
    },
    // v44.3: the shelf ("Regal"): fully white, a metal frame of open cubes (3 × 6) with angled sheet dividers, white storage boxes
    // in the bottom row, a light wooden plinth; its strip (Govee H612F) runs up the left end and along the top – lit, it washes the
    // wall beside it and the ceiling in its own colour; off: just the white shelf
    shelf: function (id, c, on, o) {
      var x0 = 70, y0 = 8, w = 60, h = 100, cw = w / 3, rh = h / 6, s = '';
      if (on) s += '<defs><radialGradient id="' + id + 'w"><stop offset="0" stop-color="' + c + '" stop-opacity=".55"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></radialGradient></defs>' +
        '<ellipse cx="' + (x0 - 6) + '" cy="' + (y0 + h * .45) + '" rx="22" ry="' + (h * .62) + '" fill="url(#' + id + 'w)"/>' +
        '<ellipse cx="' + (x0 + w / 2) + '" cy="' + (y0 - 3) + '" rx="' + (w * .8) + '" ry="13" fill="url(#' + id + 'w)"/>';
      s += '<ellipse cx="100" cy="' + (y0 + h + 2.5) + '" rx="36" ry="2.6" fill="#000" opacity=".28"/>' +
        '<rect x="' + (x0 - .5) + '" y="' + (y0 + h) + '" width="' + (w + 1) + '" height="2.4" fill="#d9c9aa"/>';
      for (var j = 0; j < 6; j++) for (var i = 0; i < 3; i++) {
        var cx = x0 + i * cw, cy = y0 + j * rh;
        s += '<rect x="' + cx + '" y="' + cy + '" width="' + cw + '" height="' + rh + '" fill="#e8ebef"/>';
        if (j < 5) s += (i + j) % 2 ? '<path d="M' + cx + ' ' + cy + 'h' + cw + 'L' + cx + ' ' + (cy + rh) + 'Z" fill="#d5d9e0"/>'   // the angled sheets, staggered
          : '<path d="M' + (cx + cw) + ' ' + cy + 'v' + rh + 'H' + cx + 'Z" fill="#f6f7f9"/>';
        else s += '<rect x="' + (cx + 1.3) + '" y="' + (cy + 2.2) + '" width="' + (cw - 2.6) + '" height="' + (rh - 3.2) + '" rx="1.2" fill="#f7f6f3" stroke="#d6d4cf" stroke-width=".4"/>' +
          '<path d="M' + (cx + 1.6) + ' ' + (cy + 4) + 'h' + (cw - 3.2) + '" stroke="#e1dfda" stroke-width=".5"/>';   // white boxes below
      }
      var gl = '';
      for (var q = 1; q < 3; q++) gl += 'M' + (x0 + q * cw) + ' ' + y0 + 'v' + h;
      for (var r2 = 1; r2 < 6; r2++) gl += 'M' + x0 + ' ' + (y0 + r2 * rh) + 'h' + w;
      s += '<path d="' + gl + '" stroke="#ffffff" stroke-width="1.1"/>' +
        '<rect x="' + x0 + '" y="' + y0 + '" width="' + w + '" height="' + h + '" fill="none" stroke="#ffffff" stroke-width="1.6"/>' +
        '<rect x="' + (x0 - .8) + '" y="' + (y0 - .8) + '" width="' + (w + 1.6) + '" height="' + (h + 1.6) + '" fill="none" stroke="#b9bfc8" stroke-width=".4"/>';
      if (on) s += '<polyline points="' + x0 + ',' + (y0 + h) + ' ' + x0 + ',' + y0 + ' ' + (x0 + w) + ',' + y0 + '" fill="none" stroke="' + c + '" stroke-width="5" opacity=".4" stroke-linejoin="round"/>' +
        '<polyline points="' + x0 + ',' + (y0 + h) + ' ' + x0 + ',' + y0 + ' ' + (x0 + w) + ',' + y0 + '" fill="none" stroke="' + shade(c, 1.35) + '" stroke-width="1.3" stroke-linejoin="round"/>';
      return s;
    },
    // v45: a white panel radiator (Kompaktheizkörper, fine vertical profile) with the Kasa KE100 thermostat head on its valve
    // at the lower right; heating: warm light on the wall above it, heat rising, the thermostat's ring warm. o.note: no thermostat.
    radiator: function (id, c, on, o) {
      if (o.towel) {                                                        // v45: the bathroom's towel radiator (Handtuchheizkörper), 60 × 160 cm
        var tx0 = 81, ty0 = 8, tww = 38, thh = 98, ts = '';
        if (on) ts += '<defs><radialGradient id="' + id + 'w"><stop offset="0" stop-color="' + c + '" stop-opacity=".5"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></radialGradient></defs>' +
          '<ellipse cx="100" cy="' + (ty0 + thh * .45) + '" rx="44" ry="' + (thh * .62) + '" fill="url(#' + id + 'w)"/>';
        ts += '<ellipse cx="100" cy="' + (ty0 + thh + 7) + '" rx="26" ry="2.2" fill="#000" opacity=".2"/>';
        var q = [[tx0, ty0 + thh], [tx0 + tww, ty0 + thh], [tx0 + tww, ty0], [tx0, ty0]], hold = [];
        var fake = { appendChild: function (e) { hold.push(e.outerHTML || new XMLSerializer().serializeToString(e)); return e; } };
        towelRails(fake, q, on, c, false);
        ts += hold.join('') +
          '<path d="M' + (tx0 - 1) + ' ' + (ty0 + 10) + 'q-4 0-4 4M' + (tx0 + tww + 1) + ' ' + (ty0 + 10) + 'q4 0 4 4" fill="none" stroke="#c9ced6" stroke-width="1.3" stroke-linecap="round"/>' +   // the hooks
          '<path d="M' + (tx0 + tww) + ' ' + (ty0 + thh + 2) + 'v5h6" fill="none" stroke="#c9ced6" stroke-width="2.2"/>' +
          '<rect x="' + (tx0 + tww + 5) + '" y="' + (ty0 + thh - 6) + '" width="10" height="16" rx="4" fill="#f7f8fa" stroke="#b9bfc8" stroke-width=".6"/>' +
          '<circle cx="' + (tx0 + tww + 10) + '" cy="' + (ty0 + thh + 5) + '" r="1.8" fill="none" stroke="' + (on ? c : '#9aa1ad') + '" stroke-width=".9"/>';
        if (on) ts += '<path d="M90 6c-2-2 2-4 0-6M100 6c-2-2 2-4 0-6M110 6c-2-2 2-4 0-6" fill="none" stroke="' + c + '" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>';
        return ts;
      }
      var x0 = 42, y0 = 34, w = 110, h = 64, s = '';
      if (on) s += '<defs><radialGradient id="' + id + 'w" cy=".7"><stop offset="0" stop-color="' + c + '" stop-opacity=".55"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></radialGradient></defs>' +
        '<ellipse cx="' + (x0 + w / 2) + '" cy="' + (y0 + 4) + '" rx="' + (w * .7) + '" ry="34" fill="url(#' + id + 'w)"/>';
      s += '<ellipse cx="' + (x0 + w / 2 + 6) + '" cy="' + (y0 + h + 10) + '" rx="' + (w * .56) + '" ry="3" fill="#000" opacity=".22"/>' +
        '<path d="M' + (x0 + 12) + ' ' + (y0 + h) + 'v9M' + (x0 + w - 12) + ' ' + (y0 + h) + 'v9" stroke="#c9ced6" stroke-width="2.4"/>' +       // the pipes
        '<rect x="' + x0 + '" y="' + y0 + '" width="' + w + '" height="' + h + '" rx="2.5" fill="' + (on ? '#fff3ea' : '#eef0f3') + '" stroke="#b9bfc8" stroke-width=".7"/>' +
        '<rect x="' + (x0 + 2) + '" y="' + (y0 + 3) + '" width="' + (w - 4) + '" height="5" rx="1.2" fill="' + (on ? '#ffe7d6' : '#e2e5ea') + '"/>';   // the top grille
      for (var i = 1; i < 22; i++) s += '<path d="M' + (x0 + i * w / 22).toFixed(1) + ' ' + (y0 + 10) + 'v' + (h - 13) + '" stroke="' + (on ? 'rgba(220,120,70,.22)' : 'rgba(120,128,142,.2)') + '" stroke-width=".7"/>';
      var tx = x0 + w + 4, ty = y0 + h - 22;                                // the thermostat on the valve (none: a plain valve cap)
      if (o.note) return s + '<path d="M' + (x0 + w) + ' ' + (ty + 13) + 'h4" stroke="#c9ced6" stroke-width="2.4"/><circle cx="' + (tx + 4) + '" cy="' + (ty + 13) + '" r="4.6" fill="#f7f8fa" stroke="#b9bfc8" stroke-width=".6"/>';
      s += '<path d="M' + (x0 + w) + ' ' + (ty + 13) + 'h5" stroke="#c9ced6" stroke-width="2.4"/>' +
        '<rect x="' + tx + '" y="' + ty + '" width="13" height="22" rx="5" fill="#f7f8fa" stroke="#b9bfc8" stroke-width=".6"/>' +
        '<rect x="' + (tx + 3) + '" y="' + (ty + 5) + '" width="7" height="4.5" rx="1" fill="#2b2f37"/>' +
        '<circle cx="' + (tx + 6.5) + '" cy="' + (ty + 15.5) + '" r="2.3" fill="none" stroke="' + (on ? c : o.note ? '#c9ced6' : '#9aa1ad') + '" stroke-width="1"/>';
      if (on) s += '<path d="M' + (x0 + 30) + ' 26c-3-3 3-6 0-9s3-6 0-9M' + (x0 + 55) + ' 26c-3-3 3-6 0-9s3-6 0-9M' + (x0 + 80) + ' 26c-3-3 3-6 0-9s3-6 0-9" fill="none" stroke="' + c + '" stroke-width="1.3" stroke-linecap="round" opacity=".6"/>';
      return s;
    },
    // v44.4: the shelf seen end-on (40 × 200 cm, the owner's photo from the TV side): one tall column of 6 compartments you look
    // into, the white box below; its strip runs up the edge on the couch's side (o.side 'l'/'r') and lights the wall and ceiling there
    shelfEnd: function (id, c, on, o) {
      var x0 = 90, y0 = 8, w = 20, h = 100, rh = h / 6, sd = o.side === 'l' ? x0 : x0 + w, out = o.side === 'l' ? -1 : 1, s = '';
      if (on) s += '<defs><radialGradient id="' + id + 'w"><stop offset="0" stop-color="' + c + '" stop-opacity=".6"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></radialGradient></defs>' +
        '<ellipse cx="' + (sd + out * 9) + '" cy="' + (y0 + h * .42) + '" rx="17" ry="' + (h * .6) + '" fill="url(#' + id + 'w)"/>' +
        '<ellipse cx="' + (x0 + w / 2 + out * 6) + '" cy="' + (y0 - 4) + '" rx="30" ry="11" fill="url(#' + id + 'w)"/>';
      s += '<ellipse cx="100" cy="' + (y0 + h + 2.5) + '" rx="15" ry="2.2" fill="#000" opacity=".28"/>' +
        '<rect x="' + (x0 - .5) + '" y="' + (y0 + h) + '" width="' + (w + 1) + '" height="2.4" fill="#d9c9aa"/>';
      for (var j = 0; j < 6; j++) {
        var cy = y0 + j * rh;
        s += '<rect x="' + x0 + '" y="' + cy + '" width="' + w + '" height="' + rh + '" fill="#dfe3e8"/>' +
          '<rect x="' + (x0 + 3.5) + '" y="' + (cy + 2.6) + '" width="' + (w - 7) + '" height="' + (rh - 5.2) + '" fill="#eef0f3"/>' +   // looking in: the next ones behind
          '<path d="M' + x0 + ' ' + cy + 'L' + (x0 + 3.5) + ' ' + (cy + 2.6) + 'M' + (x0 + w) + ' ' + cy + 'L' + (x0 + w - 3.5) + ' ' + (cy + 2.6) +
          'M' + x0 + ' ' + (cy + rh) + 'L' + (x0 + 3.5) + ' ' + (cy + rh - 2.6) + 'M' + (x0 + w) + ' ' + (cy + rh) + 'L' + (x0 + w - 3.5) + ' ' + (cy + rh - 2.6) + '" stroke="#c9ced6" stroke-width=".4"/>';
        if (j === 5) s += '<rect x="' + (x0 + 1.4) + '" y="' + (cy + 2.2) + '" width="' + (w - 2.8) + '" height="' + (rh - 3.2) + '" rx="1.2" fill="#f7f6f3" stroke="#d6d4cf" stroke-width=".4"/>';
      }
      var gl = '';
      for (var r2 = 1; r2 < 6; r2++) gl += 'M' + x0 + ' ' + (y0 + r2 * rh) + 'h' + w;
      s += '<path d="' + gl + '" stroke="#ffffff" stroke-width="1.1"/>' +
        '<rect x="' + x0 + '" y="' + y0 + '" width="' + w + '" height="' + h + '" fill="none" stroke="#ffffff" stroke-width="1.6"/>' +
        '<rect x="' + (x0 - .8) + '" y="' + (y0 - .8) + '" width="' + (w + 1.6) + '" height="' + (h + 1.6) + '" fill="none" stroke="#b9bfc8" stroke-width=".4"/>';
      if (on) s += '<polyline points="' + sd + ',' + (y0 + h) + ' ' + sd + ',' + y0 + '" fill="none" stroke="' + c + '" stroke-width="5" opacity=".4" stroke-linecap="round"/>' +
        '<polyline points="' + sd + ',' + (y0 + h) + ' ' + sd + ',' + y0 + '" fill="none" stroke="' + shade(c, 1.35) + '" stroke-width="1.3" stroke-linecap="round"/>';
      return s;
    },
    // v48.11: the HomePod mini (Ø 9.8 cm, 8.4 cm high): a round body in acoustic mesh, flat top and bottom, the touch surface on top
    // with its light (Sound Glow) – lit while Apple Home is connected (on), in the light's colour; the owner's is white
    homepod: function (id, c, on, o) {
      var F = HP_WHITE, lc = c || '#c9d3ff';
      var s = '<defs><radialGradient id="' + id + 'b" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="' + F[3] + '"/><stop offset=".55" stop-color="' + F[0] + '"/><stop offset="1" stop-color="' + F[1] + '"/></radialGradient>' +
        '<pattern id="' + id + 'm" width="2.2" height="2.2" patternUnits="userSpaceOnUse"><path d="M0 1.1h2.2M1.1 0v2.2" stroke="' + F[1] + '" stroke-width=".45" opacity=".75"/></pattern>' +
        '<radialGradient id="' + id + 'g"><stop offset="0" stop-color="' + lc + '" stop-opacity=".9"/><stop offset=".55" stop-color="' + lc + '" stop-opacity=".35"/><stop offset="1" stop-color="' + lc + '" stop-opacity="0"/></radialGradient></defs>';
      if (on) s += '<ellipse cx="100" cy="54" rx="40" ry="16" fill="url(#' + id + 'g)" opacity=".7"/>';
      var body = 'M76 56C69 66 68 84 74 95 78 102 90 104 100 104 110 104 122 102 126 95 132 84 131 66 124 56Z';
      s += '<ellipse cx="100" cy="106" rx="27" ry="3.2" fill="#000" opacity=".3"/>' +
        '<path d="' + body + '" fill="url(#' + id + 'b)" stroke="' + F[1] + '" stroke-width=".6"/>' +
        '<path d="' + body + '" fill="url(#' + id + 'm)"/>' +                                                        // the mesh
        '<ellipse cx="100" cy="56" rx="24" ry="4.6" fill="' + F[2] + '" stroke="' + F[1] + '" stroke-width=".6"/>' +   // the flat top
        '<ellipse cx="100" cy="56" rx="19.5" ry="3.6" fill="' + (on ? '#20232b' : F[4]) + '"/>';                     // the touch surface
      if (on) s += '<ellipse cx="100" cy="56" rx="15" ry="2.8" fill="url(#' + id + 'g)"/>' +
        '<ellipse cx="100" cy="56" rx="7" ry="1.3" fill="' + lc + '" opacity=".85"/>';
      s += '<path d="M90.5 56h3M106.5 56h3M108 54.6v2.8" stroke="' + (on ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.25)') + '" stroke-width=".7" stroke-linecap="round"/>';   // − and +
      return s;
    },
    // v45: the Levoit Eleva 300X (Ø 23.8 cm, 38.3 cm high): a white cylinder, air drawn in round its perforated lower body,
    // a dark top ring and top with the outlet grille and a round display in the middle – running, the display glows (blue,
    // by the air quality) and the air rises; off: the display dark
    purifier: function (id, c, on, o) {
      var lc = on ? c || '#7fd8e8' : '#9aa1ad';
      return '<defs><linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c3c8d0"/><stop offset=".32" stop-color="#ffffff"/><stop offset=".62" stop-color="#eff1f4"/><stop offset="1" stop-color="#b9bfc8"/></linearGradient>' +
        '<pattern id="' + id + 'p" width="2.8" height="2.8" patternUnits="userSpaceOnUse"><circle cx="1.4" cy="1.4" r=".55" fill="#7d838e"/></pattern>' +
        '<radialGradient id="' + id + 'g"><stop offset="0" stop-color="' + lc + '" stop-opacity=".6"/><stop offset="1" stop-color="' + lc + '" stop-opacity="0"/></radialGradient></defs>' +
        (on ? '<ellipse cx="100" cy="30" rx="36" ry="17" fill="url(#' + id + 'g)"/>' : '') +
        '<ellipse cx="100" cy="111" rx="27" ry="4.2" fill="#000" opacity=".3"/>' +
        '<path d="M77 31V105A23 5 0 0 0 123 105V31Z" fill="url(#' + id + 'b)" stroke="#a7adb7" stroke-width=".6"/>' +
        '<path d="M79.3 50V101A20.7 4.4 0 0 0 120.7 101V50A20.7 4.4 0 0 1 79.3 50Z" fill="url(#' + id + 'p)" opacity=".8"/>' +   // the intake all round
        '<path d="M77 31V39A23 5 0 0 0 123 39V31Z" fill="#2b2f37"/>' +                                                          // the dark top ring
        '<ellipse cx="100" cy="31" rx="23" ry="5" fill="#363b44" stroke="#2b2f37" stroke-width=".6"/>' +
        '<ellipse cx="100" cy="31" rx="18" ry="3.8" fill="none" stroke="#4a505a" stroke-width=".5"/><ellipse cx="100" cy="31" rx="13" ry="2.7" fill="none" stroke="#4a505a" stroke-width=".5"/>' +   // the outlet grille
        '<ellipse cx="100" cy="31" rx="6.5" ry="1.5" fill="' + (on ? lc : '#4f555f') + '"' + (on ? '' : ' stroke="#5d636e" stroke-width=".4"') + '/>' +   // the round display
        (on ? '<ellipse cx="100" cy="31" rx="9.5" ry="2.3" fill="none" stroke="' + lc + '" stroke-width=".8" opacity=".55"/>' +
          '<path d="M90 21c3-3.5 6-3.5 9 0s6 3.5 9 0M93 13c2.4-2.6 4.8-2.6 7 0s4.6 2.6 7 0" fill="none" stroke="' + lc + '" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>' : '');
    },
    // Philips "HDMI Sync Box with TV Backlight, Connected by WiZ": a compact black box between the HDMI device and the TV,
    // a small status light in front (its light strip sits on the back of the TV – drawn round the TV, not here)
    syncbox: function (id, c, on, o) {
      return '<ellipse cx="104" cy="86" rx="40" ry="5" fill="#000" opacity=".35"/>' +
        '<path d="M70 64L140 58V78L70 84Z" fill="#14161b" stroke="#3a3f49" stroke-width=".6"/>' +
        '<path d="M70 64L62 58L128 52L140 58Z" fill="#26292f" stroke="#454a55" stroke-width=".6"/>' +
        '<path d="M62 58L70 64V84L62 78Z" fill="#0f1014" stroke="#33373f" stroke-width=".6"/>' +
        '<path d="M72 63L138 57.5" stroke="#fff" stroke-width=".8" opacity=".14"/>' +
        '<circle cx="128" cy="70" r="1.6" fill="' + (on ? '#e8ecf3' : '#5b606b') + '"' + (on && o.fx ? ' style="filter:drop-shadow(0 0 2px #fff)"' : '') + '/>';
    },
    // Xbox Series S, standing, seen from the front left: robot-white box (27.5 × 15.1 × 6.5 cm), the big round black vent
    // in the upper part of its side, power button and USB port on the narrow front; the white controller in front of it
    // v37.9: Roborock S5 Max – white disc with the laser tower, on its black charging dock
    robot: function (id, c, on, o) {
      return '<defs>' +
        '<linearGradient id="' + id + 't" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e1e4ea"/></linearGradient>' +
        '<linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d5d9e0"/><stop offset="1" stop-color="#aeb4bf"/></linearGradient>' +
        '<linearGradient id="' + id + 'd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f9"/><stop offset="1" stop-color="#d3d8e0"/></linearGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="7"/></filter></defs>' +
        (on && o.fx ? '<ellipse cx="100" cy="104" rx="70" ry="11" fill="#6ee7b7" opacity=".45" filter="url(#' + id + 'b)"/>' : '') +
        '<ellipse cx="100" cy="104" rx="66" ry="9" fill="#000" opacity=".35"/>' +
        // the small white dock behind it (not while it is out cleaning)
        (o.go ? '' : '<path d="M80 48 L120 48 L123 78 L77 78 Z" fill="url(#' + id + 'd)" stroke="#b9bfca" stroke-width=".6"/>' +
        '<rect x="82" y="48" width="36" height="4" rx="2" fill="#ffffff"/>' +
        '<circle cx="100" cy="58" r="1.6" fill="' + (on ? '#9aa1ad' : '#6ee7b7') + '"/>') +
        // the robot: side, top, bumper line, laser tower
        '<path d="M42 78 A58 17 0 0 0 158 78 L158 92 A58 17 0 0 1 42 92 Z" fill="url(#' + id + 's)"/>' +
        '<ellipse cx="100" cy="78" rx="58" ry="17" fill="url(#' + id + 't)"/>' +
        '<path d="M46 82 A55 15 0 0 0 154 82" fill="none" stroke="#9aa1ad" stroke-width="1"/>' +
        '<path d="M112 70 L132 70 L132 74 A10 3 0 0 1 112 74 Z" fill="#cfd4dc"/>' +
        '<ellipse cx="122" cy="70" rx="10" ry="3.2" fill="#f4f6f9" stroke="#b9bfca" stroke-width=".6"/>' +
        '<rect x="80" y="74" width="16" height="2.4" rx="1.2" fill="' + (on ? '#6ee7b7' : '#9aa1ad') + '"/>' +
        '<path d="M60 72 Q90 64 120 66" fill="none" stroke="#fff" stroke-width="1.4" opacity=".7"/>';
    },
    xbox: function (id, c, on, o) {
      var holes = '';
      for (var r = 3.5; r <= 15.5; r += 3) {
        var n = Math.round(r * 2.1);
        for (var k = 0; k < n; k++) {
          var a = (k + (r % 2 ? .5 : 0)) / n * 2 * Math.PI;
          holes += '<circle cx="' + (107 + r * Math.cos(a) * .96).toFixed(1) + '" cy="' + (42 + r * Math.sin(a)).toFixed(1) + '" r=".75"/>';
        }
      }
      return '<defs>' +
        '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3e6eb"/></linearGradient>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2e5ea"/><stop offset="1" stop-color="#cfd3da"/></linearGradient>' +
        '<radialGradient id="' + id + 'v" cx=".45" cy=".4" r=".6"><stop offset="0" stop-color="#202227"/><stop offset="1" stop-color="#0b0c0e"/></radialGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="7"/></filter></defs>' +
        (on && o.fx ? '<ellipse cx="102" cy="111" rx="62" ry="9" fill="#5ee07a" opacity=".4" filter="url(#' + id + 'b)"/>' : '') +
        '<ellipse cx="102" cy="113" rx="48" ry="4.5" fill="#000" opacity=".35"/>' +
        // top, front (narrow) and side faces
        '<path d="M66 16L80 11.5L132 18L118 22.5Z" fill="#f6f7f9" stroke="#c9ced6" stroke-width=".6"/>' +
        '<path d="M66 16L80 11.5V112.5L66 108Z" fill="url(#' + id + 'f)" stroke="#c4c9d1" stroke-width=".6"/>' +
        '<path d="M80 11.5L132 18V108L80 112.5Z" fill="url(#' + id + 's)" stroke="#c4c9d1" stroke-width=".6"/>' +
        // the vent: black disc with rings of holes
        '<ellipse cx="107" cy="42" rx="17.2" ry="17.8" fill="url(#' + id + 'v)"/>' +
        '<g fill="#34373e">' + holes + '</g>' +
        '<ellipse cx="107" cy="42" rx="17.2" ry="17.8" fill="none" stroke="#9aa0aa" stroke-width=".5" opacity=".6"/>' +
        // front: power button (lit while on), pairing button, USB port
        '<circle cx="73" cy="24" r="2.9" fill="#eef0f3" stroke="#b9bec7" stroke-width=".6"/>' +
        '<circle cx="73" cy="24" r="1.4" fill="' + (on ? '#ffffff' : '#c3c8d0') + '"' + (on && o.fx ? ' style="filter:drop-shadow(0 0 2.5px #fff)"' : '') + '/>' +
        '<circle cx="73" cy="84" r="1" fill="#b9bec7"/>' +
        '<rect x="71" y="96" width="4" height="2" rx=".4" fill="#2b2d33"/>' +
        // the robot-white controller
        '<path d="M140 92c2-6 7-9 13-9h6l3 2h8l3-2h6c6 0 11 3 13 9l4 12c1.6 5-1 9-5 9-3 0-5-2-7-5l-2-3h-34l-2 3c-2 3-4 5-7 5-4 0-6.6-4-5-9z" fill="#f4f5f7" stroke="#c3c8d0" stroke-width=".7"/>' +
        '<circle cx="165" cy="89.5" r="2.4" fill="#e3e6ea" stroke="#b5bbc4" stroke-width=".5"/>' +
        '<circle cx="152" cy="94" r="3.2" fill="#2a2c31"/><circle cx="171" cy="100" r="2.8" fill="#2a2c31"/>' +
        '<path d="M158 98h4M160 96v4" stroke="#2a2c31" stroke-width="1.6" stroke-linecap="round"/>' +
        '<g fill="#2a2c31"><circle cx="179" cy="91.5" r="1.3"/><circle cx="176.5" cy="94" r="1.3"/><circle cx="181.5" cy="94" r="1.3"/><circle cx="179" cy="96.5" r="1.3"/></g>';
    },
    // v42: the tall bathroom cabinet: oak-look doors, a black metal frame, an open niche in the middle, black legs
    tallcab: function (id, c, on, o) {
      return '<ellipse cx="100" cy="119" rx="16" ry="1.4" fill="#000" opacity=".35"/>' +
        '<rect x="88" y="2" width="24" height="2.4" fill="#d6b88c"/>' +
        '<rect x="88" y="4.4" width="24" height="107" fill="#1c1d20"/>' +
        '<rect x="89.4" y="6" width="21.2" height="47" fill="#c9a574"/><rect x="89.4" y="76" width="21.2" height="34" fill="#c9a574"/>' +
        '<rect x="89.4" y="53.6" width="21.2" height="21.8" fill="#6b4a2e"/><rect x="89.4" y="64" width="21.2" height="1.2" fill="#d6b88c"/>' +
        '<rect x="94" y="22" width=".9" height="9" fill="#141414"/><rect x="94" y="88" width=".9" height="9" fill="#141414"/>' +
        '<path d="M89 111.4v7M111 111.4v7" stroke="#1c1d20" stroke-width="1.6"/>';
    },
    // v42: Xbox Series S lying flat (27.5 × 6.5 cm front), its round black vent on top, the white controller on it
    xboxflat: function (id, c, on, o) {
      return '<ellipse cx="104" cy="96" rx="66" ry="5" fill="#000" opacity=".32"/>' +
        '<path d="M40 68L58 58H170L152 68Z" fill="#f6f7f9" stroke="#c9ced6" stroke-width=".6"/>' +
        '<path d="M152 68L170 58V84L152 94Z" fill="#d3d7de" stroke="#c4c9d1" stroke-width=".6"/>' +
        '<rect x="40" y="68" width="112" height="26" fill="#e9ecf0" stroke="#c4c9d1" stroke-width=".6"/>' +
        '<ellipse cx="134" cy="63" rx="14" ry="3.6" fill="#15161a"/>' +
        '<path d="M66 60c1-2.6 3.6-4 6.4-4h3l1.4 1h4l1.4-1h3c2.8 0 5.4 1.4 6.4 4l1.6 3.6c.8 2-.6 3.6-2.6 3.6-1.4 0-2.4-.8-3.2-2l-.8-1H75.2l-.8 1c-.8 1.2-1.8 2-3.2 2-2 0-3.4-1.6-2.6-3.6z" fill="#f4f5f7" stroke="#b9bec7" stroke-width=".5"/>' +
        '<circle cx="49" cy="81" r="1.8" fill="' + (on ? '#ffffff' : '#c3c8d0') + '"/>';
    },
    // Sonos Roam: a slim triangular prism, standing
    sonos: function (id, c, on, o) {
      return '<defs><linearGradient id="' + id + 'a" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2c2f37"/><stop offset="1" stop-color="#17191e"/></linearGradient>' +
        '<pattern id="' + id + 'p" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".9" fill="#000" opacity=".5"/></pattern></defs>' +
        '<ellipse cx="102" cy="111" rx="30" ry="4" fill="#000" opacity=".35"/>' +
        '<path d="M86 14Q100 8 114 14L126 20Q130 23 130 28V100Q130 106 124 108L112 110Q100 112 88 110Q82 108 82 102V22Q82 16 86 14Z" fill="url(#' + id + 'a)"/>' +
        '<path d="M112 16L126 22Q130 25 130 30V100Q130 106 124 108L112 110Z" fill="#101116" opacity=".7"/>' +
        '<rect x="86" y="40" width="24" height="64" rx="8" fill="url(#' + id + 'p)"/>' +
        '<rect x="93" y="22" width="10" height="2.5" rx="1.2" fill="' + (on ? '#e8ecf3' : '#6c7280') + '"/>' +
        '<path d="M86 16Q100 10 112 15" fill="none" stroke="#fff" stroke-width="1.2" opacity=".25"/>';
    }
  };


  /** Where each picture sits in its 200 × 120 box [x, y, w, h], how wide the device is on the plan (plan units, about real
   * size) and the least it may be on screen (px), so the small ones stay recognisable. */
  var HP_WHITE = ['#e9ebee', '#b9bec6', '#f4f5f7', '#ffffff', '#d9dce1'];   // v48.11: the HomePod mini, white – body, edge, top, light, touch surface
  var CROP = { tallcab: [86, 0, 28, 120], xboxflat: [36, 50, 138, 50], syncbox: [56, 46, 90, 46], bulb: [54, 6, 92, 114], ambi: [34, 6, 132, 104], rope: [10, 18, 176, 96], strip: [2, 40, 186, 40], tv: [12, 6, 176, 114],
    soundbar: [4, 14, 190, 96], rear: [72, 26, 64, 92], robot: [32, 44, 136, 72], xbox: [60, 6, 136, 114], sonos: [74, 4, 62, 114], purifier: [70, 14, 60, 102], shelf: [68, 6, 64, 106], shelfEnd: [86, 4, 28, 108], radiator: [34, 4, 142, 112], homepod: [66, 46, 68, 64] };
  var SIZE = { homepod: 24, shelf: 70, purifier: 34, bulb: 46, soundbar: 190, rear: 40, xbox: 90, robot: 86, sonos: 44, tv: 200, syncbox: 54 };
  var MINPX = { homepod: 12, shelf: 34, purifier: 18, bulb: 26, soundbar: 52, rear: 18, xbox: 34, robot: 36, sonos: 22, tv: 60, syncbox: 28 };
  var artN = 0;
  /** The device's picture as SVG markup (viewBox 0 0 200 120). o: {color, on, fx (soft blur glows), go (robot away from its dock)}. */
  function art(kind, o) {
    o = o || {};
    var f = ART[kind];
    return f ? f('pa' + (++artN) + '-', o.color || '#ffd27a', !!o.on, o) : '';
  }
  /** The picture as an element of w × h (plan units), its box at x, y. */
  function artEl(par, kind, o, x, y, w, h, crop) {
    var cr = crop || CROP[kind] || [0, 0, 200, 120];
    var e = sv('svg', { x: f1(x), y: f1(y), width: f1(w), height: f1(h), viewBox: cr.join(' '), class: 'part', preserveAspectRatio: 'xMidYMid meet', overflow: 'visible' }, par);
    try { e.innerHTML = art(kind, o); } catch (er) { /* very old WebView: no picture */ }
    return e;
  }

  var KIND_IC = { bulb: 'bulb', ambi: 'ambi', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'soundbar', rear: 'rear', xbox: 'xbox', sonos: 'sonos', robot: 'robot', purifier: 'purifier', shelf: 'shelf', radiator: 'radiator', homepod: 'homepod' };

  var CSS = '.p3{display:block;width:100%;height:auto;overflow:visible;-webkit-user-select:none;user-select:none}' +
    '.p3 *{vector-effect:non-scaling-stroke}.p3 .pic *,.p3 .parc,.p3 .part *{vector-effect:none}' +
    '.p3 .pin .pbg{fill:rgba(46,54,84,.94);stroke:rgba(255,255,255,.3);stroke-width:1}.p3 .pin.on .pbg{fill:rgba(255,255,255,.94);stroke:var(--c);stroke-width:2.5}' +
    '.p3 .pin.gone .pbg{fill:rgba(46,54,84,.5);stroke-dasharray:3 3}.p3 .pin.gone .part{opacity:.45}.p3 .sprite.gone{opacity:.45}.p3 .sprite.quiet{opacity:.6}' +
    '.p3 .sfoc{fill:none;stroke:#fff;stroke-width:2.4}' +
    '.p3 .pw{fill:none;stroke:rgba(236,242,255,.78);stroke-linecap:round;stroke-linejoin:round}' +
    '.p3 .pwin{fill:none;stroke:#9ad4ff;stroke-linecap:butt;opacity:.9}' +
    '.p3 .pfl{fill:rgba(255,255,255,.035)}.p3 .pfl.foc{fill:rgba(255,255,255,.075)}' +
    '.p3 .pname{font-family:inherit;font-weight:600;fill:rgba(255,255,255,.44);pointer-events:none;paint-order:stroke;stroke:rgba(10,12,18,.6);stroke-width:2px;stroke-linejoin:round}.p3 .pname.lit{fill:rgba(255,255,255,.74)}' +
    '.p3 .ptemp{font-family:inherit;font-weight:500;fill:rgba(255,255,255,.5);pointer-events:none;paint-order:stroke;stroke:rgba(10,12,18,.6);stroke-width:2px;stroke-linejoin:round;font-variant-numeric:tabular-nums}' +
    '.p3 .ptemp.heat{fill:#ffb084}.p3 .ptw{fill:none;stroke:#ffb084;stroke-width:1.4;stroke-linecap:round;pointer-events:none}.p3 .whd .wtemp{fill:rgba(255,255,255,.62);letter-spacing:0}.p3 .whd .wtemp.heat{fill:#ffb084}' +
    '.p3 .pname.sel{fill:#fff}.p3 .psel{fill:rgba(110,150,255,.24);stroke:#a9c2ff;stroke-width:2.6}.p3 .pselg{fill:none;stroke:#7fa2ff;opacity:.55}.p3 .pdim{fill:rgba(4,5,9,.55)}' +
    '.p3 .chip .cb{fill:rgba(16,19,30,.94);stroke:var(--c);stroke-width:1.3}.p3 .chip .ci{fill:none;stroke:#f2f5fb;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.p3 .chip .cs{stroke:var(--c);stroke-width:1;opacity:.55}' +
    '.p3 .pin .bg{fill:rgba(19,23,38,.9);stroke:rgba(255,255,255,.26);stroke-width:1}' +
    '.p3 .pin .pic{fill:none;stroke:rgba(255,255,255,.88);stroke-linecap:round;stroke-linejoin:round;pointer-events:none}' +
    '.p3 .pin.on .bg{fill:var(--c);stroke:rgba(255,255,255,.95)}.p3 .pin.on .pic{stroke:#0e111a}' +
    '.p3 .pin.gone .bg{fill:rgba(19,23,38,.55);stroke:rgba(255,255,255,.45);stroke-dasharray:3 3}.p3 .pin.gone .pic{opacity:.36}' +
    '.p3 .pin.dot .bg{fill:rgba(255,255,255,.4);stroke:none}.p3 .pin.dot.gone .bg{fill:none;stroke:rgba(255,255,255,.4)}' +
    '.p3 .pin.dim,.p3 .obj.dim{opacity:.55}.p3 .ring{fill:none;stroke:#fff;stroke-width:2}' +
    '.p3 .busy{fill:none;stroke:var(--c);stroke-width:2;stroke-dasharray:4 5;animation:p3spin 4s linear infinite;transform-box:fill-box;transform-origin:center}' +
    '.p3 .sat{stroke:#141828;stroke-width:1.5}.p3 .parc{fill:none;stroke:rgba(255,255,255,.92);stroke-linecap:round}' +
    '.p3 .plead{stroke:rgba(255,255,255,.3);stroke-width:1}.p3 .panc{fill:rgba(255,255,255,.55)}.p3 .plead.on{stroke:var(--c);opacity:.7}.p3 .panc.on{fill:var(--c)}' +
    '.p3 .ptrail{fill:none;stroke:#7fe3c4;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:.55}' +
    '.p3 .pring1{fill:none;stroke:rgba(255,255,255,.12);stroke-width:1}.p3 .pring2{fill:none;stroke:rgba(255,255,255,.45);stroke-width:1.4;stroke-dasharray:5 8}' +
    '.p3 .pstem{stroke:rgba(255,255,255,.35);stroke-width:1.2}.p3 .pstem.on{stroke:var(--c)}.p3 .pfoot{fill:rgba(255,255,255,.4)}.p3 .pfoot.on{fill:var(--c)}' +
    '.p3 .obj.gone{opacity:.42}.p3 .oedge{stroke:rgba(255,255,255,.55);stroke-width:1}.p3 .obj.gone .oedge{stroke-dasharray:3 3}' +
    '.p3 .ofoc{stroke:#fff;stroke-width:2.6}.p3 .ltag rect{fill:rgba(250,252,255,.96)}.p3 .ltag text{fill:#0e111a;font-weight:600;font-family:inherit}' +
    '.p3 .wave{fill:none;stroke:var(--c);stroke-width:1.6;animation:p3wave 2.4s ease-out infinite;transform-box:fill-box;transform-origin:center;opacity:0}' +
    '.p3 .wave.w2{animation-delay:-1.2s}.p3 .eq .b{fill:var(--c);animation:p3eq .8s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 100%}' +
    '.p3.lite .busy,.p3.lite .wave,.p3.lite .eq .b{animation:none}.p3.lite .wave{opacity:.5}.p3.lite .wave.w2{display:none}' +
    '.p3 .hroom{fill:transparent}.p3 .wfoc{fill:none;stroke:#fff;stroke-width:2.2}.p3 .wfoc2{fill:rgba(255,255,255,.08);stroke:none}.p3 .wcap{font-family:inherit;font-weight:600;fill:#fff}.p3 .wcap2{font-family:inherit;fill:rgba(255,255,255,.55)}' +
    '.p3 .whd{font-family:inherit;font-weight:600;letter-spacing:.2em;fill:rgba(255,255,255,.88)}.p3 .whint{font-family:inherit;letter-spacing:.12em;fill:rgba(255,255,255,.45)}' +
    '.p3-stage{position:relative;overflow:hidden}.p3-stage>.p3{position:absolute;left:0;top:0;width:100%;height:100%;will-change:transform,opacity;transition:transform .56s cubic-bezier(.65,0,.25,1),opacity .4s ease}' +
    '.p3-stage>.p3.p3-out-plan,.p3-stage>.p3.p3-in-plan{transform:scale(2.7);opacity:0;transition:transform .56s cubic-bezier(.65,0,.25,1),opacity .3s ease .2s}' +
    '.p3-stage>.p3.p3-in-wall,.p3-stage>.p3.p3-out-wall{transform:perspective(1100px) rotateX(16deg) scale(.82);transform-origin:50% 70%;opacity:0}' +
    '.p3-stage>.p3.p3-wall-up{transition:transform .5s cubic-bezier(.2,.8,.2,1) .2s,opacity .34s ease .2s}' +
    '.p3-stage.lite>.p3{transition:opacity .16s}.p3-stage.lite>.p3.p3-out-plan,.p3-stage.lite>.p3.p3-in-wall,.p3-stage.lite>.p3.p3-out-wall,.p3-stage.lite>.p3.p3-in-plan{transform:none}' +
    '@keyframes p3spin{to{transform:rotate(360deg)}}@keyframes p3wave{0%{transform:scale(.7);opacity:.85}100%{transform:scale(1.7);opacity:0}}' +
    '@keyframes p3eq{from{transform:scaleY(.3)}to{transform:scaleY(1)}}';
  var NAME = .7;                                                             // v43: room names at 70 % of the page's font (they were far too big)
  var styled = false;
  function style() {
    if (styled || !document.head) return;
    styled = true;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  }

  function sv(tag, a, p) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function f1(v) { return (+v).toFixed(1); }
  function pts(list) { return list.map(function (p) { return f1(p[0]) + ',' + f1(p[1]); }).join(' '); }
  function flatBox(g) { var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; g.rooms.forEach(function (r) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }); return [x0, y0, x1, y1]; }

  /** The camera: the plan turned by a (flat looks: in steps of 90°), tilted (flat: straight from above). */
  function cam(g, view) {
    var a = view && view.a != null ? view.a : VIEW_A;
    if (LK.flat) a = Math.round((a - VIEW_A) / 90) * 90;                  // flat: north up for the usual view, turned in steps of 90°
    var t = a * Math.PI / 180, T = LK.flat ? 0 : (view && view.tilt || 54) * Math.PI / 180;
    return { c: Math.cos(t), s: Math.sin(t), ct: Math.cos(T), st: Math.sin(T), cx: g.w / 2, cy: g.h / 2 };
  }
  function P(k, x, y, z) {
    var dx = x - k.cx, dy = y - k.cy, xr = dx * k.c - dy * k.s, yr = dx * k.s + dy * k.c;
    return [xr, yr * k.ct - (z || 0) * k.st, yr];                     // screen x, screen y, depth (bigger = nearer)
  }
  function proj(g, view, x, y, z) { return P(cam(g, view), x, y, z); }
  /** A screen step back into a plan step. */
  function unP(k, dx, dy) { return [dx * k.c + dy * k.s / k.ct, -dx * k.s + dy * k.c / k.ct]; }
  function mid(line) { var a = line[0], b = line[line.length - 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function posOf(p, st) {
    if (st && st.at) return st.at;
    var d = p.draw;
    if (d && d.line) return mid(d.line);
    if (d && d.box) return [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2];
    return [p.x, p.y];
  }
  function roomOf(g, id) { return g.rooms.filter(function (r) { return r.id === id; })[0]; }
  function ringOf(g) { var fb = flatBox(g); return [(fb[0] + fb[2]) / 2, (fb[1] + fb[3]) / 2, Math.hypot(fb[2] - fb[0], fb[3] - fb[1]) / 2 * 1.06]; }
  function lift() { return LK.flat ? 0 : LK.lift; }
  function isLine(p) { return !!(p.draw && p.draw.line); }
  /** v42: a smooth curve through points (Catmull-Rom), sampled: the neon rope's waves. */
  function smooth(q, n) {
    var out = [];
    for (var i = 0; i < q.length - 1; i++) {
      var p0 = q[Math.max(0, i - 1)], p1 = q[i], p2 = q[i + 1], p3 = q[Math.min(q.length - 1, i + 2)];
      for (var k = 0; k < n; k++) {
        var s1 = k / n, s2 = s1 * s1, s3 = s2 * s1;
        out.push([0, 1].map(function (j) { return .5 * (2 * p1[j] + (-p0[j] + p2[j]) * s1 + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * s2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * s3); }));
      }
    }
    out.push(q[q.length - 1]);
    return out;
  }

  function bbox(list) {
    var xs = list.map(function (q) { return q[0]; }), ys = list.map(function (q) { return q[1]; });
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  }
  function rectPts(k, x0, y0, x1, y1, zs) {
    var out = [];
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(function (c) { zs.forEach(function (z) { out.push(P(k, c[0], c[1], z)); }); });
    return out;
  }
  function tops() { return LK.flat ? [0] : [0, Math.max(LK.wallH, 70, lift())]; }

  /** The view box that fits the flat – or, with a device chosen, its whole room (so you still see where you are). */
  function wantVB(g, view, focus, ring) {
    var k = cam(g, view), fb = flatBox(g), zs = LK.flat ? [0] : [-LK.slab].concat(tops());
    var b = bbox(rectPts(k, fb[0], fb[1], fb[2], fb[3], zs));
    if (ring && !focus) {
      var rc = ringOf(g), m = P(k, rc[0], rc[1], 0), ry = rc[2] * k.ct;
      b = [Math.min(b[0], m[0] - rc[2]), Math.min(b[1], m[1] - ry), Math.max(b[2], m[0] + rc[2]), Math.max(b[3], m[1] + ry)];
    }
    var pad = (b[2] - b[0]) * .045, full = [b[0] - pad, b[1] - pad * (LK.flat ? 1 : 1.6), b[2] - b[0] + 2 * pad, b[3] - b[1] + pad * (LK.flat ? 2 : 2.6)];
    var p = focus && g.places.filter(function (x) { return x.key === focus; })[0], r = p && roomOf(g, p.room);
    if (!r) return full;
    var rb = bbox(rectPts(k, r.x, r.y, r.x + r.w, r.y + r.h, tops()));
    var w = (rb[2] - rb[0]) * 1.3, h = (rb[3] - rb[1]) * 1.3, asp = full[2] / full[3];
    w = Math.max(w, full[2] * .55); h = Math.max(h, full[3] * .55);
    if (w / h < asp) w = h * asp; else h = w / asp;
    w = Math.min(w, full[2]); h = Math.min(h, full[3]);
    var cx = (rb[0] + rb[2]) / 2, cy = (rb[1] + rb[3]) / 2;
    return [cx - w / 2, cy - h / 2, w, h];
  }

  /** Pushes the pins apart (in screen space) inside their rooms until none overlap; room names stay put. */
  function spread(k, nodes, fixed, R) {
    var i, j, n = nodes.length, up = lift() * k.st;
    nodes.forEach(function (nd, i2) { nd.q = [nd.a[0] + Math.cos(i2 * 2.4) * .5, nd.a[1] + Math.sin(i2 * 2.4) * .5]; });
    for (var it = 0; it < 90; it++) {
      var moved = 0;
      for (i = 0; i < n; i++) {
        var si = P(k, nodes[i].q[0], nodes[i].q[1], 0);
        for (j = i + 1; j < n; j++) {
          var sj = P(k, nodes[j].q[0], nodes[j].q[1], 0), dx = sj[0] - si[0], dy = sj[1] - si[1], d = Math.hypot(dx, dy);
          var need = nodes[i].rr + nodes[j].rr + R * .5;
          if (d >= need) continue;
          if (d < .01) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
          var m = (need - d) / 2 / d, st = unP(k, dx * m, dy * m);
          nodes[i].q[0] -= st[0]; nodes[i].q[1] -= st[1]; nodes[j].q[0] += st[0]; nodes[j].q[1] += st[1]; moved++;
        }
        fixed.forEach(function (f) {
          var dx2 = si[0] - f[0], dy2 = si[1] - up - f[1], d2 = Math.hypot(dx2, dy2), nd2 = nodes[i].rr + f[2];
          if (d2 >= nd2 || d2 < .01) return;
          var st2 = unP(k, dx2 / d2 * (nd2 - d2), dy2 / d2 * (nd2 - d2));
          nodes[i].q[0] += st2[0]; nodes[i].q[1] += st2[1]; moved++;
        });
      }
      nodes.forEach(function (nd) {
        nd.q[0] += (nd.a[0] - nd.q[0]) * .03; nd.q[1] += (nd.a[1] - nd.q[1]) * .03;
        var r = nd.r, pad = Math.min(nd.rr * 1.4, r.w / 2, r.h / 2);
        nd.q[0] = Math.max(r.x + pad, Math.min(r.x + r.w - pad, nd.q[0]));
        nd.q[1] = Math.max(r.y + pad, Math.min(r.y + r.h - pad, nd.q[1]));
      });
      if (!moved && it > 10) break;
    }
  }

  /** Where each room's name goes: top left (flat) or the nearest corner (3D) – unless devices are there; then the corner
   * whose name stays furthest from them. */
  function labelSpot(k, r, anchors, tw, th, free, taken, ok) {
    var best = null, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].forEach(function (c, i) {
      var sx = cx > c[0] ? 1 : -1, sy = cy > c[1] ? 1 : -1, x0 = Math.min(c[0], c[0] + sx * tw), x1 = Math.max(c[0], c[0] + sx * tw);
      var y0 = Math.min(c[1], c[1] + sy * th), y1 = Math.max(c[1], c[1] + sy * th);
      var d = anchors.reduce(function (m, a) { return Math.min(m, Math.hypot(Math.max(x0 - a[0], 0, a[0] - x1), Math.max(y0 - a[1], 0, a[1] - y1))); }, 1e9);
      var pref = LK.flat ? [0, 3, 1, 2][i] : -P(k, c[0], c[1], 0)[2];
      if (taken.some(function (q) { return !ok(c, q); })) d = Math.min(d, 0) - 1;   // another room's name is there already
      if (d > free && (!best || !best.ok || pref < best.pref)) best = { ok: true, pref: pref, c: c };
      else if (!best || (!best.ok && d > best.d)) best = { d: d, pref: pref, c: c };
    });
    return best.c;
  }

  /**
   * Draws the flat. g: {w, h, rooms, walls, windows, places}. o: {
   *   view {a, tilt}, vb [x, y, w, h] (default: fits), focus (key), state(p) → {on, color, b, off, busy, at, name} | null,
   *   box [w, h] (CSS px of the box), pin (pin radius in px), font (room names in px), hit(p, st, at, svg, r), skip(p),
   *   tint [r, g, b], lite, labels (default true), ring, trail [[x, y], …], room (a room id to light up),
   *   ambient (the screensaver: what is off stays small and quiet), look, devices, id,
   *   only(p) (v49, a page's plan: only these devices; furniture of the rest – the shelf, a TV – stays as a faint backdrop),
   *   lowFront (v49: the walls towards us lower, so what stands at them shows) }
   */
  function render(g, o) {
    style();
    if (o.look) look(o.look);
    if (o.devices) devices(o.devices);
    LOWF = !!o.lowFront;
    var only = o.only || null, ghost = function (p) { return !!only && !only(p); }, BACKDROP = { shelf: 1, tv: 1 };   // v49: a page's own devices
    var view = o.view || { a: VIEW_A, tilt: 54 }, focus = o.focus || null, state = o.state, k = cam(g, view);
    var vb = o.vb || wantVB(g, view, focus, o.ring), pre = o.id || 'p3', real = DEV === 'echt';
    var S = o.box && o.box[0] && o.box[1] ? Math.min(o.box[0] / vb[2], o.box[1] / vb[3]) : 560 / vb[2], u = 1 / S;
    // small boxes (the Start card, the screensaver: ~360 × 210 CSS px on the 960 × 540 TV) shrink the devices' least sizes and the pins
    var bmin = o.box && o.box[0] && o.box[1] ? Math.min(o.box[0], o.box[1]) : 520, fit = Math.max(.4, Math.min(1, bmin / 520)), pfit = Math.max(.6, Math.min(1, bmin / 420));
    var R = (o.pin || 17) * pfit * u, fs = (o.font || 11) * u;
    var svg = sv('svg', { viewBox: vb.map(f1).join(' '), class: 'p3 hplan p3-' + LOOK + ' p3-' + DEV + (o.lite ? ' lite' : ''), preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': o.hit ? 'false' : 'true' });
    var defs = sv('defs', {}, svg);
    var tint = o.tint ? o.tint.join(',') : null;
    var A = k.c, B = k.ct * k.s, C = -k.s, D = k.ct * k.c;
    var mtx = function (z) { return 'matrix(' + [A, B, C, D, -(A * k.cx + C * k.cy), -(B * k.cx + D * k.cy) - (z || 0) * k.st].map(function (v) { return v.toFixed(4); }).join(' ') + ')'; };
    var fb = flatBox(g), n = 0;
    var sts = {}, fr = focus && g.places.filter(function (x) { return x.key === focus; })[0];
    g.places.forEach(function (p) { sts[p.key] = state(p); });
    var hl = fr ? fr.room : o.room || null;                                 // the room that is lit up (and whose stack opens)
    var grad = function (c, a0) {
      var id = pre + 'g' + (n++), gr = sv('radialGradient', { id: id }, defs);
      sv('stop', { offset: 0, 'stop-color': c, 'stop-opacity': a0 }, gr); sv('stop', { offset: 1, 'stop-color': c, 'stop-opacity': 0 }, gr);
      return 'url(#' + id + ')';
    };

    if (o.ring) {                                                           // the screensaver's rings, on the floor
      var rg = sv('g', { transform: mtx(0) }, svg), rc = ringOf(g);
      sv('circle', { cx: rc[0], cy: rc[1], r: rc[2] * .94, class: 'pring1' }, rg);
      sv('circle', { cx: rc[0], cy: rc[1], r: rc[2], class: 'pring2' }, rg);
    }
    if (!LK.flat) {                                                         // the glass slab's edge
      var cs = [[fb[0], fb[1]], [fb[2], fb[1]], [fb[2], fb[3]], [fb[0], fb[3]]];
      for (var i = 0; i < 4; i++) {
        var p0 = cs[i], q0 = cs[(i + 1) % 4], a0 = P(k, p0[0], p0[1], 0), b0 = P(k, q0[0], q0[1], 0);
        if ((a0[2] + b0[2]) / 2 < 0) continue;
        var sq = pts([a0, b0, P(k, q0[0], q0[1], -LK.slab), P(k, p0[0], p0[1], -LK.slab)]);
        if (LK.solid) { var lt = ((q0[0] - p0[0]) * k.c - (q0[1] - p0[1]) * k.s) > 0; sv('polygon', { points: sq, fill: lt ? '#15171d' : '#0c0d11', stroke: lt ? '#15171d' : '#0c0d11', 'stroke-width': .6 }, svg); continue; }
        sv('polygon', { points: sq, fill: tint ? 'rgba(' + tint + ',.16)' : 'rgba(150,180,255,.12)', stroke: 'rgba(255,255,255,.18)', 'stroke-width': 1 }, svg);
      }
    }
    var floor = sv('g', { transform: mtx(0) }, svg);
    var gap = LK.tiles ? 7 : 0, rad = LK.tiles ? 26 : 0;
    g.rooms.forEach(function (r) {
      var cp = sv('clipPath', { id: pre + 'c-' + r.id }, defs), on = hl === r.id;
      sv('rect', { x: r.x + gap, y: r.y + gap, width: r.w - 2 * gap, height: r.h - 2 * gap, rx: rad }, cp);
      var f = sv('rect', { x: r.x + gap, y: r.y + gap, width: r.w - 2 * gap, height: r.h - 2 * gap, rx: rad, class: 'pfl' + (on ? ' foc' : '') }, floor);
      if (LK.tiles) { f.setAttribute('style', 'fill:rgba(' + (tint || HUE[r.id] || '140,160,220') + ',' + (on ? .3 : .17) + ')'); f.setAttribute('stroke', 'rgba(255,255,255,.1)'); }
      else if (LK.solid) f.setAttribute('style', 'fill:' + (on ? '#20242f' : '#1a1c24'));
      else if (tint) f.setAttribute('style', 'fill:rgba(' + tint + ',' + (on ? .16 : .08) + ')');
      else if (!LK.flat) f.setAttribute('style', 'fill:rgba(150,180,255,' + (on ? .14 : .07) + ')');
    });
    if (LK.solid) {                                                         // v43: a fine dashed grid, soft shade along the walls
      var gp = sv('pattern', { id: pre + 'grid', width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, defs);
      sv('path', { d: 'M24 0 L0 0 0 24', fill: 'none', stroke: tint ? 'rgb(' + tint + ')' : '#5b6fa8', 'stroke-width': .6, 'stroke-dasharray': '2 3', opacity: .32 }, gp);
      g.rooms.forEach(function (r) { sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'url(#' + pre + 'grid)' }, floor); });
      if (!o.lite) {
        var aof = sv('filter', { id: pre + 'ao', x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs); sv('feGaussianBlur', { stdDeviation: 9 }, aof);
        var aoc = sv('clipPath', { id: pre + 'aoc' }, defs);                 // v52: the shade stays on the floors – no dark halo outside the walls
        g.rooms.forEach(function (r) { sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h }, aoc); });
        var aog = sv('g', { filter: 'url(#' + pre + 'ao)', opacity: .3 }, sv('g', { 'clip-path': 'url(#' + pre + 'aoc)' }, floor));
        g.walls.forEach(function (w) { sv('line', { x1: w[0], y1: w[1], x2: w[2], y2: w[3], stroke: '#000', 'stroke-width': 40, 'vector-effect': 'none' }, aog); });
      }
    }
    if (o.room && !focus) g.rooms.forEach(function (r) {                   // v43: the chosen room (Wohnung page): lit, outlined; the rest a little darker
      if (r.id === o.room) {
        if (!o.lite && LK.solid) sv('rect', { x: r.x + 14, y: r.y + 14, width: r.w - 28, height: r.h - 28, rx: 12, class: 'pselg', 'stroke-width': 26, 'vector-effect': 'none', filter: 'url(#' + pre + 'ao)' }, floor);   // a soft glow round it
        sv('rect', { x: r.x + 16, y: r.y + 16, width: r.w - 32, height: r.h - 32, rx: 10, class: 'psel' }, floor);
      }
      else sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'pdim' }, floor);
    });
    if (LK.tiles) doors(g).forEach(function (d) { sv('rect', { x: d[0], y: d[1], width: d[2], height: d[3], style: 'fill:rgba(' + (tint || '150,170,220') + ',.14)' }, floor); });
    // the light of what is on, on its room's floor
    g.places.forEach(function (p) {
      var st = sts[p.key];
      if (p.mode !== 'licht' || !st || !st.on || ghost(p)) return;          // v49: not another page's light
      var id = pre + 'g' + (n++), pos = p.shelf ? (p.rise ? [p.rise.at[0] + (p.rise.at[0] < (p.shelf.box[0] + p.shelf.box[2]) / 2 ? -30 : 30), p.rise.at[1] + 40] : posOf(p, st)) : posOf(p, st), kk = .35 + .65 * ((st.b == null ? 80 : st.b) / 100);
      var gr = sv('radialGradient', { id: id }, defs);
      sv('stop', { offset: 0, 'stop-color': st.color, 'stop-opacity': (.55 * kk).toFixed(2) }, gr);
      sv('stop', { offset: .5, 'stop-color': st.color, 'stop-opacity': (.16 * kk).toFixed(2) }, gr);
      sv('stop', { offset: 1, 'stop-color': st.color, 'stop-opacity': 0 }, gr);
      sv('circle', { cx: pos[0], cy: pos[1], r: p.kind === 'bulb' ? 360 : p.shelf ? 130 : o.calm ? (p.kind === 'ambi' ? 200 : 170) : 250, fill: 'url(#' + id + ')', 'clip-path': 'url(#' + pre + 'c-' + p.room + ')' }, floor);
    });
    var tdir = null;
    if (o.trail && o.trail.length > 1) {
      sv('polyline', { points: pts(o.trail.map(function (q) { return [Math.max(0, Math.min(g.w, q[0])), Math.max(0, Math.min(g.h, q[1]))]; })), class: 'ptrail' }, floor);
      var t1 = o.trail[o.trail.length - 1], t0 = o.trail[o.trail.length - 2], tl = Math.hypot(t1[0] - t0[0], t1[1] - t0[1]);
      if (tl > .1) tdir = [(t1[0] - t0[0]) / tl, (t1[1] - t0[1]) / tl];      // which way the robot is heading
    }
    if (LK.flat && !LK.tiles) {                                             // walls: one clean line each, windows in light blue
      var ww = sv('g', {}, floor);
      g.walls.forEach(function (w) {
        var outer = w[0] === w[2] ? (w[0] <= fb[0] || w[0] >= fb[2]) : (w[1] <= fb[1] || w[1] >= fb[3]);
        sv('line', { x1: w[0], y1: w[1], x2: w[2], y2: w[3], class: 'pw', 'stroke-width': outer ? 3 : 2 }, ww);
      });
      (g.windows || []).forEach(function (ow) {
        var w = g.walls[ow[0]]; if (!w) return;
        var vert = w[0] === w[2], s0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
        var x1 = vert ? w[0] : s0 + ow[1], y1 = vert ? s0 + ow[1] : w[1], x2 = vert ? w[0] : s0 + ow[2], y2 = vert ? s0 + ow[2] : w[1];
        sv('line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: '#0f1424', 'stroke-width': 3.4 }, ww);
        sv('line', { x1: x1, y1: y1, x2: x2, y2: y2, class: 'pwin', 'stroke-width': 2.4 }, ww);
      });
    }

    // ---------------------------------------------------------------- which devices get a pin, which are drawn as themselves
    var devs = [], byKey = {};
    g.places.forEach(function (p) {
      var st = sts[p.key], gh = ghost(p);
      if (!st || (o.skip && o.skip(p))) return;
      if (gh && (!o.calm || !BACKDROP[p.kind])) return;                    // v49: another page's device – left out …
      if (gh) st = { on: false, color: st.color, name: st.name };          //   … or its furniture, dark and faint
      var at = posOf(p, st), inside = st.at && g.rooms.filter(function (x) { return at[0] >= x.x && at[0] <= x.x + x.w && at[1] >= x.y && at[1] <= x.y + x.h; })[0];
      var r = inside || roomOf(g, p.room) || { x: fb[0], y: fb[1], w: fb[2] - fb[0], h: fb[3] - fb[1] };   // the robot: the room it is in now
      var dv = { p: p, st: st, r: r, a: [Math.max(r.x + 4, Math.min(r.x + r.w - 4, at[0])), Math.max(r.y + 4, Math.min(r.y + r.h - 4, at[1]))], members: [], ghost: gh };
      devs.push(dv); byKey[p.key] = dv;
    });
    var nodes = [], objs = [], calm = [];
    devs.forEach(function (dv) {
      var p = dv.p, st = dv.st, line = isLine(p), robotGo = p.kind === 'robot' && st.busy;
      if (o.calm) {                                                       // v42: calm – true scale, light as light
        var th = p.kind === 'ambi' && p.with && byKey[p.with];
        if (th && !th.ghost) { th.glow = dv; return; }
        calm.push(dv); return;
      }
      if (real) {                                                         // Echt: a TV's Ambilight glows round that TV's picture
        var tvh = p.kind === 'ambi' && p.with && byKey[p.with];
        if (tvh) {
          tvh.glow = dv;
          if (p.device && CROP[p.device.art]) objs.push({ p: p, st: dv.st, r: dv.r, a: p.device.at, at: p.device.at, kind: p.device.art, members: [] });
          return;
        }
        objs.push(dv); return;
      }
      if (line || robotGo || p.kind === 'tv') objs.push(dv);              // Symbole: light lines, the TVs and a driving robot stay drawn
      if (line || robotGo) { if (focus === p.key) { dv.rr = R; nodes.push(dv); } return; }
      var host = p.with && byKey[p.with];
      if (host && hl !== p.room) { host.members.push(dv); return; }       // the TV wall: one pin until its room is chosen
      var quiet = o.ambient && !st.on && !st.busy && focus !== p.key;
      dv.small = quiet ? 'dot' : p.minor ? 'minor' : '';
      dv.rr = quiet ? R * .32 : p.minor ? R * .62 : R;
      nodes.push(dv);
    });
    var fixed = [], labels = [];
    if (o.labels !== false && o.calm) g.rooms.forEach(function (r) {    // v52: calm – the name stands on the room's floor, in its middle (as the screensaver's temperatures)
      var cp = P(k, r.x + r.w / 2, r.y + r.h / 2, 0), w2 = r.name.length * fs * NAME * .82;
      labels.push({ r: r, x: cp[0], y: cp[1], anchor: 'middle', box: { x0: cp[0] - w2 / 2, x1: cp[0] + w2 / 2, y: cp[1] } });
    });
    if (o.labels !== false && !o.calm) g.rooms.forEach(function (r) {
      var anc = devs.filter(function (dv) { return dv.r === r; }).map(function (dv) { return dv.a; });
      var spot = function (c2) {
        var sc = P(k, c2[0], c2[1], 0), cc = P(k, r.x + r.w / 2, r.y + r.h / 2, 0), sx = cc[0] > sc[0] ? 1 : -1, sy = cc[1] > sc[1] ? 1 : -1;
        var off = 14 * u + gap * .7, tx = sc[0] + sx * off, ty = sc[1] + sy * off + (sy > 0 ? fs * NAME * .8 : 0), w = r.name.length * fs * NAME * .82;
        return { x0: sx > 0 ? tx : tx - w, x1: sx > 0 ? tx + w : tx, y: ty, sx: sx, tx: tx };
      };
      var clear = function (c2, q) { var s2 = spot(c2); return s2.x1 < q.x0 - fs || s2.x0 > q.x1 + fs || Math.abs(s2.y - q.y) > fs * 1.6; };
      var c = labelSpot(k, r, anc, r.name.length * fs * NAME * .82 + 30 * u, fs * NAME * 2, real ? 40 * u : R * 1.6, labels.map(function (l) { return l.box; }), clear);
      var s1 = spot(c), tx = s1.tx, ty = s1.y, sx = s1.sx;
      labels.push({ r: r, x: tx, y: ty, anchor: sx > 0 ? 'start' : 'end', box: s1 });
      for (var q = 0; q < r.name.length; q += 2) fixed.push([tx + sx * (q + 1) * fs * .82, ty - fs * .35, fs * .9]);   // pins keep off the name
      if (o.temps && o.temps[r.id]) fixed.push([tx + sx * fs * 1.6, ty + fs * NAME * 1, fs * .8]);   // … and off its temperature
    });
    spread(k, nodes, fixed, R);

    var items = [], hits = [], tag = null;
    objs.forEach(function (dv) {
      var c = dv.at || posOf(dv.p, dv.st);
      items.push({ d: P(k, c[0], c[1], 0)[2] - .5 - ((dv.kind || dv.p.kind) === 'tv' && real ? 40 : 0), obj: dv });   // a TV behind its soundbar
    });
    calm.forEach(function (dv) { items.push({ d: calmDepth(g, k, dv), calm: dv }); });
    nodes.forEach(function (nd) {
      var b = P(k, nd.a[0], nd.a[1], 0), q = P(k, nd.q[0], nd.q[1], 0);
      items.push({ d: b[2], nd: nd, base: b, pinBase: q, head: [q[0], q[1] - lift() * k.st] });
    });
    if (LK.solid) wallsSolid(g, k, svg, items, tint); else if (!LK.flat) walls3d(g, k, svg, items, tint);
    items.sort(function (m, n2) { return m.d - n2.d; });
    var ctx = { fb: fb, sts: sts, fit: fit, k: k, u: u, R: R, mtx: mtx, grad: grad, lite: !!o.lite, focus: focus, real: real, pre: pre, defs: defs, trailDir: tdir, quiet: !!o.ambient, extraHits: [], page: !!only };
    items.forEach(function (it) {
      if (it.wall) { it.wall(); return; }
      if (it.calm && it.calm.ghost) { drawCalm(g, sv('g', { class: 'pghost', opacity: .34 }, svg), ctx, it.calm); return; }   // v49: backdrop – no pin, no chip
      if (it.calm) { var hc = drawCalm(g, svg, ctx, it.calm); if (hc) { hits = hits.concat(hc); if (o.chips !== false) chipOf(ctx, it.calm, hc[0]); } return; }
      if (it.obj) {
        var h = drawObject(svg, ctx, it.obj);
        if (h && real) hits.push({ p: it.obj.p, st: it.obj.st, at: h.at, r: h.r });
        if (h && focus === it.obj.p.key && real) tag = { at: h.top, name: it.obj.st.name || it.obj.p.label };
        return;
      }
      hits.push(drawPin(svg, ctx, it));
    });
    (ctx.late || []).forEach(function (f) { f(svg); });                 // v44: light that shows over the walls (the air purifier)
    drawChips(svg, ctx);
    labels.forEach(function (lb) {                                          // room names last: never hidden under a device
      var lit = g.places.some(function (p) { var s2 = p.room === lb.r.id && p.mode === 'licht' && sts[p.key]; return s2 && s2.on; });
      var t = sv('text', { x: f1(lb.x), y: f1(lb.y), class: 'pname' + (lit ? ' lit' : '') + (hl === lb.r.id ? ' sel' : ''), 'text-anchor': lb.anchor, 'font-size': f1(fs * NAME), 'letter-spacing': f1(fs * NAME * .16) }, svg);
      t.textContent = lb.r.name.toUpperCase();
      var t0 = o.temps && o.temps[lb.r.id];                                 // v45: its temperature, quiet, under the name
      if (t0 && t0.temp != null) tempLabel(svg, t0, lb.x, lb.y + fs * NAME * 1.18, fs * NAME * .85, lb.anchor);   // v46.1: smaller than the name (owner: too big)
    });
    if (o.labels === false && o.temps) g.rooms.forEach(function (r) {       // v45: no names (the screensaver): just the temperatures, in the rooms
      var t0 = o.temps[r.id];
      if (!t0 || t0.temp == null) return;
      var cp = P(k, r.x + r.w / 2, r.y + r.h / 2, 0);
      tempLabel(svg, t0, cp[0], cp[1] + fs * .3, fs * .78, 'middle');   // v46.1: smaller
    });
    if (tag) {                                                              // Echt: the chosen device's name above it
      var tf = fs * 1.15, tw = tag.name.length * tf * .56 + tf * 1.6, th = tf * 2, tx = tag.at[0], ty = tag.at[1] - th * .75 - 6 * u;
      var tg = sv('g', { class: 'ltag', transform: 'translate(' + f1(tx) + ' ' + f1(ty) + ')' }, svg);
      sv('rect', { x: f1(-tw / 2), y: f1(-th / 2), width: f1(tw), height: f1(th), rx: f1(th / 2) }, tg);
      var tt = sv('text', { y: f1(tf * .36), 'text-anchor': 'middle', 'font-size': f1(tf) }, tg); tt.textContent = tag.name;
    }
    hits = hits.concat(ctx.extraHits);
    if (o.roomHit) g.rooms.forEach(function (r) {                           // v42: a room to tap (the phone: tap a room, see its wall)
      var e = sv('polygon', { points: pts([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(function (q) { return P(k, q[0], q[1], 0); })), class: 'hroom' }, svg);
      o.roomHit(r, e);
    });
    if (o.hit) hits.forEach(function (h) { o.hit(h.p, h.st, h.at, svg, h.r); });
    return svg;
  }

  /** A pin: round, the device's icon; on: its colour (lights: a ring showing the brightness), busy: a turning ring. */
  function drawPin(svg, x, it) {
    var nd = it.nd, st = nd.st, p = nd.p, foc = x.focus === p.key, c = st.color || '#9cc0ff', on = !!st.on, R = nd.rr, u = x.u, k = x.k;
    var lead = Math.hypot(it.base[0] - it.pinBase[0], it.base[1] - it.pinBase[1]);
    if (!LK.flat) {
      if (lead > R * .3) sv('line', { x1: f1(it.base[0]), y1: f1(it.base[1]), x2: f1(it.pinBase[0]), y2: f1(it.pinBase[1]), class: 'plead' + (on ? ' on' : ''), style: '--c:' + c }, svg);
      sv('ellipse', { cx: f1(it.pinBase[0]), cy: f1(it.pinBase[1]), rx: f1(R * .32), ry: f1(R * .32 * k.ct), class: 'pfoot' + (on ? ' on' : ''), style: '--c:' + c }, svg);
      sv('line', { x1: f1(it.pinBase[0]), y1: f1(it.pinBase[1]), x2: f1(it.head[0]), y2: f1(it.head[1] + R), class: 'pstem' + (on ? ' on' : ''), style: '--c:' + c }, svg);
    } else if (lead > R * .6) {
      var ux = (it.pinBase[0] - it.base[0]) / lead, uy = (it.pinBase[1] - it.base[1]) / lead;
      sv('line', { x1: f1(it.base[0]), y1: f1(it.base[1]), x2: f1(it.pinBase[0] - ux * R), y2: f1(it.pinBase[1] - uy * R), class: 'plead' + (on ? ' on' : ''), style: '--c:' + c }, svg);
      sv('circle', { cx: f1(it.base[0]), cy: f1(it.base[1]), r: f1(2.6 * u), class: 'panc' + (on ? ' on' : ''), style: '--c:' + c }, svg);
    }
    var m = sv('g', { class: 'pin' + (on ? ' on' : '') + (st.off ? ' gone' : '') + (nd.small === 'dot' ? ' dot' : '') + (x.focus && !foc ? ' dim' : ''), transform: 'translate(' + f1(it.head[0]) + ' ' + f1(it.head[1]) + ')', style: '--c:' + c }, svg);
    if (nd.small === 'dot') { sv('circle', { r: f1(R), class: 'bg' }, m); return { p: p, st: st, at: it.head, r: x.R * .6 }; }
    if (on && !x.lite) sv('circle', { r: f1(R * 2.1), fill: x.grad(c, .5) }, m);
    if (st.busy) sv('circle', { r: f1(R * 1.42), class: 'busy' }, m);
    sv('circle', { r: f1(R), class: 'pbg' }, m);                         // v41.1: the device's own picture in the pin
    var pk = p.device && CROP[p.device.art] ? p.device.art : p.kind, cr = CROP[pk] || [0, 0, 200, 120], sz = R * 1.5, pw = cr[2] >= cr[3] ? sz : sz * cr[2] / cr[3], ph = cr[2] >= cr[3] ? sz * cr[3] / cr[2] : sz;
    artEl(m, pk, { color: c, on: on, go: st.busy }, -pw / 2, -ph / 2, pw, ph);
    if (p.mode === 'licht' && on && st.b != null) arc(m, R * 1.2, st.b, 2 * u);
    if (p.kind === 'sonos' && on) eq(m, R * .95, -R * .95, R * .5, c, u);
    nd.members.forEach(function (mb, i) {                                    // the stack: a dot for each device in it
      var ang = (-62 + i * 34) * Math.PI / 180;
      sv('circle', { cx: f1(Math.cos(ang) * R * 1.05), cy: f1(Math.sin(ang) * R * 1.05), r: f1(R * .27), class: 'sat', fill: mb.st.on ? (mb.st.color || '#9cc0ff') : 'rgba(205,214,235,.75)' }, m);
    });
    if (foc) sv('circle', { r: f1(R * 1.36), class: 'ring' }, m);
    return { p: p, st: st, at: it.head, r: R };
  }

  /** The brightness, as an arc round a light (from the top, clockwise). */
  function arc(par, r, b, w) {
    var cf = 2 * Math.PI * r, v = Math.max(3, Math.min(100, b));
    sv('circle', { r: f1(r), class: 'parc', 'stroke-width': f1(w), 'stroke-dasharray': f1(cf * v / 100) + ' ' + f1(cf), transform: 'rotate(-90)' }, par);
  }
  /** Music playing: three little bars on a dark chip. */
  function eq(par, x, y, h, c, u) {
    var g = sv('g', { class: 'eq', transform: 'translate(' + f1(x) + ' ' + f1(y) + ')', style: '--c:' + c }, par), bw = h * .26, pad = 3 * u;
    sv('rect', { x: f1(-bw * 2.2 - pad), y: f1(-h - pad), width: f1(bw * 4.4 + 2 * pad), height: f1(h + 2 * pad), rx: f1(pad + bw / 2), fill: '#141828' }, g);
    [0, 1, 2].forEach(function (i) { sv('rect', { class: 'b', x: f1(-bw * 2.2 + i * bw * 1.7), y: f1(-h), width: f1(bw), height: f1(h), rx: f1(bw / 2), style: 'animation-delay:' + (-i * .27).toFixed(2) + 's' }, g); });
  }

  /** Grows a box [x0, y0, x1, y1] round its middle to at least min (plan units) each way. */
  function grow(b, min) {
    var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, w = Math.max(b[2] - b[0], min), h = Math.max(b[3] - b[1], min);
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  }
  /** A block: its sides (3D only, those that face us) and a rounded top at z1. Returns the top. */
  function block(par, x, b, z0, z1, f) {
    var k = x.k;
    if (!LK.flat && z1 > z0) [[0, -1, [b[0], b[1]], [b[2], b[1]]], [0, 1, [b[2], b[3]], [b[0], b[3]]], [-1, 0, [b[0], b[3]], [b[0], b[1]]], [1, 0, [b[2], b[1]], [b[2], b[3]]]].forEach(function (s) {
      var mx = (s[2][0] + s[3][0]) / 2, my = (s[2][1] + s[3][1]) / 2;
      if (P(k, mx + s[0], my + s[1], 0)[2] <= P(k, mx, my, 0)[2]) return;
      sv('polygon', { points: pts([P(k, s[2][0], s[2][1], z0), P(k, s[3][0], s[3][1], z0), P(k, s[3][0], s[3][1], z1), P(k, s[2][0], s[2][1], z1)]), fill: f.side, class: 'oedge' }, par);
    });
    var tg = sv('g', { transform: x.mtx(z1) }, par);
    return sv('rect', { x: f1(b[0]), y: f1(b[1]), width: f1(b[2] - b[0]), height: f1(b[3] - b[1]), rx: f1(Math.min(f.rx || 0, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2)), fill: f.top, class: 'oedge' }, tg);
  }

  /** A device drawn as itself, where it is. Returns where to tap it: {at, r, top}. */
  function drawObject(svg, x, dv) {
    var p = dv.p, st = dv.st, k = x.k, u = x.u, R = x.R, c = st.color || '#9cc0ff', on = !!st.on, foc = x.focus === p.key, d = p.draw || {};
    var quiet = !x.real && !isLine(p) && p.kind !== 'robot';               // Symbole: the TVs only as quiet furniture
    var g = sv('g', { class: 'obj k-' + p.kind + (st.off ? ' gone' : '') + (x.focus && !foc && x.real ? ' dim' : ''), style: '--c:' + c }, svg);
    if (quiet) g.setAttribute('opacity', '.7');
    var z = function (zz) { return LK.flat ? 0 : zz; }, minB = 12 * u, minT = 6 * u;
    var top = function (b, zz) { return P(k, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, z(zz)); };
    var hitOf = function (b, zz) { var t = top(b, zz); return { at: t, top: t, r: Math.max(R * .8, Math.min(R * 2.2, Math.hypot(b[2] - b[0], b[3] - b[1]) / 2)) }; };
    var focus = function (el) { if (foc && el) el.setAttribute('class', 'ofoc'); };
    if (x.real && dv.kind && CROP[dv.kind]) return sprite(svg, x, dv, g);  // a device of its own (the sync box)
    if (isLine(p)) {                                                        // light along a wall: a glowing line in its colour
      var zz = { ambi: 72, rope: 36, strip: 30 }[p.kind] || 30, lg = sv('g', { transform: x.mtx(z(zz)) }, g), path = pts(d.line);
      var line = function (a) { a.points = path; a.fill = 'none'; a['stroke-linecap'] = 'round'; a['stroke-linejoin'] = 'round'; return sv('polyline', a, lg); };
      if (foc) line({ stroke: '#fff', 'stroke-width': 11, opacity: .9 });
      if (on) {
        var kk = .45 + .55 * ((st.b == null ? 80 : st.b) / 100);
        if (!x.lite) line({ stroke: c, 'stroke-width': 14, opacity: (.28 * kk).toFixed(2) });
        line({ stroke: c, 'stroke-width': 5, opacity: kk.toFixed(2) });
        line({ stroke: '#fff', 'stroke-width': 1.4, opacity: .85 });
      } else line({ stroke: st.off ? 'rgba(255,255,255,.3)' : 'rgba(255,255,255,.55)', 'stroke-width': 3, 'stroke-dasharray': st.off ? '2 5' : '1 4' });
      var mm = mid(d.line), t2 = P(k, mm[0], mm[1], z(zz));
      return { at: t2, top: t2, r: R * 1.1 };
    }
    if (x.real && CROP[p.kind] && SIZE[p.kind]) return sprite(svg, x, dv, g);
    var b;
    if (p.kind === 'tv') {                                                  // a thin screen on the wall; on: the picture glows
      b = grow(d.box || [p.x - 60, p.y - 3, p.x + 60, p.y + 3], minT); if (b[2] - b[0] < minB * 2) b = grow(b, minB * 2);
      var scr = '#0c0e15';
      if (on) {
        scr = 'url(#' + x.pre + 'scr)';
        if (!x.defs.querySelector('#' + x.pre + 'scr')) {
          var lgd = sv('linearGradient', { id: x.pre + 'scr', x1: 0, y1: 0, x2: 1, y2: 1 }, x.defs);
          sv('stop', { offset: 0, 'stop-color': '#8db4ff' }, lgd); sv('stop', { offset: .55, 'stop-color': '#5a46d6' }, lgd); sv('stop', { offset: 1, 'stop-color': '#23307a' }, lgd);
        }
        if (!x.lite && x.real) { var gc = P(k, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 0); sv('ellipse', { cx: f1(gc[0]), cy: f1(gc[1]), rx: f1((b[2] - b[0]) * .62), ry: f1((b[2] - b[0]) * .3 * Math.max(k.ct, .5)), fill: x.grad('#7f9cff', .3) }, g); }
      }
      var t = block(g, x, b, z(22), z(68), { top: LK.flat ? scr : '#2a2e39', side: scr, rx: 2 });
      focus(t);
      return hitOf(b, 45);
    }
    if (p.kind === 'soundbar' || p.kind === 'rear' || p.kind === 'sonos' || p.kind === 'xbox') {
      var Z = { soundbar: [7, 16], rear: [0, 42], sonos: [0, 10], xbox: [0, 8] }[p.kind];
      b = d.box || [p.x - 15, p.y - 6, p.x + 15, p.y + 6];
      b = grow(b, p.kind === 'soundbar' ? minT : minB * (p.kind === 'rear' ? .8 : 1));
      if (p.kind === 'soundbar' && b[2] - b[0] < minB * 1.6) b = grow(b, minB * 1.6);
      var white = p.kind === 'xbox';
      if (white && on && !x.lite) { var xc = top(b, 0); sv('circle', { cx: f1(xc[0]), cy: f1(xc[1]), r: f1(Math.max(40, 16 * u)), fill: x.grad(c, .45) }, g); }
      var tt = block(g, x, b, z(Z[0]), z(Z[1]), { top: white ? '#eef1f5' : p.kind === 'sonos' ? (on ? '#3b4a6e' : '#2c303b') : '#2f333e', side: white ? '#c9ced8' : '#191c24', rx: p.kind === 'sonos' ? 99 : 3 });
      var tg = tt.parentNode, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, sm = Math.min(b[2] - b[0], b[3] - b[1]);
      if (white) {                                                           // the big round vent on top, the light at the front
        sv('circle', { cx: f1(cx + (b[2] - b[0]) * .12), cy: f1(cy), r: f1(sm * .32), fill: '#15161a' }, tg);
        sv('circle', { cx: f1(b[0] + sm * .2), cy: f1(cy), r: f1(Math.max(sm * .09, 1.6 * u)), fill: on ? '#ffffff' : '#9aa0aa' }, tg);
      } else if (p.kind === 'rear') sv('circle', { cx: f1(cx), cy: f1(cy), r: f1(sm * .3), fill: '#15171d', stroke: 'rgba(255,255,255,.3)', 'stroke-width': 1 }, tg);
      else if (p.kind === 'soundbar') sv('circle', { cx: f1(b[2] - sm * .9), cy: f1(cy), r: f1(Math.max(sm * .22, 1.5 * u)), fill: on ? '#86e3a4' : '#5b606b' }, tg);
      focus(tt);
      if (p.kind === 'sonos' && on) {                                        // playing: sound goes out
        var sc2 = top(b, Z[1]);
        [1, 2].forEach(function (w) { sv('circle', { cx: f1(sc2[0]), cy: f1(sc2[1]), r: f1(Math.max(sm, minB) * 1.2), class: 'wave' + (w === 2 ? ' w2' : '') }, g); });
      }
      return hitOf(b, Z[1]);
    }
    if (p.kind === 'robot') {                                                // a disc of its real size, its round laser tower on top
      var at = posOf(p, st), rr = Math.max(30, 8 * u), tr = x.trailDir || [0, -1], rg = sv('g', { transform: x.mtx(z(9)) }, g);
      if (!LK.flat) { var sg = sv('g', { transform: x.mtx(0) }, g); g.insertBefore(sg, rg); sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(rr), fill: '#9aa2b1' }, sg); }
      if (st.busy) sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(rr * 1.45), class: 'busy' }, rg);
      focus(sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(rr), fill: st.busy ? '#e8fbf4' : '#e3e7ee', class: 'oedge' }, rg));
      sv('circle', { cx: f1(at[0] + tr[0] * rr * .32), cy: f1(at[1] + tr[1] * rr * .32), r: f1(rr * .3), fill: '#2a2e38' }, rg);
      if (st.busy) sv('circle', { cx: f1(at[0] - tr[0] * rr * .45), cy: f1(at[1] - tr[1] * rr * .45), r: f1(rr * .12), fill: c }, rg);
      var rt = P(k, at[0], at[1], z(9));
      return { at: rt, top: [rt[0], rt[1] - rr * k.ct], r: Math.max(R, rr) };
    }
    // a lamp (bulb): seen from above, a round shade; on: its colour and a ring for the brightness
    var lz = LK.flat ? 0 : LK.wallH, sr = Math.max(22, 11 * u), h3 = P(k, p.x, p.y, lz);
    if (!LK.flat) { var f0 = P(k, p.x, p.y, 0); sv('line', { x1: f1(f0[0]), y1: f1(f0[1]), x2: f1(h3[0]), y2: f1(h3[1]), class: 'pstem' + (on ? ' on' : '') }, g); }
    var lgp = sv('g', { transform: 'translate(' + f1(h3[0]) + ' ' + f1(h3[1]) + ')' }, g);
    if (on && !x.lite) sv('circle', { r: f1(sr * 2.6), fill: x.grad(c, .55) }, lgp);
    focus(sv('circle', { r: f1(sr), fill: on ? c : 'rgba(255,255,255,.08)', stroke: on ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.5)', 'stroke-width': 1.2, 'stroke-dasharray': st.off ? '3 3' : 'none' }, lgp));
    sv('circle', { r: f1(sr * .42), fill: on ? '#fff' : 'rgba(255,255,255,.35)', opacity: on ? .9 : 1 }, lgp);
    if (on && st.b != null) arc(lgp, sr * 1.3, st.b, 2.2 * u);
    return { at: h3, top: [h3[0], h3[1] - sr], r: Math.max(R * .9, sr * 1.4) };
  }

  /** Echt: the device's picture where it is – standing on the floor (3D) or lying in its room (flat), about its real size
   * (at least MINPX on screen). Its light on the floor when on; a TV with an Ambilight glows round its edges. */
  function sprite(svg, x, dv, g) {
    var p = dv.p, st = dv.st, k = x.k, u = x.u, R = x.R, kind = dv.kind || p.kind, cr = CROP[kind], c = st.color || '#9cc0ff', on = !!st.on, foc = x.focus === p.key;
    var real = kind === 'tv' && p.draw && p.draw.box ? (p.draw.box[2] - p.draw.box[0]) * .6 : SIZE[kind];   // the TVs: 85" and 55", a bit smaller than life
    var w = Math.max(real, MINPX[kind] * x.fit * u), h = w * cr[3] / cr[2], r = dv.r, at = dv.at || posOf(p, st), side = Math.abs(k.s) > .5;
    // never cover the room: at most a share of the room's width and height on screen (the TV half, small devices a fifth)
    var rb = bbox([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(function (q) { return P(k, q[0], q[1], 0); }));
    var share = { tv: .5, soundbar: .38, robot: .22, xbox: .2 }[kind] || .16, capW = (rb[2] - rb[0]) * share, capH = (rb[3] - rb[1]) * (kind === 'tv' ? .6 : .4);
    if (w > capW) { w = capW; h = w * cr[3] / cr[2]; }
    if (h > capH) { h = capH; w = h * cr[2] / cr[3]; }
    var back = false;
    if (kind === 'tv' && !LK.flat && p.draw && p.draw.box) {                // a TV facing away from us: its back
      var bb = p.draw.box, horiz = bb[2] - bb[0] > bb[3] - bb[1], rc = [r.x + r.w / 2, r.y + r.h / 2];
      var nx = horiz ? 0 : (rc[0] > at[0] ? 1 : -1), ny = horiz ? (rc[1] > at[1] ? 1 : -1) : 0;
      back = P(k, at[0] + nx, at[1] + ny, 0)[2] < P(k, at[0], at[1], 0)[2];
      if (back) on = false;
    }
    if (x.quiet && !on && !st.busy && !foc) { w *= .8; h *= .8; g.setAttribute('class', g.getAttribute('class') + ' quiet'); }
    var fit = function (v, lo, hi) { return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)); };
    var bx, top, bottom, sx;
    g.setAttribute('class', g.getAttribute('class') + ' sprite');
    if (LK.flat) {                                                          // lying in its room: the picture stays inside the room
      var pw = side ? h : w, ph = side ? w : h;
      var cx = fit(at[0], r.x + pw / 2 + 6, r.x + r.w - pw / 2 - 6), cy = fit(at[1], r.y + ph / 2 + 6, r.y + r.h - ph / 2 - 6), sc = P(k, cx, cy, 0);
      bx = [sc[0] - w / 2, sc[1] - h / 2, w, h]; bottom = [sc[0], sc[1] + h * .42];
    } else {                                                                // standing on the floor where it is, facing us
      var gx = fit(at[0], r.x + 10, r.x + r.w - 10), gy = fit(at[1], r.y + 10, r.y + r.h - 10), b0 = P(k, gx, gy, kind === 'tv' ? 20 : 0);
      bx = [b0[0] - w / 2, b0[1] - h, w, h]; bottom = b0;
      sv('ellipse', { cx: f1(b0[0]), cy: f1(b0[1]), rx: f1(w * .42), ry: f1(w * .42 * k.ct * .5), fill: 'rgba(0,0,0,.3)' }, g);
    }
    top = [bx[0] + w / 2, bx[1]];
    if (on && !x.lite) sv('ellipse', { cx: f1(bottom[0]), cy: f1(bottom[1]), rx: f1(w * .75), ry: f1(w * .75 * (LK.flat ? .7 : k.ct * .6)), fill: x.grad(kind === 'robot' ? '#6ee7b7' : c, .4) }, g);
    var amb = back ? null : dv.glow;                                                      // the Ambilight round this TV
    if (amb && amb.st.on) {
      var pad = Math.max(w * .05, 4 * x.fit * u), kk = .45 + .55 * ((amb.st.b == null ? 80 : amb.st.b) / 100), ac = amb.st.color || '#b48cff';
      if (!x.lite) sv('rect', { x: f1(bx[0] - pad * 2), y: f1(bx[1] - pad * 2), width: f1(w + pad * 4), height: f1(h * .86 + pad * 4), rx: f1(pad * 3), fill: 'none', stroke: ac, 'stroke-width': f1(10 * x.fit), opacity: (.3 * kk).toFixed(2) }, g);
      sv('rect', { x: f1(bx[0] - pad), y: f1(bx[1] - pad), width: f1(w + pad * 2), height: f1(h * .86 + pad * 2), rx: f1(pad * 1.5), fill: 'none', stroke: ac, 'stroke-width': f1(Math.max(1.5, 3 * x.fit)), opacity: kk.toFixed(2) }, g);
    }
    if (st.busy) sv('ellipse', { cx: f1(bottom[0]), cy: f1(bottom[1] - (LK.flat ? h * .2 : 0)), rx: f1(w * .62), ry: f1(w * .62 * (LK.flat ? .9 : k.ct * .6)), class: 'busy' }, g);
    if (foc) sv('rect', { x: f1(bx[0] - 5 * u), y: f1(bx[1] - 5 * u), width: f1(w + 10 * u), height: f1(h + 10 * u), rx: f1(8 * u), class: 'sfoc' }, g);
    artEl(g, kind, { color: c, on: on, go: st.busy, back: back }, bx[0], bx[1], w, h);
    if (kind === 'sonos' && on) [1, 2].forEach(function (i) { sv('circle', { cx: f1(top[0]), cy: f1(bx[1] + h * .45), r: f1(Math.max(w, 14 * x.fit * u) * .9), class: 'wave' + (i === 2 ? ' w2' : '') }, g); });
    if (kind === 'bulb' && on && st.b != null) { var ag = sv('g', { transform: 'translate(' + f1(top[0]) + ' ' + f1(bx[1] + h * .4) + ')' }, g); arc(ag, Math.max(w, h) * .62, st.b, 2.2 * u); }
    var hit = { at: [bx[0] + w / 2, bx[1] + h / 2], top: top, r: Math.max(R * .9, Math.min(R * 2.4, Math.max(w, h) / 2)) };
    if (amb && !amb.p.device) x.extraHits.push({ p: amb.p, st: amb.st, at: [top[0] - w * .3, bx[1] + h * .15], r: Math.max(R * .8, w * .18) });
    return hit;
  }

  // ================================================================== v42: true scale (1 plan unit ≈ 1 cm: doors are 80–90 wide)
  /** Front width × height in cm of each kind (a place's own cm: [w, h] wins – the two TVs differ). */
  /** Plan units per cm, from a TV whose real width is known (the Hisense: 326 units = 189 cm); else 1.72. */
  function upc(g) {
    var tv = g.places.filter(function (p) { return p.cm && p.draw && p.draw.box && p.kind === 'tv'; })[0];
    return tv ? (tv.draw.box[2] - tv.draw.box[0]) / tv.cm[0] : 1.72;
  }
  var CM = { homepod: [10, 8], radiator: [100, 60], shelf: [120, 200], purifier: [24, 38], tv: [123, 71], soundbar: [122, 7], rear: [13, 20], xbox: [15, 28], sonos: [6, 17], robot: [35, 10], bulb: [6, 11], syncbox: [14, 3] };
  function cmOf(p, kind) { return (p.cm && p.cm.length === 2 && kind === p.kind) ? p.cm : CM[kind] || [10, 10]; }
  /** The wall a TV hangs on: {y or x of the wall line, horizontal?, n: the side facing the room (+1/−1)}. */
  function tvWall(g, p) {
    var b = p.draw && p.draw.box, r = roomOf(g, p.room);
    if (!b || !r) return null;
    var horiz = b[2] - b[0] >= b[3] - b[1], c = horiz ? (b[1] + b[3]) / 2 : (b[0] + b[2]) / 2, best = null;
    g.walls.forEach(function (w) {
      if (horiz !== (w[1] === w[3])) return;
      var line = horiz ? w[1] : w[0], d = Math.abs(line - c);
      if (d < 40 && (!best || d < best.d)) best = { d: d, line: line };
    });
    if (!best) return null;
    var rc = horiz ? r.y + r.h / 2 : r.x + r.w / 2;
    return { line: best.line, horiz: horiz, n: rc > best.line ? 1 : -1, mid: horiz ? (b[0] + b[2]) / 2 : (b[1] + b[3]) / 2 };
  }
  function calmDepth(g, k, dv) {
    var p = dv.p;
    if (p.kind === 'tv') {                                                 // a TV on its wall: after the wall pieces it hangs on
      var tw = tvWall(g, p);
      if (tw) {
        var hw = cmOf(p, 'tv')[0] * upc(g) / 2, a = tw.horiz ? [tw.mid - hw, tw.line] : [tw.line, tw.mid - hw], b = tw.horiz ? [tw.mid + hw, tw.line] : [tw.line, tw.mid + hw];
        return Math.max(P(k, a[0], a[1], 0)[2], P(k, b[0], b[1], 0)[2]) + 1;
      }
    }
    if (p.kind === 'radiator') { var rw = radWall(g, p); if (rw) { var fo = rw.line + rw.n * 24; return (rw.horiz ? P(k, rw.mid, fo, 0) : P(k, fo, rw.mid, 0))[2]; } }   // v45: just inside its wall
    if (p.shelf) { var sb = p.shelf.box; return P(k, (sb[0] + sb[2]) / 2, (sb[1] + sb[3]) / 2, 0)[2]; }   // v44.3: the shelf, by its middle
    if (p.inShelf) { var hs = g.places.filter(function (q) { return q.key === p.inShelf.key; })[0]; if (hs && hs.shelf) { var sb2 = hs.shelf.box; return P(k, (sb2[0] + sb2[2]) / 2, (sb2[1] + sb2[3]) / 2, 0)[2] + .5; } }   // just after its shelf
    var c = posOf(p, dv.st);
    return P(k, c[0], c[1], 0)[2];
  }
  /** v44.3: how high the shelf is drawn here – 2 m, but no higher than the wall it stands against (the doll's house cut). */
  function shelfTop(g, k, p) {
    var b = p.shelf.box, full = LK.flat ? 0 : p.shelf.cm[2] * (LK.wallH || 0) / 250;
    return full;                                                            // v44.4: a room divider – it stands free, at its full 2 m
  }

  /** Calm: only what matters at a glance, at its real size. Lights that are on: their pool on the floor (drawn with the
   * floor) and a tiny lamp; strips and rope: thin glowing lines; TVs: thin panels flat on their wall, the backlight round
   * them on the wall; what plays: a small dot that breathes; the robot while it drives: a 35 cm disc. The rest: a faint
   * dot or nothing. Returns where to tap (the phone: a larger, invisible area than the drawing). */
  function drawCalm(g, svg, x, dv) {
    var p = dv.p, st = dv.st, k = x.k, u = x.u, on = !!st.on, c = st.color || '#9cc0ff', at = posOf(p, st), hitR = Math.max(x.R, 10 * u), K = upc(g);
    var foc = x.focus === p.key, gg = sv('g', { class: 'calm k-' + p.kind, style: '--c:' + c }, svg);
    var faint = function (r0) { var q = P(k, at[0], at[1], 0); sv('circle', { cx: f1(q[0]), cy: f1(q[1]), r: f1(r0 * u), fill: 'rgba(255,255,255,.28)' }, gg); return q; };
    if (p.kind === 'strip') {                                              // v43: behind the wardrobe – its light falls on the floor in front
      var sl = p.draw.line, sa = sl[0], sb = sl[sl.length - 1], rm = roomOf(g, p.room), hz = sa[1] === sb[1];
      var inw = rm ? (hz ? (rm.y + rm.h / 2 > sa[1] ? 1 : -1) : (rm.x + rm.w / 2 > sa[0] ? 1 : -1)) : 1, smid = mid(sl);
      var sc0 = hz ? [smid[0], smid[1] + inw * 34] : [smid[0] + inw * 34, smid[1]], slen = Math.hypot(sb[0] - sa[0], sb[1] - sa[1]);
      var fg = sv('g', { transform: x.mtx(0) }, gg);
      if (on) {
        var sk = .45 + .55 * ((st.b == null ? 80 : st.b) / 100);
        if (!x.lite) sv('ellipse', { cx: f1(sc0[0]), cy: f1(sc0[1]), rx: f1(hz ? slen / 2 + 36 : 46), ry: f1(hz ? 46 : slen / 2 + 36), fill: x.grad(c, (.5 * sk).toFixed(2)) }, fg);
        sv('polyline', { points: pts(sl), fill: 'none', stroke: c, 'stroke-width': 1.2, opacity: (.85 * sk).toFixed(2), 'stroke-linecap': 'round' }, sv('g', { transform: x.mtx(3) }, gg));
      } else if (!st.off) sv('polyline', { points: pts(sl), fill: 'none', stroke: 'rgba(255,255,255,.12)', 'stroke-width': 1, 'stroke-dasharray': '1 4' }, fg);
      return [{ p: p, st: st, at: P(k, smid[0], smid[1], 0), r: hitR }];
    }
    if (p.kind === 'radiator') {                                           // v45: a slim panel on its wall, 15 cm over the floor, at true size
      var rw = radWall(g, p);
      if (!rw) return null;
      var vzr = LK.flat ? 0 : (LK.wallH || 0) / 250, rc = p.cm || cmOf(p, 'radiator'), zm = (p.z || 45), z0r = (zm - rc[1] / 2) * vzr, z1r = (zm + rc[1] / 2) * vzr;
      var half = rc[0] * K / 2, face = rw.line + rw.n * ((LK.solid ? 12 : LK.flat ? 0 : 7) + .6), fr = face + rw.n * 9;
      var A3 = function (al, off, z) { return rw.horiz ? P(k, rw.mid + al, off, z) : P(k, off, rw.mid + al, z); };
      var heat = on && !st.off, hc2 = c || HEAT_C, rg = sv('g', {}, gg);
      var looks = (rw.horiz ? P(k, rw.mid, face + rw.n, 0) : P(k, face + rw.n, rw.mid, 0))[2] > (rw.horiz ? P(k, rw.mid, face, 0) : P(k, face, rw.mid, 0))[2];   // its front towards us
      if (LOWF) looks = true;                                               // v50: a page's plan – the near walls are low, so it shows from behind too
      if (heat && !x.lite) {                                                // warm air: on the floor in front, on the wall above
        var fl2 = sv('g', { transform: x.mtx(0) }, rg), fcx = rw.horiz ? rw.mid : face + rw.n * 40, fcy = rw.horiz ? face + rw.n * 40 : rw.mid;
        sv('ellipse', { cx: f1(fcx), cy: f1(fcy), rx: f1(rw.horiz ? half + 30 : 48), ry: f1(rw.horiz ? 48 : half + 30), fill: x.grad(hc2, .38) }, fl2);
        if (looks && !LK.flat) { var wq = A3(0, face, z1r + 14 * vzr * 2); sv('ellipse', { cx: f1(wq[0]), cy: f1(wq[1]), rx: f1(Math.abs(A3(half, face, z1r)[0] - A3(-half, face, z1r)[0]) / 2 + 10 * u), ry: f1(16 * u), fill: x.grad(hc2, .45) }, rg); }
      }
      if ((looks || LK.flat) && p.towel && !LK.flat) {                     // v45: the bathroom's towel radiator – rails, not a panel
        var fr2 = face + rw.n * 4;
        towelRails(rg, [A3(-half, fr2, z0r), A3(half, fr2, z0r), A3(half, fr2, z1r), A3(-half, fr2, z1r)], heat, hc2, x.lite);
      } else if (looks || LK.flat) {
        var col = heat ? '#ffe9dc' : p.minor || p.noThermostat ? 'rgba(214,218,226,.5)' : '#d9dde3';
        if (!LK.flat) sv('polygon', { points: pts([A3(-half, fr, z1r), A3(half, fr, z1r), A3(half, face, z1r), A3(-half, face, z1r)]), fill: heat ? '#fff4ec' : '#eef0f3', stroke: 'none' }, rg);   // its top
        sv('polygon', { points: pts([A3(-half, fr, z0r), A3(half, fr, z0r), A3(half, fr, z1r), A3(-half, fr, z1r)]), fill: col, stroke: heat ? hc2 : 'rgba(255,255,255,.6)', 'stroke-width': heat ? 1 : .6, 'stroke-linejoin': 'round' }, rg);
        if (!LK.flat) for (var ri2 = 1; ri2 < 6; ri2++) { var al = -half + 2 * half * ri2 / 6, ra0 = A3(al, fr, z0r + .6), ra1 = A3(al, fr, z1r - .6); sv('line', { x1: f1(ra0[0]), y1: f1(ra0[1]), x2: f1(ra1[0]), y2: f1(ra1[1]), stroke: heat ? 'rgba(220,120,70,.35)' : 'rgba(120,128,142,.35)', 'stroke-width': .5 }, rg); }
      }
      return [{ p: p, st: st, at: A3(0, fr, z1r), r: hitR }];
    }
    if (p.kind === 'shelf' && p.shelf) {                                    // v44.6: a slim, open frame (a room divider), not a block –
      var sb = p.shelf.box, y0 = Math.max(sb[1], 13), zt = shelfTop(g, k, p), sg = sv('g', {}, gg);   //   the floor shows through it
      var cr = [[sb[0], y0], [sb[2], y0], [sb[2], sb[3]], [sb[0], sb[3]]], vz = zt / p.shelf.cm[2], zb = Math.min(zt, 33 * vz);
      var C = function (q, z) { return P(k, q[0], q[1], z); };
      var ln = function (a, b, s, w) { sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: s, 'stroke-width': w, 'stroke-linecap': 'round' }, sg); };
      var ring2 = function (z) { return cr.map(function (q) { return C(q, z); }); };
      var nearC = cr.map(function (q) { return C(q, 0)[2]; }), ni = nearC.indexOf(Math.max.apply(null, nearC));   // the corner nearest to us
      if (zt > 0) {
        cr.forEach(function (q, i) { if (i !== ni) ln(C(q, 0), C(q, zt), 'rgba(255,255,255,.55)', .9); });   // the posts behind first
        [[0, 1, 0, -1], [1, 2, 1, 0], [2, 3, 0, 1], [3, 0, -1, 0]].forEach(function (f) {   // the white boxes in the bottom row: the sides we see
          var a = cr[f[0]], b = cr[f[1]], m2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          if (P(k, m2[0] + f[2], m2[1] + f[3], 0)[2] <= P(k, m2[0], m2[1], 0)[2]) return;
          sv('polygon', { points: pts([C(a, 0), C(b, 0), C(b, zb), C(a, zb)]), fill: 'rgba(236,239,244,.42)', stroke: 'none' }, sg);
        });
        [2, 4].forEach(function (lv) { sv('polygon', { points: pts(ring2(zt * lv / 6)), fill: 'none', stroke: 'rgba(255,255,255,.2)', 'stroke-width': .6 }, sg); });   // a few shelves
        sv('polygon', { points: pts(ring2(zb)), fill: 'none', stroke: 'rgba(255,255,255,.35)', 'stroke-width': .6 }, sg);
        var alongY = sb[3] - y0 > sb[2] - sb[0];
        for (var dv2 = 1; dv2 < 3; dv2++) {                                // the compartments along its length: two faint uprights a side
          var f3 = dv2 / 3;
          (alongY ? [[sb[0], y0 + (sb[3] - y0) * f3], [sb[2], y0 + (sb[3] - y0) * f3]] : [[sb[0] + (sb[2] - sb[0]) * f3, y0], [sb[0] + (sb[2] - sb[0]) * f3, sb[3]]])
            .forEach(function (q) { ln(C(q, zb), C(q, zt), 'rgba(255,255,255,.18)', .6); });
        }
      }
      sv('polygon', { points: pts(ring2(zt)), fill: 'rgba(244,246,250,.16)', stroke: '#fff', 'stroke-width': 1, 'stroke-linejoin': 'round' }, sg);   // a light top
      sv('polygon', { points: pts(ring2(0)), fill: 'none', stroke: 'rgba(255,255,255,.45)', 'stroke-width': .7 }, sg);
      if (zt > 0) ln(C(cr[ni], 0), C(cr[ni], zt), '#fff', 1.2);           // the post nearest to us, in front
      x.shelfTop = x.shelfTop || {}; x.shelfTop[p.key] = zt;
      var ra = p.rise ? p.rise.at : p.draw.line[0], ra2 = [ra[0], Math.max(ra[1], y0)];   // up its end at the wall, along its top – the couch's side
      var sp = [C(ra2, 0), C(ra2, zt)].concat(p.draw.line.map(function (q) { return C([q[0], Math.max(q[1], y0)], zt); }));
      if (on) {                                                             // v44.6: in its place, not over the walls – a wall in front hides its foot
        if (!x.lite) sv('polyline', { points: pts(sp), fill: 'none', stroke: c, 'stroke-width': 6, opacity: .32, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sg);
        sv('polyline', { points: pts(sp), fill: 'none', stroke: c, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sg);
      }
      var cq = P(k, (sb[0] + sb[2]) / 2, (y0 + sb[3]) / 2, zt);
      return [{ p: p, st: st, at: cq, r: Math.max(hitR, 16 * u) }];
    }
    if (isLine(p)) {                                                        // the rope (and a backlight without its TV): thin light
      var lz = LK.flat ? 0 : { ambi: 40, rope: 36, strip: 26 }[p.kind] || 26, lg = sv('g', { transform: x.mtx(lz) }, gg), path = pts(p.draw.line);
      if (on) {
        var kk = .45 + .55 * ((st.b == null ? 80 : st.b) / 100);
        if (!x.lite) sv('polyline', { points: path, fill: 'none', stroke: c, 'stroke-width': 6, opacity: (.3 * kk).toFixed(2), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, lg);
        sv('polyline', { points: path, fill: 'none', stroke: c, 'stroke-width': 1.8, opacity: kk.toFixed(2), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, lg);
      } else if (!st.off) sv('polyline', { points: path, fill: 'none', stroke: 'rgba(255,255,255,.14)', 'stroke-width': 1, 'stroke-dasharray': '1 4', 'stroke-linecap': 'round' }, lg);
      var mm = mid(p.draw.line), mq = P(k, mm[0], mm[1], lz);
      return [{ p: p, st: st, at: mq, r: hitR }];
    }
    if (p.kind === 'tv') return calmTV(g, gg, x, dv);
    if (p.kind === 'bulb') {                                                // a tiny lamp in the middle of its light
      var bq = P(k, at[0], at[1], 0);
      if (on) {
        if (!x.lite) sv('circle', { cx: f1(bq[0]), cy: f1(bq[1]), r: f1(7 * u), fill: x.grad(c, .7) }, gg);
        sv('circle', { cx: f1(bq[0]), cy: f1(bq[1]), r: f1(Math.max(1.7 * u, 3)), fill: '#fff' }, gg);
      } else if (st.off) sv('circle', { cx: f1(bq[0]), cy: f1(bq[1]), r: f1(1.6 * u), fill: 'none', stroke: 'rgba(255,255,255,.22)', 'stroke-width': .8, 'stroke-dasharray': '1.5 1.5' }, gg);
      else faint(1.2);
      return [{ p: p, st: st, at: bq, r: hitR }];
    }
    if (p.kind === 'robot') {                                               // 35 cm, on the floor; while it drives: a turning ring
      var rr = cmOf(p, 'robot')[0] / 2 * K;
      if (!st.busy && !x.page) { var dq = faint(1.4); return [{ p: p, st: st, at: dq, r: hitR }]; }   // v49: on its own page it stays drawn at its dock
      var rg = sv('g', { transform: x.mtx(LK.flat ? 0 : 10) }, gg), tr = x.trailDir || [0, -1];
      if (st.busy) sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(Math.max(rr, 2.6 * u) + 5 * u), class: 'busy', style: 'stroke:#7fe3c4;stroke-width:1.4' }, rg);
      sv('circle', { cx: f1(at[0]), cy: f1(at[1]), r: f1(Math.max(rr, 2.6 * u)), fill: st.busy ? '#eef8f4' : '#e3e7ee', stroke: st.busy ? '#7fe3c4' : 'rgba(0,0,0,.35)', 'stroke-width': 1 }, rg);
      sv('circle', { cx: f1(at[0] + tr[0] * rr * .35), cy: f1(at[1] + tr[1] * rr * .35), r: f1(Math.max(rr, 2.6 * u) * .32), fill: '#2a2e38' }, rg);
      return [{ p: p, st: st, at: P(k, at[0], at[1], 10), r: hitR }];
    }
    if (p.kind === 'sonos') {                                               // playing: a small dot that breathes; else nothing
      var sq = P(k, at[0], at[1], 0);
      if (on) {
        sv('circle', { cx: f1(sq[0]), cy: f1(sq[1]), r: f1(Math.max(3, 1.6 * u)), fill: c }, gg);
        sv('circle', { cx: f1(sq[0]), cy: f1(sq[1]), r: f1(6 * u), class: 'wave', style: '--c:' + c }, gg);
      }
      return [{ p: p, st: st, at: sq, r: hitR }];
    }
    if (p.kind === 'xbox' && on) {                                          // on: a small white block by the TV board
      var xb = p.draw && p.draw.box ? p.draw.box : [at[0] - 7, at[1] - 4, at[0] + 7, at[1] + 4], xc = [(xb[0] + xb[2]) / 2, (xb[1] + xb[3]) / 2];
      var xg = sv('g', { transform: x.mtx(LK.flat ? 0 : 7 * K) }, gg);
      sv('rect', { x: f1(xc[0] - 13.75 * K), y: f1(xc[1] - 7.5 * K), width: f1(27.5 * K), height: f1(15 * K), rx: 1, fill: '#f2f4f7', stroke: '#5ee07a', 'stroke-width': .8 }, xg);
      return [{ p: p, st: st, at: P(k, xc[0], xc[1], 0), r: hitR }];
    }
    if (p.kind === 'homepod') {                                            // v48.11: the HomePod mini in its shelf compartment – Ø 10, 8 cm high
      var F2 = HP_WHITE, hr = cmOf(p, 'homepod')[0] / 2 * K, hvz = LK.flat ? 0 : (LK.wallH || 0) / 250, hh = cmOf(p, 'homepod')[1] * hvz;
      var hz0 = p.inShelf ? p.inShelf.cm * hvz : 0, NH = 18;
      var hring = function (z, rr) { var o2 = []; for (var i = 0; i < NH; i++) { var a = i / NH * 2 * Math.PI; o2.push(P(k, at[0] + Math.cos(a) * rr, at[1] + Math.sin(a) * rr, hz0 + z)); } return o2; };
      var hg = sv('g', {}, gg), htop = hring(hh, hr * .84);
      if (hh) sv('polygon', { points: pts(hull(hring(0, hr * .78).concat(hring(hh * .45, hr), htop))), fill: F2[0], stroke: F2[1], 'stroke-width': .5 }, hg);
      sv('polygon', { points: pts(htop), fill: on ? '#20232b' : F2[2], stroke: F2[1], 'stroke-width': .4 }, hg);
      if (on) {                                                             // its light on top (Sound Glow), soft
        var tq2 = P(k, at[0], at[1], hz0 + hh);
        if (!x.lite) sv('circle', { cx: f1(tq2[0]), cy: f1(tq2[1]), r: f1(5 * u), fill: x.grad(c, .6) }, hg);
        sv('polygon', { points: pts(hring(hh, hr * .5)), fill: c, opacity: .9 }, hg);
      }
      return [{ p: p, st: st, at: P(k, at[0], at[1], hz0 + hh), r: hitR }];
    }
    if (p.kind === 'purifier') {                                           // v44: Ø 16 cm, 27 cm high – a small white cylinder
      var pr0 = cmOf(p, 'purifier')[0] / 2 * K, vz = LK.flat ? 0 : (LK.wallH || 0) / 250, ph = cmOf(p, 'purifier')[1] * vz, NQ = 20;
      var z0 = p.inShelf ? p.inShelf.cm * vz : 0, hidden = false;           // v44.3: it stands in the shelf, 65 cm up
      if (p.inShelf && x.shelfTop && x.shelfTop[p.inShelf.key] != null && z0 + ph > x.shelfTop[p.inShelf.key] + .5) { hidden = true; ph = 0; z0 = x.shelfTop[p.inShelf.key]; }   // cut away with the shelf: only its light
      var ring = function (z, rr) { var o2 = []; for (var i = 0; i < NQ; i++) { var a = i / NQ * 2 * Math.PI; o2.push(P(k, at[0] + Math.cos(a) * rr, at[1] + Math.sin(a) * rr, z0 + z)); } return o2; };
      var bot = ring(0, pr0), top = ring(ph, pr0), pg = sv('g', { opacity: on ? 1 : st.off ? .3 : .5 }, gg);
      if (hidden) pg.setAttribute('display', 'none');                       // v44.6: the open frame shows it from every side
      var glow = function (svg2) {
        var tq = P(k, at[0], at[1], z0 + ph);
        if (!x.lite) sv('circle', { cx: f1(tq[0]), cy: f1(tq[1]), r: f1(8 * u), fill: x.grad(c, .55) }, svg2);
        sv('circle', { cx: f1(tq[0]), cy: f1(tq[1]), r: f1(Math.max(1.5 * u, 2.4)), fill: c }, svg2);
      };
      if (ph) sv('polygon', { points: pts(hull(bot.concat(top))), fill: '#c9ced6', stroke: 'rgba(0,0,0,.35)', 'stroke-width': .5 }, pg);
      sv('polygon', { points: pts(top), fill: '#f4f5f7', stroke: 'rgba(0,0,0,.25)', 'stroke-width': .4 }, pg);
      sv('polygon', { points: pts(ring(ph, pr0 * .72)), fill: on ? '#2d3a42' : '#454a54', stroke: on ? c : 'none', 'stroke-width': on ? 1.2 : 0 }, pg);
      if (on) glow(gg);                                                     // v45: its light in its place (it stands free in the room now)
      return [{ p: p, st: st, at: P(k, at[0], at[1], z0 + ph), r: hitR }];
    }
    var oq = P(k, at[0], at[1], 0);                                          // soundbar, rears, the box, an Xbox asleep: not drawn
    return foc ? (faint(1.6), [{ p: p, st: st, at: oq, r: hitR }]) : [{ p: p, st: st, at: oq, r: hitR }];
  }
  /** v45: a room's temperature on the plan: "22,8°", quiet like its name; warm, with heat rising beside it, while it heats. */
  var HEAT_C = '#ff9a5c';
  function tempLabel(svg, t0, x, y, size, anchor, cls) {
    var txt = String(t0.temp).replace('.', ',') + '°', w = txt.length * size * .56, gw = size * .95;
    var tx = anchor === 'middle' && t0.heating ? x + gw * .55 : x;
    var el = sv('text', { x: f1(tx), y: f1(y), class: 'ptemp' + (t0.heating ? ' heat' : '') + (cls ? ' ' + cls : ''), 'text-anchor': anchor, 'font-size': f1(size) }, svg);
    el.textContent = txt;
    if (t0.heating) {                                                       // three little waves of heat, on the side away from the text
      var gx = anchor === 'end' ? x + size * .25 : anchor === 'middle' ? tx - w / 2 - gw * 1.05 : x + w + size * .25;
      if (anchor === 'start') { el.setAttribute('x', f1(x + gw * 1.1)); gx = x; }
      sv('path', { d: [0, .38, .76].map(function (k0) { var px = gx + k0 * gw; return 'M' + f1(px) + ' ' + f1(y) + 'c' + f1(-gw * .2) + ' ' + f1(-gw * .2) + ' ' + f1(gw * .2) + ' ' + f1(-gw * .4) + ' 0 ' + f1(-gw * .6) + 's' + f1(gw * .2) + ' ' + f1(-gw * .4) + ' 0 ' + f1(-gw * .6); }).join(''), class: 'ptw', 'stroke-width': f1(Math.max(1, size * .11)) }, svg);
    }
    return el;
  }
  /** v45: a towel radiator's rails between its four corners on screen [bl, br, tr, tl]: two round side tubes, horizontal rails in
   *  two groups with a gap (for the towels), white – warm while it heats. */
  var TOWEL = [.04, .1, .16, .22, .28, .34, .4, .46, .6, .66, .72, .78, .84, .9, .96];   // rail heights (0 = bottom, 1 = top)
  function towelRails(par, q, heat, hc, lite) {
    var L = function (a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    var hgt = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), rw = Math.max(.9, hgt * 2.4 / 160), tw = Math.max(1.2, hgt * 3.6 / 160);
    var col = heat ? '#ffe2d0' : '#eef0f3', edge = heat ? hc : '#b9bfc8';
    TOWEL.forEach(function (f) {
      var a = L(q[0], q[3], f), b = L(q[1], q[2], f);
      sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: edge, 'stroke-width': f1(rw + .8), 'stroke-linecap': 'round', opacity: heat ? .7 : .55 }, par);
      sv('line', { x1: f1(a[0]), y1: f1(a[1] - rw * .15), x2: f1(b[0]), y2: f1(b[1] - rw * .15), stroke: col, 'stroke-width': f1(rw), 'stroke-linecap': 'round' }, par);
    });
    [[q[0], q[3]], [q[1], q[2]]].forEach(function (s) {                    // the two side tubes, over the rails
      var a = L(s[0], s[1], -.02), b = L(s[0], s[1], 1.02);
      sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: edge, 'stroke-width': f1(tw + .9), 'stroke-linecap': 'round', opacity: heat ? .75 : .6 }, par);
      sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: heat ? '#fff1e8' : '#f7f8fa', 'stroke-width': f1(tw), 'stroke-linecap': 'round' }, par);
    });
  }
  /** v45: which wall a radiator hangs on (its thin side), and where along it: {horiz, line, n (into the room), a, b (along)}. */
  function radWall(g, p) {
    var b = p.draw && p.draw.box, r = roomOf(g, p.room);
    if (!b || !r) return null;
    if (b[2] - b[0] < b[3] - b[1]) { var lx = Math.abs(b[0] - r.x) < Math.abs(b[2] - (r.x + r.w)) ? r.x : r.x + r.w; return { horiz: false, line: lx, n: lx === r.x ? 1 : -1, mid: (b[1] + b[3]) / 2 }; }
    var ly = Math.abs(b[1] - r.y) < Math.abs(b[3] - (r.y + r.h)) ? r.y : r.y + r.h;
    return { horiz: true, line: ly, n: ly === r.y ? 1 : -1, mid: (b[0] + b[2]) / 2 };
  }
  /** v43: what gets a chip – lights that are on, a TV that is on, what plays, the Xbox on, the robot while it drives. */
  function chipOf(x, dv, h) {
    var p = dv.p, st = dv.st, kind = p.kind;
    if (!h || st.off) return;
    var want = p.mode === 'licht' ? st.on : kind === 'robot' ? st.busy : (kind === 'tv' || kind === 'sonos' || kind === 'xbox' || kind === 'purifier' || kind === 'radiator') && st.on;
    if (!want || !PIC[kind]) return;
    (x.chips = x.chips || []).push({ at: h.at, kind: kind, c: st.color || '#9cc0ff' });
  }
  function drawChips(svg, x) {
    var r = Math.max(x.R * .6, 5.5 * x.u), up = r * 2.6, done = [];
    (x.chips || []).sort(function (a, b) { return a.at[0] - b.at[0]; }).forEach(function (ch) {
      var cx = ch.at[0], cy = ch.at[1] - up;
      done.forEach(function (q) { if (Math.abs(q[0] - cx) < r * 2.2 && Math.abs(q[1] - cy) < r * 2.2) cx = q[0] + r * 2.3; });   // never on top of each other
      done.push([cx, cy]);
      var gch = sv('g', { class: 'chip', style: '--c:' + ch.c }, svg);
      sv('line', { x1: f1(ch.at[0]), y1: f1(ch.at[1]), x2: f1(cx), y2: f1(cy + r), class: 'cs' }, gch);
      sv('circle', { cx: f1(cx), cy: f1(cy), r: f1(r), class: 'cb' }, gch);
      var ic = sv('g', { class: 'ci', transform: 'translate(' + f1(cx - r * .62) + ' ' + f1(cy - r * .62) + ') scale(' + (r * 1.24 / 24).toFixed(4) + ')' }, gch);
      try { ic.innerHTML = PIC[ch.kind]; } catch (e) { /* very old WebView: no icon */ }
    });
  }
  /** A TV: a thin panel flat on its wall at its real width (3D: on the wall's face, only when that face looks at us;
   * flat: a short line along the wall). On: the picture glows. Its backlight glows round it on the wall. */
  function calmTV(g, gg, x, dv) {
    var p = dv.p, st = dv.st, k = x.k, u = x.u, tw = tvWall(g, p), on = !!st.on, wcm = cmOf(p, 'tv')[0] * upc(g), amb = dv.glow;
    if (!tw) return null;
    var face = tw.line + tw.n * (LK.solid ? 12.6 : 7.5), hw = wcm / 2, A = function (s, z) { return tw.horiz ? P(k, tw.mid + s, face, z) : P(k, face, tw.mid + s, z); };
    var hits = [{ p: p, st: st, at: A(0, 30), r: Math.max(x.R, 12 * u) }];
    var lit = amb && amb.st.on, ac = lit ? amb.st.color || '#b48cff' : null, multi = lit && amb.p.device && amb.p.device.art === 'syncbox';
    if (amb) hits.push({ p: amb.p, st: amb.st, at: A(-hw * .7, 40), r: Math.max(x.R * .8, 9 * u) });
    if (LK.flat) {                                                          // seen from above: a thin line along the wall
      var a = A(-hw, 0), b = A(hw, 0);
      if (lit) sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: ac, 'stroke-width': 6, opacity: .35, 'stroke-linecap': 'round' }, gg);
      sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: on ? '#9cb8ff' : 'rgba(10,12,20,.9)', 'stroke-width': 2.4, 'stroke-linecap': 'round' }, gg);
      sv('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), stroke: 'rgba(255,255,255,.35)', 'stroke-width': .7 }, gg);
      return hits;
    }
    var nrm = tw.horiz ? P(k, tw.mid, face + tw.n, 0) : P(k, face + tw.n, tw.mid, 0), here = A(0, 0);
    if (nrm[2] <= here[2]) return hits;                                     // its face looks away from us: hidden by its wall
    var vs = LK.wallH / 250, base = p.board ? p.board.cm + 14 : MOUNT.tv, z0 = base * vs, z1 = Math.min(z0 + cmOf(p, 'tv')[1] * vs, wallAt(g, k, tw.horiz ? tw.mid : tw.line, tw.horiz ? tw.line : tw.mid) - 4);   // v43: its real height
    if (lit) {                                                              // the backlight: top, left and right, on the wall
      var cols = multi ? [ac, '#ff7ac0', '#7aa8ff', ac, '#c69bff', '#ff7ac0'] : [ac, ac, ac, ac, ac, ac], e = 5, zt = z1 + 4;
      var seg = [[[-hw - e, z0 + 4], [-hw - e, (z0 + zt) / 2]], [[-hw - e, (z0 + zt) / 2], [-hw - e, zt], [-hw / 2, zt]], [[-hw / 2, zt], [0, zt]], [[0, zt], [hw / 2, zt]], [[hw / 2, zt], [hw + e, zt], [hw + e, (z0 + zt) / 2]], [[hw + e, (z0 + zt) / 2], [hw + e, z0 + 4]]];
      if (amb.p.sides === 4) { seg.push([[hw + e, z0 + 4], [0, z0 + 4]], [[0, z0 + 4], [-hw - e, z0 + 4]]); cols = cols.concat(multi ? ['#7aa8ff', ac] : [ac, ac]); }
      seg.forEach(function (s, i) {
        var ps = pts(s.map(function (q) { return A(q[0], q[1]); }));
        if (!x.lite) sv('polyline', { points: ps, fill: 'none', stroke: cols[i], 'stroke-width': 7, opacity: .28, 'stroke-linejoin': 'round' }, gg);
        sv('polyline', { points: ps, fill: 'none', stroke: cols[i], 'stroke-width': 1.6, opacity: .95, 'stroke-linejoin': 'round' }, gg);
      });
    }
    var scr = on ? 'url(#' + x.pre + 'cscr)' : 'rgba(9,11,18,.92)';
    if (on && !x.defs.querySelector('#' + x.pre + 'cscr')) {
      var lgd = sv('linearGradient', { id: x.pre + 'cscr', x1: 0, y1: 0, x2: 1, y2: 1 }, x.defs);
      sv('stop', { offset: 0, 'stop-color': '#8db4ff' }, lgd); sv('stop', { offset: 1, 'stop-color': '#3b2f9a' }, lgd);
    }
    sv('polygon', { points: pts([A(-hw, z0), A(hw, z0), A(hw, z1), A(-hw, z1)]), fill: scr, stroke: x.focus === p.key ? '#fff' : 'rgba(255,255,255,.32)', 'stroke-width': x.focus === p.key ? 2 : .8, 'stroke-linejoin': 'round' }, gg);
    return hits;
  }

  // ================================================================== v42: the wall view (Wohnung page, phone)
  var WALL_H = 250, DEEP = .82;                                              // room height (cm); how deep into the room we see
  /** Which wall a room is looked at: its TV's wall; else the wall across from the door to the Flur; the Flur: the front door. */
  function wallSide(g, r) {
    var fb = flatBox(g), tv = g.places.filter(function (p) { return p.room === r.id && p.kind === 'tv' && p.draw && p.draw.box; })[0];
    if (tv) { var tw = tvWall(g, tv); if (tw) return tw.horiz ? (tw.n > 0 ? 'n' : 's') : (tw.n > 0 ? 'w' : 'e'); }
    var hall = g.rooms.filter(function (x) { return x.id === 'hall'; })[0];
    var doorOn = function (sd) { return gaps(g, r, sd).some(function (q) { return q[1] - q[0] >= 60 && q[1] - q[0] <= 140; }); };
    if (hall && r !== hall) {
      var opp = { n: 's', s: 'n', w: 'e', e: 'w' }, near = { n: hall.y + hall.h === r.y, s: hall.y === r.y + r.h, w: hall.x + hall.w === r.x, e: hall.x === r.x + r.w };
      for (var sd in near) if (near[sd] && doorOn(sd)) return opp[sd];
    }
    var outer = { n: r.y <= fb[1], s: r.y + r.h >= fb[3], w: r.x <= fb[0], e: r.x + r.w >= fb[2] };
    for (var s2 in outer) if (outer[s2] && doorOn(s2)) return s2;           // the Flur: its front door
    return 'n';
  }
  /** The open stretches (doors, openings) along one side of a room: [[from, to], …] along that side. */
  function gaps(g, r, sd) {
    var horiz = sd === 'n' || sd === 's', line = { n: r.y, s: r.y + r.h, w: r.x, e: r.x + r.w }[sd], lo = horiz ? r.x : r.y, hi = horiz ? r.x + r.w : r.y + r.h;
    var segs = g.walls.filter(function (w) { return horiz ? (w[1] === w[3] && w[1] === line) : (w[0] === w[2] && w[0] === line); })
      .map(function (w) { return horiz ? [Math.min(w[0], w[2]), Math.max(w[0], w[2])] : [Math.min(w[1], w[3]), Math.max(w[1], w[3])]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    var out = [], at = lo;
    segs.forEach(function (s) { if (s[1] <= lo || s[0] >= hi) return; if (s[0] > at + 1) out.push([at, Math.min(s[0], hi)]); at = Math.max(at, s[1]); });
    if (at < hi - 1) out.push([at, hi]);
    return out;
  }
  /** Where a plan point is in the view of side sd: u (cm from the left), t (0 = at the wall, 1 = at our back). */
  function wallMap(r, sd) {
    if (sd === 'n') return { W: r.w, D: r.h, f: function (x, y) { return [x - r.x, (y - r.y) / r.h]; }, along: function (v) { return v - r.x; } };
    if (sd === 's') return { W: r.w, D: r.h, f: function (x, y) { return [r.x + r.w - x, (r.y + r.h - y) / r.h]; }, along: function (v) { return r.x + r.w - v; } };
    if (sd === 'e') return { W: r.h, D: r.w, f: function (x, y) { return [y - r.y, (r.x + r.w - x) / r.w]; }, along: function (v) { return v - r.y; } };
    return { W: r.h, D: r.w, f: function (x, y) { return [r.y + r.h - y, (x - r.x) / r.w]; }, along: function (v) { return r.y + r.h - v; } };
  }
  var TV_WALL = [14, 8, 172, 98];                                          // the TV picture without its feet: flat on the wall
  var MOUNT = { homepod: 0, shelf: 0, purifier: 0, tv: 86, soundbar: 50, xbox: 50, syncbox: 50, sonos: 0, rear: 0, robot: 0, bulb: 190 };   // bulbs hang from the ceiling on a cord   // bottom edge above the floor (cm)
  /** The devices of a room, in the order ◀ ▶ walks them (left to right on the wall, then what is behind you). */
  function wallOrder(g, room, state) {
    var r = roomOf(g, room); if (!r) return [];
    var m = wallMap(r, wallSide(g, r)), out = [];
    g.places.forEach(function (p) {
      if (p.room !== room || !state(p)) return;
      var c = p.device && p.device.at ? p.device.at : posOf(p, state(p)), q = m.f(c[0], c[1]);
      out.push([p.key, q[1] > DEEP || p.shelf || p.inShelf ? 1e4 + q[0] : q[0]]);   // v44.4: the shelf and its purifier are behind you too
    });
    return out.sort(function (a, b) { return a[1] - b[1]; }).map(function (x) { return x[0]; });
  }
  /**
   * The room's wall as you see it standing in the room: the wall front-on, its side walls and floor in perspective,
   * every device front-on at its real size and place (no least size – the chosen one is outlined, not enlarged).
   * What sits on the wall behind you shows in a strip below. o: {room, state(p), focus, box, lite, tint, hit(p, st, at,
   * svg, r), hint, id}. Returns the <svg> (svg.order: the keys in ◀ ▶ order).
   */
  function wall(g, o) {
    style();
    var K = upc(g), r = roomOf(g, o.room) || g.rooms[0], sd = wallSide(g, r), m = wallMap(r, sd), W = m.W, H = WALL_H * K, Dz = 72 * K, F = g.places.some(function (p) { return p.room === r.id && p.wave; }) ? 1.5 : 1.26, pre = o.id || 'pw';
    var sts = {}; g.places.forEach(function (p) { sts[p.key] = o.state(p); });
    var M = function (t) { return 1 + (F - 1) * Math.min(t, DEEP) / DEEP; };
    var X = function (uu, t) { return W / 2 + (uu - W / 2) * M(t); }, Y = function (z, t) { return H + Math.min(t, DEEP) / DEEP * Dz - z * M(t); };
    var vb = [W / 2 - W * F / 2 - 14, -44, W * F + 28, H + Dz + 62];   // v42: the room fills the stage; what's chosen is named in the header line
    var CMU = function (v) { return v * K; };                             // cm → plan units
    var S = o.box && o.box[0] ? Math.min(o.box[0] / vb[2], o.box[1] / vb[3]) : 600 / vb[2], u = 1 / S, fs = 11.5 * u;
    var svg = sv('svg', { viewBox: vb.map(f1).join(' '), class: 'p3 p3-wall' + (o.lite ? ' lite' : ''), preserveAspectRatio: 'xMidYMid meet' });
    var defs = sv('defs', {}, svg), n = 0, tint = o.tint ? 'rgb(' + o.tint.join(',') + ')' : null;
    var grad = function (c, a0) { var id = pre + 'g' + (n++), gr = sv('radialGradient', { id: id }, defs); sv('stop', { offset: 0, 'stop-color': c, 'stop-opacity': a0 }, gr); sv('stop', { offset: 1, 'stop-color': c, 'stop-opacity': 0 }, gr); return 'url(#' + id + ')'; };
    var Q = function (list) { return pts(list.map(function (q) { return [X(q[0], q[1]), Y(q[2], q[1])]; })); };
    // the room: floor, the two side walls, the wall in front of us
    var dk = !!LK.solid;                                                    // v43: the dark look – a solid room like the plan
    sv('polygon', { points: Q([[0, 0, 0], [W, 0, 0], [W, DEEP, 0], [0, DEEP, 0]]), fill: dk ? '#1a1c24' : 'rgba(255,255,255,.035)' }, svg);
    if (dk) {
      var gpw = sv('pattern', { id: pre + 'wg', width: 18, height: 18, patternUnits: 'userSpaceOnUse' }, defs);
      sv('path', { d: 'M18 0 L0 0 0 18', fill: 'none', stroke: '#5b6fa8', 'stroke-width': .6, 'stroke-dasharray': '2 3', opacity: .25 }, gpw);
      sv('polygon', { points: Q([[0, 0, 0], [W, 0, 0], [W, DEEP, 0], [0, DEEP, 0]]), fill: 'url(#' + pre + 'wg)' }, svg);
    }
    sv('polygon', { points: Q([[0, 0, 0], [0, DEEP, 0], [0, DEEP, H], [0, 0, H]]), fill: dk ? '#2a2d34' : 'rgba(255,255,255,.022)', stroke: dk ? 'none' : 'rgba(255,255,255,.1)', 'stroke-width': 1 }, svg);
    sv('polygon', { points: Q([[W, 0, 0], [W, DEEP, 0], [W, DEEP, H], [W, 0, H]]), fill: dk ? '#24262c' : 'rgba(255,255,255,.022)', stroke: dk ? 'none' : 'rgba(255,255,255,.1)', 'stroke-width': 1 }, svg);
    sv('rect', { x: 0, y: 0, width: W, height: H, fill: dk ? '#33363e' : tint ? 'rgba(' + o.tint.join(',') + ',.07)' : 'rgba(255,255,255,.045)', stroke: dk ? 'none' : 'rgba(255,255,255,.2)', 'stroke-width': 1 }, svg);
    if (dk) {                                                               // the wall's top edge and its foot, in light
      sv('polyline', { points: Q([[0, DEEP, H], [0, 0, H], [W, 0, H], [W, DEEP, H]]), fill: 'none', stroke: '#4a4f5a', 'stroke-width': 2 }, svg);
      sv('polyline', { points: Q([[0, DEEP, 0], [0, 0, 0], [W, 0, 0], [W, DEEP, 0]]), fill: 'none', stroke: 'rgba(0,0,0,.45)', 'stroke-width': 3 }, svg);
    }
    // doors and windows, on the wall in front and on the side walls
    var sideOf = { n: { l: 'w', r: 'e' }, s: { l: 'e', r: 'w' }, e: { l: 'n', r: 's' }, w: { l: 's', r: 'n' } }[sd];
    var tvb = g.places.filter(function (p) { return p.room === r.id && p.kind === 'tv' && p.board; })[0];
    var feature = function (sd2, a, b, z0, z1, kind) {                  // a, b along that side's line (plan units)
      var pl;
      if (sd2 === sd) { var u0 = m.along(a), u1 = m.along(b); pl = [[Math.min(u0, u1), 0, z0], [Math.max(u0, u1), 0, z0], [Math.max(u0, u1), 0, z1], [Math.min(u0, u1), 0, z1]]; }
      else {
        var uu = sd2 === sideOf.l ? 0 : W, pa = sd2 === 'n' || sd2 === 's' ? [a, sd2 === 'n' ? r.y : r.y + r.h] : [sd2 === 'w' ? r.x : r.x + r.w, a], pb = sd2 === 'n' || sd2 === 's' ? [b, pa[1]] : [pa[0], b];
        var ta = m.f(pa[0], pa[1])[1], tb = m.f(pb[0], pb[1])[1];
        if (Math.min(ta, tb) > DEEP) return;
        ta = Math.min(ta, DEEP); tb = Math.min(tb, DEEP);
        pl = [[uu, ta, z0], [uu, tb, z0], [uu, tb, z1], [uu, ta, z1]];
      }
      sv('polygon', { points: Q(pl), fill: kind === 'win' ? (dk ? '#3e4a68' : 'rgba(150,215,255,.16)') : (dk ? '#121318' : 'rgba(4,6,12,.55)'), stroke: kind === 'win' ? (dk ? '#5d6c94' : 'rgba(150,215,255,.75)') : (dk ? '#1c1e24' : 'rgba(255,255,255,.22)'), 'stroke-width': 1 }, svg);
    };
    [sd, sideOf.l, sideOf.r].forEach(function (sd2) {
      gaps(g, r, sd2).forEach(function (q) {
        if (q[1] - q[0] < 50) return;
        var a = q[0], b = q[1], dw = CMU(88), lo = sd2 === 'n' || sd2 === 's' ? r.x : r.y, hi = lo + (sd2 === 'n' || sd2 === 's' ? r.w : r.h);
        if (b - a < dw) {                                                   // the plan draws doors narrow: here they get their real width
          var bdx = sd2 === sd && tvb ? [Math.min(tvb.board.x[0], tvb.board.x[1]), Math.max(tvb.board.x[0], tvb.board.x[1])] : null;
          if (bdx && a >= bdx[0] && a < bdx[1] + 40) { a = bdx[1] + CMU(2); b = a + dw; }        // next to the sideboard, away from it
          else if (bdx && b <= bdx[1] && b > bdx[0] - 40) { b = bdx[0] - CMU(2); a = b - dw; }
          else { var mc = (a + b) / 2; a = mc - dw / 2; b = mc + dw / 2; }
          if (a < lo + 4) { b += lo + 4 - a; a = lo + 4; } if (b > hi - 4) { a -= b - hi + 4; b = hi - 4; }
        }
        feature(sd2, a, b, 0, CMU(205), 'door');
      });
      var line = { n: r.y, s: r.y + r.h, w: r.x, e: r.x + r.w }[sd2], horiz = sd2 === 'n' || sd2 === 's';
      (g.windows || []).forEach(function (ow) {
        var w = g.walls[ow[0]]; if (!w) return;
        var wh = w[1] === w[3]; if (wh !== horiz || (wh ? w[1] : w[0]) !== line) return;
        var s0 = wh ? Math.min(w[0], w[2]) : Math.min(w[1], w[3]), a = s0 + ow[1], b = s0 + ow[2], lo = horiz ? r.x : r.y, hi = horiz ? r.x + r.w : r.y + r.h;
        if (b <= lo || a >= hi) return;
        feature(sd2, Math.max(a, lo), Math.min(b, hi), CMU(90), CMU(215), 'win');
      });
    });
    // the light of the room's lamps: a pool on the floor, a wash on the wall
    var here = g.places.filter(function (p) { return p.room === r.id && sts[p.key]; });
    here.forEach(function (p) {
      var st = sts[p.key]; if (p.mode !== 'licht' || !st.on || p.shelf) return;   // v44.6: the shelf's strip lights the wall behind you, not this floor
      var c0 = posOf(p, st), q = m.f(c0[0], c0[1]), kk = .35 + .65 * ((st.b == null ? 80 : st.b) / 100);
      sv('ellipse', { cx: f1(X(q[0], Math.min(q[1], DEEP))), cy: f1(Y(0, Math.min(q[1], DEEP))), rx: f1(W * .38), ry: f1(Dz * .5), fill: grad(st.color, .32 * kk) }, svg);
      if (p.kind === 'bulb') sv('ellipse', { cx: f1(X(q[0], 0)), cy: f1(H * .45), rx: f1(W * .35), ry: f1(H * .5), fill: grad(st.color, .14 * kk) }, svg);
    });
    // the devices
    var list = [], behind = [], boxes = {}, hits = [], paths = {};
    here.forEach(function (p) {
      var st = sts[p.key], pos = p.device && p.device.at ? p.device.at : posOf(p, st), q = m.f(pos[0], pos[1]);
      (q[1] > DEEP || p.shelf || p.inShelf ? behind : list).push({ p: p, st: st, u: q[0], t: q[1] });   // v44.4: the shelf (a room divider) and its purifier: behind you
    });
    var tvd = list.filter(function (d) { return d.p.kind === 'tv'; })[0], bd = tvd && tvd.p.board, top = 0, lowTop = 0, low = null;
    if (bd) {                                                               // the sideboard: dark wood frame and top, white fronts, an open shelf
      var ux = function (px) { return m.along(px); }, bu0 = Math.min(ux(bd.x[0]), ux(bd.x[1])), bu1 = Math.max(ux(bd.x[0]), ux(bd.x[1])), bt = .03;
      top = CMU(bd.cm); low = bd.low ? [Math.min(ux(bd.low[0]), ux(bd.low[1])), Math.max(ux(bd.low[0]), ux(bd.low[1]))] : null; lowTop = bd.low ? CMU(bd.low[2]) : top;
      var box = function (a, b, z0, z1, fill, st2) { sv('rect', { x: f1(X(a, bt)), y: f1(Y(z1, bt)), width: f1((b - a) * M(bt)), height: f1((z1 - z0) * M(bt)), fill: fill, stroke: st2 || 'none', 'stroke-width': .8 }, svg); };
      var main0 = low ? Math.max(bu0, low[1]) : bu0;
      if (low) { box(low[0], low[1], CMU(6), lowTop, '#2a221d', 'rgba(255,255,255,.12)'); box(low[0] + CMU(2), low[1] - CMU(1), CMU(9), lowTop - CMU(4), '#cbc7c0'); }
      box(main0, bu1, CMU(6), top, '#2a221d', 'rgba(255,255,255,.14)');                       // frame
      var op = bd.open ? [Math.min(ux(bd.open[0]), ux(bd.open[1])), Math.max(ux(bd.open[0]), ux(bd.open[1]))] : null, fr = [main0 + CMU(2), bu1 - CMU(2)];
      var fronts = op ? [[fr[0], op[0] - CMU(1)], [op[1] + CMU(1), fr[1]]] : [fr];
      fronts.forEach(function (q) {                                       // white fronts: doors about 60 cm wide, fine seams
        if (q[1] - q[0] <= CMU(10)) return;
        box(q[0], q[1], CMU(9), top - CMU(5), '#cbc7c0');
        var nd = Math.max(1, Math.round((q[1] - q[0]) / CMU(60)));
        for (var di = 1; di < nd; di++) { var sx = q[0] + (q[1] - q[0]) * di / nd; sv('line', { x1: f1(X(sx, bt)), y1: f1(Y(top - CMU(5), bt)), x2: f1(X(sx, bt)), y2: f1(Y(CMU(9), bt)), stroke: '#8f8b85', 'stroke-width': .8 }, svg); }
      });
      if (op) {
        box(op[0], op[1], CMU(9), top - CMU(5), '#100e0d');                               // the open shelf, the sub in it
        var sw = Math.min(op[1] - op[0] - CMU(4), CMU(30)), sc = (op[0] + op[1]) / 2;
        box(sc - sw / 2, sc + sw / 2, CMU(9), CMU(9 + 36), '#1d1f25', 'rgba(255,255,255,.1)');
        sv('circle', { cx: f1(X(sc, bt)), cy: f1(Y(CMU(27), bt)), r: f1(CMU(9) * M(bt)), fill: '#0d0e11', stroke: 'rgba(255,255,255,.12)', 'stroke-width': .8 }, svg);
      }
      box(main0 - CMU(1), bu1 + CMU(1), top - CMU(3), top, '#1c1714', 'rgba(255,255,255,.1)');   // the top: dark wood, a little over
      if (low) box(low[0] - CMU(1), low[1], lowTop - CMU(3), lowTop, '#1c1714', 'rgba(255,255,255,.1)');
      sv('line', { x1: f1(X(main0 - CMU(1), bt)), y1: f1(Y(top, bt)), x2: f1(X(bu1 + CMU(1), bt)), y2: f1(Y(top, bt)), stroke: 'rgba(255,255,255,.3)', 'stroke-width': 1 }, svg);
    }
    var standOn = function (d) {                                             // what a device stands on: the sideboard (its step), else the floor
      if (!bd || !/soundbar|xbox|syncbox/.test(d.p.kind + (d.p.device ? d.p.device.art : ''))) return null;
      return low && d.u >= low[0] && d.u <= low[1] ? lowTop : top;
    };
    var put = function (d, kind, wcm, z0, opts, crop) {                   // a picture of real width wcm (cm), standing at z0 (units)
      var cr = crop || CROP[kind], ah = cr[3] / cr[2], t = Math.min(d.t, DEEP), w = CMU(wcm) * (crop ? 172 / 168 : ART_W[kind] || 1) * M(t), h = w * ah, x0 = X(d.u, t) - w / 2, y0 = Y(z0, t) - h + (crop ? 0 : ART_FOOT[kind] || 0) * h;
      artEl(svg, kind, opts, x0, y0, w, h, crop);
      return [x0, y0, w, h];
    };
    list.sort(function (a, b) { return a.t - b.t; }).forEach(function (d) {
      var p = d.p, st = d.st, on = !!st.on, c = st.color || '#9cc0ff', b = null, standTop = null;
      if (p.kind === 'radiator') {                                          // v45: a slim white panel under its window, true size
        var rw2 = radWall(g, p), rcm = p.cm || CM.radiator, zmc = p.z || 45, rz0 = CMU(zmc - rcm[1] / 2), rz1 = CMU(zmc + rcm[1] / 2), hh = CMU(rcm[0]) / 2;
        if (!rw2) return;
        var e0 = rw2.horiz ? m.f(rw2.mid - hh, rw2.line) : m.f(rw2.line, rw2.mid - hh), e1 = rw2.horiz ? m.f(rw2.mid + hh, rw2.line) : m.f(rw2.line, rw2.mid + hh);
        var heat2 = on && !st.off, hc3 = st.color || HEAT_C, onSide = Math.abs(e0[0] - e1[0]) < 4, poly, ribs = [];
        if (onSide) {                                                       // on a side wall: along its depth, a hand off the wall
          var sx2 = e0[0] < W / 2 ? CMU(3) : W - CMU(3), ta = Math.min(Math.min(e0[1], e1[1]), DEEP), tb = Math.min(Math.max(e0[1], e1[1]), DEEP);
          if (tb - ta < .01) return;
          poly = [[sx2, ta, rz0], [sx2, tb, rz0], [sx2, tb, rz1], [sx2, ta, rz1]];
          for (var rk = 1; rk < 8; rk++) { var tk = ta + (tb - ta) * rk / 8; ribs.push([[sx2, tk, rz0 + 2], [sx2, tk, rz1 - 2]]); }
          if (heat2 && !o.lite) [[.2, 14], [.12, 30], [.06, 52]].forEach(function (gl) { sv('polygon', { points: Q([[sx2, ta, rz1], [sx2, tb, rz1], [sx2, tb, rz1 + CMU(gl[1])], [sx2, ta, rz1 + CMU(gl[1])]]), fill: hc3, opacity: gl[0] }, svg); });
        } else {                                                            // on the back wall: front-on
          var ua = Math.min(e0[0], e1[0]), ub = Math.max(e0[0], e1[0]), tt2 = .015;
          poly = [[ua, tt2, rz0], [ub, tt2, rz0], [ub, tt2, rz1], [ua, tt2, rz1]];
          for (var rk2 = 1; rk2 < 12; rk2++) { var uk = ua + (ub - ua) * rk2 / 12; ribs.push([[uk, tt2, rz0 + 2], [uk, tt2, rz1 - 2]]); }
          if (heat2 && !o.lite) sv('ellipse', p.towel ? { cx: f1(X((ua + ub) / 2, 0)), cy: f1(Y((rz0 + rz1) / 2, 0)), rx: f1((ub - ua) * 1.1), ry: f1((rz1 - rz0) * .7), fill: grad(hc3, .4) }
            : { cx: f1(X((ua + ub) / 2, 0)), cy: f1(Y(rz1 + CMU(18), 0)), rx: f1((ub - ua) * .7), ry: f1(CMU(34)), fill: grad(hc3, .42) }, svg);
        }
        if (p.towel) towelRails(svg, poly.map(function (q) { return [X(q[0], q[1]), Y(q[2], q[1])]; }), heat2, hc3, o.lite);   // v45: rails, not a panel
        else {
          sv('polygon', { points: Q(poly), fill: heat2 ? '#ffe9dc' : p.noThermostat ? '#b8bdc6' : '#d9dde3', stroke: heat2 ? hc3 : 'rgba(255,255,255,.5)', 'stroke-width': heat2 ? 1.4 : .8, 'stroke-linejoin': 'round' }, svg);
          ribs.forEach(function (rb) { sv('polyline', { points: Q(rb), fill: 'none', stroke: heat2 ? 'rgba(220,120,70,.35)' : 'rgba(110,118,132,.35)', 'stroke-width': .7 }, svg); });
        }
        var pp = poly.map(function (q) { return [X(q[0], q[1]), Y(q[2], q[1])]; }), bbr = bbox(pp);
        boxes[p.key] = [bbr[0], bbr[1], bbr[2] - bbr[0], bbr[3] - bbr[1]];
        return;
      }
      if (p.stand && CROP[p.stand.kind]) {                                  // what it stands on (the Roam: the tall cabinet)
        var sbx = p.stand.box, sq = m.f((sbx[0] + sbx[2]) / 2, (sbx[1] + sbx[3]) / 2);
        var cb = put({ u: sq[0], t: sq[1] }, p.stand.kind, p.stand.cm[0], 0, {}), tt = Math.min(sq[1], DEEP);
        standTop = (Y(0, tt) - (cb[1] + cb[3] * 2 / CROP[p.stand.kind][3])) / M(tt) - CMU(1.2);   // v43: right on its top board (it floated)
      }
      if (p.kind === 'tv') {
        var amb = here.filter(function (a) { return a.kind === 'ambi' && a.with === p.key && sts[a.key]; })[0], ast = amb && sts[amb.key];
        var tw = CMU(cmOf(p, 'tv')[0]), th = CMU(cmOf(p, 'tv')[1]), zb = bd ? top + CMU(14) : CMU(MOUNT.tv + 14), x0 = X(d.u - tw / 2, 0), y1 = Y(zb, 0), y0 = y1 - th;
        var L = x0 - 7, Rr = x0 + tw + 7, T = y0 - 7, Bt = y1 - 4, mx = (L + Rr) / 2, my = (T + Bt) / 2;
        var glow = sv('g', {}, svg);                                        // behind the TV: filled once we know where its screen ends
        b = bd ? put(d, 'tv', cmOf(p, 'tv')[0], top, { on: on }) : put(d, 'tv', cmOf(p, 'tv')[0], zb, { on: on }, TV_WALL);
        var pb = bd ? b[1] + (106 - CROP.tv[1]) / CROP.tv[3] * b[3] : b[1] + b[3];   // the screen's lower edge (above its feet)
        if (amb && amb.sides === 4) Bt = pb + 6;                            // lit all round: the light runs under the screen too
        if (amb) boxes[amb.key] = [L - 4, T - 4, Rr - L + 8, Bt - T + 8];   // the backlight's place, on or off
        if (ast && ast.on) {                                                // its backlight, on the wall round it (WiZ kit / Govee)
          var ac = ast.color || '#b48cff', multi = amb.device && amb.device.art === 'syncbox', cols = multi ? [ac, '#ff7ac0', '#7aa8ff', ac, '#c69bff', '#ff7ac0'] : [ac, ac, ac, ac, ac, ac];
          var segs = [[[L, Bt], [L, my]], [[L, my], [L, T], [L + (Rr - L) / 4, T]], [[L + (Rr - L) / 4, T], [mx, T]], [[mx, T], [Rr - (Rr - L) / 4, T]], [[Rr - (Rr - L) / 4, T], [Rr, T], [Rr, my]], [[Rr, my], [Rr, Bt]]];
          if (amb.sides === 4) { segs.push([[Rr, Bt], [mx, Bt]], [[mx, Bt], [L, Bt]]); cols = cols.concat(multi ? ['#7aa8ff', ac] : [ac, ac]); }   // the lower edge too
          segs.forEach(function (s, i) {
            if (!o.lite) sv('polyline', { points: pts(s), fill: 'none', stroke: cols[i], 'stroke-width': 22, opacity: .2, 'stroke-linejoin': 'round' }, glow);
            sv('polyline', { points: pts(s), fill: 'none', stroke: cols[i], 'stroke-width': 3, opacity: .95, 'stroke-linejoin': 'round' }, glow);
          });
        }
        if (p.bar) {                                                        // under it: its soundbar on the wall, the sub on the floor below
          var gz = zb - CMU(p.bar.gap) - CMU(p.bar.cm[1]);                  // the bar on the wall, a hand's width under the screen
          if (p.bar.sub) {                                                  // the sub on the floor under it: a plain black box
            var sw2 = CMU(22), sh2 = CMU(40), sx2 = X(d.u - sw2 / 2, .02), sy2 = Y(sh2, .02);
            sv('rect', { x: f1(sx2), y: f1(sy2), width: f1(sw2 * M(.02)), height: f1(sh2 * M(.02)), rx: 2, fill: '#17181c', stroke: 'rgba(255,255,255,.16)', 'stroke-width': .8 }, svg);
            sv('line', { x1: f1(sx2 + 1.5), y1: f1(sy2 + 1), x2: f1(sx2 + sw2 * M(.02) - 1.5), y2: f1(sy2 + 1), stroke: 'rgba(255,255,255,.22)', 'stroke-width': .8 }, svg);
          }
          var bb = put({ u: d.u, t: 0 }, 'soundbar', p.bar.cm[0] * 170 / 166 / (172 / 168), gz, { on: on, bar: true }, [6, 74, 170, 14]);
          b = [Math.min(b[0], bb[0]), b[1], Math.max(b[0] + b[2], bb[0] + bb[2]) - Math.min(b[0], bb[0]), bb[1] + bb[3] - b[1]];   // the TV and its bar are one place: outlined together
        }   // on its feet on the sideboard, or flat on the wall
      } else if (p.kind === 'ambi') {
        if (p.device && p.device.art === 'syncbox') { var sb = put(d, 'syncbox', CM.syncbox[0], standOn({ p: { kind: 'syncbox' }, u: d.u }) || 0, { on: on, color: c }); if (!boxes[p.key]) boxes[p.key] = sb; else boxes[p.key + '#box'] = sb; }
        return;
      } else if (CROP[p.kind] && !isLine(p)) {
        var so = standTop != null ? standTop : standOn(d), z0 = so != null ? so : CMU(MOUNT[p.kind] != null ? MOUNT[p.kind] : 0), wcm = cmOf(p, p.kind)[0];
        if (p.kind === 'bulb') {                                            // a lamp: a small point of light, its light round it
          var bx = X(d.u, Math.min(d.t, DEEP)), by = Y(z0, Math.min(d.t, DEEP));
          sv('line', { x1: f1(bx), y1: f1(Y(H, Math.min(d.t, DEEP))), x2: f1(bx), y2: f1(Y(z0 + CMU(11), Math.min(d.t, DEEP))), stroke: 'rgba(255,255,255,.4)', 'stroke-width': 1 }, svg);   // the cord
          if (on && !o.lite) sv('circle', { cx: f1(bx), cy: f1(by), r: f1(CMU(46)), fill: grad(c, .55) }, svg);
          b = put(d, 'bulb', wcm, z0, { on: on, color: c });
        } else if (p.kind === 'xbox' && p.lying) b = put(d, 'xboxflat', 27.5, z0, { on: on });
        else if (p.kind === 'soundbar') b = put(d, 'soundbar', wcm * 170 / 166 / (172 / 168), z0, { on: on, bar: true }, [6, 74, 170, 14]);   // the bar only, true 122 × 7 cm   // the bar (the sub is in the sideboard)
        else b = put(d, p.kind, wcm, z0, { on: on, color: c, go: st.busy });
        if (p.kind === 'sonos' && on) sv('circle', { cx: f1(b[0] + b[2] / 2), cy: f1(b[1] + b[3] / 2), r: f1(Math.max(b[3], 14 * u)), class: 'wave', style: '--c:' + c }, svg);
      } else if (isLine(p)) {                                               // a light along a side wall (the rope)
        var wv = p.wave, src = wv ? smooth(wv.pts, 10).map(function (q2) { return [wv.x, q2[0], CMU(q2[1])]; }) : p.draw.line.map(function (q2) { return [q2[0], q2[1], CMU(140)]; });
        var pl = src.map(function (q2) { var mq = m.f(q2[0], q2[1]); return [mq[0], mq[1], q2[2]]; }), side = pl[0][0] > W / 2 ? W : 0;
        var path = pts(pl.filter(function (mq) { return mq[1] <= DEEP + .02; }).map(function (mq) { return [X(side, mq[1]), Y(mq[2], mq[1])]; }));
        if (on && !o.lite) sv('polyline', { points: path, fill: 'none', stroke: c, 'stroke-width': 14, opacity: .3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
        sv('polyline', { points: path, fill: 'none', stroke: on ? c : 'rgba(255,255,255,.35)', 'stroke-width': on ? 3.4 : 1.6, 'stroke-dasharray': on ? 'none' : '1 4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
        if (on) sv('polyline', { points: path, fill: 'none', stroke: '#fff', 'stroke-width': 1, opacity: .8 }, svg);
        var xs = path.split(' ').map(function (s) { return s.split(',').map(Number); }), bbx = bbox(xs);
        b = [bbx[0] - 6, bbx[1] - 6, bbx[2] - bbx[0] + 12, bbx[3] - bbx[1] + 12];
        paths[p.key] = { d: path, c: on ? c : 'rgba(255,255,255,.6)', w: on ? 3.4 : 1.6 };
      }
      if (b) boxes[p.key] = boxes[p.key] || b;
      if (st.off && b) sv('rect', { x: f1(b[0]), y: f1(b[1]), width: f1(b[2]), height: f1(b[3]), fill: 'rgba(10,12,20,.45)' }, svg);
    });
    // behind you: a strip below the room (rears, the wardrobe strips …)
    var ty = H + Dz - 30;
    if (behind.some(function (d) { return d.p.shelf; })) {                  // v44.3: the wall behind you, small, as seen from the couch – the shelf
      var pad = 10, lab = fs * 1.5, es = .38, GAP = CMU(70);                //   with what stands in it and the rears beside it, to true scale
      var span = function (p) { var b0 = p.shelf.box, a = m.f(b0[0], b0[1])[0], b1 = m.f(b0[2], b0[1])[0]; return [Math.min(a, b1), Math.max(a, b1)]; };
      var ext = behind.filter(function (d) { return !d.p.inShelf; }).map(function (d) {   // each one's width along the wall, in order; long gaps shortened
        var w0 = d.p.shelf ? span(d.p) : [d.u - CMU(cmOf(d.p, d.p.kind)[0]) / 2, d.u + CMU(cmOf(d.p, d.p.kind)[0]) / 2]; return { d: d, a: w0[0], b: w0[1] };
      }).sort(function (a, b) { return a.a - b.a; });
      var shift = {}, acc = 0, prevB = null;
      ext.forEach(function (e) { if (prevB != null && e.a - prevB > GAP) acc += e.a - prevB - GAP; shift[e.d.p.key] = acc; prevB = Math.max(prevB == null ? e.b : prevB, e.b); });
      behind.forEach(function (d) { if (d.p.inShelf) shift[d.p.key] = shift[d.p.inShelf.key] || 0; });
      var uMin = ext.length ? ext[0].a - CMU(30) : 0, uMax = ext.length ? prevB - acc + CMU(30) : W;
      var ix = vb[0] + 14, yb = H + Dz + 12, iw = (uMax - uMin) * es + 2 * pad, top0 = yb - CMU(215) * es - 2 * pad - lab;
      var EX = function (uu, key) { return ix + pad + (uu - (shift[key] || 0) - uMin) * es; }, EZ = function (zc) { return yb - pad - CMU(zc) * es; };
      sv('rect', { x: f1(ix), y: f1(top0), width: f1(iw), height: f1(yb - top0), rx: f1(7 * u), fill: LK.solid ? 'rgba(13,15,21,.88)' : 'rgba(10,14,30,.72)', stroke: 'rgba(255,255,255,.14)', 'stroke-width': 1 }, svg);
      var cid = pre + 'hdc', cpth = sv('clipPath', { id: cid }, defs);       // v44.6: what glows stays in its box (no light spilling onto the room)
      sv('rect', { x: f1(ix), y: f1(top0), width: f1(iw), height: f1(yb - top0), rx: f1(7 * u) }, cpth);
      var ig = sv('g', { 'clip-path': 'url(#' + cid + ')' }, svg);
      sv('rect', { x: f1(ix + pad), y: f1(EZ(215)), width: f1(iw - 2 * pad), height: f1(CMU(215) * es), fill: LK.solid ? '#4a4e58' : 'rgba(255,255,255,.08)' }, ig);   // a lighter wall: the black rears show on it
      sv('line', { x1: f1(ix + pad), y1: f1(EZ(0)), x2: f1(ix + iw - pad), y2: f1(EZ(0)), stroke: 'rgba(255,255,255,.28)', 'stroke-width': 1 }, ig);
      var il = sv('text', { x: f1(ix + pad), y: f1(top0 + pad + fs * .7), 'font-size': f1(fs * .78), class: 'whint' }, ig); il.textContent = 'HINTER DIR';
      var shelfD = behind.filter(function (d) { return d.p.shelf; });
      shelfD.concat(behind.filter(function (d) { return !d.p.shelf; })).forEach(function (d) {
        var p = d.p, st = d.st, on = !!st.on, c = st.color || '#9cc0ff', b2;
        if (p.shelf) {                                                      // the shelf: the picture at 120 × 200 cm
          var sp2 = span(p), sw2 = (sp2[1] - sp2[0]) * es * ART_W.shelfEnd, sh2 = sw2 * CROP.shelfEnd[3] / CROP.shelfEnd[2];   // v44.4: end-on, 40 × 200 cm
          var sx2 = EX((sp2[0] + sp2[1]) / 2, p.key) - sw2 / 2, sy2 = EZ(0) - sh2 * (1 - ART_FOOT.shelfEnd);
          var cu = p.rise ? m.f(p.rise.at[0], p.rise.at[1])[0] : sp2[0], side = cu > (sp2[0] + sp2[1]) / 2 ? 'l' : 'r';   // v44.6: the couch's side as seen facing that wall (the owner's photo), not mirrored
          if (on && !o.lite) sv('ellipse', { cx: f1(EX(side === 'r' ? sp2[1] : sp2[0], p.key) + (side === 'r' ? 1 : -1) * CMU(20) * es), cy: f1(EZ(120)), rx: f1(CMU(50) * es), ry: f1(CMU(150) * es), fill: grad(c, .42) }, ig);   // the wall beside it
          artEl(ig, 'shelfEnd', { on: on, color: c, side: side }, sx2, sy2, sw2, sh2); b2 = [sx2, sy2, sw2, sh2];
          paths[p.key] = null;
        } else if (p.inShelf || CROP[p.kind]) {                             // the purifier in its compartment, the rears on the floor
          var wcm = CMU(cmOf(p, p.kind)[0]) * es * (ART_W[p.kind] || 1), h = wcm * CROP[p.kind][3] / CROP[p.kind][2];
          var z0 = p.inShelf ? p.inShelf.cm : MOUNT[p.kind] || 0, bx = EX(d.u, p.key) - wcm / 2, by = EZ(z0) - h * (1 - (ART_FOOT[p.kind] || 0));
          if ((p.kind === 'purifier' || p.kind === 'homepod') && on && !o.lite) sv('ellipse', { cx: f1(EX(d.u, p.key)), cy: f1(by + h * .3), rx: f1(wcm * 1.1), ry: f1(h * .7), fill: grad(c, .5) }, ig);
          artEl(ig, p.kind, { on: on, color: c }, bx, by, wcm, h); b2 = [bx, by, wcm, h];
        } else return;
        boxes[p.key] = b2;
      });
    } else if (behind.length) {
      var bx0 = vb[0] + 18;
      behind.sort(function (a, b2) { return a.u - b2.u; }).forEach(function (d) {
        var p = d.p, st = d.st, on = !!st.on, c = st.color || '#9cc0ff', b2;
        if (isLine(p)) {
          var x1 = bx0, x2 = bx0 + 70;
          if (on && !o.lite) sv('line', { x1: x1, y1: ty + 22, x2: x2, y2: ty + 22, stroke: c, 'stroke-width': 12, opacity: .3, 'stroke-linecap': 'round' }, svg);
          sv('line', { x1: x1, y1: ty + 22, x2: x2, y2: ty + 22, stroke: on ? c : 'rgba(255,255,255,.35)', 'stroke-width': on ? 3 : 1.5, 'stroke-dasharray': on ? 'none' : '1 4', 'stroke-linecap': 'round' }, svg);
          b2 = [x1 - 6, ty + 10, 82, 24]; paths[p.key] = { d: pts([[x1, ty + 22], [x2, ty + 22]]), c: on ? c : 'rgba(255,255,255,.6)', w: on ? 3 : 1.5 }; bx0 += 94;
        } else if (CROP[p.kind]) {
          var wcm = CMU(cmOf(p, p.kind)[0]) * (ART_W[p.kind] || 1), h = wcm * CROP[p.kind][3] / CROP[p.kind][2];
          if (p.kind === 'purifier' && on) {                                // v44: running – its cyan light round it
            if (!o.lite) { var gid = pre + 'pug'; if (!defs.querySelector('#' + gid)) { var rg2 = sv('radialGradient', { id: gid }, defs); sv('stop', { offset: 0, 'stop-color': c, 'stop-opacity': .5 }, rg2); sv('stop', { offset: 1, 'stop-color': c, 'stop-opacity': 0 }, rg2); }
              sv('ellipse', { cx: f1(bx0 + wcm / 2), cy: f1(ty + 40 - h * .62), rx: f1(wcm * 1.25), ry: f1(h * .75), fill: 'url(#' + gid + ')' }, svg); }
          }
          artEl(svg, p.kind, { on: on, color: c }, bx0, ty + 40 - h, wcm, h); b2 = [bx0, ty + 40 - h, wcm, h]; bx0 += wcm + 18;
        } else return;
        boxes[p.key] = b2;
      });
      var hl = sv('text', { x: f1(bx0), y: f1(ty + 38), 'font-size': f1(fs * .85), class: 'whint' }, svg); hl.textContent = 'HINTER DIR';   // after them
    }
    // what ◀ ▶ walks, the chosen one outlined (not enlarged) and named below the room
    var order = wallOrder(g, r.id, o.state).filter(function (key) { return boxes[key]; });
    order.forEach(function (key) {
      var b = boxes[key], p = g.places.filter(function (x2) { return x2.key === key; })[0];
      hits.push({ p: p, st: sts[key], at: [b[0] + b[2] / 2, b[1] + b[3] / 2], r: Math.max(26 * u, Math.hypot(b[2], b[3]) / 2) });
    });
    var head = sv('text', { x: f1(vb[0] + 18), y: -22, 'font-size': f1(fs), class: 'whd' }, svg);
    head.textContent = r.name.toUpperCase() + (sd && !o.focus && here.some(function (p) { return p.kind === 'tv'; }) ? ' · TV-WAND' : '');
    var tw0 = o.temps && o.temps[r.id];                                     // v45: the room's temperature, warm while it heats
    if (tw0 && tw0.temp != null) { var hts = sv('tspan', { class: 'wtemp' + (tw0.heating ? ' heat' : '') }, head); hts.textContent = '  ' + String(tw0.temp).replace('.', ',') + ' °C' + (tw0.heating ? ' · heizt' : ''); }
    var hint = sv('text', { x: f1(vb[0] + vb[2] - 18), y: -22, 'text-anchor': 'end', 'font-size': f1(fs * .82), class: 'whint' }, svg);
    hint.textContent = o.hint || '';                                        // the page has its own hint line
    if (!order.length) { var none = sv('text', { x: f1(W / 2), y: f1(H / 2), 'text-anchor': 'middle', 'font-size': f1(fs * 1.1), class: 'wcap2' }, svg); none.textContent = 'Keine Geräte in diesem Raum'; }
    var fb2 = o.focus && boxes[o.focus];
    if (fb2) {
      var pad = 6 * u, fp = g.places.filter(function (x2) { return x2.key === o.focus; })[0], fst = sts[o.focus] || {};
      var ring = function (key) {
        var pq = paths[key], bq = boxes[key];
        if (pq) {                                                           // v43: along the rope (or strip) itself, not a box round it
          sv('polyline', { points: pq.d, fill: 'none', stroke: '#fff', 'stroke-width': pq.w + 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: .95 }, svg);
          sv('polyline', { points: pq.d, fill: 'none', stroke: '#0b0d14', 'stroke-width': pq.w + 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
          sv('polyline', { points: pq.d, fill: 'none', stroke: pq.c, 'stroke-width': pq.w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
        } else if (bq) sv('rect', { x: f1(bq[0] - pad), y: f1(bq[1] - pad), width: f1(bq[2] + 2 * pad), height: f1(bq[3] + 2 * pad), rx: f1(8 * u), class: 'wfoc' }, svg);
      };
      ring(o.focus);
      if (fp.kind === 'soundbar') g.places.forEach(function (q) {           // v43: its rear speakers belong to it – outlined with it
        if (q.room === fp.room && q.kind === 'rear' && boxes[q.key]) { ring(q.key); var rb = boxes[q.key]; sv('rect', { x: f1(rb[0] - pad), y: f1(rb[1] - pad), width: f1(rb[2] + 2 * pad), height: f1(rb[3] + 2 * pad), rx: f1(8 * u), class: 'wfoc2' }, svg); }
      });
      var cap = (fst.name || fp.label) + '  10 / 10 · aus', roomy = (head.textContent.length * .98 * fs + cap.length * .58 * fs) < vb[2] - 40;
      if (!roomy) {                                                         // narrow: the name goes under the room's – v45: and the view grows
        var up = fs * 1.5;                                                  //   upwards by one line, so the room's name is never cut off (TV)
        vb[1] -= up; vb[3] += up; svg.setAttribute('viewBox', vb.map(f1).join(' '));
        head.setAttribute('y', f1(-22 - up));
      }
      var t1 = sv('text', { x: f1(roomy ? vb[0] + vb[2] - 18 : vb[0] + 18), y: roomy ? -22 : -22 + fs * .15, 'text-anchor': roomy ? 'end' : 'start', 'font-size': f1(fs * 1.05), class: 'wcap' }, svg);
      t1.textContent = fst.name || fp.label;
      var t2 = sv('tspan', { class: 'wcap2', 'font-weight': 400 }, t1);
      t2.textContent = '  ' + (order.indexOf(o.focus) + 1) + ' / ' + order.length + (fst.off ? ' · nicht erreichbar' : fst.busy ? ' · läuft' : fst.on ? ' · an' : ' · aus');
      hint.textContent = '';
    }
    svg.order = order;
    if (o.hit) hits.forEach(function (h) { o.hit(h.p, h.st, h.at, svg, h.r); });
    return svg;
  }
  /** How wide each picture is for the device's real front width (the picture also shows a controller, a dock, feet …),
   * and how much of its height is below its standing line. */
  var ART_W = { homepod: 68 / 58, shelfEnd: 28 / 20, shelf: 64 / 60, purifier: 60 / 46, tallcab: 28 / 24, xboxflat: 138 / 112, tv: 176 / 168, xbox: 136 / 52, robot: 136 / 116, syncbox: 90 / 78, sonos: 62 / 48, soundbar: 190 / 166, bulb: 92 / 82, rear: 64 / 38 };
  var ART_FOOT = { homepod: .09, shelfEnd: .02, shelf: .02, purifier: .05, tallcab: .01, xboxflat: .04, tv: .03, robot: .08, xbox: .03, rear: .04, sonos: .04, soundbar: .18, bulb: 0, syncbox: .1 };

  /** Doors: the gaps in the inner walls (for the tile look, a little bridge between two rooms). */
  function doors(g) {
    var fb = flatBox(g), lines = {}, out = [];
    g.walls.forEach(function (w) {
      var vert = w[0] === w[2], key = (vert ? 'v' : 'h') + (vert ? w[0] : w[1]);
      if (vert ? (w[0] <= fb[0] || w[0] >= fb[2]) : (w[1] <= fb[1] || w[1] >= fb[3])) return;
      (lines[key] = lines[key] || []).push(vert ? [Math.min(w[1], w[3]), Math.max(w[1], w[3])] : [Math.min(w[0], w[2]), Math.max(w[0], w[2])]);
    });
    Object.keys(lines).forEach(function (key) {
      var segs = lines[key].sort(function (a, b) { return a[0] - b[0]; }), c = +key.slice(1), vert = key[0] === 'v';
      for (var i = 1; i < segs.length; i++) {
        var a = segs[i - 1][1], b = segs[i][0];
        if (b - a < 30) continue;
        out.push(vert ? [c - 9, a + 8, 18, b - a - 16] : [a + 8, c - 9, b - a - 16, 18]);
      }
    });
    return out;
  }

  /** 3D: low glass walls in short pieces (sorted with the devices, far to near); a bright rim on top. */
  function walls3d(g, k, svg, items, tint) {
    var TH = 7, WH = LK.wallH;
    g.walls.forEach(function (w, wi) {
      var vert = w[0] === w[2], c0 = vert ? w[0] : w[1];
      var lo = (vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2])) - TH, hi = (vert ? Math.max(w[1], w[3]) : Math.max(w[0], w[2])) + TH;
      var cnt = Math.max(1, Math.ceil((hi - lo) / 60)), wins = (g.windows || []).filter(function (x) { return x[0] === wi; });
      var w0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
      for (var j = 0; j < cnt; j++) (function (j) {
        var p0 = lo + (hi - lo) * j / cnt, p1 = lo + (hi - lo) * (j + 1) / cnt;
        var bx = vert ? [c0 - TH, p0, c0 + TH, p1] : [p0, c0 - TH, p1, c0 + TH], cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
        items.push({ d: P(k, cx, cy, 0)[2], wall: function () {
          [[0, -1, [[bx[0], bx[1]], [bx[2], bx[1]]], !vert || j === 0], [0, 1, [[bx[2], bx[3]], [bx[0], bx[3]]], !vert || j === cnt - 1],
            [-1, 0, [[bx[0], bx[3]], [bx[0], bx[1]]], vert || j === 0], [1, 0, [[bx[2], bx[1]], [bx[2], bx[3]]], vert || j === cnt - 1]].forEach(function (f) {
            if (!f[3]) return;
            var m = [(f[2][0][0] + f[2][1][0]) / 2, (f[2][0][1] + f[2][1][1]) / 2];
            if (P(k, m[0] + f[0], m[1] + f[1], 0)[2] <= P(k, m[0], m[1], 0)[2]) return;
            var sx = f[0] * k.c - f[1] * k.s, lit = .5 - .5 * sx;
            var q = [P(k, f[2][0][0], f[2][0][1], 0), P(k, f[2][1][0], f[2][1][1], 0), P(k, f[2][1][0], f[2][1][1], WH), P(k, f[2][0][0], f[2][0][1], WH)];
            sv('polygon', { points: pts(q), fill: 'rgba(' + (tint || '205,222,255') + ',' + (.1 + .12 * lit).toFixed(2) + ')' }, svg);
            if ((vert && f[0]) || (!vert && f[1])) wins.forEach(function (ow) {
              var a1 = Math.max(w0 + ow[1], p0), b1 = Math.min(w0 + ow[2], p1);
              if (b1 <= a1) return;
              var pl = vert ? f[2][0][0] : f[2][0][1];
              var gq = vert ? [[pl, a1, 12], [pl, b1, 12], [pl, b1, WH - 8], [pl, a1, WH - 8]] : [[a1, pl, 12], [b1, pl, 12], [b1, pl, WH - 8], [a1, pl, WH - 8]];
              sv('polygon', { points: pts(gq.map(function (v) { return P(k, v[0], v[1], v[2]); })), fill: 'rgba(150,215,255,.32)' }, svg);
            });
          });
          sv('polygon', { points: pts([[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]]].map(function (v) { return P(k, v[0], v[1], WH); })), fill: 'rgba(240,246,255,.82)' }, svg);
        } });
      })(j);
    });
  }

  /** v43: how high a solid wall is here – full at the back, lower towards us (a doll's house, so the rooms stay in view). */
  function wallAt(g, k, x, y) {
    if (!LK.solid) return LK.wallH || 0;
    var R0 = Math.hypot(g.w, g.h) / 2, d = P(k, x, y, 0)[2], f = Math.min(1, Math.max(0, (R0 - d) / (1.6 * R0)));
    if (LOWF) return LK.wallH * (.07 + .93 * Math.pow(f, 1.7));            // v49: a page's plan – the near walls only a low edge
    return LK.wallH * (.22 + .78 * f);
  }
  /** v43: the dark look's walls (as v37.11/v40): solid, matte, lit from one side, a lighter top; windows as dark glass. */
  function wallsSolid(g, k, svg, items, tint) {
    var TH = 12, H = function (x, y) { return wallAt(g, k, x, y); };
    var shade = function (nx, ny) {
      var sx = nx * k.c - ny * k.s, q = Math.max(0, Math.min(1, .5 - .5 * sx)), lo = [31, 33, 39], hi = [60, 64, 74];
      return 'rgb(' + lo.map(function (v, i) { return Math.round(v + (hi[i] - v) * q); }).join(',') + ')';
    };
    g.walls.forEach(function (w, wi) {
      var vert = w[0] === w[2], c0 = vert ? w[0] : w[1];
      var lo = (vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2])) - TH, hi = (vert ? Math.max(w[1], w[3]) : Math.max(w[0], w[2])) + TH;
      var cnt = Math.max(1, Math.ceil((hi - lo) / 40)), wins = (g.windows || []).filter(function (x) { return x[0] === wi; });
      var w0 = vert ? Math.min(w[1], w[3]) : Math.min(w[0], w[2]);
      for (var j = 0; j < cnt; j++) (function (j) {
        var p0 = lo + (hi - lo) * j / cnt - (j ? .9 : 0), p1 = lo + (hi - lo) * (j + 1) / cnt + (j < cnt - 1 ? .9 : 0);
        var bx = vert ? [c0 - TH, p0, c0 + TH, p1] : [p0, c0 - TH, p1, c0 + TH], cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
        items.push({ d: P(k, cx, cy, 0)[2], wall: function () {
          [[0, -1, [[bx[0], bx[1]], [bx[2], bx[1]]], !vert || j === 0], [0, 1, [[bx[2], bx[3]], [bx[0], bx[3]]], !vert || j === cnt - 1],
            [-1, 0, [[bx[0], bx[3]], [bx[0], bx[1]]], vert || j === 0], [1, 0, [[bx[2], bx[1]], [bx[2], bx[3]]], vert || j === cnt - 1]].forEach(function (f) {
            if (!f[3]) return;
            var m = [(f[2][0][0] + f[2][1][0]) / 2, (f[2][0][1] + f[2][1][1]) / 2];
            if (P(k, m[0] + f[0], m[1] + f[1], 0)[2] <= P(k, m[0], m[1], 0)[2]) return;      // faces away from us
            var col = shade(f[0], f[1]), a = f[2][0], b = f[2][1];
            sv('polygon', { points: pts([P(k, a[0], a[1], 0), P(k, b[0], b[1], 0), P(k, b[0], b[1], H(b[0], b[1])), P(k, a[0], a[1], H(a[0], a[1]))]), fill: col, stroke: col, 'stroke-width': .8, 'stroke-linejoin': 'round' }, svg);
            if ((vert && f[0]) || (!vert && f[1])) wins.forEach(function (ow) {                 // windows: dark glass on the side we see
              var a1 = Math.max(w0 + ow[1], p0), b1 = Math.min(w0 + ow[2], p1), pl = vert ? a[0] : a[1];
              if (b1 <= a1 || H(vert ? pl : a1, vert ? a1 : pl) < 40) return;
              var gq = (vert ? [[pl, a1, 22], [pl, b1, 22], [pl, b1, H(pl, b1) - 12], [pl, a1, H(pl, a1) - 12]] : [[a1, pl, 22], [b1, pl, 22], [b1, pl, H(b1, pl) - 12], [a1, pl, H(a1, pl) - 12]]);
              sv('polygon', { points: pts(gq.map(function (v) { return P(k, v[0], v[1], v[2]); })), fill: tint ? 'rgba(' + tint + ',.45)' : '#3e4a68', stroke: '#56658c', 'stroke-width': .6 }, svg);
            });
          });
          sv('polygon', { points: pts([[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]]].map(function (v) { return P(k, v[0], v[1], H(v[0], v[1])); })), fill: '#4a4f5a', stroke: '#4a4f5a', 'stroke-width': .8, 'stroke-linejoin': 'round' }, svg);
        } });
      })(j);
    });
  }

  /** v44: the outline round a set of points (the side view of a cylinder). */
  function hull(q) {
    var s = q.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }), lo = [], up = [];
    var cr = function (o2, a, b) { return (a[0] - o2[0]) * (b[1] - o2[1]) - (a[1] - o2[1]) * (b[0] - o2[0]); };
    s.forEach(function (p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
    for (var i = s.length - 1; i >= 0; i--) { var p = s[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k; }); }

  /** The fixed angle that shows the flat best in a box of aspect w/h (flat looks: always north up). */
  function bestAngle(g, tilt, places, aspect, near) {
    if (LK.flat) return near != null ? near : 0;
    var top = null;
    for (var i = 0; i < 24; i++) {
      var a = Math.floor(i / 6) * 90 + 20 + (i % 6) * 10;
      if (near != null && Math.abs(((a - near) % 360 + 540) % 360 - 180) > 50) continue;   // stay with the side we look from
      var view = { a: a, tilt: tilt }, vb = wantVB(g, view, null, true), s = Math.min(1000 * aspect / vb[2], 1000 / vb[3]);
      var q = places.map(function (p) { var h = proj(g, view, p[0], p[1], lift()); return [h[0] * s, h[1] * s]; }), pen = 0;
      for (var x = 0; x < q.length; x++) for (var y = x + 1; y < q.length; y++) { var d = Math.hypot(q[x][0] - q[y][0], q[x][1] - q[y][1]); if (d < 70) pen += (70 - d) * (70 - d); }
      var sc = s * 1000 - pen * .4;
      if (!top || sc > top.sc) top = { a: a, sc: sc };
    }
    return top ? top.a : VIEW_A;
  }

  window.Plan3D = {
    render: render, art: art, wall: wall, roomPoint: function (g, view, id) { var r = roomOf(g, id); return r ? proj(g, view, r.x + r.w / 2, r.y + r.h / 2, 0) : null; }, wallOrder: wallOrder, wantVB: wantVB, mix: mix, KIND_IC: KIND_IC, ICONS: PIC, posOf: posOf, bestAngle: bestAngle, look: look, devices: devices,
    looks: [['dunkel', 'Dunkel 3D'], ['linie', 'Linie'], ['glas', 'Glas 3D'], ['karte', 'Karte']],
    deviceStyles: [['echt', 'Echt'], ['symbole', 'Symbole']],
    /** Is the current look flat (seen from straight above, turned only in steps of 90°)? */
    isFlat: function () { return !!LK.flat; },
    VIEW_A: VIEW_A
  };
})();
