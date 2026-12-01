// ── Flights: the FlightRadar24 source, the flights in the air, the Flights tile and the flight popups ─────
// One module for everything flights (Casora's own popups, v3). Other code sees window._casoraFlights only:
//   source(hass)  entity_id of the tracked-flights sensor, or null (the shared finder; no setting)
//   present(hass) FlightRadar24 is installed
//   airborne(hass, now)  the flights in the air: airborne movement seen, not a schedule; the one that lands first first
//   tile / hidden / watch  the Home tile: line 1 flight, time until landing, +N; line 2 the route (IATA on a phone)
//   model(hass, f, now)  the flight popup's text: airline line, Abflug and Ankunft (airport clock, home time, status,
//                        day word), progress, time until landing; one status rule and one landing rule
//   target / title / listModel / flightOf  which popup a tap opens: one flight → its popup, two or more → the list
//   popup / openWith / openFlight / openRow / sec  the drawn popups (Casora's v3 kit); a list row opens its flight
// Times: each airport's clock is Casora's clock formatter, read at the instant shifted by FlightRadar24's offset.
// Redraws: the tile and the popups are drawn again each minute, and when a flight goes stale (filter: flights cards only).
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
  const MIN = 60000;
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

  // The countdown ("landet in") moves every minute: while a flight is in the air, the tile and the popups are drawn
  // again at the next minute (casoraKickAll, the core's redraw of the cards).
  let minuteTimer = null;
  // Only the flights cards are drawn again: the tile (casora_flights) and the flight popup's cards (their code calls
  // window._casoraFlights). Other cards on the page keep their drawing.
  const wantsFlights = (el) => /casora_flights|casora_manage_flights|_casoraFlights/.test(JSON.stringify((el && el._config) || ''));
  const scheduleMinute = (now) => {
    if (minuteTimer) return;
    minuteTimer = setTimeout(() => {
      minuteTimer = null;
      if (window.casoraKickAll) window.casoraKickAll('flights', wantsFlights);
    }, MIN - (now % MIN));
  };

  // A page redraw is due when a flight in the air goes stale; the rule itself still decides on every call.
  const scheduleStale = (at, now) => {
    if (!(at > now)) return;
    if (staleTimer && staleAt <= at) return;
    if (staleTimer) clearTimeout(staleTimer);
    staleAt = at;
    staleTimer = setTimeout(() => {
      staleTimer = null;
      if (window.casoraKickAll) window.casoraKickAll('flights', wantsFlights);
    }, at - now);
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
        landing: arrivalOf(f),
        flight: f,
      });
    }
    for (const k of [...evidence.keys()]) if (k.indexOf(id + '|') === 0 && !listed.has(k)) evidence.delete(k);
    if (next) scheduleStale(next, now);
    if (out.length) scheduleMinute(now);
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
    const until = landingIn(lead.flight, now);
    const line1 = String(lead.label) + (until ? ' · ' + until : '') + (more > 0 ? ' +' + more : '');
    return {
      hidden: false, name: TILE_NAME, idle: null,
      // The parts of line 1, for the template: the flight number may wrap before the landing text, which never breaks.
      first: { full: line1, short: line1, flight: String(lead.label), until, more },
      route: { full: routeText(lead, false), short: routeText(lead, true) },
    };
  };
  const hidden = (hass, now) => tile(hass, now).hidden;
  // The source's state is read by the template, so the tile redraws when the source changes.
  const watch = (hass) => { const id = source(hass); return id ? [id] : []; };

  // ── Times (#684): the airport clock from FlightRadar24's offset, the home time when it differs ─────
  // FlightRadar24 gives Unix seconds per time and each airport's UTC offset in seconds. The airport clock is the core
  // formatter (window.casoraClockText, casora-core.js) read at the instant shifted by that offset, in UTC; the home
  // clock is the same formatter in HA's zone. The home time shows only when its UTC offset at that instant differs.
  // A time without its airport's offset shows no clock at all (no guess from the browser's zone).
  const LATE = 5 * MIN;      // the status threshold: a fixed value, no setting
  const NOT_YET = MIN;       // the time until landing is hidden under one minute

  const epoch = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v * 1000 : null);
  // The one arrival rule (landing and progress): the estimate, else the schedule. Milliseconds, or null.
  const arrivalOf = (f) => epoch(f.time_estimated_arrival) ?? epoch(f.time_scheduled_arrival);
  const offsetOf = (f, side) => {
    const v = f['airport_' + side + '_timezone_offset'];
    return typeof v === 'number' && isFinite(v) && Math.abs(v) <= 14 * 3600 ? v : null;
  };
  // 12 or 24 hours, in the order of 01-basis.js: the profile's time format first, else the HA user's language.
  const use12 = (hass) => {
    const f = hass && hass.locale && hass.locale.time_format;
    if (f === '12') return true;
    if (f === '24') return false;
    const lang = (hass && hass.locale && hass.locale.language) || (hass && hass.language) || (window.casoraLocale ? window.casoraLocale() : undefined);
    try { return !!new Intl.DateTimeFormat(lang, { hour: 'numeric' }).resolvedOptions().hour12; } catch (e) { return false; }
  };
  // The clock of the core formatter, passed the 12/24-hour choice per call.
  const coreClock = (zone, ms, twelve) => (typeof window.casoraClockText === 'function'
    ? window.casoraClockText({ locale: { time_zone: 'server' }, config: { time_zone: zone } }, twelve, new Date(ms))
    : null);
  const validZone = (z) => {
    if (!z) return null;
    try { new Intl.DateTimeFormat('en-US', { timeZone: String(z) }); return String(z); } catch (e) { return null; }
  };
  // The UTC offset of an HA zone at one instant, in seconds.
  const zoneSeconds = (zone, ms) => {
    const p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms))
      .forEach((x) => { p[x.type] = +x.value; });
    return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 1000;
  };
  const homeCity = (zone) => (zone.indexOf('/') < 0 || zone.indexOf('Etc/') === 0 ? zone : zone.split('/').pop().replace(/_/g, ' '));
  const clockOf = (ms, off, twelve) => (off == null ? null : coreClock('UTC', ms + off * 1000, twelve));
  // { clock, city } of the home zone, or null when it is not set or shows the same offset as the airport.
  const homeOf = (hass, ms, off, twelve) => {
    const zone = validZone(hass && hass.config && hass.config.time_zone);
    if (!zone || off == null) return null;
    if (zoneSeconds(zone, ms) === off) return null;
    const clock = coreClock(zone, ms, twelve);
    return clock ? { clock, city: homeCity(zone) } : null;
  };

  // ONE status rule, for departure and arrival (the Flights screensaver reuses it). t = { sched, est, real } in ms.
  // A real departure reads "abgeflogen {time}", a real landing "gelandet {time}" (time = airport clock). Otherwise
  // the estimate against the schedule: under 5 minutes no status, else "{n} Min. später" or "{n} Min. früher".
  const statusOf = (kind, t, clock) => {
    if (t.real != null) {
      const at = clock(t.real);
      if (kind === 'departure') return at ? 'abgeflogen ' + at : 'abgeflogen';
      if (kind === 'arrival') return at ? 'gelandet ' + at : 'gelandet';
    }
    if (t.sched == null || t.est == null) return null;
    const d = t.est - t.sched;
    if (Math.abs(d) < LATE) return null;
    const n = Math.round(Math.abs(d) / MIN);
    return d > 0 ? n + ' Min. später' : n + ' Min. früher';
  };

  // Duration: "{h} Std. {m} Min.", under an hour "{m} Min.", whole hours "{h} Std.".
  const duration = (min) => {
    const h = Math.floor(min / 60), m = min % 60;
    if (h === 0) return m + ' Min.';
    if (m === 0) return h + ' Std.';
    return h + ' Std. ' + m + ' Min.';
  };
  // The time until landing (one rule for the tile and the popup): the estimate, else the schedule. Hidden under a
  // minute, when the time has passed, and after the real landing.
  const landingIn = (f, now) => {
    if (!f || epoch(f.time_real_arrival) != null) return null;
    const t = arrivalOf(f);
    if (t == null) return null;
    const left = t - now;
    if (left < NOT_YET) return null;
    return 'landet in ' + duration(Math.floor(left / MIN));
  };
  const hm = (ms) => { const m = Math.floor(ms / MIN); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  // Progress from the real departure (else the estimate, else the schedule) to the estimated arrival (else scheduled).
  const progressOf = (f, now) => {
    const base = epoch(f.time_real_departure) ?? epoch(f.time_estimated_departure) ?? epoch(f.time_scheduled_departure);
    // The real arrival when there is one (an early landing reads 100 %), else the estimate, else the schedule.
    const arr = epoch(f.time_real_arrival) ?? arrivalOf(f);
    if (base == null || arr == null || arr <= base) return null;
    const total = arr - base;
    const flown = Math.min(total, Math.max(0, now - base));
    return { text: hm(flown) + ' von ' + hm(total), pct: Math.round(flown / total * 100) };
  };

  const place = (f, side) => [f['airport_' + side + '_city'], f['airport_' + side + '_code_iata']]
    .filter((x) => x != null && String(x).trim() !== '').map(String).join(' ');
  // The day marker of an airport line: the airport's local calendar day against today at home (HA's zone). Today has
  // no marker; Morgen and Gestern are the dashboard's own phrases; further away a German weekday and the short date,
  // as the football tile does. Nothing without an HA zone or the airport's offset.
  const DAY_MS = 86400000;
  const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const dayWord = (zone, ms, off, now) => {
    if (!zone || off == null) return '';
    const n = Math.floor((ms + off * 1000) / DAY_MS) - Math.floor((now + zoneSeconds(zone, now) * 1000) / DAY_MS);
    if (n === 0) return '';
    if (n === 1) return 'Morgen';
    if (n === -1) return 'Gestern';
    const d = new Date(Math.floor((ms + off * 1000) / DAY_MS) * DAY_MS);
    return WEEKDAYS[d.getUTCDay()] + ' ' + String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.';
  };
  const flightNo = (f) => String(f.flight_number || f.callsign || f.id || '');
  // One side of the flight: the leading time is the estimate (else the schedule); after the real time it is the
  // schedule, and the real time is named in the status. Line: "09:00 (10:00 Amsterdam) · abgeflogen 09:12".
  const sideOf = (hass, f, isDep, twelve, now) => {
    const stamp = isDep ? 'departure' : 'arrival';
    const off = offsetOf(f, isDep ? 'origin' : 'destination');
    const t = { sched: epoch(f['time_scheduled_' + stamp]), est: epoch(f['time_estimated_' + stamp]), real: epoch(f['time_real_' + stamp]) };
    const lead = t.real != null ? (t.sched ?? t.est) : (t.est ?? t.sched);
    const clock = (ms) => clockOf(ms, off, twelve);
    const at = lead == null ? null : clock(lead);
    const home = at && lead != null ? homeOf(hass, lead, off, twelve) : null;
    const status = statusOf(isDep ? 'departure' : 'arrival', t, clock);
    const first = at ? at + (home ? ' (' + home.clock + ' ' + home.city + ')' : '') : null;
    const zone = validZone(hass && hass.config && hass.config.time_zone);
    const day = lead != null ? dayWord(zone, lead, off, now) : '';
    const where = place(f, isDep ? 'origin' : 'destination');
    return { label: isDep ? 'Abflug' : 'Ankunft', place: [where, day].filter(Boolean).join(' · '), day, status, time: first || '',
      line: [first, status].filter(Boolean).join(' · ') };
  };

  // The flight popup's model: the text the user reads. Strings are plain data; the drawing escapes them.
  const model = (hass, f, now) => {
    const twelve = use12(hass);
    const dep = sideOf(hass, f, true, twelve, now);
    const arr = sideOf(hass, f, false, twelve, now);
    const sub = [f.airline_short || f.airline, f.aircraft_model].filter((x) => x != null && String(x).trim() !== '').join(' · ');
    const landed = epoch(f.time_real_arrival) != null;
    return { title: flightNo(f), sub, dep, arr: Object.assign(arr, { landing: landingIn(f, now), landed }), progress: progressOf(f, now) };
  };

  // Which popup a tap on the tile opens: one flight → its popup, two or more → the list, none → nothing.
  const target = (hass, now) => {
    const rows = airborne(hass, now);
    if (!rows.length) return null;
    return rows.length === 1 ? { kind: 'flight', key: rows[0].key } : { kind: 'list', count: rows.length };
  };
  const flightOf = (hass, key, now) => {
    const row = airborne(hass, now).filter((r) => r.key === key)[0];
    return row ? row.flight : null;
  };
  const title = (hass, now) => {
    const t = target(hass, now);
    return t && t.kind === 'flight' ? flightNo(flightOf(hass, t.key, now)) : TILE_NAME;
  };
  // The list popup: the title, the count under it, one row per flight (the one that lands first on top).
  const listModel = (hass, now) => {
    const rows = airborne(hass, now);
    return { title: TILE_NAME, line: rows.length + ' in der Luft',
      rows: rows.map((r) => ({ key: r.key, label: r.label, route: routeText(r, false) })) };
  };
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ── Popups (browser): Casora's v3 kit draws the parts live; the text is the model above ─────────
  // The flight popup: head (airline · aircraft), the Bühne (progress), the rows (Abflug, Ankunft, landet in). The
  // list popup: the count, then one row per flight; a row opens that flight's popup as a sub page.
  const ui = () => window._casoraUI;
  const kit = () => window._casoraSoftKit;
  const v3ready = () => { const U = ui(), K = kit(); return !!(U && K && U.v3 && U.v3() && U.stage && K.secCard && K.layout); };
  const watchOf = (hass) => { const s = source(hass); return s ? [s] : []; };
  // The card's code draws one part at the real time (sec's clock argument is left out: this is the card's element).
  const callOf = (part, key) => 'return window._casoraFlights ? window._casoraFlights.sec('
    + JSON.stringify(part) + ', ' + JSON.stringify(key || '') + ', states, hass) : "";';
  // The rows: Abflug and Ankunft only; the time until landing is the stage's value (popup v3 §3: nothing twice).
  // subWrap: the time line is read whole (the status must not be cut at phone width).
  // After a landing the stage says "gelandet {time}"; the arrival row keeps only the time, so nothing shows twice.
  const rowsOf = (m) => [{ label: m.dep.label, value: m.dep.place, sub: m.dep.line, subWrap: true },
    { label: m.arr.label, value: m.arr.place, sub: m.arr.landed ? m.arr.time : m.arr.line, subWrap: true }];
  // The stage: a flat S4 panel, no dial (popup v3 §4.6 is S4 for a program with an end; decided for now: until the map
  // takes the stage in #686, the dial is not used). The big value is the time until landing; when it is hidden, the
  // arrival status after a landing, else the bar text alone. The bar sits under the value, the "von" line under it.
  const stageOf = (m) => {
    const U = ui();
    const p = m.progress;
    const pct = p ? p.pct / 100 : undefined;
    if (m.arr.landing) return U.stage('progress', { dial: false, value: m.arr.landing, progress: pct, program: p ? p.text : undefined });
    if (m.arr.landed && m.arr.status) return U.stage('progress', { dial: false, value: m.arr.status, progress: pct, program: p ? p.text : undefined });
    if (p) return U.stage('progress', { dial: false, value: p.text, progress: pct });
    return U.stage('progress', { dial: false, value: '–', progress: 0 });
  };
  // at: the clock to draw at (the browser leaves it out and gets the real time; the tests pass a fixed one).
  const sec = (part, key, states, hass, at) => {
    const U = ui();
    if (!U || !hass) return '';
    const h = states && states !== hass.states ? Object.assign({}, hass, { states }) : hass;
    const now = at == null ? Date.now() : at;
    if (part === 'listhead') return U.line(listModel(h, now).line, []);
    if (part === 'list') {
      const html = listModel(h, now).rows.map((r) => {
        const one = [{ label: r.label, value: r.route, tappable: true }];
        return '<div data-casora-flight="' + esc(r.key)
          + '" role="button" tabindex="0" onclick="window._casoraFlights && window._casoraFlights.openRow(this)"'
          + ' onkeydown="if (event.key === \'Enter\' || event.key === \' \') { event.preventDefault(); window._casoraFlights && window._casoraFlights.openRow(this); }">'
          + U.group(one, null) + '</div>';
      }).join('');
      return U.stage('content', { html });
    }
    const f = flightFor(h, key, now);
    if (!f) return '';
    const m = model(h, f, now);
    if (part === 'head') return U.line(m.sub, []);
    if (part === 'stage') return stageOf(m);
    if (part === 'rows') return U.group(rowsOf(m));
    return '';
  };
  const flightCards = (hass, key) => {
    const K = kit(), S = (hass && hass.states) || {}, w = watchOf(hass);
    const f = { head: { card: K.secCard(w, callOf('head', key), S) }, stage: { card: K.secCard(w, callOf('stage', key), S) },
      rows: { card: K.secCard(w, callOf('rows', key), S) } };
    return K.layout({ fields: f, top: ['head'], stage: 'stage', left: [], right: ['rows'] });
  };
  const listCards = (hass) => {
    const K = kit(), S = (hass && hass.states) || {}, w = watchOf(hass);
    const f = { listhead: { card: K.secCard(w, callOf('listhead', ''), S) }, list: { card: K.secCard(w, callOf('list', ''), S) } };
    return K.layout({ fields: f, top: ['listhead'], stage: 'list', left: [], right: [] });
  };
  // The popup the tile opens; nothing when no flight is in the air or the v3 kit is not there.
  const popup = (hass, now) => {
    const t = target(hass, now);
    if (!t || !v3ready()) { pinned = null; return { type: 'vertical-stack', cards: [] }; }
    pinned = t.kind === 'flight' ? { key: t.key, flight: flightOf(hass, t.key, now) } : null;
    return t.kind === 'flight' ? flightCards(hass, t.key) : listCards(hass);
  };
  // An open flight popup keeps its flight when the flight lands, with "gelandet {time}", until the popup is closed.
  // The tile and the list drop a landed flight at once (airborne()); only the open popup keeps it.
  let pinned = null;
  const popupOpen = () => {
    const P = window.casoraPopup;
    const el = P && P.shown;
    return !!(el && el.hasAttribute && el.hasAttribute('open'));
  };
  const listedFlight = (hass, key) => {
    const id = source(hass);
    const st = id && hass.states ? hass.states[id] : null;
    const list = st && st.attributes && Array.isArray(st.attributes.flights) ? st.attributes.flights : [];
    for (const f of list) if (f && typeof f === 'object' && id + '|' + flightKey(f) === key) return f;
    return null;
  };
  // The flight the popup draws: the one in the air, else (an open popup only) the flight as the feed last listed it;
  // when FlightRadar24 drops the flight, the last version seen stays in the popup until it is closed.
  const flightFor = (hass, key, now) => {
    const air = flightOf(hass, key, now);
    if (!(pinned && pinned.key === key && popupOpen())) return air;
    const seen = listedFlight(hass, key) || air;
    if (seen) pinned.flight = seen;
    return seen || pinned.flight || null;
  };
  // Opens the flight's popup as a sub page (back to the list). The popup pins the flight it shows.
  const openWith = (hass, key, now) => {
    const P = window.casoraPopup;
    const f = hass && P && P.sub ? flightFor(hass, key, now) : null;
    if (!f || !v3ready()) return false;
    // The sub page keeps the open popup's look (popup_styles: row radius, plate animation, frost), as 17-update-detail.js does.
    const prev = P.current;
    pinned = { key, flight: f };
    P.sub({ title: flightNo(f), content: flightCards(hass, key), variant: 'v3',
      style: window.casoraPopupWidth ? window.casoraPopupWidth('one') : undefined,
      popup_styles: prev && prev.popup_styles });
    return true;
  };
  const openFlight = (key) => {
    const ha = document.querySelector('home-assistant');
    openWith(ha && ha.hass, key, Date.now());
  };
  const openRow = (el) => openFlight(el && el.getAttribute ? el.getAttribute('data-casora-flight') : null);

  // ── Manage flights: the popup lists every tracked flight and adds or stops one ────────────────────────
  // Add and stop write only through FlightRadar24's own text entities (Add to track, Remove from track), found by the
  // shared finder. A command counts as done only when the tracked list confirms it. Stop asks first: the first tap
  // turns the action into "Bestätigen" for 4 s. Each wait is bounded (30 s), with no retry. The feedback is moved
  // by paint() without redrawing the field, so the focus stays.
  const ADD_KEY = 'add_track';
  const REMOVE_KEY = 'remove_track';
  const WAIT = 30000;
  const ARM_FOR = 4000;
  const MANAGE_NAME = 'Flüge verwalten';
  const PLACEHOLDER = 'Flugnummer, Rufzeichen oder Registrierung';
  const manage = { draft: '', add: null, stop: null, armed: null, armTimer: null };
  const ADD_MSG = { empty: 'Bitte eine Flugkennung eingeben.', pending: 'Wird hinzugefügt …', confirmed: 'Flug wird verfolgt',
    tracked: 'Flug wird bereits verfolgt', unconfirmed: 'Hinzufügen nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.',
    failed: 'Hinzufügen fehlgeschlagen. Prüfe die Flugkennung und die Verbindung zu FlightRadar24, dann versuche es erneut.',
    denied: 'Keine Berechtigung, den Flug hinzuzufügen. Bitte einen Administrator, dir die Berechtigung zu geben.' };
  const STOP_MSG = { pending: 'Verfolgung wird beendet …', confirmed: 'Verfolgung beendet',
    unconfirmed: 'Beenden nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.',
    failed: 'Beenden fehlgeschlagen. Prüfe die Verbindung zu FlightRadar24, dann versuche es erneut.',
    denied: 'Keine Berechtigung, die Verfolgung zu beenden. Bitte einen Administrator, dir die Berechtigung zu geben.' };

  // Every flight the source lists (in the air or not): the tracked list the manage popup shows and counts.
  const trackedOf = (hass) => {
    const id = source(hass);
    const st = id && hass && hass.states ? hass.states[id] : null;
    const list = st && st.attributes && Array.isArray(st.attributes.flights) ? st.attributes.flights : [];
    return list.filter((f) => f && typeof f === 'object');
  };
  const idOf = (f) => String(f.id == null ? '' : f.id);
  const idents = (f) => [f.flight_number, f.callsign, f.aircraft_registration]
    .filter((x) => x != null && String(x).trim() !== '').map((x) => String(x).trim().toUpperCase());
  const identOf = (f) => String(f.flight_number || f.callsign || f.aircraft_registration || '').trim();
  const countText = (n) => (n === 0 ? 'Keine verfolgten Flüge' : n === 1 ? '1 verfolgter Flug' : n + ' verfolgte Flüge');
  // The Home tile: named "Flüge verwalten", always there with FlightRadar24; the state line is the count.
  const manageTile = (hass) => ({ hidden: !present(hass), name: MANAGE_NAME, state: countText(trackedOf(hass).length) });

  const entityOf = (hass, key) => {
    const D = window.casoraDevice;
    return D && typeof D.byKey === 'function' ? D.byKey(hass, PLATFORM, key, 'text') : null;
  };
  // A refused call (the user may not use the entity) is named apart from a failed one: the fix is a permission.
  const refused = (e) => !!e && (e.code === 'unauthorized' || /unauthori[sz]ed/i.test(String(e.message || '')));
  const send = (hass, entity, value, attempt, onFail) => {
    let sent;
    try { sent = Promise.resolve(hass.callService('text', 'set_value', { value }, { entity_id: entity })); }
    catch (e) { sent = Promise.reject(e); }
    sent.then(null, (e) => { if (attempt.state === 'pending') onFail(refused(e) ? 'denied' : 'failed'); });
  };

  // Redraws the feedback and the stop actions in the open popup, without drawing the field again.
  const deepAll = (sel, root, out) => {
    out = out || []; root = root || document;
    if (!root || !root.querySelectorAll) return out;
    [].forEach.call(root.querySelectorAll(sel), (x) => out.push(x));
    [].forEach.call(root.querySelectorAll('*'), (el) => { if (el.shadowRoot) deepAll(sel, el.shadowRoot, out); });
    return out;
  };
  const paint = () => {
    try {
      const a = manage.add, s = manage.stop;
      deepAll('[data-flights-msg]').forEach((m) => { m.textContent = a && ADD_MSG[a.state] ? ADD_MSG[a.state] : ''; });
      deepAll('[data-flights-stop-msg]').forEach((m) => { m.textContent = s && STOP_MSG[s.state] ? STOP_MSG[s.state] : ''; });
      deepAll('[data-flights-stop]').forEach((b) => {
        b.textContent = manage.armed === b.getAttribute('data-flights-stop') ? 'Bestätigen' : 'Verfolgung beenden';
      });
      deepAll('[data-flights-add]').forEach((b) => { b.setAttribute('aria-disabled', a && a.state === 'pending' ? 'true' : 'false'); });
    } catch (e) { /* no page: nothing to paint */ }
  };
  const setState = (a, state) => {
    a.state = state;
    if (a.timer) { clearTimeout(a.timer); a.timer = null; }
    if (state === 'confirmed' || state === 'tracked') manage.draft = '';
    paint();
  };

  // Add: one call per attempt, no retry. The attempt is confirmed when a new flight matches the identifier.
  const addFlight = (hass, text) => {
    const value = String(text == null ? '' : text).trim();
    if (manage.add && manage.add.state === 'pending') return manage.add;
    const a = { ident: value.toUpperCase(), state: null, base: [], timer: null };
    manage.add = a;
    if (!value) a.state = 'empty';
    else if (trackedOf(hass).some((f) => idents(f).indexOf(a.ident) >= 0)) a.state = 'tracked';
    else {
      const entity = entityOf(hass, ADD_KEY);
      if (!entity) a.state = 'failed';
      else {
        a.state = 'pending';
        a.base = trackedOf(hass).map(idOf);
        a.timer = setTimeout(() => { if (a.state === 'pending') setState(a, 'unconfirmed'); }, WAIT);
        send(hass, entity, value, a, (state) => setState(a, state));
      }
    }
    paint();
    return a;
  };
  // Stop: the first tap arms the confirmation; the second sends the removal by flight number, callsign or registration.
  const stopTap = (hass, id, now) => {
    const key = String(id);
    if (manage.stop && manage.stop.state === 'pending') return 'busy';
    const f = trackedOf(hass).filter((x) => idOf(x) === key)[0];
    if (!f) return 'missing';
    if (manage.armed !== key) {
      manage.armed = key;
      if (manage.armTimer) clearTimeout(manage.armTimer);
      manage.armTimer = setTimeout(() => { manage.armed = null; manage.armTimer = null; paint(); }, ARM_FOR);
      paint();
      return 'armed';
    }
    manage.armed = null;
    if (manage.armTimer) { clearTimeout(manage.armTimer); manage.armTimer = null; }
    const value = identOf(f);
    const entity = entityOf(hass, REMOVE_KEY);
    const a = manage.stop = { id: key, state: 'pending', timer: null };
    if (!value || !entity) { a.state = 'failed'; paint(); return 'failed'; }
    a.timer = setTimeout(() => { if (a.state === 'pending') setState(a, 'unconfirmed'); }, WAIT);
    send(hass, entity, value, a, (state) => setState(a, state));
    paint();
    return 'pending';
  };
  // Settles an attempt at render time, when the list shows (or no longer shows) the flight it waited for.
  const confirmAdd = (hass) => {
    const a = manage.add;
    if (!a || a.state !== 'pending') return;
    if (trackedOf(hass).some((f) => a.base.indexOf(idOf(f)) < 0 && idents(f).indexOf(a.ident) >= 0)) setState(a, 'confirmed');
  };
  const confirmStop = (hass) => {
    const s = manage.stop;
    if (!s || s.state !== 'pending') return;
    if (!trackedOf(hass).some((f) => idOf(f) === s.id)) setState(s, 'confirmed');
  };

  // The popup's HTML: the field and the add button, the feedback, then one row per tracked flight (or the empty text).
  const rowHtml = (f, stopping) => {
    const id = idOf(f);
    const route = routeText({ origin: { city: f.airport_origin_city || '', iata: f.airport_origin_code_iata || '' },
      destination: { city: f.airport_destination_city || '', iata: f.airport_destination_code_iata || '' } }, false);
    return '<div data-flights-row="' + esc(id) + '" style="display:flex;align-items:center;gap:12px;padding:10px 0;">'
      + '<div style="min-width:0;flex:1 1 auto;"><div style="font-weight:700;">' + esc(String(f.flight_number || f.callsign || f.id || '')) + '</div>'
      + (route ? '<div style="font-size:13px;opacity:.8;">' + esc(route) + '</div>' : '') + '</div>'
      + '<span role="button" tabindex="0" data-flights-stop="' + esc(id) + '" style="font-weight:600;white-space:nowrap;cursor:pointer;color:var(--primary-color,#0a84ff);">'
      + esc(manage.armed === id ? 'Bestätigen' : 'Verfolgung beenden') + '</span></div>';
  };
  const manageHtml = (hass, now) => {
    confirmAdd(hass);
    confirmStop(hass);
    const a = manage.add, s = manage.stop;
    const busy = !!a && a.state === 'pending';
    const msg = a && ADD_MSG[a.state] ? ADD_MSG[a.state] : '';
    const rows = trackedOf(hass);
    const formHtml = '<div style="display:flex;gap:8px;align-items:center;">'
      + '<input data-flights-in type="text" autocomplete="off" placeholder="' + esc(PLACEHOLDER) + '" value="' + esc(manage.draft)
      + '" style="flex:1 1 auto;min-width:0;font:inherit;padding:10px 12px;border-radius:12px;border:0;background:var(--casora-popup-row-fill,rgba(127,127,127,.15));color:inherit;">'
      + '<span role="button" tabindex="0" data-flights-add aria-disabled="' + (busy ? 'true' : 'false')
      + '" style="font-weight:600;white-space:nowrap;cursor:pointer;color:var(--primary-color,#0a84ff);">Hinzufügen</span></div>'
      + '<div data-flights-msg style="min-height:20px;font-size:13px;opacity:.9;">' + esc(msg) + '</div>';
    const listHtml = rows.length ? rows.map((f) => rowHtml(f)).join('')
      : '<div style="opacity:.8;">' + esc('Keine verfolgten Flüge') + '</div>';
    const stopMsg = s && STOP_MSG[s.state] ? STOP_MSG[s.state] : '';
    return '<div style="display:flex;flex-direction:column;gap:12px;">' + formHtml + '<div>' + listHtml + '</div>'
      + '<div data-flights-stop-msg style="min-height:20px;font-size:13px;opacity:.9;">' + esc(stopMsg) + '</div></div>';
  };
  // The card's part: the page's own stage (UI.stage, S8 content) when the kit is there.
  const manageSec = (states, hass, at) => {
    const h = states && hass && states !== hass.states ? Object.assign({}, hass, { states }) : hass;
    const now = at == null ? Date.now() : at;
    const html = manageHtml(h, now);
    const U = ui();
    return U && U.stage ? U.stage('content', { html }) : html;
  };
  // The Manage flights popup: one card, redrawn when the source changes (the list and the count follow outside changes).
  const managePopup = (hass) => {
    if (!v3ready()) return { type: 'vertical-stack', cards: [] };
    const K = kit(), S = (hass && hass.states) || {}, w = watchOf(hass);
    const card = { card: K.secCard(w, 'return window._casoraFlights ? window._casoraFlights.manageSec(states, hass) : "";', S) };
    return K.layout({ fields: { stage: card }, top: [], stage: 'stage', left: [], right: [] });
  };

  // Input, click and keys: one capture listener each, found through the path (the popup sits in shadow roots).
  const pathOf = (ev) => (ev && ev.composedPath ? ev.composedPath() : [ev && ev.target]) || [];
  const hit = (ev, attr) => pathOf(ev).filter((el) => el && el.getAttribute && el.getAttribute(attr) != null)[0] || null;
  const hassNow = () => { const ha = document.querySelector('home-assistant'); return ha ? ha.hass : null; };
  const manageInput = (ev) => { const el = hit(ev, 'data-flights-in'); if (el) manage.draft = String(el.value == null ? '' : el.value); };
  const manageClick = (ev) => {
    if (hit(ev, 'data-flights-add')) { addFlight(hassNow(), manage.draft); return; }
    const st = hit(ev, 'data-flights-stop');
    if (st) stopTap(hassNow(), st.getAttribute('data-flights-stop'), Date.now());
  };
  const manageKey = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const el = hit(ev, 'data-flights-add') || hit(ev, 'data-flights-stop') || (ev.key === 'Enter' ? hit(ev, 'data-flights-in') : null);
    if (!el) return;
    if (ev.preventDefault) ev.preventDefault();
    if (el.getAttribute('data-flights-in') != null) addFlight(hassNow(), manage.draft);
    else if (el.getAttribute('data-flights-add') != null) addFlight(hassNow(), manage.draft);
    else stopTap(hassNow(), el.getAttribute('data-flights-stop'), Date.now());
  };
  const installManage = () => {
    try {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
      document.addEventListener('click', manageClick, true);
      document.addEventListener('keydown', manageKey, true);
      document.addEventListener('input', manageInput, true);
    } catch (e) { /* no page */ }
  };
  installManage();

  window._casoraFlights = { source, present, airborne, tile, hidden, routeText, watch,
    model, target, flightOf, title, listModel,
    sec, popup, openWith, openFlight, openRow,
    manageTile, manageHtml, manageSec, managePopup, addFlight, stopTap };
})();
