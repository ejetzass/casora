// Flight texts in the dashboard translations (casora-i18n.js, built from translations/dashboard/phrases): every text the
// flights module shows is run through casoraTr in all eight translated languages, and the words are pinned. Synthetic only.
//   node dev/unit/flights_i18n.mjs
// @deckt: custom_components/casora/scripts/casora-i18n.js#tr
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const LANGS = ['en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'nb'];
// The runtime fetches a language's table on first use; here all tables are put in place up front, as the files hold them.
const tableOf = (l) => JSON.stringify(read('custom_components/casora/scripts/i18n/' + l + '.json'));
const I18N_SRC = read('custom_components/casora/scripts/casora-i18n.js');
const I18N = I18N_SRC.replace('var PHRASES = {', 'var PHRASES = {' + LANGS.map((l) => '"' + l + '": ' + tableOf(l)).join(', ') + ', ');
assert.ok(I18N !== I18N_SRC, 'the phrase tables are put in place');

// The German text the module shows, in the order of EXPECT's rows.
const TEXTS = [
  'Abflug', 'Ankunft', '2 in der Luft', 'Flüge', 'Kein Flug in der Luft',
  '5 Min. später', '6 Min. früher', 'abgeflogen 09:12', 'gelandet 14:02',
  'landet in 1 Std. 20 Min.', 'landet in 2 Std.', 'landet in 20 Min.', '1:40 von 3:35',
  'Morgen', 'Gestern', 'Lisbon LIS · Morgen', 'Amsterdam AMS · Gestern', 'So 11.10.', 'Lisbon LIS · So 11.10.',
];
// What each language shows, in the same order (the day words and the weekday-date come from the existing phrases).
const EXPECT = {
  en: ['Departure', 'Arrival', '2 in the air', 'Flights', 'No flight in the air',
    '5 min late', '6 min early', 'departed 09:12', 'landed 14:02',
    'lands in 1 h 20 min', 'lands in 2 h', 'lands in 20 min', '1:40 of 3:35',
    'Tomorrow', 'Yesterday', 'Lisbon LIS · Tomorrow', 'Amsterdam AMS · Yesterday', 'Sun 11.10.', 'Lisbon LIS · Sun 11.10.'],
  es: ['Salida', 'Llegada', '2 en el aire', 'Vuelos', 'Ningún vuelo en el aire',
    '5 min de retraso', '6 min antes', 'salió 09:12', 'aterrizó 14:02',
    'aterriza en 1 h 20 min', 'aterriza en 2 h', 'aterriza en 20 min', '1:40 de 3:35',
    'Mañana', 'Ayer', 'Lisbon LIS · Mañana', 'Amsterdam AMS · Ayer', 'Dom 11.10.', 'Lisbon LIS · Dom 11.10.'],
  fr: ['Départ', 'Arrivée', '2 en l\'air', 'Vols', 'Aucun vol en l\'air',
    '5 min de retard', '6 min en avance', 'parti 09:12', 'atterri 14:02',
    'atterrit dans 1 h 20 min', 'atterrit dans 2 h', 'atterrit dans 20 min', '1:40 sur 3:35',
    'Demain', 'Hier', 'Lisbon LIS · Demain', 'Amsterdam AMS · Hier', 'Dim 11.10.', 'Lisbon LIS · Dim 11.10.'],
  it: ['Partenza', 'Arrivo', '2 in aria', 'Voli', 'Nessun volo in aria',
    '5 min di ritardo', '6 min in anticipo', 'partito 09:12', 'atterrato 14:02',
    'atterra tra 1 h 20 min', 'atterra tra 2 h', 'atterra tra 20 min', '1:40 di 3:35',
    'Domani', 'Ieri', 'Lisbon LIS · Domani', 'Amsterdam AMS · Ieri', 'Dom 11.10.', 'Lisbon LIS · Dom 11.10.'],
  nl: ['Vertrek', 'Aankomst', '2 onderweg', 'Vluchten', 'Geen vlucht onderweg',
    '5 min later', '6 min eerder', 'vertrokken 09:12', 'geland 14:02',
    'landt over 1 u 20 min', 'landt over 2 u', 'landt over 20 min', '1:40 van 3:35',
    'Morgen', 'Gisteren', 'Lisbon LIS · Morgen', 'Amsterdam AMS · Gisteren', 'zo 11.10.', 'Lisbon LIS · zo 11.10.'],
  pl: ['Wylot', 'Przylot', '2 w powietrzu', 'Loty', 'Brak lotu w powietrzu',
    '5 min opóźnienia', '6 min wcześniej', 'odleciał 09:12', 'wylądował 14:02',
    'ląduje za 1 godz. 20 min', 'ląduje za 2 godz.', 'ląduje za 20 min', '1:40 z 3:35',
    'Jutro', 'Wczoraj', 'Lisbon LIS · Jutro', 'Amsterdam AMS · Wczoraj', 'Nd 11.10.', 'Lisbon LIS · Nd 11.10.'],
  pt: ['Partida', 'Chegada', '2 no ar', 'Voos', 'Nenhum voo no ar',
    '5 min de atraso', '6 min antes', 'partiu 09:12', 'aterrissou 14:02',
    'aterra em 1 h 20 min', 'aterra em 2 h', 'aterra em 20 min', '1:40 de 3:35',
    'Amanhã', 'Ontem', 'Lisbon LIS · Amanhã', 'Amsterdam AMS · Ontem', 'Dom 11.10.', 'Lisbon LIS · Dom 11.10.'],
  nb: ['Avgang', 'Ankomst', '2 i luften', 'Fly', 'Ingen fly i luften',
    '5 min forsinket', '6 min tidlig', 'avgått 09:12', 'landet 14:02',
    'lander om 1 h 20 min', 'lander om 2 h', 'lander om 20 min', '1:40 av 3:35',
    'I morgen', 'I går', 'Lisbon LIS · I morgen', 'Amsterdam AMS · I går', 'Søn 11.10.', 'Lisbon LIS · Søn 11.10.'],
};

// The runtime reads the language from the HA frontend's hass; each language gets its own context.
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

let pins = 0;
for (const lang of LANGS) {
  const tr = load(lang);
  TEXTS.forEach((de, i) => {
    assert.equal(tr(de), EXPECT[lang][i], `${lang}: ${de}`);
    pins++;
  });
}
assert.equal(pins, LANGS.length * TEXTS.length);

console.log(`flights_i18n: ok (${TEXTS.length} texts in ${LANGS.length} languages)`);
