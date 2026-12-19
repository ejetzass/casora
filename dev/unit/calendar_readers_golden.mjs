// Golden rows: one fake Home Assistant answer gives the waste check, the waste tile and the meal plan the same output as
// before they read the calendar store, and each asks Home Assistant once for its own window (400 days, 7 days).
// @deckt: custom_components/casora/scripts/local/00-finder.js#casoraWasteScan,casoraWasteJudge,custom_components/casora/scripts/local/06-abfall-fetch.js,custom_components/casora/scripts/local/03-popups.js#R.loadCal
//   node dev/unit/calendar_readers_golden.mjs
process.env.TZ = 'Pacific/Auckland'; // the device zone is not the Display zone (Amsterdam below)
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { loadDayWord } from './lib/day_word.mjs';
import { calendarConnectionFromApi } from './lib/calendar_window.mjs';

const read = (p) => fs.readFileSync(new URL('../../custom_components/casora/scripts/local/' + p, import.meta.url), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));
const iso = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

globalThis.window = globalThis;
globalThis.document = { querySelector: () => null };
globalThis.addEventListener = () => {};
globalThis.dispatchEvent = () => {};
globalThis.localStorage = { getItem: () => null, setItem() {} };
new Function(read('../casora-time.js'))(window);
new Function(read('00-finder.js'))();
new Function(read('06-abfall-fetch.js'))();
window.casoraDevice.keyAny = () => 'calendar.mock_meal';
loadDayWord(window);

const WASTE = 'calendar.mock_waste', MEAL = 'calendar.mock_meal';
const answer = {
  [WASTE]: [{ summary: 'GFT', start: { date: iso(1) }, end: { date: iso(2) } }, { summary: 'PMD', start: { date: iso(2) }, end: { date: iso(3) } }, { summary: 'Restafval', start: { date: iso(300) }, end: { date: iso(301) } }],
  [MEAL]: [
    { summary: 'Lasagne', description: 'Total Time: 3600', start: { date: iso(3) }, end: { date: iso(4) } },
    { summary: 'Kürbissuppe', description: 'Total Time: 1800', start: { dateTime: iso(1) + 'T12:00:00' }, end: { dateTime: iso(1) + 'T13:00:00' } },
  ],
};
const requests = [];
const hass = {
  config: { time_zone: 'Europe/Amsterdam' }, locale: { time_zone: 'server' }, entities: {},
  states: { [WASTE]: { state: 'off', attributes: {} }, [MEAL]: { state: 'off', attributes: {} } },
  callApi: async (_m, path) => { requests.push(path); return answer[path.split('?')[0].replace('calendars/', '')]; },
};
calendarConnectionFromApi(hass);
const days = (path) => { const q = new URLSearchParams(path.slice(path.indexOf('?') + 1)); return Math.round((Date.parse(q.get('end')) - Date.parse(q.get('start'))) / 86400000); };
const askedFor = (id) => requests.filter((p) => p.startsWith('calendars/' + id + '?'));

// Waste check: three of three titles are bin words, so the calendar is a Waste calendar; a repeat scan changes nothing.
assert.equal(await window.casoraWasteScan(hass, [WASTE]), true, 'waste check: the first scan changes the verdict');
assert.equal(window.casoraWasteCalendar(hass, WASTE, null), true, 'waste check: verdict');
assert.equal(await window.casoraWasteScan(hass, [WASTE]), false, 'waste check: a repeat scan is unchanged');

// Waste tile: the 400 days ahead are kept for the tile and the popups, and the pickup dates come from them.
for (let i = 0; i < 3; i++) window._casoraTrashFetch(hass, WASTE);
await settle();
assert.equal(window._casoraTrashCal.id, WASTE, 'waste tile: stored for the calendar');
assert.deepEqual(window._casoraTrashCal.ev.map((e) => e.summary), ['GFT', 'PMD', 'Restafval'], 'waste tile: events');
const bin = (label, re) => ({ id: 'sensor.none_' + label, label, re });
const dates = window.casoraDevice.wasteDates(hass, { calendar: WASTE, today: iso(0), bins: [bin('GFT', /GFT/), bin('Rest', /Restafval/)] });
assert.deepEqual(dates.map((x) => x.dates.map((d) => d.getDate() + '.' + d.getMonth())), [[iso(1)], [iso(300)]].map((a) => a.map((s) => { const d = new Date(s + 'T00:00:00'); return d.getDate() + '.' + d.getMonth(); })), 'waste tile: pickup dates');
assert.equal(askedFor(WASTE).filter((p) => days(p) === 400).length, 1, 'waste tile: one 400-day request, however often it renders');

// Meal plan: the 7 days as dishes, sorted by day, with the time from the description.
globalThis.casoraDevice.keyAny = () => MEAL;
const src = read('03-popups.js');
const a = src.indexOf('// ── Küche: Rezept der Woche'), b = src.indexOf('\n})();', a);
assert.ok(a > -1 && b > a, 'recipe module found');
window._casoraUI = { v3: () => true, esc: String };
window._casoraHH = { on: () => true, label: (t) => t, layout: (o) => o };
window.casoraSvc = () => ({});
globalThis.document = { querySelector: (s) => (s === 'home-assistant' ? { hass, shadowRoot: null } : null) };
vm.runInContext(src.slice(a, b + 6), vm.createContext({ window, document, setTimeout, console, Date, JSON, Math }));
const R = window._casoraRecipe;
for (let i = 0; i < 3; i++) R.loadCal(hass);
await settle();
assert.deepEqual(R.cal.list.map((x) => [x.name, x.min, x.when.getHours()]), [['Kürbissuppe', 30, 12], ['Lasagne', 60, 12]], 'meal plan: rows');
assert.equal(R.cal.err, false, 'meal plan: no error');
assert.equal(askedFor(MEAL).filter((p) => days(p) === 7).length, 1, 'meal plan: one 7-day request, however often it renders');
// The meal plan window starts at midnight of the Display zone, like the store's own day drops, not at the device's midnight.
// The waste window starts there or up to a day earlier (the Home zone's today must be inside it, whatever the device's zone).
const startOf = (id, n) => new URLSearchParams(askedFor(id).find((p) => days(p) === n).split('?')[1]).get('start');
const dayStart = new Date(window.casoraDayStart(Date.now(), hass, 0)).toISOString();
assert.equal(startOf(MEAL, 7), dayStart, 'meal plan: the window starts at the Display zone midnight');
const wasteStart = Date.parse(startOf(WASTE, 400));
assert.ok(wasteStart <= Date.parse(dayStart) && wasteStart >= Date.parse(dayStart) - 86400000, 'waste tile: the window starts at the Display zone midnight or up to a day before');
console.log('calendar_readers_golden: ok');
