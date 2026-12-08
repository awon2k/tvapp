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
    linie: { flat: true },
    glas: { flat: false, wallH: 54, lift: 62, slab: 14 },
    karte: { flat: true, tiles: true }
  };
  var LOOK = 'glas', LK = LOOKS[LOOK], DEV = 'echt';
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
    robot: '<circle cx="12" cy="12.5" r="8.5"/><circle cx="12" cy="8.6" r="2.4"/><path d="M5.3 16a8.5 8.5 0 0 0 13.4 0"/>'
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
        '<rect x="140" y="18" width="50" height="88" rx="6" fill="url(#' + id + 'w)" stroke="#3a3f49"/><circle cx="165" cy="70" r="13" fill="#0e0f13" stroke="#3a3f49"/>' +
        '<rect x="8" y="70" width="166" height="22" rx="9" fill="url(#' + id + 'f)" stroke="#454a55"/>' +
        '<rect x="12" y="74" width="158" height="15" rx="7" fill="url(#' + id + 'p)"/>' +
        '<path d="M18 71.5h146" stroke="#fff" stroke-width="1" opacity=".2"/>' +
        '<circle cx="160" cy="88" r="1.8" fill="' + (on ? '#86e3a4' : '#59606e') + '"/>';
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
    // Philips Hue Play HDMI Sync Box 8K: a flat black box, its light edge in front glows in the colour it sends out
    syncbox: function (id, c, on, o) {
      return '<defs><filter id="' + id + 'b" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="6"/></filter></defs>' +
        (on && o.fx ? '<path d="M66 84L156 74" stroke="' + c + '" stroke-width="14" opacity=".6" filter="url(#' + id + 'b)"/>' : '') +
        '<ellipse cx="110" cy="88" rx="52" ry="6" fill="#000" opacity=".35"/>' +
        '<path d="M64 76L154 66V75L64 85Z" fill="#15171c" stroke="#3a3f49" stroke-width=".6"/>' +
        '<path d="M48 62Q46 58 52 57L136 50Q142 50 145 53L157 64Q159 67 154 67L66 76Q62 76 60 73Z" fill="#23262d" stroke="#454a55" stroke-width=".7"/>' +
        '<path d="M60 62L138 55" stroke="#fff" stroke-width="1" opacity=".12"/>' +
        '<path d="M70 80L150 71" stroke="' + (on ? c : '#5b606b') + '" stroke-width="2.4" stroke-linecap="round"/>' +
        '<circle cx="146" cy="60" r="1.5" fill="' + (on ? '#e8ecf3' : '#6c7280') + '"/>';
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
  var CROP = { syncbox: [44, 44, 122, 50], bulb: [54, 6, 92, 114], ambi: [34, 6, 132, 104], rope: [10, 18, 176, 96], strip: [2, 40, 186, 40], tv: [12, 6, 176, 114],
    soundbar: [4, 14, 190, 96], rear: [72, 26, 64, 92], robot: [32, 44, 136, 72], xbox: [60, 6, 136, 114], sonos: [74, 4, 62, 114] };
  var SIZE = { bulb: 46, soundbar: 190, rear: 40, xbox: 90, robot: 86, sonos: 44, tv: 200, syncbox: 66 };
  var MINPX = { bulb: 26, soundbar: 52, rear: 18, xbox: 34, robot: 36, sonos: 22, tv: 60, syncbox: 28 };
  var artN = 0;
  /** The device's picture as SVG markup (viewBox 0 0 200 120). o: {color, on, fx (soft blur glows), go (robot away from its dock)}. */
  function art(kind, o) {
    o = o || {};
    var f = ART[kind];
    return f ? f('pa' + (++artN) + '-', o.color || '#ffd27a', !!o.on, o) : '';
  }
  /** The picture as an element of w × h (plan units), its box at x, y. */
  function artEl(par, kind, o, x, y, w, h) {
    var cr = CROP[kind] || [0, 0, 200, 120];
    var e = sv('svg', { x: f1(x), y: f1(y), width: f1(w), height: f1(h), viewBox: cr.join(' '), class: 'part', preserveAspectRatio: 'xMidYMid meet', overflow: 'visible' }, par);
    try { e.innerHTML = art(kind, o); } catch (er) { /* very old WebView: no picture */ }
    return e;
  }

  var KIND_IC = { bulb: 'bulb', ambi: 'ambi', rope: 'rope', strip: 'strip', tv: 'tv', soundbar: 'soundbar', rear: 'rear', xbox: 'xbox', sonos: 'sonos', robot: 'robot' };

  var CSS = '.p3{display:block;width:100%;height:auto;overflow:visible;-webkit-user-select:none;user-select:none}' +
    '.p3 *{vector-effect:non-scaling-stroke}.p3 .pic *,.p3 .parc,.p3 .part *{vector-effect:none}' +
    '.p3 .pin .pbg{fill:rgba(46,54,84,.94);stroke:rgba(255,255,255,.3);stroke-width:1}.p3 .pin.on .pbg{fill:rgba(255,255,255,.94);stroke:var(--c);stroke-width:2.5}' +
    '.p3 .pin.gone .pbg{fill:rgba(46,54,84,.5);stroke-dasharray:3 3}.p3 .pin.gone .part{opacity:.45}.p3 .sprite.gone{opacity:.45}.p3 .sprite.quiet{opacity:.6}' +
    '.p3 .sfoc{fill:none;stroke:#fff;stroke-width:2.4}' +
    '.p3 .pw{fill:none;stroke:rgba(236,242,255,.78);stroke-linecap:round;stroke-linejoin:round}' +
    '.p3 .pwin{fill:none;stroke:#9ad4ff;stroke-linecap:butt;opacity:.9}' +
    '.p3 .pfl{fill:rgba(255,255,255,.035)}.p3 .pfl.foc{fill:rgba(255,255,255,.075)}' +
    '.p3 .pname{font-family:inherit;font-weight:600;fill:rgba(255,255,255,.46);pointer-events:none}.p3 .pname.lit{fill:rgba(255,255,255,.9)}' +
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
    '@keyframes p3spin{to{transform:rotate(360deg)}}@keyframes p3wave{0%{transform:scale(.7);opacity:.85}100%{transform:scale(1.7);opacity:0}}' +
    '@keyframes p3eq{from{transform:scaleY(.3)}to{transform:scaleY(1)}}';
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
   *   ambient (the screensaver: what is off stays small and quiet), look, devices, id }
   */
  function render(g, o) {
    style();
    if (o.look) look(o.look);
    if (o.devices) devices(o.devices);
    var view = o.view || { a: VIEW_A, tilt: 54 }, focus = o.focus || null, state = o.state, k = cam(g, view);
    var vb = o.vb || wantVB(g, view, focus, o.ring), pre = o.id || 'p3', real = DEV === 'echt';
    var S = o.box && o.box[0] && o.box[1] ? Math.min(o.box[0] / vb[2], o.box[1] / vb[3]) : 560 / vb[2], u = 1 / S;
    var R = (o.pin || 17) * u, fs = (o.font || 11) * u;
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
        sv('polygon', { points: pts([a0, b0, P(k, q0[0], q0[1], -LK.slab), P(k, p0[0], p0[1], -LK.slab)]), fill: tint ? 'rgba(' + tint + ',.16)' : 'rgba(150,180,255,.12)', stroke: 'rgba(255,255,255,.18)', 'stroke-width': 1 }, svg);
      }
    }
    var floor = sv('g', { transform: mtx(0) }, svg);
    var gap = LK.tiles ? 7 : 0, rad = LK.tiles ? 26 : 0;
    g.rooms.forEach(function (r) {
      var cp = sv('clipPath', { id: pre + 'c-' + r.id }, defs), on = hl === r.id;
      sv('rect', { x: r.x + gap, y: r.y + gap, width: r.w - 2 * gap, height: r.h - 2 * gap, rx: rad }, cp);
      var f = sv('rect', { x: r.x + gap, y: r.y + gap, width: r.w - 2 * gap, height: r.h - 2 * gap, rx: rad, class: 'pfl' + (on ? ' foc' : '') }, floor);
      if (LK.tiles) { f.setAttribute('style', 'fill:rgba(' + (tint || HUE[r.id] || '140,160,220') + ',' + (on ? .3 : .17) + ')'); f.setAttribute('stroke', 'rgba(255,255,255,.1)'); }
      else if (tint) f.setAttribute('style', 'fill:rgba(' + tint + ',' + (on ? .16 : .08) + ')');
      else if (!LK.flat) f.setAttribute('style', 'fill:rgba(150,180,255,' + (on ? .14 : .07) + ')');
    });
    if (LK.tiles) doors(g).forEach(function (d) { sv('rect', { x: d[0], y: d[1], width: d[2], height: d[3], style: 'fill:rgba(' + (tint || '150,170,220') + ',.14)' }, floor); });
    // the light of what is on, on its room's floor
    g.places.forEach(function (p) {
      var st = sts[p.key];
      if (p.mode !== 'licht' || !st || !st.on) return;
      var id = pre + 'g' + (n++), pos = posOf(p, st), kk = .35 + .65 * ((st.b == null ? 80 : st.b) / 100);
      var gr = sv('radialGradient', { id: id }, defs);
      sv('stop', { offset: 0, 'stop-color': st.color, 'stop-opacity': (.55 * kk).toFixed(2) }, gr);
      sv('stop', { offset: .5, 'stop-color': st.color, 'stop-opacity': (.16 * kk).toFixed(2) }, gr);
      sv('stop', { offset: 1, 'stop-color': st.color, 'stop-opacity': 0 }, gr);
      sv('circle', { cx: pos[0], cy: pos[1], r: p.kind === 'bulb' ? 360 : 250, fill: 'url(#' + id + ')', 'clip-path': 'url(#' + pre + 'c-' + p.room + ')' }, floor);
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
      var st = sts[p.key];
      if (!st || (o.skip && o.skip(p))) return;
      var at = posOf(p, st), inside = st.at && g.rooms.filter(function (x) { return at[0] >= x.x && at[0] <= x.x + x.w && at[1] >= x.y && at[1] <= x.y + x.h; })[0];
      var r = inside || roomOf(g, p.room) || { x: fb[0], y: fb[1], w: fb[2] - fb[0], h: fb[3] - fb[1] };   // the robot: the room it is in now
      var dv = { p: p, st: st, r: r, a: [Math.max(r.x + 4, Math.min(r.x + r.w - 4, at[0])), Math.max(r.y + 4, Math.min(r.y + r.h - 4, at[1]))], members: [] };
      devs.push(dv); byKey[p.key] = dv;
    });
    var nodes = [], objs = [];
    devs.forEach(function (dv) {
      var p = dv.p, st = dv.st, line = isLine(p), robotGo = p.kind === 'robot' && st.busy;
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
    if (o.labels !== false) g.rooms.forEach(function (r) {
      var anc = devs.filter(function (dv) { return dv.r === r; }).map(function (dv) { return dv.a; });
      var spot = function (c2) {
        var sc = P(k, c2[0], c2[1], 0), cc = P(k, r.x + r.w / 2, r.y + r.h / 2, 0), sx = cc[0] > sc[0] ? 1 : -1, sy = cc[1] > sc[1] ? 1 : -1;
        var off = 14 * u + gap * .7, tx = sc[0] + sx * off, ty = sc[1] + sy * off + (sy > 0 ? fs * .8 : 0), w = r.name.length * fs * .82;
        return { x0: sx > 0 ? tx : tx - w, x1: sx > 0 ? tx + w : tx, y: ty, sx: sx, tx: tx };
      };
      var clear = function (c2, q) { var s2 = spot(c2); return s2.x1 < q.x0 - fs || s2.x0 > q.x1 + fs || Math.abs(s2.y - q.y) > fs * 1.6; };
      var c = labelSpot(k, r, anc, r.name.length * fs * .82 + 30 * u, fs * 2, real ? 40 * u : R * 1.6, labels.map(function (l) { return l.box; }), clear);
      var s1 = spot(c), tx = s1.tx, ty = s1.y, sx = s1.sx;
      labels.push({ r: r, x: tx, y: ty, anchor: sx > 0 ? 'start' : 'end', box: s1 });
      for (var q = 0; q < r.name.length; q += 2) fixed.push([tx + sx * (q + 1) * fs * .82, ty - fs * .35, fs * .9]);   // pins keep off the name
    });
    spread(k, nodes, fixed, R);
    labels.forEach(function (lb) {
      var lit = g.places.some(function (p) { var s2 = p.room === lb.r.id && p.mode === 'licht' && sts[p.key]; return s2 && s2.on; });
      var t = sv('text', { x: f1(lb.x), y: f1(lb.y), class: 'pname' + (lit || hl === lb.r.id ? ' lit' : ''), 'text-anchor': lb.anchor, 'font-size': f1(fs), 'letter-spacing': f1(fs * .2) }, svg);
      t.textContent = lb.r.name.toUpperCase();
    });

    var items = [], hits = [], tag = null;
    objs.forEach(function (dv) {
      var c = dv.at || posOf(dv.p, dv.st);
      items.push({ d: P(k, c[0], c[1], 0)[2] - .5 - ((dv.kind || dv.p.kind) === 'tv' && real ? 40 : 0), obj: dv });   // a TV behind its soundbar
    });
    nodes.forEach(function (nd) {
      var b = P(k, nd.a[0], nd.a[1], 0), q = P(k, nd.q[0], nd.q[1], 0);
      items.push({ d: b[2], nd: nd, base: b, pinBase: q, head: [q[0], q[1] - lift() * k.st] });
    });
    if (!LK.flat) walls3d(g, k, svg, items, tint);
    items.sort(function (m, n2) { return m.d - n2.d; });
    var ctx = { k: k, u: u, R: R, mtx: mtx, grad: grad, lite: !!o.lite, focus: focus, real: real, pre: pre, defs: defs, trailDir: tdir, quiet: !!o.ambient, extraHits: [] };
    items.forEach(function (it) {
      if (it.wall) { it.wall(); return; }
      if (it.obj) {
        var h = drawObject(svg, ctx, it.obj);
        if (h && real) hits.push({ p: it.obj.p, st: it.obj.st, at: h.at, r: h.r });
        if (h && focus === it.obj.p.key && real) tag = { at: h.top, name: it.obj.st.name || it.obj.p.label };
        return;
      }
      hits.push(drawPin(svg, ctx, it));
    });
    if (tag) {                                                              // Echt: the chosen device's name above it
      var tf = fs * 1.15, tw = tag.name.length * tf * .56 + tf * 1.6, th = tf * 2, tx = tag.at[0], ty = tag.at[1] - th * .75 - 6 * u;
      var tg = sv('g', { class: 'ltag', transform: 'translate(' + f1(tx) + ' ' + f1(ty) + ')' }, svg);
      sv('rect', { x: f1(-tw / 2), y: f1(-th / 2), width: f1(tw), height: f1(th), rx: f1(th / 2) }, tg);
      var tt = sv('text', { y: f1(tf * .36), 'text-anchor': 'middle', 'font-size': f1(tf) }, tg); tt.textContent = tag.name;
    }
    hits = hits.concat(ctx.extraHits);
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
    var w = Math.max(real, MINPX[kind] * u), h = w * cr[3] / cr[2], r = dv.r, at = dv.at || posOf(p, st), side = Math.abs(k.s) > .5;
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
      var pad = Math.max(w * .05, 4 * u), kk = .45 + .55 * ((amb.st.b == null ? 80 : amb.st.b) / 100), ac = amb.st.color || '#b48cff';
      if (!x.lite) sv('rect', { x: f1(bx[0] - pad * 2), y: f1(bx[1] - pad * 2), width: f1(w + pad * 4), height: f1(h * .86 + pad * 4), rx: f1(pad * 3), fill: 'none', stroke: ac, 'stroke-width': 10, opacity: (.3 * kk).toFixed(2) }, g);
      sv('rect', { x: f1(bx[0] - pad), y: f1(bx[1] - pad), width: f1(w + pad * 2), height: f1(h * .86 + pad * 2), rx: f1(pad * 1.5), fill: 'none', stroke: ac, 'stroke-width': 3, opacity: kk.toFixed(2) }, g);
    }
    if (st.busy) sv('ellipse', { cx: f1(bottom[0]), cy: f1(bottom[1] - (LK.flat ? h * .2 : 0)), rx: f1(w * .62), ry: f1(w * .62 * (LK.flat ? .9 : k.ct * .6)), class: 'busy' }, g);
    if (foc) sv('rect', { x: f1(bx[0] - 5 * u), y: f1(bx[1] - 5 * u), width: f1(w + 10 * u), height: f1(h + 10 * u), rx: f1(8 * u), class: 'sfoc' }, g);
    artEl(g, kind, { color: c, on: on, go: st.busy, back: back }, bx[0], bx[1], w, h);
    if (kind === 'sonos' && on) [1, 2].forEach(function (i) { sv('circle', { cx: f1(top[0]), cy: f1(bx[1] + h * .45), r: f1(Math.max(w, 14 * u) * .9), class: 'wave' + (i === 2 ? ' w2' : '') }, g); });
    if (kind === 'bulb' && on && st.b != null) { var ag = sv('g', { transform: 'translate(' + f1(top[0]) + ' ' + f1(bx[1] + h * .4) + ')' }, g); arc(ag, Math.max(w, h) * .62, st.b, 2.2 * u); }
    var hit = { at: [bx[0] + w / 2, bx[1] + h / 2], top: top, r: Math.max(R * .9, Math.min(R * 2.4, Math.max(w, h) / 2)) };
    if (amb && !amb.p.device) x.extraHits.push({ p: amb.p, st: amb.st, at: [top[0] - w * .3, bx[1] + h * .15], r: Math.max(R * .8, w * .18) });
    return hit;
  }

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
    render: render, art: art, wantVB: wantVB, mix: mix, KIND_IC: KIND_IC, ICONS: PIC, posOf: posOf, bestAngle: bestAngle, look: look, devices: devices,
    looks: [['linie', 'Linie'], ['glas', 'Glas 3D'], ['karte', 'Karte']],
    deviceStyles: [['echt', 'Echt'], ['symbole', 'Symbole']],
    /** Is the current look flat (seen from straight above, turned only in steps of 90°)? */
    isFlat: function () { return !!LK.flat; },
    VIEW_A: VIEW_A
  };
})();
