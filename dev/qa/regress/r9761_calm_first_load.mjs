// @zustand: arbeit
// @parallel: ui
// @deckt: custom_components/casora/scripts/casora-local.js#_casoraCalmLoad custom_components/casora/scripts/casora-core.js#casoraKickAll custom_components/casora/scripts/casora-i18n.js#casoraTrReady
// User report: on a first page load the cards show German text, then the user's language, then false values
// (10 then 23 degrees, 13 then 17 lamps, "Afval …" then "PMD morgen") while Casora's local modules arrive.
// Expected: the photo shows at once; the cards stay invisible, keeping their space, until language, modules and
// first data are there; after 8 s at the latest they show anyway. A dashboard that is not Casora is never hidden.
// Nothing is saved.
import { open, casoraDashboards, check, need, finish, usePage, BASE } from './lib.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs in the page before any script: samples every button-card in the viewport and what it shows.
// Waiting = the loader has not finished, or the language is not ready yet (casoraTrReady, when there is one).
const sampler = () => {
  const S = window.__cl = { cards: {}, waiting: 0, waitingText: 0, waitingPhoto: 0, waitingEx: [], firstText: null,
    viewShown: null, loader: null, loaded: null, trReady: null, style: false, styleFirst: null, styleGone: null, casoraCfg: false,
    paintMax: 0, paintEx: [], animWait: 0, animLater: null, animTiles: 0 };
  let ids = 0, hui = null;
  // Opacity of a CSS colour string: rgba(), color(srgb … / a) or transparent.
  const alphaOf = (c) => {
    if (!c || /transparent/.test(c)) return 0;
    const slash = /\/\s*([\d.]+)\)$/.exec(c);
    if (slash) return +slash[1];
    const rgba = /rgba\(([^)]*)\)/.exec(c);
    if (rgba) { const p = rgba[1].split(/[ ,\/]+/).filter(Boolean); return p.length === 4 ? +p[3] : 1; }
    return 1;
  };
  // Elements under the view that paint something while waiting: text of their own, a replaced or control element,
  // a background or a border. Photo pseudo-elements are not elements; the phone's waiting dots are allowed.
  const painting = (view) => {
    const bad = [];
    const walk = (node, d) => {
      if (!node || d > 40) return;
      for (const el of node.children || []) {
        const inBoot = el.closest && el.closest('.casora-boot-wait');
        const inSvg = el.localName !== 'svg' && el.closest && el.closest('svg');
        if (!inBoot && !inSvg && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) {
            const cs = getComputedStyle(el);
            const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).map((n) => n.data.trim()).join(' ');
            const replaced = /^(IMG|SVG|CANVAS|VIDEO|INPUT|BUTTON|SELECT|TEXTAREA|HA-ICON|HA-ICON-BUTTON|HA-SWITCH|HA-BUTTON)$/.test(el.tagName);
            const bg = (cs.backgroundImage && cs.backgroundImage !== 'none') || alphaOf(cs.backgroundColor) > 0.01;
            const border = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && alphaOf(cs.borderTopColor) > 0.01;
            if (own || replaced || bg || border) {
              bad.push(el.localName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '')
                + (own ? ' "' + own.slice(0, 30) + '"' : '') + (replaced ? ' [replaced]' : '') + (bg && !own ? ' [bg]' : ''));
            }
          }
        }
        walk(el, d + 1);
        if (el.shadowRoot) walk(el.shadowRoot, d + 1);
      }
    };
    walk(view, 0);
    return bad;
  };
  const animating = (card) => card.getAnimations().some((a) => /casora/i.test(a.animationName || ''));
  const now = () => Math.round(performance.now());
  const vis = (el) => !!el && el.getClientRects().length > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const textOf = (root) => {
    let s = '';
    const w = (n) => {
      for (const x of n.childNodes) {
        if (x.nodeType === 3) { if (x.data.trim() && vis(x.parentElement || n.host)) s += x.data + ' '; }
        else if (x.nodeType === 1 && !/^(STYLE|SCRIPT|SVG)$/i.test(x.tagName) && x.localName !== 'button-card') {
          if (x.shadowRoot) w(x.shadowRoot);
          w(x);
        }
      }
    };
    w(root);
    return s.replace(/\s+/g, ' ').trim();
  };
  const find = (root, tag, d) => {
    if (!root || d > 10 || !root.querySelectorAll) return null;
    const h = root.querySelector(tag);
    if (h) return h;
    const all = root.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) { const f = find(all[i].shadowRoot, tag, d + 1); if (f) return f; }
    }
    return null;
  };
  const each = (root, fn, d) => {
    if (!root || d > 30 || !root.querySelectorAll) return;
    const all = root.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      fn(all[i]);
      if (all[i].shadowRoot) each(all[i].shadowRoot, fn, d + 1);
    }
  };
  const sample = () => {
    const t = now();
    if (S.loader === null && window.casoraLocalModules) S.loader = t;
    if (S.loaded === null && window._casoraLocalLoaded) S.loaded = t;
    const ready = typeof window.casoraTrReady === 'function';
    if (S.trReady === null && ready && window.casoraTrReady()) S.trReady = t;
    const ha = document.querySelector('home-assistant');
    const hass = ha && ha.hass;
    if (!hui || !hui.isConnected) hui = find(document, 'hui-root', 0);
    const sr = hui && hui.shadowRoot;
    const style = !!(sr && sr.querySelector('#casora-calm-first-load'));
    S.style = style;
    if (style && S.styleFirst === null) S.styleFirst = t;
    if (!style && S.styleFirst !== null && S.styleGone === null) S.styleGone = t;
    // Waiting ends when the calm style goes (ready or the 8 s limit): a module that never loads must not keep it on.
    const waiting = (!window._casoraLocalLoaded || (ready && !window.casoraTrReady())) && S.styleGone === null;
    const ll = hui && hui.lovelace;
    S.casoraCfg = !!(ll && ll.config && ll.config.button_card_templates && ll.config.button_card_templates.casora_room);
    const view = find(sr || document, 'hui-view', 0);
    if (S.viewShown === null && view && vis(view)) S.viewShown = t;
    if (S.styleFirst !== null && !style && S.animLater === null && !S.animScheduled) {
      S.animScheduled = true;
      // Entry animations of the tiles: they must be running shortly after the calm style goes.
      setTimeout(() => {
        let n = 0, tiles = 0;
        each(document, (el) => {
          if (el.localName !== 'button-card' || !el.shadowRoot) return;
          const card = el.shadowRoot.querySelector('ha-card');
          const r = el.getBoundingClientRect();
          if (!card || !(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight)) return;
          tiles++;
          if (animating(card)) n++;
        }, 0);
        S.animLater = n; S.animTiles = tiles;
      }, 250);
    }
    if (waiting && view) {
      const bad = painting(view);
      if (bad.length > S.paintMax) { S.paintMax = bad.length; S.paintEx = bad.slice(0, 6); }
    }
    each(document, (el) => {
      if (el.localName !== 'button-card' || !el.shadowRoot) return;
      // The photo is the ::after of ha-card, which can cover the page while the card's own box is empty (casora_mobile_bg).
      const card = el.shadowRoot.querySelector('ha-card');
      const photo = !!card && (() => { const cs = getComputedStyle(card, '::after'); return cs.visibility === 'visible' && cs.backgroundImage !== 'none'; })();
      if (waiting && photo) S.waitingPhoto++;
      if (waiting && card && animating(card)) S.animWait++;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return;
      const txt = textOf(el.shadowRoot);
      if (waiting) {
        S.waiting++;
        if (txt) { S.waitingText++; if (S.waitingEx.length < 3) S.waitingEx.push(txt.slice(0, 80)); }
      }
      if (!txt) return;
      if (S.firstText === null) S.firstText = t;
      const id = el.__clId || (el.__clId = ++ids);
      const ent = (el._config && el._config.entity) || null;
      const lu = ent && hass && hass.states && hass.states[ent] ? hass.states[ent].last_updated : null;
      // A clock time alone is not a change (the card shows the time it was drawn).
      const norm = txt.replace(/\b\d{1,2}[:.]\d{2}\b/g, '#');
      const c = S.cards[id];
      if (!c) { S.cards[id] = { ent, lu0: lu, at: t, first: norm.slice(0, 60), last: norm, changes: [] }; return; }
      if (norm !== c.last) { c.changes.push({ at: t, from: c.last.slice(0, 50), to: norm.slice(0, 50), lu }); c.last = norm; }
    }, 0);
  };
  setInterval(sample, 60);
};

// Card texts that changed after they were first shown, except where the card's own entity changed meanwhile.
const violations = (S) => Object.values(S.cards)
  .map((c) => ({ first: c.first, changes: c.changes.filter((ch) => !(c.ent && ch.lu !== c.lu0)) }))
  .filter((c) => c.changes.length)
  .map((c) => `"${c.first}": ` + c.changes.map((ch) => `${ch.at} ms "${ch.from}" → "${ch.to}"`).join('; '));

const all = await casoraDashboards();
const desk = all.find((d) => !d.mobile), phone = all.find((d) => d.mobile);
await need('Casora dashboards on the Test HA (desktop and phone)', desk && phone);
const path = (d) => { const v = (d.config.views || [])[0] || {}; return '/' + d.url + '/' + (v.path || '0'); };

const runs = [
  { key: 'a', label: 'tablet, modules and language held back 3 s', d: desk, mobile: false, hold: 3000 },
  { key: 'b', label: 'phone, modules and language held back 3 s', d: phone, mobile: true, hold: 3000 },
  { key: 'c', label: 'tablet, module 06-kalender aborted', d: desk, mobile: false, abort: '06-kalender' },
  { key: 'd', label: 'tablet, module 59-media-library never answers', d: desk, mobile: false, hang: '59-media-library' },
  { key: 'e', label: 'default dashboard, not Casora', mobile: false, url: '/lovelace/0' },
];

// Opens one page, lets it load (or wait for its limit) and returns what it showed.
const gather = async (r) => {
  const o = await open({ width: r.mobile ? 393 : 1097, height: r.mobile ? 852 : 685, mobile: r.mobile, touch: true,
    httpCache: true, scale: 1, lang: 'nl', locale: 'nl' });
  let held = 0, aborted = 0, hung = 0;
  await o.context.addInitScript(sampler);
  if (r.hold) await o.context.route(/\/casora_scripts\/(local\/|i18n\/)/, async (q) => { held++; await sleep(r.hold); await q.continue(); });
  if (r.abort) await o.context.route(new RegExp('/casora_scripts/local/' + r.abort + '\\.js'), (q) => { aborted++; return q.abort(); });
  if (r.hang) await o.context.route(new RegExp('/casora_scripts/local/' + r.hang + '\\.js'), async () => { hung++; await new Promise(() => {}); });
  await o.page.goto(BASE + (r.url || path(r.d)), { waitUntil: 'domcontentloaded' });
  await o.page.waitForFunction(() => {
      const S = window.__cl; if (!S) return false;
      const t = performance.now();
      if (t > 12000) return true;
      if (S.styleFirst !== null && !S.style) return true;
      return S.loader !== null && !S.casoraCfg && S.viewShown !== null && t > S.loader + 1000;
    },
    null, { timeout: 30000 }).catch(() => {});
  await o.page.waitForTimeout(4000);
  const S = await o.page.evaluate(() => window.__cl);
  return { r, page: o.page, S, held, aborted, hung };
};

const results = await Promise.all(runs.map(gather));
for (const x of results) {
  const { r, S } = x;
  usePage(x.page);
  const rel = (t) => (t === null || S.loader === null ? null : Math.round(t - S.loader));
  console.log(`  -- ${r.key} ${r.label}: first card text ${S.firstText} ms (${rel(S.firstText)} ms after the loader), `
    + `view ${S.viewShown} ms, loader ${S.loader} ms, loaded ${S.loaded} ms, language ready ${S.trReady} ms, `
    + `style from ${S.styleFirst} ms`);
  if (r.key === 'e') {
    await check('e: the default dashboard has no Casora templates (precondition)', !S.casoraCfg, S.casoraCfg);
    await check('e: the default dashboard is never hidden: its view shows within 3 s', S.viewShown !== null && S.viewShown < 3000, S.viewShown);
    await check('e: no calm-load style is inserted there', S.styleFirst === null, S.styleFirst);
    continue;
  }
  if (r.hold) {
    await check(`${r.key}: the hold reached the module and language files (${x.held} requests)`, x.held > 0, x.held);
    await check(`${r.key}: no card text is visible while the modules or the language are missing`, S.waitingText === 0, S.waitingEx);
    await check(`${r.key}: the photo layer is visible while waiting`, S.waiting > 0 && S.waitingPhoto > 0,
      { waiting: S.waiting, photo: S.waitingPhoto });
    const v = violations(S);
    await check(`${r.key}: no visible card text is replaced afterwards`, v.length === 0, v.slice(0, 4));
    await check(`${r.key}: the calm-load style is gone once ready`, !S.style, S.style);
    await check(`${r.key}: nothing under the view paints while waiting, except the photo and the boot dots`, S.paintMax === 0,
      { max: S.paintMax, ex: S.paintEx });
    if (!r.mobile) {
      await check(`${r.key}: the tiles' entry animation runs when the cards show (${S.animLater} of ${S.animTiles} tiles, `
        + `${S.animWait} animating while waiting)`, S.animLater > 0 && S.animWait === 0, { later: S.animLater, tiles: S.animTiles, wait: S.animWait });
    } else console.log(`  -- ${r.key} phone: tiles animating ${S.animLater} of ${S.animTiles}, while waiting ${S.animWait} (not checked)`);
  }
  if (r.abort) {
    await check(`${r.key}: the module request was aborted (${x.aborted})`, x.aborted > 0, x.aborted);
    await check(`${r.key}: no card text is visible before the loader is done`, S.waitingText === 0, S.waitingEx);
    await check(`${r.key}: nothing under the view paints while waiting, except the photo and the boot dots`, S.paintMax === 0,
      { max: S.paintMax, ex: S.paintEx });
    await check(`${r.key}: cards show within 9 s of the loader`, S.firstText !== null && rel(S.firstText) <= 9000, rel(S.firstText));
    await check(`${r.key}: the calm-load style is gone`, !S.style, S.style);
  }
  if (r.hang) {
    await check(`${r.key}: the module request hangs (${x.hung})`, x.hung > 0, x.hung);
    await check(`${r.key}: the view stays hidden until the 8 s limit`, S.viewShown !== null && rel(S.viewShown) >= 7000, rel(S.viewShown));
    await check(`${r.key}: the view shows by 9 s of the loader`, S.viewShown !== null && rel(S.viewShown) <= 9000, rel(S.viewShown));
    await check(`${r.key}: no card text is visible before the limit`, S.waitingText === 0, S.waitingEx);
    await check(`${r.key}: nothing under the view paints before the limit, except the photo and the boot dots`, S.paintMax === 0,
      { max: S.paintMax, ex: S.paintEx });
    await check(`${r.key}: the calm-load style is gone at the limit`, !S.style, S.style);
  }
}
await finish();
