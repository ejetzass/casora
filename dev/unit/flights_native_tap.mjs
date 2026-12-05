// Flights on a touch screen (wall tablet): a tap on a flight list row, on Add and on Stop did nothing, because each
// waited for a click that the popup's button-card cancels (as in device_page_native_tap.mjs). Expected: a tap that
// does not move acts once on touchend, its click echo does nothing, a swipe does nothing, a desktop click still works.
// The row goes through the core's own tap handler (taken from casora-core.js as it stands); Add and Stop through the
// core's shared helper window.casoraTap. Touchstart, touchend and click are sent by hand.
//   node dev/unit/flights_native_tap.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#openRow,manageTap
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK, CORE_TAP_HELPER } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const CORE = read('custom_components/casora/scripts/casora-core.js');
const a = CORE.indexOf('    var fire = function (ev) {');
const b = CORE.indexOf('    var drag = null;', a);
assert.ok(a > 0 && b > a, 'core tap handler found');
const CORE_TAP = '(function () {\n    var TAP_SLOP = 10;\n' + CORE.slice(a, b) + '\n})();';
const SOURCE = 'sensor.flight_tracker_one_additional_tracked';
const ADD = 'text.flight_tracker_one_add_to_track';
const REMOVE = 'text.flight_tracker_one_remove_from_track';
const T0 = Date.parse('2026-12-01T09:00:00Z');
const sec = (iso) => Math.round(Date.parse(iso) / 1000);

const fl = (id, no) => ({ id, flight_number: no, callsign: 'TST' + id, tracked_type: 'live', on_ground: 0, latitude: 10, longitude: 20,
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS',
  time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_scheduled_arrival: sec('2026-12-01T11:10:00Z'),
  time_estimated_arrival: sec('2026-12-01T11:35:00Z') });

let L, ctx, opened, asks;
const runtime = () => {
  L = {}; opened = []; asks = [];
  ctx = { console, casoraLocale: () => 'de-DE', __now: T0, casoraHaptic() {}, casoraKickAll() {},
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); } },
    setTimeout: () => ({}), clearTimeout() {}, casoraAsk: (w) => new Promise((r) => asks.push({ w, r })) };
  ctx.window = ctx;
  // The kit as far as the module uses it: the row model's page becomes the core's data-casora-page attribute.
  ctx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => t, stage: (_k, o) => o.html,
    group: (rows) => rows.map((r) => '<g' + (r.page ? ' data-casora-page="' + r.page + '"' : '') + '>' + r.label + '</g>').join('') };
  vm.createContext(ctx);
  vm.runInContext('Date.now = () => globalThis.__now', ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  vm.runInContext(CORE_TAP, ctx);   // the core's touchstart, touchmove, click and touchend listeners
  vm.runInContext(CORE_TAP_HELPER, ctx);   // window.casoraTap, for Add and Stop
  vm.runInContext(SRC, ctx);
  return ctx._casoraFlights;
};
const house = (flights) => {
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, calls: [], entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'd' },
    [ADD]: { entity_id: ADD, platform: 'flightradar24', translation_key: 'add_track', device_id: 'd' },
    [REMOVE]: { entity_id: REMOVE, platform: 'flightradar24', translation_key: 'remove_track', device_id: 'd' } },
  states: { [SOURCE]: { entity_id: SOURCE, state: String(flights.length), attributes: { flights } }, [ADD]: { entity_id: ADD, state: '' }, [REMOVE]: { entity_id: REMOVE, state: '' } },
  callService(d, s, data) { this.calls.push({ d, s, data }); return Promise.resolve(); } };
  ctx.document.querySelector = (q) => (q === 'home-assistant' ? { hass } : null);
  return hass;
};
const later = (ms) => { ctx.__now += ms; };
const send = (type, path, extra) => (L[type] || []).forEach((f) => f(Object.assign({ type, isTrusted: true, cancelable: true, composedPath: () => path, target: path[0], preventDefault() {}, stopPropagation() {} }, extra)));
const touch = (x, y) => ({ touches: [{ clientX: x, clientY: y }] });
// A finger tap: the click echo comes after it, or, as on the wall tablet, the popup's button-card cancels it (echo: false).
const tap = (path, echo = true) => { send('touchstart', path, touch(10, 10)); send('touchend', path); if (echo) send('click', path); };
const swipe = (path) => { send('touchstart', path, touch(10, 10)); send('touchmove', path, touch(10, 80)); send('touchend', path); };
const mouse = (path) => send('click', path);

// ── The list row ──
const rowCase = (name, act, expect) => {
  const F = runtime(); const hass = house([fl('b1', 'KL2000'), fl('b2', 'KL1100')]);
  const html = F.sec('list', '', hass.states, hass, T0 + 60000);
  const pages = [...html.matchAll(/data-casora-page="([^"]*)"/g)].map((m) => m[1]);
  const popups = [];
  ctx.casoraPopup = { sub: (c) => popups.push(c), shown: { hasAttribute: () => true }, current: null };
  ctx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  ctx.__now = T0 + 60000;
  // The row as the page has it: the core's page attribute on the node inside the row.
  act(pages.length ? [{ dataset: { casoraPage: pages[0] } }] : [{ dataset: {} }]);
  assert.equal(popups.length, expect, name);
  return html;
};
{
  const html = rowCase('a touch tap opens the flight once (the echo click is ignored)', (p) => tap(p), 1);
  assert.ok(!/onclick/.test(html), 'the row has no click-only handler');
  rowCase('a touch tap opens the flight when the click is cancelled', (p) => tap(p, false), 1);
  rowCase('a swipe opens nothing', (p) => swipe(p), 0);
  rowCase('a desktop click opens it', (p) => mouse(p), 1);
}
// Keys on the row: the row's own onkeydown attribute runs, as the browser would run it.
const keyRow = (key) => {
  const F = runtime(); const hass = house([fl('b1', 'KL2000'), fl('b2', 'KL1100')]);
  const html = F.sec('list', '', hass.states, hass, T0 + 60000);
  const popups = [];
  ctx.casoraPopup = { sub: (c) => popups.push(c), shown: { hasAttribute: () => true }, current: null };
  ctx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  ctx.__now = T0 + 60000;
  const row = html.match(/data-casora-flight="([^"]*)"[^>]*onkeydown="([^"]*)"/);
  assert.ok(row, 'the row has a key handler');
  const el = { getAttribute: (n) => (n === 'data-casora-flight' ? row[1] : null) };
  let prevented = 0;
  vm.runInContext('(function (event) {' + row[2].replace(/&#39;/g, "'").replace(/&quot;/g, '"') + '})', ctx).call(el, { key, preventDefault() { prevented++; } });
  return { opened: popups.length, prevented };
};
for (const [name, key, expect] of [['Enter', 'Enter', 1], ['Space', ' ', 1], ['another key', 'a', 0]]) {
  assert.deepEqual(keyRow(key).opened, expect, 'row key ' + name + ': opens ' + expect);
}
assert.equal(keyRow('Enter').prevented, 1, 'row Enter is taken over (no page scroll)');

// ── Add and Stop in the Manage flights list ──
const node = (attr, val) => ({ attrs: { [attr]: val }, getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }, hasAttribute(n) { return n in this.attrs; } });
const addCase = (name, act, expect) => {
  const F = runtime(); const hass = house([fl('s1', 'KL1234')]);
  const input = node('data-flights-in', ''); input.value = 'KL9999';
  const addEl = node('data-flights-add', '');
  ctx.document.querySelectorAll = (s) => ({ '[data-flights-in]': [input], '[data-flights-add]': [addEl] }[s] || []);
  F.manageSec('list', hass.states, hass);
  act([addEl]);
  assert.equal(hass.calls.length, expect, name);
};
const stopCase = (name, act, expect) => {
  const F = runtime(); const hass = house([fl('s1', 'KL1234')]);
  F.manageSec('list', hass.states, hass);
  act([node('data-flights-stop', 'id:s1')]);
  assert.equal(asks.length, expect, name);
};
addCase('a touch tap on Add sends once (the echo click is ignored)', (p) => tap(p), 1);
addCase('a touch tap on Add sends when the click is cancelled', (p) => tap(p, false), 1);
addCase('a swipe on Add does nothing', (p) => swipe(p), 0);
addCase('a desktop click on Add sends', (p) => mouse(p), 1);
stopCase('a touch tap on Stop asks once (the echo click is ignored)', (p) => tap(p), 1);
stopCase('a touch tap on Stop asks when the click is cancelled', (p) => tap(p, false), 1);
stopCase('a swipe on Stop does nothing', (p) => swipe(p), 0);
stopCase('a desktop click on Stop asks', (p) => mouse(p), 1);
// Keys on Add and Stop (the manage key path): Enter and Space act once, another key does nothing.
const press = (path, key) => send('keydown', path, { key });
addCase('Enter on Add sends', (p) => press(p, 'Enter'), 1);
addCase('Space on Add sends', (p) => press(p, ' '), 1);
addCase('another key on Add does nothing', (p) => press(p, 'a'), 0);
stopCase('Enter on Stop asks', (p) => press(p, 'Enter'), 1);
stopCase('Space on Stop asks', (p) => press(p, ' '), 1);
stopCase('another key on Stop does nothing', (p) => press(p, 'a'), 0);
console.log('ok flights_native_tap');
