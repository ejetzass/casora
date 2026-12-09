// The flights tile and popups are drawn again every minute while a flight is in the air. A redraw must not build
// new Intl formats in 53-flights.js (the zone check, the offset of the home zone, the 12/24-hour probe): native ICU
// memory that V8 frees late. The same zone and language build their format once.
//   node dev/unit/flights_intl_cache.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#use12,validZone,zoneSeconds,model
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
let built = 0; // formats built by 53-flights.js itself (the core clock has its own, outside this script)
// Only a format built from a line of 53-flights.js counts (the caller's line), not the core clock it calls.
const counted = (C) => new Proxy(C, { construct(t, a, n) { if (/53-flights\.js/.test(new Error().stack.split('\n')[2])) built++; return Reflect.construct(t, a, n); } });
const IntlCounting = Object.create(Intl);
IntlCounting.DateTimeFormat = counted(Intl.DateTimeFormat);

const ctx = { console, Intl: IntlCounting, document: { querySelector: () => null, querySelectorAll: () => [] },
  setTimeout: () => ({}), clearTimeout: () => {}, casoraKickAll: () => {}, casoraLocale: () => 'de-DE' };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
vm.runInContext(CORE_CLOCK, ctx);
vm.runInContext(read('custom_components/casora/scripts/local/53-flights.js'), ctx, { filename: '53-flights.js' });

const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const flight = { id: 'x1', flight_number: 'KL1234', tracked_type: 'live', on_ground: 0, latitude: 10, longitude: 20,
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_origin_timezone_offset: 3600,
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', airport_destination_timezone_offset: 0,
  time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_scheduled_arrival: sec('2026-12-01T11:10:00Z') };
const hass = (zone, language) => ({ config: { time_zone: zone }, locale: { language }, states: {}, entities: {}, connection: {} });
const NOW = sec('2026-12-01T09:00:00Z') * 1000;

const draw = (h) => ctx._casoraFlights.model(h, flight, NOW);
const h = hass('Europe/Amsterdam', 'de');
draw(h);
assert.ok(built > 0, 'the first drawing builds its formats (the test sees them)');
const after1 = built;
for (let i = 0; i < 20; i++) draw(h);
assert.equal(built, after1, 'twenty more drawings of the same zone and language build no new Intl format');

// Another zone and language build theirs once, then stay cached.
const other = hass('America/New_York', 'en');
draw(other);
const after2 = built;
assert.ok(after2 > after1, 'a new zone and language build their own formats');
for (let i = 0; i < 20; i++) draw(other);
assert.equal(built, after2, 'and those are cached as well');
// The zone cache is keyed by zone: the same language in a new zone builds exactly one more format and reads that zone's
// offset (a constant key would reuse the first zone's format and show the same home time for every zone).
const textOf = (zone) => JSON.stringify(ctx._casoraFlights.model(hass(zone, 'de'), flight, NOW));
const beforeZones = built;
const lisbon = textOf('Europe/Lisbon');
assert.equal(built, beforeZones + 1, 'a new zone builds one format, the language is cached');
const tokyo = textOf('Asia/Tokyo');
assert.equal(built, beforeZones + 2, 'the next new zone builds one more');
assert.notEqual(lisbon, tokyo, 'two zones give two different home times');
assert.notEqual(lisbon, JSON.stringify(ctx._casoraFlights.model(h, flight, NOW)), 'Lisbon differs from Amsterdam');
for (let i = 0; i < 5; i++) { textOf('Europe/Lisbon'); textOf('Asia/Tokyo'); }
assert.equal(built, beforeZones + 2, 'both zones are cached now');
console.log('ok flights_intl_cache');
