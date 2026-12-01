// ── Flights: the Flights screensaver, a kind through the screensaver hook (46-screensaver.js: draw, has) ─────
// Lives entirely here; the screensaver file knows nothing of flights. It reads the flights module's interface only
// (window._casoraFlights: airborne, model, mapLabel) and the map's (window._casoraFlightsMap: usable), so the text column shows the popup's values from the same source.
// Layout S1: the text column beside a map area (60 % map, in a portrait box the map on top). The map area holds the route on HA's own map (53a-flights-map.js, the popup's map: same route data, drawers and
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

  const CSS = '.cs-sv .fl img{filter:none!important;opacity:1!important}.fl{position:absolute;inset:0;display:flex;font-family:var(--primary-font-family,var(--ha-font-family,system-ui,sans-serif));box-sizing:border-box}'
    + '.fl *{box-sizing:border-box;margin:0}.fl-dark{background:#15120f;color:#f4ede4}.fl-light{background:#f6efe6;color:#2a2520}'
    + '.fl-map{overflow:hidden;flex:0 0 60%;margin:max(14px,3cqmin);margin-right:0;border-radius:max(16px,3cqmin);background:rgba(127,127,127,.14)}'
    + '.fl-txt{flex:1;min-width:0;padding:max(16px,4cqmin);display:flex;flex-direction:column;justify-content:center;gap:max(10px,2.4cqmin)}'
    + '.fl-no{font-size:max(24px,5.6cqmin);font-weight:700;letter-spacing:-.02em;line-height:1.1}.fl-sub{font-size:max(15px,2.8cqmin);opacity:.8}'
    + '.fl-lab{font-size:max(12px,1.9cqmin);letter-spacing:.06em;text-transform:uppercase;opacity:.65}'
    + '.fl-place{font-size:max(18px,3.6cqmin);font-weight:700;margin-top:2px;line-height:1.2}.fl-time{font-size:max(15px,2.7cqmin);opacity:.88;margin-top:2px}'
    + '.fl-land{font-size:max(19px,4cqmin);font-weight:700;margin-top:max(6px,1.2cqmin)}'
    + '.fl-bar{height:max(8px,1.2cqmin);border-radius:999px;background:rgba(127,127,127,.3);overflow:hidden;margin-top:max(6px,1.2cqmin)}'
    + '.fl-bar i{display:block;height:100%;border-radius:inherit;background:#E08A5C}.fl-prog{font-size:max(13px,2.1cqmin);opacity:.7;margin-top:4px}'
    + '.fl-motion{display:flex;flex-wrap:wrap;gap:max(6px,1.4cqmin) max(16px,3cqmin)}.fl-motion b{display:block;font-size:max(17px,3cqmin)}'
    + '@container (max-aspect-ratio:1/1){.fl{flex-direction:column}.fl-map{flex:0 0 46%;margin:max(12px,2.5cqmin);margin-bottom:0}.fl-txt{min-height:0;justify-content:flex-start;padding:max(12px,3cqmin) max(16px,4cqmin)}'
    // The screensaver cannot scroll: the photo is a band that gives way first when the text needs the room.
    + '.fl-txt [data-casora-photo]{flex:0 1 26cqh;min-height:0}.fl-txt [data-casora-photo] picture{display:block;height:100%}.fl-txt [data-casora-photo] img{height:100%!important;aspect-ratio:auto!important}}';

  const side = (s, extra) => '<div class="fl-side"><div class="fl-lab">' + esc(tr(s.label)) + '</div><div class="fl-place">' + esc(tr(s.place)) + '</div>'
    + '<div class="fl-time">' + esc(tr(s.line)) + '</div>' + (extra || '') + '</div>';
  const landing = (m) => {
    const p = m.progress, word = m.arr.landing || (m.arr.landed && m.arr.status) || '';
    return (word ? '<div class="fl-land">' + esc(tr(word)) + '</div>' : '')
      + (p ? '<div class="fl-bar"><i style="width:' + esc(p.pct) + '%"></i></div><div class="fl-prog">' + esc(tr(p.text)) + '</div>' : '');
  };
  const isNight = (ctx) => (ctx.sun ? S.dayShare(ctx.now, ctx.sun.rise, ctx.sun.set) == null : ctx.now.getHours() < 7 || ctx.now.getHours() >= 20);

  // The route map for this flight: the popup's map element, its colour the bar's, its mode the page's (a night page is dark
  // whatever HA's mode is). The page is drawn anew when its text changes: the map element takes the same flight's map over.
  const mapOf = (row, f, dark) => {
    const M = window._casoraFlightsMap;
    return M && M.usable('saver') ? '<casora-flight-map data-key="' + esc(row.key) + '" data-names="city" data-theme="' + (dark ? 'dark' : 'light') + '" role="img" aria-label="'
      + esc(F.mapLabel(f)) + '" style="--casora-popup-accent:#E08A5C;height:100%"></casora-flight-map>' : '';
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
    return '<style>' + CSS + '</style><div class="fl ' + (dark ? 'fl-dark' : 'fl-light') + '"><div class="fl-map">' + mapOf(row, f, dark) + '</div>'
      + '<div class="fl-txt">' + F.photoHtml(m.photo, 'margin:0 0 2px') + '<div><div class="fl-no">' + esc(m.title) + '</div>' + (m.sub ? '<div class="fl-sub">' + esc(m.sub) + '</div>' : '') + '</div>'
      + side(m.dep) + side(m.arr, landing(m)) + (motion ? '<div class="fl-motion">' + motion + '</div>' : '') + '</div></div>';
  };

  // A redraw that changes only the text column (the altitude moves with each position update) changes the column in place: replacing
  // the page would disconnect HA's map, and the map builds its engine anew. The head of the page (colour, the map's flight) says "same page".
  const MARK = '<div class="fl-txt">', TAIL = '</div></div></div>';
  const shown = new WeakMap();
  const patch = (host, html) => {
    const at = html.indexOf(MARK);
    if (at < 0 || !html.endsWith(TAIL)) return false;
    const head = html.slice(0, at), same = shown.get(host) === head;
    shown.set(host, head);
    const col = same && host.querySelector('.fl-txt');
    if (!col) return false;
    col.innerHTML = html.slice(at + MARK.length, -TAIL.length);
    return true;
  };

  // Its own id: a listed id equal to a built-in kind is drawn by the built-in one (screensaver_own_draw.mjs).
  S.KINDS.push({ id: 'fluege', label: 'Flights', icon: 'mdi:airplane', tone: '#5B8FC9', draw, has, patch, onlyIf: (hass) => F.present(hass) });
})();
