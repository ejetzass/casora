// @deckt: custom_components/casora/panel/casora-panel-settings.js#_csSaverPreview
// Story 35: the Studio offers the Flights screensaver kind (53b-flights-saver.js) in its chips and its rotation list only when
// the house has a FlightRadar24 source. Same Studio harness as screensaver_camera_picker.mjs.
//   node dev/unit/flights_studio_saver.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

class Element {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.style = { setProperty() {} };
    this.className = '';
    this.classList = {
      add: (name) => { this.className += ' ' + name; },
      contains: (name) => this.classes().includes(name),
      toggle: (name, on) => {
        const rest = this.classes().filter((x) => x !== name);
        this.className = (on ? [...rest, name] : rest).join(' ');
      },
    };
    this.isConnected = true;
  }
  classes() { return this.className.split(/\s+/).filter(Boolean); }
  appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  insertBefore(child) { this.appendChild(child); }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  getAttribute(key) { return this.attributes[key] ?? null; }
  getRootNode() { return this.parentElement ? this.parentElement.getRootNode() : this.rootNode || null; }
  querySelectorAll(selector) { return nodes(this).slice(1).filter((node) => node.classes().includes(selector.slice(1))); }
  focus() { this.getRootNode().activeElement = this; }
  set textContent(value) { this.text = value; this.children = []; }
  get textContent() { return this.text || this.children.map((child) => child.textContent).join(''); }
  click() { this.onclick?.(); }
}
const read = (path) => fs.readFileSync(new URL('../../custom_components/casora/' + path, import.meta.url), 'utf8');
class Panel {}
// The Studio's fold code remembers an open row here (like the browser does).
const memory = new Map();
const context = vm.createContext({
  console, localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) }, document: { createElement: (tag) => new Element(tag), querySelector: () => null, addEventListener() {} },
  customElements: { whenDefined: () => Promise.resolve(), get: () => Panel },
  matchMedia: () => ({ matches: false }), location: { pathname: '/', search: '' },
  setInterval: () => 0, clearInterval() {},
});
context.window = context;
vm.runInContext(read('scripts/local/00-finder.js'), context);
vm.runInContext(read('scripts/local/46-screensaver.js'), context);
vm.runInContext(read('scripts/local/53-flights.js'), context);
vm.runInContext(read('scripts/local/53b-flights-saver.js'), context);
context._casoraSaver.mount = () => ({ update() {}, destroy() {} });
vm.runInContext(read('panel/casora-panel-settings.js'), context);
// The shared expander row (.adv > .advsum) comes from the Studio's fold code.
vm.runInContext(read('panel/casora-panel-b-ux.js'), context);
await new Promise((resolve) => setImmediate(resolve));
function nodes(root) { return [root, ...root.children.flatMap(nodes)]; }

const rendered = (entities) => {
  memory.clear();
  const panel = new Panel();
  panel._state = { compact: { rooms: [{ name: 'Mock room', variables: {} }] } };
  panel._hass = { devices: {}, entities, states: {} };
  panel._markDirty = () => {};
  panel._mirrorToPair = () => {};
  // The kind field of the Studio's list (only the first choice: the chips take the module's list once it is loaded).
  // The field with its dynOptions (casora-panel.js): the kinds this house offers, from the saver module's offered().
  const kindField = { label: 'Screensaver', options: [''], optionLabels: { '': 'One after the other' },
    dynOptions: (hass) => { const on = context._casoraSaver.offered(hass); return { options: [''].concat(on.map((k) => k.id)), labels: Object.fromEntries(on.map((k) => [k.id, k.label])) }; } };
  panel._fieldFor = () => kindField;
  panel._selectChoices = (f) => { const d = f.dynOptions(panel._hass); return { options: d.options, labels: { ...f.optionLabels, ...d.labels } }; };
  const root = new Element('div');
  panel._csRender = () => { root.textContent = ''; panel._csSaverPreview(root, new Element('div')); };
  panel._csSaverPreview(root, new Element('div'));
  return nodes(root);
};
const offered = (all) => ({
  chip: all.some((n) => n.className === 'cs-saver-chips' && n.children.some((c) => c.textContent === 'Flights')),
  row: all.some((n) => n.dataset.id === 'fluege'),
});

assert.deepEqual(offered(rendered({})), { chip: false, row: false }, 'no FlightRadar24 source: Flights is in neither picker');
assert.deepEqual(offered(rendered({ 'sensor.flight_tracker_one_tracked': { platform: 'flightradar24' } })), { chip: true, row: true },
  'with a FlightRadar24 source: Flights is in both');
console.log('flights_studio_saver: ok');
