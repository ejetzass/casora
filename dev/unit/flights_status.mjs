// Flight status and time until landing (scripts/local/53-flights.js): one status rule for departure and arrival, one
// landing rule for the tile and the popup, the duration format. Checked through the model the popup shows.
//   node dev/unit/flights_status.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#model,airborne
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');

const runtime = () => {
  const ctx = { console, document: { querySelector: () => null, querySelectorAll: () => [] },
    setTimeout: () => ({}), clearTimeout: () => {}, casoraKickAll: () => {}, casoraLocale: () => 'de-DE' };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  vm.runInContext(SRC, ctx);
  return ctx._casoraFlights;
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const MIN = 60000;
const hass = { config: { time_zone: 'Europe/Amsterdam' }, states: {}, entities: {}, connection: {} };
const flight = (over = {}) => ({
  id: 'x1', flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, airline_short: 'Testair', aircraft_model: 'Boeing 737-800',
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_origin_timezone_offset: 3600,
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', airport_destination_timezone_offset: 0,
  time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_scheduled_arrival: sec('2026-12-01T11:10:00Z'), ...over,
});
// The arrival's status line, read from the popup model.
const arrStatus = (F, f, now = sec('2026-12-01T09:00:00Z') * 1000) => plain(F.model(hass, f, now)).arr.line.split(' · ')[1] || '';
const depStatus = (F, f, now = sec('2026-12-01T09:00:00Z') * 1000) => plain(F.model(hass, f, now)).dep.line.split(' · ')[1] || '';

// ── Status: under 5 minutes off schedule shows no status; 5 minutes or more shows late or early ──
{
  const F = runtime();
  assert.equal(depStatus(F, flight({ time_estimated_departure: sec('2026-12-01T08:04:00Z') })), '', '4 min late: no status');
  assert.equal(depStatus(F, flight({ time_estimated_departure: sec('2026-12-01T08:05:00Z') })), '5 Min. später', '5 min late');
  assert.equal(depStatus(F, flight({ time_estimated_departure: sec('2026-12-01T08:05:24Z') })), '5 Min. später', '5.4 min late: 5');
  assert.equal(depStatus(F, flight({ time_estimated_departure: sec('2026-12-01T08:05:36Z') })), '6 Min. später', '5.6 min late: 6');
  assert.equal(depStatus(F, flight({ time_estimated_departure: sec('2026-12-01T07:54:00Z') })), '6 Min. früher', '6 min early');
  assert.equal(depStatus(F, flight({ time_estimated_departure: sec('2026-12-01T07:56:00Z') })), '', '4 min early: no status');
  assert.equal(arrStatus(F, flight({ time_estimated_arrival: sec('2026-12-01T11:35:00Z') })), '25 Min. später', 'arrival, the spec example');
  assert.equal(plain(F.model(hass, flight({ time_estimated_arrival: sec('2026-12-01T11:35:00Z') }), NOW0())).arr.line,
    '11:35 (12:35 Amsterdam) · 25 Min. später', 'the popup line for the arrival, as the ticket shows it');
}
function NOW0() { return sec('2026-12-01T09:00:00Z') * 1000; }

// ── Real times: after the real departure "abgeflogen {time}", after the real landing "gelandet {time}" ──
{
  const F = runtime();
  const dep = plain(F.model(hass, flight({ time_estimated_departure: sec('2026-12-01T08:00:00Z'), time_real_departure: sec('2026-12-01T08:12:00Z') }), NOW0()));
  assert.equal(dep.dep.line, '09:00 · abgeflogen 09:12', 'departed: the planned time and the real one');
  const arr = plain(F.model(hass, flight({ time_real_departure: sec('2026-12-01T08:12:00Z'), time_real_arrival: sec('2026-12-01T11:33:00Z') }), NOW0()));
  assert.equal(arr.arr.line, '11:10 (12:10 Amsterdam) · gelandet 11:33', 'landed: the planned time and the real one');
  assert.equal(arr.arr.landing, null, 'landed: no time until landing');
}

// ── Landing: counts to the estimate, else the schedule; hidden under 1 minute, after the time, after landing ──
const landing = (F, f, now) => plain(F.model(hass, f, now)).arr.landing;
{
  const F = runtime();
  const est = sec('2026-12-01T11:35:00Z');
  const f = flight({ time_estimated_arrival: est });
  assert.equal(landing(F, f, (est - 80 * 60) * 1000), 'landet in 1 Std. 20 Min.', '80 min to go');
  assert.equal(landing(F, f, (est - 120 * 60) * 1000), 'landet in 2 Std.', '120 min to go');
  assert.equal(landing(F, f, (est - 20 * 60) * 1000), 'landet in 20 Min.', '20 min to go');
  // Between whole minutes: the time to go counts down in whole minutes (floor), the delay rounds to the nearest.
  assert.equal(landing(F, f, (est - 80.9 * 60) * 1000), 'landet in 1 Std. 20 Min.', '80.9 min to go: the minute not yet over is not counted');
  // The duration form: "{h} Std. {m} Min.", under an hour "{m} Min.", whole hours "{h} Std.".
  assert.equal(landing(F, f, (est - 59 * 60) * 1000), 'landet in 59 Min.', 'under an hour');
  assert.equal(landing(F, f, (est - 60 * 60) * 1000), 'landet in 1 Std.', 'one whole hour');
  assert.equal(landing(F, f, (est - 61 * 60) * 1000), 'landet in 1 Std. 1 Min.', 'one hour and a minute');
  assert.equal(landing(F, f, (est - 30) * 1000), null, 'under one minute: hidden');
  assert.equal(landing(F, f, (est + 60) * 1000), null, 'the estimate has passed in the air: hidden');
  assert.equal(landing(F, flight({ time_estimated_arrival: est, time_real_arrival: est - 60 }), (est - 80 * 60) * 1000), null,
    'after landing: hidden');
  const sched = sec('2026-12-01T11:10:00Z');
  assert.equal(landing(F, flight({ time_estimated_arrival: undefined }), (sched - 80 * 60) * 1000), 'landet in 1 Std. 20 Min.',
    'no estimate: counts to the scheduled arrival');
}

console.log('flights_status: ok');
