// @deckt: custom_components/casora/scripts/local/46-screensaver.js#mount custom_components/casora/scripts/local/12a-live-map.js#_casoraLiveMap
// Screensaver mount (46-screensaver.js): a kind marks a live node (a map) with data-keep="<key>". Every update of the
// markup (the clock changes it each minute) leaves that node alone: same object, never disconnected. A key that is
// gone from the new markup is removed. Kinds without a kept node are drawn as before.
//   node dev/unit/screensaver_kept_node.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const errors = [];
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
      const el = new Node_(/^<(\w+)/.exec(t)[1].toUpperCase());
      for (const a of t.matchAll(/([\w-]+)="([^"]*)"/g)) el.setAttribute(a[1], a[2]);
      stack[stack.length - 1].appendChild(el);
      if (!t.endsWith('/>')) stack.push(el);
    }
  }
  get innerHTML() { return ''; }
}
const doc = {
  getElementById: () => ({}), querySelector: () => null, head: { appendChild() {} },
  createElement: (tag) => { const n = new Node_(String(tag).toUpperCase()); if (tag === 'template') { n.content = new Node_('#frag'); Object.defineProperty(n, 'innerHTML', { set: (h) => { n.content.innerHTML = h; } }); } return n; },
};
const win = { matchMedia: () => ({ matches: false }) };
const box = {
  window: win, document: doc, console: { error: (...a) => errors.push(a) }, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, Object, Array,
  setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, location: { search: '?casora_saver=0', pathname: '/' },
};
vm.createContext(box);
// The Display zone helpers (casora-time.js): the dashboard core loads them before any local module. Skipped on a
// Stable that has no casora-time.js yet.
const TIME = new URL('../../custom_components/casora/scripts/casora-time.js', import.meta.url);
if (fs.existsSync(TIME)) new Function('window', 'document', fs.readFileSync(TIME, 'utf8'))(win, { querySelector: () => null });
vm.runInContext(read('custom_components/casora/scripts/local/12a-live-map.js'), box); // keeps the marked node
vm.runInContext(read('custom_components/casora/scripts/local/46-screensaver.js'), box);
const S = win._casoraSaver;

const page = new Node_('BODY'); page.root = true;
const host = new Node_('DIV'); page.appendChild(host);
host.getRootNode = () => doc;
// A kind of the test: a head with the clock and a text around a kept map, which sits two levels down.
let clock = '10:00', text = 'Hello', theme = 'light', withMap = true, mapKey = 'map';
S.html = () => '<div class="cs-sv" data-t="' + clock + '"><div class="head">' + clock + '</div><div class="stage" id="s-' + clock + '"><p>' + text + '</p>'
  + (withMap ? '<div class="m" data-keep="' + mapKey + '" data-theme="' + theme + '"></div>' : '') + '<p>after ' + clock + '</p></div></div>';
const live = S.mount(host, 'wort', { context: () => ({ now: new Date('2026-11-14T10:00:00'), vars: {} }) });
const map = host.querySelector('[data-keep]');
assert.ok(map && map.isConnected, 'the kept node is drawn');
let disconnects = 0;
const orig = Node_.prototype.removeChild;
Node_.prototype.removeChild = function (c) { if (c === map || map.parentNode === c) disconnects++; return orig.call(this, c); };

// The markup changes: the map stays the same object, everything around it shows the new markup.
clock = '10:01'; text = 'World';
live.update();
assert.equal(host.querySelector('[data-keep]'), map, 'same object after the update');
assert.ok(map.isConnected, 'still connected');
assert.equal(disconnects, 0, 'never detached on the way');
assert.match(host.textContent, /^10:01Worldafter 10:01$/, 'head, text and the sibling after the map are new');
assert.equal(host.firstElementChild.getAttribute('data-t'), '10:01', 'attributes of the ancestors are new');
assert.equal(host.querySelector('[data-keep]').parentNode.getAttribute('id'), 's-10:01');
assert.equal(host.firstElementChild.childNodes.length, 2);

// The kept node takes its placeholder's attributes (night: dark), and keeps the ones it set itself.
map.setAttribute('data-state', 'ok');
theme = 'dark'; clock = '10:02';
live.update();
assert.equal(host.querySelector('[data-keep]'), map);
assert.equal(map.getAttribute('data-theme'), 'dark', 'the kept node takes the new attribute');
assert.equal(map.getAttribute('data-state'), 'ok', 'an attribute the node set itself stays');
clock = '10:01';

// Same markup again: nothing to do, still the same object.
live.update();
assert.equal(host.querySelector('[data-keep]'), map);

// A different structure around the key cannot keep the node connected: refuse loudly, leave the page as it was.
const before = host.textContent;
const oldHtml = S.html;
S.html = () => '<div class="cs-sv"><section><div data-keep="map"></div></section></div>';
clock = '10:02';
live.update();
assert.equal(errors.length, 1, 'the error shows in the console');
assert.match(String(errors[0][0]), /kept/);
live.update();
assert.equal(errors.length, 1, 'once, not on every try');
assert.equal(host.querySelector('[data-keep]'), map);
assert.ok(map.isConnected);
assert.equal(host.textContent, before);
// The failed markup was not remembered: a good one is drawn next time.
S.html = oldHtml; clock = '10:05';
live.update();
assert.match(host.textContent, /10:05/, 'drawn again after the failure');
clock = '10:02';

// A key that is gone from the new markup is removed.
withMap = false; clock = '10:03';
live.update();
assert.equal(host.querySelector('[data-keep]'), null, 'the key is gone from the markup: the node is removed');
assert.ok(!map.isConnected);
assert.match(host.textContent, /10:03/);

// A kind without a kept node: the markup is drawn as before.
S.html = () => '<div class="cs-sv"><b>' + clock + '</b></div>';
clock = '10:04';
live.update();
assert.equal(host.textContent, '10:04');
// The event of a live map on the host redraws at once; after destroy it does nothing.
S.html = () => '<div class="cs-sv"><b>' + clock + '</b></div>';
clock = '10:06';
host.fire('casora-live-map');
assert.equal(host.textContent, '10:06', 'the event updates the mount');
live.destroy();
clock = '10:07';
host.fire('casora-live-map');
assert.equal(host.textContent, '', 'no listener left after destroy');
assert.equal((host.ls || []).length, 0);
// Another key is another map: a fresh node, not the old one with new contents.
const host2 = new Node_('DIV'); page.appendChild(host2);
host2.getRootNode = () => doc;
let kind = 'a', key = 'one';
S.html = () => '<div class="cs-sv" data-kind="' + kind + '">' + (key ? '<div data-keep="' + key + '"></div>' : '<b>none</b>') + '</div>';
const live2 = S.mount(host2, 'wort', { context: () => ({ now: new Date('2026-11-14T10:00:00'), vars: {} }) });
const first = host2.querySelector('[data-keep]');
key = 'two';
live2.update();
assert.notEqual(host2.querySelector('[data-keep]'), first, 'a new key is a new node');
assert.ok(!first.isConnected);
// While a picture fades out, its map is not taken over, and a kept update ends the fade.
Node_.prototype.animate = () => {};
const fading = host2.querySelector('[data-keep]');
kind = 'b'; key = '';
live2.update();
assert.equal(host2.children.length, 2, 'the old picture is still fading');
kind = 'a'; key = 'two';
live2.update();
const fresh = host2.firstElementChild.querySelector('[data-keep]');
assert.notEqual(fresh, fading, 'the map of a fading picture is not taken over');
kind = 'b'; key = '';
live2.update();
kind = 'a'; key = 'three';
live2.update();
const third = host2.querySelector('[data-keep]');
kind = 'c';
live2.update();
assert.equal(host2.firstElementChild.getAttribute('data-kind'), 'c');
assert.equal(host2.querySelector('[data-keep]'), third, 'the same map through a kept update');
assert.equal(host2.children.length, 1, 'the fading picture goes at once');
live2.destroy();
// The night rule is the core's.
assert.equal(S.isNight({ now: new Date('2026-11-14T23:00:00') }), true);
assert.equal(S.isNight({ now: new Date('2026-11-14T12:00:00') }), false);
console.log('screensaver_kept_node: ok');
