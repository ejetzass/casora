// Flight route map (scripts/local/53a-flights-map.js): the route data (one source for both drawers), the two drawers
// (MapLibre layers, and L.geoJSON on HA's Leaflet map without WebGL2), and the popup's stage when the map is not there.
// Checked through the module's interface: the layer data a drawer gets, what a drawer hands to the map, and what the
// popup shows. Made-up flights between public airports; HA's map is a fake that records what is drawn on it.
//   node dev/unit/flights_route_map.mjs
// @deckt: custom_components/casora/scripts/local/53a-flights-map.js#routeOf,drawMaplibre,drawLeaflet,attach
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mapWindow } from './lib/ha_map_env.mjs';
import { CORE_CLOCK, translator } from './flights_fixtures.mjs';

const win = () => {
  const w = mapWindow();
  w.runScript('local/53a-flights-map.js');
  return w;
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const km = (w, a, b) => w._casoraPerson.dist(a[0], a[1], b[0], b[1]) / 1000;
const feature = (route, kind) => route.geo.features.filter((f) => f.properties.kind === kind);
const flight = (extra = {}) => ({
  latitude: 46, longitude: -2, heading: 215,
  airport_origin_code_iata: 'AMS', airport_origin_city: 'Amsterdam', airport_origin_latitude: 52.31, airport_origin_longitude: 4.76,
  airport_destination_code_iata: 'LIS', airport_destination_city: 'Lisbon', airport_destination_latitude: 38.77, airport_destination_longitude: -9.13,
  ...extra,
});

// ── The route data: the flown part, the part still to fly, the aircraft with its heading ──
{
  const w = win(); const M = w._casoraFlightsMap;
  const route = plain(M.routeOf(flight()));
  const [flown] = feature(route, 'flown'), [ahead] = feature(route, 'ahead'), [plane] = feature(route, 'aircraft');
  assert.deepEqual(flown.geometry.coordinates[0], [4.76, 52.31], 'the flown part starts at the departure airport');
  assert.deepEqual(flown.geometry.coordinates.at(-1), [-2, 46], 'the flown part ends at the aircraft');
  assert.deepEqual(ahead.geometry.coordinates[0], [-2, 46], 'the part still to fly starts at the aircraft');
  assert.deepEqual(ahead.geometry.coordinates.at(-1), [-9.13, 38.77], 'the part still to fly ends at the arrival airport');
  assert.deepEqual(plane.geometry.coordinates, [-2, 46], 'the aircraft sits at its position');
  assert.equal(plane.properties.heading, 215, 'the aircraft is turned to its heading');
  assert.deepEqual(feature(route, 'airport').map((f) => f.properties.label), ['AMS', 'LIS'], 'both airports are named by their IATA code');
}

// ── The line is a great circle: it bends toward the pole, and its length is the real distance ──
{
  const w = win(); const M = w._casoraFlightsMap;
  const lhr = [51.47, -0.45], jfk = [40.64, -73.78];
  const route = plain(M.routeOf(flight({ latitude: 52.9, longitude: -40, airport_origin_latitude: lhr[0], airport_origin_longitude: lhr[1],
    airport_destination_latitude: jfk[0], airport_destination_longitude: jfk[1] })));
  const pts = feature(route, 'flown')[0].geometry.coordinates.concat(feature(route, 'ahead')[0].geometry.coordinates);
  assert.ok(Math.max(...pts.map((p) => p[1])) > 52, 'London to New York bends north of both airports');
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += km(w, [pts[i - 1][1], pts[i - 1][0]], [pts[i][1], pts[i][0]]);
  assert.ok(Math.abs(len - 5540) < 80, 'the line is as long as the flight: ' + len);
}

// ── Across the date line the longitudes keep counting, so no line jumps back across the whole map ──
{
  const w = win(); const M = w._casoraFlightsMap;
  const route = plain(M.routeOf(flight({ latitude: 50, longitude: 175, airport_origin_latitude: 35.55, airport_origin_longitude: 139.78,
    airport_destination_latitude: 33.94, airport_destination_longitude: -118.41 })));
  const pts = feature(route, 'flown')[0].geometry.coordinates.concat(feature(route, 'ahead')[0].geometry.coordinates);
  for (let i = 1; i < pts.length; i++) assert.ok(Math.abs(pts[i][0] - pts[i - 1][0]) < 20, 'no jump at ' + i);
  assert.ok(pts.at(-1)[0] > 180, 'the arrival lies beyond 180 degrees');
  const b = route.bounds;
  assert.ok(b[1][0] > 180 && b[0][0] < 140, 'the view fits the whole line');
}

// ── Missing data: no airport coordinates draw the aircraft alone; no heading is taken from the line; no position, no route ──
{
  const w = win(); const M = w._casoraFlightsMap;
  const bare = plain(M.routeOf(flight({ airport_origin_latitude: undefined, airport_destination_longitude: null })));
  assert.equal(feature(bare, 'flown').length + feature(bare, 'ahead').length, 0, 'no line without both airports');
  assert.equal(feature(bare, 'aircraft').length, 1, 'the aircraft still shows');
  const south = plain(M.routeOf(flight({ heading: undefined, latitude: 10, longitude: 20, airport_origin_latitude: 20, airport_origin_longitude: 20,
    airport_destination_latitude: 0, airport_destination_longitude: 20 })));
  assert.ok(Math.abs(feature(south, 'aircraft')[0].properties.heading - 180) < 1, 'without a heading the aircraft follows the line');
  assert.equal(M.routeOf(flight({ latitude: null })), null, 'no position, no route');
  assert.equal(M.routeOf(flight({ latitude: 0, longitude: 0 })), null, 'the 0/0 placeholder is no position');
}

// ── The MapLibre drawer: layers on first draw, new data on the next; the aircraft layer turns with each heading ──
{
  const w = win(); const M = w._casoraFlightsMap;
  const sources = {}, layers = [], images = {};
  const ml = {
    getSource: (id) => sources[id] || null,
    addSource: (id, def) => { sources[id] = { def, setData(d) { this.def.data = d; } }; },
    addLayer: (l) => layers.push(l),
    getLayer: (id) => layers.find((l) => l.id === id) || null,
    hasImage: (id) => id in images, addImage: (id, img, o) => { images[id] = { img, o }; },
  };
  const first = M.routeOf(flight());
  M.drawMaplibre(ml, first, { color: '#d9822b' });
  const src = Object.values(sources);
  assert.equal(src.length, 1, 'one source for the whole route');
  assert.equal(src[0].def.type, 'geojson');
  assert.deepEqual(plain(src[0].def.data), plain(first.geo), 'the layers draw the route data as it is');
  const kinds = (k) => layers.filter((l) => JSON.stringify(l.filter || '').includes('"' + k + '"'));
  assert.equal(kinds('flown')[0].type, 'line', 'the flown part is a line');
  assert.equal(kinds('ahead')[0].type, 'line', 'the part still to fly is a line');
  assert.notDeepEqual(plain(kinds('flown')[0].paint['line-dasharray'] || 0), plain(kinds('ahead')[0].paint['line-dasharray']), 'the part still to fly is dashed, the flown part is solid');
  const plane = kinds('aircraft')[0];
  assert.equal(plane.type, 'symbol');
  assert.deepEqual(plain(plane.layout['icon-rotate']), ['get', 'heading'], 'the aircraft turns to its heading');
  assert.equal(plane.layout['icon-rotation-alignment'], 'map', 'it turns with the map, not the screen');
  const icon = images[plane.layout['icon-image']];
  assert.ok(icon && icon.img.width > 0 && icon.img.data.some((v) => v > 0), 'the aircraft has a picture');
  assert.equal(layers.length, 5, 'flown, ahead, airport dots, airport names, aircraft');
  const next = M.routeOf(flight({ latitude: 45, longitude: -3, heading: 200 }));
  M.drawMaplibre(ml, next, { color: '#d9822b' });
  assert.equal(layers.length, 5, 'the next draw adds no layer');
  assert.deepEqual(plain(src[0].def.data), plain(next.geo), 'the next draw moves the aircraft');
}

// ── The Leaflet drawer: the same data through L.geoJSON on HA's Leaflet map ──
{
  const w = win(); const M = w._casoraFlightsMap;
  const made = [];
  const L = {
    geoJSON: (geo, o) => { const layer = { geo, o, added: null, removed: false, addTo(m) { this.added = m; return this; }, remove() { this.removed = true; } }; made.push(layer); return layer; },
    divIcon: (o) => ({ divIcon: o }), marker: (ll, o) => ({ marker: ll, o }), circleMarker: (ll, o) => ({ circle: ll, o }),
  };
  const leaf = { name: 'leaflet map' };
  const route = M.routeOf(flight());
  const layer = M.drawLeaflet(L, leaf, route, { color: '#d9822b' }, null);
  assert.deepEqual(plain(made[0].geo), plain(route.geo), 'Leaflet draws the same route data');
  assert.equal(layer.added, leaf, 'the layer sits on HA\'s Leaflet map');
  const style = (kind) => made[0].o.style({ properties: { kind } });
  assert.ok(!style('flown').dashArray && style('ahead').dashArray, 'solid flown part, dashed part still to fly');
  const [plane] = route.geo.features.filter((f) => f.properties.kind === 'aircraft');
  const marker = made[0].o.pointToLayer(plane, [46, -2]);
  assert.deepEqual(marker.marker, [46, -2], 'the aircraft is a marker at its position');
  assert.match(marker.o.icon.divIcon.html, /rotate\(215deg\)/, 'turned to its heading');
  const dot = made[0].o.pointToLayer(route.geo.features.find((f) => f.properties.kind === 'airport'), [52.31, 4.76]);
  assert.ok(dot.circle, 'an airport is a dot');
  M.drawLeaflet(L, leaf, route, { color: '#d9822b' }, layer);
  assert.equal(layer.removed, true, 'the next draw takes the old layer off');
  assert.equal(made.length, 2);
}

// ── The map in a host: built through the shared loader, drawn on the engine HA has, plain when it cannot be ──
// A fake ha-map: MapLibre (WebGL2) or Leaflet (without it), recording what is drawn on it.
const fakeMaplibre = () => {
  const calls = [], sources = {};
  const ml = { calls, sources, dragPan: { disable() { calls.push('dragPan off'); } }, scrollZoom: { disable() {} },
    project() {}, loaded: () => true, resize() { calls.push('resize'); }, on() {}, hasImage: () => false, addImage() {}, addLayer() {},
    getSource: (id) => sources[id] || null, addSource: (id, def) => { sources[id] = { def, setData(d) { this.def.data = d; } }; },
    fitBounds: (b, o) => calls.push(['fitBounds', plain(b), plain(o)]), jumpTo: (o) => calls.push(['jumpTo', plain(o)]) };
  return ml;
};
const fakeLeaflet = () => {
  const calls = [], layers = [];
  const L = { geoJSON: (geo, o) => { const l = { geo, o, remove() { this.gone = true; }, addTo() { return this; } }; layers.push(l); return l; },
    divIcon: (o) => o, marker: (ll, o) => ({ ll, o }), circleMarker: (ll, o) => ({ ll, o }) };
  const lf = { calls, invalidateSize() {}, fitBounds: (b, o) => calls.push(['fitBounds', plain(b), plain(o)]), setView: (c, z) => calls.push(['setView', c, z]),
    dragging: { disable() { calls.push('dragging off'); } } };
  return { L, lf, layers, calls };
};
const house = ({ webgl = true, ok = true, flightNow } = {}) => {
  const w = mapWindow();
  const engines = [];
  w.document.createElement = (tag) => {
    const el = new w.FakeEl(tag);
    if (tag === 'ha-map') {
      engines.push(el);
      el.isConnected = false;
      Object.defineProperty(el, '_engine', { get() { return this.__e || null; } });
    }
    return el;
  };
  const hass = { connection: {}, hassUrl: (u) => u, themes: { darkMode: false }, config: { components: ok ? ['map_tiles'] : [] }, states: {} };
  w.document.querySelector = (q) => (q === 'home-assistant' ? { hass } : null);
  w.customElements.get = (n) => (n === 'ha-map' ? function () {} : null);
  const f = flightNow || (() => flight());
  w._casoraFlights = { mapFlight: () => f(), redraw() { w.redrawn = (w.redrawn || 0) + 1; } };
  w.runScript('local/53a-flights-map.js');
  const host = new w.FakeEl('casora-flight-map');
  host.isConnected = true; host.setAttribute('data-key', 'k1');
  // The map's engine appears once the element is in the page.
  const give = (engine) => { engines[0].__e = engine; };
  return { w, host, hass, engines, give, M: w._casoraFlightsMap };
};
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

// With WebGL2: the route goes on HA's MapLibre map as layers, fitted whole, with the gestures off.
{
  const { w, host, engines, give, M } = house();
  M.attach(host);
  await settle();
  assert.equal(engines.length, 1, 'HA\'s ha-map is built into the host');
  assert.equal(w._casoraHaMap.liveCount(), 1, 'the map holds a place in the live-map budget');
  const ml = fakeMaplibre();
  give({ _map: ml });
  w.tick();
  assert.equal(ml.sources['casora-flight'].def.data.features.length, 5, 'the route is on the map');
  const fit = ml.calls.find((c) => c[0] === 'fitBounds');
  assert.ok(fit, 'the whole route is fitted to the map');
  assert.ok(ml.calls.includes('dragPan off'), 'the map does not move under a finger');
  assert.equal(host.getAttribute('data-state'), 'ok');
  // The next tick follows the flight: the aircraft moves, the view stays.
}

// Without WebGL2: HA\'s Leaflet map gets the same data through L.geoJSON
{
  const { w, host, engines, give, M } = house();
  M.attach(host);
  await settle();
  const lf = fakeLeaflet();
  give({ leafletMap: lf.lf, Leaflet: lf.L });
  w.tick();
  assert.equal(lf.layers.length, 1, 'the route is drawn with L.geoJSON');
  assert.equal(lf.layers[0].geo.features.length, 5, 'the same route data as the MapLibre drawer');
  assert.ok(lf.calls.some((c) => c[0] === 'fitBounds'), 'the whole route is fitted');
  assert.ok(lf.calls.includes('dragging off'), 'the map does not move under a finger');
  w.tick();
  assert.equal(lf.layers.length, 2, 'the next tick draws again');
  assert.equal(lf.layers[0].gone, true, 'and takes the old layer off');
}

// HA's map gets the style (controls off) once, whichever engine it builds
for (const [name, engine] of [['MapLibre', () => ({ _map: fakeMaplibre() })], ['Leaflet', () => { const l = fakeLeaflet(); return { leafletMap: l.lf, Leaflet: l.L }; }]]) {
  const { w, host, engines, give, M } = house();
  M.attach(host);
  await settle();
  const root = { styles: [], appendChild(n) { this.styles.push(n); } };
  engines[0].shadowRoot = root;
  give(engine());
  w.tick(); w.tick();
  assert.equal(root.styles.length, 1, name + ': the style goes in once');
  assert.match(root.styles[0].textContent, /leaflet-control-zoom/, name + ': it hides the controls');
}

// The aircraft follows the flight on every tick
{
  let at = 46;
  const { w, host, give, M } = house({ flightNow: () => flight({ latitude: at }) });
  M.attach(host);
  await settle();
  const ml = fakeMaplibre();
  give({ _map: ml });
  w.tick();
  const plane = () => ml.sources['casora-flight'].def.data.features.find((f) => f.properties.kind === 'aircraft').geometry.coordinates[1];
  assert.equal(plane(), 46);
  at = 45;
  w.tick();
  assert.equal(plane(), 45, 'the aircraft moves with the flight');
}

// No map service (HA without map tiles): nothing is built, the map is down, and the popup is told to draw its plain stage
{
  const { w, host, engines, M } = house({ ok: false });
  assert.equal(M.usable(), false, 'no map service, no map');
  M.attach(host);
  await settle();
  assert.equal(engines.length, 0, 'no ha-map is built');
  assert.equal(w._casoraHaMap.liveCount(), 0, 'no place is taken');
  assert.ok(w.redrawn >= 1, 'the popup is drawn again without the map');
}

// A map that never gets an engine in time stays plain and gives its place back
{
  const { w, host, engines, M } = house();
  M.attach(host);
  await settle();
  assert.equal(w._casoraHaMap.liveCount(), 1);
  const real = w.Date;
  w.Date = class extends real { static now() { return real.now() + 60000; } };
  w.tick();
  assert.equal(w._casoraHaMap.liveCount(), 0, 'a failed map gives its place back');
  assert.equal(M.usable(), false, 'and the popup draws without it');
  assert.equal(engines[0].parentNode, null, 'the half-built ha-map is taken out');
}

// A map that fails in the popup leaves the saver's map alone, and the other way round
for (const [failing, other] of [[null, 'city'], ['city', null]]) {
  const { w, host, M } = house();
  if (failing) host.setAttribute('data-names', failing);
  M.attach(host);
  await settle();
  const real = w.Date;
  w.Date = class extends real { static now() { return real.now() + 60000; } };
  w.tick();
  const usable = (names) => M.usable(names ? 'saver' : undefined);
  assert.equal(usable(failing), false, 'the failed map is plain');
  assert.equal(usable(other), true, 'the other one can still try its map');
}

// A fresh try for the saver's map clears only the saver's failure
{
  const { w, host, M } = house();
  host.setAttribute('data-names', 'city');
  const popupHost = new w.FakeEl('casora-flight-map');
  popupHost.isConnected = true; popupHost.setAttribute('data-key', 'k2');
  M.attach(host);
  M.attach(popupHost);
  await settle();
  const real = w.Date;
  w.Date = class extends real { static now() { return real.now() + 60000; } };
  w.tick();
  assert.equal(M.usable('saver'), false, 'the saver\'s map failed');
  assert.equal(M.usable(), false, 'the popup\'s map failed too');
  M.reset('saver');
  assert.equal(M.usable('saver'), true, 'a fresh try for the saver: it can try its map');
  assert.equal(M.usable(), false, 'the popup keeps its own failure');
}

// No free place (four maps live): the host stays plain until one stops, then the popup is drawn again with the map
{
  const { w, host, engines, M } = house();
  const others = [{}, {}, {}, {}];
  others.forEach((o) => w._casoraHaMap.take(o, () => {}));
  M.attach(host);
  await settle();
  assert.equal(engines.length, 0, 'no ha-map without a place');
  assert.equal(M.usable(), false);
  const before = w.redrawn;
  w._casoraHaMap.free(others[0]);
  assert.equal(M.usable(), true, 'a place is free: the map can be tried again');
  assert.equal(w.redrawn, before + 1, 'the popup is drawn again');
}

// Closing the popup gives the place back
{
  const { w, host, M } = house();
  const h = M.attach(host);
  await settle();
  assert.equal(w._casoraHaMap.liveCount(), 1);
  h.stop();
  assert.equal(w._casoraHaMap.liveCount(), 0, 'the place is given back');
}

// ── The saver's map: city names on the line, and every route fitted at the same size ──
{
  const { w, host, give, M } = house();
  host.setAttribute('data-names', 'city');
  M.attach(host);
  await settle();
  const ml = fakeMaplibre();
  give({ _map: ml });
  w.tick();
  const names = ml.sources['casora-flight'].def.data.features.filter((f) => f.properties.kind === 'airport').map((f) => f.properties.label);
  assert.deepEqual(plain(names), ['Amsterdam', 'Lisbon'], 'the route line carries the departure and arrival cities');
}
{
  // The view a fit leaves on a 600 x 400 px map (Web Mercator, 512 px tiles): the zoom that fits the route inside the padding, held to the cap.
  const BOX = [600, 400];
  const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
  const viewOf = (sw, ne, pad, cap) => {
    const fit = (px, span) => Math.log2(px * 360 / (512 * Math.max(span, 1e-9)));
    const z = Math.min(fit(BOX[0] - 2 * pad[0], ne[1] - sw[1]), fit(BOX[1] - 2 * pad[1], mercY(ne[0]) - mercY(sw[0])));
    return { sw, ne, zoom: Math.min(z, cap) };
  };
  const viewsOf = async (f) => {
    const out = {};
    for (const engine of ['MapLibre', 'Leaflet']) {
      const { w, host, give, M } = house({ flightNow: () => f });
      M.attach(host);
      await settle();
      let view = null;
      if (engine === 'MapLibre') {
        const ml = fakeMaplibre();
        ml.fitBounds = (b, o) => { view = viewOf([b[0][1], b[0][0]], [b[1][1], b[1][0]], [o.padding.left, o.padding.top], o.maxZoom); };
        give({ _map: ml });
      } else {
        const l = fakeLeaflet();
        l.lf.fitBounds = (b, o) => { view = viewOf(b[0], b[1], o.padding, o.maxZoom); };
        give({ leafletMap: l.lf, Leaflet: l.L });
      }
      w.tick();
      out[engine] = { view, bounds: plain(M.routeOf(f).bounds) };
    }
    return out;
  };
  // A route of a few kilometres (a stub flight near its destination) and an ocean crossing.
  const short = await viewsOf(flight({ latitude: 52.0, longitude: 4.6, airport_origin_latitude: 52.0, airport_origin_longitude: 4.595,
    airport_destination_code_iata: 'RTM', airport_destination_city: 'Rotterdam', airport_destination_latitude: 52.001, airport_destination_longitude: 4.605 }));
  const long = await viewsOf(flight({ latitude: 52.9, longitude: -40, airport_origin_latitude: 51.47, airport_origin_longitude: -0.45,
    airport_destination_latitude: 40.64, airport_destination_longitude: -73.78 }));
  for (const [engine, cap] of [['MapLibre', 12], ['Leaflet', 13]]) {
    const s = short[engine], l = long[engine];
    for (const [name, r] of Object.entries({ short: s, long: l })) {
      assert.deepEqual([r.view.sw[1], r.view.sw[0], r.view.ne[1], r.view.ne[0]].map((x) => +x.toFixed(6)), [r.bounds[0][0], r.bounds[0][1], r.bounds[1][0], r.bounds[1][1]].map((x) => +x.toFixed(6)),
        engine + ' ' + name + ': the map is given the whole route');
    }
    assert.equal(s.view.zoom, cap, engine + ': a short route fills the map, up to the cap (' + cap + ')');
    assert.ok(l.view.zoom < 5, engine + ': a long route is fitted whole, at a low zoom');
  }
}

// ── A host that is drawn again keeps its map: the same flight in the next host moves the ha-map over, no new one is built ──
{
  const { w, host, engines, give, M } = house();
  w.HTMLElement = class extends w.FakeEl { constructor() { super('casora-flight-map'); } };
  let Cls = null;
  w.customElements.define = (n, c) => { Cls = c; };
  w._casoraFlightsMap = undefined;
  w.runScript('local/53a-flights-map.js');
  const el = () => { const e = new Cls(); e.isConnected = true; e.setAttribute('data-key', 'k1'); return e; };
  const first = el();
  first.connectedCallback();
  await settle();
  const ml = fakeMaplibre();
  give({ _map: ml });
  w.tick();
  assert.equal(engines.length, 1);
  first.isConnected = false;
  first.disconnectedCallback();
  const second = el();
  second.connectedCallback();
  await settle();
  assert.equal(engines.length, 1, 'no second ha-map for the same flight');
  assert.equal(engines[0].parentNode, second, 'the map sits in the new host');
  assert.equal(w._casoraHaMap.liveCount(), 1, 'one place in the budget');
  w.timers.forEach((t) => t.f());
  assert.equal(w._casoraHaMap.liveCount(), 1, 'the map stays after the grace time');
  // The browser may connect the new host before it lets the old one go (innerHTML): the same map again.
  const third = el();
  second.isConnected = false;
  third.connectedCallback();
  second.disconnectedCallback();
  await settle();
  assert.equal(engines.length, 1, 'no new ha-map when the new host connects first');
  assert.equal(engines[0].parentNode, third, 'the map sits in the newest host');
  w.timers.forEach((t) => t.f());
  assert.equal(w._casoraHaMap.liveCount(), 1, 'the old host letting go does not stop the map');
  third.isConnected = false;
  third.disconnectedCallback();
  w.timers.forEach((t) => t.f());
  assert.equal(w._casoraHaMap.liveCount(), 0, 'a host that is gone for good gives its place back');
}

// ── A page rebuilt for a theme change: the kept ha-map takes the new mode at once, not on the next 5 s tick ──
{
  const { w, engines, give, M } = house();
  w.HTMLElement = class extends w.FakeEl { constructor() { super('casora-flight-map'); } };
  let Cls = null;
  w.customElements.define = (n, c) => { Cls = c; };
  w._casoraFlightsMap = undefined;
  w.runScript('local/53a-flights-map.js');
  const el = (theme) => { const e = new Cls(); e.isConnected = true; e.setAttribute('data-key', 'k1'); e.setAttribute('data-theme', theme); return e; };
  const first = el('light');
  first.connectedCallback();
  await settle();
  give({ _map: fakeMaplibre() });
  w.tick();
  assert.equal(engines[0].themeMode, 'light', 'the map starts in the light mode of its page');
  first.isConnected = false;
  first.disconnectedCallback();
  const second = el('dark');
  second.connectedCallback();
  assert.equal(engines.length, 1, 'the same ha-map');
  assert.equal(engines[0].themeMode, 'dark', 'the dark page sets the mode at once, before any tick');
}

// ── The flight popup: the map is the stage with the landing time and the bar under Ankunft; without a map the stage is as before ──
const sec = (iso) => Math.round(Date.parse(iso) / 1000);
const SOURCE = 'sensor.flight_tracker_one_tracked';
const popupHouse = ({ ok = true, lang = 'de' } = {}) => {
  const w = mapWindow();
  w.document.querySelector = () => null;
  w.casoraKickAll = (reason, filter) => { w.kicks = (w.kicks || []).concat([{ reason, filter }]); };
  w.casoraLocale = () => (lang === 'de' ? 'de-DE' : lang + '-' + lang.toUpperCase());
  w.runScript('local/00-finder.js');
  w.run(CORE_CLOCK);
  w.runScript('local/53-flights.js');
  w.runScript('local/53a-flights-map.js');
  w._casoraHaMap.ok = () => ok;
  w._casoraUI = { v3: () => true, esc: (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    line: (t) => '<line>' + t + '</line>', group: (rows) => '<group ' + JSON.stringify(rows) + '>',
    stage: (type, o) => '<stage ' + type + ' ' + JSON.stringify(o) + '>' };
  w._casoraSoftKit = { secCard: (watch, code) => ({ code }), layout: (o) => o };
  w.casoraTr = lang === 'de' ? (x) => x : translator(lang);
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, states: {}, connection: { addEventListener() {} }, entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'd1' } } };
  const T0 = sec('2026-12-01T09:00:00Z') * 1000;
  const f = { ...flight(), id: 'p1', flight_number: 'KL1234', tracked_type: 'live', on_ground: 0, latitude: 46, longitude: -2,
    airline_short: 'Testair', airport_origin_timezone_offset: 3600, airport_destination_timezone_offset: 0,
    time_scheduled_departure: sec('2026-12-01T08:00:00Z'), time_real_departure: sec('2026-12-01T08:12:00Z'),
    time_scheduled_arrival: sec('2026-12-01T11:10:00Z'), time_estimated_arrival: sec('2026-12-01T11:35:00Z') };
  const put = (x) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: '1', attributes: { flights: [x] } } }; };
  put(f); w._casoraFlights.airborne(hass, T0);
  put({ ...f, latitude: 46.05 });
  const now = T0 + 60000;
  const key = w._casoraFlights.airborne(hass, now)[0].key;
  return { w, F: w._casoraFlights, hass, now, key, put, f };
};

{
  const { F, hass, now, key } = popupHouse();
  const stage = F.sec('stage', key, hass.states, hass, now);
  assert.match(stage, /^<stage image /, 'the map is the stage (an image stage)');
  assert.ok(stage.includes('<casora-flight-map data-key='), 'the map element knows its flight');
  assert.ok(stage.includes('role=\\"img\\"'), 'the map is a picture for a screen reader');
  assert.ok(stage.includes('aria-label=\\"Karte mit der Route von Amsterdam nach Lisbon\\"'), 'the map label names the route');
  const rows = F.sec('rows', key, hass.states, hass, now);
  assert.ok(rows.includes('Landet in 2 Std. 34 Min.'), 'the time until landing is in a row under Ankunft');
  assert.ok(rows.includes('0:49 von 3:23'), 'the progress text is in that row');
  assert.ok(rows.includes('role="progressbar"') && rows.includes('aria-valuenow="24"'), 'with its bar');
  assert.ok(rows.indexOf('Ankunft') < rows.indexOf('Landet in'), 'under Ankunft, not above');
}

// The landing row speaks the language: Dutch in the air and after landing (the open popup keeps the landed flight).
{
  const { w, F, hass, now, key, put, f } = popupHouse({ lang: 'nl' });
  assert.ok(F.sec('rows', key, hass.states, hass, now).includes('Landt over 2 u 34 min'), 'nl: the row under Ankunft is Dutch');
  const de = popupHouse();
  de.w.casoraPopup = { shown: { hasAttribute: () => true } };
  w.casoraPopup = { shown: { hasAttribute: () => true } };
  de.F.popup(de.hass, de.now); F.popup(hass, now);
  const landed = { ...f, on_ground: 1, time_real_arrival: sec('2026-12-01T11:33:00Z') };
  const later = sec('2026-12-01T11:40:00Z') * 1000;
  put(landed); de.put(landed);
  assert.ok(de.F.sec('rows', de.key, de.hass.states, de.hass, later).includes('Gelandet 11:33'), 'de: the landed status is in the row');
  assert.ok(F.sec('rows', key, hass.states, hass, later).includes('Geland 11:33'), 'nl: the landed status is Dutch in the row');
}

// Without a map (no map service, a failed map, no free place) the stage is the panel as before, and the rows stay as before.
{
  const { F, hass, now, key } = popupHouse({ ok: false });
  const stage = F.sec('stage', key, hass.states, hass, now);
  assert.match(stage, /^<stage progress /, 'no map: the progress panel is the stage, never an empty area');
  assert.ok(stage.includes('Landet in 2 Std. 34 Min.'), 'the time until landing shows on the panel');
  const rows = F.sec('rows', key, hass.states, hass, now);
  assert.ok(!/landet in/i.test(rows) && !rows.includes('progressbar'), 'the rows do not repeat it');
  assert.ok(rows.includes('Abflug') && rows.includes('Ankunft'), 'the text stays');
}
{
  // A map that failed after the popup opened: the stage and the rows are drawn again, the map card too.
  const { w, F, hass, now, key } = popupHouse();
  const seen = w._casoraFlightsMap;
  w._casoraHaMap.ok = () => true;
  const before = F.sec('stage', key, hass.states, hass, now);
  assert.match(before, /^<stage image /);
  w._casoraHaMap.ok = () => false;
  assert.match(F.sec('stage', key, hass.states, hass, now), /^<stage progress /, 'the map goes: the stage is the panel');
  w._casoraHaMap.ok = () => true;
  F.popup(hass, now);
  assert.equal(seen.usable(), true, 'a newly opened popup tries the map again');
}
{
  // The minute redraw leaves the map card alone (it would build the map again); a map that goes or comes draws it too.
  const { w, F, hass, now, key } = popupHouse();
  F.popup(hass, now);
  const mapCard = { _config: { custom_fields: { c: 'return window._casoraFlights ? window._casoraFlights.sec("stage", "k", states, hass) : "";' } } };
  const rowsCard = { _config: { custom_fields: { c: 'return window._casoraFlights ? window._casoraFlights.sec("rows", "k", states, hass) : "";' } } };
  w.timers.filter((t) => t.ms <= 60000).forEach((t) => t.f());
  const minute = w.kicks.at(-1).filter;
  assert.equal(minute(rowsCard), true, 'the rows are drawn again each minute');
  assert.equal(minute(mapCard), false, 'the map is not');
  F.redraw(true);
  assert.equal(w.kicks.at(-1).filter(mapCard), true, 'a map that goes or comes draws the stage again');
}

// The flight popup is two columns wide with the map, one column without it (the frame is told through the template's style)
{
  const { w, F, hass, now } = popupHouse();
  assert.equal(F.width(hass, now), 'two', 'with the map: map left, text right');
  w._casoraHaMap.ok = () => false;
  assert.equal(F.width(hass, now), 'one', 'without the map: one column as before');
}

// With the map the two columns stay as they are (no column balance moving the text under the map)
{
  const { w, F, hass, now } = popupHouse();
  assert.equal(F.popup(hass, now).noBalance, true, 'map left, text right: the balance rule leaves them');
  w._casoraHaMap.ok = () => false;
  assert.ok(!F.popup(hass, now).noBalance, 'without the map the layout is as before');
}

console.log('flights_route_map: ok');
