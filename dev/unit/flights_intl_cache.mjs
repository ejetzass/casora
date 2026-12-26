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
let wallCalls = 0;
const sharedWall = ctx.casoraWall;
assert.equal(typeof sharedWall, 'function', 'the real shared timezone helper is loaded');
ctx.casoraWall = (...args) => { wallCalls++; return sharedWall(...args); };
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
assert.ok(wallCalls > 0, 'Flight offset calculations use the shared casoraWall helper');
assert.equal(built, 0, '53-flights.js builds no Intl format of its own');
for (let i = 0; i < 20; i++) draw(h);
assert.equal(built, 0, 'twenty more drawings still build no Intl format in 53-flights.js');

// Different HA zones still produce different home-time output through the shared helper.
const other = hass('America/New_York', 'en');
draw(other);
assert.equal(built, 0, 'a new zone still does not build an Intl format in 53-flights.js');
for (let i = 0; i < 20; i++) draw(other);
assert.equal(built, 0, 'repeated drawings in that zone still build no local Intl format');
const textOf = (zone) => JSON.stringify(ctx._casoraFlights.model(hass(zone, 'de'), flight, NOW));
const lisbon = textOf('Europe/Lisbon');
const tokyo = textOf('Asia/Tokyo');
assert.notEqual(lisbon, tokyo, 'two zones give two different home times');
assert.notEqual(lisbon, JSON.stringify(ctx._casoraFlights.model(h, flight, NOW)), 'Lisbon differs from Amsterdam');
for (let i = 0; i < 5; i++) { textOf('Europe/Lisbon'); textOf('Asia/Tokyo'); }
assert.equal(built, 0, 'all zones continue to use the shared formatter');
console.log('ok flights_intl_cache');
