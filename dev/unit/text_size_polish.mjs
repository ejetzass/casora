// #359/#342 follow-up, seen in the review pictures: at text size 130 % a long section heading („Energie · Diese Woche ·
// Stand 12:00 Uhr“) ran past its popup column (it inherited the card's nowrap); the check mark in the Aa menu pushed the
// chosen name to the right; the bin type's icon button looked like a second delete button beside the ×.
//   node dev/unit/text_size_polish.mjs
// @deckt: custom_components/casora/scripts/casora-core.js#_casoraTextSize,softLabel custom_components/casora/panel/casora-panel-personal.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { coreCut } from './lib/core_clock.mjs';

const read = (p) => fs.readFileSync(new URL('../../custom_components/casora/' + p, import.meta.url), 'utf8');
const core = read('scripts/casora-core.js');
const a = core.indexOf('function softLabel(text, action) {'), b = core.indexOf('\n  }\n', a);
assert.ok(a > -1 && b > a);
const label = new Function('T', 'esc', 'tone', core.slice(a, b + 4) + '; return softLabel;')({ font: 'x', blue: 'b' }, String, () => null);
assert.match(label('Energie · Diese Woche · Stand 12:00 Uhr'), /<div style="min-width:0;white-space:normal;/, 'a section heading wraps inside its column');

const el = (tag) => ({ tag, style: {}, attrs: {}, children: [], textContent: '', offsetWidth: 180,
  get firstChild() { return this.children[0] || null; },
  setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
  appendChild(c) { this.children.push(c); return c; },
  insertBefore(c, r) { this.children.splice(Math.max(0, this.children.indexOf(r)), 0, c); return c; } });
const body = el('body');
const doc = { documentElement: { style: { setProperty() {}, removeProperty() {} } }, body, querySelector: () => null, createElement: el, addEventListener() {} };
const win = { matchMedia: () => ({ matches: false }), addEventListener() {}, innerWidth: 1280, casoraTap() {},
  casoraMenuGlass: { apply() {}, enter() {}, dropTop: () => 80 } };
new Function('window', 'document', 'location', 'localStorage', 'setTimeout', coreCut('// text-size:begin', '// text-size:end'))(
  win, doc, { pathname: '/x/y' }, { getItem: (k) => (k === 'casora_text_size' ? '130' : null), setItem() {} }, () => 0);
win._casoraTextSize.open({ getBoundingClientRect: () => ({ right: 1200 }) });
const rows = body.children[0].children.filter((c) => c.tag === 'button');
assert.deepEqual(rows.map((r) => r.textContent), ['Normal', 'Größer', 'Am größten'], 'the names carry no check mark of their own');
assert.deepEqual(rows.map((r) => r.children[0].textContent), ['', '', '✓'], 'the mark stands in its own column');
assert.equal(new Set(rows.map((r) => r.children[0].style.cssText)).size, 1, 'the column is equally wide in every row');

const pers = read('panel/casora-panel-personal.js');
assert.match(pers, /icon\.className = "scpick casora-binicon"/);
assert.match(pers, /\.scpick\.casora-binicon\{[^}]*background:var\(--field\)/, 'the icon button has a field ground');
console.log('text_size_polish ok');
