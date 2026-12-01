// ── Flights map: the route on HA's own map (ADR 0018) ─────────────────────────────────────────────────────
// One route data source and two thin drawers. Other code sees window._casoraFlightsMap only:
//   routeOf(f, city) the route as GeoJSON (the flown part, the part still to fly, the airports, the aircraft with its
//                   heading) and the view that fits it; null without a position. The airports carry their IATA code, or
//                   their city when `city` is set (the screensaver)
//   drawMaplibre / drawLeaflet   the drawers: MapLibre layers, and L.geoJSON on the Leaflet map HA uses by itself
//                   without WebGL2 (found through the shared loader's lookups, window._casoraHaMap)
//   attach(host)    builds HA's ha-map into a host through the shared loader (and its live-map budget), draws the
//                   route of one flight and follows it; on a failed map or without a free place the host stays plain.
//                   A host drawn again for the same flight takes the map over (the screensaver draws its page anew).
//                   Host attributes: data-key (the flight), data-names="city", data-theme="dark|light" (else HA's mode)
//   reset(who)      a fresh try after a failure (a new popup; the saver asks it at each new turn)
//   usable(who)     the map can be tried: the loader is there, HA's map service exists, and it has not failed here. The popup and
//                   the saver (who = 'saver') each have their own failure: one going plain leaves the other alone
// The great circle takes the distance function Casora already has (window._casoraPerson.dist, 15-person.js).
(() => {
  if (window._casoraFlightsMap) return;
  const TAG = 'casora-flight-map';
  const EARTH = 6371000;       // the radius 15-person.js's distance function counts with
  const STEP = 50000;          // a point on the line every 50 km
  const rad = (d) => d * Math.PI / 180;
  const deg = (r) => r * 180 / Math.PI;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => typeof v === 'number' && isFinite(v);
  const place = (lat, lon) => (num(lat) && num(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0) ? [lat, lon] : null);

  // ── Route data ──────────────────────────────────────────────────────────────────────────────────
  // The great circle between two [lat, lon] places as [lon, lat] points. The longitudes keep counting across the date
  // line (a line to 190 degrees, not to -170), so no line jumps back across the whole map.
  const greatCircle = (a, b) => {
    const P = window._casoraPerson;
    const m = P && typeof P.dist === 'function' ? P.dist(a[0], a[1], b[0], b[1]) : null;
    const d = m == null ? 0 : m / EARTH;
    if (!(d > 1e-9)) return [[a[1], a[0]], [b[1], b[0]]];
    const n = Math.max(2, Math.ceil(m / STEP));
    const vec = (p) => [Math.cos(rad(p[0])) * Math.cos(rad(p[1])), Math.cos(rad(p[0])) * Math.sin(rad(p[1])), Math.sin(rad(p[0]))];
    const u = vec(a), v = vec(b);
    const out = [];
    let prev = a[1];
    for (let i = 0; i <= n; i++) {
      const t = i / n, k1 = Math.sin((1 - t) * d) / Math.sin(d), k2 = Math.sin(t * d) / Math.sin(d);
      const x = k1 * u[0] + k2 * v[0], y = k1 * u[1] + k2 * v[1], z = k1 * u[2] + k2 * v[2];
      const lat = deg(Math.atan2(z, Math.sqrt(x * x + y * y)));
      let lon = deg(Math.atan2(y, x));
      lon += Math.round((prev - lon) / 360) * 360;
      prev = lon;
      out.push([lon, lat]);
    }
    out[0] = [a[1], a[0]];
    // The ends are the places themselves, not their rounded-off copies.
    out[n] = [b[1] + Math.round((out[n][0] - b[1]) / 360) * 360, b[0]];
    return out;
  };
  // The direction from one [lon, lat] point to the next, in degrees clockwise from north.
  const bearing = (p, q) => {
    const f1 = rad(p[1]), f2 = rad(q[1]), dl = rad(q[0] - p[0]);
    return (deg(Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl))) + 360) % 360;
  };
  const feature = (kind, geometry, props) => ({ type: 'Feature', properties: Object.assign({ kind }, props), geometry });
  const line = (kind, coordinates) => feature(kind, { type: 'LineString', coordinates }, {});
  const point = (kind, coordinates, props) => feature(kind, { type: 'Point', coordinates }, props);
  const label = (f, side, city) => String((city && f['airport_' + side + '_city']) || f['airport_' + side + '_code_iata'] || f['airport_' + side + '_city'] || '');

  // The flight's route, or null when it has no position. Without both airports there is no line: the aircraft alone.
  const routeOf = (f, city) => {
    if (!f) return null;
    const at = place(f.latitude, f.longitude);
    if (!at) return null;
    const from = place(f.airport_origin_latitude, f.airport_origin_longitude);
    const to = place(f.airport_destination_latitude, f.airport_destination_longitude);
    const features = [];
    let heading = num(f.heading) && f.heading >= 0 && f.heading <= 360 ? f.heading % 360 : null;
    let spot = [at[1], at[0]];
    const reach = [];
    if (from && to) {
      const flown = greatCircle(from, at);
      const last = flown[flown.length - 1];
      const ahead = greatCircle([at[0], last[0]], to);
      spot = last;
      if (heading == null) heading = bearing(ahead[0], ahead[1]);
      features.push(line('flown', flown), line('ahead', ahead),
        point('airport', flown[0], { label: label(f, 'origin', city) }), point('airport', ahead[ahead.length - 1], { label: label(f, 'destination', city) }));
      reach.push(...flown, ...ahead);
    }
    features.push(point('aircraft', spot, { heading: heading == null ? 0 : heading }));
    if (!reach.length) reach.push(spot);
    const lons = reach.map((p) => p[0]), lats = reach.map((p) => p[1]);
    return { geo: { type: 'FeatureCollection', features },
      bounds: [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]] };
  };

  // ── Drawers ─────────────────────────────────────────────────────────────────────────────────────
  // look: { color } the line and aircraft colour (the popup's accent). Both drawers take the route as routeOf made it.
  const SRC = 'casora-flight';
  const PLANE = [[0, -13], [2, -4], [11, 3], [11, 5], [2, 2], [1.5, 9], [5, 11], [5, 12.5], [0, 11.5], [-5, 12.5], [-5, 11], [-1.5, 9], [-2, 2], [-11, 5], [-11, 3], [-2, -4]];
  const inside = (poly, x, y) => {
    let in1 = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      if ((poly[i][1] > y) !== (poly[j][1] > y) && x < (poly[j][0] - poly[i][0]) * (y - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) in1 = !in1;
    }
    return in1;
  };
  const rgb = (c) => {
    const m = /^#([0-9a-f]{6})$/i.exec(String(c || '').trim());
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4), 16)];
    const r = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(String(c || ''));
    return r ? [+r[1], +r[2], +r[3]] : [217, 130, 43];
  };
  // The aircraft as pixels (pointing north, twice the size on screen, a white edge round the colour), so MapLibre needs
  // no canvas and no font for it.
  const planeImage = (color) => {
    const W = 56, H = 64, K = 2, c = rgb(color), data = new Uint8ClampedArray(W * H * 4);
    const grown = PLANE.map((p) => [p[0] * 1.18, p[1] * 1.12]);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const px = (x + 0.5 - W / 2) / K, py = (y + 0.5 - H / 2) / K, o = (y * W + x) * 4;
        if (inside(PLANE, px, py)) { data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255; }
        else if (inside(grown, px, py)) { data[o] = data[o + 1] = data[o + 2] = 255; data[o + 3] = 255; }
      }
    }
    return { width: W, height: H, data };
  };
  const PLANE_PATH = 'M' + PLANE.map((p) => p[0] + ' ' + p[1]).join('L') + 'Z';
  const PLANE_ID = 'casora-flight-plane';
  const kindIs = (k) => ['==', ['get', 'kind'], k];
  const drawMaplibre = (ml, route, look) => {
    const src = ml.getSource(SRC);
    const ink = look && look.dark ? ['#f4ede4', '#1e1a16'] : ['#2a2520', '#ffffff'];
    if (src) {
      src.setData(route.geo);
      // The map's light or dark mode can change while it is open: the names follow.
      if (ml.setPaintProperty) { ml.setPaintProperty(SRC + '-name', 'text-color', ink[0]); ml.setPaintProperty(SRC + '-name', 'text-halo-color', ink[1]); }
      return;
    }
    const color = (look && look.color) || '#d9822b';
    ml.addSource(SRC, { type: 'geojson', data: route.geo });
    if (!ml.hasImage(PLANE_ID)) ml.addImage(PLANE_ID, planeImage(color), { pixelRatio: 2 });
    ml.addLayer({ id: SRC + '-ahead', type: 'line', source: SRC, filter: kindIs('ahead'), layout: { 'line-cap': 'round' },
      paint: { 'line-color': color, 'line-width': 3, 'line-opacity': 0.75, 'line-dasharray': [0.2, 2.2] } });
    ml.addLayer({ id: SRC + '-flown', type: 'line', source: SRC, filter: kindIs('flown'), layout: { 'line-cap': 'round' },
      paint: { 'line-color': color, 'line-width': 4 } });
    ml.addLayer({ id: SRC + '-airport', type: 'circle', source: SRC, filter: kindIs('airport'),
      paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-color': color, 'circle-stroke-width': 3 } });
    ml.addLayer({ id: SRC + '-name', type: 'symbol', source: SRC, filter: kindIs('airport'),
      layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['noto_sans_regular'] },
      paint: { 'text-color': ink[0], 'text-halo-color': ink[1], 'text-halo-width': 2 } });
    ml.addLayer({ id: SRC + '-aircraft', type: 'symbol', source: SRC, filter: kindIs('aircraft'),
      layout: { 'icon-image': PLANE_ID, 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  };
  const planeHtml = (heading, color) => '<svg viewBox="-14 -15 28 30" width="28" height="30" style="display:block;transform:rotate(' + Number(heading) + 'deg)">'
    + '<path d="' + PLANE_PATH + '" fill="' + esc(color) + '" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  // The layer it makes is handed back; the next draw passes it in again and it is taken off first.
  const drawLeaflet = (L, leaf, route, look, prev) => {
    const color = (look && look.color) || '#d9822b';
    if (prev) prev.remove();
    return L.geoJSON(route.geo, {
      style: (f) => (f.properties.kind === 'ahead' ? { color, weight: 3, opacity: 0.75, dashArray: '1 7', lineCap: 'round' } : { color, weight: 4, opacity: 1, lineCap: 'round' }),
      pointToLayer: (f, ll) => (f.properties.kind === 'aircraft'
        ? L.marker(ll, { icon: L.divIcon({ className: '', html: planeHtml(f.properties.heading, color), iconSize: [28, 30], iconAnchor: [14, 15] }), interactive: false, keyboard: false })
        : L.circleMarker(ll, { radius: 5, color, weight: 3, fillColor: '#ffffff', fillOpacity: 1, interactive: false })),
    }).addTo(leaf);
  };

  // ── The map in a host ───────────────────────────────────────────────────────────────────────────
  // The host (the popup's stage) gets HA's ha-map through the shared loader: it takes a place in the live-map budget,
  // waits for the map's engine, fits the whole route once and draws it again every few seconds (the aircraft moves).
  // When the map cannot be there (no map service, no free place, HA's map does not load) the host stays plain and the
  // popup is drawn again without it (down). A place that opens later draws it again with the map.
  const READY_MS = 12000;      // no map by then: it cannot load, plain
  const TICK_MS = 5000;
  const ZOOM = 12;             // the cap on a fit: high enough that a short route fills the map like a long one
  const PARK_MS = 2000;        // a host that left the page waits this long for the same flight in a new host
  const MAPS = {};             // flight key -> the handle of the map of that flight; a host that is not in the page any more may hand it on
  const HANDLERS = ['dragPan', 'scrollZoom', 'boxZoom', 'doubleClickZoom', 'touchZoomRotate', 'keyboard', 'dragRotate', 'touchPitch'];
  const LEAF_HANDLERS = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard', 'tap'];
  // No controls; the credit stays as a small line.
  const CSS = '.maplibregl-ctrl-top-left,.maplibregl-ctrl-top-right,.maplibregl-ctrl-scale,.maplibregl-ctrl-attrib-button,.leaflet-control-zoom{display:none!important}'
    + '.maplibregl-ctrl-attrib,.leaflet-control-attribution{font-size:9px!important;line-height:1.3!important;padding:1px 6px!important;border-radius:8px 0 0 0;'
    + 'background:rgba(255,255,255,.7)!important;color:#444!important}.maplibregl-ctrl-attrib-inner{display:block!important}.maplibregl-ctrl-attrib a,.leaflet-control-attribution a{color:inherit!important}';
  const down = { popup: false, saver: false };
  const WAITING = { popup: {}, saver: {} };   // stands in for a host that was refused a place: the host is gone when the page is drawn plain
  const whoOf = (host) => (host.getAttribute('data-names') === 'city' ? 'saver' : 'popup');
  const hassNow = () => { const ha = document.querySelector('home-assistant'); return ha && ha.hass; };
  const redraw = () => { try { const F = window._casoraFlights; if (F && F.redraw) F.redraw(); } catch (e) { /* the next state push redraws */ } };
  const setDown = (who, v) => { if (down[who] === v) return; down[who] = v; redraw(); };
  const usable = (who) => { const H = window._casoraHaMap; return !!(H && H.ok() && !down[who || 'popup']); };
  // A new popup (or, who = 'saver', a new saver turn) starts with a fresh try.
  const reset = (who) => { who = who || 'popup'; down[who] = false; const H = window._casoraHaMap; if (H) H.free(WAITING[who]); };
  const colorOf = (host) => {
    try {
      const st = getComputedStyle(host);
      return st.getPropertyValue('--casora-popup-accent').trim() || st.getPropertyValue('--primary-color').trim() || '#d9822b';
    } catch (e) { return '#d9822b'; }
  };
  const flat = (b) => b[0][0] === b[1][0] && b[0][1] === b[1][1];

  const attach = (first) => {
    let host = first;
    const key = host.getAttribute('data-key'), who = whoOf(host);
    const own = {};              // the map's place in the budget (the host can change)
    // A host drawn again for the same flight (the new host may connect before or after the old one leaves): same map.
    const held = MAPS[key];
    if (held && held.leftPage()) return held.move(host);
    const H = window._casoraHaMap, hass = hassNow();
    const st = { stopped: false, wait: null, tick: null, m: null, ml: null, lf: null, L: null, layer: null, dark: null };
    const stop = () => {
      st.stopped = true;
      clearInterval(st.wait); clearInterval(st.tick); st.wait = st.tick = null;
      if (st.m) { st.m.remove(); st.m = null; }
      if (H) H.free(own);
    };
    const fail = () => { stop(); setDown(who, true); };
    if (!H || !hass || !H.ok()) { fail(); return { stop, release: stop }; }
    if (!H.take(own, null)) {
      // No free place: plain, and told when one opens.
      H.take(WAITING[who], () => { H.free(WAITING[who]); setDown(who, false); });
      setDown(who, true);
      return { stop, release: stop };
    }
    const paint = (fit) => {
      const F = window._casoraFlights, h = hassNow();
      const route = routeOf(F && h ? F.mapFlight(h, key, Date.now()) : null, host.getAttribute('data-names') === 'city');
      if (!route) return;
      const look = { color: colorOf(host), dark: st.dark };
      if (st.ml) { drawMaplibre(st.ml, route, look); if (fit) fitMaplibre(st.ml, route.bounds); }
      else if (st.lf) { st.layer = drawLeaflet(st.L, st.lf, route, look, st.layer); if (fit) fitLeaflet(st.lf, route.bounds); }
    };
    const fitMaplibre = (ml, b) => {
      ml.resize();
      if (flat(b)) ml.jumpTo({ center: b[0], zoom: 5 });
      else ml.fitBounds(b, { padding: { top: 56, bottom: 56, left: 44, right: 44 }, maxZoom: ZOOM, duration: 0 });
    };
    const fitLeaflet = (lf, b) => {
      lf.invalidateSize();
      if (flat(b)) lf.setView([b[0][1], b[0][0]], 5, { animate: false });
      else lf.fitBounds([[b[0][1], b[0][0]], [b[1][1], b[1][0]]], { padding: [48, 48], maxZoom: ZOOM + 1, animate: false });
    };
    const update = () => {
      if (st.stopped) return;
      const h = hassNow(), pin = host.getAttribute('data-theme');
      const dark = pin ? pin === 'dark' : !!(h && h.themes && h.themes.darkMode);
      if (st.m && dark !== st.dark) { st.dark = dark; st.m.themeMode = dark ? 'dark' : 'light'; }
      try { paint(false); } catch (e) { fail(); }
    };
    const step = () => {
      const m = st.m;
      if (st.stopped || !m) return;
      const ml = H.ml(m), lf = H.leaf(m);
      // The map's own style: the controls off, the credit small (once, whichever engine it builds).
      if ((ml || lf) && m.shadowRoot && !m._casoraStyled) { m._casoraStyled = true; const s = document.createElement('style'); s.textContent = CSS; m.shadowRoot.appendChild(s); }
      if (ml && !st.ml) {
        st.ml = ml;
        HANDLERS.forEach((x) => { if (ml[x] && ml[x].disable) ml[x].disable(); });
      }
      if (lf && !st.lf) {
        st.lf = lf;
        // HA's Leaflet library comes with its engine (2026.10 and later), or sits on the element before that.
        st.L = (m._engine && m._engine.Leaflet) || m.Leaflet || null;
        LEAF_HANDLERS.forEach((x) => { if (lf[x] && lf[x].disable) lf[x].disable(); });
      }
      if ((st.ml && st.ml.loaded()) || (st.lf && st.L)) {
        clearInterval(st.wait); st.wait = null;
        try { paint(true); } catch (e) { fail(); return; }
        host.setAttribute('data-state', 'ok');
        m.style.opacity = '1';
        st.tick = setInterval(update, TICK_MS);
        return;
      }
      if (Date.now() - st.t0 > READY_MS) fail();
    };
    H.defined().then((ok) => {
      if (st.stopped) return;
      if (!ok) { fail(); return; }
      const m = document.createElement('ha-map');
      // HA's connection for a map outside HA's own context; without it there is no token.
      m._connection = { connection: hass.connection, hassUrl: (u) => hass.hassUrl(u) };
      st.dark = host.getAttribute('data-theme') ? host.getAttribute('data-theme') === 'dark' : !!(hass.themes && hass.themes.darkMode);
      m.themeMode = st.dark ? 'dark' : 'light';
      m.entities = []; m.zoom = 4; m.interactiveZones = false; m.autoFit = false; m.clusterMarkers = false;
      m.style.cssText = 'display:block;width:100%;height:100%;opacity:0;transition:opacity .35s ease;';
      host.appendChild(m);
      st.m = m; st.t0 = Date.now();
      st.wait = setInterval(step, 150);
    });
    // The host leaves the page: the map waits a moment for the same flight in a new host, else it stops.
    const handle = { stop,
      leftPage() { return !st.stopped && !host.isConnected; },
      release(from) { if (from !== host) return; st.drop = setTimeout(() => { if (!host.isConnected) { stop(); if (MAPS[key] === handle) delete MAPS[key]; } }, PARK_MS); },
      move(to) {
        clearTimeout(st.drop);
        host = to;
        if (st.m) { host.appendChild(st.m); if (st.tick) host.setAttribute('data-state', 'ok'); }
        // HA's map may build its engine anew when it is moved: look for it again and draw the route whole.
        st.ml = st.lf = null; st.layer = null; clearInterval(st.tick); st.tick = null;
        if (!st.wait) { st.t0 = Date.now(); st.wait = setInterval(step, 150); }
        return handle;
      } };
    MAPS[key] = handle;
    return handle;
  };

  const defineElement = () => {
    if (typeof customElements === 'undefined' || !window.HTMLElement || customElements.get(TAG)) return;
    customElements.define(TAG, class extends HTMLElement {
      connectedCallback() { this.style.display = 'block'; this.style.position = 'relative'; this.style.overflow = 'hidden'; this._h = attach(this); }
      disconnectedCallback() { if (this._h) this._h.release(this); this._h = null; }
    });
  };
  defineElement();

  window._casoraFlightsMap = { TAG, routeOf, drawMaplibre, drawLeaflet, attach, usable, reset };
})();
