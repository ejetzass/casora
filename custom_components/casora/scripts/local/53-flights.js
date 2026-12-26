// ── Flights: the FlightRadar24 source, the flights in the air, the Flights tile and the flight popups ─────
// One module for everything flights (Casora's own popups, v3). Other code sees window._casoraFlights only:
//   present(hass) FlightRadar24 is installed
//   airborne(hass, now)  the flights in the air: live, airborne per FlightRadar24, a real position; the one that lands first first
//   tile / hidden / watch  the Home tile: line 1 flight, time until landing, +N; line 2 the route (IATA on a phone)
//   model(hass, f, now)  the flight popup's text: airline line, Abflug and Ankunft (airport clock, home time, status,
//                        day word), progress, time until landing; one status rule and one landing rule
//   photoHtml / photoFailed  the aircraft photo's markup (model.photo; none, no markup) and its removal when it fails to load
//   title / width / popup / sec / openRow  the drawn popups (Casora's v3 kit): one flight → its popup, two or more → the list; a list row opens its flight
//   watch(hass)  the states the tile reads: the tracked-flights sensor (the shared finder, no setting), none without one
// Times: each airport's clock is Casora's clock formatter, read at the instant shifted by FlightRadar24's offset.
// Redraws: the tile and the popups are drawn again each minute (filter: flights cards only).
(() => {
  if (window._casoraFlights) return;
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
  // A tracked flight is in the air as FlightRadar24 reports it: a live entry, the ground flag airborne, a real position.
  // Out of coverage the integration keeps the flight airborne with its last position, so a frozen position proves
  // nothing. segment_state (undocumented) only ends a flight: landed, arrived or lost; a missing or other value is ignored.
  const MIN = 60000;
  const ENDED = ['landed', 'arrived', 'lost'];

  // The ground flag: 0, '0' and false mean airborne (the old branch's reading); 1, '1', true, a missing flag do not.
  const airFlag = (v) => v === 0 || v === '0' || v === false;
  const eligible = (f) => f.tracked_type === 'live' && airFlag(f.on_ground) && ENDED.indexOf(f.segment_state) < 0
    && typeof f.latitude === 'number' && typeof f.longitude === 'number'
    && isFinite(f.latitude) && isFinite(f.longitude)
    && Math.abs(f.latitude) <= 90 && Math.abs(f.longitude) <= 180
    && !(f.latitude === 0 && f.longitude === 0);

  const flightKey = (f) => [f.id, f.flight_number, f.callsign, f.aircraft_registration].map((x) => String(x == null ? '' : x)).join('|');

  // The countdown ("landet in") moves every minute: while a flight is in the air, the tile and the popups are drawn
  // again at the next minute (casoraKickAll, the core's redraw of the cards).
  let minuteTimer = null;
  // Only the flights cards are drawn again: the tile (casora_flights) and the flight popup's cards (their code calls
  // window._casoraFlights). Other cards on the page keep their drawing.
  // The manage popup's form card is left out: a redraw must never replace the field (its focus and caret).
  // The stage card is left out while it holds the map (a redraw would build the map again) unless `force`: the map came or went.
  const wantsFlights = (el, force) => {
    const cfg = JSON.stringify((el && el._config) || '');
    return /casora_flights|_casoraFlights/.test(cfg) && !/manageSec\(\\?"form/.test(cfg)
      && (force || !(mapOn() && /\bsec\(\\?"stage/.test(cfg)));
  };
  const redrawFlights = (force) => { if (window.casoraKickAll) window.casoraKickAll('flights', (el) => wantsFlights(el, force)); };
  const scheduleMinute = (now) => {
    if (minuteTimer) return;
    // timer-intl: the row clock goes through casoraClockText in casora-core.js or casora-time.js, which this script cannot cache (its own zone and 12/24-hour formats are cached)
    minuteTimer = setTimeout(() => {
      minuteTimer = null;
      redrawFlights(false);
    }, MIN - (now % MIN));
  };

  // The flights in the air now, the one that lands first first. Each row is plain data for the view.
  const airborne = (hass, now) => {
    const id = source(hass);
    if (!id) return [];
    const st = (hass.states || {})[id];
    const list = st && st.attributes && Array.isArray(st.attributes.flights) ? st.attributes.flights : [];
    if (!st || st.state === 'unavailable' || st.state === 'unknown') return [];
    const out = [];
    // The same key listed twice is one flight that FlightRadar24 cannot tell apart: no flight, never two.
    const copies = new Map();
    for (const f of list) if (f && typeof f === 'object') { const k = id + '|' + flightKey(f); copies.set(k, (copies.get(k) || 0) + 1); }
    for (const f of list) {
      if (!f || typeof f !== 'object') continue;
      const key = id + '|' + flightKey(f);
      if (!eligible(f) || copies.get(key) > 1) continue;
      out.push({
        key,
        label: String(f.flight_number || f.callsign || f.id || ''),
        origin: { city: f.airport_origin_city || '', iata: f.airport_origin_code_iata || '' },
        destination: { city: f.airport_destination_city || '', iata: f.airport_destination_code_iata || '' },
        landing: arrivalOf(f),
        flight: f,
      });
    }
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
  // formatter (window.casoraClockText, casora-core.js or casora-time.js) read at the instant shifted by that offset, in UTC; the home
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
  // The clock of the core formatter, passed the 12/24-hour choice per call.
  const coreClock = (zone, ms, twelve) => (typeof window.casoraClockText === 'function'
    ? window.casoraClockText({ locale: { time_zone: 'server' }, config: { time_zone: zone } }, twelve, new Date(ms))
    : null);
  const zoneFormats = new Map(); // zone -> its formatter, or null when the zone is not valid
  const zoneFormat = (z) => {
    if (!zoneFormats.has(z)) {
      let f = null;
      try { f = new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch (e) { f = null; } // display-zone: value, formatter parts only compute a zone offset
      zoneFormats.set(z, f);
    }
    return zoneFormats.get(z);
  };
  const validZone = (z) => (z && zoneFormat(String(z)) ? String(z) : null);
  // The UTC offset of an HA zone at one instant, in seconds.
  const zoneSeconds = (zone, ms) => {
    const p = {};
    zoneFormat(zone).formatToParts(new Date(ms))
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

  // ── Flight units (#688): one Studio setting (Dashboard scope, a draft) sets every speed and altitude ─────────────
  // The stored choice (variable flight_units: aviation | metric | imperial, or none) is read from the dashboard's config below.
  // With none, HA's unit system decides: metric gives Metric, US gives Imperial. FlightRadar24 reports feet and knots;
  // fmt() turns one reading and the choice into text with units. Knots are "kn" here, the phrase table
  // writes "kt" where that is the word (and km/u in Dutch).
  const UNIT_CHOICES = ['aviation', 'metric', 'imperial'];
  // [factor from FlightRadar24's unit, decimals, unit word]
  const UNIT_TABLE = {
    altitude: { aviation: [1, 0, 'ft'], metric: [0.3048, 0, 'm'], imperial: [1, 0, 'ft'] },
    speed: { aviation: [1, 0, 'kn'], metric: [1.852, 0, 'km/h'], imperial: [1.150779, 0, 'mph'] },
  };
  // The saved choice (room card, else the phone's casora_mobile_bg card). On purpose a copy of the settings finder in
  // casora-core.js (pick, deep, refresh: the hold_timers block), so that casora-core.js stays equal to Upstream; keep them alike.
  const unitsOf = (cfg) => {
    const set = (v) => v !== undefined && v !== null && v !== '';
    const views = (cfg && cfg.views) || [];
    let v;
    for (const view of views) {
      const hero = ((view || {}).cards || [])[0], x = hero && hero.variables && hero.variables.flight_units;
      if (set(x)) { v = x; break; }
    }
    if (v === undefined) {
      const walk = (o, d) => {
        if (!o || typeof o !== 'object' || d > 14) return undefined;
        if (Array.isArray(o)) { for (const k of o) { const r = walk(k, d + 1); if (r !== undefined) return r; } return undefined; }
        // The first shell card decides, also when it has no choice (as core does).
        if ([].concat(o.template || []).indexOf('casora_mobile_bg') >= 0) return (o.variables && o.variables.flight_units) || '';
        for (const key in o) { if (key !== 'variables' && Object.prototype.hasOwnProperty.call(o, key)) { const r = walk(o[key], d + 1); if (r !== undefined) return r; } }
        return undefined;
      };
      v = walk(views, 0);
    }
    return UNIT_CHOICES.indexOf(v) >= 0 ? v : '';
  };
  const deep = (root, tag, depth) => {
    if (!root || depth > 10 || !root.querySelector) return null;
    const hit = root.querySelector(tag);
    if (hit) return hit;
    const kids = root.querySelectorAll('*');
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].shadowRoot) { const f = deep(kids[i].shadowRoot, tag, depth + 1); if (f) return f; }
    }
    return null;
  };
  // The dashboard's config as core looks for it: not on Studio, settings or HA pages; the dashboard element is searched
  // at most every 5 s while none is known. Without a config the last choice stands.
  let huiRoot = null, huiLooked = 0, unitsMemo = null, unitsLast = '';
  const configNow = () => {
    const lp = typeof location !== 'undefined' ? location.pathname : '';
    if (/^\/(casora-studio|config|developer-tools|profile|hassio|history|logbook|energy|map|media-browser|todo|calendar)(\/|$)/.test(lp)) return null;
    if (!huiRoot || !huiRoot.isConnected) {
      huiRoot = null;
      if (Date.now() - huiLooked < 5000) return null;
      huiLooked = Date.now();
      huiRoot = deep(document, 'hui-root', 0);
    }
    return (huiRoot && huiRoot.lovelace && huiRoot.lovelace.config) || null;
  };
  const units = (hass) => {
    try {
      const cfg = configNow();
      if (cfg) { if (!unitsMemo || unitsMemo.cfg !== cfg) unitsMemo = { cfg, v: unitsOf(cfg) }; unitsLast = unitsMemo.v; }
    } catch (e) { /* the last choice stands */ }
    if (unitsLast) return unitsLast;
    const us = hass && hass.config && hass.config.unit_system;
    return us && us.length === 'mi' ? 'imperial' : 'metric';
  };
  const fmt = (kind, value, choice) => {
    const t = (UNIT_TABLE[kind] || {})[choice];
    if (!t || typeof value !== 'number' || !isFinite(value)) return '';
    const p = Math.pow(10, t[1]);
    let r = Math.round(value * t[0] * p) / p;
    if (r === 0) r = 0; // no negative zero
    let loc; try { loc = window.casoraLocale ? window.casoraLocale() : undefined; } catch (e) { loc = undefined; }
    const n = window.casoraNum ? window.casoraNum(r, t[1]) : r.toLocaleString(loc, { minimumFractionDigits: t[1], maximumFractionDigits: t[1] });
    // A no-break space: a number and its unit never split across two lines.
    return n + '\u00a0' + t[2];
  };
  // The direction is the track over the ground: FlightRadar24 gives the track, not the heading.
  const degrees = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 && v <= 360 ? (Math.round(v) % 360) + '\u00b0' : '');
  // Direction, speed and altitude as one block; a reading that is missing leaves out its row.
  const motionOf = (hass, f) => {
    const u = units(hass);
    return [['Kurs über Grund', degrees(f.heading)], ['Geschwindigkeit', fmt('speed', f.ground_speed, u)], ['Höhe', fmt('altitude', f.altitude, u)]]
      .filter((r) => r[1] !== '').map((r) => ({ label: r[0], value: r[1] }));
  };

  // The aircraft photo (FlightRadar24's aircraft_photo_small / _medium: web addresses only; the feed gives no credit).
  // An address that failed to load is not used again; with none left there is no photo.
  const failedPhotos = {};
  const webUrl = (u) => (typeof u === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(u) && !failedPhotos[u] ? u : null);
  const photoOf = (f) => {
    const small = webUrl(f.aircraft_photo_small), medium = webUrl(f.aircraft_photo_medium);
    return small || medium ? { small: small || medium, medium: medium || null } : null;
  };
  // The photo's markup: medium where there is room, small on a phone; a photo that fails to load is removed (photoFailed).
  // The box keeps FlightRadar24's own 16:9 room (no jump when the picture loads); the picture is fitted into it whole (contain), never cropped.
  const photoHtml = (photo, style) => !photo ? '' : '<div data-casora-photo style="aspect-ratio:16/9;border-radius:12px;overflow:hidden;' + esc(style || '') + '"><picture style="display:block;height:100%">'
    + (photo.medium ? '<source media="(min-width:600px)" srcset="' + esc(photo.medium) + '">' : '')
    + '<img src="' + esc(photo.small) + '" alt="' + esc(tr('Foto des Flugzeugs')) + '" style="display:block;width:100%;height:100%;object-fit:contain"'
    + ' onerror="window._casoraFlights && window._casoraFlights.photoFailed(this)"></picture></div>';
  const photoFailed = (img) => {
    const u = img && (img.currentSrc || img.src);
    if (u) failedPhotos[u] = true;
    const box = img && img.closest ? img.closest('[data-casora-photo]') : null;
    if (box) box.remove();
  };

  // The flight popup's model: the text the user reads. Strings are plain data; the drawing escapes them.
  const model = (hass, f, now) => {
    const twelve = typeof window.casoraUse12 === 'function' ? window.casoraUse12(hass) : false;   // the shared 12/24-hour rule
    const dep = sideOf(hass, f, true, twelve, now);
    const arr = sideOf(hass, f, false, twelve, now);
    const sub = [f.airline_short || f.airline, f.aircraft_model].filter((x) => x != null && String(x).trim() !== '').join(' · ');
    const landed = epoch(f.time_real_arrival) != null;
    return { title: flightNo(f), sub, dep, arr: Object.assign(arr, { landing: landingIn(f, now), landed }), progress: progressOf(f, now), motion: motionOf(hass, f), photo: photoOf(f) };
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
  // The map is the stage when it can be tried (the shared loader and HA's map service are there, and it has not failed
  // here); then the time until landing and the progress move into a row under Ankunft. Otherwise the panel below.
  const mapOn = () => { const M = window._casoraLiveMap; return !!(M && window._casoraFlightsMap && M.usable('popup')); };
  const label = (f) => tr('Karte mit der Route von ' + (f.airport_origin_city || f.airport_origin_code_iata || '–')
    + ' nach ' + (f.airport_destination_city || f.airport_destination_code_iata || '–'));
  // The popup's width kind for the popup frame: with the map the flight popup has two columns (map left, text right).
  const width = (hass, now) => { const t = target(hass, now); return t && t.kind === 'flight' && mapOn() ? 'two' : 'one'; };
  const mapStage = (f, key) => ui().stage('image', { html: '<div style="aspect-ratio:1/1;max-height:62vh;width:100%;">'
    + '<casora-flight-map data-user="popup" data-key="' + esc(key) + '" role="img" aria-label="' + esc(label(f)) + '" style="height:100%;"></casora-flight-map></div>' });
  // The time until landing (or the landed status) and the bar, under Ankunft.
  const landingRow = (m) => {
    const p = m.progress;
    const word = stand(m.arr.landing || (m.arr.landed && m.arr.status) || '');
    if (!word && !p) return '';
    const bar = p ? '<div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + esc(p.pct) + '" style="height:8px;border-radius:999px;overflow:hidden;margin-top:8px;'
      + 'background:var(--casora-soft-control-fill,rgba(127,127,127,.3));"><i style="display:block;height:100%;width:' + esc(p.pct) + '%;border-radius:inherit;'
      + 'background:var(--casora-popup-accent,var(--primary-color));"></i></div><div style="font-size:13px;margin-top:4px;color:var(--casora-popup-sub-color,var(--secondary-text-color));">' + esc(p.text) + '</div>' : '';
    return '<div style="margin:12px 4px 0;">' + (word ? '<div style="font-size:19px;font-weight:700;">' + esc(word) + '</div>' : '') + bar + '</div>';
  };
  const stageOf = (m) => {
    const U = ui();
    const p = m.progress;
    const pct = p ? p.pct / 100 : undefined;
    if (m.arr.landing) return U.stage('progress', { dial: false, value: stand(m.arr.landing), progress: pct, program: p ? p.text : undefined });
    if (m.arr.landed && m.arr.status) return U.stage('progress', { dial: false, value: stand(m.arr.status), progress: pct, program: p ? p.text : undefined });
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
        // page: the core's tap path (touchend and click, one open per tap); a bare onclick never fires on the wall tablet.
        const one = [{ label: r.label, value: r.route, tappable: true, page: 'flight|' + r.key }];
        return '<div data-casora-flight="' + esc(r.key)
          + '" role="button" tabindex="0"'
          + ' onkeydown="if (event.key === \'Enter\' || event.key === \' \') { event.preventDefault(); window._casoraFlights && window._casoraFlights.openRow(this); }">'
          + U.group(one, null) + '</div>';
      }).join('');
      return U.stage('content', { html });
    }
    const f = flightFor(h, key, now);
    if (!f) return '';
    const m = model(h, f, now);
    if (part === 'head') return U.line(m.sub, []);
    if (part === 'stage') return mapOn() ? mapStage(f, key) : stageOf(m);
    if (part === 'rows') return photoHtml(m.photo, 'margin:0 0 12px;') + U.group(rowsOf(m)) + (mapOn() ? landingRow(m) : '');
    if (part === 'motion') return m.motion.length ? U.group(m.motion) : '';
    return '';
  };
  const flightCards = (hass, key) => {
    const K = kit(), S = (hass && hass.states) || {}, w = watchOf(hass);
    const f = { head: { card: K.secCard(w, callOf('head', key), S) }, stage: { card: K.secCard(w, callOf('stage', key), S) },
      rows: { card: K.secCard(w, callOf('rows', key), S) }, motion: { card: K.secCard(w, callOf('motion', key), S) } };
    // The motion block sits under the rows (and the landing row). With the map, map left and text right stay as they
    // are: the column balance (text under the map) is off.
    return K.layout({ fields: f, top: ['head'], stage: 'stage', left: [], right: ['rows', 'motion'], noBalance: mapOn() });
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
    if (window._casoraLiveMap) window._casoraLiveMap.reset('popup');  // a newly opened popup tries the map again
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
    // The flight in the air, else (it dropped out since the list was drawn) as FlightRadar24 lists it; never an old pinned copy.
    const f = hass && P && P.sub ? flightOf(hass, key, now) || listedFlight(hass, key) : null;
    if (!f || !v3ready()) return false;
    // The sub page keeps the open popup's look (popup_styles: row radius, plate animation, frost), as 17-update-detail.js does.
    const prev = P.current;
    pinned = { key, flight: f };
    if (window._casoraLiveMap) window._casoraLiveMap.reset('popup');
    P.sub({ title: flightNo(f), content: flightCards(hass, key), variant: 'v3',
      style: window.casoraPopupWidth ? window.casoraPopupWidth(mapOn() ? 'two' : 'one') : undefined,
      popup_styles: prev && prev.popup_styles });
    return true;
  };
  const openFlight = (key) => {
    const ha = document.querySelector('home-assistant');
    openWith(ha && ha.hass, key, Date.now());
  };
  const openRow = (el) => openFlight(el && el.getAttribute ? el.getAttribute('data-casora-flight') : null);
  // The core's page row (data-casora-page="flight|<key>") calls this with the key.
  (window._casoraPages || (window._casoraPages = {})).flight = (key) => openFlight(key);

  // ── Manage flights: the popup lists every tracked flight and adds or stops one ────────────────────────
  // Add and stop write only through FlightRadar24's own text entities (Add to track, Remove from track), found by the
  // shared finder. A command counts as done only when the tracked list confirms it. Stop asks first through the core's
  // question (casoraAsk). Each wait is bounded (30 s), with no retry. The popup has two cards: the form (static
  // markup, so a redraw never replaces the field and its focus; the feedback is painted into its nodes) and the list
  // (drawn from the state, redrawn when the source changes).
  const ADD_KEY = 'add_track';
  const REMOVE_KEY = 'remove_track';
  const WAIT = 30000;
  const TAP_GUARD = 400;      // the core's arm guard (casora-core.js, data-casora-arm): taps closer than this are one tap
  const MANAGE_NAME = 'Flüge verwalten';
  const PLACEHOLDER = 'Flugnummer, Rufzeichen oder Registrierung';
  const STOP_WORD = 'Verfolgung beenden';
  const STOP_ASK = 'Beendet die Verfolgung in FlightRadar24 und kann zugehörige Benachrichtigungen stoppen. Automationen können den Flug erneut hinzufügen.';
  const tr = (x) => (window.casoraTr ? window.casoraTr(x) : x);
  // A text that stands alone starts with a capital, but only once it is translated (or German): an untranslated German
  // text stays lowercase, so the later DOM pass still matches its rules. The model and the tile's line 1 stay lowercase.
  const cap = (s) => String(s).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  const stand = (x) => {
    const t = tr(x), loc = String(window.casoraLocale ? window.casoraLocale() : 'de');
    return t !== x || loc === 'de' || /^de-/i.test(loc) ? cap(t) : t;
  };
  const fresh = () => ({ add: null, stop: null, asking: false });
  let manage = fresh();
  const ADD_MSG = { empty: 'Bitte eine Flugkennung eingeben.', pending: 'Wird hinzugefügt …', confirmed: 'Flug wird verfolgt',
    tracked: 'Flug wird bereits verfolgt', unconfirmed: 'Hinzufügen nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.',
    failed: 'Hinzufügen fehlgeschlagen. Prüfe die Flugkennung und die Verbindung zu FlightRadar24, dann versuche es erneut.',
    denied: 'Keine Berechtigung, den Flug hinzuzufügen. Bitte einen Administrator, dir die Berechtigung zu geben.' };
  const STOP_MSG = { pending: 'Verfolgung wird beendet …', confirmed: 'Verfolgung beendet',
    unconfirmed: 'Beenden nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.',
    failed: 'Beenden fehlgeschlagen. Prüfe die Verbindung zu FlightRadar24, dann versuche es erneut.',
    denied: 'Keine Berechtigung, die Verfolgung zu beenden. Bitte einen Administrator, dir die Berechtigung zu geben.' };

  // Every flight the source lists (in the air or not), once per flight key: the list the manage popup shows and counts.
  const trackedOf = (hass) => {
    const id = source(hass);
    const st = id && hass && hass.states ? hass.states[id] : null;
    const list = st && st.attributes && Array.isArray(st.attributes.flights) ? st.attributes.flights : [];
    const seen = {};
    return list.filter((f) => {
      if (!f || typeof f !== 'object') return false;
      const k = flightKey(f);
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  };
  // Which flight a row, a pending add or a pending stop means: FlightRadar24's ID (it survives a changed callsign), else the key.
  const idKey = (f) => (f.id != null && f.id !== '' ? 'id:' + f.id : flightKey(f));
  // A typed identifier and a listed one are the same without case, spaces and dashes ("KL 1234", "T-AAAA").
  const norm = (x) => String(x == null ? '' : x).toUpperCase().replace(/[\s-]/g, '');
  const idents = (f) => [f.flight_number, f.callsign, f.aircraft_registration].map(norm).filter((x) => x !== '');
  const identOf = (f) => String(f.flight_number || f.callsign || f.aircraft_registration || '').trim();
  const countText = (n) => (n === 0 ? 'Keine verfolgten Flüge' : n === 1 ? '1 verfolgter Flug' : n + ' verfolgte Flüge');
  // The Home tile: named "Flüge verwalten", always there with FlightRadar24; the state line is the count.
  const manageTile = (hass) => ({ hidden: !present(hass), name: MANAGE_NAME, state: countText(trackedOf(hass).length) });

  const entityOf = (hass, key) => {
    const D = window.casoraDevice;
    return D && typeof D.byKey === 'function' ? D.byKey(hass, PLATFORM, key, 'text') : null;
  };
  // The tile reads these states, so it redraws when the list or one of the two entities changes.
  const manageWatch = (hass) => [source(hass), entityOf(hass, ADD_KEY), entityOf(hass, REMOVE_KEY)].filter((x, i, a) => x && a.indexOf(x) === i);
  // A refused call (the user may not use the entity) is named apart from a failed one: the fix is a permission.
  const refused = (e) => !!e && (e.code === 'unauthorized' || /unauthori[sz]ed/i.test(String(e.message || '')));
  const send = (hass, entity, value, attempt, onFail) => {
    let sent;
    try { sent = Promise.resolve(hass.callService('text', 'set_value', { value }, { entity_id: entity })); }
    catch (e) { sent = Promise.reject(e); }
    sent.then(null, (e) => { if (attempt.state === 'pending') onFail(refused(e) ? 'denied' : 'failed'); });
  };

  // The open popup's nodes are painted in place (the popup sits in shadow roots).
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
      deepAll('[data-flights-msg]').forEach((m) => { m.textContent = a && ADD_MSG[a.state] ? tr(ADD_MSG[a.state]) : ''; });
      deepAll('[data-flights-stop-msg]').forEach((m) => { m.textContent = s && STOP_MSG[s.state] ? tr(STOP_MSG[s.state]) : ''; });
      deepAll('[data-flights-add]').forEach((b) => { b.setAttribute('aria-disabled', a && a.state === 'pending' ? 'true' : 'false'); });
    } catch (e) { /* no page: nothing to paint */ }
  };
  // Clears the field; with `only`, just when it still holds that sent text (text typed since the send stays).
  const sentOf = (x) => String(x == null ? '' : x).replace(/\s+/g, '');
  const clearField = (only) => {
    try { deepAll('[data-flights-in]').forEach((i) => { if (only === undefined || sentOf(i.value) === only) i.value = ''; }); } catch (e) { /* no page */ }
  };
  const fieldValue = () => {
    try { const i = deepAll('[data-flights-in]')[0]; return i ? sentOf(i.value) : ''; } catch (e) { return ''; }
  };
  // The list card shows the busy row: the flights cards are drawn again (only those: the filter).
  const redraw = () => { try { if (window.casoraKickAll) window.casoraKickAll('flights', wantsFlights); } catch (e) { /* the next state push redraws */ } };
  const setState = (a, state) => {
    a.state = state;
    if (state !== 'pending' && a.timer) { clearTimeout(a.timer); a.timer = null; }
    if (a === manage.add && (state === 'confirmed' || state === 'tracked')) clearField(a.sent);
    paint();
    redraw();
  };
  const resetManage = () => {
    [manage.add, manage.stop].forEach((a) => { if (a && a.timer) clearTimeout(a.timer); });
    manage = fresh();
    clearField();
    paint();
  };

  // Add: one call per attempt, no retry. The attempt is confirmed when a flight that was not listed before matches.
  const addDraft = (hass) => {
    const value = fieldValue();
    if (manage.add && manage.add.state === 'pending') return;
    const a = manage.add = { ident: norm(value), sent: value, state: null, base: [], timer: null };
    if (!a.ident) return setState(a, 'empty');
    if (trackedOf(hass).some((f) => idents(f).indexOf(a.ident) >= 0)) return setState(a, 'tracked');
    const entity = entityOf(hass, ADD_KEY);
    if (!entity) return setState(a, 'failed');
    a.base = trackedOf(hass).map(idKey);
    // timer-intl: only sets the state to unconfirmed, no format is built
    a.timer = setTimeout(() => { if (a.state === 'pending') setState(a, 'unconfirmed'); }, WAIT);
    setState(a, 'pending');
    send(hass, entity, value, a, (state) => setState(a, state));
  };
  // Stop: asked through the core's question first; yes sends the removal by flight number, callsign or registration.
  const sendStop = (hass, key) => {
    const f = trackedOf(hass).filter((x) => idKey(x) === key)[0];
    if (!f) return;
    const value = identOf(f);
    const entity = entityOf(hass, REMOVE_KEY);
    const a = manage.stop = { key, state: 'pending', timer: null };
    if (!value || !entity) return setState(a, 'failed');
    // timer-intl: only sets the state to unconfirmed, no format is built
    a.timer = setTimeout(() => { if (a.state === 'pending') setState(a, 'unconfirmed'); }, WAIT);
    setState(a, 'pending');
    send(hass, entity, value, a, (state) => setState(a, state));
  };
  const askStop = (hass, key) => {
    if (manage.asking || (manage.stop && manage.stop.state === 'pending')) return;
    if (typeof window.casoraAsk !== 'function') return;
    if (!trackedOf(hass).some((x) => idKey(x) === key)) return;
    manage.asking = true;
    const done = () => { manage.asking = false; };
    window.casoraAsk({ title: tr(STOP_WORD), text: tr(STOP_ASK), yes: tr(STOP_WORD), withPopup: true })
      .then((ok) => { done(); if (ok) sendStop(hassNow(), key); }, done);
  };
  // The core's arm guard: two taps closer than 400 ms are one (a double tap, a held key).
  const tapGuard = () => {
    const n = Date.now();
    if (n - (window._casoraUILastTap || 0) < TAP_GUARD) return false;
    window._casoraUILastTap = n;
    return true;
  };
  // Settles an attempt at render time, when the list shows (or no longer shows) the flight it waited for.
  const confirmAdd = (hass) => {
    const a = manage.add;
    if (!a || a.state !== 'pending') return;
    if (trackedOf(hass).some((f) => a.base.indexOf(idKey(f)) < 0 && idents(f).indexOf(a.ident) >= 0)) setState(a, 'confirmed');
  };
  const confirmStop = (hass) => {
    const s = manage.stop;
    if (!s || s.state !== 'pending') return;
    if (!trackedOf(hass).some((f) => idKey(f) === s.key)) setState(s, 'confirmed');
  };

  // The form: the field, the add button and the two feedback rows. The markup never changes (no value, no state), so
  // a redraw leaves the field alone; the module paints the feedback and the button into these nodes.
  // The field keeps its touches and keys, as the Assist field does: the popup section's button-card cancels a
  // touchend inside it (no focus on Android, #915) and takes Space as a tap. Enter still adds (capture listener).
  const FIELD_GUARD = ' ontouchstart="event.stopPropagation();"'
    + ' ontouchend="event.stopPropagation();if(document.activeElement!==this&&this.getRootNode().activeElement!==this){this.focus();}"'
    + ' onkeydown="event.stopPropagation();" onkeyup="event.stopPropagation();" onkeypress="event.stopPropagation();"';
  const FORM_HTML = '<style>[data-flights-add][aria-disabled="true"]{color:var(--casora-popup-sub-color,var(--secondary-text-color));opacity:.6;cursor:default;}'
    + '[data-flights-in]::placeholder{color:inherit;opacity:.72;}[data-flights-msg]:empty,[data-flights-stop-msg]:empty{display:none;}</style>'
    + '<div style="display:flex;flex-direction:column;gap:8px;">'
    + '<div style="display:flex;gap:8px;align-items:center;">'
    + '<input data-flights-in' + FIELD_GUARD + ' type="text" autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="' + esc(PLACEHOLDER)
    + '" aria-label="' + esc(PLACEHOLDER) + '" style="flex:1 1 auto;min-width:0;min-height:44px;box-sizing:border-box;font:inherit;font-size:16px;padding:10px 12px;border-radius:12px;border:0;box-shadow:inset 0 0 0 1px rgba(127,127,127,.55);'
    + 'background:var(--casora-popup-row-fill,rgba(127,127,127,.15));color:inherit;">'
    + '<span role="button" tabindex="0" data-flights-add aria-disabled="false" style="display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;'
    + 'padding:0 8px;box-sizing:border-box;font-weight:600;white-space:nowrap;cursor:pointer;color:var(--casora-popup-ui-action,var(--primary-color));">' + esc(tr('Hinzufügen')) + '</span></div>'
    + '<div data-flights-msg aria-live="polite" style="font-size:13px;color:var(--casora-popup-sub-color,var(--secondary-text-color));"></div>'
    + '<div data-flights-stop-msg aria-live="polite" style="font-size:13px;color:var(--casora-popup-sub-color,var(--secondary-text-color));"></div></div>';
  // One row per tracked flight: the core's row (number, route, the stop word at the right, grey while stopping) as one
  // 44-high control that names its flight.
  // A phone-width popup (the core's 600 px rule) drops the city names first: the IATA codes stay (as on the Flights tile).
  const narrow = () => { try { return !!(window.matchMedia && window.matchMedia('(max-width: 600px)').matches); } catch (e) { return false; } };
  const rowHtml = (f) => {
    const key = idKey(f);
    const no = String(f.flight_number || f.callsign || f.id || '');
    const route = routeText({ origin: { city: f.airport_origin_city || '', iata: f.airport_origin_code_iata || '' },
      destination: { city: f.airport_destination_city || '', iata: f.airport_destination_code_iata || '' } }, narrow());
    const U = ui();
    const busy = !!manage.stop && manage.stop.state === 'pending' && manage.stop.key === key;
    const row = { label: no, sub: route || undefined, action: STOP_WORD, actionTone: 'accent', actionBusy: busy, tappable: true, noChev: true };
    const groupHtml = U.group([row], null);
    return '<div data-flights-stop="' + esc(key) + '" role="button" tabindex="0" aria-label="' + esc(tr(STOP_WORD) + ': ' + no)
      + '" style="min-height:44px;cursor:pointer;">'
      + groupHtml + '</div>';
  };
  const listHtml = (hass) => {
    if (!ui() || !ui().group) return '';
    confirmAdd(hass);
    confirmStop(hass);
    const rows = trackedOf(hass);
    return rows.length ? rows.map(rowHtml).join('')
      : '<div style="color:var(--casora-popup-sub-color,var(--secondary-text-color));">' + esc(tr('Keine verfolgten Flüge')) + '</div>';
  };
  // A card's part: the page's own stage (UI.stage, S8 content) when the kit is there.
  const manageSec = (part, states, hass) => {
    const h = states && hass && states !== hass.states ? Object.assign({}, hass, { states }) : hass;
    const html = part === 'form' ? FORM_HTML : listHtml(h);
    const U = ui();
    return U && U.stage ? U.stage('content', { html }) : html;
  };
  // The Manage flights popup: the form (no watched entity, so it is never replaced) and the list (redrawn when the
  // source changes: it and the count follow outside changes). Opening starts clean: no old feedback, no draft.
  const sourceIds = (hass) => entries(hass).filter((e) => e.platform === PLATFORM && e.translation_key === TRACKED_KEY && e.entity_id)
    .map((e) => e.entity_id).filter((x, i, a) => a.indexOf(x) === i);
  const managePopup = (hass) => {
    resetManage();
    if (!v3ready()) return { type: 'vertical-stack', cards: [] };
    const K = kit(), S = (hass && hass.states) || {};
    const card = (part, watch) => ({ card: K.secCard(watch, 'return window._casoraFlights ? window._casoraFlights.manageSec('
      + JSON.stringify(part) + ', states, hass) : "";', S) });
    const list = card('list', watchOf(hass));
    // The kit keeps only watched states that exist now: the source may appear later, so the list card keeps its id anyway.
    list.card.triggers_update = sourceIds(hass);
    return K.layout({ fields: { form: card('form', []), list }, top: ['form'], stage: 'list', left: [], right: [] });
  };

  // Input, click and keys: one capture listener each, found through the path (the popup sits in shadow roots).
  const pathOf = (ev) => (ev && ev.composedPath ? ev.composedPath() : [ev && ev.target]) || [];
  const hit = (path, attr) => path.filter((el) => el && el.getAttribute && el.getAttribute(attr) != null)[0] || null;
  function hassNow() { const ha = document.querySelector('home-assistant'); return ha ? ha.hass : null; }
  // Add and Stop: one tap per finger or mouse click through the core's shared helper (the popup's button-card cancels
  // the click of a finger tap on a wall tablet). Keys stay below: Enter in the field adds too, and a held key or
  // composing does nothing (the helper's keys have neither).
  const manageHit = (path) => hit(path, 'data-flights-add') || hit(path, 'data-flights-stop');
  const manageTap = (el) => {
    if (el.getAttribute('data-flights-add') != null) { addDraft(hassNow()); return; }
    if (tapGuard()) askStop(hassNow(), el.getAttribute('data-flights-stop'));
  };
  const manageKey = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const path = pathOf(ev);
    const stop = hit(path, 'data-flights-stop');
    const add = hit(path, 'data-flights-add') || (ev.key === 'Enter' ? hit(path, 'data-flights-in') : null);
    if (!stop && !add) return;
    if (ev.preventDefault) ev.preventDefault();
    if (ev.repeat || ev.isComposing) return;
    if (stop) { if (tapGuard()) askStop(hassNow(), stop.getAttribute('data-flights-stop')); }
    else addDraft(hassNow());
  };
  const installManage = () => {
    try {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
      // casora-core loads first (casora-local waits for it); unit tests may load this module alone.
      if (typeof window.casoraTap === 'function') window.casoraTap(document, manageHit, manageTap, { keys: false });
      document.addEventListener('keydown', manageKey, true);
    } catch (e) { /* no page */ }
  };
  installManage();

  window._casoraFlights = { present, airborne, tile, hidden, watch,
    model, stand, photoHtml, photoFailed, title, sec, popup, openRow, mapFlight: flightFor, mapLabel: label, redraw: redrawFlights, width,
    manageTile, manageWatch, manageSec, managePopup, unitsOf };
})();
