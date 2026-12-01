// A fake browser with Casora's shared map loader in it (12-tanken.js: window._casoraHaMap, the live-map budget and the
// Leaflet and MapLibre lookups) and Casora's distance function (15-person.js), for tests of code that draws on HA's map.
// Tests add their own pieces to the returned window (a fake ha-map, a fake hass) and load the module under test with
// run(). Not used by the older map tests, which build their own.
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../../../custom_components/casora/scripts/' + p, import.meta.url), 'utf8');

// A tiny element: enough DOM for modules that build a map into a host.
export class FakeEl {
  constructor(tag) {
    this.localName = tag; this.style = { setProperty(k, v) { this[k] = v; } }; this.dataset = {}; this.children = [];
    this.attrs = {}; this.isConnected = false; this.textContent = ''; this.innerHTML = ''; this.shadowRoot = null; this.parentNode = null;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { c.parentNode = this; c.isConnected = this.isConnected; this.children.push(c); return c; }
  insertBefore(c) { return this.appendChild(c); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; this.isConnected = false; }
  getBoundingClientRect() { return { width: 400, height: 400 }; }
  querySelector() { return null; }
}

export const mapWindow = () => {
  const timers = [], intervals = [];
  const ctx = {
    console, Object, Array, String, Number, Math, Date, JSON, RegExp, isNaN, isFinite, parseFloat, Promise, Set, Map, Intl,
    performance: { now: () => 0 },
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = () => {}; },
    setInterval: (f, ms) => { intervals.push({ f, ms, live: true }); return intervals.length; },
    clearInterval: (id) => { if (intervals[id - 1]) intervals[id - 1].live = false; }, addEventListener() {},
    customElements: { whenDefined: () => new Promise(() => {}), get: () => null, define() {} },
    MutationObserver: class { observe() {} },
    document: { querySelector: () => null, querySelectorAll: () => [], createElement: (t) => new FakeEl(t), addEventListener() {},
      head: { appendChild() {} }, documentElement: { style: { length: 0 } } },
    timers, intervals,
  };
  // Runs every live interval once (a tick of the page's timers).
  ctx.tick = () => intervals.filter((i) => i.live).forEach((i) => i.f());
  ctx.window = ctx;
  vm.createContext(ctx);
  ctx.run = (src) => vm.runInContext(src, ctx);
  ctx.FakeEl = FakeEl;
  ctx.runScript = (name) => vm.runInContext(read(name), ctx);
  ctx.runScript('local/12-tanken.js');
  ctx.runScript('local/15-person.js');
  return ctx;
};
