// @deckt: custom_components/casora/panel/casora-panel.js#_selectChoices custom_components/casora/panel/casora-panel-b-mehr.js#settingText custom_components/casora/scripts/local/53b-flights-saver.js
// The Studio's "Screensaver" select (casora_screensaver_kind) takes its choices from the screensaver kind list, like the
// chips above it: the Flights kind shows as "Flights" (not the raw id `fluege`) and only with a FlightRadar24 source.
//   node dev/unit/studio_saver_kind_select.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { loadPanel } from './lib/testhaus.mjs';

const { P, I } = await loadPanel();
const read = (p) => fs.readFileSync(new URL('../../custom_components/casora/' + p, import.meta.url), 'utf8');
globalThis.document = { createElement: () => ({ style: {}, dataset: {}, children: [], appendChild: (c) => c, setAttribute() {}, addEventListener() {} }),
  querySelector: () => null, addEventListener() {}, removeEventListener() {} };
for (const f of ['00-finder', '46-screensaver', '53-flights', '53b-flights-saver']) new Function(read(`scripts/local/${f}.js`))();
const S = globalThis._casoraSaver;

const field = I.SECTIONS.flatMap((s) => s.fields || []).find((f) => f.key === 'casora_screensaver_kind');
assert.ok(field, 'the Screensaver kind field is in the Studio sections');
const choices = (hass, cur = '') => P._selectChoices.call({ _hass: hass }, field, cur);
const labelOf = (c, id) => c.labels[id];

// The built-in kinds, as the select listed them before: the screensaver's own kinds (a Stable may add one), same order,
// and the labels below for the kinds they name.
const BUILT_IN = [''].concat(S.KINDS.map((k) => k.id).filter((id) => id !== 'fluege'));
const LABELS = { '': 'One after the other', himmel: 'Sky', land: 'Landscapes', fotos: 'Photos', wort: 'Word clock', wetter: 'Weather',
  linie: 'Day line', woche: 'Week', musik: 'Music', energie: 'Energy flow', ruhe: 'House at rest', kameras: 'Cameras', kalender: 'Calendar' };

const plain = { states: {}, entities: {} };
const plainChoices = choices(plain);
assert.deepEqual(plainChoices.options, BUILT_IN, 'no FlightRadar24 source: the list is as before');
for (const id of BUILT_IN.filter((x) => x in LABELS)) assert.equal(labelOf(plainChoices, id), LABELS[id], 'label of "' + id + '"');

const flying = { states: {}, entities: { 'sensor.flight_tracker_one_tracked': { platform: 'flightradar24' } } };
const withFlights = choices(flying);
assert.deepEqual(withFlights.options, BUILT_IN.concat('fluege'), 'with a FlightRadar24 source: Flights comes last, like in the chips');
assert.equal(labelOf(withFlights, 'fluege'), 'Flights', 'the select says Flights, not the raw id');

// The chips and the select read one list.
const chipIds = S.KINDS.filter((k) => !k.onlyIf || k.onlyIf(flying)).map((k) => k.id);
assert.deepEqual(withFlights.options.slice(1), chipIds, 'select and chips offer the same kinds');

// A saved value the list does not offer stays selectable (Flights chosen, FlightRadar24 gone).
assert.ok(choices(plain, 'fluege').options.includes('fluege'), 'a stored kind stays in the list');
// A field without a list of its own keeps its fixed options.
const fixed = P._selectChoices.call({ _hass: plain }, { options: ['', 'a'], optionLabels: { a: 'A' } }, '');
assert.deepEqual(fixed, { options: ['', 'a'], labels: { a: 'A' } }, 'plain select unchanged');

// The change list names the kind the same way ("Screensaver → Flights", not nothing).
const win = { __casoraPanelInternals: I };
new Function('window', read('panel/casora-panel-b-mehr.js'))(win);
const state = (v) => [{ rooms: ['home', 'kueche'].map((p) => ({ path: p, name: p, tiles: [], variables: { ...v } })) }, {}, {}, null, null];
const lines = (hass, kind) => win.__casoraStudioMehr.changeLines(state({ casora_screensaver: '5' }), state({ casora_screensaver: '5', casora_screensaver_kind: kind }), { sections: I.SECTIONS, hass });
assert.match(lines(flying, 'fluege')[0], /→ Flights$/, 'change list: Flights by name');
assert.match(lines(flying, 'wort')[0], /→ Word clock$/, 'change list: a built-in kind as before');
// And "Desktop and Phone differ" shows the same name.
assert.equal(P._selectChoices.call({ _hass: flying }, field, 'fluege').labels.fluege, 'Flights');

// One function says which kinds this house offers; chips and select both call it.
assert.deepEqual(S.offered(flying).map((k) => k.id), chipIds, 'S.offered: the kinds offered in this house');
assert.ok(!S.offered(plain).some((k) => k.id === 'fluege'), 'S.offered: no Flights without a FlightRadar24 source');

// Cold Studio: the saver script is not loaded yet. A stored Flights stays named, and the form draws again once it is there.
delete globalThis._casoraSaver;
assert.equal(choices(plain, 'fluege').labels.fluege, undefined, 'cold: no kind name is hardcoded in the Studio');
let drawn = 0, loads = 0;
const ctx = { _hass: flying, isConnected: true, _renderForm() { drawn++; },
  _csSaverLoad() { loads++; return Promise.resolve().then(() => { globalThis._casoraSaver = S; }); } };
assert.equal(field.dynOptions.call(ctx, flying), null, 'cold: the static options stand in');
for (let i = 0; i < 5; i++) await Promise.resolve();
assert.equal(drawn, 1, 'cold: the form draws again once the saver script is loaded');
assert.deepEqual(field.dynOptions.call(ctx, flying).options, BUILT_IN.concat('fluege'), 'loaded: the shared list');
assert.equal(loads, 1, 'loaded: nothing is fetched again');
assert.equal(choices(flying, 'fluege').labels.fluege, 'Flights', 'loaded: a stored kind takes its name from the list');
// A load that brings nothing does not draw in a loop.
delete globalThis._casoraSaver; drawn = 0;
field.dynOptions.call({ ...ctx, _csSaverLoad: () => Promise.resolve() }, flying);
for (let i = 0; i < 5; i++) await Promise.resolve();
assert.equal(drawn, 0, 'a failed load draws nothing');
globalThis._casoraSaver = S;
console.log('studio_saver_kind_select: ok');
