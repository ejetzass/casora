// Shared by the flights unit tests: Casora core's own clock code, taken from casora-core.js as it stands (the clock
// formatter and the 12/24-hour rule), so the tests run the real formatting, not a copy of it.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const CORE = fs.readFileSync(new URL('../../custom_components/casora/scripts/casora-core.js', import.meta.url), 'utf8');

const clockFn = () => {
  const start = 'window.casoraClockText = function (hass, use12, now) {';
  const a = CORE.indexOf(start);
  assert.ok(a > 0, 'casoraClockText missing in casora-core.js');
  return CORE.slice(a, CORE.indexOf('\n    };', a) + '\n    };'.length);
};
const use12Fn = () => {
  const a = CORE.indexOf('  function use12Of(h) {');
  assert.ok(a > 0, 'use12Of missing in casora-core.js');
  const end = CORE.indexOf('window.casoraUse12 = use12Of;', a) + 'window.casoraUse12 = use12Of;'.length;
  return CORE.slice(a, end);
};

export const CORE_CLOCK = clockFn() + '\n' + use12Fn();
