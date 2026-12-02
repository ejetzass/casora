// Flights popups (scripts/local/53-flights.js): which popup a tap on the Flights tile opens, the list's rows, the flight
// popup's texts, and the row's flight. Checked through the module's interface: the text the user reads and the target.
//   node dev/unit/flights_popup.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#model,title,sec,openRow,openWith
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK, translator } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const SOURCE = 'sensor.flight_tracker_one_tracked';

let lastCtx = null;
const runtime = () => {
  const ctx = { console, document: { querySelector: () => null, querySelectorAll: () => [] },
    setTimeout: () => ({}), clearTimeout: () => {}, casoraKickAll: () => {}, casoraLocale: () => 'de-DE' };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  vm.runInContext(SRC, ctx);
  lastCtx = ctx;
  return ctx._casoraFlights;
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const MIN = 60000;
const T0 = sec('2026-12-01T09:00:00Z') * 1000;
const house = () => {
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, states: {}, entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } } };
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

// The tests read the flights one minute after T0 (T0 + MIN).
// A tap on a list row, as the browser does it: the row's flight key, HA's hass, the clock at `now`.
const tap = (F, hass, key, now) => {
  lastCtx.document.querySelector = (q) => (q === 'home-assistant' ? { hass } : null);
  const Real = vm.runInContext('Date', lastCtx);
  lastCtx.Date = class extends Real { static now() { return now; } };
  F.openRow({ getAttribute: () => key });
  lastCtx.Date = Real;
};

// ── One flight in the air: a tap opens its flight popup ──
{
  const F = runtime(); const hass = house();
  const now = T0 + MIN; hass.set([fl('a1', { flight_number: 'KL1234' })]);
  assert.equal(plain(F.title(hass, now)), 'KL1234', 'the flight popup is titled with the flight number');
}

// ── Two or more in the air: a tap opens the list; a row opens that flight's popup ──
{
  const F = runtime(); const hass = house();
  const now = T0 + MIN; hass.set([
    fl('b1', { flight_number: 'KL2000', time_estimated_arrival: sec('2026-12-01T12:00:00Z') }),
    fl('b2', { flight_number: 'KL1100', time_estimated_arrival: sec('2026-12-01T11:30:00Z'), airport_origin_city: 'Lisbon',
      airport_origin_code_iata: 'LIS', airport_destination_city: 'Amsterdam', airport_destination_code_iata: 'AMS' }),
  ]);
  assert.equal(F.title(hass, now), 'Flüge', 'two flights: the list, titled Flüge');
  const calls = [];
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line>' + t + '</line>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>', stage: (type, o) => (type === 'content' ? o.html : '<stage>') };
  lastCtx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  lastCtx.casoraPopup = { sub: (cfg) => calls.push(cfg), shown: { hasAttribute: () => true }, current: null };
  assert.equal(F.sec('listhead', '', hass.states, hass, now), '<line>2 in der Luft</line>', 'the count under the title');
  const html = F.sec('list', '', hass.states, hass, now);
  const rows = [...html.matchAll(/data-casora-flight="([^"]*)"[^>]*><group (\[.*?\])>/g)].map((m) => ({ key: m[1].replace(/&quot;/g, '"'), one: JSON.parse(m[2])[0] }));
  assert.deepEqual(rows.map((r) => r.one.label), ['KL1100', 'KL2000'], 'rows: the flight that lands first on top');
  assert.equal(rows[0].one.value, 'Lisbon LIS → Amsterdam AMS', 'row: the route');
  tap(F, hass, rows[1].key, now);
  assert.equal(calls[0].title, 'KL2000', 'the row opens that flight');
}

// ── A tapped list row opens its flight, also when the flight dropped out of the air since the list was drawn ──
{
  const F = runtime(); const hass = house();
  const calls = [];
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line>' + t + '</line>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>', stage: (type, o) => (type === 'content' ? o.html : '<stage>') };
  lastCtx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  lastCtx.casoraPopup = { sub: (cfg) => calls.push(cfg), shown: { hasAttribute: () => true }, current: null };
  const a = fl('r1', { flight_number: 'KL3001' }), b = fl('r2', { flight_number: 'KL3002' });
  const now = T0 + MIN; hass.set([a, b]);
  const html = F.sec('list', '', hass.states, hass, now);
  const keys = [...html.matchAll(/data-casora-flight="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(keys.length, 2, 'the list is drawn with two flights');
  // r2 drops out (on the ground) but FlightRadar24 still lists it: the tap opens its popup.
  hass.set([a, { ...b, on_ground: 1 }]);
  assert.equal(F.airborne(hass, now).length, 1, 'one flight is left in the air');
  tap(F, hass, keys[1], now);
  assert.equal(calls.length, 1, 'a flight that dropped out but is still listed: its popup opens');
  assert.equal(calls[0].title, 'KL3002');
  // Back on the list (the popup is still open and still pins r2), r2 leaves the feed entirely: nothing opens.
  hass.set([a]);
  tap(F, hass, keys[1], now);
  assert.equal(calls.length, 1, 'a flight FlightRadar24 no longer lists: nothing opens');
}

// ── No flight in the air: no popup at all ──
{
  const F = runtime(); const hass = house();
  hass.set([fl('c1', { tracked_type: 'schedule' })]);
  assert.equal(F.tile(hass, T0).hidden, true, 'nothing in the air: no tile, no popup');
  assert.deepEqual(plain(F.popup(hass, T0)), { type: 'vertical-stack', cards: [] }, 'and no popup cards');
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

// ── After the real departure the scheduled time leads; the progress runs from the real departure, 0 to 100 % ──
{
  const F = runtime(); const hass = house();
  const f = fl('g1', { time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_estimated_departure: sec('2026-12-01T08:10:00Z'),
    time_real_departure: sec('2026-12-01T08:12:00Z'), time_scheduled_arrival: sec('2026-12-01T11:10:00Z'),
    time_estimated_arrival: sec('2026-12-01T11:35:00Z') });
  const m = plain(F.model(hass, f, sec('2026-12-01T09:40:00Z') * 1000));
  assert.equal(m.dep.line, '09:00 · abgeflogen 09:12', 'after the real departure the scheduled time leads, not the estimate');
  assert.equal(m.progress.text, '1:28 von 3:23', 'progress runs from the real departure (not the schedule) to the estimated arrival');
  assert.equal(m.progress.pct, 43, 'progress percentage');
  assert.equal(plain(F.model(hass, f, sec('2026-12-01T07:00:00Z') * 1000)).progress.text, '0:00 von 3:23', 'before the departure: 0 %');
  assert.equal(plain(F.model(hass, f, sec('2026-12-01T13:00:00Z') * 1000)).progress.text, '3:23 von 3:23', 'after the arrival: 100 %');
  assert.equal(plain(F.model(hass, f, sec('2026-12-01T13:00:00Z') * 1000)).progress.pct, 100, 'after the arrival: 100 pct');
}

// ── The drawn parts (what the user sees), through the module's sec() with fake Casora UI pieces that return text ──
// The stage is S4 without a dial (popup v3 §4.6): the big value, the 8 px bar, the "von" line under it. The rows are
// Abflug and Ankunft only: the landing time is the stage's value, never a row too (popup v3 §3).
{
  const F = runtime(); const hass = house();
  const parse = (out) => { const m = /^<(\w+) ([\s\S]*)>$/.exec(out); assert.ok(m, 'drawn part: ' + out); return { kind: m[1], body: m[2] }; };
  lastCtx._casoraUI = {
    v3: () => true, esc: (t) => String(t),
    line: (t) => '<line ' + JSON.stringify(t) + '>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>',
    stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>',
  };
  // In the air at T0 + 1 min (09:01 UTC): the flight is listed live and airborne, then drawn.
  const f = fl('k1', { time_real_departure: sec('2026-12-01T08:12:00Z') });
  const now = T0 + MIN; hass.set([f]);
  const key = F.airborne(hass, now)[0].key;
  const st = parse(F.sec('stage', key, hass.states, hass, now));
  assert.equal(st.kind, 'stage', 'the stage is drawn');
  const sv = JSON.parse(st.body);
  assert.equal(sv.type, 'progress', 'the stage is the S4 progress');
  assert.equal(sv.dial, false, 'no dial: the flat panel (popup v3 §4.6, decided for the panel)');
  assert.equal(sv.value, 'Landet in 2 Std. 34 Min.', 'the big value is the time until landing (11:35 less 09:01), a stand-alone line: capital');
  assert.equal(plain(F.model(hass, f, now)).arr.landing, 'landet in 2 Std. 34 Min.', 'the model keeps the lowercase German text');
  assert.equal(sv.progress, 0.24, 'the 8 px bar at the progress: 49 of 203 minutes');
  assert.equal(sv.program, '0:49 von 3:23', 'the "von" line under the bar');
  const rp = parse(F.sec('rows', key, hass.states, hass, now));
  assert.equal(rp.kind, 'group', 'the rows are a group');
  const rows = JSON.parse(rp.body);
  assert.deepEqual(rows.map((x) => x.label), ['Abflug', 'Ankunft'], 'rows: Abflug and Ankunft only, no "landet in" row');
  assert.equal(rows[1].sub.includes('landet'), false, 'the arrival row does not repeat the landing time');
  assert.equal(rows[0].subWrap, true, 'the time line wraps, it is never cut');
}
// The stage value starts with a capital in every language: translated first, then the first letter (the model stays lowercase).
{
  const WANT = { en: ['Lands in 2 h 34 min', 'Landed 11:33'], nl: ['Landt over 2 u 34 min', 'Geland 11:33'] };
  for (const [lang, [landing, landed]] of Object.entries(WANT)) {
    const F = runtime(); lastCtx.casoraTr = translator(lang);
    lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>' };
    const hass = house();
    const now = T0 + MIN; hass.set([fl('i1', { time_real_departure: sec('2026-12-01T08:12:00Z') })]);
    const key = F.airborne(hass, now)[0].key;
    assert.ok(F.sec('stage', key, hass.states, hass, now).includes('"value":"' + landing + '"'), lang + ': the stage says ' + landing);
    const f2 = fl('i1', { time_real_departure: sec('2026-12-01T08:12:00Z'), time_real_arrival: sec('2026-12-01T11:33:00Z') });
    hass.set([f2]);
    assert.ok(F.sec('stage', key, hass.states, hass, sec('2026-12-01T11:40:00Z') * 1000).includes('"value":"' + landed + '"'), lang + ': after landing: ' + landed);
  }
}
// The phrase table is not loaded yet: casoraTr hands the German back; the stage keeps it lowercase for the DOM pass.
{
  const F = runtime(); lastCtx.casoraTr = (x) => x; lastCtx.casoraLocale = () => 'nl-NL';
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>' };
  const hass = house();
  const now = T0 + MIN; hass.set([fl('i2', { time_real_departure: sec('2026-12-01T08:12:00Z') })]);
  const key = F.airborne(hass, now)[0].key;
  assert.ok(F.sec('stage', key, hass.states, hass, now).includes('"value":"landet in 2 Std. 34 Min."'), 'untranslated: lowercase German, untouched');
}
// A landed flight's stage says the arrival status; a passed estimate shows the bar text alone; never an empty stage.
{
  const F = runtime(); const hass = house();
  const landed = fl('l1', { time_real_arrival: sec('2026-12-01T11:33:00Z') });
  const stageOf = (f, now) => { hass.set([{ ...f, latitude: f.latitude }]); return F.model(hass, f, now); };
  const m1 = plain(stageOf(landed, sec('2026-12-01T11:40:00Z') * 1000));
  assert.equal(m1.arr.status, 'gelandet 11:33', 'landed: the status is the stage value');
  const passed = fl('l2', { time_estimated_arrival: sec('2026-12-01T09:30:00Z') });
  const m2 = plain(F.model(hass, passed, sec('2026-12-01T09:40:00Z') * 1000));
  assert.equal(m2.arr.landing, null, 'the estimate passed: no landing text');
  assert.ok(m2.progress, 'the bar text is there: the stage is not empty');
}

// ── The list's rows: the flight key is escaped in the attribute, and Enter or Space opens the row like a tap ──
{
  const F = runtime(); const hass = house();
  const now = T0 + MIN; hass.set([fl('q"1', { flight_number: 'KL5', time_estimated_arrival: sec('2026-12-01T12:00:00Z') }),
    fl('q2', { flight_number: 'KL6' })]);
  lastCtx._casoraUI = {
    v3: () => true, esc: (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    line: (t) => '<line>' + t + '</line>', group: (rows) => '<group>' + rows.map((r) => r.label).join('|') + '</group>',
    stage: (type, o) => '<stage ' + type + '>' + (o.html || '') + '</stage>',
  };
  const out = F.sec('list', '', hass.states, hass, now);
  assert.ok(out.includes('data-casora-flight="' + SOURCE + '|q&quot;1|'), 'the key is escaped in the attribute');
  assert.ok(!out.includes('data-casora-flight="sensor.flight_tracker_one_additional_tracked|q"1'), 'no raw quote in the attribute');
  assert.ok(/onkeydown="[^"]*Enter/.test(out) && /onkeydown="[^"]*' '/.test(out.replace(/&#39;/g, "'")), 'Enter and Space open the row');
  assert.ok(/role="button"/.test(out) && /tabindex="0"/.test(out), 'the row is a button in the keyboard order');
  void now;
}

// ── An open flight popup keeps a flight that lands while it is open, with "gelandet {time}", until it is closed; the
// tile and the list drop it at once ──
{
  const F = runtime(); const hass = house();
  const calls = [];
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line>' + t + '</line>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>', stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>' };
  lastCtx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  let open = true;
  lastCtx.casoraPopup = { sub: (cfg) => calls.push(cfg), shown: { hasAttribute: (a) => a === 'open' && open } };
  const f = fl('m1', { time_real_departure: sec('2026-12-01T08:12:00Z') });
  const now = T0 + MIN; hass.set([f]);
  const key = F.airborne(hass, now)[0].key;
  tap(F, hass, key, now);
  assert.equal(calls.length, 1, 'the flight popup opens');
  // The flight lands while the popup is open: the feed now has the real arrival.
  const landedAt = sec('2026-12-01T11:33:00Z') * 1000;
  hass.set([{ ...f, on_ground: 1, time_real_arrival: sec('2026-12-01T11:33:00Z') }]);
  const later = landedAt + 60000;
  assert.equal(F.airborne(hass, later).length, 0, 'the tile and the list drop the landed flight at once');
  assert.equal(F.tile(hass, later).hidden, true, 'the tile is off the Dashboard');
  const stage = F.sec('stage', key, hass.states, hass, later);
  assert.ok(stage.includes('"value":"Gelandet 11:33"'), 'the open popup keeps it: gelandet 11:33 on the stage');
  // Closed: the popup no longer shows the landed flight.
  open = false;
  assert.equal(F.sec('stage', key, hass.states, hass, later), '', 'closed: the landed flight is gone');
}

// ── The countdown moves: while a flight is in the air, the tile and popup are drawn again at the next minute ──
{
  const F = runtime(); const hass = house();
  const timers = []; const kicks = [];
  lastCtx.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  lastCtx.clearTimeout = () => {};
  lastCtx.casoraKickAll = (reason, filter) => { kicks.push({ reason, filter }); };
  const now = T0 + MIN; hass.set([fl('n1')]);
  F.airborne(hass, now); // the tile's own redraw reads the flights at this moment
  const minute = timers.filter((t) => t.ms <= 60000 && t.ms > 0);
  assert.equal(minute.length, 1, 'one timer for the next minute while a flight is in the air');
  minute[0].fn();
  assert.equal(kicks.length, 1, 'the timer asks Casora to draw again once');
  assert.equal(kicks[0].reason, 'flights');
  // Only the flights cards are drawn again, not every card on the page.
  const wants = kicks[0].filter;
  assert.equal(typeof wants, 'function', 'a filter: the other cards are not drawn');
  assert.equal(wants({ _config: { template: ['casora_entity', 'casora_flights'] } }), true, 'the flights tile is drawn');
  assert.equal(wants({ _config: { custom_fields: { x: 'return window._casoraFlights.sec("stage", "k", states, hass);' } } }), true,
    'a flights popup card is drawn');
  assert.equal(wants({ _config: { template: ['casora_trash'] } }), false, 'a waste tile is not drawn');
  assert.equal(wants({ _config: { template: ['casora_entity'] } }), false, 'a plain tile is not drawn');
  void now;
}

// ── The popup's cards, run the way button-card runs a card's code (this = the element) ──
{
  const F = runtime(); const hass = house();
  lastCtx._casoraUI = {
    v3: () => true, esc: (t) => String(t),
    line: (t) => '<line ' + JSON.stringify(t) + '>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>',
    stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>',
  };
  lastCtx._casoraSoftKit = { secCard: (watch, code) => ({ code }), layout: (o) => o };
  const f = fl('c1', { time_real_departure: sec('2026-12-01T08:12:00Z') });
  const now = T0 + MIN; hass.set([f]);
  const cards = F.popup(hass, now).fields;
  // The card draws at the real clock (Date.now): pinned here to the fixture's instant.
  vm.runInContext('Date.now = () => ' + now, lastCtx);
  const drawn = (card) => vm.runInContext('(function (states, hass) {' + card.code + '})', lastCtx).call({ tagName: 'BUTTON-CARD' }, hass.states, hass);
  const stage = drawn(cards.stage.card);
  assert.ok(stage.startsWith('<stage ') && stage.includes('"dial":false'), 'the stage card draws the flat panel');
  assert.ok(drawn(cards.rows.card).startsWith('<group '), 'the rows card draws the group');
  assert.ok(drawn(cards.head.card).startsWith('<line '), 'the head card draws the line');
}

// ── A flight opened from a list row keeps the list popup's styles (popup_styles), as the sibling popups do ──
{
  const F = runtime(); const hass = house();
  const sub = [];
  const styles = [{ style: 'all', styles: '.header { padding-top: 14px; }' }];
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line>' + t + '</line>',
    group: (rows) => '<group>' + rows.length + '</group>', stage: (type) => '<stage ' + type + '>' };
  lastCtx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  lastCtx.casoraPopup = { sub: (cfg) => sub.push(cfg), shown: { hasAttribute: (a) => a === 'open' },
    current: { title: 'Flüge', popup_styles: styles } };
  const now = T0 + MIN; hass.set([fl('o1', { flight_number: 'KL7' }), fl('o2', { flight_number: 'KL8' })]);
  const key = F.airborne(hass, now)[0].key;
  tap(F, hass, key, now);
  assert.equal(sub.length, 1, 'the flight opens from the list');
  assert.deepEqual(sub[0].popup_styles, styles, 'the sub page carries the list popup\'s popup_styles');
}

// ── An open popup keeps its flight when FlightRadar24 drops it from the list: the last version it saw is kept ──
{
  const F = runtime(); const hass = house();
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line>' + t + '</line>',
    group: (rows) => '<group>' + rows.length + '</group>', stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>' };
  lastCtx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  let open = true;
  lastCtx.casoraPopup = { sub: () => {}, shown: { hasAttribute: (a) => a === 'open' && open }, current: null };
  const f = fl('d9', { time_real_departure: sec('2026-12-01T08:12:00Z') });
  const now = T0 + MIN; hass.set([f]);
  const key = F.airborne(hass, now)[0].key;
  tap(F, hass, key, now);
  // Landed and still listed.
  hass.set([{ ...f, on_ground: 1, time_real_arrival: sec('2026-12-01T11:33:00Z') }]);
  const later = sec('2026-12-01T11:40:00Z') * 1000;
  assert.ok(F.sec('stage', key, hass.states, hass, later).includes('"value":"Gelandet 11:33"'), 'landed and listed: gelandet');
  // FlightRadar24 drops it from the list: the open popup still shows it, as last seen.
  hass.set([]);
  assert.ok(F.sec('stage', key, hass.states, hass, later).includes('"value":"Gelandet 11:33"'), 'dropped from the feed: the open popup keeps gelandet');
  // Closed: gone.
  open = false;
  assert.equal(F.sec('stage', key, hass.states, hass, later), '', 'closed: nothing');
}

// ── After the landing the stage says "gelandet" once: the arrival row keeps only its time; the progress ends at 100 % when
// the real arrival comes before the estimate ──
{
  const F = runtime(); const hass = house();
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line>' + t + '</line>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>', stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>' };
  lastCtx._casoraSoftKit = { secCard: (w, code) => ({ code }), layout: (o) => o };
  lastCtx.casoraPopup = { sub: () => {}, shown: { hasAttribute: (a) => a === 'open' }, current: null };
  const f = fl('n7', { time_real_departure: sec('2026-12-01T08:12:00Z') });
  const now = T0 + MIN; hass.set([f]);
  const key = F.airborne(hass, now)[0].key;
  tap(F, hass, key, now);
  hass.set([{ ...f, on_ground: 1, time_real_arrival: sec('2026-12-01T11:33:00Z') }]);
  const later = sec('2026-12-01T11:40:00Z') * 1000;
  const rows = JSON.parse(/^<group ([\s\S]*)>$/.exec(F.sec('rows', key, hass.states, hass, later))[1]);
  assert.equal(rows[1].sub, '11:10 (12:10 Amsterdam)', 'the arrival row keeps its time; the stage says gelandet');
  assert.ok(!rows[1].sub.includes('gelandet'), 'gelandet is not repeated in the row');
  assert.ok(F.sec('stage', key, hass.states, hass, later).includes('"value":"Gelandet 11:33"'), 'the stage says it once');
}
{
  const F = runtime(); const hass = house();
  // Real arrival 11:20, estimate 11:35: the flight is in at 100 % from the real arrival on.
  const f = fl('p8', { time_real_departure: sec('2026-12-01T08:12:00Z'), time_real_arrival: sec('2026-12-01T11:20:00Z') });
  const m = plain(F.model(hass, f, sec('2026-12-01T11:25:00Z') * 1000));
  assert.equal(m.progress.pct, 100, 'an early landing reads 100 %');
  assert.equal(m.progress.text, '3:08 von 3:08', 'the total runs to the real arrival');
}

// ── The progress base without a real departure: the estimated departure, else the schedule ──
{
  const F = runtime(); const hass = house();
  const f = fl('b5', { time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_estimated_departure: sec('2026-12-01T08:10:00Z'),
    time_estimated_arrival: sec('2026-12-01T11:35:00Z') });
  const m = plain(F.model(hass, f, sec('2026-12-01T08:40:00Z') * 1000));
  assert.equal(m.progress.text, '0:30 von 3:25', 'the base is the estimated departure (08:10), not the schedule (08:00)');
  const g = plain(F.model(hass, fl('b6', { time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_estimated_arrival: sec('2026-12-01T11:35:00Z') }),
    sec('2026-12-01T08:40:00Z') * 1000));
  assert.equal(g.progress.text, '0:40 von 3:35', 'no estimate: the base is the scheduled departure');
}

// ── The aircraft photo (FlightRadar24's aircraft_photo_*): on top of the popup's text column; none, no gap ──
{
  const F = runtime(); const hass = house();
  lastCtx._casoraUI = { v3: () => true, esc: (t) => String(t), line: (t) => '<line ' + JSON.stringify(t) + '>',
    group: (rows) => '<group ' + JSON.stringify(rows) + '>', stage: (type, o) => '<stage ' + JSON.stringify({ type, ...o }) + '>' };
  const SMALL = 'https://photos.example.test/s/1.jpg', MEDIUM = 'https://photos.example.test/m/1.jpg';
  const rowsOf = (f, now) => { const k = F.airborne(hass, now)[0].key; return F.sec('rows', k, hass.states, hass, now); };
  const now = T0 + MIN; hass.set([fl('p1', { aircraft_photo_small: SMALL, aircraft_photo_medium: MEDIUM })]);
  const html = rowsOf(null, now);
  assert.ok(html.startsWith('<div data-casora-photo'), 'the photo is the first thing in the text column: ' + html.slice(0, 80));
  assert.ok(html.includes('srcset="' + MEDIUM + '"') && html.includes('src="' + SMALL + '"'), 'medium where there is room, small as the base');
  assert.ok(html.includes('alt="Foto des Flugzeugs"'), 'the label for screen readers');
  assert.ok(html.includes('<group '), 'the rows follow');
  assert.ok(!/credit|copyright|©/i.test(html), 'FlightRadar24 gives no credit, so none is shown');
  // The whole aircraft shows, nose to tail: the picture is fitted into its box, never cropped to it; the box holds its room before the photo loads.
  const imgTag = html.match(/<img [^>]*>/)[0], box = html.match(/^<div data-casora-photo[^>]*>/)[0];
  assert.ok(/object-fit:\s*contain/.test(imgTag) && !/object-fit:\s*cover/.test(html), 'the photo is fitted (contain), not cropped (cover): ' + imgTag);
  assert.ok(/aspect-ratio:\s*16\/9/.test(box) && !/aspect-ratio/.test(imgTag), 'the box has FlightRadar24\'s own 16:9 shape and keeps the room, so the page does not jump when the photo loads: ' + box);
  // The rounded corners sit on the picture: a 16:9 picture fills a 16:9 box, so the box clips and rounds.
  assert.ok(/border-radius:\s*12px/.test(box) && /overflow:\s*hidden/.test(box) && !/border-radius/.test(imgTag), 'the box rounds and clips the picture: ' + box);
  // Only one size given: that one is used for both.
  const only = T0 + MIN; hass.set([fl('p2', { aircraft_photo_small: SMALL })]);
  assert.ok(rowsOf(null, only).includes('src="' + SMALL + '"'), 'a small photo alone is shown');
  // No photo, an empty value, or an address that is not a web address: nothing shows, rows are the first thing.
  for (const bad of [{}, { aircraft_photo_small: '', aircraft_photo_medium: null }, { aircraft_photo_medium: 'javascript:alert(1)' }, { aircraft_photo_small: 'x" onerror="y' }]) {
    const n = T0 + MIN; hass.set([fl('p3', bad)]);
    assert.ok(rowsOf(null, n).startsWith('<group '), 'no usable photo: no markup, no gap: ' + JSON.stringify(bad));
    assert.equal(plain(F.model(hass, F.airborne(hass, n)[0].flight, n)).photo, null, 'the model has no photo');
  }
  // A photo that fails to load is removed and not tried again, as if there were none.
  const n2 = T0 + MIN; hass.set([fl('p4', { aircraft_photo_small: SMALL, aircraft_photo_medium: MEDIUM })]);
  assert.ok(rowsOf(null, n2).includes('<img'), 'before the failure the photo shows');
  let removed = 0;
  const img = { currentSrc: MEDIUM, src: SMALL, closest: (sel) => (sel === '[data-casora-photo]' ? { remove: () => { removed++; } } : null) };
  F.photoFailed(img);
  assert.equal(removed, 1, 'the failed photo is removed from the page');
  assert.ok(rowsOf(null, n2).includes('src="' + SMALL + '"') && !rowsOf(null, n2).includes('srcset'), 'the medium address that failed is not used again');
  F.photoFailed({ currentSrc: SMALL, src: SMALL, closest: () => ({ remove() {} }) });
  assert.ok(rowsOf(null, n2).startsWith('<group '), 'every address failed: no photo, no gap');
}

console.log('flights_popup: ok');
