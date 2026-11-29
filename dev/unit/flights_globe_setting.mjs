// The Studio setting „Flights map: Globe / Flat“: a Dashboard-scope select in the Screensaver block right under the kind, stored
// empty by default (= Globe), shown where the Flights screensaver can come up (kind Flights or the alternation), worded in all nine languages.
//   node dev/unit/flights_globe_setting.mjs
// @deckt: custom_components/casora/panel/casora-panel.js#SECTIONS,casora_flights_map
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { loadPanel } from './lib/testhaus.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const { I } = await loadPanel();
const fields = I.SECTIONS.find((s) => s.label === 'General').fields;
const field = fields.find((f) => f.key === 'casora_flights_map');
assert.ok(field, 'the setting is a field of the dashboard settings');
assert.equal(field.scope, 'dashboard', 'Dashboard scope: every room carries it');
assert.equal(field.type, 'select');
assert.deepEqual(field.options, ['', 'flat'], 'Globe is the empty (stored empty) default, Flat the other choice');
assert.equal(field.label, 'Flights map');
assert.deepEqual({ ...field.optionLabels }, { '': 'Globe', flat: 'Flat' });
// A stored globe stays Globe: the choices then are that value (labelled Globe) and Flat, never two Globe rows.
assert.deepEqual(field.live({}, '').options, ['', 'flat'], 'nothing stored: Globe (empty) and Flat');
assert.deepEqual(field.live({}, 'flat').options, ['', 'flat'], 'flat stored');
assert.deepEqual(field.live({}, 'globe').options, ['globe', 'flat'], 'globe stored: it stays selectable as Globe');
assert.equal(field.live({}, 'globe').labels.globe, 'Globe');

// Right under the kind in the Screensaver block.
const win = {};
const doc = { createElement: () => ({ style: {}, classList: { add() {}, toggle() {}, contains() { return false; } }, setAttribute() {}, appendChild() {} }), getElementById: () => null };
new Function('window', 'document', 'customElements', 'localStorage', read('custom_components/casora/panel/casora-panel-settings.js'))(win, doc, { whenDefined: () => ({ then() {} }), get: () => null }, { getItem: () => null });
const saver = win.casoraSettingsMap.tiles.flatMap((t) => t.blocks).find((b) => b.saver);
const at = saver.keys.indexOf('casora_screensaver_kind');
assert.equal(saver.keys[at + 1], 'casora_flights_map', 'the setting follows the kind in the Screensaver block');

// Shown where the Flights screensaver can come up: the screensaver is on, FlightRadar24 is present, and the kind is Flights or the
// alternation („one after the other“, stored empty). Not for Sky, Photos and the other kinds.
const fr = { entities: { 'sensor.a': { entity_id: 'sensor.a', platform: 'flightradar24', device_id: 'd1', translation_key: 'additional_tracked' } },
  states: { 'sensor.a': { entity_id: 'sensor.a', state: '0', attributes: { flights: [] } } }, devices: {} };
const none = { entities: {}, states: {}, devices: {} };
new Function(read('custom_components/casora/scripts/local/49-flights.js'))();
assert.equal(field.when({ casora_screensaver: '5' }, fr), true, 'screensaver on, FlightRadar24 there, no kind saved: the alternation');
assert.equal(field.when({ casora_screensaver: '5', casora_screensaver_kind: '' }, fr), true, 'also with „one after the other“');
assert.equal(field.when({ casora_screensaver: '5', casora_screensaver_kind: 'flights' }, fr), true, 'the kind Flights');
for (const k of ['himmel', 'land', 'fotos', 'musik', 'kalender']) assert.equal(field.when({ casora_screensaver: '5', casora_screensaver_kind: k }, fr), false, 'not for the kind ' + k);
assert.equal(field.when({ casora_screensaver: '' }, fr), false, 'screensaver off');
assert.equal(field.when({}, fr), false, 'screensaver not set');
assert.equal(field.when({ casora_screensaver: '5' }, none), false, 'no FlightRadar24');

// The ticket's texts, word for word.
const T = {
  de: ['Flugkarte', 'Flach', 'Globus'], nl: ['Vluchtenkaart', 'Plat', 'Globe'],
  es: ['Mapa de vuelos', 'Plano', 'Globo'], fr: ['Carte des vols', 'Plate', 'Globe'], it: ['Mappa dei voli', 'Piatta', 'Globo'],
  nb: ['Flykart', 'Flatt', 'Globus'], pl: ['Mapa lotów', 'Płaska', 'Globus'], pt: ['Mapa de voos', 'Plano', 'Globo'],
};
for (const [lang, [label, flat, globe]] of Object.entries(T)) {
  const ex = JSON.parse(read(`custom_components/casora/translations/panel/${lang}.json`)).exact;
  assert.deepEqual([ex['Flights map'], ex['Flat'], ex['Globe']], [label, flat, globe], lang);
}
console.log('flights_globe_setting: ok');
