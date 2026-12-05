// Flights manage form: Add and Stop count a tap through the core's shared helper window.casoraTap, not an own copy.
// Expected: the module registers one casoraTap on the page for Add and Stop; with the real helper a finger tap
// (touchstart, touchend, then the click echo) and a mouse click each act once.
//   node dev/unit/flights_manage_tap.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#installManage,manageTap custom_components/casora/scripts/casora-core.js#casoraTap
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK, CORE_TAP_HELPER } from './flights_fixtures.mjs';

const SRC = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/53-flights.js', import.meta.url), 'utf8');
const FINDER = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/00-finder.js', import.meta.url), 'utf8');
const SOURCE = 'sensor.flight_tracker_one_additional_tracked';
const ADD = 'text.flight_tracker_one_add_to_track';
const REMOVE = 'text.flight_tracker_one_remove_from_track';
const T0 = Date.parse('2026-12-01T09:00:00Z');

let L, ctx, asks, spyCalls;
const runtime = (helper) => {
  L = {}; asks = []; spyCalls = [];
  ctx = { console, casoraLocale: () => 'de-DE', __now: T0, casoraKickAll() {}, setTimeout: () => ({}), clearTimeout() {},
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); } },
    casoraAsk: (w) => new Promise((r) => asks.push({ w, r })) };
  ctx.window = ctx;
  ctx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => t, stage: (_k, o) => o.html,
    group: (rows) => rows.map((r) => '<g>' + r.label + '</g>').join('') };
  if (helper === 'spy') ctx.casoraTap = (...args) => { spyCalls.push(args); return () => {}; };
  vm.createContext(ctx);
  vm.runInContext('Date.now = () => globalThis.__now', ctx);
  vm.runInContext(FINDER, ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  if (helper === 'real') vm.runInContext(CORE_TAP_HELPER, ctx);
  vm.runInContext(SRC, ctx);
  return ctx._casoraFlights;
};
const node = (attr, val) => ({ attrs: { [attr]: val }, getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; } });
const house = () => {
  const flights = [{ id: 's1', flight_number: 'KL1234', callsign: 'TST1', tracked_type: 'live', on_ground: 0, latitude: 10, longitude: 20 }];
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, calls: [], entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'd' },
    [ADD]: { entity_id: ADD, platform: 'flightradar24', translation_key: 'add_track', device_id: 'd' },
    [REMOVE]: { entity_id: REMOVE, platform: 'flightradar24', translation_key: 'remove_track', device_id: 'd' } },
  states: { [SOURCE]: { entity_id: SOURCE, state: '1', attributes: { flights } }, [ADD]: { entity_id: ADD, state: '' }, [REMOVE]: { entity_id: REMOVE, state: '' } },
  callService(d, s, data) { this.calls.push({ d, s, data }); return Promise.resolve(); } };
  ctx.document.querySelector = (q) => (q === 'home-assistant' ? { hass } : null);
  return hass;
};
const send = (type, path, extra) => (L[type] || []).forEach((f) => f(Object.assign({ type, cancelable: true, composedPath: () => path, target: path[0], preventDefault() {}, stopPropagation() {} }, extra)));
const finger = (path) => { send('touchstart', path, { touches: [{ clientX: 10, clientY: 10 }] }); send('touchend', path); send('click', path); };
const mouse = (path) => send('click', path);

// The module hands Add and Stop to the shared helper: one registration, on the page.
{
  runtime('spy');
  assert.equal(spyCalls.length, 1, 'one casoraTap registration');
  assert.equal(spyCalls[0][0], ctx.document, 'registered on the page');
  const match = spyCalls[0][1];
  assert.ok(match(['x', node('data-flights-add', '')]), 'Add matches');
  assert.ok(match(['x', node('data-flights-stop', 'id:s1')]), 'Stop matches');
  assert.equal(match(['x', node('data-other', '')]), null, 'anything else does not');
}
// Real helper: a finger tap and a mouse click each act once on Add and on Stop.
const addCase = (name, act) => {
  const F = runtime('real'); const hass = house();
  const input = node('data-flights-in', ''); input.value = 'KL9999';
  const addEl = node('data-flights-add', '');
  ctx.document.querySelectorAll = (s) => ({ '[data-flights-in]': [input], '[data-flights-add]': [addEl] }[s] || []);
  F.manageSec('list', hass.states, hass);
  act([addEl]);
  assert.equal(hass.calls.length, 1, name);
};
const stopCase = (name, act) => {
  const F = runtime('real'); const hass = house();
  F.manageSec('list', hass.states, hass);
  act([node('data-flights-stop', 'id:s1')]);
  assert.equal(asks.length, 1, name);
};
addCase('a finger tap on Add acts once', finger);
addCase('a mouse click on Add acts once', mouse);
stopCase('a finger tap on Stop acts once', finger);
stopCase('a mouse click on Stop acts once', mouse);
console.log('ok flights_manage_tap');
