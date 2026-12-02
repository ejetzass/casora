// ── Flights: the Flights screensaver, a kind through the screensaver hook (46-screensaver.js: draw, has) ─────
// Lives entirely here; the screensaver file knows nothing of flights. It reads the flights module's interface only
// (window._casoraFlights: airborne, model, mapLabel) and the map's (window._casoraFlightsMap: usable), so the text column shows the popup's values from the same source.
// Layout S1: the text column beside a map area (60 % map, in a portrait box the map on top). One row stands at the top of the text column (portrait: across the top, the map under it):
// Upstream's own head (S.head, no title, as Energy flow draws it) at its left and the aircraft photo at its right, the flight text under it. The map area holds the route on HA's own map (53a-flights-map.js, the popup's map: same route data, drawers and
// live-map budget), with the cities on the line. Without a map that can be tried it stays plain and the text stays.
// One flight in the air per turn: a turn is one five-minute slot (the length of a turn in „mix“), and the next turn
// that draws takes the next flight. With no flight in the air the kind has nothing to show and is left out.
(() => {
  const S = window._casoraSaver;
  const F = window._casoraFlights;
  if (!S || !S.KINDS || !F || S.KINDS.some((k) => k.id === 'fluege')) return;
  const SLOT = 300000;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tr = (x) => (typeof window.casoraTr === 'function' ? window.casoraTr(x) : x);

  const rowsAt = (hass, now) => (hass ? F.airborne(hass, now) : []);
  const has = (c) => !!c && rowsAt(c.hass, c.now == null ? Date.now() : c.now).length > 0;

  // The flight of this turn: kept for the slot, the next one in the list when a new slot is drawn.
  const turn = { slot: null, key: null };
  const pick = (rows, now) => {
    const slot = Math.floor(now / SLOT);
    const at = rows.map((r) => r.key).indexOf(turn.key);
    const i = turn.slot === slot ? Math.max(at, 0) : at < 0 ? 0 : (at + 1) % rows.length;
    turn.slot = slot;
    turn.key = rows[i].key;
    return rows[i];
  };

  const CSS = '.cs-sv .fl img{filter:none!important;opacity:1!important}.fl{position:absolute;inset:0;display:grid;grid-template-columns:60% 1fr;grid-template-rows:auto minmax(0,1fr);font-family:var(--primary-font-family,var(--ha-font-family,system-ui,sans-serif));box-sizing:border-box}'
    + '.fl *{box-sizing:border-box;margin:0}.fl-dark{color:#f4ede4}.fl-light{color:#2a2520;--ink:#2A2520;--ink2:rgba(42,37,32,.66)}'
    // The page colour stands outside Upstream's wander wrapper (.cs-in), so the edges stay covered while the content moves.
    + '.cs-sv .fl-bg.fl-dark{background:#15120f}.cs-sv .fl-bg.fl-light{background:#f6efe6}'
    + '.fl-map{overflow:hidden;grid-column:1;grid-row:1/3;margin:max(14px,3cqmin);margin-right:0;border-radius:max(16px,3cqmin);background:rgba(127,127,127,.14)}'
    // The top row: Upstream's head (its position undone, so it is an item of the row) at the left, the 16:9 photo at the right, as high as the clock and date.
    // The photo gives way first on a narrow screen (the row never overflows) and is fitted whole (contain), never cropped.
    + '.fl-row{grid-column:2;grid-row:1;display:flex;justify-content:space-between;align-items:flex-start;gap:max(10px,2cqmin);padding:7cqmin max(16px,4cqmin) 0}'
    + '.cs-sv .fl .sv-head{position:static;flex:none}.cs-sv .fl .sv-head .cs-clock:last-child{text-align:left}'
    + '.fl-row [data-casora-photo]{flex:0 1 auto;min-width:0;margin-left:auto;height:auto;width:27.5cqmin;max-width:100%}'
    + '.fl-txt{grid-column:2;grid-row:2;min-height:0;padding:max(16px,3cqmin) max(16px,4cqmin) max(16px,4cqmin);display:flex;flex-direction:column;justify-content:flex-start;gap:max(10px,2.4cqmin)}'
    + '.fl-no{font-size:max(24px,5.6cqmin);font-weight:700;letter-spacing:-.02em;line-height:1.1}.fl-sub{font-size:max(15px,2.8cqmin);opacity:.8}'
    + '.fl-lab{font-size:max(12px,1.9cqmin);letter-spacing:.06em;text-transform:uppercase;opacity:.65}'
    + '.fl-place{font-size:max(18px,3.6cqmin);font-weight:700;margin-top:2px;line-height:1.2}.fl-time{font-size:max(15px,2.7cqmin);opacity:.88;margin-top:2px}'
    + '.fl-land{font-size:max(19px,4cqmin);font-weight:700;margin-top:max(6px,1.2cqmin)}'
    + '.fl-bar{height:max(8px,1.2cqmin);border-radius:999px;background:rgba(127,127,127,.3);overflow:hidden;margin-top:max(6px,1.2cqmin)}'
    + '.fl-bar i{display:block;height:100%;border-radius:inherit;background:#E08A5C}.fl-prog{font-size:max(13px,2.1cqmin);opacity:.7;margin-top:4px}'
    + '.fl-motion{display:flex;flex-wrap:wrap;gap:max(6px,1.4cqmin) max(16px,3cqmin)}.fl-motion b{display:block;font-size:max(17px,3cqmin)}'
    + '@container (max-aspect-ratio:1/1){.fl{grid-template-columns:1fr;grid-template-rows:auto 46% minmax(0,1fr)}.fl-row{grid-column:1}.fl-map{grid-column:1;grid-row:2;margin:max(12px,2.5cqmin);margin-bottom:0}.fl-txt{grid-column:1;grid-row:3;padding:max(12px,3cqmin) max(16px,4cqmin)}}';

  const side = (s, extra) => '<div class="fl-side"><div class="fl-lab">' + esc(tr(s.label)) + '</div><div class="fl-place">' + esc(tr(s.place)) + '</div>'
    + '<div class="fl-time">' + esc(tr(s.line)) + '</div>' + (extra || '') + '</div>';
  const landing = (m) => {
    const p = m.progress, word = m.arr.landing || (m.arr.landed && m.arr.status) || '';
    return (word ? '<div class="fl-land">' + esc(F.stand(word)) + '</div>' : '')
      + (p ? '<div class="fl-bar"><i style="width:' + esc(p.pct) + '%"></i></div><div class="fl-prog">' + esc(tr(p.text)) + '</div>' : '');
  };
  const isNight = (ctx) => (ctx.sun ? S.dayShare(ctx.now, ctx.sun.rise, ctx.sun.set) == null : ctx.now.getHours() < 7 || ctx.now.getHours() >= 20);

  // The route map for this flight: the popup's map element, its colour the bar's, its mode the page's (a night page is dark
  // whatever HA's mode is). The saver writes its page whenever the markup differs; the map module keeps the ha-map across that write
  // (53a-flights-map.js: a host drawn again for the same flight takes the map over), so draw only answers markup.
  const mapOf = (row, f, dark) => {
    const M = window._casoraFlightsMap;
    return M && M.usable('saver') ? '<casora-flight-map data-key="' + esc(row.key) + '" data-names="city" data-theme="' + (dark ? 'dark' : 'light') + '" role="img" aria-label="'
      + esc(F.mapLabel(f)) + '" style="--casora-popup-accent:#E08A5C;height:100%"></casora-flight-map>' : '';
  };

  // The page the saver wrote last for a flight and colour (fresh), and, per live page on screen, what is in it (kept): its markup, so the
  // saver sees the same string and writes nothing, and its photo markup, so the picture stays while the text changes.
  let fresh = null;
  const kept = new WeakMap();
  // The saver's page is a layer on the body; a preview in the Studio is not, and is never patched.
  const liveRoot = (key, id) => {
    const M = window._casoraFlightsMap, host = M.hostOf(key), root = host && host.closest('.fl'), layer = root && root.closest('[data-casora-window]');
    return layer && layer.parentNode === document.body && root.getAttribute('data-head') === id ? root : null;
  };
  // The altitude moves with each position update, and the saver replaces its page whenever the markup differs: that would remove HA's map
  // from the page, and it builds its engine anew (blank map, zoom back). The live page of the same flight and colour keeps its map: its column
  // changes there (the photo in the top row only when its markup changes), and the markup answered stays the one the saver wrote.
  // The clock in it moves on with the minute: the head is written again when its markup differs.
  const patch = (root, photoHtml, restHtml, headHtml) => {
    const hd = root.querySelector('.sv-head'), row = root.querySelector('.fl-row'), txt = root.querySelector('.fl-txt'), k = kept.get(root);
    if (hd && k.head !== headHtml) { hd.outerHTML = headHtml; k.head = headHtml; }
    if (k.photo !== photoHtml) {
      const old = row.querySelector('[data-casora-photo]');
      if (old) old.remove();
      row.insertAdjacentHTML('beforeend', photoHtml);
      k.photo = photoHtml;
    }
    txt.innerHTML = restHtml;
  };

  const draw = (ctx) => {
    const now = +ctx.now, rows = rowsAt(ctx.hass, now);
    if (!rows.length) return '';
    const before = turn.key + '|' + turn.slot;
    const row = pick(rows, now), f = row.flight, dark = !!ctx.dark || isNight(ctx);
    const M = window._casoraFlightsMap;
    // A new turn tries the map again after a failure: a wall tablet runs for days.
    if (M && before !== turn.key + '|' + turn.slot) M.reset('saver');
    const m = F.model(ctx.hass, f, now);
    const motion = m.motion.map((r) => '<div><div class="fl-lab">' + esc(tr(r.label)) + '</div><b>' + esc(r.value) + '</b></div>').join('');
    const mapHtml = mapOf(row, f, dark), id = row.key + '|' + (dark ? 'd' : 'l') + '|' + (mapHtml ? 'm' : 'p');
    const clockHtml = S.head(ctx);
    const openHtml = '<style>' + CSS + '</style><div class="cs-bg fl-bg ' + (dark ? 'fl-dark' : 'fl-light') + '"></div><div class="cs-in"><div class="fl ' + (dark ? 'fl-dark' : 'fl-light') + '" data-head="' + esc(id) + '"><div class="fl-row">';
    const photoHtml = F.photoHtml(m.photo);
    const midHtml = '</div><div class="fl-map">' + mapHtml + '</div><div class="fl-txt">';
    const restHtml = '<div><div class="fl-no">' + esc(m.title) + '</div>' + (m.sub ? '<div class="fl-sub">' + esc(m.sub) + '</div>' : '') + '</div>'
      + side(m.dep) + side(m.arr, landing(m)) + (motion ? '<div class="fl-motion">' + motion + '</div>' : '');
    const root = mapHtml && liveRoot(row.key, id);
    if (root) {
      if (!kept.has(root) && fresh && fresh.id === id) kept.set(root, { html: fresh.html, photo: fresh.photo, head: fresh.head });
      if (kept.has(root)) { patch(root, photoHtml, restHtml, clockHtml); return kept.get(root).html; }
    }
    const html = openHtml + clockHtml + photoHtml + midHtml + restHtml + '</div></div></div>';
    fresh = { id, html, photo: photoHtml, head: clockHtml };
    return html;
  };

  // Its own id: a listed id equal to a built-in kind is drawn by the built-in one (screensaver_own_draw.mjs).
  S.KINDS.push({ id: 'fluege', label: 'Flights', icon: 'mdi:airplane', tone: '#5B8FC9', draw, has, onlyIf: (hass) => F.present(hass) });
})();
