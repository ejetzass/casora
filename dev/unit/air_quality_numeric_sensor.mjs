// #384: a CO₂ sensor (ppm) picked as the room's „Air quality“ with no reading under „Popup detail“: the badge showed the
// bare number without a word or colour, and its tap opened the climate popup on the temperature wheel with no CO₂
// anywhere. The badge and the popup rated the quality sensor only by a word in its state. Expected: a numeric quality
// sensor of a reading with known limits (CO₂, PM, VOC, NO₂, CO) counts as one of the readings (window.casoraAqSensors,
// 01-basis.js): the badge says the word in its colour, the popup opens on the air quality wheel with that reading and
// lists it. A number without known limits (a bare score) and a word state stay as they were. Invented entities.
//   node dev/unit/air_quality_numeric_sensor.mjs
// @deckt: dashboards/casora/button_card_templates.json#casora_climate_popup,casora_badge_air_quality custom_components/casora/scripts/local/01-basis.js#casoraAqSensors
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ROOT = new URL('../../', import.meta.url).pathname;
const T = JSON.parse(fs.readFileSync(ROOT + 'dashboards/casora/button_card_templates.json', 'utf8'));
const cut = (s) => s.replace(/^\s*\[\[\[|\]\]\]\s*$/g, '');
const S = (state, dc, unit, name) => ({ state: String(state), attributes: { device_class: dc, unit_of_measurement: unit, friendly_name: name || 'Testraum ' + dc } });

// The helper as the dashboard loads it (01-basis.js sets it on window).
const win = {};
{
  const src = fs.readFileSync(ROOT + 'custom_components/casora/scripts/local/01-basis.js', 'utf8');
  const a = src.indexOf('// aq-sensors:begin'), b = src.indexOf('// aq-sensors:end');
  assert.ok(a > -1 && b > a, 'window.casoraAqSensors between its markers in 01-basis.js');
  new Function('window', src.slice(a, b))(win);
}
const AQ = win.casoraAqSensors;
assert.equal(typeof AQ, 'function');

const CO2 = 'sensor.testraum_monitor_kohlendioxid';
const base = (co2) => ({
  'sensor.qa_temp': S(21.4, 'temperature', '°C'), 'sensor.qa_hum': S(55, 'humidity', '%'),
  [CO2]: S(co2, 'carbon_dioxide', 'ppm', 'Testraum Monitor Kohlendioxid'),
  'sensor.qa_pm': S(4, 'pm25', 'µg/m³'), 'sensor.qa_score': { state: '17', attributes: {} },
  'sensor.qa_word': { state: 'good', attributes: {} },
});

// ── Helper ──
{
  const st = base(1933);
  assert.deepEqual(AQ([], CO2, st), [CO2], 'a numeric CO₂ quality sensor is a reading');
  assert.deepEqual(AQ(['sensor.qa_pm'], CO2, st), [CO2, 'sensor.qa_pm'], 'in front of the listed readings');
  assert.deepEqual(AQ([CO2, 'sensor.qa_pm'], CO2, st), [CO2, 'sensor.qa_pm'], 'not twice when it is listed already');
  assert.deepEqual(AQ(['sensor.qa_pm'], 'sensor.qa_word', st), ['sensor.qa_pm'], 'a word state is no reading');
  assert.deepEqual(AQ([], 'sensor.qa_score', st), [], 'a number without known limits is no reading');
  assert.deepEqual(AQ(null, null, st), [], 'no list, no quality sensor');
  assert.deepEqual(AQ([], CO2, { [CO2]: S('unavailable', 'carbon_dioxide', 'ppm') }), [], 'an offline sensor is no reading');
  assert.deepEqual(AQ([], 'sensor.qa_temp', st), [], 'a temperature is no air quality reading');
}

// ── Badge (casora_badge_air_quality): word and colour ──
{
  const B = T.casora_badge_air_quality;
  const name = cut(B.name), color = cut(B.styles.card.find((x) => x['--casora-icon-color'])['--casora-icon-color']);
  const w = { casoraAqSensors: AQ, casoraEsc: String, casoraBadgeOffline: (s) => /^(unavailable|unknown)$/.test(String(s)), casoraBadgeOfflineName: (t) => t + ' offline', casoraBadgeOfflineColor: 'off' };
  const run = (body, id, states, sensors) => new Function('entity', 'states', 'hass', 'variables', 'window', body)(
    { entity_id: id, ...states[id] }, states, { formatEntityState: (e) => e.state + ' ' + (e.attributes.unit_of_measurement || '') }, { sensors, entity_quality: id }, w);
  const sub = (html) => (/badge-sub">([^<]*)</.exec(html) || [])[1];
  for (const [ppm, word, tone] of [[612, 'Ausgezeichnet', 'excellent'], [1200, 'Mäßig', 'moderate'], [1933, 'Schlecht', 'poor'], [6128, 'Sehr schlecht', 'bad']]) {
    const st = base(ppm);
    assert.equal(sub(run(name, CO2, st, [])), word, ppm + ' ppm: the badge says „' + word + '“, not the bare number');
    assert.equal(run(color, CO2, st, []), 'var(--casora-badge-air-quality-' + tone + '-color)', ppm + ' ppm: the badge has its colour');
  }
  const st = base(1933);
  assert.equal(sub(run(name, 'sensor.qa_word', st, [])), 'Good ', 'a word state stays the state text');
  assert.equal(sub(run(name, 'sensor.qa_score', st, [])), '17 ', 'a bare score stays as it was');
}

// ── Popup (casora_climate_popup): the wheel and the readings ──
{
  const body = cut(T.casora_climate_popup.tap_action.casora_popup.content);
  const seen = [], groups = [];
  const UI = { soft: () => true, v3: () => true, esc: String,
    stage: (t, o) => { seen.push([t, o]); return '<stage ' + t + '>'; }, line: (m, r) => m + (r.length ? ' · ' + r.join(' · ') : ''),
    hero: () => '<hero>', group: (rows, l) => { groups.push(rows); return l + ':' + rows.map((r) => r.entity).join(','); }, label: (t) => '<l>' + t, legend: () => '', more: () => '', note: () => '' };
  const w = { _casoraUI: UI, casoraLocale: () => 'de-DE', _casoraHH: { layout: (o) => o }, casoraAqSensors: AQ };
  const run = (own, states, vars) => {
    seen.length = 0; groups.length = 0;
    new Function('entity', 'states', 'hass', 'variables', 'window', body)({ entity_id: own, ...states[own] }, states, { language: 'de' },
      Object.assign({ entity_temp: 'sensor.qa_temp', entity_humidity: 'sensor.qa_hum', sensors: [], room_name: 'Testraum' }, vars), w);
    return { stage: seen[seen.length - 1], rows: groups.flat().map((r) => r.entity), text: JSON.stringify(seen) };
  };
  // Tap on the air quality badge: its entity is the CO₂ sensor.
  let p = run(CO2, base(6128), { entity_quality: CO2 });
  assert.ok(/6\.128|6128/.test(p.text), 'the wheel shows the CO₂ reading, got ' + p.text.slice(0, 300));
  assert.ok(!(p.stage[0] === 'chart' && p.stage[1].unit === '°'), 'not the temperature wheel');
  assert.ok(/Sehr schlecht/.test(p.text), 'rated „Sehr schlecht“');
  p = run(CO2, base(612), { entity_quality: CO2 });
  assert.ok(/612/.test(p.text) && /Ausgezeichnet/.test(p.text), 'a good CO₂ reading has the wheel too');
  // Tap on the temperature badge of the same room: the temperature keeps the wheel, CO₂ is one of the readings.
  p = run('sensor.qa_temp', base(1933), { entity_quality: CO2 });
  assert.equal(p.stage[0], 'chart');
  assert.equal(p.stage[1].unit, '°', 'the temperature badge keeps its wheel');
  assert.ok(p.rows.includes(CO2), 'CO₂ among the readings, got ' + p.rows);
  // Unchanged: a bare score falls back to the temperature (d03-04), a word keeps the air quality wheel.
  p = run('sensor.qa_score', base(1933), { entity_quality: 'sensor.qa_score' });
  assert.equal(p.stage[1].unit, '°', 'a number without known limits: temperature as before');
  p = run('sensor.qa_word', base(1933), { entity_quality: 'sensor.qa_word' });
  assert.equal(p.stage[0], 'status');
  assert.equal(p.stage[1].text, 'Gut');
}
console.log('air_quality_numeric_sensor: ok');
