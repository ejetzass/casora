// The FlightRadar24 stub's made-up flights (dev/flightradar24_stub/scenario.json) carry every flight field that the
// Flights unit tests use in their fixtures and the Flights code reads. A field no stub flight has would pass the
// check against the real integration unseen. Fixture fields: the keys of every object literal in dev/unit/flights_*.mjs
// that holds a FlightRadar24 flight key (flight_number, time_scheduled_*, segment_state, aircraft_*, airport_*, ...).
//   node dev/unit/flights_stub_fields.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js
// @deckt: custom_components/casora/scripts/local/53b-flights-saver.js
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const ME = 'flights_stub_fields.mjs';
const FLIGHT_KEY = /^(flight_number|tracked_type|on_ground|segment_state|aircraft_\w+|airline\w*|airport_\w+|time_(scheduled|estimated|real)_\w+)$/;

// The top-level keys of the object literal that starts at s[at] ('{').
const keysOf = (s, at) => {
  let depth = 0, top = '';
  for (let i = at; i < s.length; i++) {
    const c = s[i];
    if ('{[('.includes(c)) depth++;
    else if ('}])'.includes(c)) { if (--depth === 0) break; } else if (depth === 1) top += c;
  }
  return [...top.matchAll(/(?:^|[,\s{])([a-z][a-z_0-9]*)\s*:/g)].map((m) => m[1]);
};

const used = new Set();
for (const name of fs.readdirSync(new URL('./', import.meta.url)).filter((n) => /^flights_.*\.mjs$/.test(n) && n !== ME && n !== 'flights_fixtures.mjs')) {
  const src = read('dev/unit/' + name);
  for (const m of src.matchAll(/\{/g)) {
    const keys = keysOf(src, m.index);
    if (keys.some((k) => FLIGHT_KEY.test(k))) keys.forEach((k) => used.add(k));
  }
}

// Only fields the Flights code names count: a fixture may carry others (the integration's own bookkeeping).
const CODE = ['53-flights', '53a-flights-map', '53b-flights-saver'].map((n) => read(`custom_components/casora/scripts/local/${n}.js`)).join('\n');
const readFields = [...used].filter((k) => new RegExp(`\\b${k}\\b`).test(CODE));

const scenario = JSON.parse(read('dev/flightradar24_stub/scenario.json'));
const stubKeys = new Set();
const collect = (o) => {
  if (Array.isArray(o)) o.forEach(collect);
  else if (o && typeof o === 'object') { if ('flight_number' in o) Object.keys(o).forEach((k) => stubKeys.add(k)); else Object.values(o).forEach(collect); }
};
collect(scenario);

assert.ok(readFields.includes('flight_number') && readFields.includes('time_scheduled_arrival'), 'the fixture scan found no flight fields');
const missing = readFields.filter((k) => !stubKeys.has(k)).sort();
assert.deepEqual(missing, [], `no flight in the stub's scenario.json has: ${missing.join(', ')}`);
console.log('flights_stub_fields: ok');
