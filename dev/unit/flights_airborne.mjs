// Tracked flights in the air (scripts/local/53-flights.js F.airborne): the rule for when a flight counts and its order.
// The rule follows FlightRadar24: live + ground flag airborne + a real position. A flight ends when on_ground is 1, when
// tracked_type is no longer live, or when segment_state is landed, arrived or lost.
// Controlled clock: `now` is passed in. Synthetic flights only (shapes copy the integration's code).
//   node dev/unit/flights_airborne.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#airborne,eligible,flightKey,scheduleMinute
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const MIN = 60000;
const T0 = 1800000000000; // a fixed instant; every time below is T0 plus an offset

// A fresh module per runtime: a new vm context is a page reload. Timers and kicks are the test's own.
let F, timers, kicks;
const runtime = () => {
  timers = [];
  kicks = [];
  const ctx = {
    console,
   
    document: { querySelector: () => null, querySelectorAll: () => [] },
    setTimeout: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.live = false; },
    casoraKickAll: (reason) => kicks.push(reason),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
vm.runInContext(SRC, ctx);
  F = ctx._casoraFlights;
  return F;
};
const fireTimers = () => { const due = timers.filter((t) => t.live); timers = []; due.forEach((t) => { t.live = false; t.fn(); }); return due.length; };
// The module runs in its own realm: copy results so deepStrictEqual compares values, not prototypes.
const air = (hass, now) => JSON.parse(JSON.stringify(F.airborne(hass, now)));
const labels = (rows) => rows.map((r) => r.label);

// A hass with one FlightRadar24 tracked-flights sensor whose flights list can be replaced at any time.
const SOURCE = 'sensor.flight_tracker_one_tracked';
const house = () => {
  const hass = {
    entities: { [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } },
    states: {},
  };
  hass.set = (flights, state = String(flights.length)) => {
    hass.states = { ...hass.states, [SOURCE]: { entity_id: SOURCE, state, attributes: { flights } } };
  };
  return hass;
};
// A live, airborne synthetic flight.
const fl = (id, extra = {}) => ({
  id, flight_number: 'XY123', callsign: 'TST123', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0, segment_state: 'airborne',
  latitude: 10, longitude: 20, altitude: 31000, ground_speed: 450, heading: 90, vertical_speed: 0,
  airline_short: 'Testair', airport_origin_code_iata: 'AAA', airport_origin_city: 'Amsterdam',
  airport_destination_code_iata: 'BBB', airport_destination_city: 'Lisbon',
  time_scheduled_arrival: T0 / 1000 + 7200, time_estimated_arrival: T0 / 1000 + 7800, ...extra,
});

// The sample flights copy shapes of AlexandrErohin/home-assistant-flightradar24 (api/flight.py).
const HOURS = 60 * MIN;

// 1. _update_flights_data: a live flight the feed lists now. It is in the air on the first read: no baseline needed.
{
  runtime(); const hass = house();
  hass.set([fl('s1', { segment_state: 'airborne' })]);
  const rows = air(hass, T0);
  assert.deepEqual(labels(rows), ['XY123'], 'live, on_ground 0, airborne: in the air on the first read');
  assert.equal(rows[0].origin.iata, 'AAA');
  assert.equal(rows[0].origin.city, 'Amsterdam');
  assert.equal(rows[0].destination.iata, 'BBB');
}

// 2. _on_tracked_live_missing: out of the live feed while airborne (an ocean gap). The entry keeps its last position
// and gets missing_since; it stays in the air however long the position stays frozen.
{
  runtime(); const hass = house();
  const gap = fl('s2', { segment_state: 'airborne', missing_since: T0 / 1000 });
  hass.set([gap]);
  assert.deepEqual(labels(air(hass, T0)), ['XY123'], 'missing from the feed: in the air');
  assert.deepEqual(labels(air(hass, T0 + 11 * MIN)), ['XY123'], 'same position after 11 minutes: still in the air');
  assert.deepEqual(labels(air(hass, T0 + 3 * HOURS)), ['XY123'], 'same position after 3 hours: still in the air');
}

// 3. _on_tracked_live_missing with probe 'landed': landed below coverage. The last ground flag still reads 0.
{
  runtime(); const hass = house();
  hass.set([fl('s3', { segment_state: 'landed', missing_since: T0 / 1000, arrival_feed_misses: 1 })]);
  assert.deepEqual(air(hass, T0), [], 'segment landed with on_ground still 0: not in the air');
}

// Samples 4 and 5 are what _finish_segment leaves behind. It pops the missing keys, sets segment_state (arrived or
// lost), appends completed_ids, then either turns a flight-number entry into a schedule entry (registration removed,
// position and on_ground kept) or, for a registration entry, replaces it by an aircraft stub (see aircraftStub).
const finished = (id, state, extra = {}) => {
  const f = fl(id, { tracked_type: 'schedule', segment_state: state, completed_ids: [id], ...extra });
  delete f.aircraft_registration;
  return f;
};
// The stub has no flight number, callsign, heading, speed or estimated arrival; its origin is the old destination.
const aircraftStub = (id, state) => ({
  id, latitude: 10, longitude: 20, altitude: 31000, on_ground: 0, aircraft_registration: 'T-AAAA', airline_short: 'Testair',
  airport_origin_code_iata: 'BBB', airport_origin_city: 'Lisbon',
  tracked_by: 'aircraft_registration', tracked_type: 'aircraft', tracked_query: 'T-AAAA', segment_state: state, completed_ids: [id],
});

// 4. _finish_segment(arrived=True): a flight-number entry turns into a schedule entry (segment 'arrived'); a
// registration entry turns into an aircraft stub that copies on_ground (0) and the last position.
{
  runtime(); const hass = house();
  hass.set([finished('s4a', 'arrived')]);
  assert.deepEqual(air(hass, T0), [], 'flight-number entry, arrived: not in the air');
  hass.set([aircraftStub('s4b', 'arrived')]);
  assert.deepEqual(air(hass, T0), [], 'registration entry as aircraft stub, arrived: not in the air');
}

// 5. _finish_segment(arrived=False): the segment is lost, silently, with the last position still on the entry.
{
  runtime(); const hass = house();
  hass.set([finished('s5a', 'lost')]);
  assert.deepEqual(air(hass, T0), [], 'flight-number entry, lost: not in the air');
  hass.set([aircraftStub('s5b', 'lost')]);
  assert.deepEqual(air(hass, T0), [], 'registration entry as aircraft stub, lost: not in the air');
}

// Guard for the rule, not an integration path: segment_state landed, arrived or lost ends a flight even while the
// entry still reads live with on_ground 0.
for (const state of ['landed', 'arrived', 'lost']) {
  runtime(); const hass = house();
  hass.set([fl('gd', { segment_state: state })]);
  assert.deepEqual(air(hass, T0), [], `live, on_ground 0 but segment ${state}: not in the air`);
}

// segment_state only ends a flight: a missing field, or any other value, changes nothing.
for (const [name, extra] of [['missing', {}], ['scheduled', { segment_state: 'scheduled' }], ['departed', { segment_state: 'departed' }],
  ['null', { segment_state: null }], ['an unknown word', { segment_state: 'tbd' }]]) {
  runtime(); const hass = house();
  const f = fl('q1', extra);
  if (name === 'missing') delete f.segment_state;
  hass.set([f]);
  assert.deepEqual(labels(air(hass, T0)), ['XY123'], `segment_state ${name}, live and on_ground 0: in the air`);
}

// On the ground: not in the air, with or without a segment_state.
{
  runtime(); const hass = house();
  hass.set([fl('g1', { on_ground: 1, segment_state: 'airborne' })]);
  assert.deepEqual(air(hass, T0), [], 'on_ground 1: not in the air');
}

// The position is read as it stands: moving is not needed, a changed position proves nothing.
{
  runtime(); const hass = house();
  hass.set([fl('f1')]);
  assert.equal(air(hass, T0).length, 1);
  hass.set([fl('f1', { latitude: 10.5 })]);
  assert.equal(air(hass, T0 + MIN).length, 1, 'moved: still in the air');
  hass.set([fl('f1', { on_ground: 1 })]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'landed: out at once');
  hass.set([fl('f1', { on_ground: 0 })]);
  assert.equal(air(hass, T0 + 3 * MIN).length, 1, 'airborne again: back in at once');
}

// ── Eligibility: a flight that is not live and airborne with a real position never shows ──
const bad = {
  'ground flag missing': { on_ground: undefined },
  'ground flag as text 1': { on_ground: '1' },
  'ground flag true': { on_ground: true },
  'schedule stub': { tracked_type: 'schedule' },
  'registration stub with coordinates': { tracked_type: 'aircraft' },
  'tracked type missing': { tracked_type: undefined },
  'position missing': { latitude: undefined, longitude: undefined },
  'latitude NaN': { latitude: NaN },
  'latitude out of range': { latitude: 91 },
  'longitude out of range': { longitude: -181 },
  'coordinate as text': { latitude: '10' },
  'position exactly (0, 0), no fix': { latitude: 0, longitude: 0 },
};
for (const [name, extra] of Object.entries(bad)) {
  runtime(); const hass = house();
  hass.set([fl('e1', extra)]);
  assert.deepEqual(air(hass, T0), [], `${name}: not in the air`);
}

// ── The ground flag as the old branch read it: 0, '0' and false are airborne ──
for (const [name, value] of [['0', 0], ["'0'", '0'], ['false', false]]) {
  runtime(); const hass = house();
  hass.set([fl('g0', { on_ground: value })]);
  assert.deepEqual(labels(air(hass, T0)), ['XY123'], `on_ground ${name}: airborne`);
}

// ── Unavailable source: nothing in the air; back again, the flights count at once ──
{
  runtime(); const hass = house();
  hass.set([fl('u1')]);
  hass.states[SOURCE] = { entity_id: SOURCE, state: 'unavailable', attributes: {} };
  assert.deepEqual(air(hass, T0 + MIN), [], 'unavailable: nothing');
  hass.set([fl('u1')]);
  assert.deepEqual(labels(air(hass, T0 + 2 * MIN)), ['XY123'], 'back after unavailable: in the air');
}

// ── Several in the air: the one that lands first comes first ──
{
  runtime(); const hass = house();
  const late = fl('m1', { flight_number: 'XY200', time_estimated_arrival: T0 / 1000 + 9000 });
  const soon = fl('m2', { flight_number: 'XY100', time_estimated_arrival: T0 / 1000 + 3000 });
  hass.set([late, soon]);
  assert.deepEqual(labels(air(hass, T0)), ['XY100', 'XY200'], 'sorted by the landing time');
}

// ── A duplicated entry (the same ID and flight number listed twice) is no flight: it is never counted twice ──
{
  runtime(); const hass = house();
  hass.set([fl('dup1'), fl('dup1')]);
  assert.deepEqual(air(hass, T0), [], 'the same flight listed twice: not in the air, not counted as two');
  hass.set([fl('dup1')]);
  assert.deepEqual(labels(air(hass, T0 + MIN)), ['XY123'], 'once listed once again, it counts as one flight');
}

// ── The flight number is part of the key: the same ID with another number is another flight ──
{
  runtime(); const hass = house();
  hass.set([fl('k1'), fl('k1', { flight_number: 'XY777', callsign: 'TST777' })]);
  const rows = air(hass, T0);
  assert.deepEqual(labels(rows).sort(), ['XY123', 'XY777'], 'two flights, two keys');
  assert.notEqual(rows[0].key, rows[1].key);
}

// ── A page redraw is due each minute while a flight is in the air (the time to landing moves) ──
{
  runtime(); const hass = house();
  hass.set([fl('t1')]);
  air(hass, T0);
  assert.ok(fireTimers() >= 1, 'a timer is due');
  assert.ok(kicks.length >= 1, 'the page is kicked to redraw');
}

console.log('flights_airborne: ok');
