// The FlightRadar24 stub's made-up flights (dev/flightradar24_stub/scenario.json) carry every flight field that the
// Flights unit tests use in their fixtures and the Flights code reads. A field no stub flight has would pass the
// check against the real integration unseen.
//   node dev/unit/flights_stub_fields.mjs
// Why text: the fixtures are local to each test file and a test runs when imported, so no fixture data can be imported.
// Every snake_case key written in dev/unit/flights_*.mjs counts; NOT_FLIGHT lists the ones that are not flight fields.
// Single-word keys (airline, callsign, heading ...) are not scanned: the fixtures use hundreds of single words that are no
// flight field.
// @deckt: custom_components/casora/scripts/local/53-flights.js
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js
// @deckt: custom_components/casora/scripts/local/53b-flights-saver.js
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\w])\/\/.*$/gm, '$1');

// Keys the fixtures use for HA entities, Casora settings and test bookkeeping.
const NOT_FLIGHT = new Set(['entity_id', 'device_id', 'translation_key', 'time_zone', 'time_format', 'unit_system', 'tracked_by',
  'tracked_query', 'custom_fields', 'room_name', 'popup_styles', 'flight_units', 'completed_ids', 'missing_since',
  'arrival_feed_misses', 'triggers_update']);

const here = new URL('./', import.meta.url);
const tests = fs.readdirSync(here)
  .filter((n) => /^flights_.*\.mjs$/.test(n) && !/^flights_(stub_fields|fixtures)\.mjs$/.test(n));
const used = new Set();
for (const name of tests) {
  for (const m of noComments(read('dev/unit/' + name)).matchAll(/\b([a-z]+(?:_[a-z0-9]+)+)\s*:/g)) used.add(m[1]);
}
// Casora's own keys and the test files' names are no flight fields either.
const fixtureKeys = [...used].filter((k) => !NOT_FLIGHT.has(k) && !k.startsWith('casora_') && !k.startsWith('flights_'));

const scenario = JSON.parse(read('dev/flightradar24_stub/scenario.json'));
const stubKeys = new Set();
const collect = (o) => {
  if (Array.isArray(o)) o.forEach(collect);
  else if (o && typeof o === 'object') { if ('flight_number' in o) Object.keys(o).forEach((k) => stubKeys.add(k)); else Object.values(o).forEach(collect); }
};
collect(scenario);

assert.ok(fixtureKeys.includes('flight_number') && fixtureKeys.includes('time_scheduled_arrival'), 'the fixture scan found no flight fields');
const missing = fixtureKeys.filter((k) => !stubKeys.has(k)).sort();
assert.deepEqual(missing, [], `no flight in the stub's scenario.json has: ${missing.join(', ')}`);
console.log('flights_stub_fields: ok');
