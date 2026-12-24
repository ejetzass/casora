// "For how long": every „seit …“ text takes minutes and hours as casoraAgo counts them and whole 24-hour days, rounded
// down, whatever the time of day. Each place is loaded as it stands in the source.   node dev/unit/since_callers.mjs
process.env.TZ = 'Europe/Berlin';
import assert from 'node:assert/strict';
import { loadCoreAgo, coreCut } from './lib/core_clock.mjs';

const RealDate = Date;
const clock = { now: 0 };
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [clock.now])); }
  static now() { return clock.now; }
};
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null };
loadCoreAgo(window);
new Function(coreCut('// casora-offline:start', '// casora-offline:end'))();

const H = 3600000;
// Where a place shows the text, as the user reads it.
const places = {
  'offline tile': (ms) => window.casoraOfflineHtml({ since: ms }).match(/<casora-ago [^>]*>Offline · ([^<]*)</)[1],
};
// [age, text]
const AGES = [
  [H / 3, 'seit 20 Min.'],
  [23.6 * H, 'seit 1 Tag'],
  [36 * H, 'seit 1 Tag'],
  [47 * H, 'seit 1 Tag'],
  [48 * H, 'seit 2 Tagen'],
];

const wrong = [];
for (const time of ['00:30', '14:00', '23:50']) {
  clock.now = RealDate.parse('2026-10-16T' + time + ':00+02:00');
  for (const [name, text] of Object.entries(places)) {
    for (const [age, want] of AGES) {
      const got = text(clock.now - age);
      if (got !== want) wrong.push(`${name} at ${time}, ${+(age / H).toFixed(2)} h: ${got} (not ${want})`);
    }
  }
}
assert.deepEqual(wrong, []);
console.log('since_callers: ok (' + Object.keys(places).join(', ') + ')');
