// @deckt: custom_components/casora/scripts/local/46-screensaver.js#mount custom_components/casora/scripts/local/53b-flights-saver.js#draw
// The Flights screensaver's map through the screensaver's in-place update (46-screensaver.js: S.paint, morph), with the
// real live map module and the real Flights markup. The same flight keeps the same map element, never disconnected;
// another flight (data-scene) is another picture with a new one; without a flight or a usable map there is none.
//   node dev/unit/screensaver_kept_node.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

// A small fake DOM: elements, text, attributes, a template that parses simple markup, connected state.
class Node_ {
  constructor(tag, text) { this.tagName = tag; this.text = text; this.attributes = []; this.childNodes = []; this.parentNode = null; this.style = { setProperty() {}, removeProperty() {} }; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return !!n.root; }
  get firstElementChild() { return this.childNodes.find((c) => c.tagName) || null; }
  get children() { return this.childNodes.filter((c) => c.tagName); }
  get nodeType() { return this.tagName ? 1 : 3; }
  get nodeName() { return this.tagName || '#text'; }
  get nodeValue() { return this.text; }
  set nodeValue(v) { this.text = v; }
  get classList() { return { contains: (n) => (this.getAttribute('class') || '').split(/\s+/).includes(n) }; }
  hasAttribute(n) { return this.getAttribute(n) != null; }
  replaceWith(c) { this.parentNode.insertBefore(c, this); this.remove(); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get textContent() { return this.text != null ? this.text : this.childNodes.map((c) => c.textContent).join(''); }
  getAttribute(n) { const a = this.attributes.find((x) => x.name === n); return a ? a.value : null; }
  setAttribute(n, v) { const a = this.attributes.find((x) => x.name === n); if (a) a.value = String(v); else this.attributes.push({ name: n, value: String(v) }); }
  removeAttribute(n) { this.attributes = this.attributes.filter((x) => x.name !== n); }
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : this.childNodes.length;
    this.childNodes.splice(i, 0, c); c.parentNode = this; return c;
  }
  appendChild(c) { return this.insertBefore(c, null); }
  removeChild(c) { this.childNodes.splice(this.childNodes.indexOf(c), 1); c.parentNode = null; return c; }
  addEventListener(t, f) { (this.ls = this.ls || []).push([t, f]); }
  removeEventListener(t, f) { this.ls = (this.ls || []).filter((x) => x[0] !== t || x[1] !== f); }
  fire(t) { (this.ls || []).filter((x) => x[0] === t).forEach((x) => x[1]()); }
  get firstChild() { return this.childNodes[0] || null; }
  querySelector(sel) {
    // [attribute] or .class: the two forms the screensaver core asks for.
    const m = /^(?:\[([\w-]+)\]|\.([\w-]+))$/.exec(sel);
    if (!m) throw new Error('fake querySelector: ' + sel + ' is not supported');
    const hit = (c) => m[1] ? c.getAttribute(m[1]) != null : (c.getAttribute('class') || '').split(/\s+/).includes(m[2]);
    for (const c of this.childNodes) {
      if (!c.tagName) continue;
      if (hit(c)) return c;
      const r = c.querySelector(sel); if (r) return r;
    }
    return null;
  }
  set innerHTML(h) {
    for (const c of [...this.childNodes]) this.removeChild(c);
    const stack = [this];
    for (const t of h.match(/<\/?[^>]+>|[^<]+/g) || []) {
      if (t[0] !== '<') { stack[stack.length - 1].appendChild(new Node_(null, t)); continue; }
      if (t[1] === '/') { stack.pop(); continue; }
      const tag = /^<([\w-]+)/.exec(t)[1];
      const el = new Node_(tag.toUpperCase());
      for (const a of t.slice(tag.length + 1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(a[1], a[2] || '');
      stack[stack.length - 1].appendChild(el);
      if (!t.endsWith('/>') && !/^(img|br|hr|input)$/i.test(tag)) stack.push(el);
    }
  }
  get innerHTML() { return ''; }
}
const doc = {
  getElementById: () => ({}), querySelector: () => null, head: { appendChild() {} },
  createElement: (tag) => { const n = new Node_(String(tag).toUpperCase()); if (tag === 'template') { n.content = new Node_('#frag'); Object.defineProperty(n, 'innerHTML', { set: (h) => { n.content.innerHTML = h; } }); } return n; },
};
// The flight in the air, the only faked data; the map service is there or not.
const fl = { key: 'A', alt: 1, photo: false, air: true };
let mapOk = true;
const win = {
  matchMedia: () => ({ matches: false }),
  _casoraHaMap: { ok: () => mapOk },
  _casoraFlightsMap: {},
  _casoraFlights: {
    airborne: () => (fl.air ? [{ key: fl.key, flight: {} }] : []), present: () => true, mapLabel: () => 'map', stand: (x) => x,
    photoHtml: () => (fl.photo ? '<div data-casora-photo><img alt=""></div>' : ''),
    model: () => ({ title: 'XY' + fl.key, sub: fl.alt > 1 ? 'sub' : '', motion: [{ label: 'Alt', value: fl.alt }], photo: null,
      dep: { label: 'd', place: 'p', line: 'l' }, arr: { label: 'a', place: 'q', line: 'm', landing: '' }, progress: null }),
  },
};
const box = {
  window: win, document: doc, console, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, Object, Array,
  setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, location: { search: '?casora_saver=0', pathname: '/' },
};
vm.createContext(box);
// The Display zone helpers (casora-time.js): the dashboard core loads them before any local module. Skipped on a
// Stable that has no casora-time.js yet.
const TIME = new URL('../../custom_components/casora/scripts/casora-time.js', import.meta.url);
if (fs.existsSync(TIME)) new Function('window', 'document', fs.readFileSync(TIME, 'utf8'))(win, { querySelector: () => null });
for (const f of ['12a-live-map.js', '46-screensaver.js', '53b-flights-saver.js']) vm.runInContext(read('custom_components/casora/scripts/local/' + f), box);
const S = win._casoraSaver;

const page = new Node_('BODY'); page.root = true;
const host = new Node_('DIV'); page.appendChild(host);
host.getRootNode = () => doc;
let now = Date.parse('2026-11-14T11:00:05Z'), alert = null, darkMode = false;
const live = S.mount(host, 'fluege', { context: () => ({ hass: { states: {}, themes: { darkMode } }, vars: {}, now: new Date(now), alert }) });
// The map of the picture on top (a picture fading out stands after it).
const find = (n) => (n.tagName === 'CASORA-FLIGHT-MAP' ? n : n.children.map(find).find(Boolean) || null);
const mapOnShow = () => find(host.firstElementChild);
let map = mapOnShow();
assert.ok(map && map.isConnected, 'the map is drawn');
let disconnects = 0;
const orig = Node_.prototype.removeChild;
Node_.prototype.removeChild = function (c) { for (let n = map; n; n = n.parentNode) if (n === c) disconnects++; return orig.call(this, c); };

// The same flight: the same element, never detached, while the page around it changes.
const same = (what, shows) => {
  const before = host.textContent;
  live.update();
  assert.equal(mapOnShow(), map, what + ': the same map element');
  assert.equal(disconnects, 0, what + ': never disconnected');
  if (shows) assert.match(host.textContent, shows, what + ': drawn');
  else assert.notEqual(host.textContent, before, what + ': drawn');
};
now += 60000; same('a minute change');
fl.alt = 2; same('a text change', /sub/);
fl.photo = true; now += 60000; same('the photo appearing');
assert.ok(host.querySelector('[data-casora-photo]'), 'the photo is there');
alert = { text: 'Rain', hue: '#f00' }; same('an alert', /Rain/);
alert = null; fl.photo = false; same('photo and alert gone');
assert.equal(map.getAttribute('data-theme'), 'light');
darkMode = true; now += 60000; same('dark mode');
assert.equal(map.getAttribute('data-theme'), 'dark', 'the same map goes dark');
// The event of a live map on the host redraws at once.
fl.alt = 3; host.fire('casora-live-map');
assert.match(host.textContent, /Alt3/, 'the event updates the mount');

// Another flight: a new map element.
fl.key = 'B';
live.update();
assert.match(host.textContent, /XYB/);
assert.ok(mapOnShow() && mapOnShow() !== map, 'another flight is a new map element');
assert.ok(!map.isConnected, 'the old one is gone');
map = mapOnShow();

// No usable map: no map element, the text stays.
mapOk = false; now += 60000;
live.update();
assert.equal(mapOnShow(), null, 'no usable map, no map element');
assert.match(host.textContent, /XYB/);
mapOk = true; now += 60000;
live.update();
assert.ok(mapOnShow(), 'usable again');
// No flight: no map element.
fl.air = false;
live.update();
assert.equal(mapOnShow(), null, 'no flight, no map element');

// A kind without a map: the markup is drawn as before.
let clock = '10:04';
S.html = () => '<div class="cs-sv"><b>' + clock + '</b></div>';
live.update();
assert.equal(host.textContent, '10:04');
live.destroy();
clock = '10:07';
host.fire('casora-live-map');
assert.equal(host.textContent, '', 'no listener left after destroy');
assert.equal((host.ls || []).length, 0);
// The night rule is the core's.
assert.equal(S.isNight({ now: new Date('2026-11-14T23:00:00') }), true);
assert.equal(S.isNight({ now: new Date('2026-11-14T12:00:00') }), false);
console.log('screensaver_kept_node: ok');
