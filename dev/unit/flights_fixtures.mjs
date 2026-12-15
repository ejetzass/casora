// Shared by the flights unit tests: Casora core's own clock formatter, taken from casora-core.js as it stands, and a
// casoraTr per language from the real i18n tables, so the tests run the real formatting and phrases, not a copy.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const CORE = fs.readFileSync(new URL('../../custom_components/casora/scripts/casora-core.js', import.meta.url), 'utf8');

const clockFn = () => {
  const start = 'window.casoraClockText = function (hass, use12, now) {';
  assert.ok(CORE.indexOf(start) > 0, 'casoraClockText missing in casora-core.js');
  // From the shared formatter cache above the clock when core has one (the clock reads it), else from the clock itself.
  const cache = CORE.indexOf('    // One formatter per locale, zone and options');
  const a = cache > 0 && cache < CORE.indexOf(start) ? cache : CORE.indexOf(start);
  return CORE.slice(a, CORE.indexOf('\n    };', CORE.indexOf(start)) + '\n    };'.length);
};
// The Display zone helpers (casora-time.js) come first, as core loads them before its clock: the clock and the
// screensaver read casoraTimeZone and casoraWall from them. Left out on a Stable that has no casora-time.js yet.
const TIME = new URL('../../custom_components/casora/scripts/casora-time.js', import.meta.url);
const TIME_SRC = fs.existsSync(TIME) ? fs.readFileSync(TIME, 'utf8') : '';
// Once casora-time.js defines casoraClockText itself, it is the whole clock: clockFn() would assert the function missing in core.
export const CORE_CLOCK = TIME_SRC.includes('window.casoraClockText = function')
  ? TIME_SRC : (TIME_SRC ? TIME_SRC + '\n' : '') + clockFn();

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
