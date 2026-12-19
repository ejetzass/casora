// Flight units (scripts/local/53-flights.js): the one setting that sets every speed and altitude, its default from
// HA's unit system, the one formatting function, and the popup's motion block with the track label. Synthetic only.
//   node dev/unit/flights_units.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#model,sec
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SOURCE = 'sensor.flight_tracker_one_tracked';

let lastCtx = null;
const hui = { isConnected: true, lovelace: { config: null } };
// The stored choice sits in the dashboard's config (a room's card variable), as 53-flights.js reads it.
const setUnits = (v) => { hui.lovelace = { config: { views: [{ path: 'home', cards: [{ variables: { flight_units: v } }] }] } }; };
const runtime = () => {
  hui.lovelace = { config: null };
  const ctx = { console, document: { querySelector: (t) => (t === 'hui-root' ? hui : null), querySelectorAll: () => [] },
    setTimeout: () => ({}), clearTimeout: () => {}, casoraKickAll: () => {}, casoraLocale: () => 'en-US' };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/53-flights.js'), ctx);
  lastCtx = ctx;
  return ctx._casoraFlights;
};
const house = (length) => ({ config: { time_zone: 'Europe/Amsterdam', unit_system: length ? { length } : undefined }, states: {}, entities: {
  [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } } });

// The motion block of a flight popup, as the popup and the saver read it (F.model): speed and altitude in the setting's units.
const flight = { id: 'a1', flight_number: 'KL1234', tracked_type: 'live', on_ground: 0, latitude: 10, longitude: 20,
  altitude: 31000, ground_speed: 450, heading: 90 };
const motion = (F, h, f = flight) => JSON.parse(JSON.stringify(F.model(h, f, Date.UTC(2026, 11, 1, 9)).motion.filter((r) => r.label !== 'Kurs über Grund').map((r) => r.value)));
const NB = '\u00a0';

// ── No stored value: HA's unit system decides (metric gives Metric, US gives Imperial) ──
{
  const F = runtime();
  assert.deepEqual(motion(F, house('km')), ['833' + NB + 'km/h', '9,449' + NB + 'm'], 'a metric house shows Metric');
  assert.deepEqual(motion(F, house('mi')), ['518' + NB + 'mph', '31,000' + NB + 'ft'], 'a US house shows Imperial');
  assert.deepEqual(motion(F, house()), ['833' + NB + 'km/h', '9,449' + NB + 'm'], 'no unit system known: Metric');
}

// ── A stored choice wins over the house; an unknown stored value is ignored ──
{
  const F = runtime();
  setUnits('aviation');
  assert.deepEqual(motion(F, house('km')), ['450' + NB + 'kn', '31,000' + NB + 'ft'], 'a stored Aviation wins in a metric house');
  setUnits('nonsense');
  assert.deepEqual(motion(F, house('mi')), ['518' + NB + 'mph', '31,000' + NB + 'ft'], 'an unknown value falls back to the default');
  setUnits('');
  assert.deepEqual(motion(F, house('mi')), ['518' + NB + 'mph', '31,000' + NB + 'ft'], 'empty means no stored value');
}

// ── Like core's old finder: a config that is gone keeps the last choice; the first phone shell card ends the walk ──
{
  const F = runtime();
  setUnits('aviation');
  assert.deepEqual(motion(F, house('km')), ['450' + NB + 'kn', '31,000' + NB + 'ft']);
  hui.lovelace = null;
  assert.deepEqual(motion(F, house('km')), ['450' + NB + 'kn', '31,000' + NB + 'ft'], 'no config now: the last choice stands');
  const shells = (a, b) => ({ views: [{ path: 'home', cards: [{ template: 'casora_mobile_bg', variables: a }, { template: 'casora_mobile_bg', variables: b }] }] });
  assert.equal(F.unitsOf(shells({}, { flight_units: 'imperial' })), '', 'the first shell card ends the walk, also without the variable');
}

// ── Readings: zero is a value, a missing or non-numeric reading leaves its row out ──
{
  const F = runtime();
  setUnits('metric');
  assert.deepEqual(motion(F, house(), { ...flight, altitude: 0 }), ['833' + NB + 'km/h', '0' + NB + 'm'], 'zero is a value');
  assert.deepEqual(motion(F, house(), { ...flight, altitude: null }), ['833' + NB + 'km/h'], 'a missing reading shows nothing');
  assert.deepEqual(motion(F, house(), { ...flight, ground_speed: 'x' }), ['9,449' + NB + 'm'], 'a reading that is not a number shows nothing');
}

// ── The flight popup: direction, speed and altitude as one block; the direction is the track, not the heading ──
{
  const F = runtime(); const h = house('km');
  const f = { id: 'a1', flight_number: 'KL1234', tracked_type: 'live', on_ground: 0, latitude: 10, longitude: 20,
    altitude: 31000, ground_speed: 450, heading: 90, vertical_speed: 0 };
  const m = JSON.parse(JSON.stringify(F.model(h, f, Date.UTC(2026, 11, 1, 9))));
  assert.deepEqual(m.motion.map((r) => r.label), ['Kurs über Grund', 'Geschwindigkeit', 'Höhe'], 'the block: track, speed, altitude');
  assert.deepEqual(m.motion.map((r) => r.value), ['90°', '833 km/h', '9,449 m'], 'values in the house units');
  setUnits('aviation');
  const a = JSON.parse(JSON.stringify(F.model(h, f, Date.UTC(2026, 11, 1, 9))));
  assert.deepEqual(a.motion.map((r) => r.value), ['90°', '450 kn', '31,000 ft'], 'the choice changes the units');
  const none = JSON.parse(JSON.stringify(F.model(h, { id: 'a2', flight_number: 'KL1', tracked_type: 'live' }, Date.UTC(2026, 11, 1, 9))));
  assert.deepEqual(none.motion, [], 'no readings: no block');
}

// ── The drawn popup: the block is its own panel next to Abflug and Ankunft, in the choice's units ──
{
  const F = runtime(); const h = house('km');
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line ' + JSON.stringify(t) + '>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>', stage: () => '<stage>' };
  const f = { id: 'm1', flight_number: 'KL1234', tracked_type: 'live', on_ground: 0, latitude: 10, longitude: 20, altitude: 31000,
    ground_speed: 450, heading: 90, time_scheduled_arrival: 1796130900, airport_destination_timezone_offset: 0 };
  const T0 = Date.UTC(2026, 11, 1, 9);
  const set = (lat) => { h.states = { [SOURCE]: { entity_id: SOURCE, state: '1', attributes: { flights: [{ ...f, latitude: lat }] } } }; };
  set(10);
  const now = T0 + 60000;
  const key = F.airborne(h, now)[0].key;
  const out = F.sec('motion', key, h.states, h, now);
  const rows = JSON.parse(/^<group (.*)>$/s.exec(out)[1]);
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [['Kurs über Grund', '90\u00b0'], ['Geschwindigkeit', '833\u00a0km/h'], ['Höhe', '9,449\u00a0m']]);
}

// ── Saved and read: 53-flights.js reads flight_units from the room views (desktop) or casora_mobile_bg (phone) ──
{
  const of = runtime().unitsOf;
  assert.equal(typeof of, 'function', 'the reader is there');
  const view = (v) => ({ views: [{ path: 'home', cards: [{ type: 'custom:button-card', variables: v }] }] });
  assert.equal(of(view({ flight_units: 'aviation' })), 'aviation', 'desktop: the room card');
  assert.equal(of(view({})), '', 'nothing saved: none, so HA decides');
  assert.equal(of(view({ flight_units: 'quatsch' })), '', 'an unknown value is none');
  const phone = { views: [{ path: 'home', cards: [{ type: 'custom:button-card', template: 'casora_mobile_bg', variables: { flight_units: 'imperial' } }] }] };
  assert.equal(of(phone), 'imperial', 'phone: casora_mobile_bg, the desktop value mirrored');
}
const T = JSON.parse(read('dashboards/casora/button_card_templates.json'));
for (const name of ['casora_room', 'casora_mobile_bg']) {
  assert.ok(Object.prototype.hasOwnProperty.call(T[name].variables, 'flight_units'), name + ' declares flight_units (the phone takes it from the desktop)');
}
console.log('flights_units: ok');
