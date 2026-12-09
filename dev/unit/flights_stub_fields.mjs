// The FlightRadar24 stub's made-up flights (dev/flightradar24_stub/scenario.json) carry every flight field the
// Flights code reads. A field no stub flight has would pass the check against the real integration unseen.
//   node dev/unit/flights_stub_fields.mjs
// The Flights code reads a flight as f.<field>; the test collects those reads (comments stripped). A few anchor fields
// must be found, so a renamed flight variable turns this red instead of finding nothing.
// @deckt: custom_components/casora/scripts/local/53-flights.js
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js
// @deckt: custom_components/casora/scripts/local/53b-flights-saver.js
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\w])\/\/.*$/gm, '$1');

// f.properties in 53a-flights-map.js is a Leaflet GeoJSON feature of the route map, not a flight.
const NOT_FLIGHT = new Set(['properties']);
const ANCHORS = ['flight_number', 'airline', 'latitude'];

const code = ['53-flights.js', '53a-flights-map.js', '53b-flights-saver.js']
  .map((n) => noComments(read('custom_components/casora/scripts/local/' + n))).join('\n');
const reads = new Set([...code.matchAll(/\bf\.([a-z_][a-z0-9_]*)\b(?!\s*\()/g)].map((m) => m[1]));
for (const k of ANCHORS) assert.ok(reads.has(k), `the scan found no flight fields (no f.${k} in the Flights code)`);
const fields = [...reads].filter((k) => !NOT_FLIGHT.has(k));

const scenario = JSON.parse(read('dev/flightradar24_stub/scenario.json'));
const stubKeys = new Set();
const collect = (o) => {
  if (Array.isArray(o)) o.forEach(collect);
  else if (o && typeof o === 'object') {
    if ('flight_number' in o) Object.keys(o).forEach((k) => stubKeys.add(k));
    else Object.values(o).forEach(collect);
  }
};
collect(scenario);

const missing = fields.filter((k) => !stubKeys.has(k)).sort();
assert.deepEqual(missing, [], `no flight in the stub's scenario.json has: ${missing.join(', ')}`);
console.log('flights_stub_fields: ok');
