// @deckt: custom_components/casora/scripts/casora-core.js#_casoraTextSize, dashboards/casora/button_card_templates.json
// Text size (casora-core.js, _casoraTextSize): the stored size becomes the variable --casora-tz on the page root, only while a Casora
// dashboard is open, the Studio switch is on and the layout is not the phone's.   node dev/unit/text_size.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { coreCut } from './lib/core_clock.mjs';

const SRC = coreCut('// text-size:begin', '// text-size:end');

function page(path, { phone = false, stored = {} } = {}) {
  const ls = { ...stored };
  const style = { setProperty(k, v) { this[k] = String(v); }, removeProperty(k) { delete this[k]; } };
  const on = {};
  const win = { matchMedia: () => ({ matches: phone }), addEventListener: (n, f) => { (on[n] = on[n] || []).push(f); } };
  const loc = { pathname: path };
  const doc = { documentElement: { style } };
  const store = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } };
  new Function('window', 'document', 'location', 'localStorage', SRC)(win, doc, loc, store);
  return { T: win._casoraTextSize, style, loc, ls, fire: (n) => (on[n] || []).forEach((f) => f()) };
}
const dash = '/dash-x/room-a';

let p = page(dash, { stored: { casora_text_size: '130' } });
assert.equal(p.T.dashboard(true), '1', 'switch on reports the button as shown');
assert.equal(p.style['--casora-tz'], '1.3', 'stored size becomes --casora-tz on the page root');

p = page(dash, { stored: { casora_text_size: '115' } });
p.T.dashboard(true);
assert.equal(p.style['--casora-tz'], '1.15', 'middle size');

for (const bad of [undefined, '', 'abc', '99', '200']) {
  p = page(dash, bad === undefined ? {} : { stored: { casora_text_size: bad } });
  p.T.dashboard(true);
  assert.equal(p.style['--casora-tz'], undefined, 'unknown or empty value (' + bad + ') keeps 100 %');
}

p = page(dash, { stored: { casora_text_size: '130' } });
assert.equal(p.T.dashboard(false), '0', 'switch off reports no button');
assert.equal(p.style['--casora-tz'], undefined, 'switch off: no zoom');
assert.equal(Object.keys(p.style).filter((k) => k.startsWith('--')).length, 0, 'switch off leaves no style behind');

p = page(dash, { stored: { casora_text_size: '130' } });
p.T.dashboard(true);
p.loc.pathname = '/casora-studio/x';
p.fire('location-changed');
assert.equal(p.style['--casora-tz'], undefined, 'a page that is not the Casora dashboard: 100 %');
p.loc.pathname = '/dash-x/room-b';
p.fire('location-changed');
assert.equal(p.style['--casora-tz'], '1.3', 'back on the dashboard (other room): zoom again');

p = page('/casora-studio/x', { stored: { casora_text_size: '130', casora_text_dash: 'dash-x' } });
assert.equal(p.T.dashboard(true), '0', 'the Studio preview reports no button');
assert.equal(p.ls.casora_text_dash, 'dash-x', 'and leaves the stored dashboard alone');
assert.equal(p.style['--casora-tz'], undefined, 'the Studio preview draws casora_room but stays at 100 %');

p = page(dash, { phone: true, stored: { casora_text_size: '130' } });
p.T.dashboard(true);
assert.equal(p.style['--casora-tz'], undefined, 'phone layout: 100 %');

p = page(dash);
p.T.dashboard(true);
p.T.set(115);
assert.equal(p.style['--casora-tz'], '1.15', 'choosing a size applies at once');
assert.equal(p.ls.casora_text_size, '115', 'and is stored on this device');
p = page(dash, { stored: { casora_text_size: '130', casora_text_dash: 'dash-x' } });
assert.equal(p.style['--casora-tz'], '1.3', 'a reload zooms at once from the seed, before the room draws');

p = page(dash, { stored: { casora_text_size: '130' } });
p.T.dashboard(true);
assert.equal(p.T.dashboard('true'), '1', "the Studio value 'true' counts as on");
p.T.dashboard(false);
assert.equal(p.style['--casora-tz'], undefined, 'switch on then off removes the zoom');

p = page(dash, { stored: { casora_text_size: '130' } });
p.T.dashboard(true);
p.loc.pathname = '/config/dashboard';
p.fire('popstate');
assert.equal(p.style['--casora-tz'], undefined, 'Back to another HA page (popstate): 100 %');
p.loc.pathname = dash;
p.fire('popstate');
assert.equal(p.style['--casora-tz'], '1.3', 'Forward to the dashboard: zoom again');

// The media sub-row (#badges_media) takes at most 115 % like the tile row: at 130 % it overlapped tiles 1-3 by 7 px.
{
  const tpl = JSON.parse(fs.readFileSync(new URL('../../dashboards/casora/button_card_templates.json', import.meta.url), 'utf8'));
  assert.match(tpl.casora_room.extra_styles, /#badges_media\s*\{\s*zoom:\s*min\(var\(--casora-tz,\s*1\),\s*1\.15\);?\s*\}/,
    'media sub-row zoom capped at 1.15');
}
console.log('text_size ok');
