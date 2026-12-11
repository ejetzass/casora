// Studio: edit the own Bin types (casora-panel-personal.js, waste group) with the real panel class and a fake hass.
// A draft in cs.S until "Save settings"; the icon only from the picker (casora-panel.js _iconSheet with a callback).
//   LC_ALL=en_US.UTF-8 TZ=UTC node dev/unit/studio_bin_types.mjs
// @deckt: custom_components/casora/panel/casora-panel-personal.js#_casoraPersonalGroups, custom_components/casora/panel/casora-panel-settings.js#_csSave, custom_components/casora/panel/casora-panel-settings.js#_csDiscardAll, custom_components/casora/panel/casora-panel.js#_iconSheet
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const noop = () => {};
const flush = () => new Promise((r) => setImmediate(r));
const mk = (tag) => {
  const cls = new Set();
  return {
    tagName: String(tag).toUpperCase(), children: [], attributes: {}, dataset: {}, style: { setProperty: noop },
    className: '', textContent: '', innerHTML: '', value: '', parentElement: null, isConnected: true,
    classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)),
      toggle: (c, on) => ((on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    setAttribute(k, v) { this.attributes[k] = String(v); }, getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; },
    appendChild(c) { this.children.push(c); c.parentElement = this; return c; }, append(...c) { c.forEach((x) => this.appendChild(x)); },
    replaceChildren() { this.children = []; }, focus: noop, remove: noop,
    addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], matches: () => false,
  };
};
const DOM = { createElement: mk, createTextNode: (t) => ({ textContent: t }), querySelector: () => null, addEventListener: noop, removeEventListener: noop };
globalThis.window = globalThis;
globalThis.document = DOM;
globalThis.addEventListener = noop;
globalThis.setTimeout = () => 0;
globalThis.requestAnimationFrame = () => 0;
globalThis.fetch = () => Promise.reject(new Error('offline'));

let Panel = null;
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub(), construct: () => stub() });
globalThis.location = { pathname: '/' };
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
globalThis.HTMLElement = class {};
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem: noop, removeItem: noop }, configurable: true });
globalThis.customElements = { get: () => Panel, define: (n, c) => { Panel = c; }, whenDefined: () => new Promise(noop) };
const fix = (s) => s.replace(/import\.meta\.url/g, '"http://x/casora-panel.js?v=0"');
const info = console.info; console.info = noop;
globalThis.document = stub();
new Function(fix(read('custom_components/casora/panel/casora-panel-types.js')))();
new Function(fix(read('custom_components/casora/panel/casora-panel.js')))();
globalThis.document = DOM;
console.info = info;
globalThis.customElements = { get: () => Panel, define: noop, whenDefined: () => Promise.resolve() };
new Function(read('custom_components/casora/panel/casora-panel-personal.js'))();
new Function(read('custom_components/casora/panel/casora-panel-settings.js'))();
await flush();
const P = Panel.prototype;
const { normalize, prune } = window.casoraPersonal;

function panelWith() {
  const p = Object.create(P);
  p._hass = { states: {}, entities: {}, devices: {} };
  p.shadowRoot = { getElementById: () => ({}), appendChild: noop, querySelectorAll: () => [] };
  p.rows = []; p.menus = [];
  p._flowGroup = () => { const l = mk('div'); l.parentElement = mk('div'); return l; };
  p._flowRow = (list, o) => { const row = mk('div'); p.rows.push({ o, row }); return { row }; };
  p._combo = () => ({ wrap: mk('div') });
  p._entityList = () => [];
  p._status = noop; p._csBar = noop; p._csRepaint = noop; p._csFocusBad = noop;
  p._menuAt = (b, items, cb) => { p.menus.push({ items, cb }); };
  return p;
}
// Draw the waste group for the draft S; the bin type rows are the ones with the class casora-calrow (only the bin rows in the 'waste' group).
function draw(S) {
  const p = panelWith();
  P._casoraPersonalGroups.call(p, mk('div'), S, ['waste'], noop);
  const rows = p.rows.filter((r) => r.row.classList.contains('casora-calrow'));
  const ctl = (r) => { const c = r.row.children[0].children; return { words: c[0], color: c[1], icon: c[2], del: c[3] }; };
  return { p, rows, ctl: (i) => ctl(rows[i]), add: () => p.rows.find((r) => r.o.title === 'Add').o.onTap() };
}
const type = (input, v) => { input.value = v; input.oninput(); };

let S = normalize({});
let d = draw(S);
assert.equal(d.rows.length, 0, 'the list starts empty'); assert.equal(S.bin_types.list, undefined);
assert.ok(d.p.rows.find((r) => r.o.title === 'Bin types'), 'the Bin types label shows on the empty list, above the Add button');
assert.equal(d.p.rows.find((r) => r.o.title === 'Add').o.icon, 'plus');
assert.equal(prune(S).bin_types, undefined, 'nothing stored by looking');

window.CASORA_SETTINGS = { other: { a: 1 } };
const windowBefore = JSON.parse(JSON.stringify(window.CASORA_SETTINGS));
// Add, then fill in words, color, icon.
d.add();
assert.deepEqual(S.bin_types.list, [{ words: [], color: 'var(--casora-color-orange, #FF9230)' }]);
assert.ok(window.__casoraPanelInternals.CASORA_ACCENTS.some((a) => a.id === S.bin_types.list[0].color), 'the start color is a known Casora color');
d = draw(S);
assert.equal(d.rows.length, 1);
assert.equal(d.p.rows.find((r) => r.o.title === 'Bin types').o.sub, undefined, 'no sentence under the Bin types row');
type(d.ctl(0).words, ' Kerst ,, boom ');
d.ctl(0).color.onclick(); d.p.menus[0].cb('var(--casora-color-red, #FF453A)');
let sheet = null;
d.p._mdiList = async () => [{ n: 'leaf', k: '' }];
d.p._iconSheet = (dd, names, o) => { sheet = { names, o }; };
assert.equal(d.ctl(0).icon.tagName, 'BUTTON');
d.ctl(0).icon.onclick(); await flush();
assert.equal(sheet.o.title, 'Icon'); assert.equal(sheet.o.current, '');
sheet.o.onPick('mdi:pine-tree');
assert.deepEqual(S.bin_types.list, [{ words: ['Kerst', 'boom'], color: 'var(--casora-color-red, #FF453A)', icon: 'mdi:pine-tree' }]);
assert.deepEqual(window.CASORA_SETTINGS, windowBefore, 'nothing is stored or applied before Save');
// Edit again, add a second, delete the first, delete all.
d = draw(S); type(d.ctl(0).words, 'trees'); assert.deepEqual(S.bin_types.list[0].words, ['trees']);
d.add(); d = draw(S); assert.equal(d.rows.length, 2);
d.ctl(0).del.onclick(); assert.equal(S.bin_types.list.length, 1); assert.deepEqual(S.bin_types.list[0].words, []);
draw(S).ctl(0).del.onclick();
assert.deepEqual(S.bin_types.list, []); assert.equal(draw(S).rows.length, 0);
assert.deepEqual(prune(S).bin_types, { list: [] }, 'an emptied list is kept, so deleting all can be saved');

// The real save and discard paths (casora-panel-settings.js) with a fake backend that keeps what was saved.
async function studio(stored) {
  const p = panelWith();
  p.sent = [];
  p.backend = stored;
  p._hass.callWS = async (m) => {
    if (m.type === 'casora/settings/get') return { stored: true, settings: p.backend };
    if (m.type === 'casora/settings/set') { p.sent.push(m.settings); p.backend = m.settings; return { settings: m.settings }; }
    throw Object.assign(new Error('unknown'), { code: 'unknown_command' });
  };
  await p._csLoad();
  return p;
}
// Save drops entries without a word, keeps the rest; Discard restores the saved list.
{
  const p = await studio({});
  const dd = draw(p._cs.S); dd.add(); dd.add();
  type(draw(p._cs.S).ctl(1).words, 'a');
  assert.ok(p._csDirty()); assert.equal(p.sent.length, 0);
  const ok = p._hass.callWS; let fail = true;
  p._hass.callWS = async (m) => { if (fail && m.type === 'casora/settings/set') throw new Error('offline'); return ok(m); };
  await p._csSave();
  assert.equal(p._cs.S.bin_types.list.length, 2, 'a failed save keeps the empty entry in the draft');
  fail = false;
  assert.equal(await p._csSave(), true);
  assert.deepEqual(p.sent[0].bin_types.list, [{ words: ['a'], color: 'var(--casora-color-orange, #FF9230)' }], 'the empty entry is gone');
  assert.ok(!p._csDirty());
}
{
  const saved = { bin_types: { list: [{ words: ['groenbak'], icon: 'mdi:leaf' }] } };
  const p = await studio(saved);
  type(draw(p._cs.S).ctl(0).words, 'x'); draw(p._cs.S).add();
  assert.ok(p._csDirty());
  await p._csDiscardAll();
  assert.deepEqual(p._cs.S.bin_types.list, saved.bin_types.list, 'the saved list is back');
  assert.ok(!p._csDirty()); assert.equal(p.sent.length, 0);
}
// #930: add a row, then delete it again, is no unsaved change; nothing is stored for it.
for (const stored of [{}, { bin_types: { list: [] } }]) {
  const p = await studio(stored);
  draw(p._cs.S).add();
  assert.ok(p._csDirty(), 'an added row is an unsaved change');
  draw(p._cs.S).ctl(0).del.onclick();
  assert.ok(!p._csDirty(), 'add, then delete, on an empty store is no unsaved change');
  assert.equal(await p._csSave(), true); assert.equal(p.sent.length, 0, 'nothing is stored');
}
// Add, then delete, then save for another reason: the stored settings get no empty bin type list they did not have.
for (const stored of [{}, { bin_types: { list: [] } }]) {
  const p = await studio(stored);
  draw(p._cs.S).add(); draw(p._cs.S).ctl(0).del.onclick();
  p._cs.S.waste.calendar = 'calendar.test';
  assert.ok(p._csDirty()); assert.equal(await p._csSave(), true);
  assert.equal(p.sent[0].waste.calendar, 'calendar.test');
  assert.equal(p.sent[0].bin_types === undefined, !stored.bin_types, 'an empty list the store did not have is not written');
}
{
  const saved = { bin_types: { list: [{ words: ['groenbak'], color: 'var(--casora-color-orange, #FF9230)' }] } };
  const p = await studio(saved);
  draw(p._cs.S).add(); draw(p._cs.S).ctl(1).del.onclick();
  assert.ok(!p._csDirty(), 'add, then delete, back to the saved entries is no unsaved change');
  draw(p._cs.S).ctl(0).del.onclick();
  assert.ok(p._csDirty(), 'deleting the saved entry is an unsaved change');
  await p._csSave();
  assert.deepEqual(p.sent[0].bin_types, { list: [] }, 'deleting all saved entries stores an empty list');
}

// _iconSheet: with a callback the title and the pick are the caller's; without, the dashboard icon as before.
function sheetOf(d0, names, o) {
  const p = panelWith();
  p._flowLockScroll = noop; p._blockDrag = noop; let pane = null;
  p.shadowRoot = { appendChild: (x) => { pane = x; } };
  P._iconSheet.call(p, d0, names, o);
  const box = pane.children[1].children[1];
  const grid = box.children.find((c) => c.className === 'icongrid');
  return { p, title: box.children[0].textContent, cells: grid.children, grid };
}
const names = [{ n: 'leaf', k: '' }];
let picked = null;
const own = sheetOf(null, names, { title: 'Icon', current: 'mdi:leaf', onPick: (n) => { picked = n; } });
assert.equal(own.title, 'Icon');
const leaf = own.cells.find((c) => c.title === 'leaf');
assert.match(leaf.className, /\bon\b/, 'current icon is marked');
leaf.onclick(); assert.equal(picked, 'mdi:leaf');
own.cells[0].onclick(); assert.equal(picked, '', 'None gives an empty icon');
let set = null;
const dash = sheetOf({ id: 'd1', icon: 'mdi:leaf' }, names);
assert.equal(dash.title, 'Dashboard icon');
dash.p._setDashIcon = (dd, n) => { set = [dd.id, n]; };
dash.cells.find((c) => c.title === 'leaf').onclick();
assert.deepEqual(set, ['d1', 'mdi:leaf'], 'dashboard icons still go to _setDashIcon');
console.log('studio_bin_types ok');
