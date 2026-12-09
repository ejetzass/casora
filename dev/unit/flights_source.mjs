// Flights source (scripts/local/53-flights.js): which FlightRadar24 entity is the tracked-flights sensor.
// A hand-built hass: registry display entries (hass.entities) and states. Synthetic names only.
//   node dev/unit/flights_source.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#source,present,watch
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const ctx = { console, setTimeout: () => 0, clearTimeout: () => 0, document: { querySelector: () => null, querySelectorAll: () => [] } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
vm.runInContext(read('custom_components/casora/scripts/local/53-flights.js'), ctx);
const F = ctx._casoraFlights;
assert.ok(F, 'the module registers itself as window._casoraFlights');

// Registry entries as the frontend has them (no unique_id there), states as HA sends them.
const house = (rows = {}) => {
  const hass = { entities: {}, states: {} };
  for (const [id, o] of Object.entries(rows)) {
    hass.entities[id] = { entity_id: id, platform: o.platform ?? 'flightradar24', translation_key: o.key ?? null, device_id: o.device ?? 'dev-' + id };
    hass.states[id] = { entity_id: id, state: '0', attributes: {} };
  }
  return hass;
};
const TRACKED = 'additional_tracked';
// The source as the tile reads it: the one state it watches (watch), none without a source.
const source = (hass) => F.watch(hass)[0] ?? null;

// Without FlightRadar24: no source, nothing present.
let h = house({ 'sensor.other_tracked': { platform: 'pulse', key: TRACKED } });
assert.equal(source(h), null, 'another integration with the same key is no FlightRadar24 source');
assert.equal(F.present(h), false);

// The "current in area" sensor is never the source, on its own or next to nothing else.
h = house({ 'sensor.flight_tracker_one_overhead': { key: 'in_area' } });
assert.equal(source(h), null, 'current in area is never tracked flights');
assert.equal(F.present(h), true, 'FlightRadar24 is there, though: the integration counts as present');

// The tracked-flights sensor is found by its key, whatever it is called.
h = house({
  'sensor.flight_tracker_one_overhead': { key: 'in_area' },
  'sensor.anything_at_all': { key: TRACKED },
});
assert.equal(source(h), 'sensor.anything_at_all');
assert.equal(F.present(h), true);

// Only a sensor counts: a switch or text with the same key is not the source.
h = house({ 'switch.flight_tracker_one_scanning': { key: TRACKED } });
assert.equal(source(h), null, 'a switch with the key is not a sensor');

// Two installs: the first by sorted entity ID, every time.
h = house({
  'sensor.flight_tracker_two_tracked': { key: TRACKED, device: 'd2' },
  'sensor.flight_tracker_one_tracked': { key: TRACKED, device: 'd1' },
});
assert.equal(source(h), 'sensor.flight_tracker_one_tracked', 'sorted entity ID first');
assert.equal(source(h), 'sensor.flight_tracker_one_tracked', 'and the same again');
// ── The shared finder's rule (casoraDevice.byKey): a hidden entity is not the source ──
h = house({ 'sensor.flight_tracker_one_tracked': { key: TRACKED } });
h.entities['sensor.flight_tracker_one_tracked'].hidden = true;
assert.equal(source(h), null, 'a hidden tracked-flights sensor is not the source (the finder rule)');

console.log('flights_source: ok');
