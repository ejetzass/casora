// Flights screensaver (scripts/local/53b-flights-saver.js): a screensaver kind through the hook, with the text column of the
// flight in the air. Checked through the interfaces: the kind list (window._casoraSaver) and the markup it draws.
//   node dev/unit/flights_saver.mjs
// @deckt: custom_components/casora/scripts/local/53b-flights-saver.js#draw,has
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js#usable
// @deckt: custom_components/casora/scripts/local/46-screensaver.js#has,html,mount,wanders
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK, translator } from './flights_fixtures.mjs';
import { loadCalendars } from './lib/calendars_block.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const LOCAL = 'custom_components/casora/scripts/local/';
const SOURCE = 'sensor.flight_tracker_one_tracked';
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const MIN = 60000;
const T0 = sec('2026-12-01T09:00:00Z') * 1000;

// The page: the screensaver, the flights module and the saver kind, loaded as the dashboard loads them.
const page = (tr, locale = 'de-DE') => {
  const win = { matchMedia: () => ({ matches: false }) };
  const box = { window: win, console, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, setInterval: () => 0, clearInterval() {},
    location: { search: '', pathname: '/' }, document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => ({}), head: { appendChild() {} }, createElement: () => ({ style: {} }) }, setTimeout: () => ({}), clearTimeout: () => {},
    casoraKickAll: () => {}, casoraLocale: () => locale };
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
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' } } };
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
  hass.set(two);
  const now = T0 + MIN;
  const numbers = (html) => ['KL1100', 'KL2000'].filter((n) => html.includes('>' + n + '<'));
  // Both flights stay live and airborne in the feed.
  const at = (dt) => { hass.set(two.map((f) => ({ ...f }))); return drawAt(S, hass, now + dt); };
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
  hass.set([f]);
  const now = T0 + MIN;
  const lines = text(drawAt(S, hass, now));
  // Independent literals for the values of this flight at 09:01 UTC (AMS = UTC+1, LIS = UTC+0, house in Amsterdam).
  for (const v of ['KL1234', 'Testair · Boeing 737-800', 'Abflug', 'Amsterdam AMS', 'Ankunft', 'Lisbon LIS', 'Landet in 2 Std. 34 Min.', '0:49 von 3:23', 'Kurs über Grund', '187°']) {
    assert.ok(lines.includes(v), 'the text column shows: ' + v + ' in ' + JSON.stringify(lines));
  }
  // And the same strings the popup model hands to the popup, whatever they are (the two never disagree).
  const m = JSON.parse(JSON.stringify(F.model(hass, f, now)));
  const popupValues = [m.title, m.sub, m.dep.label, m.dep.place, m.dep.line, m.arr.label, m.arr.place, m.arr.line, m.progress.text,
    ...m.motion.flatMap((r) => [r.label, r.value])].filter(Boolean);
  for (const v of popupValues) assert.ok(lines.includes(v), 'the popup\'s value is in the column: ' + v);
  assert.ok(popupValues.length >= 13, 'the popup shows all of them');
  assert.equal(m.arr.landing, 'landet in 2 Std. 34 Min.', 'the model keeps lowercase; the column shows the landing line with a capital');
}

// ── The clock is Upstream's own head (S.head, no title): the same frame the other data screensavers draw ──
{
  const { S } = page(); const hass = house();
  hass.set([fl('h1')]);
  const now = T0 + MIN;
  const html = drawAt(S, hass, now);
  const head = S.head(S.context({ hass, now: new Date(now), vars: {}, sun: null, rooms: [], cals: [], events: [] }));
  assert.ok(head.startsWith('<div class="sv-head"><div class="cs-clock">'), 'Upstream\'s head with no title is the clock alone');
  assert.ok(html.includes(head), 'the Flights page carries that head, character for character');
  assert.ok(!html.includes('cs-sum'), 'no title beside the clock (as on Energy flow)');
  assert.ok(html.indexOf(head) < html.indexOf('<div class="fl-map">'), 'the head row comes first on the page');
  assert.ok(html.includes('<div class="fl-row">' + head), 'the clock opens the top row (at its left)');
  assert.ok(!/cs-time|cs-date|toLocale|Intl\./.test(read(LOCAL + '53b-flights-saver.js').replace(/\/\/.*$/gm, '')), 'the flights module copies no clock, time or date code');
  // The layout leaves room under the clock: the text column and the map start below the head in both orientations.
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.ok(/\.cs-sv \.fl \.sv-head\{[^}]*position:static/.test(css), 'the head is a flex item of the row, not placed on the page');
  assert.ok(!/justify-content:flex-end/.test(css), 'the clock stands at the left of the row');
  assert.ok(/\.cs-sv \.fl \.sv-head \.cs-clock:last-child\{[^}]*text-align:left/.test(css), 'time and date are left aligned (Upstream right-aligns a lone last clock)');
  assert.ok(/\.fl-light\{[^}]*--ink:/.test(css), 'a light page sets the ink the clock reads');
}

// ── One row at the top of the text column: the clock at the left, the photo at the right; the flight text under it (#728) ──
{
  const { S } = page(); const hass = house();
  hass.set([fl('q1', { aircraft_photo_small: 'https://photos.example.test/s/q.jpg' })]);
  const html = drawAt(S, hass, T0 + MIN);
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const page0 = html.replace(/<style>[\s\S]*?<\/style>/, '');
  const row = page0.match(/<div class="fl-row">([\s\S]*?)<\/div><div class="fl-map">/)[1];
  assert.ok(row.startsWith('<div class="sv-head">') && row.indexOf('data-casora-photo') > row.indexOf('</div></div>'), 'row: the clock first, the photo second');
  assert.ok(page0.indexOf('data-casora-photo') < page0.indexOf('class="fl-no"') && !page0.slice(page0.indexOf('class="fl-txt"')).includes('data-casora-photo'), 'the photo is not in the flight text column');
  const rowRule = css.match(/\.fl-row\{([^}]*)\}/)[1];
  assert.ok(/display:flex/.test(rowRule) && /justify-content:space-between/.test(rowRule), 'the row is a flex row with the photo pushed to the right');
  const rule = css.match(/\.fl-row \[data-casora-photo\]\{([^}]*)\}/)[1];
  assert.ok(/margin-left:auto/.test(rule) && /min-width:0/.test(rule) && /flex:0 1 auto/.test(rule), 'the photo is right aligned and shrinks before the row overflows');
  assert.ok(/height:auto/.test(rule) && /cqmin/.test(rule), 'its size follows the clock block (container units)');
  assert.ok(!/flex:\s*1 1 0/.test(css) && !/height:100%!important|aspect-ratio:auto/.test(css), 'the old photo-fills-the-height rule is gone');
  assert.ok(/object-fit:\s*contain/.test(html) && !/object-fit:\s*cover/.test(html), 'the photo is never cropped');
  const none = drawAt(page().S, (() => { const h = house(); h.set([fl('q2')]); return h; })(), T0 + MIN).replace(/<style>[\s\S]*?<\/style>/, '');
  assert.ok(/<div class="fl-row"><div class="sv-head">[\s\S]*?<\/div><\/div><\/div><div class="fl-map">/.test(none) && !none.includes('data-casora-photo'), 'no photo: the row holds the clock only');
}

// ── The page wanders against burn-in through Upstream's own wrapper (.cs-in), the background stands still (#728) ──
{
  const { S } = page(); const hass = house();
  hass.set([fl('w1')]);
  const html = drawAt(S, hass, T0 + MIN);
  const body = html.replace(/<style>[\s\S]*?<\/style>/, '');
  assert.ok(/<div class="cs-in"><div class="fl /.test(body), 'the page sits in Upstream\'s content wrapper');
  assert.ok(body.indexOf('cs-bg') > -1 && body.indexOf('cs-bg') < body.indexOf('class="cs-in"'), 'the page colour stands outside the wrapper, so the edges stay covered while it wanders');
  assert.ok(body.indexOf('class="cs-in"') < body.indexOf('<div class="sv-head">') && body.indexOf('<div class="sv-head">') < body.indexOf('<div class="fl-map">'), 'the clock and the map wander together');
  assert.ok(!/--cs-d[xy]|translate\(|(^|[^-])transform\s*:/.test(read(LOCAL + '53b-flights-saver.js')), 'no own wander code in the flights module');
  // Through S.mount: one write, the offset set on the page element, off when the Studio switch is off.
  const mount = (vars, at) => {
    const writes = []; const props = {};
    const host = { isConnected: true, getRootNode: () => ({}), set innerHTML(v) { writes.push(v); }, get firstElementChild() { return writes.length ? { style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } } } : null; } };
    const live = S.mount(host, 'fluege', { drift: () => S.wanders(vars), every: 5000, context: () => ({ hass, now: new Date(at()), vars, sun: null, rooms: [], cals: [], events: [] }) });
    return { writes, props, live };
  };
  let t = T0 + MIN - 30000; // inside one minute: the text moves on with the minute, a drift step alone writes nothing
  const a = mount({}, () => t);
  const first = a.props['--cs-dx'];
  t += 20000; a.live.update();
  assert.equal(a.writes.length, 1, 'a drift step writes no new page (the map element stays)');
  assert.ok(first !== undefined && a.props['--cs-dx'] !== undefined && a.props['--cs-dx'] !== first, 'the content moved to a new offset');
  a.live.destroy();
  const b = mount({ casora_screensaver_wander: false }, () => t);
  assert.equal(b.props['--cs-dx'], undefined, 'casora_screensaver_wander=false: the page stands still');
  b.live.destroy();
}

// ── The direction value is labeled Kurs über Grund / Track / Grondkoers, in every language ──
{
  const LABEL = { de: 'Kurs über Grund', en: 'Track', es: 'Rumbo sobre el suelo', fr: 'Route sol', it: 'Rotta al suolo', nl: 'Grondkoers',
    pl: 'Droga nad ziemią', pt: 'Rumo sobre o solo', nb: 'Retning over grunnen' };
  for (const [lang, label] of Object.entries(LABEL)) {
    const { S, F } = page(lang === 'de' ? null : translator(lang)); const hass = house();
    hass.set([fl('c1')]);
    const lines = text(drawAt(S, hass, T0 + MIN));
    assert.ok(lines.includes(label), lang + ': the direction label is ' + label + ' in ' + JSON.stringify(lines));
    assert.ok(lines.includes('187°'), lang + ': the track value follows');
  }
}

// ── The landing line starts with a capital in every language, translated first (the tile's line 1 stays lowercase) ──
{
  const LINE = { de: 'Landet in 2 Std. 34 Min.', en: 'Lands in 2 h 34 min', nl: 'Landt over 2 u 34 min' };
  for (const [lang, want] of Object.entries(LINE)) {
    const { S, F } = page(lang === 'de' ? null : translator(lang)); const hass = house();
    hass.set([fl('d1')]);
    const lines = text(drawAt(S, hass, T0 + MIN));
    assert.ok(lines.includes(want), lang + ': the landing line is ' + want + ' in ' + JSON.stringify(lines));
  }
}

// ── The phrase table is not loaded yet: casoraTr hands the German back, and the saver leaves it lowercase for the DOM pass ──
{
  const { S, F } = page((x) => x, 'nl-NL'); const hass = house();
  hass.set([fl('d2')]);
  const lines = text(drawAt(S, hass, T0 + MIN));
  assert.ok(lines.includes('landet in 2 Std. 34 Min.'), 'untranslated: the landing line stays lowercase German in ' + JSON.stringify(lines));
}

// ── The map area holds the route map of the flight of this turn; plain when no map can be tried ──
{
  const { box, S, F } = page(); const hass = house();
  const two = [fl('m1', { flight_number: 'KL1100', time_estimated_arrival: sec('2026-12-01T11:30:00Z') }),
    fl('m2', { flight_number: 'KL2000', time_estimated_arrival: sec('2026-12-01T12:00:00Z') })];
  hass.set(two);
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
  hass.set([fl('r1')]);
  // The map module as the saver sees it: down after a failure until the saver asks for a fresh try.
  let down = false;
  box._casoraFlightsMap = { hostOf: () => null, usable: (who) => who === 'saver' && !down, reset: (who) => { if (who === 'saver') down = false; } };
  const now = T0 + MIN;
  assert.ok(drawAt(S, hass, now).includes('casora-flight-map'), 'the turn starts with the map');
  down = true;  // the map fails during the turn
  assert.ok(!drawAt(S, hass, now + 1000).includes('casora-flight-map'), 'the same turn stays plain');
  assert.ok(drawAt(S, hass, now + 5 * MIN).includes('casora-flight-map'), 'the next turn tries the map again');
}

// ── Text and markup are escaped; no photo, and a plain map area when no map can be tried ──
{
  const { box, S, F } = page(); const hass = house(); box.mapOk = false;
  hass.set([fl('d1', { flight_number: 'K<b>L', airline_short: 'A"B' })]);
  const html = drawAt(S, hass, T0 + MIN);
  assert.ok(!html.includes('<b>L') && html.includes('K&lt;b&gt;L'), 'the flight number is escaped');
  assert.ok(html.includes('A&quot;B'), 'the airline is escaped');
  assert.ok(/class="fl-map"/.test(html) && !/<img/.test(html), 'a plain map area and no picture');
}

// ── The aircraft photo is the right-hand part of the top row; without one nothing shows ──
{
  const { S, F } = page(); const hass = house();
  const SMALL = 'https://photos.example.test/s/2.jpg', MEDIUM = 'https://photos.example.test/m/2.jpg';
  hass.set([fl('e1', { aircraft_photo_small: SMALL, aircraft_photo_medium: MEDIUM })]);
  const html = drawAt(S, hass, T0 + MIN);
  const col = html.slice(html.indexOf('<div class="fl-row">'));
  assert.ok(/<\/div><\/div><div data-casora-photo/.test(col.slice(0, col.indexOf('fl-map'))), 'the photo follows the clock in the top row');
  assert.ok(col.includes('src="' + SMALL + '"') && col.includes('srcset="' + MEDIUM + '"'), 'small base, medium where there is room');
  assert.ok(col.includes('alt="Foto des Flugzeugs"'), 'label for screen readers');
  assert.ok(/\.cs-sv \.fl img\{[^}]*filter:none!important/.test(html), 'the screensaver\'s white-icon filter on images does not touch the photo');
  assert.ok(col.indexOf('<img') < col.indexOf('KL1234'), 'the photo sits above the flight number');
  // The whole aircraft shows: the band that shrinks first (portrait) shrinks the photo, it never crops it.
  assert.ok(/object-fit:\s*contain/.test(col.match(/<img [^>]*>/)[0]) && !/object-fit:\s*cover/.test(html), 'the photo is fitted (contain), not cropped (cover)');
  assert.ok(/<div data-casora-photo[^>]*border-radius:\s*12px[^>]*overflow:\s*hidden|<div data-casora-photo[^>]*overflow:\s*hidden[^>]*border-radius:\s*12px/.test(col), 'the saver\'s photo box rounds and clips the picture too');
  const { S: S2, F: F2 } = page(); const h2 = house();
  h2.set([fl('e2')]);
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
    hh.set([fl('e3', { aircraft_photo_small: SMALL })]);
    assert.ok(drawAt(q.S, hh, T0 + MIN).includes('alt="' + label.replace(/'/g, '&#39;') + '"'), lang + ': the photo label is ' + label);
  }
}

// ── A redraw with the same flight changes the text of the live saver page in place: the map in the page is not rebuilt ──
// The saver draws again whenever a text changes (the altitude moves with each position update). Replacing the page would
// disconnect HA's map, and it builds its engine anew. The kind keeps the live page: it changes the text there and answers the
// markup the saver wrote, so the saver writes nothing. Only the live saver page (a layer on the body) is touched: a draw for
// anything else (a preview) answers fresh markup and writes nothing.
const livePage = (box, opts = {}) => {
  const node = (html) => { const n = { html, hasAttribute: (a) => a === 'data-casora-photo' && /^<div data-casora-photo/.test(html), remove() { column.kids.splice(column.kids.indexOf(n), 1); },
    get nextSibling() { return column.kids[column.kids.indexOf(n) + 1] || null; } }; return n; };
  const column = { kids: [], writes: 0, set innerHTML(v) { column.writes++; column.kids = [node(v)]; }, get innerHTML() { return column.kids.map((k) => k.html).join(''); },
    get firstElementChild() { return column.kids[0] || null; }, insertAdjacentHTML(_, h) { column.kids.push(node(h)); } };
  const clock = { outerHTML: '' };
  const layer = { parentNode: opts.inBody === false ? {} : (box.document.body = box.document.body || {}) };
  if (opts.inBody !== false) layer.parentNode = box.document.body;
  const row = { photo: null, querySelector: (sel) => (sel === '[data-casora-photo]' && row.photo ? { remove() { row.photo = null; row.removed++; } } : null), insertAdjacentHTML(_, h) { row.photo = h; row.added++; }, added: 0, removed: 0 };
  const root = { getAttribute: (a) => (a === 'data-head' ? root.head : null), head: null, closest: (sel) => (sel === '[data-casora-window]' ? layer : null), querySelector: (sel) => (sel === '.fl-txt' ? column : sel === '.sv-head' ? clock : sel === '.fl-row' ? row : null) };
  const host = { isConnected: true, closest: (sel) => (sel === '.fl' ? root : null) };
  return { column, root, host, clock, row };
};
{
  const { box, S, F } = page(); const hass = house();
  const f = fl('p1');
  hass.set([f]);
  const live = livePage(box);
  let shownKey = null;
  box._casoraFlightsMap = { usable: () => true, reset() {}, hostOf: (key) => (key === shownKey ? live.host : null) };
  const first = drawAt(S, hass, T0 + MIN);
  shownKey = /data-key="([^"]+)"/.exec(first)[1];
  live.root.head = /data-head="([^"]*)"/.exec(first)[1].replace(/&amp;/g, '&');
  live.column.innerHTML = 'old'; live.column.writes = 0;
  hass.set([{ ...f, latitude: f.latitude + 0.1, altitude: 31000 }]);
  const next = drawAt(S, hass, T0 + MIN);
  assert.equal(next, first, 'the same page is answered: the saver writes nothing and the map stays');
  assert.ok(/9\.449\sm/.test(live.column.innerHTML), 'the column on the screen carries the new altitude (31000 ft): ' + live.column.innerHTML.slice(-300));
  assert.ok(!live.column.innerHTML.includes('class="fl-txt"'), 'only the column\'s content');
  // The live page keeps its markup, so the clock in it moves on its own: a new minute writes the head again, a same minute does not.
  assert.equal(live.clock.outerHTML, '', 'the same minute: the head on the screen is not written again');
  assert.equal(drawAt(S, hass, T0 + 2 * MIN), first, 'a later minute: still the same page answered');
  assert.ok(live.clock.outerHTML.includes('10:02'), 'the clock on the screen moved to the new minute: ' + live.clock.outerHTML);
  // A dark flip (the head and the map's mode change) draws the whole page, and the column in it is current.
  hass.themes = { darkMode: true };
  hass.set([{ ...f, latitude: f.latitude + 0.2, altitude: 20000 }]);
  const dark = drawAt(S, hass, T0 + MIN);
  assert.notEqual(dark, first, 'another colour: the page is drawn whole');
  assert.ok(dark.includes('fl-dark') && /6\.096\sm/.test(dark), 'and its column is the current one');
  hass.themes = undefined;
  // A night page is dark through the head and the column alike.
  const night = drawAt(S, hass, T0 + MIN, { sun: { rise: T0 + 5 * 3600000, set: T0 - 3600000 } });
  assert.ok(night.includes('fl-dark'), 'a night page is dark');
}

// ── A preview (or any caller that is not the live saver page) never touches the live page and never takes its place ──
{
  const { box, S, F } = page(); const hass = house();
  const f = fl('q1');
  hass.set([f]);
  const live = livePage(box, { inBody: false });   // a map in a box that is no layer on the body: a preview
  let shownKey = null;
  box._casoraFlightsMap = { usable: () => true, reset() {}, hostOf: (key) => (key === shownKey ? live.host : null) };
  const first = drawAt(S, hass, T0 + MIN);
  shownKey = /data-key="([^"]+)"/.exec(first)[1];
  live.root.head = /data-head="([^"]*)"/.exec(first)[1].replace(/&amp;/g, '&');
  hass.set([{ ...f, latitude: f.latitude + 0.1, altitude: 31000 }]);
  const next = drawAt(S, hass, T0 + MIN);
  assert.notEqual(next, first, 'fresh markup for a caller that is not the live page');
  assert.ok(/9\.449\sm/.test(next), 'with the current altitude');
  assert.equal(live.column.writes, 0, 'nothing is written into the box');
}

// ── The photo is not written again while its markup is the same; a changed one replaces it ──
{
  const { box, S, F } = page(); const hass = house();
  const f = fl('r2', { aircraft_photo_small: 'https://photos.example.test/s/9.jpg' });
  hass.set([f]);
  const live = livePage(box);
  let shownKey = null;
  box._casoraFlightsMap = { usable: () => true, reset() {}, hostOf: (key) => (key === shownKey ? live.host : null) };
  const first = drawAt(S, hass, T0 + MIN);
  shownKey = /data-key="([^"]+)"/.exec(first)[1];
  live.root.head = /data-head="([^"]*)"/.exec(first)[1].replace(/&amp;/g, '&');
  live.row.photo = first.match(/<div data-casora-photo[\s\S]*?<\/picture><\/div>/)[0];
  live.column.innerHTML = 'old text'; live.column.writes = 0;
  hass.set([{ ...f, latitude: f.latitude + 0.1, altitude: 31000 }]);
  assert.equal(drawAt(S, hass, T0 + MIN), first);
  assert.equal(live.row.added + live.row.removed, 0, 'the photo element stays');
  assert.ok(/9\.449\sm/.test(live.column.innerHTML) && !live.column.innerHTML.includes('old text') && !live.column.innerHTML.includes('data-casora-photo'), 'the text column is the new one and holds no photo');
}

console.log('flights_saver: ok');
