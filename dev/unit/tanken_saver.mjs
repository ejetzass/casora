// @deckt: custom_components/casora/scripts/local/46a-tanken-saver.js#tanken
// The Tanken screensaver (46a-tanken-saver.js), through the screensaver's public interface only (S.has, S.html, S.sample,
// S.pool): a fake hass with a Home fuel type goes in; whether the kind has something to show and the markup come out.
//   node dev/unit/tanken_saver.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadCalendars } from './lib/calendars_block.mjs';

const read = (p) => fs.readFileSync(new URL('../../custom_components/casora/scripts/local/' + p, import.meta.url), 'utf8');
const win = { casoraEsc: (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), matchMedia: () => ({ matches: false }), casoraLocale: () => 'de-DE', _casoraUI: { tokens: {} }, addEventListener() {}, removeEventListener() {} };
const box = { window: win, console, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, setInterval: () => 0, clearInterval() {}, setTimeout, location: { search: '', pathname: '/' },
  document: { querySelector: () => null, createElement: () => ({}), addEventListener() {} }, MutationObserver: class { observe() {} disconnect() {} }, addEventListener() {}, removeEventListener() {} };
vm.createContext(box);
loadCalendars(win);
// The shared live map element's public part (12a-live-map.js), faked: off until the street map block below.
const resets = [];
let usable = false, failed = false;
win._casoraLiveMap = { TAG: 'casora-live-map', usable: (u) => usable && !failed && u === 'saver', reset: (u) => { resets.push(u); failed = false; }, painters: {} };
// The Display zone helpers (casora-time.js): the dashboard core loads them before any local module. Skipped on a
// Stable that has no casora-time.js yet.
const TIME = new URL('../../custom_components/casora/scripts/casora-time.js', import.meta.url);
if (fs.existsSync(TIME)) new Function('window', 'document', fs.readFileSync(TIME, 'utf8'))(win, { querySelector: () => null });
for (const f of ['12-tanken.js', '12-tanken-zuhause.js', '46-screensaver.js', '46a-tanken-saver.js']) vm.runInContext(read(f), box);
const S = win._casoraSaver;

const day = new Date('2026-11-10T13:05:00'), night = new Date('2026-11-10T23:30:00');
const st = (n, p, o, d, x, y) => ({ n, b: '', p, o, d, x, y });
// Seven stations: one closed (the cheapest price of all), two open ones with the same price (the nearer comes first).
const STATIONS = [st('Nordweg', 1.789, true, 2.4, 0.5, 2.1), st('Ringstrasse', 1.739, true, 3.1, -2.2, 2.0), st('Marktplatz', 1.739, true, 1.2, 1.1, -0.6),
  st('Zu Weg', 1.599, false, 0.8, -0.4, -0.5), st('Bahnhof', 1.829, true, 4.0, 3.0, 1.0), st('Lindenallee', 1.759, true, 1.9, -1.4, -1.4), st('Mühlweg', 1.849, true, 4.4, 2.0, -3.4)];
const sensor = (stations, state) => ({ entity_id: 'sensor.casora_tanken_zuhause_e10', state: state == null ? '1.739' : state,
  attributes: { fuel: 'e10', source: 'tankerkoenig', radius_km: 5, origin: 'home', center: [52.5, 13.4], stations } });
const hassOf = (s) => ({ states: s ? { 'sensor.casora_tanken_zuhause_e10': s } : {} });
const ctxOf = (hass, now = day, extra = {}) => S.context({ hass, now, vars: {}, sun: null, rooms: [], cals: [], events: [], ...extra });
const rows = (html) => [...html.matchAll(/class="tk-r[ "][^>]*>(.*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'));
const pins = (svg) => (svg.match(/class="ct-pin"/g) || []).length;

// A Home fuel type with prices: the frame, the map and five open stations by price, then distance, with 2 decimals.
const hass = hassOf(sensor(STATIONS));
assert.equal(S.has('tanken', { hass, now: +day }), true, 'prices: the kind has something to show');
const html = S.html('tanken', ctxOf(hass));
assert.ok(html.includes('data-kind="tanken"'), 'wrapped like the other kinds');
assert.ok(html.includes('<div class="sv-head">') && html.includes('Tanken') && html.includes('13:05'), 'the standard frame: title and clock');
assert.ok(html.includes('Super E10') && html.includes('ab 1,74 €'), 'the headline: fuel name and the cheapest price');
assert.deepEqual(rows(html).map((r) => r.split('|').filter(Boolean)), [
  ['Marktplatz', '1,2 km', '1,74 €'], ['Ringstrasse', '3,1 km', '1,74 €'], ['Lindenallee', '1,9 km', '1,76 €'], ['Nordweg', '2,4 km', '1,79 €'], ['Bahnhof', '4,0 km', '1,83 €'],
], 'five open stations: by price, then distance, 2 decimals');
assert.ok(!html.includes('Zu Weg') && !html.includes('Mühlweg'), 'closed station and the sixth open one are absent from the list');
assert.ok(html.includes('class="ct-map"'), 'the map is the Tanken view\'s');
assert.equal((html.match(/class="ct-dot"/g) || []).length, 12, 'a dot for each open station on both maps (6 open, one map per layout), none for the closed one');
// Both maps show Upstream's four price labels; the rows are five in landscape, three in portrait.
const maps = html.split('<div class="ct-mapbox"').slice(1);
assert.deepEqual(maps.map(pins).sort(), [4, 4], 'both maps label 4 stations (the map\'s default)');
assert.ok(/@container \(max-aspect-ratio:\s*1\/1\)/.test(html) && html.includes('nth-child(n+4)'), 'portrait: the layout stacks and shows three rows');
assert.ok(html.includes('tk-r tk-best'), 'the cheapest row is marked');

// Price labels go to the four cheapest spots. Two stations at one spot share one label; the fifth spot gets its dot only.
const at = (n, p, d, x, y) => st(n, p, true, d, x, y);
const crowd = hassOf(sensor([at('A', 1.70, 1, 1, 1), at('B', 1.71, 1.1, 1, 1), at('C', 1.72, 2, -2, 1), at('D', 1.73, 3, -1, -2), at('E', 1.74, 4, 2, -2), at('F', 1.75, 5, 0, 2.5)]));
const crowdMaps = S.html('tanken', ctxOf(crowd)).split('<div class="ct-mapbox"').slice(1);
const landscape = crowdMaps[0];
assert.equal(pins(landscape), 4, 'four labels: the four cheapest spots (A and B share one)');
assert.ok(!/>1,75</.test(landscape), 'the fifth spot (1,75 euro) has a dot but no label');
assert.ok(/>1,70</.test(landscape), 'the cheapest spot is labelled');

// The 5 rows fit the body: rows share the height (min-height 0), the list is not centered so an overflow cannot climb into the head.
assert.ok(/\.tk-r\{[^}]*flex:1 1 0[^}]*min-height:0/.test(html), 'rows are sized to the space');
assert.ok(!/\.tk-list\{[^}]*justify-content:center/.test(html), 'the list is not centered');
// The plain map is Upstream's square (aspect-ratio 1/1, full width): it takes the box height as its limit and sits centered, so the whole square shows.
assert.ok(/\.tk-m5\{[^}]*display:flex[^}]*justify-content:center/.test(html) && /\.tk-m3\{display:flex;justify-content:center\}/.test(html), 'the plain map areas center their square');
assert.ok(/\.tk-m5 \.ct-mapbox,\.tk-m3 \.ct-mapbox\{[^}]*height:100%[^}]*max-width:100%/.test(html), 'the square takes the box height as its limit');

// Light by day, dark at night; a dark theme is dark by day too.
const ground = (h) => (h.match(/class="tk-ground (tk-\w+)"/) || [])[1];
assert.equal(ground(html), 'tk-light', 'by day: light');
assert.equal(ground(S.html('tanken', ctxOf(hass, night))), 'tk-dark', 'at night: dark');
assert.equal(ground(S.html('tanken', ctxOf({ ...hass, themes: { darkMode: true } }))), 'tk-dark', 'dark theme: dark');

// No price: nothing to show, skipped in the mix, the sky when picked alone.
for (const [why, h] of [['no Fuel price source', hassOf(null)], ['unavailable', hassOf(sensor([], 'unavailable'))], ['every station closed', hassOf(sensor(STATIONS.map((s) => ({ ...s, o: false })), 'unknown'))],
  ['no price source set', hassOf({ ...sensor(STATIONS), attributes: { fuel: 'e10', source: null, stations: [] } })]]) {
  assert.equal(S.has('tanken', { hass: h, now: +day }), false, why + ': nothing to show');
  assert.deepEqual([...S.pool({ casora_screensaver_mix: ['tanken', 'wort'] }, (id) => S.has(id, { hass: h, now: +day }))], ['wort'], why + ': left out of the mix');
  assert.ok(S.html('tanken', ctxOf(h)).includes('cs-himmel'), why + ': picked alone, the usual fallback');
}

// Studio: listed with label, icon and needs-line, offered with a Home fuel type, and the preview draws sample stations without prices.
const k = S.KINDS.find((x) => x.id === 'tanken');
assert.deepEqual([k.label, k.icon, k.needs], ['Fuel prices', 'mdi:gas-station', 'Only with fuel prices'], 'label, icon and needs-line');
assert.equal(k.onlyIf, undefined, 'pickable like any other screensaver: no onlyIf');
assert.equal(S.offered(hassOf(null)).some((x) => x.id === 'tanken'), true, 'offered without prices too (the sky covers it)');
assert.notEqual(k.tone, '#00C3D0', 'not the Hemma heritage tone (design rules, section 5)');
assert.equal(k.tone, '#4E9E95', 'the Fuel prices tile\'s tone');
const empty = S.sample(ctxOf(hassOf(null)));
const preview = S.html('tanken', empty);
assert.equal(rows(preview).length, 5, 'the preview draws five sample stations');
assert.ok(preview.includes('class="ct-map"') && preview.includes('Super E10'), 'and the map');
assert.ok(S.html('tanken', S.sample(ctxOf(hass))).includes('Marktplatz'), 'a house with prices previews its own stations');

// Two or three Home fuel types: one per turn (a five-minute slot) in the order E5, E10, Diesel, the others in one small line.
const fuelSensor = (f, price, stations) => ({ entity_id: 'sensor.casora_tanken_zuhause_' + f, state: String(price),
  attributes: { fuel: f, source: 'tankerkoenig', radius_km: 5, origin: 'home', center: [52.5, 13.4], stations: stations || [st('Nordweg', price, true, 2.4, 0.5, 2.1), st('Marktplatz', price + 0.05, true, 1.2, 1.1, -0.6)] } });
const three = { states: { 'sensor.casora_tanken_zuhause_diesel': fuelSensor('diesel', 1.659), 'sensor.casora_tanken_zuhause_e5': fuelSensor('e5', 1.799), 'sensor.casora_tanken_zuhause_e10': fuelSensor('e10', 1.739) } };
const slotAt = (n) => new Date(n * 300000 + 60000); // five-minute slot number n
const turn = (h, n) => S.html('tanken', ctxOf(h, slotAt(n)));
const headline = (h) => (h.match(/Super E5|Super E10|Diesel/) || [])[0];
const small = (h) => ((h.match(/<div class="tk-others">(.*?)<\/div>/) || [])[1] || '').replace(/<[^>]+>/g, '');
const order = ['Super E5', 'Super E10', 'Diesel'];
const base = 300000; // slot number divisible by 3 and 2: the turn starts at E5
assert.deepEqual([0, 1, 2, 3].map((n) => headline(turn(three, base + n))), ['Super E5', 'Super E10', 'Diesel', 'Super E5'], 'the turns go E5, E10, Diesel and then start again');
assert.equal(small(turn(three, base)), 'Super E10 ab 1,74 € · Diesel ab 1,66 €', 'the small line: the other fuel types with their cheapest price, in order');
assert.equal(small(turn(three, base + 1)), 'Super E5 ab 1,80 € · Diesel ab 1,66 €', 'the turn on E10 names E5 and Diesel');
assert.equal(small(html), '', 'one fuel type: no small line');
// A fuel type with no price drops out of the turns and of the small line.
const noDiesel = { states: { ...three.states, 'sensor.casora_tanken_zuhause_diesel': fuelSensor('diesel', 1.659, []) } };
assert.deepEqual([0, 1, 2, 3].map((n) => headline(turn(noDiesel, base + n))), ['Super E5', 'Super E10', 'Super E5', 'Super E10'], 'no price: left out of the turns');
assert.equal(small(turn(noDiesel, base)), 'Super E10 ab 1,74 €', 'and out of the small line');
const onlyE5 = { states: { ...noDiesel.states, 'sensor.casora_tanken_zuhause_e10': fuelSensor('e10', 1.739, []) } };
assert.equal(S.has('tanken', { hass: onlyE5, now: +day }), true, 'the one priced fuel type gives the kind something to show');
assert.equal(small(turn(onlyE5, base + 1)), '', 'one priced fuel type left: no small line');
assert.equal(headline(turn(onlyE5, base + 1)), 'Super E5', 'and it shows every turn');
// The preview shows the small line too.
assert.ok(small(S.html('tanken', S.sample(ctxOf(hassOf(null))))) !== '', 'the preview has a second fuel type');

// A Connected car counts while its Tanken sensor says its prices are around home (origin home); a car away adds nothing.
const carSensor = (name, f, price, origin, stations) => ({ entity_id: 'sensor.casora_tanken_' + name + '_' + f, state: String(price),
  attributes: { car_device_id: 'dev_' + name, car_name: name, fuel: f, source: 'tankerkoenig', radius_km: 5, origin,
    stations: stations || [st('Carweg', price, true, 2.0, 0.5, 1.1), st('Carplatz', price + 0.05, true, 1.0, -1.1, 0.6)] } });
const withCar = (c, base = {}) => ({ states: { ...base, [c.entity_id]: c } });
const homeDE5 = { 'sensor.casora_tanken_zuhause_diesel': fuelSensor('diesel', 1.659), 'sensor.casora_tanken_zuhause_e5': fuelSensor('e5', 1.799) };
const onlyCar = withCar(carSensor('wagen', 'diesel', 1.659, 'home'));
assert.equal(S.has('tanken', { hass: onlyCar, now: +day }), true, 'a car at home alone gives the kind something to show');
assert.equal(headline(turn(onlyCar, base)), 'Diesel', 'the car\'s fuel type is the headline');
assert.ok(turn(onlyCar, base).includes('Carweg'), 'with the car\'s stations');
// Home fuel types and a car: the car adds its type, and the turns keep the order E5, E10, Diesel.
const homeE5car = withCar(carSensor('wagen', 'e10', 1.739, 'home'), homeDE5);
assert.deepEqual([0, 1, 2, 3].map((n) => headline(turn(homeE5car, base + n))), ['Super E5', 'Super E10', 'Diesel', 'Super E5'], 'car type joins the turns in order E5, E10, Diesel');
// The car away adds nothing; alone, the kind is skipped.
const awayCar = withCar(carSensor('wagen', 'e10', 1.739, 'car'), homeDE5);
assert.deepEqual([0, 1, 2].map((n) => headline(turn(awayCar, base + n))), ['Super E5', 'Diesel', 'Super E5'], 'a car away adds no fuel type');
const awayAlone = withCar(carSensor('wagen', 'diesel', 1.659, 'car'));
assert.equal(S.has('tanken', { hass: awayAlone, now: +day }), false, 'the only source drives away: nothing to show');
assert.deepEqual([...S.pool({ casora_screensaver_mix: ['tanken', 'wort'] }, (id) => S.has(id, { hass: awayAlone, now: +day }))], ['wort'], 'skipped in the mix');
assert.ok(S.html('tanken', ctxOf(awayAlone)).includes('cs-himmel'), 'picked alone: the usual fallback');
// A Home fuel type and a car of the same fuel type: the type once, with the Home fuel type's prices.
const same = withCar(carSensor('wagen', 'e10', 1.500, 'home'), { 'sensor.casora_tanken_zuhause_e10': fuelSensor('e10', 1.739) });
assert.deepEqual([0, 1].map((n) => headline(turn(same, base + n))), ['Super E10', 'Super E10'], 'the same fuel type shows once');
assert.ok(turn(same, base).includes('ab 1,74 €') && !turn(same, base).includes('Carweg'), 'with the Home fuel type\'s prices');
// Two cars of one fuel type at home: the type once.
const twoCars = withCar(carSensor('zweit', 'diesel', 1.700, 'home'), onlyCar.states);
assert.deepEqual([0, 1].map((n) => headline(turn(twoCars, base + n))), ['Diesel', 'Diesel'], 'two cars of one type: once');

// The street map under the stations (#783): with a usable live map the markup holds the kept <casora-live-map> in the map area
// (and no drawn map); without one, today's plain station drawing. A new turn resets the saver's map failure.
usable = true;
const live = S.html('tanken', ctxOf(hass));
assert.ok(/<casora-live-map [^>]*data-keep="tanken"[^>]*data-user="saver"/.test(live), 'a usable map: the kept live map element is in the markup');
assert.ok(!live.includes('class="ct-map"') && rows(live).length === 5, 'the plain drawing is gone, the list stays');
assert.equal((live.match(/<casora-live-map /g) || []).length, 1, 'one element for both layouts');
assert.ok(live.includes('data-theme="light"') && S.html('tanken', ctxOf(hass, night)).includes('data-theme="dark"'), 'light by day, dark at night');
// The kept node needs the same tags around it in every markup of the kind (fuel type, price and clock change; the structure does not).
const upTo = (h) => h.slice(0, h.indexOf('<casora-live-map')).replace(/<style>.*?<\/style>/, '').replace(/<(\w+)[^>]*>/g, '<$1>').replace(/>[^<]+</g, '><');
assert.equal(upTo(live), upTo(turn(three, base)), 'same ancestors with one fuel type or with a small line');
assert.equal(upTo(live), upTo(S.html('tanken', ctxOf(hassOf(sensor(STATIONS, '1.9')), night))), 'and at another price and hour');
usable = false;
const plainAgain = S.html('tanken', ctxOf(hass));
assert.ok(plainAgain.includes('class="ct-map"') && !plainAgain.includes('casora-live-map'), 'no usable map: the plain station drawing as before');
usable = true;
resets.length = 0;
S.html('tanken', ctxOf(hass, slotAt(900)));
S.html('tanken', ctxOf(hass, slotAt(900)));
assert.deepEqual(resets, ['saver'], 'a new turn resets the saver failure once, not at every redraw');
S.html('tanken', ctxOf(hass, slotAt(901)));
assert.deepEqual(resets, ['saver', 'saver'], 'the next turn again');
// The reset comes before the map is asked for: a failed map is tried again in the very update that starts the turn.
failed = true;
assert.ok(S.html('tanken', ctxOf(hass, slotAt(902))).includes('<casora-live-map '), 'a new turn: reset, then the map in the same update');
assert.ok(!S.html('tanken', ctxOf(hass, slotAt(902))).includes('class="ct-map"'), 'still the map within the turn');
failed = true;
assert.ok(S.html('tanken', ctxOf(hass, slotAt(902))).includes('class="ct-map"'), 'a failure inside a turn stays plain until the next turn');
failed = false;
// The element asks for its painter by name (the painter reads the latest turn).
assert.ok(live.includes('data-painter="tanken"') && typeof win._casoraLiveMap.painters.tanken === 'function', 'the kind registers its painter');

// The preview's example stations sit around home (#784): zone.home gives the center; without it the preview stays plain.
const withHome = (h) => ({ ...h, states: { ...h.states, 'zone.home': { entity_id: 'zone.home', state: 'zoning', attributes: { latitude: 48.2, longitude: 11.6 } } } });
usable = true;
const homePrev = S.sample(ctxOf(withHome(hassOf(null))));
const homeSensor = homePrev.hass.states['sensor.casora_tanken_zuhause_e10'];
assert.deepEqual([...homeSensor.attributes.center], [48.2, 11.6], 'preview with zone.home: the example is centered on home');
assert.ok(homeSensor.attributes.stations.every((x) => typeof x.x === 'number' && typeof x.y === 'number'), 'the example stations keep their offsets around that center');
const homeHtml = S.html('tanken', homePrev);
assert.ok(/<casora-live-map [^>]*data-keep="tanken"/.test(homeHtml) && !homeHtml.includes('class="ct-map"'), 'a preview with a usable map holds the kept map element');
usable = false;
assert.ok(S.html('tanken', S.sample(ctxOf(withHome(hassOf(null))))).includes('class="ct-map"'), 'a preview without a usable map: the plain drawing');
usable = true;
const noHome = S.sample(ctxOf(hassOf(null))).hass.states['sensor.casora_tanken_zuhause_e10'];
assert.equal(noHome.attributes.center, undefined, 'no zone.home: no center');
assert.ok(S.html('tanken', S.sample(ctxOf(hassOf(null)))).includes('class="ct-map"'), 'no zone.home: the plain preview even with a usable map');

// The source decides the decimals (#876). Stand-ins for the House's shared parts, which theme-tanken alone does not have: the
// Fuel prices tile's source-aware K.price (3 decimals for 'fuel_prices', else 2) and its map, which formats its labels with data.fmt.
const shared = win._casoraTank, realPrice = shared.price, realMap = shared.map;
shared.price = (p, source) => {
  const digits = source === 'fuel_prices' ? 3 : 2;
  return Number(p).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
let mapFmt = null;
usable = false; // the drawn map takes data.fmt; the live map is painted by the browser
shared.map = (data, ...rest) => { mapFmt = data.fmt; return realMap(data, ...rest); };
const fromSource = (sensor, source) => ({ ...sensor, attributes: { ...sensor.attributes, source } });
const withSource = (e10Source, dieselSource = 'tankerkoenig') => ({ states: {
  'sensor.casora_tanken_zuhause_e10': fromSource(sensor(STATIONS), e10Source),
  'sensor.casora_tanken_zuhause_diesel': fromSource(fuelSensor('diesel', 1.659), dieselSource) } });
const fuelPricesHtml = S.html('tanken', ctxOf(withSource('fuel_prices'), slotAt(base)));
assert.ok(fuelPricesHtml.includes('ab 1,739 €'), 'Fuel prices: the headline has 3 decimals');
assert.deepEqual(rows(fuelPricesHtml).map((r) => r.split('|').filter(Boolean)[2]), ['1,739 €', '1,739 €', '1,759 €', '1,789 €', '1,829 €'], 'Fuel prices: every row price has 3 decimals');
assert.equal(small(fuelPricesHtml), 'Diesel ab 1,66 €', 'the small line uses the other fuel type\'s own source (Tankerkoenig: 2 decimals)');
assert.equal(mapFmt(1.739), '1,739', 'Fuel prices: the map labels have 3 decimals');
const tankerkoenigHtml = S.html('tanken', ctxOf(withSource('tankerkoenig'), slotAt(base)));
assert.ok(tankerkoenigHtml.includes('ab 1,74 €') && rows(tankerkoenigHtml)[0].includes('1,74 €'), 'Tankerkoenig: 2 decimals');
assert.equal(mapFmt(1.739), '1,74', 'Tankerkoenig: the map labels have 2 decimals');
// The small line of a Fuel prices type behind a Tankerkoenig headline: its own source, 3 decimals.
assert.equal(small(S.html('tanken', ctxOf(withSource('tankerkoenig', 'fuel_prices'), slotAt(base)))), 'Diesel ab 1,659 €', 'the small line: a Fuel prices type has 3 decimals');
shared.price = realPrice;
shared.map = realMap;

console.log('tanken_saver: ok');
