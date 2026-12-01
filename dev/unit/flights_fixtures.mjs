// Shared by the flights unit tests: Casora core's own clock formatter, taken from casora-core.js as it stands, so the
// tests run the real formatting, not a copy of it.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const CORE = fs.readFileSync(new URL('../../custom_components/casora/scripts/casora-core.js', import.meta.url), 'utf8');

const clockFn = () => {
  const start = 'window.casoraClockText = function (hass, use12, now) {';
  const a = CORE.indexOf(start);
  assert.ok(a > 0, 'casoraClockText missing in casora-core.js');
  return CORE.slice(a, CORE.indexOf('\n    };', a) + '\n    };'.length);
};
export const CORE_CLOCK = clockFn();
