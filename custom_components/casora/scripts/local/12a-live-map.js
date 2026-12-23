// ── Live map element: HA's own map in a host, for screensavers and popups (ADR 0018) ──────────────────────
// <casora-live-map> builds HA's ha-map through the shared loader (window._casoraHaMap, 12-tanken.js), takes a place in
// its live-map budget, waits for the map's engine (MapLibre, or Leaflet without WebGL2) and calls its user's paint.
//   attributes  data-user="saver|popup" (whose failure record, default popup), data-theme="dark|light" (the host's mode;
//               without it HA's mode). A change of either mode source reaches the map (the pin at once, HA's within a tick)
//   el.paint    function(fit, engine) set by the user, engine = { ml, lf, L } (ml: MapLibre map, or lf: Leaflet map and
//               its library L). Called once with fit = true when the engine shows, then every few seconds with fit = false
//   data-painter  for an element made by markup, instead of el.paint: a name in _casoraLiveMap.painters (runs with
//               the element as this)
//   el.onplain  optional function(user), called when the map cannot be there, and when a refused place opens (redraw)
//   event       the same two moments are announced by a bubbling, composed event `casora-live-map` on the element: a host
//               that draws the user (the screensaver core) listens for it and redraws at once
//   plain       without a free place, without a map service, on a failed load or without an engine in time the element
//               sets data-state="plain", frees its place and calls onplain: the user draws without the map. Else data-state="ok"
//   usable(user)  the map can be tried: loader and map service are there and this user has not failed
//   reset(user)   a fresh try for this user; the other user's failure stays
//   keep(host, html)  paints html into host around its data-keep node, which stays connected; false when it did not paint
// The element needs no take-over between hosts: the screensaver keeps its node connected (#781).
(() => {
  if (window._casoraLiveMap) return;
  const TAG = 'casora-live-map';
  const READY_MS = 12000;      // no engine by then: it cannot load, plain
  const TICK_MS = 5000;
  const painters = {};         // name -> paint function for elements made by markup
  const down = {};             // user -> true after a failure
  // The live-map budget (#712) sits on the shared loader (12-tanken.js) and is added here: WebGL contexts are few, so a
  // map user (the map tile, the flights map, this element) takes a place before it builds a map. Over the limit it waits
  // (stays plain) and is told by onFree when a place opens. The fuel map stays outside it.
  const MAX_LIVE = 4, live = new Set(), waiting = new Map();
  if (window._casoraHaMap) Object.assign(window._casoraHaMap, {
    MAX_LIVE,
    take(user, onFree) {
      if (live.has(user)) return true;
      if (live.size >= MAX_LIVE) { waiting.set(user, onFree); return false; }
      waiting.delete(user);
      live.add(user);
      return true;
    },
    free(user) {
      waiting.delete(user);
      if (!live.delete(user)) return;
      Array.from(waiting.values()).forEach((f) => { if (f) f(); });
    },
    liveCount: () => live.size,
  });
  const hassNow = () => { const ha = document.querySelector('home-assistant'); return ha && ha.hass; };
  const usable = (user) => { const H = window._casoraHaMap; return !!(H && H.ok() && !down[user || 'popup']); };
  const reset = (user) => { down[user || 'popup'] = false; };
  // No controls; the credit stays as a small line.
  const CSS = '.maplibregl-ctrl-top-left,.maplibregl-ctrl-top-right,.maplibregl-ctrl-scale,.maplibregl-ctrl-attrib-button,.leaflet-control-zoom{display:none!important}'
    + '.maplibregl-ctrl-attrib,.leaflet-control-attribution{font-size:9px!important;line-height:1.3!important;padding:1px 6px!important;border-radius:8px 0 0 0;'
    + 'background:var(--ct-att-bg,rgba(255,255,255,.7))!important;color:var(--ct-att-fg,#444)!important}.maplibregl-canvas,.leaflet-map-pane{filter:var(--ct-filter,none)}.maplibregl-ctrl-attrib-inner{display:block!important}.maplibregl-ctrl-attrib a,.leaflet-control-attribution a{color:inherit!important}';

  const define = () => {
    if (typeof customElements === 'undefined' || !window.HTMLElement || customElements.get(TAG)) return;
    customElements.define(TAG, class extends HTMLElement {
      static get observedAttributes() { return ['data-theme']; }
      attributeChangedCallback() { this._mode(); }
      get _user() { return this.getAttribute('data-user') || 'popup'; }
      _dark() {
        const pin = this.getAttribute('data-theme'), h = hassNow();
        return pin ? pin === 'dark' : !!(h && h.themes && h.themes.darkMode);
      }
      _mode() {
        const m = this._m, dark = this._dark();
        if (m && dark !== this._isDark) { this._isDark = dark; m.themeMode = dark ? 'dark' : 'light'; }
      }
      connectedCallback() {
        this.style.display = 'block'; this.style.position = 'relative'; this.style.overflow = 'hidden';
        this._stopped = false; this._own = {};
        // A token per connect: a promise from an earlier connect finds another number and does nothing.
        const gen = this._gen = (this._gen || 0) + 1;
        const H = window._casoraHaMap, hass = hassNow();
        if (!H || !hass || !H.ok()) return this._fail();
        // Refused: plain, but the place on the waiting list stays; onFree tells the user when one opens.
        if (!H.take(this._own, () => this._opened(gen))) return this._fail(null, true);
        H.defined().then((ok) => {
          if (this._stopped || gen !== this._gen) return;
          if (!ok) return this._fail();
          this._isDark = this._dark();
          const made = H.create({ hass, theme: this._isDark ? 'dark' : 'light', ml: CSS, leaf: CSS,
            props: { entities: [], zoom: 4, interactiveZones: false, autoFit: false, clusterMarkers: false },
            style: 'display:block;width:100%;height:100%;opacity:0;transition:opacity .35s ease;' });
          this._m = made.el; this._hook = made.hook; this._t0 = Date.now();
          this.appendChild(this._m);
          this._wait = setInterval(() => this._step(), 150);
        });
      }
      disconnectedCallback() { this._stop(); }
      _stop(keepWait) {
        this._stopped = true;
        clearInterval(this._wait); clearInterval(this._tick); this._wait = this._tick = null;
        if (this._m) { this._m.remove(); this._m = null; }
        const H = window._casoraHaMap;
        if (H && this._own && !keepWait) H.free(this._own);
      }
      // The user draws again: the callback for it, and the event for hosts that listen.
      _redraw() {
        if (typeof this.onplain === 'function') this.onplain(this._user);
        if (typeof CustomEvent === 'function') this.dispatchEvent(new CustomEvent(TAG, { bubbles: true, composed: true }));
      }
      _fail(err, keepWait) {
        const user = this._user;
        this._stop(keepWait); down[user] = true;
        if (err) console.warn('casora-live-map: plain, ' + (err && err.message || err));
        this.setAttribute('data-state', 'plain');
        this._redraw();
      }
      // A place opened for a refused element: its user may try again.
      _opened(gen) {
        const H = window._casoraHaMap;
        if (gen !== this._gen || !this.isConnected) return;
        if (H) H.free(this._own);
        reset(this._user);
        this._redraw();
      }
      _paint(fit) {
        const f = this.paint || painters[this.getAttribute('data-painter')];
        if (typeof f === 'function') f.call(this, fit, this._engine);
      }
      _step() {
        const m = this._m;
        if (this._stopped || !m) return;
        // The loader turns the gestures off and adds the map's style when an engine shows (hook).
        const { ml, lf } = this._hook();
        // HA's Leaflet library comes with its engine (2026.10 and later), or sits on the element before that.
        const L = lf ? ((m._engine && m._engine.Leaflet) || m.Leaflet || null) : null;
        if ((ml && ml.loaded()) || (lf && L)) {
          clearInterval(this._wait); this._wait = null;
          this._engine = { ml: ml || null, lf: ml ? null : lf, L: ml ? null : L };
          try { this._paint(true); } catch (e) { return this._fail(e); }
          this.setAttribute('data-state', 'ok');
          m.style.opacity = '1';
          this._tick = setInterval(() => {
            this._mode();
            try { this._paint(false); } catch (e) { this._fail(e); }
          }, TICK_MS);
        } else if (Date.now() - this._t0 > READY_MS) this._fail();
      }
    });
  };
  define();

  // A kept node (#781): a kind marks a live node (a map) with data-keep="<key>". An update with the same key leaves it
  // in place: same object, never detached; it only takes the new values of its placeholder's attributes. Around it the
  // ancestors take the new attributes and every sibling along the path is replaced; a picture still fading out goes at
  // once. The new markup must hold the key under the same tags, else nothing is touched and it throws (a bug of the
  // kind). False, nothing touched: no kept node on show or in the new markup, or another key.
  const KEEP = '[data-keep]';
  const pathOf = function (el, top) { var p = []; for (; el !== top; el = el.parentNode) p.unshift(el); return p; };
  const keep = function (host, html) {
    var cur = host.firstElementChild;
    if (html.indexOf('data-keep=') < 0 || !cur) return false;
    var t = document.createElement('template');
    t.innerHTML = html;
    var was = cur.querySelector(KEEP), now = t.content.querySelector(KEEP);
    if (!was || !now || was.getAttribute('data-keep') !== now.getAttribute('data-keep')) return false;
    var a = pathOf(was, host), b = pathOf(now, t.content);
    if (a.length !== b.length || a.some(function (el, i) { return el.tagName !== b[i].tagName; })) throw new Error('kept node ' + now.getAttribute('data-keep') + ': markup has another structure around it');
    var up = host, nu = t.content;
    a.forEach(function (el, i) {
      var mid = b[i], kids = [].slice.call(nu.childNodes), at = kids.indexOf(mid);
      [].slice.call(up.childNodes).forEach(function (c) { if (c !== el) up.removeChild(c); });
      kids.forEach(function (c, n) { if (n !== at) up.insertBefore(c, n < at ? el : null); });
      // Ancestors take exactly the new attributes; the kept node only takes new values (its own, like data-state, stay).
      if (i < a.length - 1) [].slice.call(el.attributes).forEach(function (x) { if (mid.getAttribute(x.name) == null) el.removeAttribute(x.name); });
      [].slice.call(mid.attributes).forEach(function (x) { if (el.getAttribute(x.name) !== x.value) el.setAttribute(x.name, x.value); });
      up = el; nu = mid;
    });
    return true;
  };
  window._casoraLiveMap = { TAG, usable, reset, painters, keep };
})();
