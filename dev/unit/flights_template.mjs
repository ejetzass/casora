// Flights tile template (dashboards/casora/button_card_templates.json casora_flights): the Dashboard hides it without a
// flight in the air; its text is what the Home tile shows. Runs the template's own code against the flights module,
// with a fake hass. Synthetic flights only.
//   node dev/unit/flights_template.mjs
// @deckt: dashboards/casora/button_card_templates.json#casora_flights, custom_components/casora/scripts/local/53-flights.js#tile,hidden,watch
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const TPL = JSON.parse(read('dashboards/casora/button_card_templates.json')).casora_flights;
assert.ok(TPL, 'the template exists');
const SOURCE = 'sensor.flight_tracker_one_tracked';
const T0 = 1800000000000;

const ctx = {
  console,
  document: { querySelector: () => null, querySelectorAll: () => [] },
  setTimeout: () => ({}), clearTimeout: () => {}, casoraKickAll: () => {},
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
vm.runInContext(SRC, ctx);

// A template's [[[ … ]]] body, run as a function of hass, states and variables, as button-card does.
const body = (code) => code.replace(/^\[\[\[|\]\]\]\s*$/g, '');
const runTpl = (code, hass, variables) => vm.runInContext('(function(hass, states, variables){' + body(code) + '})', ctx)(hass, hass.states, variables);
const text = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// Hass with the source; flights are in the air after a baseline and one step of movement, read at `now`.
const house = () => {
  const hass = {
    entities: { [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } },
    states: {}, connection: {},
  };
  hass.set = (flights) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: String(flights.length), attributes: { flights } } }; };
  return hass;
};
const fl = (id, extra = {}) => ({
  id, flight_number: 'KL1100', callsign: 'TST1100', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, airport_origin_code_iata: 'AMS', airport_origin_city: 'Amsterdam',
  airport_destination_code_iata: 'LIS', airport_destination_city: 'Lisbon',
  time_estimated_arrival: T0 / 1000 + 3000, ...extra,
});
const fly = (hass, flights) => {
  hass.set(flights);
  ctx._casoraFlights.airborne(hass, T0);
  hass.set(flights.map((f) => ({ ...f, latitude: f.latitude + 0.05 })));
  return T0 + 60000;
};
const nowOf = () => T0 + 60000;

// The variables the tile is built with: its name is always Flüge.
const VARS = { ...(TPL.variables || {}), casora_default_name: 'Flüge', room_name: 'Flüge' };
assert.equal(VARS.casora_default_name, 'Flüge', 'the tile name stays Flüge');

// ── Dashboard: hidden without a flight in the air, shown with one ──
{
  const hass = house();
  hass.set([fl('a1', { tracked_type: 'schedule' })]);
  assert.equal(runTpl(TPL.hidden, hass, VARS), true, 'no flight in the air: hidden on the Dashboard');
  const now = fly(hass, [fl('a2')]);
  assert.equal(runTpl(TPL.hidden, hass, VARS), false, 'a flight in the air: shown');
  assert.ok(now > T0);
}

// ── The Dashboard redraws when the source changes: the hidden check reads the source's state, as the text does ──
{
  const hass = house();
  fly(hass, [fl('h1')]);
  const read = [];
  const spy = new Proxy({}, { get: (_t, id) => { read.push(String(id)); return hass.states[id]; } });
  vm.runInContext('(function(hass, states, variables){' + body(TPL.hidden) + '})', ctx)(hass, spy, VARS);
  assert.ok(read.includes(SOURCE), 'the hidden check reads states of the source, so a change of the source re-runs it');
}

// ── Names from FlightRadar24 are escaped even without the Casora helpers (no unescaped fallback) ──
{
  const hass = house();
  fly(hass, [fl('x1', { airport_origin_city: '<img src=x onerror=1>Amsterdam' })]);
  const html = String(runTpl(TPL.state_display, hass, VARS));
  assert.ok(!html.includes('<img'), 'a city name with markup is not written as markup');
  assert.ok(html.includes('&lt;img'), 'it is escaped');
}

// ── Both lines are left-aligned like the other tiles' state text (the wrapper sets the text start) ──
{
  const hass = house();
  fly(hass, [fl('w1')]);
  const html = String(runTpl(TPL.state_display, hass, VARS));
  assert.ok(/^<div style="[^"]*text-align:\s*start/.test(html), 'the state text block starts its lines at the start edge');
}

// ── Studio preview: never hidden, with or without a flight, and also when the module is not loaded ──
{
  const hass = house();
  hass.set([fl('s1', { tracked_type: 'schedule' })]);
  ctx.casoraInStudio = () => true;
  try {
    assert.equal(runTpl(TPL.hidden, hass, VARS), false, 'Studio, no flight in the air: shown');
    const bare = vm.createContext({ console, window: null });
    bare.window = bare;
    bare.casoraInStudio = () => true;
    assert.equal(vm.runInContext('(function(hass, states, variables){' + body(TPL.hidden) + '})', bare)(hass, hass.states, VARS), false,
      'Studio without the module: shown');
  } finally { ctx.casoraInStudio = undefined; }
}
{
  const hass = house();
  hass.set([fl('s2', { tracked_type: 'schedule' })]);
  assert.equal(runTpl(TPL.hidden, hass, VARS), true, 'outside the Studio, no flight in the air: hidden');
  const bare = vm.createContext({ console, window: null });
  bare.window = bare;
  assert.equal(vm.runInContext('(function(hass, states, variables){' + body(TPL.hidden) + '})', bare)(hass, hass.states, VARS), true,
    'outside the Studio without the module: hidden');
}

// ── No FlightRadar24: hidden ──
{
  assert.equal(runTpl(TPL.hidden, { entities: {}, states: {}, connection: {} }, VARS), true);
}

// ── The text: one flight, two flights, and the Studio preview without a flight ──
{
  const hass = house();
  fly(hass, [fl('b1')]);
  const t = text(runTpl(TPL.state_display, hass, VARS));
  assert.ok(t.includes('KL1100'), 'line 1 has the flight number');
  assert.ok(t.includes('Amsterdam AMS → Lisbon LIS'), 'line 2 has the route');
  assert.ok(!t.includes('+1'), 'no counter with one flight');
}
{
  const hass = house();
  fly(hass, [fl('c1'), fl('c2', { flight_number: 'KL2000', time_estimated_arrival: T0 / 1000 + 9000 })]);
  const t = text(runTpl(TPL.state_display, hass, VARS));
  assert.ok(t.includes('KL1100 · landet in') && t.includes(' +1'), 'two in the air: the one that lands first, its time until landing, +1');
}
{
  const hass = house();
  hass.set([]);
  assert.equal(text(runTpl(TPL.state_display, hass, VARS)), 'Kein Flug in der Luft', 'Studio preview: the state text');
}

// Line 1 is never clipped: the landing text and the counter stay whole at 390 px (no casoraStateFit on line 1).
{
  const src = TPL.state_display;
  assert.ok(!/fitHtml\(T\.first/.test(src), 'line 1 goes through casoraStateFit (it would be cut at 390 px)');
  assert.ok(/nw\(F1\.until\)/.test(src) && /nw\('\+' \+ F1\.more\)/.test(src), 'landing text and counter are not nowrap');
}
console.log('flights_template: ok');
