// Manage flights (scripts/local/53-flights.js): the tile count, the popup's list and form, and the add and stop
// commands with their feedback. Checked through the module's interface: the text the user reads, the calls made to
// FlightRadar24's own text entities, and the listeners. Synthetic FlightRadar24 source and hass only.
//   node dev/unit/flights_manage.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#manageTile,manageHtml,addFlight,stopTap
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const SOURCE = 'sensor.flight_tracker_one_additional_tracked';
const ADD = 'text.flight_tracker_one_add_to_track';
const REMOVE = 'text.flight_tracker_one_remove_from_track';
const PLACEHOLDER = 'Flugnummer, Rufzeichen oder Registrierung';
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const T0 = sec('2026-12-01T09:00:00Z') * 1000;

// Timers are kept, not run: a test fires the one it means (the 30 s wait, the 4 s arming).
let timers = [];
let listeners = {};
let lastCtx = null;
const runtime = () => {
  timers = []; listeners = {};
  const ctx = { console, casoraLocale: () => 'de-DE',
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: (t, f) => { listeners[t] = f; } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, dead: false }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; },
    casoraKickAll: () => {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  vm.runInContext(SRC, ctx);
  lastCtx = ctx;
  return ctx._casoraFlights;
};
const fire = (ms) => {
  const live = timers.filter((t) => !t.dead && t.ms === ms);
  assert.equal(live.length, 1, `one live timer of ${ms} ms`);
  live[0].dead = true;
  live[0].fn();
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const flight = (id, extra = {}) => ({
  id, flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, airline_short: 'Testair', airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS',
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', ...extra,
});
// A house with FlightRadar24's two text entities and a callService the test can answer.
const house = (flights = []) => {
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, states: {}, calls: [], entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' },
    [ADD]: { entity_id: ADD, platform: 'flightradar24', translation_key: 'add_track', device_id: 'dev1' },
    [REMOVE]: { entity_id: REMOVE, platform: 'flightradar24', translation_key: 'remove_track', device_id: 'dev1' },
  }, connection: { addEventListener() {} } };
  hass.set = (list) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: String(list.length), attributes: { flights: list } },
    [ADD]: { entity_id: ADD, state: '' }, [REMOVE]: { entity_id: REMOVE, state: '' } }; };
  hass.set(flights);
  hass.callService = (domain, service, data, target) => {
    hass.calls.push({ domain, service, data, target });
    return hass.answer ? hass.answer(domain, service, data, target) : Promise.resolve();
  };
  return hass;
};
const flush = () => new Promise((r) => setTimeout(r, 0));

// ── The tile: the count of every tracked flight, in the air or not; hidden without FlightRadar24 ──
{
  const F = runtime(); const hass = house([]);
  const t = plain(F.manageTile(hass));
  assert.equal(t.name, 'Flüge verwalten', 'tile name');
  assert.equal(t.hidden, false, 'always on the Dashboard where FlightRadar24 exists');
  assert.equal(t.state, 'Keine verfolgten Flüge', 'empty: the empty text');
}
{
  const F = runtime();
  assert.equal(plain(F.manageTile(house([flight('a')]))).state, '1 verfolgter Flug', 'one: the exact entry, not the pattern');
  // A flight that is only scheduled (not in the air) still counts.
  const hass = house([flight('a'), flight('b', { flight_number: 'KL9', tracked_type: 'schedule' }), flight('c', { flight_number: 'KL8' })]);
  assert.equal(plain(F.manageTile(hass)).state, '3 verfolgte Flüge', 'n: every tracked flight counts, in the air or not');
}
{
  const F = runtime();
  const hass = { config: {}, states: {}, entities: {}, connection: {} };
  assert.equal(plain(F.manageTile(hass)).hidden, true, 'no FlightRadar24: no tile');
}

// ── The popup: the field, the button, the list of every tracked flight, the empty text ──
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' }), flight('b', { flight_number: 'KL1235',
    airport_origin_city: 'Lisbon', airport_origin_code_iata: 'LIS', airport_destination_city: 'Amsterdam', airport_destination_code_iata: 'AMS' })]);
  const html = F.manageHtml(hass, T0);
  assert.ok(html.includes(`placeholder="${PLACEHOLDER}"`), 'the field has its placeholder');
  assert.ok(html.includes('data-flights-add'), 'the add button');
  assert.ok(html.includes('Hinzufügen'), 'the add button text');
  assert.ok(html.includes('KL1234') && html.includes('Amsterdam AMS → Lisbon LIS'), 'a row: flight number and route');
  assert.ok(html.includes('KL1235') && html.includes('Lisbon LIS → Amsterdam AMS'), 'the second row');
  assert.equal(html.split('Verfolgung beenden').length - 1, 2, 'one stop action per row');
  assert.equal(html.split('data-flights-stop=').length - 1, 2, 'one stop target per row');
  assert.ok(!/Alle|Clear|clear/.test(html), 'no stop-all control');
}
{
  const F = runtime(); const hass = house([]);
  const html = F.manageHtml(hass, T0);
  assert.ok(html.includes('Keine verfolgten Flüge'), 'empty list: the empty text');
  assert.equal(html.includes('data-flights-stop='), false, 'empty list: no stop action');
}
{
  // Every FlightRadar24 string is escaped, with no unescaped fallback.
  const F = runtime(); const hass = house([flight('x', { flight_number: '<img src=x>', airport_origin_city: '<b>A</b>' })]);
  const html = F.manageHtml(hass, T0);
  assert.ok(html.includes('&lt;img src=x&gt;') && !html.includes('<img src=x>'), 'flight number escaped');
  assert.ok(!html.includes('<b>A</b>'), 'city escaped');
}

// ── Add: empty field, already tracked, one call to the add entity, confirmed by the tracked list ──
{
  const F = runtime(); const hass = house([]);
  F.addFlight(hass, '   ', T0);
  assert.equal(hass.calls.length, 0, 'an empty field sends nothing');
  assert.ok(F.manageHtml(hass, T0).includes('Bitte eine Flugkennung eingeben.'), 'empty field text');
}
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  F.addFlight(hass, 'kl1234', T0);
  assert.equal(hass.calls.length, 0, 'already tracked: nothing is sent');
  assert.ok(F.manageHtml(hass, T0).includes('Flug wird bereits verfolgt'), 'already there text');
}
{
  const F = runtime(); const hass = house([]);
  hass.answer = () => Promise.resolve();
  F.addFlight(hass, 'KL1234', T0);
  assert.deepEqual(plain(hass.calls), [{ domain: 'text', service: 'set_value', data: { value: 'KL1234' }, target: { entity_id: ADD } }],
    'one call: set_value on the Add to track entity');
  assert.ok(F.manageHtml(hass, T0).includes('Wird hinzugefügt …'), 'while waiting');
  hass.set([flight('new', { flight_number: 'KL1234' })]);
  const html = F.manageHtml(hass, T0);
  assert.ok(html.includes('Flug wird verfolgt'), 'confirmed by the tracked list');
  assert.equal(html.includes('Wird hinzugefügt'), false, 'the waiting text is gone');
  assert.equal(plain(F.manageTile(hass)).state, '1 verfolgter Flug', 'the count follows');
}
{
  // Not confirmed: the list never shows the flight within the wait.
  const F = runtime(); const hass = house([]);
  F.addFlight(hass, 'KL1234', T0);
  fire(30000);
  assert.ok(F.manageHtml(hass, T0).includes('Hinzufügen nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.'),
    'no confirmation within the wait');
}
{
  // A refused call (no permission) and a failed call each get their own text.
  const F = runtime(); const hass = house([]);
  hass.answer = () => Promise.reject({ code: 'unauthorized', message: 'Unauthorized' });
  F.addFlight(hass, 'KL1234', T0);
  await flush();
  assert.ok(F.manageHtml(hass, T0).includes('Keine Berechtigung, den Flug hinzuzufügen. Bitte einen Administrator, dir die Berechtigung zu geben.'),
    'no permission text');
}
{
  const F = runtime(); const hass = house([]);
  hass.answer = () => Promise.reject(new Error('timeout'));
  F.addFlight(hass, 'KL1234', T0);
  await flush();
  assert.ok(F.manageHtml(hass, T0).includes('Hinzufügen fehlgeschlagen. Prüfe die Flugkennung und die Verbindung zu FlightRadar24, dann versuche es erneut.'),
    'failed text');
}

// ── Stop: the first tap asks for the confirmation, the second sends the removal, the list confirms ──
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' }), flight('b', { flight_number: 'KL1235' })]);
  F.stopTap(hass, 'a', T0);
  assert.equal(hass.calls.length, 0, 'the first tap sends nothing');
  assert.ok(F.manageHtml(hass, T0).includes('Bestätigen'), 'the first tap turns the action into Bestätigen');
  hass.answer = () => Promise.resolve();
  F.stopTap(hass, 'a', T0 + 1000);
  assert.deepEqual(plain(hass.calls), [{ domain: 'text', service: 'set_value', data: { value: 'KL1234' }, target: { entity_id: REMOVE } }],
    'the second tap: set_value on the Remove from track entity, by flight number');
  assert.ok(F.manageHtml(hass, T0 + 1000).includes('Verfolgung wird beendet …'), 'while stopping');
  hass.set([flight('b', { flight_number: 'KL1235' })]);
  const html = F.manageHtml(hass, T0 + 2000);
  assert.ok(html.includes('Verfolgung beendet'), 'confirmed by the tracked list');
  assert.equal(html.includes('KL1234'), false, 'the stopped flight is gone from the list');
}
{
  // Not confirmed, failed and denied each show their text.
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  F.stopTap(hass, 'a', T0); F.stopTap(hass, 'a', T0);
  fire(30000);
  assert.ok(F.manageHtml(hass, T0).includes('Beenden nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.'), 'stop not confirmed');
}
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  hass.answer = () => Promise.reject(new Error('boom'));
  F.stopTap(hass, 'a', T0); F.stopTap(hass, 'a', T0);
  await flush();
  assert.ok(F.manageHtml(hass, T0).includes('Beenden fehlgeschlagen. Prüfe die Verbindung zu FlightRadar24, dann versuche es erneut.'), 'stop failed');
}
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  hass.answer = () => Promise.reject({ code: 'unauthorized' });
  F.stopTap(hass, 'a', T0); F.stopTap(hass, 'a', T0);
  await flush();
  assert.ok(F.manageHtml(hass, T0).includes('Keine Berechtigung, die Verfolgung zu beenden. Bitte einen Administrator, dir die Berechtigung zu geben.'),
    'stop denied');
}
{
  // The confirmation waits 4 s; after that the action is plain again and the first tap has to be repeated.
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  F.stopTap(hass, 'a', T0);
  fire(4000);
  assert.equal(F.manageHtml(hass, T0).includes('Bestätigen'), false, 'the arming ends after 4 s');
  assert.equal(hass.calls.length, 0, 'nothing was sent');
}

// ── Live: a change made elsewhere shows in the list and the count without reopening ──
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  assert.ok(F.manageHtml(hass, T0).includes('KL1234'));
  hass.set([flight('a', { flight_number: 'KL1234' }), flight('z', { flight_number: 'KL7777' })]);
  assert.ok(F.manageHtml(hass, T0).includes('KL7777'), 'a flight added elsewhere shows');
  assert.equal(plain(F.manageTile(hass)).state, '2 verfolgte Flüge', 'and the count follows');
  assert.equal(hass.calls.length, 0, 'nothing was sent');
}

// ── Keys: Enter and Space on a role=button element act, and typing keeps the draft ──
{
  const F = runtime(); const hass = house([]);
  hass.answer = () => Promise.resolve();
  const key = (k, el) => listeners.keydown({ key: k, composedPath: () => [el], preventDefault() {} });
  assert.ok(listeners.keydown, 'a keydown listener is installed');
  listeners.input({ composedPath: () => [{ getAttribute: (n) => (n === 'data-flights-in' ? '' : null), value: 'KL1234' }] });
  lastCtx.document.querySelector = (s) => (s === 'home-assistant' ? { hass } : null);
  key('Enter', { getAttribute: (n) => (n === 'data-flights-add' ? '' : null) });
  assert.equal(hass.calls.length, 1, 'Enter on the add button sends the draft');
  assert.equal(hass.calls[0].data.value, 'KL1234');
}

console.log('flights_manage: ok');
