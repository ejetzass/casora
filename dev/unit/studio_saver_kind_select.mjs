// @deckt: custom_components/casora/panel/casora-panel.js#_selectChoices custom_components/casora/scripts/local/53b-flights-saver.js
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

// The built-in kinds, as the select listed them before: same values, same order, same labels.
const BUILT_IN = ['', 'himmel', 'land', 'fotos', 'wort', 'wetter', 'linie', 'woche', 'musik', 'energie', 'ruhe', 'kameras', 'kalender'];
const LABELS = { '': 'One after the other', himmel: 'Sky', land: 'Landscapes', fotos: 'Photos', wort: 'Word clock', wetter: 'Weather',
  linie: 'Day line', woche: 'Week', musik: 'Music', energie: 'Energy flow', ruhe: 'House at rest', kameras: 'Cameras', kalender: 'Calendar' };

const plain = { states: {}, entities: {} };
const plainChoices = choices(plain);
assert.deepEqual(plainChoices.options, BUILT_IN, 'no FlightRadar24 source: the list is as before');
for (const id of BUILT_IN) assert.equal(labelOf(plainChoices, id), LABELS[id], 'label of "' + id + '"');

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
console.log('studio_saver_kind_select: ok');
