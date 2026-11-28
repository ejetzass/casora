// The Flights screensaver's map view function (49-flights.js F.mapViewFor): pure, inputs to view. The Route view fits the
// whole route to the disc (about 80% of it), centred on the middle of the great circle; at least 800 km wide; no route: fit
// the trail and the aircraft (or 2,000 km around the aircraft). A diversion is the new fit, reached by a glide of about 1 s
// (F.viewGlide). Synthetic coordinates, no browser.
//   node dev/unit/flights_map_view.mjs
// @deckt: custom_components/casora/scripts/local/49-flights.js#mapViewFor,viewGlide,viewAtGlide
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const SRC = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/49-flights.js', import.meta.url), 'utf8');
const win = { console, Date, Math, Intl, JSON, localStorage: { getItem: () => null, setItem() {} }, setTimeout: () => 0, clearTimeout() {},
  setInterval: () => 0, clearInterval() {}, addEventListener() {}, matchMedia: () => ({ matches: false }), _casoraNotifyOpenViaCard() {},
  _casoraUI: { stage: () => '', empty: () => '' }, _casoraLovelaceCfg: () => null, casoraLocale: () => 'en-US',
  document: { querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }) },
  HTMLElement: class {}, customElements: { get() {}, define() {} } };
win.window = win;
vm.createContext(win); vm.runInContext(SRC, win);
const F = win._casoraFlights;
// Objects made inside the vm have its own Array prototype: compare by value as JSON.
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);

const AMS = [52.31, 4.76], LHR = [51.47, -0.45], ATH = [37.94, 23.94], SIN = [1.36, 103.99], SYD = [-33.95, 151.18], DFW = [32.9, -97.04];
const R = 6371, BOX = { width: 800, height: 800 };
const view = (o) => F.mapViewFor({ box: BOX, flat: false, previous: null, trail: [], ...o });
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' not within ' + tol + ' of ' + b);
// Independent measure: how far from the disc's centre a place lies, as a share of the disc's radius (orthographic: R sin(angle)).
const vec = (p) => { const r = Math.PI / 180; return [Math.cos(p[0] * r) * Math.cos(p[1] * r), Math.cos(p[0] * r) * Math.sin(p[1] * r), Math.sin(p[0] * r)]; };
const share = (v, p) => {
  const a = vec(v.center), b = vec(p), dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return R * Math.sqrt(Math.max(0, 1 - dot * dot)) / (v.widthKm / 2);
};

// A mid-length route fills about 80% of the disc, both airports on opposite sides.
{
  const v = view({ origin: AMS, destination: ATH, cur: [45, 14] });
  assert.equal(v.kind, 'route');
  near(share(v, AMS), 0.8, 0.02, 'AMS'); near(share(v, ATH), 0.8, 0.02, 'ATH');
  near(v.widthKm, 2690, 150, 'width km');
}
// A long route (AMS-SIN) fills about 80% too.
{
  const v = view({ origin: AMS, destination: SIN, cur: [40, 40] });
  near(share(v, AMS), 0.8, 0.02, 'AMS'); near(share(v, SIN), 0.8, 0.02, 'SIN');
  near(v.widthKm, 11700, 500, 'width km');
}
// The centre is the middle of the great circle: equally far from both airports, on the route.
{
  const v = view({ origin: AMS, destination: SIN, cur: AMS });
  near(share(v, AMS), share(v, SIN), 0.001, 'equal distance'); assert.ok(v.center[0] > 35 && v.center[0] < 45, 'the great circle bends north: ' + v.center);
}
// Sydney-Dallas is longer than the globe's 80%: both airports still fit the disc (the width stops at the whole globe).
{
  const v = view({ origin: SYD, destination: DFW, cur: [0, -170] });
  assert.ok(share(v, SYD) < 1 && share(v, DFW) < 1, 'both airports on the disc');
  assert.ok(v.widthKm <= 2 * R + 1, 'not wider than the globe: ' + v.widthKm);
  near(v.widthKm, 2 * R, 1, 'the whole globe');
}
// A short hop is not zoomed in beyond 800 km; AMS-LHR (about 370 km) is a short route too.
{
  assert.equal(view({ origin: AMS, destination: [53.57, 4.76], cur: AMS }).widthKm, 800, '150 km hop');
  assert.equal(view({ origin: AMS, destination: LHR, cur: [52, 2] }).widthKm, 800, 'AMS-LHR');
}
// No route: the trail and the aircraft fit (at least 800 km); without a trail 2,000 km around the aircraft.
{
  const trail = [[40, 0], [45, 10], [50, 20]], cur = [55, 30];
  const v = view({ origin: null, destination: null, cur, trail });
  assert.equal(v.kind, 'route');
  for (const p of trail.concat([cur])) assert.ok(share(v, p) <= 0.81, 'fits: ' + p);
  assert.ok(Math.max(...trail.concat([cur]).map((p) => share(v, p))) > 0.75, 'fills about 80%');
  same(view({ origin: null, destination: null, cur: [50, 10], trail: [[50, 10.1]] }).widthKm, 800, 'a tiny trail: the minimum');
  const bare = view({ origin: null, destination: null, cur: [50, 10] });
  same(bare.center, [50, 10]); assert.equal(bare.widthKm, 2000);
  assert.equal(view({ origin: AMS, destination: null, cur: [50, 10] }).widthKm, 2000, 'a departure alone is no route');
}
// A diversion gives the new fit: the same as the flight had if it had left for the new destination.
{
  const before = view({ origin: AMS, destination: SIN, cur: [30, 50] }), after = view({ origin: AMS, destination: ATH, cur: [45, 15] });
  assert.ok(after.widthKm < before.widthKm / 3, 'a much smaller fit');
  near(share(after, ATH), 0.8, 0.02); near(share(after, AMS), 0.8, 0.02);
  same(after, view({ origin: AMS, destination: ATH, cur: [45, 15], previous: before }), 'the previous view does not change a Route view');
}
// The zoom is per route and constant during the flight: where the aircraft is (even far off the route) does not change the view.
{
  const base = view({ origin: AMS, destination: LHR, cur: AMS });
  for (const cur of [[52, 2], LHR, [60, 20], [-30, 100]]) same(view({ origin: AMS, destination: LHR, cur }), base, 'cur ' + cur);
}
// Globe or flat: the same Route view; the box does not change it (the flat map comes later).
{
  const g = view({ origin: AMS, destination: SIN, cur: [40, 40] });
  same(view({ origin: AMS, destination: SIN, cur: [40, 40], flat: true, box: { width: 1600, height: 900 } }), g);
}
// The flight view's longitudes are continuous over the date line (past 180): the same fit as with plain longitudes.
{
  const a = view({ origin: [-37, 174.8], destination: [33.9, -118.4], cur: [-20, -178] }), b = view({ origin: [-37, -185.2], destination: [33.9, -118.4], cur: [-20, -178] });
  same(a, b);
  near(share(a, [-37, 174.8]), 0.8, 0.02, 'Auckland at 80%');
}
// Garbage in, a usable view out.
{
  const v = view({ origin: [NaN, 3], destination: ATH, cur: [45, 14] });
  assert.equal(v.kind, 'route'); assert.ok(Number.isFinite(v.widthKm) && v.center.every(Number.isFinite));
}

// ── The glide to a new fit ────────────────────────────────────────────────────────────────────────────────────────────
{
  const a = view({ origin: AMS, destination: SIN, cur: [30, 50] }), b = view({ origin: AMS, destination: ATH, cur: [45, 15] });
  let r = F.viewGlide(null, a, 1000);
  same(r.view, a); assert.equal(r.gliding, false, 'first view: as it is');
  r = F.viewGlide(r.state, a, 5000);
  same(r.view, a); assert.equal(r.gliding, false, 'the same fit: no glide');
  r = F.viewGlide(r.state, b, 6000);
  assert.equal(r.gliding, true, 'a new fit starts a glide'); same(r.view, a, 'at its start the old view');
  const mid = F.viewGlide(r.state, b, 6500);
  assert.equal(mid.gliding, true);
  assert.ok(mid.view.widthKm < a.widthKm && mid.view.widthKm > b.widthKm, 'half way in width: ' + mid.view.widthKm);
  const end = F.viewGlide(mid.state, b, 7000);
  same(end.view, b); assert.equal(end.gliding, false, 'after about a second: the new fit');
  near(F.viewGlide(mid.state, b, 6990).view.widthKm, b.widthKm, 5, 'nearly there at 0.99 s');
  // A new fit in the middle of a glide starts from what was drawn, not from the old target.
  const c = view({ origin: AMS, destination: DFW, cur: [60, -20] });
  const swerve = F.viewGlide(mid.state, c, 6500);
  same(swerve.view, mid.view, 'no jump');
  // Reduced motion: at once.
  same(F.viewGlide(F.viewGlide(null, a, 0).state, b, 100, true).view, b);
}
console.log('flights_map_view: ok');
