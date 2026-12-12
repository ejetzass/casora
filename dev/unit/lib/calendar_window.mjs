// Loads window.casoraCalendarWindow (00-finder.js, the calendar popup's request bounds) and the Display zone helpers it
// needs (casora-time.js) into a vm context that runs 06-kalender.js. For the calendar tests that load the popup.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (f) => fs.readFileSync(new URL('../../../' + f, import.meta.url), 'utf8');
const finder = read('custom_components/casora/scripts/local/00-finder.js');
const timeSource = read('custom_components/casora/scripts/casora-time.js');

export function calendarWindowBlock() {
  const a = finder.indexOf('  // The default calendar fetch window'), b = finder.indexOf('  function wasteWindowKey');
  assert.ok(a > 0 && b > a, 'casoraCalendarWindow found in 00-finder.js');
  return finder.slice(a, b);
}

export function loadCalendarWindowIn(ctx) {
  vm.runInContext(timeSource, ctx);
  vm.runInContext(calendarWindowBlock(), ctx);
  return ctx.window.casoraCalendarWindow;
}
