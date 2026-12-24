// @zustand: arbeit
// @parallel: ui
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js#routeOf,drawMaplibre,drawLeaflet,paintRoute,defineElement custom_components/casora/scripts/local/53-flights.js#sec
// The flight popup's map: HA's ha-map through the shared map loader, with the route (the flown part and the part still to
// fly) and the aircraft turned to its heading. With WebGL2 they are MapLibre layers; without it (a tablet, hardware
// acceleration off) HA falls back to Leaflet and the same route data is drawn with L.geoJSON on that map. The flight is
// faked in this browser only (made-up flight number, public airports); nothing is saved in HA. Prior art: r624.
// The Flights screensaver puts the same map on its page: the ha-map node is the same object after a clock minute and a position
// update (the screensaver core updates in place), and another flight gets a new one.
import { open, casoraDashboards, dashboard, check, need, finish, fakeStates, usePage } from './lib.mjs';

const all = await casoraDashboards();
const desk = all.find((d) => !d.mobile && d.url === 'qa-arbeit') || all.find((d) => !d.mobile);
await need('a Casora dashboard', desk, all.map((d) => d.url));

const MADE_UP = 'sensor.qa_flight_tracker_additional_tracked';
let SID = MADE_UP;
const at = (min) => Math.round((Date.now() + min * 60000) / 1000);
const flight = (lat = 46, alt = 33000, id = 'qa-f1') => ({ id, flight_number: 'XY123', callsign: 'TST123', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: lat, longitude: -2, altitude: alt, ground_speed: 440, heading: 215, airline_short: 'Testair', aircraft_model: 'Boeing 737-800',
  airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AAA', airport_origin_latitude: 52.31, airport_origin_longitude: 4.76, airport_origin_timezone_offset: 3600,
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'BBB', airport_destination_latitude: 38.77, airport_destination_longitude: -9.13, airport_destination_timezone_offset: 0,
  time_scheduled_departure: at(-100), time_real_departure: at(-90), time_scheduled_arrival: at(110), time_estimated_arrival: at(120) });

const run = async (tag, webgl) => {
  const { page, context } = await open({ width: 1440, height: 900, theme: 'Casora' });
  usePage(page);
  if (!webgl) {
    await context.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : get.call(this, type, ...rest); };
      if (window.OffscreenCanvas) {
        const og = OffscreenCanvas.prototype.getContext;
        OffscreenCanvas.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : og.call(this, type, ...rest); };
      }
    });
  }
  await dashboard(page, desk.url);
  await need(tag + ': WebGL2 is ' + (webgl ? 'on' : 'off') + ' in this browser', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')) === webgl);
  const mods = await page.waitForFunction(() => !!window._casoraFlights && !!window._casoraFlightsMap && !!window._casoraUI, null, { timeout: 30000 }).then(() => true, () => false);
  await need(tag + ': the flights module and the map module', mods, await page.evaluate(() => ({ f: !!window._casoraFlights, m: !!window._casoraFlightsMap, ui: !!window._casoraUI, mods: window.casoraLocalModules && window.casoraLocalModules.all.slice(-2) })));

  // FlightRadar24's tracked-flights sensor, faked: a registry entry for the finder, the state with one live flight.
  // (A house that already has a FlightRadar24 source keeps it: the finder takes the first by sorted entity ID.)
  SID = await page.evaluate((sid) => {
    const ha = document.querySelector('home-assistant');
    ha._updateHass({ entities: { ...ha.hass.entities, [sid]: { entity_id: sid, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'qa-dev' } } });
    return window._casoraFlights.watch(ha.hass)[0] || sid;
  }, MADE_UP);
  const set = () => fakeStates(page, { [SID]: { state: '1', attributes: { flights: [flight()] } } }, { sticky: true });
  // A live, airborne flight is in the air at once; the popup opens as the Flights tile opens it (template casora_popup_flights).
  await set();
  await page.evaluate(() => {
    const ha = document.querySelector('home-assistant'), F = window._casoraFlights, now = Date.now();
    window.casoraPopup.open({ content: F.popup(ha.hass, now), title: F.title(ha.hass, now), variant: 'v3', dismissable: true, dismiss_on_background: true,
      style: window.casoraPopupWidth ? window.casoraPopupWidth('one') : '' });
  });

  const info = await page.evaluate(async () => {
    const surface = () => window.casoraPopup && window.casoraPopup.surface;
    const one = (q) => window.__pierce(q, surface())[0] || null;
    let host = null;
    for (let i = 0; i < 100; i++) {
      host = one('casora-flight-map');
      if (host && host.getAttribute('data-state') === 'ok') break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 600));
    const m = host && host.querySelector('ha-map');
    const eng = m && m._engine;
    const ml = eng && eng._map, lf = eng && eng.leafletMap;
    const out = { host: !!host, state: host && host.getAttribute('data-state'), label: host && host.getAttribute('aria-label'), maplibre: !!ml, leaflet: !!lf };
    if (ml) {
      const src = ml.getSource('casora-flight');
      const data = src && src.serialize ? src.serialize().data : null;
      const feats = data && data.features ? data.features : [];
      out.kinds = feats.map((f) => f.properties.kind).sort();
      const plane = feats.find((f) => f.properties.kind === 'aircraft');
      out.heading = plane && plane.properties.heading;
      out.layers = ['ahead', 'flown', 'airport', 'aircraft'].map((k) => !!ml.getLayer('casora-flight-' + k));
    }
    if (lf) {
      const kinds = [], html = [];
      lf.eachLayer((l) => {
        if (l.feature && l.feature.properties) kinds.push(l.feature.properties.kind);
        if (l.options && l.options.icon && l.options.icon.options && l.options.icon.options.html) html.push(l.options.icon.options.html);
      });
      out.kinds = kinds.sort();
      out.heading = html.map((h) => (/rotate\((\d+)deg\)/.exec(h) || [])[1]).filter(Boolean).map(Number)[0];
    }
    const rows = (window.__pierce('*', surface()) || []).map((e) => e.textContent || '').join(' ');
    out.landing = /landet in|lands in|landt over/i.test(rows);
    return out;
  });
  await check(tag + ': the popup has its map', info.host && info.state === 'ok', info);
  await check(tag + ': ' + (webgl ? 'MapLibre' : 'Leaflet') + ' draws it', webgl ? info.maplibre && !info.leaflet : info.leaflet && !info.maplibre, info);
  await check(tag + ': the flown part, the part still to fly, both airports and the aircraft', ['ahead', 'aircraft', 'airport', 'airport', 'flown'].join() === (info.kinds || []).join(), info);
  await check(tag + ': the aircraft is turned to its heading', info.heading === 215, info);
  await check(tag + ': the map is named for screen readers', /Amsterdam/.test(info.label || '') && /Lisbon/.test(info.label || ''), info);
  await check(tag + ': the time until landing is in the text', info.landing, info);
  if (webgl) await check(tag + ': the route layers are on the map', info.layers && info.layers.length === 4 && info.layers.every(Boolean), info);

  // The Flights screensaver: mounted as the core does, into a layer of its own. A clock minute (Date.now
  // moved) and a position update change the page around its map, and the ha-map stays the same object, connected.
  await page.evaluate(() => { window.casoraPopup.close && window.casoraPopup.close(); });
  await page.evaluate(() => {
    const ha = document.querySelector('home-assistant'), S = window._casoraSaver, real = Date.now.bind(Date);
    window.__qaOff = 0; Date.now = () => real() + window.__qaOff;
    const host = document.createElement('div');
    host.id = 'qa-flights-saver'; host.style.cssText = 'position:fixed;inset:0;z-index:99999;container-type:size';
    host.setAttribute('data-casora-window', ''); document.body.appendChild(host);
    window.__qaSaver = S.mount(host, 'fluege', { context: () => ({ hass: ha.hass, now: new Date(Date.now()), vars: {} }) });
  });
  const saver = () => page.evaluate(() => {
    const el = document.querySelector('#qa-flights-saver casora-flight-map'), m = el && el.querySelector('ha-map');
    if (el && m && !window.__qaSame) window.__qaSame = { el, m };
    return { el: !!el, state: el && el.getAttribute('data-state'), same: !!(el && m && window.__qaSame.el === el && window.__qaSame.m === m),
      connected: !!(m && m.isConnected), text: (document.querySelector('#qa-flights-saver') || {}).textContent || '', plain: !el };
  });
  let sv = null;
  for (let i = 0; i < 60; i++) { sv = await saver(); if (sv.state === 'ok') break; await page.waitForTimeout(500); }
  await check(tag + ': the saver\'s map reaches the ok state', sv.state === 'ok', sv);
  await check(tag + ': the saver\'s page has the flight text', /XY123/.test(sv.text), sv);
  await page.evaluate(() => { window.__qaOff += 61000; window.__qaSaver.update(); });
  sv = await saver();
  await check(tag + ': the ha-map node is the same after a clock minute', sv.same && sv.connected, sv);
  await fakeStates(page, { [SID]: { state: '1', attributes: { flights: [flight(45.5, 31000)] } } }, { sticky: true });
  await page.evaluate(() => window.__qaSaver.update());
  sv = await saver();
  await check(tag + ': the ha-map node is the same after a position update (the text has the new altitude)', sv.same && sv.connected && /9[.,]449/.test(sv.text), sv);
  // The old picture fades out behind the new one for 1.2 s: the query finds the new one, which stands first.
  await fakeStates(page, { [SID]: { state: '1', attributes: { flights: [flight(45.5, 31000, 'qa-f2')] } } }, { sticky: true });
  await page.evaluate(() => window.__qaSaver.update());
  for (let i = 0; i < 60; i++) { sv = await saver(); if (sv.state === 'ok') break; await page.waitForTimeout(500); }
  await check(tag + ': another flight gets a new map, which reaches the ok state', !sv.same && sv.state === 'ok', sv);
  await page.evaluate(() => { window.__qaSaver.destroy(); document.getElementById('qa-flights-saver').remove(); delete window.__qaSame; });
};

await run('WebGL2', true);
await run('No WebGL2', false);
await finish();
