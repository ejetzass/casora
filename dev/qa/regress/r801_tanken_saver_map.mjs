// @zustand: arbeit
// @parallel: ui
// @deckt: custom_components/casora/scripts/local/46a-tanken-saver.js custom_components/casora/scripts/local/12a-live-map.js
// The Tanken screensaver shows HA's street map under its stations (the shared <casora-live-map>, a kept node): it reaches
// its ok state, the price labels sit on exactly the listed stations (5 landscape, 3 portrait) clear of the OSM credit, and the
// ha-map node is the same object after a clock minute, a price change and a fuel type turn. Prior art: r800 (flights).
// The fuel prices are faked in this browser only (made-up stations around made-up coordinates); nothing is saved in HA.
import { open, casoraDashboards, dashboard, check, need, finish, fakeStates, usePage } from './lib.mjs';

const all = await casoraDashboards();
const desk = all.find((d) => !d.mobile && d.url === 'qa-arbeit') || all.find((d) => !d.mobile);
await need('a Casora dashboard', desk, all.map((d) => d.url));

// Six open stations, prices 1.70 .. 1.75, spread around the center (x east, y north, km).
const stations = (add) => [[1.70, 1.0, 0.5], [1.71, -1.8, 1.2], [1.72, 2.6, -1.4], [1.73, -0.9, -2.2], [1.74, 3.4, 2.0], [1.75, -3.0, -0.4]]
  .map(([p, x, y], i) => ({ n: 'Station ' + (i + 1), b: '', p: Math.round((p + add) * 1000) / 1000, o: true, d: 1 + i * 0.7, x, y }));
const sensor = (fuel, add) => ({ state: String(1.7 + add), attributes: { fuel, source: 'tankerkoenig', radius_km: 5, origin: 'home', center: [50.1, 8.6], stations: stations(add) } });
const set = (add) => fakeStates(page0, { 'sensor.casora_tanken_zuhause_e10': sensor('e10', add), 'sensor.casora_tanken_zuhause_e5': sensor('e5', add + 0.06) }, { sticky: true });
let page0 = null;

const { page } = await open({ width: 1280, height: 720, theme: 'Casora' });
page0 = page; usePage(page);
await dashboard(page, desk.url);
await need('the Tanken module and the live map element', await page.waitForFunction(() => !!(window._casoraTank && window._casoraTank.hm && window._casoraLiveMap && window._casoraSaver), null, { timeout: 30000 }).then(() => true, () => false));
await set(0);

// Mounted as the core does, into a box of its own; w x h picks the layout. Date.now is moved to turn the minute and the fuel type.
await page.evaluate(() => {
  const real = Date.now.bind(Date);
  window.__qaOff = 0; Date.now = () => real() + window.__qaOff;
});
const mount = (w, h) => page.evaluate(([w, h]) => {
  const ha = document.querySelector('home-assistant'), S = window._casoraSaver;
  const host = document.createElement('div');
  host.id = 'qa-tanken-saver'; host.style.cssText = 'position:fixed;left:0;top:0;width:' + w + 'px;height:' + h + 'px;z-index:99999;container-type:size';
  host.setAttribute('data-casora-window', ''); document.body.appendChild(host);
  window.__qaSaver = S.mount(host, 'tanken', { context: () => ({ hass: ha.hass, now: new Date(Date.now()), vars: {} }) });
}, [w, h]);
const look = () => page.evaluate(() => {
  const el = document.querySelector('#qa-tanken-saver casora-live-map'), m = el && el.querySelector('ha-map');
  if (el && m && !window.__qaSame) window.__qaSame = { el, m };
  const att = m && m.shadowRoot && m.shadowRoot.querySelector('.maplibregl-ctrl-attrib, .leaflet-control-attribution');
  const ar = att && att.getBoundingClientRect();
  const pins = [...(el ? el.querySelectorAll('.ct-pin') : [])].map((p) => p.getBoundingClientRect());
  const over = ar && pins.some((r) => r.left < ar.right && r.right > ar.left && r.top < ar.bottom && r.bottom > ar.top);
  const root = document.querySelector('#qa-tanken-saver');
  return { el: !!el, state: el && el.getAttribute('data-state'), same: !!(el && m && window.__qaSame.el === el && window.__qaSame.m === m), connected: !!(m && m.isConnected),
    pins: pins.length, over: !!over, plain: !el, head: ((root && root.textContent.match(/Super E5|Super E10/)) || [])[0] };
});
const ok = async (tag) => { let v = null; for (let i = 0; i < 60; i++) { v = await look(); if (v.state === 'ok' || v.plain) break; await page.waitForTimeout(500); } await page.waitForTimeout(800); return look(); };

for (const [tag, w, h, n] of [['landscape', 1280, 720, 5], ['portrait', 600, 1000, 3]]) {
  await page.evaluate(() => { window.__qaOff = (Math.ceil(Date.now() / 900000) * 900000 - Date.now()) + 1000; });
  await mount(w, h);
  let v = await ok(tag);
  await check(tag + ': the map reaches the ok state (not the plain drawing)', v.el && v.state === 'ok', v);
  await check(tag + ': ' + n + ' price labels, none over the OSM credit', v.pins === n && !v.over, v);
  const head0 = v.head;
  await page.evaluate(() => { window.__qaOff += 61000; window.__qaSaver.update(); });
  v = await look();
  await check(tag + ': the ha-map node is the same after a clock minute', v.same && v.connected, v);
  await set(0.01);
  await page.evaluate(() => window.__qaSaver.update());
  v = await look();
  await check(tag + ': the ha-map node is the same after a price change', v.same && v.connected, v);
  await page.evaluate(() => { window.__qaOff += 300000; window.__qaSaver.update(); });
  await page.waitForTimeout(800);
  v = await look();
  await check(tag + ': the ha-map node is the same after a fuel type turn (the headline changed)', v.same && v.connected && v.head && v.head !== head0 && v.pins === n && !v.over, { ...v, head0 });
  await page.evaluate(() => { window.__qaSaver.destroy(); document.getElementById('qa-tanken-saver').remove(); delete window.__qaSame; });
}
await finish();
