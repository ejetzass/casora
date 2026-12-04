// Screensaver filter on top of the exported decisions: with saver, the title is allowed when the same call without
// saver allows it AND no screensaver word matches. The screensaver words use the plain word rule only; a recorded
// decision never speaks for them. Without saver the screensaver words change nothing.
// @deckt: custom_components/casora/scripts/local/06a-kalender-filter.js#casoraCalendarAllows
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../../custom_components/casora/scripts/local/06a-kalender-filter.js', import.meta.url), 'utf8');
const window = { addEventListener() {} };
vm.runInContext(src, vm.createContext({ window, console }));
const allows = window.casoraCalendarAllows;

// Independent oracle for the documented word rule: whole words (letters, marks, digits), phrase order, case and
// punctuation ignored, ü and u + combining diaeresis alike.
const tokens = (s) => String(s).normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const wordsMatch = (title, list) => {
  const hay = ' ' + tokens(title).join(' ') + ' ';
  return String(list).split(',').some((raw) => { const w = tokens(raw); return w.length > 0 && hay.includes(' ' + w.join(' ') + ' '); });
};

// Seeded random titles from a small word pool.
let seed = 817;
const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); };
const pool = ['Naam', 'naam', 'vrij', 'Vrij', 'VRIJ', 'Termin', 'Arzt', 'Zahn-Arzt', 'Müller', 'Müller', 'Café', 'Kino', 'a', 'b', '2025', 'xé'];
const seps = [' ', ' ', '-', ', ', ' (', ') ', '.', '!! ', '  '];
const randomTitle = () => { let s = ''; for (let i = 0, n = 1 + rnd(4); i < n; i++) s += (i ? seps[rnd(seps.length)] : '') + pool[rnd(pool.length)]; return s; };
const fixed = ['Arzttermin', 'Mittagessen', 'Einkaufen', 'Kino', 'Naam vrij', 'Vrij Naam', 'Naam-vrij (ochtend)', 'Termin-bbbbbb ffffff',
  'Müller vrij', 'Müller vrij', 'Homeoffice', 'Zahn Arzt', 'Plan b', 'Take a break', ''];
const titles = fixed.concat(Array.from({ length: 1000 }, randomTitle));

// [calendar_filter, calendar_filter_screensaver]
const pairs = [['', ''], ['', 'naam vrij'], ['naam vrij', ''], ['kino', 'naam vrij'], ['kino, arzt', 'müller, vrij naam'],
  ['naam vrij, kino', 'naam, vrij'], ['naam vrij', 'naam vrij'], ['zahn arzt', 'zahn-arzt, müller'], [' , ,-', ' ,'], ['a, b', '2025, café, xé'],
  ['vrij', 'naam vrij, vrij naam, arzt']];

// Recorded decisions: none; one that clears every filter word of the event (matches: []) while its entries list
// even holds the screensaver words; one that names the filter words.
const decisionFor = (title, filter, saver, kind) => {
  if (kind === 'none') return {};
  const list = (t) => String(t).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  const matches = kind === 'clears' ? [] : list(filter).filter((e) => wordsMatch(title, e));
  return { attrs: { casora_filter_match: { entries: list(filter).concat(list(saver)), events: { u1: { title, matches } }, message: { title, matches } } } };
};

let cases = 0, hidden = 0;
for (const [filter, saver] of pairs) for (const title of titles) for (const kind of ['none', 'clears', 'names']) for (const way of ['uid', 'message']) {
  const s = { calendar_filter: filter, calendar_filter_screensaver: saver };
  const bare = { calendar_filter: filter };
  const { attrs } = decisionFor(title, filter, saver, kind);
  const uid = way === 'uid' ? 'u1' : undefined;
  const base = allows(title, s, attrs, uid);
  const withSaver = allows(title, s, attrs, uid, true);
  const expected = base && !wordsMatch(title, saver);
  const at = JSON.stringify({ title, filter, saver, kind, way });
  assert.equal(withSaver, expected, 'with saver: ticket-71 answer and no screensaver word ' + at);
  assert.equal(base, allows(title, bare, attrs, uid), 'without saver the screensaver words change nothing ' + at);
  assert.equal(allows(title, bare, attrs, uid, true), base, 'saver with an empty screensaver field changes nothing ' + at);
  if (kind === 'none') assert.equal(base, !wordsMatch(title, filter), 'plain rule without a decision ' + at);
  cases++; if (!withSaver) hidden++;
}
assert.ok(hidden > 1000 && hidden < cases, 'the sample both hides and shows many titles (' + hidden + '/' + cases + ')');
console.log('ok Screensaver filter is the union of ticket rule and screensaver words (' + cases + ' cases, ' + hidden + ' hidden)');
