// The Flights screensaver's text column is built in two groups so the shape of the screen can lay it out: group A (route line, flight
// number, airline line, units) and group B (progress, time left, arrival). Time left and the arrival block share one row element, so a
// landscape screen can put them side by side. All flight text still comes from the shared helpers; this adds no text of its own.
// The map's size per screen shape is tested in screensaver_flat_map.mjs.
//   node dev/unit/screensaver_flights_text_column.mjs
// @deckt: custom_components/casora/scripts/local/46-screensaver.js#flightColumnHtml,CSS
import assert from 'node:assert/strict';
import { page, globeFiles, settle, SLOT0 } from './lib/globe_page.mjs';

const R = page(globeFiles());
Object.assign(R.flight, { time_real_departure: SLOT0 / 1000 - 4 * 3600 });
R.start(); await settle(); R.api.update();
const html = R.host.innerHTML;
const col = html.slice(html.indexOf('<div class="cs-meta cs-fl-meta">'));
const at = (s) => { const i = col.indexOf(s); assert.ok(i > 0, s + ' is in the column'); return i; };

// Group A, then group B, in the text column's order.
const a = at('<div class="cs-fl-a">'), b = at('<div class="cs-fl-b">');
assert.ok(a < b, 'group A before group B');
assert.ok(at('<h2 data-no-i18n>XY1</h2>') > a && at('<h2 data-no-i18n>XY1</h2>') < b, 'the flight number is in group A');
assert.ok(at('<h3') > a && at('<h3') < b, 'the units are in group A');
assert.ok(at('<span data-flights-bar') > b, 'the progress bar is in group B');
// Time left and the arrival block in one row element, in this order.
const pair = col.match(/<div class="cs-fl-pair">(.*)$/);
assert.ok(pair, 'a row for time left and arrival');
assert.ok(pair[1].indexOf('Restzeit') >= 0 && pair[1].indexOf('class="cs-fl-arr"') > pair[1].indexOf('Restzeit'), 'time left, then the arrival block, in the row');
assert.ok(col.indexOf('<div class="cs-fl-pair">') > at('<div class="cs-tt">'), 'the row sits under the progress row');
// Landscape: side by side; portrait: one under the other (in a rule for a box taller than wide).
const css = R.S.CSS;
assert.match(css.match(/\.cs-sv \.cs-fl-pair\{[^}]*\}/)[0], /display:grid/, 'landscape: side by side');
assert.match(css, /@container \(aspect-ratio < 1\)\{[^@]*\.cs-sv \.cs-fl-pair\{display:block/, 'portrait: under each other');
// No text of the saver is smaller than 19 units (u(n) = n / 8.2 cqmin).
for (const m of css.matchAll(/\.cs-fl[\w-]*[^{}]*\{[^}]*font-size:([\d.]+)cqmin/g)) assert.ok(+m[1] * 8.2 >= 18.95, 'flights text at least 19 units: ' + m[0].slice(0, 80));
console.log('screensaver_flights_text_column ok');
