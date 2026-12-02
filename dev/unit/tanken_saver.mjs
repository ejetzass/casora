// @deckt: custom_components/casora/scripts/local/46a-tanken-saver.js#tanken
// The Tanken screensaver (46a-tanken-saver.js), through the screensaver's public interface only (S.has, S.html, S.sample,
// S.pool): a fake hass with a Home fuel type goes in; whether the kind has something to show and the markup come out.
//   node dev/unit/tanken_saver.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadCalendars } from './lib/calendars_block.mjs';

const read = (p) => fs.readFileSync(new URL('../../custom_components/casora/scripts/local/' + p, import.meta.url), 'utf8');
const win = { matchMedia: () => ({ matches: false }), casoraLocale: () => 'de-DE', _casoraUI: { tokens: {} }, addEventListener() {}, removeEventListener() {} };
const box = { window: win, console, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, setInterval: () => 0, clearInterval() {}, setTimeout, location: { search: '', pathname: '/' },
  document: { querySelector: () => null, createElement: () => ({}), addEventListener() {} }, MutationObserver: class { observe() {} disconnect() {} }, addEventListener() {}, removeEventListener() {} };
vm.createContext(box);
loadCalendars(win);
for (const f of ['12-tanken.js', '12-tanken-zuhause.js', '46-screensaver.js', '46a-tanken-saver.js']) vm.runInContext(read(f), box);
const S = win._casoraSaver;

const day = new Date('2026-11-10T13:05:00'), night = new Date('2026-11-10T23:30:00');
const st = (n, p, o, d, x, y) => ({ n, b: '', p, o, d, x, y });
// Seven stations: one closed (the cheapest price of all), two open ones with the same price (the nearer comes first).
const STATIONS = [st('Nordweg', 1.789, true, 2.4, 0.5, 2.1), st('Ringstrasse', 1.739, true, 3.1, -2.2, 2.0), st('Marktplatz', 1.739, true, 1.2, 1.1, -0.6),
  st('Zu Weg', 1.599, false, 0.8, -0.4, -0.5), st('Bahnhof', 1.829, true, 4.0, 3.0, 1.0), st('Lindenallee', 1.759, true, 1.9, -1.4, -1.4), st('Mühlweg', 1.849, true, 4.4, 2.0, -3.4)];
const sensor = (stations, state) => ({ entity_id: 'sensor.casora_tanken_zuhause_e10', state: state == null ? '1.739' : state,
  attributes: { fuel: 'e10', source: 'tankerkoenig', radius_km: 5, origin: 'home', stations } });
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
// Landscape shows five rows with five price labels, portrait three with three.
const maps = html.split('<div class="ct-mapbox"').slice(1);
assert.deepEqual(maps.map(pins).sort(), [3, 5], 'one map labels 5 stations, one labels 3');
assert.ok(/@container \(max-aspect-ratio:\s*1\/1\)/.test(html) && html.includes('nth-child(n+4)'), 'portrait: the layout stacks and shows three rows');
assert.ok(html.includes('tk-r tk-best'), 'the cheapest row is marked');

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
assert.equal(S.offered(hass).some((x) => x.id === 'tanken'), true, 'offered with a Home fuel type');
assert.equal(S.offered(hassOf(null)).some((x) => x.id === 'tanken'), false, 'not offered without one');
const empty = S.sample(ctxOf(hassOf(null)));
const preview = S.html('tanken', empty);
assert.equal(rows(preview).length, 5, 'the preview draws five sample stations');
assert.ok(preview.includes('class="ct-map"') && preview.includes('Super E10'), 'and the map');
assert.ok(S.html('tanken', S.sample(ctxOf(hass))).includes('Marktplatz'), 'a house with prices previews its own stations');

console.log('tanken_saver: ok');
