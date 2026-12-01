// Flights popups (scripts/local/53-flights.js): which popup a tap on the Flights tile opens, the list's rows, the flight
// popup's texts, and the row's flight. Checked through the module's interface: the text the user reads and the target.
//   node dev/unit/flights_popup.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#target,listModel,model,title,progress
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const CORE = read('custom_components/casora/scripts/casora-core.js');
const START = 'window.casoraClockText = function (hass, use12, now) {';
const a = CORE.indexOf(START);
const CLOCK = CORE.slice(a, CORE.indexOf('\n    };', a) + '\n    };'.length);
const SOURCE = 'sensor.flight_tracker_one_tracked';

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
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const MIN = 60000;
const T0 = sec('2026-12-01T09:00:00Z') * 1000;
const house = () => {
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, states: {}, entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } },
    connection: { addEventListener() {} } };
  hass.set = (flights) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: String(flights.length), attributes: { flights } } }; };
  return hass;
};
const fl = (id, extra = {}) => ({
  id, flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, airline_short: 'Testair', aircraft_model: 'Boeing 737-800',
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_origin_timezone_offset: 3600,
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', airport_destination_timezone_offset: 0,
  time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_scheduled_arrival: sec('2026-12-01T11:10:00Z'),
  time_estimated_arrival: sec('2026-12-01T11:35:00Z'), ...extra,
});
// Both flights seen moving, so both are in the air at T0 + 1 minute.
const inAir = (F, hass, flights) => {
  hass.set(flights.map((f) => ({ ...f })));
  F.airborne(hass, T0);
  hass.set(flights.map((f) => ({ ...f, latitude: f.latitude + 0.05 })));
  return T0 + MIN;
};

// ── One flight in the air: a tap opens its flight popup ──
{
  const F = runtime(); const hass = house();
  const now = inAir(F, hass, [fl('a1', { flight_number: 'KL1234' })]);
  const t = plain(F.target(hass, now));
  assert.equal(t.kind, 'flight', 'one flight: its popup');
  assert.equal(t.key, plain(F.airborne(hass, now))[0].key, 'the popup is for that flight');
  assert.equal(plain(F.title(hass, now)), 'KL1234', 'the flight popup is titled with the flight number');
}

// ── Two or more in the air: a tap opens the list; a row opens that flight's popup ──
{
  const F = runtime(); const hass = house();
  const now = inAir(F, hass, [
    fl('b1', { flight_number: 'KL2000', time_estimated_arrival: sec('2026-12-01T12:00:00Z') }),
    fl('b2', { flight_number: 'KL1100', time_estimated_arrival: sec('2026-12-01T11:30:00Z'), airport_origin_city: 'Lisbon',
      airport_origin_code_iata: 'LIS', airport_destination_city: 'Amsterdam', airport_destination_code_iata: 'AMS' }),
  ]);
  assert.equal(F.target(hass, now).kind, 'list', 'two flights: the list');
  const list = plain(F.listModel(hass, now));
  assert.equal(list.title, 'Flüge', 'list title');
  assert.equal(list.line, '2 in der Luft', 'the count under the title');
  assert.deepEqual(list.rows.map((r) => r.label), ['KL1100', 'KL2000'], 'rows: the flight that lands first on top');
  assert.equal(list.rows[0].route, 'Lisbon LIS → Amsterdam AMS', 'row: the route');
  const row = list.rows[1];
  const popup = plain(F.model(hass, F.flightOf(hass, row.key, now), now));
  assert.equal(popup.title, 'KL2000', 'the row opens that flight');
  assert.equal(F.listModel(hass, now).rows.length, 2);
}

// ── No flight in the air: no popup at all ──
{
  const F = runtime(); const hass = house();
  hass.set([fl('c1', { tracked_type: 'schedule' })]);
  assert.equal(F.target(hass, T0), null, 'nothing in the air: no target');
}

// ── Flight popup texts: airline · aircraft type, the progress "1:40 von 2:23" from real departure and estimated arrival ──
{
  const F = runtime(); const hass = house();
  const f = fl('d1', { time_real_departure: sec('2026-12-01T08:00:00Z') });
  const now = sec('2026-12-01T09:40:00Z') * 1000;
  const m = plain(F.model(hass, f, now));
  assert.equal(m.sub, 'Testair · Boeing 737-800', 'airline · aircraft type');
  assert.equal(m.dep.label, 'Abflug');
  assert.equal(m.dep.place, 'Amsterdam AMS');
  assert.equal(m.arr.label, 'Ankunft');
  assert.equal(m.arr.place, 'Lisbon LIS');
  assert.equal(m.progress.text, '1:40 von 3:35', 'progress: flown of total, the short h:mm form');
  assert.equal(m.progress.pct, 47, 'progress: 100 min of 215 min, rounded');
}
{
  const F = runtime(); const hass = house();
  const m = plain(F.model(hass, fl('e1', { aircraft_model: undefined, airline_short: undefined, airline: undefined }),
    T0));
  assert.equal(m.sub, '', 'no airline and no aircraft: no line');
}

// ── Missing city and code: the side shows what it has; a city without code shows the city ──
{
  const F = runtime(); const hass = house();
  const m = plain(F.model(hass, fl('f1', { airport_origin_city: undefined, airport_origin_code_iata: 'AMS' }), T0));
  assert.equal(m.dep.place, 'AMS', 'no city: the IATA code alone');
  const n = plain(F.model(hass, fl('f2', { airport_destination_code_iata: undefined }), T0));
  assert.equal(n.arr.place, 'Lisbon', 'no code: the city alone');
}

// ── Escaping: FlightRadar24 strings are plain data here; the popup escapes them when it draws them ──
{
  const F = runtime();
  assert.equal(F.escape('<img src=x onerror=alert(1)>&"\''), '&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;');
}

console.log('flights_popup: ok');
