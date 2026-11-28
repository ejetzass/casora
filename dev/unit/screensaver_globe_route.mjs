// The Flights saver's globe shows the Route view (49-flights.js F.mapViewFor): the disc is centred on the middle of the route and
// fits the whole route, the map stays still while the aircraft moves across it, the 50 m map files load only under 3,000 km
// wide, and a diversion glides to the new fit in about a second. Real d3 and the real map files run in the page.
//   node dev/unit/screensaver_globe_route.mjs
// @deckt: custom_components/casora/scripts/local/46-screensaver.js#globeStep,globeSvg,globeProjection,globeFineLoad,fitOf,withFit,globeLoad,mount,DRAW
import assert from 'node:assert/strict';
import { page, globeFiles, settle, SLOT0, SRC, ASSETS, read } from './lib/globe_page.mjs';

const C = 500;
const files = () => ({ ...globeFiles(), 'land-50m.json': read(ASSETS + 'land-50m.json'), 'countries-50m.json': read(ASSETS + 'countries-50m.json') });
const dots = (html) => [...html.matchAll(/<circle class="cs-gl-ap" cx="(-?[\d.]+)" cy="(-?[\d.]+)"/g)].map((m) => [+m[1], +m[2]]);
const plane = (html) => { const m = html.match(/<g class="cs-gl-plane" transform="translate\((-?[\d.]+) (-?[\d.]+)\)/); return m && [+m[1], +m[2]]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const show = async (fl, f = files()) => {
  const R = page(f);
  Object.assign(R.flight, fl);
  R.start(); await settle(); R.api.update(); await settle(); R.api.update();
  return R;
};
const SHORT = { latitude: 50.2, longitude: 10.1, airport_origin_latitude: 50, airport_origin_longitude: 4, airport_destination_latitude: 52, airport_destination_longitude: 20, coordinates: [[50, 4], [50.1, 5]] };
const LONG = { latitude: 40, longitude: 40, airport_origin_latitude: 52.3, airport_origin_longitude: 4.8, airport_destination_latitude: 1.4, airport_destination_longitude: 104, coordinates: [[52.3, 4.8], [50, 15]] };

// The route fills about 80% of the disc: both airports lie about 400 of the disc's 500 units from the middle, the same distance
// each (the disc is centred on the route's middle), and the aircraft is not in the middle.
for (const [what, fl] of [['a short route', SHORT], ['a long route', LONG]]) {
  const R = await show(fl), html = R.host.innerHTML, d = dots(html);
  assert.equal(d.length, 2, what + ': both airports are marked');
  for (const p of d) assert.ok(Math.abs(dist(p, [C, C]) - 400) < 12, what + ': an airport lies at 80% of the radius (' + dist(p, [C, C]).toFixed(1) + ')');
  assert.ok(Math.abs(dist(d[0], [C, C]) - dist(d[1], [C, C])) < 3, what + ': the same distance from the middle');
  const a = plane(html);
  assert.ok(a && dist(a, [C, C]) > 20, what + ': the aircraft is drawn away from the middle');
}

// A still map: when the aircraft moves, the airports stay where they are and only the aircraft moves.
{
  const R = await show(SHORT), before = R.host.innerHTML;
  R.clock += 300000; R.hass.states[SRC] = { state: '1', attributes: { flights: [{ ...R.flight, latitude: 50.9, longitude: 13.5 }] } };
  R.api.update(); await settle(); R.api.update();
  const after = R.host.innerHTML;
  assert.equal(JSON.stringify(dots(after)), JSON.stringify(dots(before)), 'the airports stay put');
  assert.ok(dist(plane(after), plane(before)) > 20, 'the aircraft moved across the map');
}

// The 50 m files: asked for only under 3,000 km wide, once, from Casora's own assets, after the 110 m files; a wide route never asks.
{
  const wide = await show(LONG);
  assert.ok(!wide.box.requests.some((u) => /50m/.test(u)), 'a wide view asks for no 50 m file: ' + wide.box.requests.filter((u) => /50m/.test(u)));
  const R = await show(SHORT);
  const fine = R.box.requests.filter((u) => /50m/.test(u));
  assert.deepEqual(fine.sort(), ['/casora_assets/globe/countries-50m.json', '/casora_assets/globe/land-50m.json'], 'a close view loads both 50 m files');
  R.api.update(); await settle(); R.api.update();
  assert.equal(R.box.requests.filter((u) => /50m/.test(u)).length, 2, 'once');
  assert.ok(R.box.requests.indexOf('/casora_assets/globe/land-110m.json') < R.box.requests.indexOf('/casora_assets/globe/land-50m.json'), '110 m first');
  // The picture then uses the finer land: it has more detail than the 110 m coast drawn at the same view.
  const coarse = await show(SHORT, { ...globeFiles() });
  const len = (h) => (h.match(/<path class="cs-gl-land" d="([^"]*)"/) || [, ''])[1].length;
  assert.ok(len(R.host.innerHTML) > len(coarse.host.innerHTML) * 1.2, 'finer land: ' + len(R.host.innerHTML) + ' against ' + len(coarse.host.innerHTML));
  // Missing 50 m files: the globe stays, drawn with 110 m, no error text.
  assert.ok(/cs-gl-svg/.test(coarse.host.innerHTML), 'the 110 m globe stays when the 50 m files fail');
}

// The Studio preview (sample mount) loads the 50 m files for a short route too, and not for a long one.
{
  const sampleReqs = async (fl) => {
    const R = page(files()); Object.assign(R.flight, fl);
    const host = { isConnected: true, firstElementChild: null, getRootNode: () => R.host.getRootNode(), innerHTML: '' };
    const api = R.S.mount(host, null, { sample: true, every: 3600000, kind: () => 'flights', context: () => ({ hass: R.hass, vars: R.vars, now: new Date(R.clock) }) });
    api.update(); R.clock += 1000; R.hass.states[SRC] = { state: '1', attributes: { flights: [{ ...R.flight, latitude: R.flight.latitude + 0.01, longitude: R.flight.longitude + 0.02 }] } };
    api.update(); await settle(); api.update(); await settle(); api.update(); await settle();
    return R.box.requests.filter((u) => /50m/.test(u));
  };
  const S50 = await sampleReqs(SHORT);
  assert.equal(S50.length, 2, 'the preview of a short route asks for both 50 m files: ' + S50);
  assert.deepEqual(await sampleReqs(LONG), [], 'the preview of a long route asks for none');
}

// A diversion glides to the new fit in about a second: the departure airport's dot moves from the old place to the new one on the
// frames of that second, never in one jump, and stays at the new place after.
{
  const R = page(files());
  R.clock = SLOT0 + 1000;
  const RealDate = Date;
  R.box.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [R.clock])); } static now() { return R.clock; } };
  R.frames = [];
  R.box.requestAnimationFrame = (cb) => { R.frames.push(cb); return R.frames.length; };
  R.box.cancelAnimationFrame = (id) => { R.frames[id - 1] = null; };
  R.box.matchMedia = () => ({ matches: false });
  R.globe = { innerHTML: '' };
  let whole = ''; Object.defineProperty(R.host, 'innerHTML', { get: () => whole, set: (h) => { whole = h; R.globe.innerHTML = ''; } });
  R.host.querySelector = (sel) => (sel === '.cs-fl-globe' ? R.globe : null);
  const shown = () => R.globe.innerHTML || R.host.innerHTML;
  const frame = (ms) => { R.clock += ms; const i = R.frames.findIndex(Boolean); const cb = R.frames[i]; R.frames[i] = null; cb(R.clock); };
  const poll = (fl, after) => { R.clock += after; R.hass.states[SRC] = { state: '1', attributes: { flights: [{ ...R.flight, ...fl }] } }; R.api.update(); };
  R.api = R.S.mount(R.host, null, { every: 3600000, kind: () => 'flights', context: () => ({ hass: R.hass, vars: R.vars, now: new Date(R.clock) }) });
  R.api.update();
  Object.assign(R.flight, LONG);
  poll({ latitude: 40.01 }, 1000); await settle(); R.api.update(); await settle();
  poll({ latitude: 40.02 }, 1000); await settle();
  const first = dots(shown())[0];
  assert.ok(first, 'the departure is marked');
  // Diversion: the destination changes to a place near the origin (a much smaller fit); the aircraft stays as it was.
  poll({ latitude: 40.02, airport_destination_latitude: 37.9, airport_destination_longitude: 23.9 }, 1000);
  await settle();
  const start = dots(shown())[0];
  assert.ok(dist(start, first) < 1, 'at the start of the glide the picture has not jumped');
  assert.ok(R.frames.some(Boolean), 'frames are asked for while it glides');
  let prev = start, steps = 0, maxStep = 0, pathLen = 0;
  for (let t = 0; t < 1000; t += 100) { frame(100); const ds = dots(shown()); if (ds.length < 2) continue; const p = ds[0]; /* off the disc for a moment while the disc narrows */ maxStep = Math.max(maxStep, dist(p, prev)); pathLen += dist(p, prev); prev = p; steps++; if (!R.frames.some(Boolean)) break; }
  const end = dots(shown())[0];
  assert.ok(dist(end, first) > 30, 'the departure airport moved to its place in the new fit (' + dist(end, first).toFixed(0) + ' units)');
  assert.ok(maxStep < pathLen * 0.5, 'no single step covers most of the way: it glides (' + maxStep.toFixed(0) + ' of ' + pathLen.toFixed(0) + ')');
  assert.ok(!R.frames.some(Boolean), 'the frames stop when the glide ends');
}
// No route: the saver passes the held view on, so a growing trail inside 90% keeps the view (S.fitOf(v, previous)).
{
  const R = page(files());
  const v0 = { origin: null, destination: null, cur: [47, 14], trail: [[40, 0], [45, 10]] };
  const first = R.S.fitOf(v0, null);
  const grown = R.S.fitOf({ ...v0, cur: [46, 8], trail: [[40, 0], [45, 10], [47, 14]] }, first);
  assert.equal(JSON.stringify(grown), JSON.stringify(first), 'kept inside 90%');
  assert.notEqual(JSON.stringify(R.S.fitOf({ ...v0, cur: [55, 35] }, first)), JSON.stringify(first), 'a new fit outside 90%');
}
// The saver's glide step passes its held view on: two steps with a growing no-route trail inside 90% give the same map view.
{
  const R = page(files());
  const fl = (cur, trail) => ({ origin: null, destination: null, cur, trail, heading: 0 });
  const gt = { state: null, viewState: null, now: 1000 };
  R.S.globeStep(gt, fl([47, 14], [[40, 0], [45, 10]]), 'X');
  const a = gt.out.viewState.state.target;
  Object.assign(gt, { state: gt.out.state, viewState: gt.out.viewState, now: 2000 });
  R.S.globeStep(gt, fl([47.5, 14.5], [[40, 0], [45, 10], [47, 14]]), 'X');
  assert.equal(JSON.stringify(gt.out.viewState.state.target), JSON.stringify(a), 'the held view survives the next step');
  assert.equal(gt.out.gliding, false, 'no glide: no new fit');
}
console.log('screensaver_globe_route: ok');
