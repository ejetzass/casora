// @deckt: custom_components/casora/scripts/local/06-abfall-fetch.js
// The waste fetch lives in 06-abfall-fetch.js, not in the casora_trash template; the module is in MODULES.
//   node dev/unit/waste_fetch_module.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { calendarConnectionFromApi } from './lib/calendar_window.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const T = JSON.parse(read('dashboards/casora/button_card_templates.json'));
const tile = T.casora_trash.state_display;
assert.ok(!/_casoraTrashFetch\s*=/.test(tile) && !tile.includes('callApi'), 'template holds no fetch');
assert.ok(tile.includes('_casoraTrashFetch?.('), 'template only calls it');
assert.ok(/'06-abfall-fetch'/.test(read('custom_components/casora/scripts/casora-local.js')), 'module in MODULES');

globalThis.window = globalThis;
globalThis.dispatchEvent = () => {};
new Function(read('custom_components/casora/scripts/casora-time.js'))(window);
new Function(read('custom_components/casora/scripts/local/00-finder.js'))();
new Function(read('custom_components/casora/scripts/local/06-abfall-fetch.js'))();
assert.equal(typeof window._casoraTrashFetch, 'function');
const hass = calendarConnectionFromApi({ states: { 'calendar.a': {} }, callApi: () => Promise.resolve([{ summary: 'x', start: { date: '2054-01-01' }, end: { date: '2054-01-02' } }]) });
let asked = null;
const subscribe = hass.connection.subscribeMessage;
hass.connection.subscribeMessage = (cb, msg, o) => { asked = msg; return subscribe(cb, msg, o); };
window._casoraTrashFetch(hass, 'calendar.a');
await new Promise((r) => setImmediate(r));
assert.equal(asked.entity_id, 'calendar.a', 'reads the calendar from the store');
assert.equal(Math.round((Date.parse(asked.end) - Date.parse(asked.start)) / 86400000), 400, '400 days ahead');
assert.equal(window._casoraTrashCal.id, 'calendar.a');
assert.equal(window._casoraTrashCal.ev[0].summary, 'x');
console.log('waste_fetch_module: ok');
