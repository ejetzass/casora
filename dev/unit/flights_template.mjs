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
// The template reads the clock with Date.now(): the tests run it at the fixture's instant, T0 + 1 min.
vm.runInContext('Date.now = () => ' + (T0 + 60000), ctx);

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
  assert.ok(/<div style="[^"]*text-align:\s*start/.test(html), 'the state text block starts its lines at the start edge');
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

// The rendered tile, both forms (what the user sees): the wide tile shows "{flight} · landet in {d}  +N" over the route;
// the half-width phone tile shows "{flight} +N" over "landet in {d}", and the route only when no landing is shown.
const blocks = (html, cls) => [...String(html).matchAll(new RegExp('<div class="' + cls + '"[^>]*>([\\s\\S]*?)<\\/div>', 'g'))]
  .map((m) => text(m[1]));
// A flight with two in the air: the one that lands first is on line 1, with the counter +1.
{
  const hass = house();
  const now = fly(hass, [fl('t1'), fl('t2', { flight_number: 'KL2000', time_estimated_arrival: T0 / 1000 + 9000 })]);
  const out = runTpl(TPL.state_display, hass, VARS);
  assert.deepEqual(blocks(out, 'flt-w'), ['KL1100 · landet in 49 Min. +1', 'Amsterdam AMS → Lisbon LIS'], 'wide: line 1 with the time until landing and +1, then the route');
  assert.deepEqual(blocks(out, 'flt-n'), ['KL1100 +1', 'landet in 49 Min.'], 'phone: "{flight} +N", then "landet in {duration}"');
  void now;
}
// No landing shown (the estimate has passed): the phone tile's line 2 falls back to the route's IATA form.
{
  const hass = house();
  fly(hass, [fl('u1', { time_estimated_arrival: T0 / 1000 - 600 })]);
  const out = runTpl(TPL.state_display, hass, VARS);
  assert.deepEqual(blocks(out, 'flt-n'), ['KL1100', 'AMS → LIS'], 'phone without landing: the route in IATA form');
  assert.deepEqual(blocks(out, 'flt-w'), ['KL1100', 'Amsterdam AMS → Lisbon LIS'], 'wide without landing: the route');
}
// The flight number is text: markup from FlightRadar24 is escaped, never drawn.
{
  const hass = house();
  fly(hass, [fl('v1', { flight_number: '<b>KL</b>1100' })]);
  const out = runTpl(TPL.state_display, hass, VARS);
  assert.ok(!/<b>KL/.test(out), 'the flight number is not drawn as markup');
  assert.ok(out.includes('&lt;b&gt;KL&lt;/b&gt;1100'), 'the flight number is escaped');
}
// The landing text and the counter never break: nowrap around them on both forms.
{
  const hass = house();
  fly(hass, [fl('w1'), fl('w2', { flight_number: 'KL2000', time_estimated_arrival: T0 / 1000 + 9000 })]);
  const out = runTpl(TPL.state_display, hass, VARS);
  // Each form's own block: the wide line 1 and the phone line 2 both hold the landing text as one unbreakable run.
  const inner = (cls) => [...String(out).matchAll(new RegExp('<div class="' + cls + '"[^>]*>([\\s\\S]*?)<\\/div>', 'g'))].map((m) => m[1]);
  assert.ok(inner('flt-w')[0].includes('<span style="white-space:nowrap">landet in 49 Min.</span>'), 'wide: the landing text is one unbreakable run');
  assert.ok(inner('flt-n')[1].includes('<span style="white-space:nowrap">landet in 49 Min.</span>'), 'phone: the landing text is one unbreakable run');
  assert.ok(inner('flt-w')[0].includes('<span style="white-space:nowrap">+1</span>'), 'wide: the counter is one unbreakable run');
  assert.ok(inner('flt-n')[0].includes('<span style="white-space:nowrap">+1</span>'), 'phone: the counter is one unbreakable run');
}
// ── The Manage flights tile (casora_manage_flights): the count follows the states, the Studio shows it without the module ──
{
  const TPLM = JSON.parse(read('dashboards/casora/button_card_templates.json')).casora_manage_flights;
  assert.ok(TPLM, 'the manage template exists');
  const ADD = 'text.flight_tracker_one_add_to_track', REMOVE = 'text.flight_tracker_one_remove_from_track';
  const mhouse = () => {
    const hass = house();
    hass.entities[ADD] = { entity_id: ADD, platform: 'flightradar24', translation_key: 'add_track', device_id: 'dev1' };
    hass.entities[REMOVE] = { entity_id: REMOVE, platform: 'flightradar24', translation_key: 'remove_track', device_id: 'dev1' };
    const base = hass.set;
    hass.set = (flights) => { base(flights); hass.states[ADD] = { entity_id: ADD, state: '' }; hass.states[REMOVE] = { entity_id: REMOVE, state: '' }; };
    return hass;
  };
  const reads = (code, hass) => {
    const read = [];
    const spy = new Proxy({}, { get: (_t, id) => { read.push(String(id)); return hass.states[id]; } });
    vm.runInContext('(function(hass, states, variables){' + body(code) + '})', ctx)(hass, spy, VARS);
    return read;
  };
  // The count on the tile follows a state change, and the template reads the tracked list and both text entities,
  // so button-card draws it again when any of them changes.
  const hass = mhouse();
  hass.set([fl('m1')]);
  assert.equal(text(runTpl(TPLM.state_display, hass, VARS)), '1 verfolgter Flug', 'one tracked flight');
  hass.set([fl('m1'), fl('m2', { flight_number: 'KL2' }), fl('m3', { flight_number: 'KL3', tracked_type: 'schedule' })]);
  assert.equal(text(runTpl(TPLM.state_display, hass, VARS)), '3 verfolgte Flüge', 'the count follows the state');
  hass.set([]);
  assert.equal(text(runTpl(TPLM.state_display, hass, VARS)), 'Keine verfolgten Flüge', 'and the empty text');
  // The count runs through the core's state fit, so a long count shrinks on one line instead of wrapping.
  ctx.casoraStateFit = (t) => '<fit>' + t + '</fit>';
  try {
    hass.set([fl('m1')]);
    assert.equal(runTpl(TPLM.state_display, hass, VARS), '<fit>1 verfolgter Flug</fit>', 'the count is fitted');
  } finally { ctx.casoraStateFit = undefined; }
  assert.ok(!(TPLM.styles && TPLM.styles.state), 'no wrapping style on the state line');
  for (const code of [TPLM.state_display, TPLM.hidden]) {
    const r = reads(code, hass);
    for (const id of [SOURCE, ADD, REMOVE]) assert.ok(r.includes(id), 'the template reads states of ' + id);
  }
  // Studio: never hidden, with or without the module; outside the Studio without the module: hidden.
  ctx.casoraInStudio = () => true;
  try {
    assert.equal(runTpl(TPLM.hidden, hass, VARS), false, 'Studio: shown');
    const bare = vm.createContext({ console, window: null });
    bare.window = bare;
    bare.casoraInStudio = () => true;
    assert.equal(vm.runInContext('(function(hass, states, variables){' + body(TPLM.hidden) + '})', bare)(hass, hass.states, VARS), false, 'Studio without the module: shown');
  } finally { ctx.casoraInStudio = undefined; }
  const bare = vm.createContext({ console, window: null });
  bare.window = bare;
  assert.equal(vm.runInContext('(function(hass, states, variables){' + body(TPLM.hidden) + '})', bare)(hass, hass.states, VARS), true, 'outside the Studio without the module: hidden');
  // The icon is the flights glyph in the tile's colour, as on the Flights tile.
  const card = TPLM.styles && TPLM.styles.card;
  assert.ok(Array.isArray(card), 'the tile styles its icon');
  const mask = card.map((x) => x['--casora-icon-mask-image']).filter(Boolean)[0];
  assert.ok(mask, 'the icon mask');
  ctx.casoraIconUrl = (n) => '/icons/' + n + '.svg';
  assert.equal(vm.runInContext('(function(variables){ return ' + body(mask).replace(/^\s*return\s*/, '') + ' })', ctx)({ icon: 'flights' }), "url('/icons/flights.svg')", 'the flights glyph');
  assert.ok(card.some((x) => x['--casora-icon-fallback-color']), 'the icon colour');
}

console.log('flights_template: ok');
