// Flights screensaver (scripts/local/53b-flights-saver.js): a screensaver kind through the hook, with the text column of the
// flight in the air. Checked through the interfaces: the kind list (window._casoraSaver) and the markup it draws.
//   node dev/unit/flights_saver.mjs
// @deckt: custom_components/casora/scripts/local/53b-flights-saver.js#draw,has
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js#usable
// @deckt: custom_components/casora/scripts/local/46-screensaver.js#has,html
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK } from './flights_fixtures.mjs';
import { loadCalendars } from './lib/calendars_block.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const LOCAL = 'custom_components/casora/scripts/local/';
const SOURCE = 'sensor.flight_tracker_one_tracked';
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const MIN = 60000;
const T0 = sec('2026-12-01T09:00:00Z') * 1000;

// The i18n tables as the files hold them (all eight translated languages), for the label check.
const LANGS = ['en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'nb'];
const I18N_SRC = read('custom_components/casora/scripts/casora-i18n.js');
const I18N = I18N_SRC.replace('var PHRASES = {', 'var PHRASES = {' + LANGS.map((l) => '"' + l + '": ' + JSON.stringify(read('custom_components/casora/scripts/i18n/' + l + '.json'))).join(', ') + ', ');
const translator = (lang) => {
  const el = { hass: { locale: { language: lang } }, addEventListener() {}, shadowRoot: null, querySelectorAll: () => [], querySelector: () => null };
  const c = { console, document: { querySelector: (s) => (s === 'home-assistant' ? el : null), querySelectorAll: () => [], documentElement: { lang }, body: null,
    addEventListener() {}, createElement: () => ({ setAttribute() {}, style: {} }), getElementsByTagName: () => [], readyState: 'complete', head: { appendChild() {} } },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, setTimeout: () => ({}), clearTimeout: () => {}, MutationObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: () => 0 };
  c.window = c; c.navigator = { language: lang };
  vm.createContext(c); vm.runInContext(I18N, c);
  return c.casoraTr;
};

// The page: the screensaver, the flights module and the saver kind, loaded as the dashboard loads them.
const page = (tr) => {
  const win = { matchMedia: () => ({ matches: false }) };
  const box = { window: win, console, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, setInterval: () => 0, clearInterval() {},
    location: { search: '', pathname: '/' }, document: { querySelector: () => null, querySelectorAll: () => [] }, setTimeout: () => ({}), clearTimeout: () => {},
    casoraKickAll: () => {}, casoraLocale: () => 'de-DE' };
  box.window = box; Object.assign(box, win);
  if (tr) box.casoraTr = tr;
  vm.createContext(box);
  loadCalendars(box);
  vm.runInContext(read(LOCAL + '00-finder.js'), box);
  vm.runInContext(CORE_CLOCK, box);
  vm.runInContext(read(LOCAL + '46-screensaver.js'), box);
  const builtin = box._casoraSaver.KINDS.map((k) => k.id);
  vm.runInContext(read(LOCAL + '53-flights.js'), box);
  // HA's map loader is faked to the one answer the saver asks of it through the map module: can a map be tried.
  box._casoraHaMap = { ok: () => box.mapOk !== false, free() {} };
  vm.runInContext(read(LOCAL + '53a-flights-map.js'), box);
  vm.runInContext(read(LOCAL + '53b-flights-saver.js'), box);
  return { box, S: box._casoraSaver, F: box._casoraFlights, builtin };
};

const house = () => {
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, locale: { language: 'en' }, states: {}, entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } },
  connection: { addEventListener() {} } };
  hass.set = (flights) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: String(flights.length), attributes: { flights } } }; };
  return hass;
};
const fl = (id, extra = {}) => ({
  id, flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, heading: 187, ground_speed: 450, altitude: 36000, airline_short: 'Testair', aircraft_model: 'Boeing 737-800',
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_origin_timezone_offset: 3600,
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', airport_destination_timezone_offset: 0,
  time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_real_departure: sec('2026-12-01T08:12:00Z'),
  time_scheduled_arrival: sec('2026-12-01T11:10:00Z'), time_estimated_arrival: sec('2026-12-01T11:35:00Z'), ...extra,
});
// The flights seen moving (a baseline, then a changed position) so they are in the air one minute after T0.
const inAir = (F, hass, flights) => {
  hass.set(flights.map((f) => ({ ...f })));
  F.airborne(hass, T0);
  hass.set(flights.map((f) => ({ ...f, latitude: f.latitude + 0.05 })));
};
const drawAt = (S, hass, now, extra = {}) => S.html('fluege', S.context({ hass, now: new Date(now), vars: {}, sun: null, rooms: [], cals: [], events: [], ...extra }));
const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);

// ── A kind through the hook, with an id of its own that no built-in kind uses ──
{
  const { S, builtin } = page();
  const k = S.KINDS.filter((x) => x.id === 'fluege');
  assert.equal(k.length, 1, 'the Flights kind is listed through the hook');
  assert.equal(k[0].label, 'Flights', 'the Studio label');
  assert.equal(typeof k[0].draw, 'function', 'it brings its own draw function');
  assert.ok(!builtin.includes('fluege'), 'the id is no built-in kind (a listed id equal to a built-in one is drawn by the built-in)');
  const src = read(LOCAL + '46-screensaver.js');
  assert.ok(!/fluege|flights/i.test(src.replace(/\/\/.*$/gm, '')), 'Upstream\'s screensaver file holds no flights code');
}

// ── One airborne flight per turn; none in the air leaves the kind out of the turn ──
{
  const { S, F } = page(); const hass = house();
  const two = [fl('a1', { flight_number: 'KL2000', time_estimated_arrival: sec('2026-12-01T12:00:00Z') }),
    fl('a2', { flight_number: 'KL1100', time_estimated_arrival: sec('2026-12-01T11:30:00Z') })];
  inAir(F, hass, two);
  const now = T0 + MIN;
  const numbers = (html) => ['KL1100', 'KL2000'].filter((n) => html.includes('>' + n + '<'));
  // The feed moves the aircraft every minute, so both stay in the air.
  const at = (dt) => { hass.set(two.map((f) => ({ ...f, latitude: f.latitude + 0.05 + dt / MIN / 100 }))); return drawAt(S, hass, now + dt); };
  const turn1 = at(0);
  assert.deepEqual(numbers(turn1), ['KL1100'], 'the first turn shows one flight, the one that lands first');
  assert.deepEqual(numbers(at(2 * MIN)), ['KL1100'], 'a redraw inside the same turn keeps the flight');
  assert.deepEqual(numbers(at(6 * MIN)), ['KL2000'], 'the next turn shows the other flight');
  assert.deepEqual(numbers(at(11 * MIN)), ['KL1100'], 'and then the first one again');
  // The turn of the alternation takes only kinds that have something to show.
  assert.equal(S.has('fluege', { hass, vars: {}, now }), true, 'a flight in the air: the kind takes its turn');
  hass.set([fl('z1', { tracked_type: 'schedule' })]);
  assert.equal(S.has('fluege', { hass, vars: {}, now: T0 + 30 * MIN }), false, 'no flight in the air: the kind is left out');
  const pool = S.pool({ casora_screensaver_mix: ['fluege', 'wort'] }, (id) => S.has(id, { hass, vars: {}, now: T0 + 30 * MIN }));
  assert.deepEqual([...pool], ['wort'], 'the pool leaves the Flights kind out');
  // Picked on its own with nothing in the air: the sky, never an empty flight page.
  assert.ok(drawAt(S, hass, T0 + 30 * MIN).includes('cs-himmel'), 'picked with no flight in the air: the sky');
}

// ── The text column shows the popup's values for the same flight (one shared source: the module's model) ──
{
  const { S, F } = page(); const hass = house();
  const f = fl('b1');
  inAir(F, hass, [f]);
  const now = T0 + MIN;
  const lines = text(drawAt(S, hass, now));
  // Independent literals for the values of this flight at 09:01 UTC (AMS = UTC+1, LIS = UTC+0, house in Amsterdam).
  for (const v of ['KL1234', 'Testair · Boeing 737-800', 'Abflug', 'Amsterdam AMS', 'Ankunft', 'Lisbon LIS', 'landet in 2 Std. 34 Min.', '0:49 von 3:23', 'Kurs über Grund', '187°']) {
    assert.ok(lines.includes(v), 'the text column shows: ' + v + ' in ' + JSON.stringify(lines));
  }
  // And the same strings the popup model hands to the popup, whatever they are (the two never disagree).
  const m = JSON.parse(JSON.stringify(F.model(hass, f, now)));
  const popupValues = [m.title, m.sub, m.dep.label, m.dep.place, m.dep.line, m.arr.label, m.arr.place, m.arr.line, m.arr.landing, m.progress.text,
    ...m.motion.flatMap((r) => [r.label, r.value])].filter(Boolean);
  for (const v of popupValues) assert.ok(lines.includes(v), 'the popup\'s value is in the column: ' + v);
  assert.ok(popupValues.length >= 14, 'the popup shows all of them');
}

// ── The direction value is labeled Kurs über Grund / Track / Grondkoers, in every language ──
{
  const LABEL = { de: 'Kurs über Grund', en: 'Track', es: 'Rumbo sobre el suelo', fr: 'Route sol', it: 'Rotta al suolo', nl: 'Grondkoers',
    pl: 'Droga nad ziemią', pt: 'Rumo sobre o solo', nb: 'Retning over grunnen' };
  for (const [lang, label] of Object.entries(LABEL)) {
    const { S, F } = page(lang === 'de' ? null : translator(lang)); const hass = house();
    inAir(F, hass, [fl('c1')]);
    const lines = text(drawAt(S, hass, T0 + MIN));
    assert.ok(lines.includes(label), lang + ': the direction label is ' + label + ' in ' + JSON.stringify(lines));
    assert.ok(lines.includes('187°'), lang + ': the track value follows');
  }
}

// ── The map area holds the route map of the flight of this turn; plain when no map can be tried ──
{
  const { box, S, F } = page(); const hass = house();
  const two = [fl('m1', { flight_number: 'KL1100', time_estimated_arrival: sec('2026-12-01T11:30:00Z') }),
    fl('m2', { flight_number: 'KL2000', time_estimated_arrival: sec('2026-12-01T12:00:00Z') })];
  inAir(F, hass, two);
  const now = T0 + MIN;
  const html = drawAt(S, hass, now);
  const el = /<casora-flight-map ([^>]*)><\/casora-flight-map>/.exec(html);
  assert.ok(el, 'the map area holds the map element: ' + html.slice(html.indexOf('fl-map')));
  const key = F.airborne(hass, now)[0].key;
  assert.ok(el[1].includes('data-key="' + key + '"'), 'it is the map of the flight of this turn');
  assert.ok(el[1].includes('data-names="city"'), 'the route line carries the cities');
  assert.ok(el[1].includes('aria-label="Karte mit der Route von Amsterdam nach Lisbon"'), 'a screen reader gets the popup\'s map label');
  assert.ok(el[1].includes('data-theme="light"'), 'a light page gets a light map');
  assert.ok(drawAt(S, { ...hass, themes: { darkMode: true } }, now).includes('data-theme="dark"'), 'a dark page gets a dark map');
  assert.ok(html.indexOf('<casora-flight-map') < html.indexOf('<div class="fl-txt">'), 'the map comes before the text column');
  // The map cannot be tried (HA\'s map service is missing, it failed, no free place): the area stays plain, the text stays.
  box.mapOk = false;
  const plain = drawAt(S, hass, now);
  assert.ok(!plain.includes('casora-flight-map') && /class="fl-map"/.test(plain), 'a plain map area');
  assert.ok(text(plain).includes('KL1100') && text(plain).includes('Ankunft'), 'and the text column stays');
  box._casoraFlightsMap = undefined;
  assert.ok(!drawAt(S, hass, now).includes('casora-flight-map'), 'without the map module the kind still draws, plain');
}

// ── A failed map does not end the saver's map: the next turn tries it again (a wall tablet runs for days) ──
{
  const { box, S, F } = page(); const hass = house();
  inAir(F, hass, [fl('r1')]);
  // The map module as the saver sees it: down after a failure until the saver asks for a fresh try.
  let down = false;
  box._casoraFlightsMap = { usable: (who) => who === 'saver' && !down, reset: (who) => { if (who === 'saver') down = false; } };
  const now = T0 + MIN;
  assert.ok(drawAt(S, hass, now).includes('casora-flight-map'), 'the turn starts with the map');
  down = true;  // the map fails during the turn
  assert.ok(!drawAt(S, hass, now + 1000).includes('casora-flight-map'), 'the same turn stays plain');
  assert.ok(drawAt(S, hass, now + 5 * MIN).includes('casora-flight-map'), 'the next turn tries the map again');
}

// ── Text and markup are escaped; no photo, and a plain map area when no map can be tried ──
{
  const { box, S, F } = page(); const hass = house(); box.mapOk = false;
  inAir(F, hass, [fl('d1', { flight_number: 'K<b>L', airline_short: 'A"B' })]);
  const html = drawAt(S, hass, T0 + MIN);
  assert.ok(!html.includes('<b>L') && html.includes('K&lt;b&gt;L'), 'the flight number is escaped');
  assert.ok(html.includes('A&quot;B'), 'the airline is escaped');
  assert.ok(/class="fl-map"/.test(html) && !/<img/.test(html), 'a plain map area and no picture');
}

// ── The aircraft photo is the first thing in the text column; without one nothing shows ──
{
  const { S, F } = page(); const hass = house();
  const SMALL = 'https://photos.example.test/s/2.jpg', MEDIUM = 'https://photos.example.test/m/2.jpg';
  inAir(F, hass, [fl('e1', { aircraft_photo_small: SMALL, aircraft_photo_medium: MEDIUM })]);
  const html = drawAt(S, hass, T0 + MIN);
  const col = html.slice(html.indexOf('class="fl-txt"'));
  assert.ok(col.startsWith('class="fl-txt"><div data-casora-photo'), 'the photo opens the text column');
  assert.ok(col.includes('src="' + SMALL + '"') && col.includes('srcset="' + MEDIUM + '"'), 'small base, medium where there is room');
  assert.ok(col.includes('alt="Foto des Flugzeugs"'), 'label for screen readers');
  assert.ok(/\.cs-sv \.fl img\{[^}]*filter:none!important/.test(html), 'the screensaver\'s white-icon filter on images does not touch the photo');
  assert.ok(col.indexOf('<img') < col.indexOf('KL1234'), 'the photo sits above the flight number');
  const { S: S2, F: F2 } = page(); const h2 = house();
  inAir(F2, h2, [fl('e2')]);
  const plainHtml = drawAt(S2, h2, T0 + MIN);
  assert.ok(!/<img|data-casora-photo/.test(plainHtml.replace(/<style>[\s\S]*?<\/style>/, '')) && plainHtml.includes('class="fl-txt"><div><div class="fl-no">'), 'no photo: the column starts with the flight number');
  // A failed photo is removed for good.
  F.photoFailed({ currentSrc: MEDIUM, src: SMALL, closest: () => ({ remove() {} }) });
  F.photoFailed({ currentSrc: SMALL, src: SMALL, closest: () => ({ remove() {} }) });
  assert.ok(!/<img/.test(drawAt(S, hass, T0 + MIN)), 'after the failure the saver draws no photo');
  // The label in the other languages.
  const L = { en: 'Photo of the aircraft', nl: 'Foto van het vliegtuig', es: 'Foto de la aeronave', fr: 'Photo de l\'avion', it: 'Foto dell\'aereo',
    pl: 'Zdjęcie samolotu', pt: 'Foto da aeronave', nb: 'Bilde av flyet' };
  for (const [lang, label] of Object.entries(L)) {
    const q = page(translator(lang)); const hh = house();
    inAir(q.F, hh, [fl('e3', { aircraft_photo_small: SMALL })]);
    assert.ok(drawAt(q.S, hh, T0 + MIN).includes('alt="' + label.replace(/'/g, '&#39;') + '"'), lang + ': the photo label is ' + label);
  }
}

// ── draw is pure: markup from the context alone, no write into the page, no slot shared between callers ──
// The saver (and a Studio preview, or any other caller of S.html) gets fresh markup each time. The map survives the saver's
// page writes inside the map module (flights_route_map.mjs), not through the kind.
{
  const { box, S, F } = page(); const hass = house();
  const f = fl('p1');
  inAir(F, hass, [f]);
  const touched = [];
  box._casoraFlightsMap = { usable: () => true, reset() {}, hostOf: (...a) => { touched.push(a); return { closest: () => ({ isConnected: true, querySelector: () => ({ set innerHTML(v) { touched.push(v); } }) }) }; } };
  const light = drawAt(S, hass, T0 + MIN);
  hass.set([{ ...f, latitude: f.latitude + 0.1, altitude: 31000 }]);
  const moved = drawAt(S, hass, T0 + MIN);
  assert.notEqual(moved, light, 'a new position is new markup');
  assert.ok(/9\.449\sm/.test(moved), 'the markup carries the new altitude (31000 ft)');
  assert.ok(!/9\.449\sm/.test(light), 'the first markup keeps its own altitude');
  // Another caller (a preview in the dark, with another altitude) draws in between and changes nothing for the first one.
  hass.themes = { darkMode: true };
  hass.set([{ ...f, latitude: f.latitude + 0.2, altitude: 20000 }]);
  const dark = drawAt(S, hass, T0 + MIN);
  assert.ok(dark.includes('fl-dark') && /6\.096\sm/.test(dark), 'the dark draw is dark with its own altitude: ' + dark.slice(-200));
  hass.themes = undefined;
  hass.set([{ ...f, latitude: f.latitude + 0.1, altitude: 31000 }]);
  assert.equal(drawAt(S, hass, T0 + MIN), moved, 'the same context gives the same markup again, whatever was drawn between');
  assert.deepEqual(touched, [], 'draw writes into no page and asks the map module for no host');
  // The night page is dark through the head and the column alike (no stale column after a dark flip at night).
  const night = drawAt(S, hass, T0 + MIN, { sun: { rise: T0 + 5 * 3600000, set: T0 - 3600000 } });
  assert.ok(night.includes('fl-dark') && /9\.449\sm/.test(night), 'a night page is dark with the current column');
}

console.log('flights_saver: ok');
