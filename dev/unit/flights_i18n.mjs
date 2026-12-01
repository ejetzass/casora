// Flight texts in the dashboard translations (casora-i18n.js, built from translations/dashboard/phrases): the German
// text the flights module shows is run through casoraTr in English and Dutch, and the words are pinned. Synthetic only.
//   node dev/unit/flights_i18n.mjs
// @deckt: custom_components/casora/scripts/casora-i18n.js#tr
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const I18N_SRC = read('custom_components/casora/scripts/casora-i18n.js');
// The runtime fetches a language's table on first use; here the tables are put in place up front, as the files hold them.
const tableOf = (l) => JSON.stringify(read('custom_components/casora/scripts/i18n/' + l + '.json'));
const I18N = I18N_SRC.replace('var PHRASES = {', 'var PHRASES = {"en": ' + tableOf('en') + ', "nl": ' + tableOf('nl') + ', ');
assert.ok(I18N !== I18N_SRC, 'the phrase tables are put in place');

// The runtime reads the language from the HA frontend's hass; the test sets it per call.
const load = (lang) => {
  const hass = { locale: { language: lang } };
  const el = { hass, addEventListener() {}, shadowRoot: null, querySelectorAll: () => [], querySelector: () => null };
  const ctx = {
    console,
    document: { querySelector: (s) => (s === 'home-assistant' ? el : null), querySelectorAll: () => [],
      documentElement: { lang }, body: null, addEventListener() {}, createElement: () => ({ setAttribute() {}, style: {} }),
      getElementsByTagName: () => [], readyState: 'complete', head: { appendChild() {} } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: () => ({}), clearTimeout: () => {}, MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 0,
  };
  ctx.window = ctx;
  ctx.navigator = { language: lang };
  vm.createContext(ctx);
  vm.runInContext(I18N, ctx);
  return ctx.casoraTr;
};
const EN = load('en');
const NL = load('nl');

// The German text the module shows → the word the confirmed table gives (en and nl).
const PINS = [
  ['Abflug', 'Departure', 'Vertrek'],
  ['Ankunft', 'Arrival', 'Aankomst'],
  ['2 in der Luft', '2 in the air', '2 onderweg'],
  ['Flüge', 'Flights', 'Vluchten'],
  ['Kein Flug in der Luft', 'No flight in the air', 'Geen vlucht onderweg'],
  ['5 Min. später', '5 min late', '5 min later'],
  ['6 Min. früher', '6 min early', '6 min eerder'],
  ['abgeflogen 09:12', 'departed 09:12', 'vertrokken 09:12'],
  ['gelandet 14:02', 'landed 14:02', 'geland 14:02'],
  ['landet in 1 Std. 20 Min.', 'lands in 1 h 20 min', 'landt over 1 u 20 min'],
  ['landet in 2 Std.', 'lands in 2 h', 'landt over 2 u'],
  ['landet in 20 Min.', 'lands in 20 min', 'landt over 20 min'],
  ['1:40 von 3:35', '1:40 of 3:35', '1:40 van 3:35'],
  ['Morgen', 'Tomorrow', 'Morgen'],
  ['Gestern', 'Yesterday', 'Gisteren'],
  ['Lisbon LIS · Morgen', 'Lisbon LIS · Tomorrow', 'Lisbon LIS · Morgen'],
  ['Amsterdam AMS · Gestern', 'Amsterdam AMS · Yesterday', 'Amsterdam AMS · Gisteren'],
];
for (const [de, en, nl] of PINS) {
  assert.equal(EN(de), en, `en: ${de}`);
  assert.equal(NL(de), nl, `nl: ${de}`);
}
// The duration forms as the popup shows them (inside "landet in …"): hours and minutes, minutes, whole hours.
assert.equal(EN('landet in 1 Std. 20 Min.'), 'lands in 1 h 20 min');
assert.equal(EN('landet in 20 Min.'), 'lands in 20 min');
assert.equal(NL('landet in 2 Std.'), 'landt over 2 u');

console.log(`flights_i18n: ok (${PINS.length} texts, en and nl)`);
