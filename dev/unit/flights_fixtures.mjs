// Shared by the flights unit tests: Casora core's own clock formatter, taken from casora-core.js as it stands, and a
// casoraTr per language from the real i18n tables, so the tests run the real formatting and phrases, not a copy.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const CORE = fs.readFileSync(new URL('../../custom_components/casora/scripts/casora-core.js', import.meta.url), 'utf8');

const clockFn = () => {
  const start = 'window.casoraClockText = function (hass, use12, now) {';
  const a = CORE.indexOf(start);
  assert.ok(a > 0, 'casoraClockText missing in casora-core.js');
  return CORE.slice(a, CORE.indexOf('\n    };', a) + '\n    };'.length);
};
export const CORE_CLOCK = clockFn();

// Casora core's shared tap helper window.casoraTap, taken from casora-core.js as it stands (between its markers).
// A function, not a constant: a test that does not need the helper still loads on a core that does not have it yet.
export const coreTapHelper = () => {
  const a = CORE.indexOf('// casora-tap:start');
  const b = CORE.indexOf('// casora-tap:end', a);
  assert.ok(a > 0 && b > a, 'window.casoraTap missing in casora-core.js');
  return CORE.slice(a, b);
};

const readRepo = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const LANGS = ['en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'nb'];
const I18N = readRepo('custom_components/casora/scripts/casora-i18n.js').replace('var PHRASES = {', 'var PHRASES = {'
  + LANGS.map((l) => '"' + l + '": ' + JSON.stringify(readRepo('custom_components/casora/scripts/i18n/' + l + '.json'))).join(', ') + ', ');
// casoraTr of the real i18n script, running in HA's language `lang`.
export const translator = (lang) => {
  const el = { hass: { locale: { language: lang } }, addEventListener() {}, shadowRoot: null, querySelectorAll: () => [], querySelector: () => null };
  const c = { console, document: { querySelector: (s) => (s === 'home-assistant' ? el : null), querySelectorAll: () => [], documentElement: { lang }, body: null,
    addEventListener() {}, createElement: () => ({ setAttribute() {}, style: {} }), getElementsByTagName: () => [], readyState: 'complete', head: { appendChild() {} } },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, setTimeout: () => ({}), clearTimeout: () => {}, MutationObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: () => 0 };
  c.window = c; c.navigator = { language: lang };
  vm.createContext(c); vm.runInContext(I18N, c);
  return c.casoraTr;
};
