// @zustand: arbeit
// @parallel: ui
// @deckt: custom_components/casora/scripts/casora-local.js#_casoraCalmLoad custom_components/casora/scripts/casora-core.js#casoraKickAll custom_components/casora/scripts/casora-i18n.js#casoraTrReady custom_components/casora/scripts/casora-local.js#casoraHuiStyle custom_components/casora/scripts/casora-local.js#casoraHuiRoot custom_components/casora/scripts/casora-local.js#casoraFindDeep
// User report: on a first page load the cards show German text, then the user's language, then false values
// (10 then 23 degrees, 13 then 17 lamps, "Afval …" then "PMD morgen") while Casora's local modules arrive.
// Expected: the photo shows at once; the cards stay invisible, keeping their space, until language, modules and
// first data are there; after 8 s at the latest they show anyway. A dashboard that is not Casora is never hidden,
// and leaving the Casora dashboard or opening edit mode ends the wait. Nothing is saved.
// Cases: a, b (modules and language late, tablet, phone), c, d (a module aborted, hung), e (a non-Casora dashboard),
// f (leaving the Casora dashboard during the wait), g (casora-i18n.js late), gp (phone, every script late, cards drawn
// first), h (edit mode during the wait), i (tablet, every script late, loader included).
import { open, casoraDashboards, check, need, finish, usePage, atFinish, BASE } from './lib.mjs';
import { ws } from '../ws.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs in the page before any script: samples every button-card in the viewport and what it shows.
// Waiting = the loader has not finished, or the language is not ready yet (casoraTrReady, when there is one).
// The sampler is sent to the page as text: everything it uses is defined inside it.
const sampler = () => {
  const S = window.__cl = { cards: {}, waiting: 0, waitingText: 0, waitingPhoto: 0, waitingEx: [], firstText: null,
    viewShown: null, loader: null, loaded: null, trReady: null, style: false, styleFirst: null, styleGone: null, casoraCfg: false,
    playing: false, paintMax: 0, paintEx: [], vanished: 0, vanishedEx: [], drawnAtStart: null };
  let calmFlag = false;
  // The loader's first statement sets this: its start, for every 'after the loader' time.
  Object.defineProperty(window, '_casoraCalmLoad', { configurable: true, get: () => calmFlag,
    set(x) {
      calmFlag = x;
      if (!x || S.loader !== null) return;
      S.loader = Math.round(performance.now());
      // The block's own rule, read before the block runs: a card under hui-view that shows rendered text.
      const realDrawn = (card) => { const sr = card.shadowRoot; if (!sr) return false; const w = document.createTreeWalker(sr, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) { const p = n.parentElement; if (/\S/.test(n.data) && p && !/^(STYLE|SCRIPT)$/.test(p.tagName) && p.getClientRects().length) return true; } return false; };
      const rh = window.casoraHuiRoot && window.casoraHuiRoot();
      const vw = rh && rh.shadowRoot && rh.shadowRoot.querySelector('hui-view');
      S.drawnAtStart = !!(window.casoraFindDeep && window.casoraFindDeep(vw, 'button-card', 0, realDrawn));
    } });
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
            // SVG elements report a lower-case localName in HTML, so the match is case-insensitive.
            const replaced = /^(img|svg|canvas|video|input|button|select|textarea|ha-icon|ha-icon-button|ha-switch|ha-button)$/i.test(el.localName);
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
    if (S.loaded === null && window._casoraLocalLoaded) S.loaded = t;
    const ready = typeof window.casoraTrReady === 'function';
    if (S.trReady === null && ready && window.casoraTrReady()) S.trReady = t;
    const ha = document.querySelector('home-assistant');
    const hass = ha && ha.hass;
    if (!S.playing && hass && hass.states) S.playing = Object.keys(hass.states).some((k) => k.startsWith('media_player.') && hass.states[k].state === 'playing');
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
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return;
      const txt = textOf(el.shadowRoot);
      if (waiting) {
        S.waiting++;
        if (txt) { S.waitingText++; if (S.waitingEx.length < 3) S.waitingEx.push(txt.slice(0, 80)); }
      }
      if (!txt) {
        const c0 = el.__clId && S.cards[el.__clId];
        if (c0 && c0.last && !c0.vanished) { c0.vanished = true; S.vanished++; if (S.vanishedEx.length < 4) S.vanishedEx.push(c0.last.slice(0, 40) + ' @' + t); }
        return;
      }
      if (S.firstText === null) S.firstText = t;
      const id = el.__clId || (el.__clId = ++ids);
      const ent = (el._config && el._config.entity) || null;
      const lu = ent && hass && hass.states && hass.states[ent] ? hass.states[ent].last_updated : null;
      // A clock time alone is not a change (the card shows the time it was drawn).
      const norm = txt.replace(/\b\d{1,2}[:.]\d{2}\b/g, '#');
      const c = S.cards[id];
      const tpl = String((el._config && el._config.template) || '');
      if (!c) { S.cards[id] = { ent, tpl, lu0: lu, at: t, first: norm.slice(0, 60), last: norm, changes: [] }; return; }
      if (norm !== c.last) { c.changes.push({ at: t, from: c.last.slice(0, 50), to: norm.slice(0, 50), lu }); c.last = norm; }
    }, 0);
  };
  setInterval(sample, 60);
};

// Card texts that changed after they were first shown, except where the card's own entity changed meanwhile, and the
// phone's now-playing card (casora_mobile_now_playing): it gets its player text later, which is live media, not a translation.
const violations = (S) => Object.values(S.cards)
  .map((c) => ({ first: c.first, changes: c.tpl === 'casora_mobile_now_playing' ? [] : c.changes.filter((ch) => !(c.ent && ch.lu !== c.lu0)) }))
  .filter((c) => c.changes.length)
  .map((c) => `"${c.first}": ` + c.changes.map((ch) => `${ch.at} ms "${ch.from}" → "${ch.to}"`).join('; '));

// The hui-root the user sees (a copy of the page's search, for the in-page steps below).
const FIND_HUI = `(function find(root, d) { if (!root || d > 10 || !root.querySelectorAll) return null;
  const h = root.querySelector('hui-root'); if (h) return h;
  for (const e of root.querySelectorAll('*')) if (e.shadowRoot) { const f = find(e.shadowRoot, d + 1); if (f) return f; }
  return null; })(document, 0)`;

const all = await casoraDashboards();
const desk = all.find((d) => !d.mobile), phone = all.find((d) => d.mobile);
await need('Casora dashboards on the Test HA (desktop and phone)', desk && phone);
const path = (d) => { const v = (d.config.views || [])[0] || {}; return '/' + d.url + '/' + (v.path || '0'); };
const deskPath = path(desk);

// A plain dashboard (no Casora templates) on which Casora's loader runs: HA's default page runs no loader at all.
const plainUrl = 'qa-calm-plain', plainPath = '/' + plainUrl + '/p';
{
  const c = await ws();
  await c.cmd({ type: 'lovelace/dashboards/create', url_path: plainUrl, title: 'QA plain', mode: 'storage', show_in_sidebar: false, require_admin: false }).catch(() => {});
  await c.cmd({ type: 'lovelace/config/save', url_path: plainUrl, config: { views: [{ title: 'Plain', path: 'p', cards: [{ type: 'markdown', content: 'Plain' }] }] } });
  c.close();
}
atFinish(async () => {
  const c = await ws();
  const d = (await c.cmd({ type: 'lovelace/dashboards/list' })).find((x) => x.url_path === plainUrl);
  if (d) await c.cmd({ type: 'lovelace/dashboards/delete', dashboard_id: d.id }).catch(() => {});
  c.close();
});

// f: leave the Casora dashboard while the wait is on (in-app navigation), come back after the 8 s limit.
// HA does not keep the Casora panel cached (measured: the old hui-root is disconnected after leaving and a new one is
// made on return). So this flow keeps the old root as HA's panel cache would: it is detached on leaving and put back
// in place of the new root on return, with whatever style it still has.
const flowF = async (page) => {
  await page.waitForFunction(() => window.__cl && window.__cl.style, null, { timeout: 15000, polling: 50 }).catch(() => {});
  await page.evaluate(`(() => { window.__hui0 = ${FIND_HUI}; })()`);
  await page.evaluate((p) => { window.__leave = performance.now(); history.pushState(null, '', p); window.dispatchEvent(new Event('location-changed')); }, plainPath);
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const h = window.__hui0; if (h && h.isConnected) h.remove(); });
  await page.waitForTimeout(500);
  const onPlain = await page.evaluate(() => ({ style: window.__cl.style, styleGone: window.__cl.styleGone }));
  await page.waitForFunction(() => performance.now() > 9500, null, { timeout: 15000, polling: 100 }).catch(() => {});
  await page.evaluate((p) => { history.pushState(null, '', p); window.dispatchEvent(new Event('location-changed')); }, deskPath);
  await page.waitForTimeout(1000);
  await page.evaluate(`(() => {
    const cur = ${FIND_HUI}; const old = window.__hui0;
    if (cur && old && cur !== old) cur.replaceWith(old);
  })()`);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(`(() => {
    const hui = ${FIND_HUI};
    const view = hui && hui.shadowRoot && hui.shadowRoot.querySelector('hui-view');
    return { style: !!(hui && hui.shadowRoot && hui.shadowRoot.querySelector('#casora-calm-first-load')),
      viewVisible: !!(view && view.checkVisibility({ opacityProperty: true, visibilityProperty: true })), path: location.pathname,
      leaveAt: window.__leave, sameRoot: hui === window.__hui0 };
  })()`);
  return { ...r, onPlainStyle: onPlain.style, onPlainGone: onPlain.styleGone };
};

// h: edit mode is opened while the wait is on: the cards must show within 3 s. The failure this guards against is
// waiting for the 8 s limit; 3 s is well under it and allows for a busy page.
const flowH = async (page) => {
  await page.waitForFunction(() => window.__cl && window.__cl.style, null, { timeout: 15000, polling: 50 }).catch(() => {});
  await page.evaluate(`(() => { const hui = ${FIND_HUI}; window.__editAt = performance.now(); hui.lovelace.editMode = true; })()`);
  await page.waitForTimeout(1500);
  return page.evaluate(() => ({ editAt: window.__editAt, styleGone: window.__cl.styleGone, style: window.__cl.style }));
};

const runs = [
  { key: 'a', label: 'tablet, modules and language held back 3 s', d: desk, mobile: false, hold: 3000 },
  { key: 'b', label: 'phone, modules and language held back 3 s', d: phone, mobile: true, hold: 3000 },
  { key: 'c', label: 'tablet, module 06-kalender aborted', d: desk, mobile: false, abort: '06-kalender' },
  { key: 'd', label: 'tablet, module 59-media-library never answers', d: desk, mobile: false, hang: '59-media-library' },
  { key: 'e', label: 'non-Casora dashboard (plain), the loader runs there', mobile: false, url: plainPath },
  { key: 'f', label: 'tablet: leave the Casora dashboard during the wait, come back after 8 s', d: desk, mobile: false, hang: '59-media-library', flow: flowF },
  { key: 'g', label: 'tablet, casora-i18n.js held back 3 s', d: desk, mobile: false, holdRe: 'casora-i18n\\.js', hold: 3000 },
  { key: 'gp', label: 'phone, ALL /casora_scripts/ held back 3 s: the cards are drawn before the loader', d: phone, mobile: true, holdRe: '.*', hold: 3000 },
  { key: 'i', label: 'tablet, ALL /casora_scripts/ held back 3 s, the loader too', d: desk, mobile: false, holdRe: '.*', hold: 3000 },
  { key: 'h', label: 'tablet: edit mode opened during the wait', d: desk, mobile: false, hang: '59-media-library', flow: flowH },
];

// Opens one page, lets it load (or wait for its limit, or run the flow) and returns what it showed.
const gather = async (r) => {
  const o = await open({ width: r.mobile ? 393 : 1097, height: r.mobile ? 852 : 685, mobile: r.mobile, touch: true,
    httpCache: true, scale: 1, lang: 'nl', locale: 'nl' });
  let held = 0, aborted = 0, hung = 0;
  await o.context.addInitScript(sampler);
  if (r.hold) await o.context.route(new RegExp('/casora_scripts/(' + (r.holdRe || 'local/|i18n/') + ')'), async (q) => { held++; await sleep(r.hold); await q.continue(); });
  if (r.abort) await o.context.route(new RegExp('/casora_scripts/local/' + r.abort + '\\.js'), (q) => { aborted++; return q.abort(); });
  if (r.hang) await o.context.route(new RegExp('/casora_scripts/local/' + r.hang + '\\.js'), async () => { hung++; await new Promise(() => {}); });
  await o.page.goto(BASE + (r.url || path(r.d)), { waitUntil: 'domcontentloaded' });
  if (r.flow) {
    const extra = await r.flow(o.page);
    return { r, page: o.page, S: await o.page.evaluate(() => window.__cl), held, aborted, hung, extra };
  }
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

// Groups of at most three pages; the flows (f, h) run alone so their timings are not skewed by load.
const results = [];
// ONLY=i,gp runs just those cases (for a single check while changing code).
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const selected = only ? runs.filter((r) => only.includes(r.key)) : runs;
const groups = [['a', 'b', 'c'], ['d', 'e'], ['f'], ['g', 'gp'], ['h'], ['i']];
for (const g of groups) results.push(...await Promise.all(selected.filter((r) => g.includes(r.key)).map(gather)));
for (const x of results) {
  const { r, S } = x;
  usePage(x.page);
  const rel = (t) => (t === null || S.loader === null ? null : Math.round(t - S.loader));
  console.log(`  -- ${r.key} ${r.label}: first card text ${S.firstText} ms (${rel(S.firstText)} ms after the loader), `
    + `view ${S.viewShown} ms, loader ${S.loader} ms, loaded ${S.loaded} ms, language ready ${S.trReady} ms, `
    + `style from ${S.styleFirst} ms`);
  if (r.key === 'e') {
    await check('e: the loader runs on this non-Casora dashboard (precondition)', S.loader !== null, S.loader);
    await check('e: the dashboard has no Casora templates (precondition)', !S.casoraCfg, S.casoraCfg);
    await check('e: the dashboard is never hidden: its view shows within 3 s of the loader', S.viewShown !== null && rel(S.viewShown) <= 3000, rel(S.viewShown));
    await check('e: no calm-load style is inserted there', S.styleFirst === null, S.styleFirst);
    continue;
  }
  if (r.key === 'f') {
    const f = x.extra;
    console.log(`  -- f: the old Casora root is shown again after the return: ${f.sameRoot}`);
    await check('f: the calm-load style is gone once the user has left the Casora dashboard', f.onPlainStyle === false, { style: f.onPlainStyle, goneAt: f.onPlainGone, leaveAt: f.leaveAt });
    await check('f: back on the Casora dashboard after the 8 s limit the cards show (view visible, no style)', f.viewVisible && !f.style && f.path === deskPath, f);
    continue;
  }
  if (r.key === 'h') {
    const h = x.extra;
    await check('h: the cards show within 3 s of edit mode being opened', h.styleGone !== null && h.styleGone - h.editAt <= 3000, { goneAt: h.styleGone, editAt: h.editAt });
    continue;
  }
  // gp and i: the loader is held too. When a card is drawn at the loader's start the block skips on purpose (decision A):
  // then no calm style and nothing that showed text vanishes. Otherwise the checks of the hold case below apply.
  if (r.key === 'gp' || r.key === 'i') {
    console.log(`  -- ${r.key}: a card drawn at the loader's start: ${S.drawnAtStart}, so the ${S.drawnAtStart ? 'skip rule' : 'hide rule'} is checked`);
    await check(`${r.key}: the calm style is inserted exactly when no card is drawn at the loader's start`,
      (S.styleFirst !== null) === !S.drawnAtStart, { drawnAtStart: S.drawnAtStart, styleFirst: S.styleFirst, loader: S.loader });
    if (S.drawnAtStart) {
      await check(`${r.key}: no card that showed text loses it`, S.vanished === 0, S.vanishedEx);
      continue;
    }
  }
  if (r.hold) {
    await need(`${r.key} Voraussetzung: a media player is playing (the paint check needs parts that would show)`, S.playing, S.playing);
    await check(`${r.key}: the hold reached the module and language files (${x.held} requests)`, x.held > 0, x.held);
    await check(`${r.key}: no card text is visible while the modules or the language are missing`, S.waitingText === 0, S.waitingEx);
    await check(`${r.key}: the photo layer is visible while waiting`, S.waiting > 0 && S.waitingPhoto > 0,
      { waiting: S.waiting, photo: S.waitingPhoto });
    const v = violations(S);
    await check(`${r.key}: no visible card text is replaced afterwards`, v.length === 0, v.slice(0, 4));
    await check(`${r.key}: the calm-load style is gone once ready`, !S.style, S.style);
    // Not in gp and i: Home Assistant's own error card can paint before Casora's code runs, and nothing can hide it then.
    if (!['gp', 'i'].includes(r.key)) await check(`${r.key}: nothing under the view paints while waiting, except the photo and the boot dots`,
      S.paintMax === 0, { max: S.paintMax, ex: S.paintEx });
  }
  if (r.abort) {
    await need(`${r.key} Voraussetzung: a media player is playing (the paint check needs parts that would show)`, S.playing, S.playing);
    await check(`${r.key}: the module request was aborted (${x.aborted})`, x.aborted > 0, x.aborted);
    await check(`${r.key}: no card text is visible before the loader is done`, S.waitingText === 0, S.waitingEx);
    await check(`${r.key}: nothing under the view paints while waiting, except the photo and the boot dots`, S.paintMax === 0,
      { max: S.paintMax, ex: S.paintEx });
    await check(`${r.key}: cards show within 9 s of the loader`, S.firstText !== null && rel(S.firstText) <= 9000, rel(S.firstText));
    await check(`${r.key}: the calm-load style is gone`, !S.style, S.style);
  }
  if (r.hang) {
    await need(`${r.key} Voraussetzung: a media player is playing (the paint check needs parts that would show)`, S.playing, S.playing);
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
