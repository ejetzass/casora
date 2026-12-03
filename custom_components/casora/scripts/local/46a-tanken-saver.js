// ── Tanken: the Tanken screensaver, a kind through the screensaver hook (46-screensaver.js: draw, has, head, sample) ──
// Lives entirely here; the screensaver file knows nothing of fuel. It uses the Tanken view's shared parts (window._casoraTank:
// map, price, km, fuel; 12-tanken.js) and the Home fuel type sensor (window._casoraFuelPrices.sensor; 12-tanken-zuhause.js).
// The standard clock frame (S.head), then the map (60 % on the left, on top in a portrait box) and the cheapest open stations.
// Both layouts are in the markup and a container query picks one: 5 rows and 5 price labels, in portrait 3 and 3.
// With no open station with a price the kind has nothing to show: skipped in the mix, the sky when picked alone.
(() => {
  const S = window._casoraSaver, K = window._casoraTank, F = window._casoraFuelPrices;
  if (!S || !S.KINDS || !K || !F || S.KINDS.some((k) => k.id === 'tanken')) return;
  const tr = (x) => (typeof window.casoraTr === 'function' ? window.casoraTr(x) : x);
  // Mirrors u in 46-screensaver.js (line 599): one unit is a hundredth of the box's shorter side.
  const u = (n) => (n / 8.2).toFixed(3) + 'cqmin';
  const ROWS = 5, PORTRAIT_ROWS = 3;
  const from = (p) => tr('ab ' + K.price(p) + ' €');

  // One turn is one five-minute slot. A fuel type with no open station with a price is left out of the turns.
  const TURN_MS = 300000;
  // Each fuel type with its open stations with a price (cheapest first, nearer first when equal), in the order E5, E10, Diesel.
  // The Home fuel type's sensor is the source of its type; only a type without one takes a Connected car's sensor, while the car is at home.
  const ORDER = ['e5', 'e10', 'diesel'];
  const fuelsOf = (hass) => {
    const states = hass && hass.states;
    if (!states) return [];
    const home = F.sensors(states), homeFuels = home.map((x) => (x.attributes || {}).fuel);
    const cars = F.carSensors(states).filter((x) => homeFuels.indexOf(x.attributes.fuel) < 0);
    const seen = {};
    return home.concat(cars).map((sensor) => {
      const a = sensor.attributes || {};
      if (a.source == null || !Array.isArray(a.stations)) return null;
      const open = a.stations.filter((s) => s && s.o && s.p != null && !isNaN(s.p))
        .sort((x, y) => x.p - y.p || (x.d == null ? 99 : x.d) - (y.d == null ? 99 : y.d));
      return open.length ? { key: a.fuel, fuel: K.fuel[a.fuel] || a.fuel || '', radius: a.radius_km, center: Array.isArray(a.center) && a.center.length === 2 ? a.center : null, stations: open } : null;
    }).filter((f) => f && !seen[f.key] && (seen[f.key] = 1))
      .sort((x, y) => ORDER.indexOf(x.key) - ORDER.indexOf(y.key));
  };
  // The fuel type to show this turn, and the others for the small line.
  const turnFuel = (hass, now) => {
    const all = fuelsOf(hass);
    if (!all.length) return null;
    const i = Math.floor(+now / TURN_MS) % all.length;
    return Object.assign({ others: all.filter((_, j) => j !== i) }, all[i]);
  };
  const has = (c) => !!c && !!turnFuel(c.hass, c.now);

  // The preview's example where the house has no prices (neutral names).
  const SAMPLE = [['Ringstraße', 1.729, 2.1, -1.5, 1.4], ['Am Markt', 1.739, 1.2, 0.9, -0.7], ['Lindenallee', 1.749, 3.0, 2.4, 1.9], ['Bahnhofstraße', 1.769, 1.7, -0.8, -1.3],
    ['Industrieweg', 1.789, 3.8, -2.6, -1.9], ['Mühlweg', 1.809, 4.4, 1.6, -3.1]];
  const sampleSensor = (fuel, more, n, center) => ({ entity_id: F.prefix + fuel, state: String(SAMPLE[0][1] + more), attributes: { fuel, source: 'sample', radius_km: 5, origin: 'home', center,
    stations: SAMPLE.slice(0, n).map((r) => ({ n: tr(r[0]), b: '', p: r[1] + more, o: true, d: r[2], x: r[3], y: r[4] })) } });
  // In a preview the context's hass gets the example as its Home fuel type, so has and draw read it like any other.
  const sample = (ctx) => {
    if (turnFuel(ctx.hass, ctx.now)) return;
    const states = Object.assign({}, ctx.hass && ctx.hass.states);
    Object.keys(states).filter((id) => id.indexOf(F.prefix) === 0).forEach((id) => delete states[id]);
    // Around home when zone.home is there, so the preview can draw the street map; without it the plain drawing.
    const zh = (states['zone.home'] || {}).attributes || {}, center = typeof zh.latitude === 'number' && typeof zh.longitude === 'number' ? [zh.latitude, zh.longitude] : undefined;
    [['e10', 0, SAMPLE.length], ['e5', 0.06, 3]].forEach(([fuel, more, n]) => { states[F.prefix + fuel] = sampleSensor(fuel, more, n, center); });
    ctx.hass = Object.assign({}, ctx.hass, { states });
  };

  // The street map: the shared live map element (12a-live-map.js) as a kept node, so a minute, a price or a turn never reloads it.
  // Its painter runs with the element as this, once the engine shows and then every few seconds; it reads the latest turn (cur).
  const LM = window._casoraLiveMap, H = K.hm;
  let cur = null, shown = null, turnNo = null;
  const NS = 'http://www.w3.org/2000/svg';
  const paint = function (fit, eng) {
    const el = this, c = cur, lm = H && H.lmWrap(eng), m = el._m, W = el.offsetWidth, h = el.offsetHeight;
    if (!c || !lm || !m || !W || !h) return;
    shown = { el, eng };
    const lk = H.look(c.dark), I = c.I;
    m.style.setProperty('--ct-filter', lk.filter); m.style.setProperty('--ct-att-bg', lk.attBg); m.style.setProperty('--ct-att-fg', lk.attFg);
    let wash = el.querySelector('.tk-wash'), svg = el.querySelector('svg');
    if (!wash) {
      wash = document.createElement('div'); wash.className = 'tk-wash'; wash.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      svg = document.createElementNS(NS, 'svg'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden';
      el.appendChild(wash); el.appendChild(svg);
    }
    wash.style.background = lk.wash;
    const reach = H.reachOf(I, I.stations.filter((x) => x.x != null && x.y != null));
    // Portrait shows 3 labels, landscape 5 (the layout the container query picked).
    const body = el.closest('.tk-body'), n = body && getComputedStyle(body).flexDirection === 'column' ? PORTRAIT_ROWS : ROWS;
    const view = [I.center, reach, W, h].join('|');
    if (view !== el._view) { el._view = view; H.fitView(lm, I.center, reach, W, h); }
    const avoid = H.creditBox(m, el, W, h), only = c.list.slice(0, n);
    const key = [view, n, c.dark, JSON.stringify(avoid), JSON.stringify(only.map((x) => [x.p, x.x, x.y]))].join('|');
    if (key === el._key) return;
    el._key = key;
    const pt = (ll) => { const q = lm.latLngToContainerPoint(ll); return [q.x, q.y]; };
    const mid = pt(I.center), north = pt([I.center[0] + reach / 110.57, I.center[1]]);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + h);
    svg.innerHTML = H.pins(I, c.pal, W, h, (p) => { const g = H.geo(I, p); return g ? pt(g) : null; }, mid, Math.abs(mid[1] - north[1]), true, avoid, n, only);
  };
  if (LM && LM.painters) LM.painters.tanken = paint;

  const CSS = '.tk-live{height:100%}.tk-ground{position:absolute;inset:0}.tk-ground.tk-dark{background:#161B1B}.tk-ground.tk-light{background:#EEF1EE}'
    + '.cs-in.tk-light{--ink:#2A2520;--ink2:rgba(42,37,32,.66);--ink3:rgba(42,37,32,.4);--plate:rgba(42,37,32,.065);--line:rgba(42,37,32,.15);--acc:#2F7F76}'
    + '.cs-in.tk-dark{--acc:#6FC3B8}.cs-in.tk{color:var(--ink);--tk-rad:' + u(28) + '}'
    + '.tk-body{display:flex;gap:' + u(40) + ';height:100%}.tk-body.tk-some{height:calc(100% - ' + u(60) + ')}.tk-others{height:' + u(60) + ';display:flex;align-items:flex-end;font-size:' + u(26) + ';color:var(--ink2)}.tk-map{flex:0 0 60%;min-width:0;border-radius:var(--tk-rad);overflow:hidden;background:var(--plate)}'
    + '.tk-map,.tk-m5,.tk-m3{height:100%}.tk-map .ct-mapbox,.tk-map .ct-map{height:100%!important;width:100%}.tk-m3{display:none}'
    + '.tk-list{flex:1;min-width:0;min-height:0;list-style:none;margin:0;padding:0;display:flex;flex-direction:column;justify-content:flex-start;gap:' + u(10) + '}'
    + '.tk-r{flex:1 1 0;min-height:0;max-height:' + u(100) + ';overflow:hidden;display:grid;grid-template-columns:1fr auto;gap:0 ' + u(16) + ';align-content:center;align-items:baseline;line-height:1.15;padding:0 ' + u(24) + ';border-radius:var(--tk-rad);background:var(--plate)}'
    + '.tk-n{font-size:' + u(32) + ';font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tk-p{font-size:' + u(36) + ';font-weight:700;grid-row:1/span 2;grid-column:2}'
    + '.tk-d{font-size:' + u(24) + ';color:var(--ink2)}.tk-best .tk-p{color:#4FAE63}.tk-light .tk-best .tk-p{color:#2E8A44}'
    + '@container (max-aspect-ratio:1/1){.tk-body{flex-direction:column}.tk-map{flex:0 0 46%}.tk-m5{display:none}.tk-m3{display:block}.tk-r:nth-child(n+' + (PORTRAIT_ROWS + 1) + '){display:none}'
    + '.tk-r{grid-template-columns:1fr auto auto;gap:0 ' + u(14) + '}.tk-n{font-size:' + u(26) + '}.tk-d{grid-column:2;grid-row:1;font-size:' + u(20) + '}.tk-p{grid-column:3;grid-row:1;font-size:' + u(30) + '}}';

  // Mirrors isNight in 46-screensaver.js (line 1366): night without sun data is before 7 or from 20 o'clock.
  const isNight = (ctx) => (ctx.sun ? S.dayShare(ctx.now, ctx.sun.rise, ctx.sun.set) == null : ctx.now.getHours() < 7 || ctx.now.getHours() >= 20);

  const draw = (ctx) => {
    const d = turnFuel(ctx.hass, ctx.now);
    if (!d) return '';
    const dark = !!ctx.dark || isNight(ctx), mode = dark ? 'tk-dark' : 'tk-light';
    const list = d.stations.slice(0, ROWS), data = { radius: d.radius, stations: d.stations, fmt: K.price };
    const pal = { dark, ACC: dark ? '#6FC3B8' : '#2F7F76', GOOD: dark ? '#4FAE63' : '#2E8A44', RAD: '0' };
    // fmt: the map formats its price labels with the view's own format when it has one, so the screensaver hands it the shared one.
  // The drawing's own width and height follow the box it fills (wide in landscape, a flat band in portrait): it is fitted into the box (fit), never cropped, so no label is cut off at an edge.
    // Labels go on exactly the listed stations (only). A label that physically cannot fit keeps its dot, as in the Tanken view.
    // Street map: the kept element alone in the map area (the same tags around it every turn); the plain drawing without one.
    const live = !!(LM && H && d.center && LM.usable('saver'));
    const no = Math.floor(+ctx.now / TURN_MS);
    if (LM && no !== turnNo) { turnNo = no; LM.reset('saver'); }   // a new turn tries the map again
    if (live) {
      cur = { I: Object.assign({ center: d.center }, data), list, dark, pal };
      // The kept node is not redrawn: its labels follow now (the painter is also called every few seconds).
      setTimeout(() => { if (shown && shown.el.isConnected) paint.call(shown.el, false, shown.eng); }, 0);
    }
    const mapOf = (cls, n, w, h) => '<div class="' + cls + '">' + K.map(data, pal, h, w, { labels: n, only: list.slice(0, n), fit: true }) + '</div>';
    const maps = live ? '<' + LM.TAG + ' class="tk-live" data-keep="tanken" data-user="saver" data-painter="tanken" data-theme="' + (dark ? 'dark' : 'light') + '"></' + LM.TAG + '>'
      : mapOf('tk-m5', ROWS, 520, 380) + mapOf('tk-m3', PORTRAIT_ROWS, 530, 300);
    const rows = list.map((s, i) => '<li class="tk-r' + (i ? '' : ' tk-best') + '"><span class="tk-n">' + window.casoraEsc(s.n || s.b) + '</span><span class="tk-d">' + (s.d == null ? '' : window.casoraEsc(K.km(s.d))) + '</span>'
      + '<b class="tk-p">' + window.casoraEsc(K.price(s.p)) + ' €</b></li>').join('');
    const sub = d.fuel + ' · ' + from(list[0].p);
    return '<style>' + CSS + '</style><div class="tk-ground ' + mode + '"></div><div class="cs-in tk ' + mode + '">' + S.head(ctx, tr('Tanken'), sub, true)
      + '<div class="cs-body"><div class="tk-body' + (d.others.length ? ' tk-some' : '') + '"><div class="tk-map">' + maps + '</div><ul class="tk-list">' + rows + '</ul></div>' + (d.others.length ? '<div class="tk-others">' + window.casoraEsc(d.others.map((o) => o.fuel + ' ' + from(o.stations[0].p)).join(' · ')) + '</div>' : '') + '</div></div>';
  };

  // Its own id: a listed id equal to a built-in kind is drawn by the built-in one.
  S.KINDS.push({ id: 'tanken', label: 'Fuel prices', icon: 'mdi:gas-station', tone: '#4E9E95', needs: 'Only with fuel prices', draw, has, sample });
})();
