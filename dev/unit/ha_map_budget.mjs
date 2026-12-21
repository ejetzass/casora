// @deckt: custom_components/casora/scripts/local/12-tanken.js#_casoraHaMap custom_components/casora/scripts/local/12a-live-map.js#_casoraHaMap
// Shared map loader (window._casoraHaMap, 12-tanken.js) with the live-map budget that 12a-live-map.js adds (#712): at most MAX_LIVE WebGL maps live at once,
// whoever asks. (Where HA's map engine sits is covered by ha_map_create.mjs, through create().hook().)
//   node dev/unit/ha_map_budget.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/12-tanken.js', import.meta.url), 'utf8');
const el = () => ({ style: {}, appendChild() {}, isConnected: false, textContent: '' });
const ctx = {
  console, Object, Array, String, Number, Math, Date, JSON, RegExp, isNaN, parseFloat, Promise,
  performance: { now: () => 0 },
  setTimeout: () => 0, clearTimeout() {}, addEventListener() {},
  customElements: { whenDefined: () => new Promise(() => {}), get: () => null, define() {} },
  MutationObserver: class { observe() {} },
  document: { querySelector: () => null, querySelectorAll: () => [], createElement: el, addEventListener() {}, head: { appendChild() {} }, documentElement: { style: { length: 0 } } },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(src, ctx);
vm.runInContext(fs.readFileSync(new URL('../../custom_components/casora/scripts/local/12a-live-map.js', import.meta.url), 'utf8'), ctx);

const H = ctx._casoraHaMap;
assert.ok(H, 'the shared loader is set up by 12-tanken.js, its budget by 12a-live-map.js');

// Live-map budget: every map user takes a place; with 4 live the 5th stays plain until one stops, then goes live.
assert.equal(H.MAX_LIVE, 4, 'four maps at once');
const users = [{}, {}, {}, {}, {}];
const woken = [];
users.slice(0, 4).forEach((u) => assert.equal(H.take(u, () => woken.push(u)), true, 'a place is free'));
assert.equal(H.liveCount(), 4);
assert.equal(H.take(users[4], () => woken.push(users[4])), false, 'the 5th map stays plain');
assert.equal(H.liveCount(), 4, 'a refused map takes no place');
H.free(users[1]);
assert.deepEqual(woken, [users[4]], 'the waiting map is told a place is free');
assert.equal(H.take(users[4], () => {}), true, 'it goes live now');
assert.equal(H.liveCount(), 4);
H.free(users[4]); H.free(users[4]);
assert.equal(H.liveCount(), 3, 'freeing twice frees once');
const w2 = {}; H.take(users[4], () => {}); H.take(w2, () => woken.push('w2'));
H.free(w2);
H.free(users[0]);
assert.ok(!woken.includes('w2'), 'a map that gave up waiting is not told');

console.log('ha_map_budget: ok');
