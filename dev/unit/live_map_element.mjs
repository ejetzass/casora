// @deckt: custom_components/casora/scripts/local/12a-live-map.js#casora-live-map
// Shared live map element (<casora-live-map>, scripts/local/12a-live-map.js): builds HA's ha-map through the shared loader
// (window._casoraHaMap), takes a place in the live-map budget, waits for the engine, sets the map's mode from its host and
// calls the user's paint(fit, engine). Failure is "plain": data-state="plain", the place is freed, usable(user) is false.
// Checked through the element and usable/reset, with a fake loader and a fake clock.
//   node dev/unit/live_map_element.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/12a-live-map.js', import.meta.url), 'utf8');

// A fresh page: fake clock, fake element base class, fake loader (ok/defined/create/take/free) that records what it is asked.
const page = (opt = {}) => {
  const log = { takes: [], frees: 0, created: [], plain: [], free: [], warns: [] };
  let now = 0, timers = [];
  const hass = { themes: { darkMode: false } };
  const w = {
    console: { warn: (...a) => log.warns.push(a.join(' ')), error() {} }, Object, Array, String, Promise, Date: { now: () => now },
    setInterval: (f, ms) => { const t = { f, ms }; timers.push(t); return t; },
    clearInterval: (t) => { timers = timers.filter((x) => x !== t); },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    HTMLElement: class {
      constructor() { this.attrs = {}; this.style = {}; this.kids = []; this.isConnected = true; }
      setAttribute(k, v) { this.attrs[k] = String(v); if (this.constructor.observedAttributes.includes(k)) this.attributeChangedCallback(k); }
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
      appendChild(k) { this.kids.push(k); }
      remove() { this.isConnected = false; }
    },
  };
  w.window = w;
  const defs = {};
  w.customElements = { get: (n) => defs[n], define: (n, c) => { defs[n] = c; } };
  w.document = { querySelector: () => ({ hass }) };
  const engine = {};
  w._casoraHaMap = opt.loader === false ? undefined : {
    ok: () => opt.ok !== false,
    defined: () => Promise.resolve(opt.defined !== false),
    MAX_LIVE: 4,
    create: (o) => {
      const el = { style: {}, removed: 0, themeMode: o.theme, remove() { this.removed++; } };
      log.created.push({ el, o });
      return { el, hook: () => engine };
    },
  };
  vm.runInNewContext(src, w);
  // The module adds the real budget to the loader; the test swaps in its recording one.
  if (w._casoraHaMap) Object.assign(w._casoraHaMap, {
    take: (own, onFree) => { log.takes.push(1); log.free.push(onFree); return opt.full ? false : true; },
    free: () => { log.frees++; },
  });
  const Cls = defs['casora-live-map'];
  const make = (attrs = {}) => {
    const e = new Cls();
    Object.entries(attrs).forEach(([k, v]) => { e.attrs[k] = v; });
    e.painted = [];
    e.paint = (fit, eng) => e.painted.push([fit, eng]);
    e.onplain = (user) => log.plain.push(user);
    e.connectedCallback();
    return e;
  };
  const tick = async (ms) => {
    await Promise.resolve(); await Promise.resolve();
    for (let t = 0; t < ms; t += 150) { now += 150; timers.slice().forEach((x) => { if (x.ms <= 150) x.f(); }); }
  };
  const runTimers = (ms) => { now += ms; timers.slice().forEach((x) => { if (x.ms === ms) x.f(); }); };
  return { w, M: w._casoraLiveMap, log, make, tick, runTimers, engine, hass, defs };
};
const ML = { loaded: () => true };

// A free place, a service: the map is built, and paint(fit) runs with the MapLibre engine once it shows.
{
  const p = page(); const e = p.make({ 'data-user': 'saver' });
  assert.equal(p.log.takes.length, 1, 'it takes a place in the budget');
  await p.tick(300);
  assert.equal(p.log.created.length, 1, 'it builds ha-map through the loader');
  assert.equal(e.kids[0], p.log.created[0].el, 'the map sits in the element');
  assert.deepEqual(e.painted, [], 'no engine yet: no paint');
  p.engine.ml = ML;
  await p.tick(300);
  assert.equal(e.painted.length, 1);
  assert.equal(e.painted[0][0], true, 'the first paint fits');
  assert.equal(e.painted[0][1].ml, ML, 'the MapLibre engine is handed over');
  assert.equal(e.getAttribute('data-state'), 'ok');
  assert.equal(p.M.usable('saver'), true);
  p.runTimers(5000);
  assert.deepEqual(e.painted.map((x) => x[0]), [true, false], 'later paints do not fit again');
}

// An element made by markup names its painter (data-painter); the painter runs with the element as this.
{
  const p = page(); const e = p.make({ 'data-painter': 'demo' });
  delete e.paint;
  const seen = [];
  p.M.painters.demo = function (fit) { seen.push([this, fit]); };
  await p.tick(300);
  p.engine.ml = ML;
  await p.tick(300);
  assert.deepEqual(seen, [[e, true]], 'the named painter paints, with the element as this');
}

// Leaflet (no WebGL2): the Leaflet map and its library are handed over.
{
  const p = page(); const e = p.make();
  await p.tick(300);
  const lf = {}; const L = {};
  p.engine.lf = lf; p.log.created[0].el._engine = { Leaflet: L };
  await p.tick(300);
  assert.equal(e.painted[0][1].lf, lf);
  assert.equal(e.painted[0][1].L, L);
  assert.equal(e.painted[0][1].ml, null);
}

// No map service, no free place, or no engine in time: plain, the place is freed, the user is told.
{
  for (const [name, opt] of [['no map service', { ok: false }], ['loader missing', { loader: false }], ['HA map does not load', { defined: false }], ['no free place', { full: true }]]) {
    const p = page(opt); const e = p.make({ 'data-user': 'saver' });
    await p.tick(300);
    assert.equal(e.getAttribute('data-state'), 'plain', name);
    assert.equal(p.M.usable('saver'), false, name + ': the user draws without the map');
    assert.deepEqual(p.log.plain, ['saver'], name + ': the user is told');
    assert.deepEqual(e.painted, [], name + ': nothing is painted');
  }
  const p = page(); const e = p.make({ 'data-user': 'saver' });
  await p.tick(12300);
  assert.equal(e.getAttribute('data-state'), 'plain', 'no engine in time');
  assert.ok(p.log.frees >= 1, 'its place is freed');
  assert.equal(p.log.created[0].el.removed, 1, 'the map is taken out');
  assert.equal(p.M.usable('saver'), false);
}

// A reset gives one user a fresh try and leaves the other user's failure alone.
{
  const p = page({ full: true });
  p.make({ 'data-user': 'saver' }); p.make({ 'data-user': 'popup' });
  await p.tick(300);
  assert.equal(p.M.usable('saver'), false); assert.equal(p.M.usable('popup'), false);
  p.M.reset('saver');
  assert.equal(p.M.usable('saver'), true, 'a fresh try for the saver');
  assert.equal(p.M.usable('popup'), false, 'the popup keeps its failure');
}

// The element leaves the page: the map stops and the place is freed.
{
  const p = page(); const e = p.make();
  await p.tick(300);
  const before = p.log.frees;
  e.disconnectedCallback();
  assert.equal(p.log.frees, before + 1);
  assert.equal(p.log.created[0].el.removed, 1);
}

// Mode: from the host's data-theme (else HA's mode); a change reaches the map.
{
  const p = page(); const e = p.make({ 'data-theme': 'dark' });
  await p.tick(300);
  const el = p.log.created[0].el;
  assert.equal(p.log.created[0].o.theme, 'dark', 'built in the host\'s mode');
  e.setAttribute('data-theme', 'light');
  assert.equal(el.themeMode, 'light', 'the pinned mode changes the map at once');
  const q = page(); q.make();
  q.engine.ml = ML;
  await q.tick(300);
  assert.equal(q.log.created[0].el.themeMode, 'light', 'without a pin HA\'s mode');
  q.hass.themes.darkMode = true;
  q.runTimers(5000);
  assert.equal(q.log.created[0].el.themeMode, 'dark', 'HA\'s mode changes the map on the next tick');
}

// A place opens for a refused element: its failure is cleared, and it starts its map again itself. A user that set
// onplain is told instead and draws again itself.
{
  const opt = { full: true }; const p = page(opt);
  const e = p.make({ 'data-user': 'saver' });
  delete e.onplain;
  await p.tick(300);
  assert.equal(p.M.usable('saver'), false);
  assert.ok(e.isConnected, 'a refused element stays in the page');
  assert.equal(p.log.frees, 0, 'a refused element keeps its place on the waiting list');
  assert.equal(typeof p.log.free[0], 'function', 'it asks the budget to tell it');
  opt.full = false; p.engine.ml = ML;
  p.log.free[0]();
  await p.tick(300);
  assert.equal(p.log.created.length, 1, 'the element starts its map');
  assert.equal(e.getAttribute('data-state'), 'ok');
  assert.equal(p.M.usable('saver'), true, 'the failure is cleared');
  e.disconnectedCallback();

  const told = { full: true }; const q = page(told);
  const f = q.make({ 'data-user': 'popup' });
  await q.tick(300);
  told.full = false;
  q.log.free[0]();
  await q.tick(300);
  assert.equal(q.M.usable('popup'), true);
  assert.deepEqual(q.log.plain, ['popup', 'popup'], 'the user is told again');
  assert.equal(q.log.created.length, 0, 'and the element does not start itself');
  f.disconnectedCallback();
}

// Disconnect and connect again before the loader answers: the first connect's promise builds nothing.
{
  const p = page(); const e = p.make();
  e.disconnectedCallback();
  e.connectedCallback();
  await p.tick(300);
  assert.equal(p.log.created.length, 1, 'one map only');
  p.engine.ml = ML;
  await p.tick(300);
  assert.equal(e.painted.length, 1);
}

// A paint that throws: plain as before, and the error is logged.
{
  const p = page(); const e = p.make();
  e.paint = () => { throw new Error('boom'); };
  await p.tick(300);
  p.engine.ml = ML;
  await p.tick(300);
  assert.equal(e.getAttribute('data-state'), 'plain');
  assert.equal(p.log.warns.length, 1, 'logged once');
  assert.match(p.log.warns[0], /boom/);
  assert.ok(e.isConnected, 'a user that is told draws again itself');
  // Without onplain nobody draws at once: the failed element leaves the page.
  const q = page(); const f = q.make();
  delete f.onplain; f.paint = e.paint; q.engine.ml = ML;
  await q.tick(300);
  assert.ok(!f.isConnected, 'the failed element is gone');
}
console.log('live_map_element: ok');
