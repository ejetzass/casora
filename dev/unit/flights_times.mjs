// Flight times (scripts/local/53-flights.js): the airport clock from FlightRadar24's offset, the home time when it differs.
// Input → expected-output tables, read through the model the popup shows. The clock is Casora core's own formatter
// (window.casoraClockText, taken from casora-core.js as it is). Lessons from prototype/flights-v1: midnight, the date
// line, a daylight-saving change, missing estimate and missing real time.
//   node dev/unit/flights_times.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#model,times,clockOf,homeOf
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const CORE = read('custom_components/casora/scripts/casora-core.js');
// The core formatter as it stands in casora-core.js (one function, from its first line to its closing line).
const START = 'window.casoraClockText = function (hass, use12, now) {';
const a = CORE.indexOf(START);
assert.ok(a > 0, 'casoraClockText missing in casora-core.js');
const CLOCK = CORE.slice(a, CORE.indexOf('\n    };', a) + '\n    };'.length);

const runtime = () => {
  const ctx = { console, document: { querySelector: () => null, querySelectorAll: () => [] },
    setTimeout: () => ({}), clearTimeout: () => {}, casoraKickAll: () => {}, casoraLocale: () => 'de-DE' };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CLOCK, ctx);
  vm.runInContext(SRC, ctx);
  return ctx._casoraFlights;
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const sec = (iso) => Math.round(Date.parse(iso) / 1000); // FlightRadar24 gives Unix seconds
const hass = (zone = 'Europe/Amsterdam') => ({ config: { time_zone: zone }, states: {}, entities: {}, connection: {} });
// A flight as FlightRadar24 lists it (shape of the tracked list); times are set per case.
const flight = (over = {}) => ({
  id: 'x1', flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, airline_short: 'Testair', aircraft_model: 'Boeing 737-800',
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_origin_timezone_offset: 3600, airport_origin_timezone_abbr: 'CET',
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', airport_destination_timezone_offset: 0, airport_destination_timezone_abbr: 'WET',
  ...over,
});
const NOW = sec('2026-12-01T12:00:00Z') * 1000;

// ── The time table: each row is an input flight and what the popup shows for its two times ──
const CASES = [
  { name: 'midnight: the departure crosses 00:00 at home, the arrival is the next day at home',
    f: flight({ time_scheduled_departure: sec('2026-12-01T23:50:00Z'), time_scheduled_arrival: sec('2026-12-02T01:20:00Z') }),
    dep: '00:50', arr: '01:20 (02:20 Amsterdam)' },
  { name: 'date line: an arrival 13 h ahead lands on the day after, in the airport time',
    f: flight({ airport_origin_city: 'Honolulu', airport_origin_code_iata: 'HNL', airport_origin_timezone_offset: -36000,
      airport_destination_city: 'Auckland', airport_destination_code_iata: 'AKL', airport_destination_timezone_offset: 46800,
      time_scheduled_departure: sec('2026-12-01T20:00:00Z'), time_scheduled_arrival: sec('2026-12-02T10:00:00Z') }),
    dep: '10:00 (21:00 Amsterdam)', arr: '23:00 (11:00 Amsterdam)' },
  { name: 'daylight saving: the home time shows before the change (+1 ≠ +2) and is hidden after it (+2 = +2)',
    f: flight({ airport_destination_city: 'Johannesburg', airport_destination_code_iata: 'JNB', airport_destination_timezone_offset: 7200,
      time_scheduled_departure: sec('2026-03-29T00:00:00Z'), time_scheduled_arrival: sec('2026-03-29T00:30:00Z') }),
    dep: '01:00', arr: '02:30 (01:30 Amsterdam)' },
  { name: 'daylight saving, after the change: the same airport time is the home time, so no home time',
    f: flight({ airport_origin_timezone_offset: 7200, airport_destination_city: 'Johannesburg', airport_destination_code_iata: 'JNB',
      airport_destination_timezone_offset: 7200, time_scheduled_departure: sec('2026-03-29T02:00:00Z'), time_scheduled_arrival: sec('2026-03-29T02:30:00Z') }),
    dep: '04:00', arr: '04:30' },
  { name: 'missing estimate: the scheduled time stands in for it',
    f: flight({ time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_scheduled_arrival: sec('2026-12-01T11:10:00Z') }),
    dep: '09:00', arr: '11:10 (12:10 Amsterdam)' },
  { name: 'missing real time: no status word while only the estimate is known',
    f: flight({ time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_estimated_departure: sec('2026-12-01T08:00:00Z'),
      time_scheduled_arrival: sec('2026-12-01T11:10:00Z') }),
    dep: '09:00', arr: '11:10 (12:10 Amsterdam)' },
];
for (const c of CASES) {
  const F = runtime();
  const m = plain(F.model(hass(), c.f, NOW));
  assert.equal(m.dep.line, c.dep, `${c.name}: departure line`);
  assert.equal(m.arr.line, c.arr, `${c.name}: arrival line`);
}

// ── No offset from FlightRadar24: no airport clock for that side (no guess from the browser's zone) ──
{
  const F = runtime();
  const f = flight({ airport_origin_timezone_offset: undefined, time_scheduled_departure: sec('2026-12-01T08:00:00Z') });
  assert.equal(plain(F.model(hass(), f, NOW)).dep.line, '', 'no offset: no departure time');
}

// ── No HA zone: no home time at all, the airport time stands alone ──
{
  const F = runtime();
  const f = flight({ airport_destination_timezone_offset: 7200, time_scheduled_arrival: sec('2026-03-29T00:30:00Z') });
  assert.equal(plain(F.model({ config: {}, states: {}, entities: {}, connection: {} }, f, NOW)).arr.line, '02:30',
    'no HA zone: no home time');
}

console.log(`flights_times: ok (${CASES.length} tables)`);
