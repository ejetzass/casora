// The Screensaver filter hides events on the screensavers only. The Agenda tile, the greeting (with and without the
// shared cache) and the Studio Agenda tile preview call the one title rule without the saver flag, so a title that only
// the screensaver words match stays visible there. A control with the same word in the Calendar filter proves each path
// runs the rule at all.
// @deckt: custom_components/casora/scripts/local/06-kalender.js#K.allowsTitle,K.tile,custom_components/casora/scripts/local/00-finder.js#casoraHomeNext,custom_components/casora/panel/casora-panel.js#tileStateWord,custom_components/casora/scripts/local/06a-kalender-filter.js#casoraCalendarAllows
//   node dev/unit/calendar_saver_words_stay_off_tiles.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { loadCalendars } from './lib/calendars_block.mjs';
import { loadDayWordIn } from './lib/day_word.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const local = (p) => read('custom_components/casora/scripts/local/' + p);
const finder = local('00-finder.js');
const homeNext = finder.slice(finder.indexOf('// casora-home-next:start'), finder.indexOf('// casora-home-next:end'));
const settle = () => new Promise((resolve) => setImmediate(resolve));

const now = new Date(2054, 10, 13, 10).getTime();
class ClockDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}

const SAVER = { calendar_filter_screensaver: 'meeting' };
const BOTH = { calendar_filter: 'meeting' };
const st = { 'calendar.mock_b': { state: 'off', attributes: { message: 'Meeting', start_time: '2054-11-13 15:00:00',
  end_time: '2054-11-13 16:00:00', all_day: false } } };
const api = { 'calendar.mock_b': [{ summary: 'Meeting', uid: 'uid-1', start: { dateTime: '2054-11-13T15:00:00' }, end: { dateTime: '2054-11-13T16:00:00' } }] };

// The dashboard: the Agenda tile and the greeting, with the calendar module (shared cache) or without it (fallback).
async function dashboard(settings, { cache = true } = {}) {
  const h = { states: st, callApi: (m, path) => Promise.resolve(api[path.split('?')[0].replace('calendars/', '')] || []) };
  const w = { casoraSettings: () => settings, addEventListener() {} };
  loadCalendars(w);
  const c = vm.createContext({ window: w, document: { querySelector: () => ({ hass: h, shadowRoot: { querySelectorAll: () => [] } }) },
    Date: ClockDate, setTimeout: () => 0, console });
  loadDayWordIn(c);
  vm.runInContext(local('06a-kalender-filter.js'), c);
  if (cache) vm.runInContext(local('06-kalender.js'), c);
  vm.runInContext(homeNext, c);
  const cals = { calendars: [{ entity: 'calendar.mock_b' }] };
  if (cache) { w._casoraCalendar.next(st, cals); await settle(); }
  return {
    greeting: w.casoraHomeNext({ states: st }, { casora_greeting_next: true }, new ClockDate()),
    tile: cache ? w._casoraCalendar.tile(st, cals) : null,
  };
}

for (const cache of [true, false]) {
  const kept = await dashboard(SAVER, { cache });
  const hidden = await dashboard(BOTH, { cache });
  const how = cache ? 'with the shared cache' : 'without the calendar module';
  assert.equal(kept.greeting, 'Heute 15:00 Meeting', 'greeting ' + how + ': the screensaver words do not hide it');
  assert.equal(hidden.greeting, '', 'greeting ' + how + ': the Calendar filter does (control)');
  if (cache) {
    assert.equal(kept.tile, 'Heute 15:00 · Meeting', 'Agenda tile: the screensaver words do not hide it');
    assert.equal(hidden.tile, 'Keine Termine', 'Agenda tile: the Calendar filter does (control)');
  }
}
console.log('ok Agenda tile and greeting ignore the screensaver words');

// The Studio Agenda tile preview: tileStateWord is module-private in casora-panel.js, so take its text out of the
// source (as calendar_studio_tile.mjs does). The Studio has no calendar module; the rule comes from 06a alone.
const panel = read('custom_components/casora/panel/casora-panel.js');
const fnStart = panel.indexOf('const tileStateWord = ');
assert.ok(fnStart > -1, 'tileStateWord exists');
const tileStateWordSrc = panel.slice(fnStart, panel.indexOf('\n};\n', fnStart) + 4).replace(/^const tileStateWord = /, 'return ');
const studio = (settings) => {
  const w = { casoraI18n: { t: (s) => s }, casoraDevice: { waste: () => ({ calendar: null }) } };
  new Function('window', local('06a-kalender-filter.js'))(w);
  loadCalendars(w);
  const running = { start_time: '2000-01-01 00:00:00', end_time: '2100-01-01 00:00:00', all_day: true };
  const states = { 'calendar.a': { state: 'on', attributes: { message: 'Meeting', ...running } } };
  const word = new Function('window', tileStateWordSrc)(w);
  return word('casora_calendar', { variables: { calendars: [{ entity: 'calendar.a' }] } }, null, states, { states }, settings);
};
assert.equal(studio(SAVER), 'Meeting', 'Studio Agenda tile preview: the screensaver words do not hide it');
assert.equal(studio(BOTH), 'No events', 'Studio Agenda tile preview: the Calendar filter does (control)');
console.log('ok Studio Agenda tile preview ignores the screensaver words');
