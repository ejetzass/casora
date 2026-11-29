// The fuel prices map finds the Leaflet map of a Leaflet ha-map (no WebGL2). HA 2026.11 keeps it on ha-map._engine.leafletMap,
// older HA directly on ha-map.leafletMap; lmOf never hands out a MapLibre map for it and keeps its MapLibre wrapper.
// lmOf and mlOf, with the leafOf they call, are cut out of 12-tanken.js and run as they are; no browser. leafOf is exercised
// through lmOf and mlOf, not called directly.
//   node dev/unit/tanken_leaflet_map.mjs
// @deckt: custom_components/casora/scripts/local/12-tanken.js#lmOf,leafOf,mlOf
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/12-tanken.js', import.meta.url), 'utf8');
const a = src.indexOf('  var leafOf = ');
const b = src.indexOf('  window._casoraHaMap = {');
assert.ok(a > 0 && b > a, 'leafOf, mlOf and lmOf sit together before window._casoraHaMap');
assert.ok(/var lmOf = /.test(src.slice(a, b)), 'lmOf is among them');
const { lmOf, mlOf } = vm.runInNewContext(src.slice(a, b) + '; ({ lmOf: lmOf, mlOf: mlOf })', {});

// Leaflet map as HA 2026.11 builds it (the engine has no _map).
const leafletMap = { getSize() { return { x: 1, y: 1 }; } };
// The code runs in its own vm realm; its objects have other prototypes, so copy them before a deep compare.
const clone = (x) => structuredClone(x);
const calls = [];
const mlMap = {
  project: ([lng, lat]) => ({ x: lng, y: lat }), unproject: (pt) => ({ lng: pt.x, lat: pt.y }),
  resize: () => calls.push(['resize']), jumpTo: (o) => calls.push(['jumpTo', o]),
};

// The real shape of HA 2026.11.
const el = { _engine: { leafletMap } };
assert.equal(lmOf(el), leafletMap, 'HA 2026.11: the Leaflet map from ha-map._engine.leafletMap');
// Older HA.
assert.equal(lmOf({ leafletMap }), leafletMap, 'older HA: ha-map.leafletMap');
// A Leaflet engine next to a MapLibre-looking _map: still the Leaflet map, never the wrapper.
assert.equal(lmOf({ _engine: { leafletMap, _map: mlMap } }), leafletMap, 'a Leaflet map is never replaced by a MapLibre wrapper');
// mlOf (the ready poll's MapLibre branch) ignores an engine that has a Leaflet map, also next to a MapLibre-looking _map.
assert.equal(mlOf({ _engine: { leafletMap, _map: mlMap } }), null, 'mlOf: an engine with a Leaflet map is not a MapLibre map');
assert.equal(mlOf({ leafletMap, _engine: { _map: mlMap } }), null, 'mlOf: older HA shape with a Leaflet map');
assert.equal(mlOf({ _engine: { _map: mlMap } }), mlMap, 'mlOf: a MapLibre-only engine');
// A placeholder leafletMap (no getSize) is not a Leaflet map: mlOf still finds the real MapLibre map next to it.
assert.equal(mlOf({ _engine: { leafletMap: {}, _map: mlMap } }), mlMap, 'mlOf: a placeholder leafletMap does not hide the MapLibre map');
// Nothing to find.
assert.equal(lmOf({ _engine: { leafletMap: {} } }), null, 'an engine map without getSize is not a Leaflet map');
assert.equal(lmOf({ _engine: {} }), null, 'an engine without any map gives nothing');
assert.equal(lmOf(null), null, 'no ha-map gives nothing');

// The MapLibre path as before: a wrapper with Leaflet's interface (lat/lng in, lng/lat to MapLibre, zoom one lower).
const w = lmOf({ _engine: { _map: mlMap } });
assert.ok(w && w !== mlMap, 'MapLibre: a wrapper');
w.setView([50, 8], 13);
assert.deepEqual(clone(calls.pop()), ['jumpTo', { center: [8, 50], zoom: 12 }]);
w.invalidateSize();
assert.deepEqual(clone(calls.pop()), ['resize']);
assert.deepEqual(clone(w.latLngToContainerPoint([50, 8])), { x: 8, y: 50 });
assert.deepEqual(clone(w.containerPointToLatLng({ x: 8, y: 50 })), { lat: 50, lng: 8 });

// The ready poll runs only in a browser, so this is a source check: it must ask the shared lookup, not read ha-map.leafletMap itself.
assert.ok(/var lm = leafOf\(m\)/.test(src), 'the ready poll finds the Leaflet map through leafOf');

console.log('ok tanken_leaflet_map');
