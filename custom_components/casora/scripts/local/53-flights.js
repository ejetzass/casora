// ── Flights (#683): the FlightRadar24 source and the tracked flights in the air ───────────────────
// One module for everything flights; other code sees window._casoraFlights only:
//   F.source(hass)            → entity_id of the tracked-flights sensor, or null
//   F.present(hass)           → FlightRadar24 is installed (any of its entities)
// The source is the sensor with the translation key additional_tracked on platform flightradar24, found by the
// shared finder. Never the "current in area" sensor; with several installs, the first by sorted entity ID. No setting.
(() => {
  const PLATFORM = 'flightradar24';
  const TRACKED_KEY = 'additional_tracked';

  const entries = (hass) => Object.values((hass && hass.entities) || {}).filter((e) => e && typeof e === 'object');

  // The shared finder (00-finder.js) does the lookup: by platform and translation key, a state present, not hidden,
  // the first by sorted entity ID. Never by name; no unique_id (the frontend's registry has none).
  const source = (hass) => {
    const D = window.casoraDevice;
    if (!D || typeof D.byKey !== 'function') return null;
    return D.byKey(hass, PLATFORM, TRACKED_KEY, 'sensor') || null;
  };

  const present = (hass) => entries(hass).some((e) => e.platform === PLATFORM);

  // ── In the air ───────────────────────────────────────────────────────────────────────────────
  // A tracked flight counts only on evidence of airborne movement: its position must have changed since this page
  // first saw it. The first position seen is a baseline, a scheduled time proves nothing. Movement is good for ten
  // minutes (HIDE); a frozen position after that is stale and drops out. A landed flight (on_ground 1) or one that
  // is not live drops its evidence at once. A lost connection, a page reload or an unavailable source starts over.
  // Evidence is per source and per flight key (ID and flight number), so a replaced or reused ID is a new flight.
  const HIDE = 600000;
  const evidence = new Map(); // key → { lat, lon, movedAt }
  let connection = null;
  let staleTimer = null;
  let staleAt = 0;

  const resetEvidence = () => { evidence.clear(); };

  // Connection events and a new connection object both mean: no evidence carried over.
  const hookConnection = (hass) => {
    const c = hass && hass.connection;
    if (!c || c === connection) return;
    const first = connection === null;
    connection = c;
    if (!first) resetEvidence();
    if (typeof c.addEventListener === 'function') {
      c.addEventListener('disconnected', resetEvidence);
      c.addEventListener('ready', resetEvidence);
    }
  };

  // The ground flag: 0, '0' and false mean airborne (the old branch's reading); 1, '1', true, a missing flag do not.
  const airFlag = (v) => v === 0 || v === '0' || v === false;
  const eligible = (f) => f.tracked_type === 'live' && airFlag(f.on_ground)
    && typeof f.latitude === 'number' && typeof f.longitude === 'number'
    && isFinite(f.latitude) && isFinite(f.longitude)
    && Math.abs(f.latitude) <= 90 && Math.abs(f.longitude) <= 180
    && !(f.latitude === 0 && f.longitude === 0);

  const flightKey = (f) => [f.id, f.flight_number, f.callsign, f.aircraft_registration].map((x) => String(x == null ? '' : x)).join('|');

  // One observation: the first sight is a baseline, a changed position is movement, an equal one renews nothing.
  const observe = (key, f, now) => {
    const ev = evidence.get(key);
    if (!ev) { evidence.set(key, { lat: f.latitude, lon: f.longitude, movedAt: null }); return; }
    if (ev.lat !== f.latitude || ev.lon !== f.longitude) {
      ev.lat = f.latitude; ev.lon = f.longitude; ev.movedAt = now;
    }
  };

  // A page redraw is due when a flight in the air goes stale; the rule itself still decides on every call.
  const scheduleStale = (at, now) => {
    if (!(at > now)) return;
    if (staleTimer && staleAt <= at) return;
    if (staleTimer) clearTimeout(staleTimer);
    staleAt = at;
    staleTimer = setTimeout(() => {
      staleTimer = null;
      if (window.casoraKickAll) window.casoraKickAll('flights');
    }, at - now);
  };

  const landing = (f) => {
    const t = f.time_estimated_arrival != null ? f.time_estimated_arrival : f.time_scheduled_arrival;
    return typeof t === 'number' && isFinite(t) ? t : null;
  };

  // The flights in the air now, the one that lands first first. Each row is plain data for the view.
  const airborne = (hass, now) => {
    hookConnection(hass);
    const id = source(hass);
    if (!id) return [];
    const st = (hass.states || {})[id];
    const list = st && st.attributes && Array.isArray(st.attributes.flights) ? st.attributes.flights : [];
    if (!st || st.state === 'unavailable' || st.state === 'unknown') {
      for (const k of [...evidence.keys()]) if (k.indexOf(id + '|') === 0) evidence.delete(k);
      return [];
    }
    const listed = new Set();
    const out = [];
    let next = 0;
    // The same key listed twice is one flight that FlightRadar24 cannot tell apart: no flight, never two.
    const copies = new Map();
    for (const f of list) if (f && typeof f === 'object') { const k = id + '|' + flightKey(f); copies.set(k, (copies.get(k) || 0) + 1); }
    for (const f of list) {
      if (!f || typeof f !== 'object') continue;
      const key = id + '|' + flightKey(f);
      listed.add(key);
      if (!eligible(f) || copies.get(key) > 1) { evidence.delete(key); continue; }
      observe(key, f, now);
      const ev = evidence.get(key);
      if (!ev || ev.movedAt == null || now - ev.movedAt >= HIDE) continue;
      const stale = ev.movedAt + HIDE;
      if (!next || stale < next) next = stale;
      out.push({
        key,
        label: String(f.flight_number || f.callsign || f.id || ''),
        origin: { city: f.airport_origin_city || '', iata: f.airport_origin_code_iata || '' },
        destination: { city: f.airport_destination_city || '', iata: f.airport_destination_code_iata || '' },
        landing: landing(f),
      });
    }
    for (const k of [...evidence.keys()]) if (k.indexOf(id + '|') === 0 && !listed.has(k)) evidence.delete(k);
    if (next) scheduleStale(next, now);
    out.sort((a, b) => (a.landing == null) - (b.landing == null) || (a.landing - b.landing)
      || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return out;
  };

  // ── Tile view (Home) ────────────────────────────────────────────────────────────────────────
  // The tile is named "Flüge" always. Line 1: the flight that lands first, with "+N" for the others in the air.
  // Line 2: the route. The short forms (IATA only) are for a narrow tile; the template picks by width.
  const TILE_NAME = 'Flüge';
  const IDLE = 'Kein Flug in der Luft';

  const sideText = (s, short) => (short ? (s.iata || s.city || '') : [s.city, s.iata].filter(Boolean).join(' '));
  const routeText = (row, short) => [sideText(row.origin, short), sideText(row.destination, short)]
    .filter(Boolean).join(' → ');

  // Dashboard: hidden unless a tracked flight is in the air. Studio preview (opts.preview): shown, with the state text.
  const tile = (hass, now, opts) => {
    const preview = !!(opts && opts.preview);
    if (!present(hass)) return { hidden: true, name: TILE_NAME, first: null, route: null, idle: null };
    const rows = airborne(hass, now);
    if (!rows.length) return { hidden: !preview, name: TILE_NAME, first: null, route: null, idle: preview ? IDLE : null };
    const lead = rows[0];
    const more = rows.length - 1;
    const line1 = String(lead.label) + (more > 0 ? ' +' + more : '');
    return {
      hidden: false, name: TILE_NAME, idle: null,
      first: { full: line1, short: line1 },
      route: { full: routeText(lead, false), short: routeText(lead, true) },
    };
  };
  const hidden = (hass, now) => tile(hass, now).hidden;
  // The source's state is read by the template, so the tile redraws when the source changes.
  const watch = (hass) => { const id = source(hass); return id ? [id] : []; };

  window._casoraFlights = { source, present, airborne, tile, hidden, routeText, watch };
})();
