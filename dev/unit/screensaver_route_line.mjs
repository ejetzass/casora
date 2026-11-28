// The Flights screensaver's text column: the route line with cities ("Amsterdam (AMS) → London (LHR)", the code small, a side
// with no city shows its code alone, no side no line) and the airline line under the flight number ("Example Air · Type 100").
//   node dev/unit/screensaver_route_line.mjs
// @deckt: custom_components/casora/scripts/local/46-screensaver.js#flightColumnHtml,DRAW,CSS
import assert from 'node:assert/strict';
import { page, globeFiles, settle, SLOT0 } from './lib/globe_page.mjs';

const NBSP = ' ';
const show = async (fl) => {
  const R = page(globeFiles());
  Object.assign(R.flight, { time_real_departure: SLOT0 / 1000 - 4 * 3600 }, fl);
  R.start(); await settle(); R.api.update();
  return R;
};
const column = (R) => R.host.innerHTML.slice(R.host.innerHTML.indexOf('<div class="cs-meta cs-fl-meta">'));
const routeLine = (col) => { const m = col.match(/<div class="cs-cap cs-fl-route" data-no-i18n>(.*?)<\/div>/); return m ? m[1] : null; };
const airLine = (col) => { const m = col.match(/<div class="cs-fl-air" data-no-i18n>(.*?)<\/div>/); return m ? m[1] : null; };
const text = (h) => h.replace(/<[^>]+>/g, '');
const SIDES = { airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_destination_city: 'London', airport_destination_code_iata: 'LHR' };

// Route line: both sides with city and code; the code is in its own small element.
{
  const col = column(await show(SIDES)), line = routeLine(col);
  assert.ok(line, 'a route line is there');
  assert.equal(text(line), 'Amsterdam (AMS) → London (LHR)');
  assert.match(line, /<span class="cs-fl-code">\(AMS\)<\/span>/, 'the code stands in its own element');
  assert.match(line, /<span class="cs-fl-code">\(LHR\)<\/span>/);
  assert.match(col, /<div class="cs-cap cs-fl-route"[^>]*>.*<\/div><h2 data-no-i18n>XY1<\/h2>/, 'the route line stands above the flight number');
}
// A side without a city shows its code alone (each side on its own).
{
  const a = routeLine(column(await show({ ...SIDES, airport_origin_city: undefined })));
  assert.equal(text(a), 'AMS → London (LHR)');
  assert.ok(!/cs-fl-code">\(AMS/.test(a), 'a code alone has no brackets');
  const b = routeLine(column(await show({ ...SIDES, airport_destination_city: undefined })));
  assert.equal(text(b), 'Amsterdam (AMS) → LHR');
}
// Neither city: the codes alone. One side with neither city nor code: an em dash stands there (the arrow stays); on both sides: no route line.
{
  const both = routeLine(column(await show({ ...SIDES, airport_origin_city: undefined, airport_destination_city: undefined })));
  assert.equal(text(both), 'AMS → LHR');
  const none = column(await show({ airport_origin_city: undefined, airport_destination_city: undefined }));
  assert.equal(routeLine(none), null, 'no city and no code: no route line');
  assert.ok(!/cs-fl-route/.test(none), 'no empty element either');
  assert.match(none, /<h2 data-no-i18n>XY1<\/h2>/, 'the flight number stays');
  const one = routeLine(column(await show({ airport_origin_city: 'Amsterdam' })));
  assert.equal(text(one), 'Amsterdam → \u2014', 'a side with a city but no code shows the city alone; the empty side is an em dash');
  const dest = routeLine(column(await show({ airport_origin_city: undefined, airport_destination_city: 'London', airport_destination_code_iata: 'LHR' })));
  assert.equal(text(dest), '\u2014 → London (LHR)', 'an empty departure side is an em dash');
  const orig = routeLine(column(await show({ airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS', airport_destination_city: undefined })));
  assert.equal(text(orig), 'Amsterdam (AMS) → \u2014', 'an empty destination side is an em dash');
}
// City names are not translated and all data is escaped.
{
  const col = column(await show({ ...SIDES, airport_origin_city: 'Zürich <b>"x"</b> & Co', airport_origin_code_iata: 'Z<Y' }));
  const line = routeLine(col);
  assert.ok(!/<b>/.test(col), 'no markup from the data');
  assert.match(line, /Zürich &lt;b&gt;&quot;x&quot;&lt;\/b&gt; &amp; Co/, 'the city is escaped and kept as is');
  assert.match(line, /\(Z&lt;Y\)/, 'the code is escaped');
}
// Long names may wrap: nothing in the CSS clips the line or sets an ellipsis for it.
{
  const R = await show(SIDES);
  const rules = (R.S.CSS.match(/[^{}]*\.cs-fl-route[^{}]*\{[^}]*\}/g) || []).join('');
  assert.match(rules, /overflow-wrap:break-word/, 'only a very long single word may break');
  assert.ok(!/anywhere|text-overflow|nowrap|overflow:hidden|line-clamp/.test(rules), 'the route line wraps freely: ' + rules);
  assert.match(R.S.CSS, /\.cs-sv \.cs-fl-code\{[^}]*font-size:/, 'the code has a smaller size');
}

// Airline line: four cases.
{
  const col = column(await show({ airline: 'Example Air', aircraft_model: 'Type 100' }));
  assert.equal(text(airLine(col)), 'Example Air' + NBSP + '·' + NBSP + 'Type 100', 'airline and model');
  assert.match(col, /<h2 data-no-i18n>XY1<\/h2><div class="cs-fl-air"/, 'under the flight number');
  assert.ok(col.indexOf('cs-fl-air') < col.indexOf('<h3'), 'above altitude and speed');
  assert.equal(text(airLine(column(await show({ airline: 'Example Air', aircraft_model: undefined })))), 'Example Air', 'airline only');
  assert.equal(text(airLine(column(await show({ airline: undefined, aircraft_model: 'Type 100' })))), 'Type 100', 'model only');
  const none = column(await show({ airline: undefined, aircraft_model: undefined }));
  assert.equal(airLine(none), null, 'neither: no line');
  assert.ok(!/cs-fl-air/.test(none), 'no empty element');
}
// The popup's own fallbacks are reused: the short airline name leads, the type code stands in for a missing model; all escaped.
{
  const col = column(await show({ airline: 'Example Air Lines', airline_short: 'Example', aircraft_model: undefined, aircraft_code: 'T100' }));
  assert.equal(text(airLine(col)), 'Example' + NBSP + '·' + NBSP + 'T100');
  const esc = airLine(column(await show({ airline: 'A<i>&', aircraft_model: 'M"1' })));
  assert.ok(!/<i>/.test(esc) && /A&lt;i&gt;&amp;/.test(esc) && /M&quot;1/.test(esc), 'escaped: ' + esc);
}
// Airport dots on the globe keep the short code.
{
  const html = (await show({ ...SIDES, airport_origin_latitude: 50, airport_origin_longitude: 4 })).host.innerHTML;
  const dots = [...html.matchAll(/<text class="cs-gl-code"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  assert.ok(dots.length && dots.every((d) => /^[A-Z]{3}$/.test(d)), 'map labels stay codes: ' + dots);
}
console.log('screensaver_route_line: ok');
