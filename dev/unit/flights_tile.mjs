// Flights tile on Home (scripts/local/53-flights.js F.tile): what the tile says and when it is off the Dashboard.
// Checked through the module's view, with the text the user reads. Synthetic flights and cities only.
//   node dev/unit/flights_tile.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#tile,hidden,routeText,watch
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const MIN = 60000;
const T0 = 1800000000000;
const SOURCE = 'sensor.flight_tracker_one_tracked';

const runtime = () => {
  const ctx = {
    console,
   
    document: { querySelector: () => null, querySelectorAll: () => [] },
    setTimeout: () => ({}), clearTimeout: () => {},
    casoraKickAll: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
vm.runInContext(SRC, ctx);
  return ctx._casoraFlights;
};
const plain = (x) => JSON.parse(JSON.stringify(x));

// A house with the FlightRadar24 source and flights that have all been seen moving, so they are in the air.
const house = () => {
  const hass = {
    entities: { [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } },
    states: {},
    connection: { addEventListener() {} },
  };
  hass.set = (flights) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: String(flights.length), attributes: { flights } } }; };
  return hass;
};
const fl = (id, extra = {}) => ({
  id, flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, altitude: 31000, ground_speed: 450, heading: 90,
  airport_origin_code_iata: 'AMS', airport_origin_city: 'Amsterdam',
  airport_destination_code_iata: 'LIS', airport_destination_city: 'Lisbon',
  time_estimated_arrival: T0 / 1000 + 4800, ...extra,
});
// Put the flights in the air: a baseline, then one step of movement, and the view read at that moment.
const inAir = (F, hass, flights, now = T0 + MIN) => {
  hass.set(flights.map((f) => ({ ...f })));
  F.airborne(hass, T0);
  hass.set(flights.map((f) => ({ ...f, latitude: f.latitude + 0.05 })));
  return now;
};

// ── Off the Dashboard without a flight in the air; the Studio preview shows the tile with its state text ──
{
  const F = runtime(); const hass = house();
  hass.set([fl('a1', { tracked_type: 'schedule' })]);
  assert.equal(plain(F.tile(hass, T0)).hidden, true, 'no flight in the air: off the Dashboard');
  const preview = plain(F.tile(hass, T0, { preview: true }));
  assert.equal(preview.hidden, false, 'Studio preview: shown');
  assert.equal(preview.idle, 'Kein Flug in der Luft', 'Studio preview: the state text with no flight in the air');
  assert.equal(preview.name, 'Flüge');
}

// ── One flight in the air: the tile shows it with its number and route, no counter ──
{
  const F = runtime(); const hass = house();
  const now = inAir(F, hass, [fl('b1')]);
  const t = plain(F.tile(hass, now));
  assert.equal(t.hidden, false, 'shown with a flight in the air');
  assert.equal(t.name, 'Flüge');
  assert.equal(t.first.full, 'KL1234 · landet in 1 Std. 19 Min.', 'line 1: the flight number and the time until landing (80 min less 1 min)');
  assert.equal(t.first.short, 'KL1234 · landet in 1 Std. 19 Min.', 'line 1 is never cut: its short form keeps it');
  assert.equal(t.route.full, 'Amsterdam AMS → Lisbon LIS', 'line 2: city and IATA on both sides');
  assert.equal(t.route.short, 'AMS → LIS', 'narrow: the cities drop, the IATA codes stay');
  assert.equal(t.idle, null);
}

// ── Several in the air: the one that lands first is on line 1, the others are a +N counter ──
{
  const F = runtime(); const hass = house();
  const flights = [
    fl('c1', { flight_number: 'KL2000', time_estimated_arrival: T0 / 1000 + 9000 }),
    fl('c2', { flight_number: 'KL1100', time_estimated_arrival: T0 / 1000 + 3000 }),
    fl('c3', { flight_number: 'KL3300', time_estimated_arrival: T0 / 1000 + 6000 }),
  ];
  const now = inAir(F, hass, flights);
  const three = plain(F.tile(hass, now));
  assert.equal(three.name, 'Flüge', 'the name never changes to a count');
  assert.equal(three.first.full, 'KL1100 · landet in 49 Min. +2', 'the flight that lands first, the time until landing, plus +2 for the other two');
  assert.equal(three.first.short, 'KL1100 · landet in 49 Min. +2', 'the counter is never cut: its short form keeps it');
  assert.equal(three.route.full, 'Amsterdam AMS → Lisbon LIS');

  const two = plain(F.tile(house(), T0));
  assert.equal(two.hidden, true, 'the empty house is off');
}
{
  const F = runtime(); const hass = house();
  const flights = [fl('d1', { flight_number: 'KL2000', time_estimated_arrival: T0 / 1000 + 9000 }),
    fl('d2', { flight_number: 'KL1100', time_estimated_arrival: T0 / 1000 + 3000 })];
  const now = inAir(F, hass, flights);
  const t = plain(F.tile(hass, now));
  assert.equal(t.first.full, 'KL1100 · landet in 49 Min. +1', 'two in the air: +1');
  assert.equal(t.name, 'Flüge');
}

// ── Cities: a side without a city shows its IATA code alone ──
{
  const F = runtime(); const hass = house();
  const now = inAir(F, hass, [fl('e1', { airport_origin_city: '', airport_destination_city: undefined })]);
  const t = plain(F.tile(hass, now));
  assert.equal(t.route.full, 'AMS → LIS', 'no city on either side: IATA codes only');
  assert.equal(t.route.short, 'AMS → LIS');
}
{
  const F = runtime(); const hass = house();
  const now = inAir(F, hass, [fl('e2', { airport_origin_city: undefined })]);
  assert.equal(plain(F.tile(hass, now)).route.full, 'AMS → Lisbon LIS', 'one side without a city: that side is the IATA code alone');
}

// ── The tile follows the source entity, so the Dashboard redraws when it changes ──
{
  const F = runtime(); const hass = house();
  hass.set([]);
  assert.deepEqual(plain(F.watch(hass)), [SOURCE]);
}

// ── No FlightRadar24: no tile at all ──
{
  const F = runtime();
  const hass = { entities: {}, states: {}, connection: {} };
  assert.equal(plain(F.tile(hass, T0)).hidden, true, 'no FlightRadar24: hidden');
  assert.equal(plain(F.tile(hass, T0, { preview: true })).hidden, true, 'no FlightRadar24: hidden even in the preview');
}

console.log('flights_tile: ok');
