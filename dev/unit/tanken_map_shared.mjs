// @deckt: custom_components/casora/scripts/local/12-tanken.js#K.map,K.price,K.km,K.fuel
// The Tanken view shares its station map drawing, price and distance formats and fuel names (prefactor).
// The map draws a price label on 4 stations (Upstream's default; the map takes no other count).
//   node dev/unit/tanken_map_shared.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const SRC = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/12-tanken.js', import.meta.url), 'utf8');
const win = globalThis;
win.window = win;
win.document = { querySelector: () => null, createElement: () => ({}), addEventListener() {} };
win.addEventListener = () => {};
win.removeEventListener = () => {};
win.MutationObserver = class { observe() {} disconnect() {} };
win._casoraUI = { tokens: {} };
win.casoraLocale = () => 'de-DE';
new Function(SRC)();
const K = win._casoraTank;

// Six open stations at distinct places, prices 1.70 .. 1.75.
// fmt as a view or the screensaver passes it (the map may format its labels with it).
const I = { radius: 5, fmt: (p) => K.price(p), stations: [0, 1, 2, 3, 4, 5].map((i) => ({
  n: 'S' + i, o: true, p: 1.7 + i / 100, d: 1 + i, x: (i - 2.5) * 0.8, y: (i % 2 ? 1 : -1) * 1.2 })) };
const k = { dark: false, ACC: '#0af', GOOD: '#0a0', RAD: '12px' };
const labels = (html) => (html.match(/class="ct-pin"/g) || []).length;
const dots = (html) => (html.match(/class="ct-dot"/g) || []).length;

// Formats and fuel names, outside the view.
assert.equal(K.price(1.749), '1,75', 'price: 2 decimals, locale sign');
assert.equal(K.km(2.34), '2,3 km', 'distance: 1 decimal and unit');
assert.deepEqual([K.fuel.e5, K.fuel.e10, K.fuel.diesel], ['Super E5', 'Super E10', 'Diesel']);

// Map: a dot for every station; 4 price labels.
const html = K.map(I, k, 400);
assert.equal(dots(html), 6, 'a dot for each station');
assert.equal(labels(html), 4, 'default: 4 price labels');
// Rim: a station at the rim of the search circle gets a label fully inside the square map, or only its dot.
const edge = { radius: 5, fmt: I.fmt, stations: [{ n: 'Top', o: true, p: 1.7, d: 5, x: 0, y: 5 }, { n: 'Right', o: true, p: 1.71, d: 5, x: 5, y: 0 }, { n: 'Left', o: true, p: 1.72, d: 5, x: -5, y: 0 }] };
for (const w of [520, 530, 300]) {
  const svg = K.map(edge, k, w);
  const rects = [...svg.matchAll(/class="ct-pin"[^>]*><rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)];
  for (const m of rects) {
    const [x, y, rw, rh] = m.slice(1).map(Number);
    assert.ok(x >= 0 && y >= 0 && x + rw <= w && y + rh <= w, 'label inside the map ' + w + ': ' + m[0]);
  }
  assert.equal(dots(svg), 3, 'every station keeps its dot');
}
// The map is square, as wide as its column (aspect ratio 1/1, no height argument).
assert.match(K.map(edge, k, 520), /aspect-ratio:1\/1/, 'square: the box keeps its aspect ratio');
console.log('tanken_map_shared ok');
