/* TV2K – product pictures for the device card: each device drawn as it really looks (no logos),
 * lit in its own colour when it is on. Drawn, not photos, so they work offline and fit the glass look. */
(function () {
  'use strict';
  var n = 0;
  function shade(hex, k) {                                                     // darker (k < 1) or lighter (k > 1) version of a colour
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    var v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    var f = function (c) { c = k < 1 ? c * k : c + (255 - c) * (k - 1); return Math.max(0, Math.min(255, Math.round(c))); };
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }

  var ART = {
    // Govee Wi-Fi bulb (A19, E27): frosted glass that takes the light colour, white neck, metal thread
    bulb: function (id, c, on) {
      var glass = on ? '<stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="' + shade(c, 1.45) + '"/><stop offset="1" stop-color="' + c + '"/>'
        : '<stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#eef1f5"/><stop offset="1" stop-color="#c9d0da"/>';
      return '<defs><radialGradient id="' + id + 'g" cx=".42" cy=".36" r=".7">' + glass + '</radialGradient>' +
        '<linearGradient id="' + id + 'm" x2="1"><stop offset="0" stop-color="#8d96a3"/><stop offset=".45" stop-color="#eef1f5"/><stop offset="1" stop-color="#7e8794"/></linearGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="10"/></filter></defs>' +
        (on ? '<circle cx="100" cy="50" r="44" fill="' + c + '" opacity=".55" filter="url(#' + id + 'b)"/>' : '') +
        '<path d="M100 10C127 10 141 30 141 50 141 68 129 78 122 90H78C71 78 59 68 59 50 59 30 73 10 100 10Z" fill="url(#' + id + 'g)"/>' +
        '<path d="M80 52C78 36 88 24 101 21" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>' +
        '<rect x="78" y="88" width="44" height="9" rx="3" fill="#f3f5f8"/>' +
        '<rect x="83" y="97" width="34" height="15" rx="2" fill="url(#' + id + 'm)"/>' +
        '<path d="M83 101.5h34M83 106h34" stroke="#6f7884" stroke-width="1.3" opacity=".7"/>' +
        '<path d="M92 112h16l-3 5h-10z" fill="#3a3f48"/>';
    },
    // TV backlight with camera: a light strip round the back of the TV, a small camera on top
    ambi: function (id, c, on) {
      var col = on ? c : '#9aa3b2';
      return '<defs><filter id="' + id + 'b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>' +
        '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2e3546"/><stop offset=".5" stop-color="#0c0e15"/><stop offset="1" stop-color="#05060a"/></linearGradient></defs>' +
        (on ? '<rect x="36" y="18" width="128" height="76" rx="6" fill="none" stroke="' + col + '" stroke-width="18" opacity=".8" filter="url(#' + id + 'b)"/>' : '') +
        '<rect x="44" y="24" width="112" height="64" rx="3" fill="none" stroke="' + col + '" stroke-width="2.5" opacity="' + (on ? 1 : .6) + '"/>' +
        '<rect x="40" y="20" width="120" height="72" rx="3" fill="url(#' + id + 's)" stroke="#2b2f38" stroke-width="1.5"/>' +
        '<path d="M48 26h44l-22 58H48z" fill="#fff" opacity=".05"/>' +
        '<rect x="88" y="11" width="24" height="10" rx="4" fill="#1d2027" stroke="#3a3f4a"/><circle cx="100" cy="16" r="3" fill="#4a6aa8"/><circle cx="99" cy="15" r="1" fill="#cfe0ff"/>' +
        '<path d="M86 92l-6 14h40l-6-14z" fill="#22252d"/>';
    },
    // neon rope: a soft silicone tube, glowing all along when on
    rope: function (id, c, on) {
      var d = 'M24 86C44 30 70 24 88 54S128 98 148 62 170 22 180 30';
      return '<defs><filter id="' + id + 'b" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="7"/></filter></defs>' +
        (on ? '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="22" stroke-linecap="round" opacity=".7" filter="url(#' + id + 'b)"/>' : '') +
        '<path d="' + d + '" fill="none" stroke="' + (on ? shade(c, 1.15) : '#dfe4ec') + '" stroke-width="11" stroke-linecap="round"/>' +
        '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="' + (on ? .85 : .6) + '"/>' +
        '<rect x="14" y="84" width="18" height="12" rx="3" fill="#e9edf2" stroke="#b9c1cc"/><path d="M23 96v14" stroke="#cfd5de" stroke-width="3"/>';
    },
    // LED strip with its little controller (H6125, Bluetooth)
    strip: function (id, c, on) {
      var leds = '', i;
      for (i = 0; i < 9; i++) leds += '<rect x="' + (44 + i * 15) + '" y="57" width="7" height="6" rx="1" fill="' + (on ? shade(c, 1.3) : '#f6f1e3') + '" stroke="#c9c2ad" stroke-width=".6"/>';
      return '<defs><filter id="' + id + 'b" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="8"/></filter></defs>' +
        (on ? '<rect x="36" y="44" width="148" height="32" rx="12" fill="' + c + '" opacity=".75" filter="url(#' + id + 'b)"/>' : '') +
        '<rect x="38" y="52" width="146" height="16" rx="3" fill="#f4f5f7" stroke="#cdd2da"/>' + leds +
        '<path d="M38 60H24" stroke="#d6dbe2" stroke-width="3"/>' +
        '<rect x="6" y="50" width="20" height="22" rx="4" fill="#1f2229" stroke="#3b404b"/><circle cx="16" cy="61" r="4" fill="#2d323c" stroke="#59606e"/>';
    },
    // large TV on two slim feet
    tv: function (id, c, on) {
      return '<defs><linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1">' +
        (on ? '<stop offset="0" stop-color="#7aa7ff"/><stop offset=".5" stop-color="#5a3fd0"/><stop offset="1" stop-color="#1d2a6e"/>'
          : '<stop offset="0" stop-color="#2e3546"/><stop offset=".5" stop-color="#0c0e15"/><stop offset="1" stop-color="#05060a"/>') + '</linearGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="9"/></filter></defs>' +
        (on ? '<rect x="22" y="14" width="156" height="86" fill="#6b8cff" opacity=".35" filter="url(#' + id + 'b)"/>' : '') +
        '<rect x="16" y="10" width="168" height="94" rx="3" fill="#0b0c10" stroke="#2c3038" stroke-width="1.5"/>' +
        '<rect x="19" y="13" width="162" height="88" rx="1.5" fill="url(#' + id + 's)"/>' +
        '<path d="M19 13h70L48 101H19z" fill="#fff" opacity=".06"/>' +
        '<path d="M40 104l-8 12h6l8-12zM160 104l8 12h-6l-8-12z" fill="#2a2d34"/>';
    },
    // soundbar with fabric front and its subwoofer
    soundbar: function (id, c, on) {
      return '<defs><pattern id="' + id + 'p" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#000" opacity=".45"/></pattern>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3e47"/><stop offset="1" stop-color="#1a1c22"/></linearGradient>' +
        '<linearGradient id="' + id + 'w" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2d35"/><stop offset="1" stop-color="#15171c"/></linearGradient></defs>' +
        '<rect x="140" y="18" width="50" height="88" rx="6" fill="url(#' + id + 'w)" stroke="#3a3f49"/><circle cx="165" cy="70" r="13" fill="#0e0f13" stroke="#3a3f49"/>' +
        '<rect x="8" y="70" width="166" height="22" rx="9" fill="url(#' + id + 'f)" stroke="#454a55"/>' +
        '<rect x="12" y="74" width="158" height="15" rx="7" fill="url(#' + id + 'p)"/>' +
        '<path d="M18 71.5h146" stroke="#fff" stroke-width="1" opacity=".2"/>' +
        '<circle cx="160" cy="88" r="1.8" fill="' + (on ? '#86e3a4' : '#59606e') + '"/>';
    },
    // rear speaker of the soundbar, on a slim stand
    rear: function (id, c, on) {
      return '<defs><pattern id="' + id + 'p" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#000" opacity=".45"/></pattern>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a3e47"/><stop offset="1" stop-color="#1a1c22"/></linearGradient></defs>' +
        '<ellipse cx="100" cy="112" rx="24" ry="4" fill="#000" opacity=".35"/><rect x="82" y="106" width="36" height="5" rx="2" fill="#23262d"/>' +
        '<rect x="97" y="62" width="6" height="45" fill="#2a2d35"/>' +
        '<rect x="84" y="10" width="32" height="54" rx="6" fill="url(#' + id + 'f)" stroke="#454a55"/>' +
        '<rect x="87" y="14" width="26" height="46" rx="4" fill="url(#' + id + 'p)"/>' +
        '<circle cx="100" cy="58" r="1.4" fill="' + (on ? '#86e3a4' : '#59606e') + '"/>';
    },
    // Xbox Series S, standing, seen from the front left: robot-white box (27.5 × 15.1 × 6.5 cm), the big round black vent
    // in the upper part of its side, power button and USB port on the narrow front; the white controller in front of it
    // v37.9: Roborock S5 Max – white disc with the laser tower, on its black charging dock
    robot: function (id, c, on) {
      return '<defs>' +
        '<linearGradient id="' + id + 't" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e1e4ea"/></linearGradient>' +
        '<linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d5d9e0"/><stop offset="1" stop-color="#aeb4bf"/></linearGradient>' +
        '<linearGradient id="' + id + 'd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f9"/><stop offset="1" stop-color="#d3d8e0"/></linearGradient>' +
        '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="7"/></filter></defs>' +
        (on ? '<ellipse cx="100" cy="104" rx="70" ry="11" fill="#6ee7b7" opacity=".45" filter="url(#' + id + 'b)"/>' : '') +
        '<ellipse cx="100" cy="104" rx="66" ry="9" fill="#000" opacity=".35"/>' +
        // the small white dock behind it
        '<path d="M80 48 L120 48 L123 78 L77 78 Z" fill="url(#' + id + 'd)" stroke="#b9bfca" stroke-width=".6"/>' +
        '<rect x="82" y="48" width="36" height="4" rx="2" fill="#ffffff"/>' +
        '<circle cx="100" cy="58" r="1.6" fill="' + (on ? '#9aa1ad' : '#6ee7b7') + '"/>' +
        // the robot: side, top, bumper line, laser tower
        '<path d="M42 78 A58 17 0 0 0 158 78 L158 92 A58 17 0 0 1 42 92 Z" fill="url(#' + id + 's)"/>' +
        '<ellipse cx="100" cy="78" rx="58" ry="17" fill="url(#' + id + 't)"/>' +
        '<path d="M46 82 A55 15 0 0 0 154 82" fill="none" stroke="#9aa1ad" stroke-width="1"/>' +
        '<path d="M112 70 L132 70 L132 74 A10 3 0 0 1 112 74 Z" fill="#cfd4dc"/>' +
        '<ellipse cx="122" cy="70" rx="10" ry="3.2" fill="#f4f6f9" stroke="#b9bfca" stroke-width=".6"/>' +
        '<rect x="80" y="74" width="16" height="2.4" rx="1.2" fill="' + (on ? '#6ee7b7' : '#9aa1ad') + '"/>' +
        '<path d="M60 72 Q90 64 120 66" fill="none" stroke="#fff" stroke-width="1.4" opacity=".7"/>';
    },
    xbox: function (id, c, on) {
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
        (on ? '<ellipse cx="102" cy="111" rx="62" ry="9" fill="#5ee07a" opacity=".4" filter="url(#' + id + 'b)"/>' : '') +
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
        '<circle cx="73" cy="24" r="1.4" fill="' + (on ? '#ffffff' : '#c3c8d0') + '"' + (on ? ' style="filter:drop-shadow(0 0 2.5px #fff)"' : '') + '/>' +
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
    sonos: function (id, c, on) {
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

  Z.productArt = function (kind, o) {
    var f = ART[kind === 'tvbed' ? 'tv' : kind];
    if (!f) return '';
    var id = 'pa' + (++n) + '-';
    return '<svg class="fp-art-svg" viewBox="0 0 200 120" aria-hidden="true">' + f(id, (o && o.color) || '#ffd27a', !!(o && o.on)) + '</svg>';
  };
})();
