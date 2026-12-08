/* TV2K – product pictures for the device card: each device drawn as it really looks (no logos),
 * lit in its own colour when it is on. Drawn, not photos, so they work offline and fit the glass look.
 * v41.1: drawn by plan3d.js (Plan3D.art), the same pictures the floor plan shows. */
(function () {
  'use strict';
  // v41.1: the pictures live in plan3d.js now (the one renderer), so the plan and this card show the very same devices
  Z.productArt = function (kind, o) {
    if (!window.Plan3D || !Plan3D.art) return '';
    var svg = Plan3D.art(kind === 'tvbed' ? 'tv' : kind, { color: (o && o.color) || '#ffd27a', on: !!(o && o.on), fx: true });
    return svg ? '<svg class="fp-art-svg" viewBox="0 0 200 120" aria-hidden="true">' + svg + '</svg>' : '';
  };
})();
