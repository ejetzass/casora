// Runs a whole local module (scripts/local/<file>) against a bare window, without HA.
//   bareWindow()      – window/document/timer stubs, enough for start modules to load
//   loadLocal(file)   – runs the module on that window; returns window
import fs from 'node:fs';

const DIR = new URL('../../../custom_components/casora/scripts/local/', import.meta.url);

export function bareWindow() {
  globalThis.window = globalThis;
  const el = () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, classList: { add() {}, remove() {} } });
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, createElement: el, body: el(), head: el(), documentElement: el() };
  globalThis.addEventListener = () => {};
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  globalThis.setTimeout = () => 0;
  globalThis.setInterval = () => 0;
  return globalThis;
}

export function loadLocal(file) {
  bareWindow();
  new Function(fs.readFileSync(new URL(file, DIR), 'utf8'))();
  return globalThis;
}

// Only the popup column builder (and its gap rule) of 01-basis.js, on the current window: for tests that run a popup
// and bring their own stubs (the whole 01-basis would overwrite them).
export function loadColumnBuilder() {
  const s = fs.readFileSync(new URL('01-basis.js', DIR), 'utf8');
  const a = s.indexOf('window._casoraColGap = '), b = s.indexOf('// ═', a);
  if (a < 0 || b < 0) throw new Error('01-basis.js: column builder markers not found');
  new Function(s.slice(a, b))();
}
