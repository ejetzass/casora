// Tracked flights in the air (scripts/local/53-flights.js F.airborne): the rule for when a flight counts, its
// order, and what the page can forget. Controlled clock: `now` is passed in and the stale timer is fired by hand.
// Synthetic flights only. Input → expected output tables; the cases come from the old theme-flights lessons.
//   node dev/unit/flights_airborne.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#airborne,observe,eligible,flightKey,resetEvidence,hookConnection,scheduleStale
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const MIN = 60000;
const HIDE = 600000; // ten minutes without observed movement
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
  const listeners = {};
  const hass = {
    entities: { [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } },
    states: {},
    connection: { addEventListener: (n, fn) => { (listeners[n] = listeners[n] || []).push(fn); }, fire: (n) => (listeners[n] || []).forEach((fn) => fn()) },
  };
  hass.set = (flights, state = String(flights.length)) => {
    hass.states = { ...hass.states, [SOURCE]: { entity_id: SOURCE, state, attributes: { flights } } };
  };
  return hass;
};
// A live, airborne synthetic flight.
const fl = (id, extra = {}) => ({
  id, flight_number: 'XY123', callsign: 'TST123', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, altitude: 31000, ground_speed: 450, heading: 90, vertical_speed: 0,
  airline_short: 'Testair', airport_origin_code_iata: 'AAA', airport_origin_city: 'Amsterdam',
  airport_destination_code_iata: 'BBB', airport_destination_city: 'Lisbon',
  time_scheduled_arrival: T0 / 1000 + 7200, time_estimated_arrival: T0 / 1000 + 7800, ...extra,
});
const stepped = (f, dLat = 0.05) => ({ ...f, latitude: f.latitude + dLat }); // the same flight, one step further

// ── Scheduled only: a tracked flight without airborne movement never counts ──
{
  runtime(); const hass = house();
  hass.set([fl('a1', { tracked_type: 'schedule' })]);
  air(hass, T0);
  hass.set([stepped(fl('a1', { tracked_type: 'schedule' }))]);
  assert.deepEqual(air(hass, T0 + MIN), [], 'schedule entry that moves is still not in the air');
}

// ── First sight is a baseline; only an observed change of the position counts ──
{
  runtime(); const hass = house();
  hass.set([fl('b1')]);
  assert.deepEqual(air(hass, T0), [], 'first sight: withheld');
  hass.set([fl('b1', { altitude: 31500, details_updated_at: T0 + 5000 })]);
  assert.deepEqual(air(hass, T0 + 5000), [], 'same position, other attributes changed: still withheld');
  hass.set([stepped(fl('b1', { altitude: 31500 }))]);
  const rows = air(hass, T0 + 10000);
  assert.deepEqual(labels(rows), ['XY123'], 'first observed movement: in the air');
  assert.equal(rows[0].origin.iata, 'AAA');
  assert.equal(rows[0].origin.city, 'Amsterdam');
  assert.equal(rows[0].destination.iata, 'BBB');
}

// ── Stale position: frozen coordinates stop counting ten minutes after the last movement ──
{
  runtime(); const hass = house();
  hass.set([fl('c1')]); air(hass, T0);
  hass.set([stepped(fl('c1'))]);
  const M = T0 + 10000;
  assert.deepEqual(labels(air(hass, M)), ['XY123'], 'moved: in the air');
  hass.set([{ ...stepped(fl('c1')), altitude: 32000 }]);
  assert.deepEqual(labels(air(hass, M + 5 * MIN)), ['XY123'], 'same position five minutes later: not renewed, still in the air');
  assert.deepEqual(labels(air(hass, M + HIDE - 1)), ['XY123'], 'one millisecond before ten minutes: in the air');
  assert.deepEqual(air(hass, M + HIDE), [], 'ten minutes without movement: out of the air');
  hass.set([{ ...stepped(fl('c1'), 0.1), altitude: 32000 }]);
  assert.deepEqual(labels(air(hass, M + 11 * MIN)), ['XY123'], 'moving again: back in the air');
}

// ── Stale timer: when a flight is in the air, a redraw is due at the moment it goes stale ──
{
  runtime(); const hass = house();
  hass.set([fl('t1')]); air(hass, T0);
  hass.set([stepped(fl('t1'))]);
  air(hass, T0 + 10000);
  assert.ok(fireTimers() >= 1, 'a timer is due for the flight');
  // Firing the timer at the stale moment redraws the page; the rule itself decides, not the timer.
  assert.ok(kicks.length >= 1, 'the page is kicked to redraw when the flight may go stale');
}

// ── Landing: on the ground, the flight drops off at once; coming back needs movement again ──
{
  runtime(); const hass = house();
  hass.set([fl('l1')]); air(hass, T0);
  hass.set([stepped(fl('l1'))]);
  assert.equal(labels(air(hass, T0 + MIN)).length, 1);
  hass.set([fl('l1', { on_ground: 1 })]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'landed: out of the air at once');
  hass.set([stepped(fl('l1', { on_ground: 0 }))]);
  assert.deepEqual(air(hass, T0 + 3 * MIN), [], 'airborne again but no baseline yet: withheld');
}

// ── Connection: a lost and restored connection starts from a new baseline ──
{
  runtime(); const hass = house();
  hass.set([fl('r1')]); air(hass, T0);
  hass.set([stepped(fl('r1'))]);
  assert.equal(air(hass, T0 + MIN).length, 1, 'moving before the drop');
  hass.connection.fire('disconnected');
  hass.set([fl('r1', { latitude: 10.2 })]);
  hass.connection.fire('ready');
  hass.set([stepped(fl('r1', { latitude: 10.2 }))]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'restored: the first position after it is a baseline again');
  hass.set([stepped(fl('r1', { latitude: 10.2 }), 0.2)]);
  assert.deepEqual(labels(air(hass, T0 + 3 * MIN)), ['XY123'], 'moved after the restore: in the air');
}

// ── Reload: a new runtime has no evidence, even for a position that moved before ──
{
  runtime(); const hass = house();
  hass.set([stepped(fl('p1'))]);
  assert.deepEqual(air(hass, T0), [], 'after a reload: withheld until movement is seen');
}

// ── Replaced or reused IDs never mix flights ──
{
  runtime(); const hass = house();
  hass.set([fl('d1')]); air(hass, T0);
  hass.set([stepped(fl('d1'))]);
  assert.equal(air(hass, T0 + MIN).length, 1);
  // Replaced: the same flight comes back under a new ID at a new position: a new flight, baseline first.
  hass.set([stepped(fl('d2'), 0.3)]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'replaced ID: a new baseline, not the old movement');
  // Reused: the same ID now belongs to another flight number: also a baseline.
  hass.set([stepped(fl('d2', { flight_number: 'XY999', callsign: 'TST999' }), 0.4)]);
  assert.deepEqual(air(hass, T0 + 3 * MIN), [], 'reused ID with another flight: a new baseline');
  hass.set([stepped(fl('d2', { flight_number: 'XY999', callsign: 'TST999' }), 0.5)]);
  assert.deepEqual(labels(air(hass, T0 + 4 * MIN)), ['XY999'], 'the other flight, once it moves');
}

// ── Eligibility: a flight that is not live and airborne with a real position never shows ──
const bad = {
  'landed (on_ground 1)': { on_ground: 1 },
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
  hass.set([fl('e1', extra)]); air(hass, T0);
  hass.set([stepped(fl('e1', extra))]);
  assert.deepEqual(air(hass, T0 + MIN), [], `${name}: not in the air, even when it moves`);
}

// ── Unavailable source: nothing in the air; coming back starts again without old evidence ──
{
  runtime(); const hass = house();
  hass.set([fl('u1')]); air(hass, T0);
  hass.set([stepped(fl('u1'))]);
  hass.states[SOURCE] = { entity_id: SOURCE, state: 'unavailable', attributes: {} };
  assert.deepEqual(air(hass, T0 + MIN), [], 'unavailable: nothing');
  hass.set([stepped(fl('u1'), 0.1)]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'back after unavailable: a baseline, no inherited movement');
}

// ── Several in the air: the one that lands first comes first ──
{
  runtime(); const hass = house();
  const late = fl('m1', { flight_number: 'XY200', time_estimated_arrival: T0 / 1000 + 9000 });
  const soon = fl('m2', { flight_number: 'XY100', time_estimated_arrival: T0 / 1000 + 3000 });
  hass.set([late, soon]); air(hass, T0);
  hass.set([stepped(late), stepped(soon)]);
  assert.deepEqual(labels(air(hass, T0 + MIN)), ['XY100', 'XY200'], 'sorted by the landing time');
}

// ── The ground flag as the old branch read it: 0, '0' and false are airborne; anything else is not ──
for (const [name, value] of [['0', 0], ["'0'", '0'], ['false', false]]) {
  runtime(); const hass = house();
  hass.set([fl('g0', { on_ground: value })]); air(hass, T0);
  hass.set([stepped(fl('g0', { on_ground: value }))]);
  assert.deepEqual(labels(air(hass, T0 + MIN)), ['XY123'], `on_ground ${name}: airborne`);
}

// ── A duplicated entry (the same ID and flight number listed twice) is no flight: it is never counted twice ──
{
  runtime(); const hass = house();
  hass.set([fl('dup1'), fl('dup1')]); air(hass, T0);
  hass.set([stepped(fl('dup1')), stepped(fl('dup1'))]);
  assert.deepEqual(air(hass, T0 + MIN), [], 'the same flight listed twice: not in the air, not counted as two');
  hass.set([stepped(fl('dup1')), stepped(fl('dup1'))]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'still not in the air while listed twice');
  hass.set([stepped(fl('dup1'), 0.1)]);
  air(hass, T0 + 3 * MIN);
  hass.set([stepped(fl('dup1'), 0.2)]);
  assert.deepEqual(labels(air(hass, T0 + 4 * MIN)), ['XY123'], 'once listed once again, it counts as one flight');
}

// ── Each connection event alone starts over (disconnected and ready are checked one at a time) ──
for (const ev of ['disconnected', 'ready']) {
  runtime(); const hass = house();
  hass.set([fl('e' + ev)]); air(hass, T0);
  hass.set([stepped(fl('e' + ev))]);
  assert.equal(air(hass, T0 + MIN).length, 1, `${ev}: moving before the event`);
  hass.connection.fire(ev);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], `${ev} alone: the same position is a baseline again`);
}

// ── A flight that leaves the list loses its evidence: back on the list it needs movement again ──
{
  runtime(); const hass = house();
  hass.set([fl('p2')]); air(hass, T0);
  hass.set([stepped(fl('p2'))]);
  assert.equal(air(hass, T0 + MIN).length, 1, 'moving while listed');
  hass.set([]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'gone from the list');
  hass.set([stepped(fl('p2'), 0.2)]);
  assert.deepEqual(air(hass, T0 + 3 * MIN), [], 'back on the list: a baseline, the old movement is not carried over');
}

// ── The flight number is part of the key: the same ID with another number is another flight ──
{
  runtime(); const hass = house();
  hass.set([fl('k1')]); air(hass, T0);
  hass.set([stepped(fl('k1'))]);
  assert.equal(air(hass, T0 + MIN).length, 1, 'XY123 moving');
  hass.set([stepped(fl('k1'), 0.2), { ...fl('k1', { flight_number: 'XY777', callsign: 'TST777' }), latitude: 30 }]);
  const rows = air(hass, T0 + 2 * MIN);
  assert.deepEqual(labels(rows), ['XY123'], 'the other number is not in the air: it has no movement of its own yet');
}

// ── Only the flight number differs (same ID, callsign and registration): still another flight, a new baseline ──
{
  runtime(); const hass = house();
  hass.set([fl('n2')]); air(hass, T0);
  hass.set([stepped(fl('n2'))]);
  assert.equal(air(hass, T0 + MIN).length, 1, 'XY123 moving');
  hass.set([fl('n2', { flight_number: 'XY124' }), ]);
  assert.deepEqual(air(hass, T0 + 2 * MIN), [], 'XY124 on the same ID: first sight, no movement yet');
}

console.log('flights_airborne: ok');
