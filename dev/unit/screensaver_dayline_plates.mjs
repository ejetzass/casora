// @deckt: custom_components/casora/scripts/local/46-screensaver.js#S.dayLine,S.dayPlates,S.textW,DRAW.linie,LINE,CSS
// Day line: every appointment on the line has its own Plate, joined by a Stem to its Bar. Plates are placed by plain
// arithmetic (a Plate's width is estimated from its text; the page measures nothing), so this test lays out 10,000
// random days as the markup says it and measures the drawing: no Stem through a Bar, a Plate, an hour number or
// the Now dot, no Plate over another, nothing off screen, and an appointment without a Plate is counted in "+N".
// The days also carry Bands (all-day and long appointments, in rows above the body): nothing overlaps a Band.
//   node dev/unit/screensaver_dayline_plates.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadSaverClock } from './lib/core_clock.mjs';
import { phrases } from './lib/i18n_phrases.mjs';
import { loadDayWord } from './lib/day_word.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const win = { matchMedia: () => ({ matches: false }) };
loadDayWord(win);   // casoraDayWord, which the headline calls (00-finder.js)
loadSaverClock(win);   // the Display zone helpers (casora-time.js), which the dashboard core loads first
const box = { window: win, console, Intl, Date, Math, parseFloat, isFinite, isNaN, parseInt, String, Number, JSON, Object, Array, setInterval: () => 0, clearInterval() {}, location: { search: '', pathname: '/' } };
vm.createContext(box);
vm.runInContext(read('custom_components/casora/scripts/local/46-screensaver.js'), box);
const S = win._casoraSaver;

const translator = (lang) => {
  const w2 = { __casoraI18nPhrases: phrases() };
  const doc = { querySelector: (q) => (q === 'home-assistant' ? { hass: { locale: { language: lang } } } : null), addEventListener() {} };
  try { new Function('window', 'document', 'customElements', 'MutationObserver', read('custom_components/casora/scripts/casora-i18n.js'))(w2, doc, { whenDefined: () => new Promise(() => {}), get: () => null }, class { observe() {} }); } catch (e) { /* no DOM */ }
  return w2.casoraTr;
};
const LANGS = { de: 'de-DE', en: 'en-US', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', nl: 'nl-NL', pl: 'pl-PL', pt: 'pt-PT', nb: 'nb-NO' };
// Titles as people write them, per language: short, long, with capitals and wide letters.
const TITLES = {
  de: ['Zahnarzt', 'Elternabend in der Grundschule', 'Mittagessen mit Oma', 'Wocheneinkauf', 'Schwimmkurs Anna', 'Team-Besprechung Flugbetrieb', 'MW', 'Klavierunterricht', 'Handwerker wegen der Heizung', 'Geburtstag Wilhelm'],
  en: ['Dentist', 'Parent-teacher conference about the school trip', 'Lunch with Grandma', 'Groceries', 'Swimming lesson', 'Quarterly planning with the whole department', 'WM', 'Piano lesson', 'Plumber about the boiler', 'William\'s birthday'],
  es: ['Dentista', 'Reunión de padres sobre la excursión escolar', 'Comida con la abuela', 'Compra semanal', 'Clase de natación', 'Planificación trimestral con todo el departamento', 'MW', 'Clase de piano', 'Fontanero por la caldera', 'Cumpleaños de Guillermo'],
  fr: ['Dentiste', 'Réunion de parents sur la sortie scolaire', 'Déjeuner avec mamie', 'Courses de la semaine', 'Cours de natation', 'Planification trimestrielle avec tout le service', 'MW', 'Leçon de piano', 'Plombier pour la chaudière', 'Anniversaire de Guillaume'],
  it: ['Dentista', 'Riunione genitori per la gita scolastica', 'Pranzo con la nonna', 'Spesa settimanale', 'Lezione di nuoto', 'Pianificazione trimestrale con tutto il reparto', 'MW', 'Lezione di pianoforte', 'Idraulico per la caldaia', 'Compleanno di Guglielmo'],
  nl: ['Tandarts', 'Ouderavond over het schoolreisje', 'Lunch met oma', 'Boodschappen', 'Zwemles', 'Kwartaalplanning met de hele afdeling', 'MW', 'Pianoles', 'Loodgieter voor de cv-ketel', 'Verjaardag Willem'],
  pl: ['Dentysta', 'Zebranie rodziców w sprawie wycieczki szkolnej', 'Obiad z babcią', 'Zakupy na tydzień', 'Lekcja pływania', 'Planowanie kwartalne z całym działem', 'MW', 'Lekcja gry na pianinie', 'Hydraulik w sprawie kotła', 'Urodziny Wilhelma'],
  pt: ['Dentista', 'Reunião de pais sobre a visita de estudo', 'Almoço com a avó', 'Compras da semana', 'Aula de natação', 'Planeamento trimestral com todo o departamento', 'MW', 'Aula de piano', 'Canalizador por causa da caldeira', 'Aniversário do Guilherme'],
  nb: ['Tannlege', 'Foreldremøte om skoleturen', 'Lunsj med bestemor', 'Ukeshandel', 'Svømmetime', 'Kvartalsplanlegging med hele avdelingen', 'MW', 'Pianotime', 'Rørlegger til varmtvannsberederen', 'Fødselsdag Vilhelm'],
};
const CALS = ['calendar.a', 'calendar.b', 'calendar.c'];
const at = (d, h, m) => +new Date(2026, 10, d, h, m || 0);
const draw = (lang, fmt, events, now) => {
  win.casoraTr = translator(lang);
  win.casoraLocale = () => LANGS[lang];
  return S.html('linie', S.context({ hass: { locale: { time_format: fmt }, themes: { darkMode: false }, states: {} }, now: new Date(now), vars: {}, sun: null, wx: null, rooms: [], cals: CALS, events }));
};
const trs = {};
const drawCached = (lang, fmt, events, now) => {
  win.casoraTr = trs[lang] = trs[lang] || translator(lang);
  win.casoraLocale = () => LANGS[lang];
  return S.html('linie', S.context({ hass: { locale: { time_format: fmt }, themes: { darkMode: false }, states: {} }, now: new Date(now), vars: {}, sun: null, wx: null, rooms: [], cals: CALS, events }));
};

// ---- Reading the drawing back (units; y from the line's centre, up is positive) ----
const cq = (s) => Number(s) * 8.2;
const calc = (s, W) => { const m = s.match(/calc\(([\d.]+)% \+ (-?[\d.]+)cqmin\)/); return Number(m[1]) * W / 100 + cq(m[2]); };
const yOf = (s) => cq(s.match(/calc\(var\(--cs-ly\) \+ (-?[\d.]+)cqmin\)/)[1]);
const prop = (st, name) => { const m = st.match(new RegExp('(?:^|;)' + name + ':([^;]*)')); return m ? m[1] : null; };
const part = (html, name) => html.split('<div class="cs-lay cs-' + name + '">')[1].split('<div class="cs-lay')[0].split('<div class="cs-now"')[0];
const bodyVar = (html, v) => cq(html.match(new RegExp('class="cs-body" style="[^"]*--cs-' + v + ':(-?[\\d.]+)cqmin'))[1]);

// A Plate's height from the CSS: the padding of .cs-ev and .cs-r, two lines of text, the border (wide), or the narrow overrides (tall).
const plateHeights = () => {
  const css = S.CSS, tall = css.slice(css.indexOf('@container (aspect-ratio < 1)'));
  const pad = (c, sel) => { const m = c.match(new RegExp(sel.replace(/\./g, '\\.') + '\\{[^}]*padding:([\\d.]+)cqmin(?: ([\\d.]+)cqmin ([\\d.]+)cqmin)?')); return m; };
  const ev = css.match(/\.cs-sv \.cs-ev\{[^}]*padding:([\d.]+)cqmin;[^}]*border:([\d.]+)cqmin solid/);
  const evPad = cq(ev[1]) * 2 + cq(ev[2]) * 2;
  const one = (c, sizeB, sizeS, gap) => { const r = c.match(/\.cs-sv \.cs-r\{[^}]*padding:([\d.]+)cqmin ([\d.]+)cqmin ([\d.]+)cqmin/); const b = Number(c.match(/\.cs-sv \.cs-r b\{[^}]*font-size:([\d.]+)cqmin/)[1]) * 8.2, s = Number(c.match(/\.cs-sv \.cs-r span\{[^}]*font-size:([\d.]+)cqmin/)[1]) * 8.2;
    const base = evPad + cq(r[1]) + cq(r[3]); return { one: base + b * 1.2, two: base + b * 1.2 + gap + s * 1.2, t: b, s, px: 2 * (cq(r[2]) + cq(ev[1]) + cq(ev[2])) }; };
  const gap = cq(css.match(/\.cs-sv \.cs-r\{[^}]*gap:([\d.]+)cqmin/)[1]);
  const wide = one(css, 0, 0, gap);
  const tallRule = { b: tall.match(/\.cs-sv \.cs-r b\{[^}]*font-size:([\d.]+)cqmin/), s: tall.match(/\.cs-sv \.cs-r span\{[^}]*font-size:([\d.]+)cqmin/), r: tall.match(/\.cs-sv \.cs-r\{padding:([\d.]+)cqmin ([\d.]+)cqmin ([\d.]+)cqmin/) };
  const tb = cq(tallRule.b[1]), ts = cq(tallRule.s[1]), tbase = evPad + cq(tallRule.r[1]) + cq(tallRule.r[3]);
  return { wide, tall: { one: tbase + tb * 1.2, two: tbase + tb * 1.2 + gap + ts * 1.2, t: tb, s: ts, px: 2 * (cq(tallRule.r[2]) + cq(ev[1]) + cq(ev[2])) } };
};
const PH = plateHeights();
for (const name of ['wide', 'tall']) {
  const L = S.LINE[name], H = PH[name];
  assert.ok(Math.abs(L.py + 1.2 * L.t - H.one) < 0.5, name + ': LINE says a one-line Plate is ' + (L.py + 1.2 * L.t) + ' high, the CSS ' + H.one.toFixed(1));
  assert.ok(Math.abs(L.t - H.t) < 0.01 && Math.abs(L.s - H.s) < 0.01 && Math.abs(L.px - H.px) < 0.5, name + ': type sizes and padding agree with the CSS');
}

// The Bars, Stems, Plates and hour numbers of one layout in one box. A Plate: { x0, x1, y0, y1 } and so on.
const SHAPES = { 'tablet wide': [1280, 800], 'tablet tall': [800, 1280], 'iPad 4:3': [1024, 768], 'iPad Air': [1180, 820], 'screen 16:9': [1920, 1080] };
const read1 = (html, shapeName) => {
  const [sw, sh] = SHAPES[shapeName], k = 820 / Math.min(sw, sh), name = sw >= sh ? 'wide' : 'tall', M = 72;
  const bh = bodyVar(html, 'bh'), W = sw * k - 2 * M, H = (name === 'wide' ? 820 - 300 : sh * k - 480) - bh, key = name === 'wide' ? 'w' : 't';
  const ly = bodyVar(html, 'ly' + key), td = bodyVar(html, 'td' + key), p = part(html, name);
  // The Bands: x from left and right (a share of the line plus units, `max` for the stop before the count), y from
  // the strip's top, which stands `bh` above the body's top.
  const len = (s) => { const q = s.match(/^calc\(([\d.]+)% \+ ([\d.]+)cqmin\)$/); return Number(q[1]) * W / 100 + cq(q[2]); };
  const side = (s) => { const q = s.match(/^max\((calc\(.*?\)), ([\d.]+)cqmin\)$/); return q ? Math.max(len(q[1]), cq(q[2])) : len(s); };
  const bandTop = H - ly + bh;
  const bands = [...html.matchAll(/<div class="cs-band[^"]*" style="left:([^;]*);right:([^;]*);top:(-?[\d.]+)cqmin/g)].map((x) => {
    const y1 = bandTop - cq(x[3]);
    return { x0: Number(x[1].replace('%', '')) * W / 100, x1: W - side(x[2]), y0: y1 - 30, y1 };
  });
  const bmore = Number((html.match(/<em class="cs-bmore">\+(\d+)<\/em>/) || [0, 0])[1]);
  const bars = [...p.matchAll(/<div class="cs-seg[^"]*" style="([^"]*)"/g)].map((x) => {
    const st = x[1], l = Number(prop(st, 'left').replace('%', '')) * W / 100, w = Math.max(16, Number(prop(st, 'width').replace('%', '')) * W / 100);
    const bottom = prop(st, 'bottom'), y0 = bottom ? yOf(bottom) : -8, h = bottom ? cq(prop(st, 'height').replace('cqmin', '')) : 16;
    return { x0: l, x1: l + w, y0, y1: y0 + h };
  });
  const stems = [...p.matchAll(/<i class="cs-stem" style="([^"]*)"/g)].map((x) => {
    const st = x[1], xc = calc(prop(st, 'left'), W) + 1, y0 = yOf(prop(st, 'bottom')), h = cq(prop(st, 'height').replace('cqmin', ''));
    return { x0: xc - 1, x1: xc + 1, y0, y1: y0 + h };
  });
  const plates = [...p.matchAll(/<div class="(cs-ev[^"]*)" style="([^"]*)">(.*?)<\/div><\/div>/g)].map((x) => {
    const st = x[2], l = calc(prop(st, 'left'), W), w = cq(prop(st, 'width').replace('cqmin', '')), y0 = yOf(prop(st, 'bottom')), one = !/<span>/.test(x[3]);
    return { x0: l, x1: l + w, y0, y1: y0 + (one ? PH[name].one : PH[name].two), lead: /cs-lead/.test(x[1]), one, title: (x[3].match(/<b data-no-i18n>(.*?)<\/b>/) || [])[1] };
  });
  const ticks = [...html.matchAll(/class="cs-tick[^"]*" style="left:([\d.]+)%">(.*?)<\/div>/g)].map((x) => {
    const half = x[2].length * 0.74 * 22 / 2, xc = Number(x[1]) * W / 100;
    return { x0: xc - half, x1: xc + half, y0: -(26 + td + 26.4), y1: -(26 + td), text: x[2] };
  });
  const more = Number((p.match(/<em class="cs-more">\+(\d+)<\/em>/) || [0, 0])[1]);
  const now = Number(html.match(/class="cs-now" style="left:([\d.]+)%"/)[1]) * W / 100;
  return { W, H, ly, name, bars, stems, plates, ticks, more, now, M, sw: sw * k, bands, bmore, bh, bounds: { x0: 0, x1: W + M, y0: -ly, y1: H - ly } };
};
const hit = (a, b, eps = 0.05) => a.x0 < b.x1 - eps && b.x0 < a.x1 - eps && a.y0 < b.y1 - eps && b.y0 < a.y1 - eps;
const inside = (a, r) => a.x0 >= r.x0 - 0.1 && a.x1 <= r.x1 + 0.1 && a.y0 >= r.y0 - 0.1 && a.y1 <= r.y1 + 0.1;
const touches = (a, b) => a.x0 <= b.x1 + 1e-6 && b.x0 <= a.x1 + 1e-6 && a.y0 <= b.y1 + 1e-6 && b.y0 <= a.y1 + 1e-6;
// The Now dot: a disc of radius 16 on the line; a Stem hits it when the nearest point of the Stem is closer than that.
const hitsDot = (st, nowX) => { const dx = Math.max(st.x0 - nowX, 0, nowX - st.x1), dy = Math.max(st.y0, 0, -st.y1); return Math.hypot(dx, dy) < 16 - 0.05; };

// What a drawing must satisfy. `want`: the appointments in the window; `lead`: whether the lead is on the line.
const defects = (d, want, leadOn, wantBands = 0) => {
  const out = [];
  const n = d.bars.length;
  if (d.plates.length !== n || d.stems.length !== n) out.push('Bars ' + n + ', Stems ' + d.stems.length + ', Plates ' + d.plates.length);
  if (n + d.more !== want) out.push('counted ' + n + ' + ' + d.more + ' of ' + want);
  // Every Bar has its Plate: a Stem from the Bar's top or bottom edge to the Plate's edge.
  d.bars.forEach((b, i) => {
    const has = d.stems.some((s) => s.x0 >= b.x0 - 0.2 && s.x1 <= b.x1 + 0.2 && (Math.abs(s.y0 - b.y1) < 0.2 || Math.abs(s.y1 - b.y0) < 0.2)
      && d.plates.some((p) => s.x0 >= p.x0 - 0.2 && s.x1 <= p.x1 + 0.2 && (Math.abs(s.y1 - p.y0) < 0.2 || Math.abs(s.y0 - p.y1) < 0.2)));
    if (!has) out.push('Bar ' + i + ' has no Stem to a Plate');
  });
  for (const s of d.stems) {
    if (d.bars.some((b) => hit(s, b))) out.push('Stem through a Bar');
    { const p = d.plates.find((q) => hit(s, q)); if (p && process.env.SHOW) console.log('STEM', JSON.stringify(s), JSON.stringify(p)); if (p) out.push('Stem through a Plate'); }
    { const t = d.ticks.find((q) => hit(s, q)); if (t && process.env.SHOW) console.log('TICK', JSON.stringify(s), JSON.stringify(t)); if (t) out.push('Stem through an hour number'); }
    if (hitsDot(s, d.now)) out.push('Stem through the Now dot');
    if (!inside(s, d.bounds)) out.push('Stem off the body');
  }
  d.plates.forEach((p, i) => {
    for (let j = 0; j < i; j++) if (hit(p, d.plates[j])) out.push('Plates over each other');
    if (!inside(p, d.bounds)) out.push('Plate off the body: ' + JSON.stringify(p));
    if (d.bars.some((b) => hit(p, b)) || d.ticks.some((t) => hit(p, t))) out.push('Plate over a Bar or an hour number');
  });
  if (d.ticks.some((t) => t.y0 < -d.ly)) out.push('hour number below the body');
  d.bars.forEach((b) => { if (b.x0 < -1e-6 || b.x1 > d.W + d.M - 1e-6) out.push('Bar off screen'); });
  // Bands: all counted (shown or in "+N"), at most 3 rows, none over another, inside the body, above everything else, and
  // row 0 stops before the count.
  if (d.bands.length + d.bmore !== wantBands) out.push('Bands ' + d.bands.length + ' + ' + d.bmore + ' of ' + wantBands);
  if (new Set(d.bands.map((b) => b.y0.toFixed(1))).size > 3) out.push('more than 3 rows of Bands');
  if (d.bmore && d.bands.some((b) => Math.abs(b.y1 - (d.bounds.y1 + d.bh - 16)) < 0.2 && b.x1 > d.W - 46 + 0.1)) out.push('a Band in row 0 runs into the count');
  d.bands.forEach((b, i) => {
    if (b.x1 - b.x0 < S.LINE.band.min - 0.1) out.push('Band sliver: ' + (b.x1 - b.x0).toFixed(1) + ' wide');
    for (let j = 0; j < i; j++) if (hit(b, d.bands[j])) out.push('Bands over each other');
    if (b.x0 < -0.1 || b.x1 > d.W + 0.1) out.push('Band off the body: ' + JSON.stringify(b));
    if (b.y0 < d.bounds.y1 + 16 - 0.1) out.push('Band too near the body');
    if ([...d.bars, ...d.stems, ...d.plates, ...d.ticks].some((o) => hit(b, o))) out.push('Band overlaps a Bar, Stem, Plate or hour number');
  });
  if (leadOn && !(d.plates.some((p) => p.lead) && d.bars.length)) out.push('the lead has no Plate');
  if (d.plates.some((p) => /\.\.\.$/.test(String(p.title)))) out.push('title cut by us');
  return out;
};

// ---- 1. The big one: 10,000 seeded random days x 3 box shapes, each day in one of the 9 languages in turn ----
// (FULL=1 crosses every day with all 9 languages: 9 times the layouts, minutes instead of seconds.)
const DAYS = Number(process.env.DAYS || 10000), FULL = !!process.env.FULL;
{
  let seed = 20261204;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const found = {}, stats = { layouts: 0, more: 0, withMore: 0, plates: 0 };
  const t0 = Date.now();
  for (let day = 0; day < DAYS; day++) {
    const now = at(20, 6 + Math.floor(rnd() * 14), Math.floor(rnd() * 60));
    const n = 1 + Math.floor(rnd() * (rnd() < 0.15 ? 30 : 12));
    const raw = Array.from({ length: n }, () => {
      const k = rnd(), j = rnd();
      // Starts: spread over the window, some right at now, some on an hour number (3 h steps).
      let start = j < 0.15 ? now + Math.floor(rnd() * 3 - 1) * 60000 : j < 0.3 ? at(20, 3 * Math.floor(rnd() * 9), 0) + Math.floor(rnd() * 21 - 10) * 60000 : now + Math.round((rnd() * 20 - 4) * 60) * 60000;
      const mins = k < 0.25 ? 1 + Math.floor(rnd() * 5) : k < 0.85 ? 10 + Math.floor(rnd() * 110) : 180 + Math.floor(rnd() * 900);
      return { start, mins, cal: pick(CALS), t: Math.floor(rnd() * 10) };
    });
    // Bands: all-day over 1 to 8 days (HA's way: start at 00:00, end at 00:00 after the last day) and timed ones over 24 h.
    const nb = rnd() < 0.4 ? 0 : 1 + Math.floor(rnd() * 6);
    const bandRaw = Array.from({ length: nb }, () => {
      if (rnd() < 0.6) { const d0 = 17 + Math.floor(rnd() * 5); return { allDay: true, start: at(d0, 0), end: at(d0 + 1 + Math.floor(rnd() * 8), 0), cal: pick(CALS), t: Math.floor(rnd() * 10) }; }
      const start = now - Math.round(rnd() * 40 * 60) * 60000;
      return { allDay: false, start, end: start + (25 * 60 + Math.round(rnd() * 3000)) * 60000, cal: pick(CALS), t: Math.floor(rnd() * 10) };
    });
    const wantBands = bandRaw.filter((r) => r.start < now + 15 * 3600000 && r.end > now - 3 * 3600000).length;
    const fmt = rnd() < 0.3 ? '12' : '24';
    for (const lang of FULL ? Object.keys(LANGS) : [Object.keys(LANGS)[day % 9]]) {
      const events = raw.map((r, i) => ({ title: TITLES[lang][r.t] + (rnd() < 0.2 ? ' ' + (i + 1) : ''), start: r.start, end: r.start + r.mins * 60000, allDay: false, cal: r.cal })).concat(bandRaw.map((r) => ({ title: TITLES[lang][r.t], start: r.start, end: r.end, allDay: r.allDay, cal: r.cal })));
      const from = now - 3 * 3600000, to = now + 15 * 3600000;
      const want = events.filter((e) => e.end - e.start <= 24 * 3600000 && !e.allDay && e.start < to && e.end > from).length;
      const html = drawCached(lang, fmt, events, now);
      const lead = S.dayLine(events, now).lead;
      const leadOn = !!(lead && lead.start < to && lead.end > from);
      // The three shapes every day; the two in between and beyond (the layout is made for 4:3 to 16:9) every 20th day.
      for (const shape of Object.keys(SHAPES).slice(0, day % 20 ? 3 : 5)) {
        const d = read1(html, shape);
        stats.layouts++; stats.plates += d.plates.length; stats.more += d.more; if (d.more) stats.withMore++;
        for (const f of defects(d, want, leadOn, wantBands)) { const key = shape + ': ' + f.replace(/[\d.]+/g, '#').slice(0, 60); found[key] = (found[key] || 0) + 1; if (found[key] === 1) { found[key + ' (first)'] = 'day ' + day + ' ' + lang; if (process.env.SHOW) console.log(key, f, JSON.stringify({ ...d, ticks: undefined }, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))); } }
      }
    }
  }
  delete win.casoraTr; delete win.casoraLocale;
  console.log(DAYS + ' days x 3 shapes x ' + (FULL ? 'every' : 'one of the') + ' 9 languages = ' + stats.layouts + ' layouts (3 shapes, 5 every 20th day), ' + stats.plates + ' Plates, ' + stats.withMore + ' layouts with "+N" (' + stats.more + ' in all), ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  assert.deepEqual(found, {}, 'defects: ' + JSON.stringify(found, null, 1));
}

// ---- 2. The prototype's test days: every running appointment has its Plate ----
{
  const ev = (title, cal, h, m, mins, d) => ({ title, start: at(20 + (d || 0), h, m), end: at(20 + (d || 0), h, m) + mins * 60000, allDay: false, cal });
  const allday = (title, cal, d0, d1) => ({ title, start: at(20 + d0, 0, 0), end: at(20 + d1 + 1, 0, 0), allDay: true, cal });
  const FIXED = {
    shot: { now: at(20, 6, 6), events: [ev('School pickup', 'calendar.b', 5, 46, 55), ev('Dentist', 'calendar.a', 6, 16, 60), ev('Team meeting', 'calendar.a', 6, 36, 60), ev('Swimming', 'calendar.b', 6, 51, 90), ev('Call with Anna', 'calendar.a', 7, 20, 50), ev('Groceries', 'calendar.c', 10, 0, 60)] },
    quiet: { now: at(20, 10, 20), events: [ev('Piano lesson', 'calendar.b', 10, 0, 45), ev('Dinner with Sam', 'calendar.a', 18, 30, 120)] },
    long: { now: at(20, 8, 30), events: [ev('Parent-teacher conference about the school trip to the Rhine valley', 'calendar.b', 8, 0, 90), ev('Quarterly planning with the whole flight operations department', 'calendar.a', 8, 20, 120),
      ev('Pick up the grandparents from the airport (terminal 2)', 'calendar.c', 9, 0, 60), ev('Dentist', 'calendar.a', 9, 30, 30), ev('Replace the kitchen tap and check the boiler pressure', 'calendar.c', 10, 15, 75), ev('Evening run', 'calendar.a', 18, 0, 45)] },
    multi: { now: at(20, 19, 0), events: [allday('Birthday Anna', 'calendar.a', 0, 0), allday('School holiday', 'calendar.b', -1, 8), ev('Hotel Amsterdam', 'calendar.a', 14, 0, 52 * 60), allday('Sinterklaas', 'calendar.c', 1, 1),
      ev('Volunteering at the food bank', 'calendar.c', 13, 30, 240), ev('Dinner', 'calendar.b', 18, 30, 90), ev('Call with Anna', 'calendar.a', 19, 0, 45), ev('Night shift', 'calendar.a', 22, 0, 480), ev('Bakery', 'calendar.c', 8, 0, 30, 1), ev('Flight to Lisbon', 'calendar.a', 9, 0, 210, 1)] },
  };
  FIXED.bands = { now: FIXED.multi.now, events: FIXED.multi.events.concat([allday('Grandma visiting', 'calendar.b', -2, 1), allday('Recycling', 'calendar.c', 0, 0), allday('Office closed', 'calendar.b', 1, 1)]) };
  const worst = { now: at(20, 9, 0), events: ['Stand-up', 'Design review', 'Dentist', 'School pickup', 'Lunch with Sam', 'Budget call', 'Piano lesson', 'Swimming', 'Groceries', 'Parents evening', 'Plumber'].map((t, i) => ev(t, CALS[i % 3], 7 + Math.floor(i * 15 / 60), i * 15 % 60, 200)) };
  const report = [];
  for (const [name, D] of Object.entries({ ...FIXED, worst })) {
    for (const fmt of ['24', '12']) {
      const html = draw('en', fmt, D.events, D.now), m = S.dayLine(D.events, D.now);
      const isBand = (e) => e.allDay || e.end - e.start > 24 * 3600000, timed = D.events.filter((e) => !isBand(e)), from = D.now - 3 * 3600000, to = D.now + 15 * 3600000;
      const want = timed.filter((e) => e.start < to && e.end > from).length, wantBands = D.events.filter((e) => isBand(e) && e.start < to && e.end > from).length;
      for (const shape of Object.keys(SHAPES)) {
        const d = read1(html, shape), leadOn = !!m.lead;
        assert.deepEqual(defects(d, want, leadOn, wantBands), [], name + ' / ' + shape + ' / ' + fmt + ' h');
        const running = timed.filter((e) => e.start <= D.now && e.end > D.now).length, titles = d.plates.map((p) => p.title);
        const missing = timed.filter((e) => e.start <= D.now && e.end > D.now && titles.indexOf(e.title.replace(/&/g, '&amp;')) < 0);
        if (name !== 'worst' && process.env.SHOW) console.log(name, shape, fmt, 'missing', missing.map((e) => e.title), 'more', d.more, JSON.stringify(d.plates.map((p) => p.title)));
        if (name !== 'worst') assert.deepEqual(missing.map((e) => e.title), [], name + ' / ' + shape + ': every running appointment has a Plate (of ' + running + ')');
        if (fmt === '24') report.push(name + ' ' + shape + ': ' + d.more + ' in "+N", ' + d.bands.length + ' Bands + ' + d.bmore + ' in "+N", running ' + running + (name === 'worst' ? ', without Plate ' + missing.length : ''));
      }
    }
  }
  console.log(report.join('\n'));
}

// ---- 2b. The width estimate keeps its margin: S.textW is never under a conservative width table ----
// The table is the advance widths (em) of Helvetica Bold, from Adobe's public AFM metrics for the standard 14 fonts
// (the same widths as Arial Bold and Liberation Sans Bold). It is wider than Roboto Bold, the font Home Assistant
// sets, and system-ui fonts are of the same order, so a text the estimate holds against this table fits the real font
// with room to spare. CJK ideographs and kana are exactly one em wide.
{
  const GROUPS = [[.278, ' !\'/\u00a0\u202f\u2009\u200ailjI|.,'], [.333, ':;ft()-'], [.389, 'r'], [.474, '"'], [.5, 'z'], [.556, '0123456789acekJsvxy#\u2013'], [.584, '+'],
    [.611, 'bdghnopquFLTZ?'], [.667, 'EPSVXY'], [.722, 'ABCDHKNRU&'], [.778, 'GOQw'], [.833, 'M'], [.889, 'm%'], [.944, 'W'], [.975, '@']];
  const EM = {};
  for (const [w, chars] of GROUPS) for (const c of chars) EM[c] = w;
  // Letters that do not break down into a base letter and an accent.
  Object.assign(EM, { '\u00df': .611, '\u00f8': .611, '\u00e6': .889, '\u0153': .944, '\u0142': .278, '\u0141': .611, '\u00d8': .778, '\u00c6': 1, '\u0152': 1, '\u00f0': .611, '\u00fe': .611, '\u2019': .278, '\u00b7': .278 });
  const emOf = (c) => {
    if (c > '\u2e3f') return 1;
    const w = EM[c] ?? EM[c.normalize('NFD')[0]];
    assert.ok(w, 'the width table lacks ' + JSON.stringify(c));
    return w;
  };
  const tableW = (str, size) => [...String(str)].reduce((sum, c) => sum + emOf(c), 0) * size;
  // The table itself is sane: an ordinary letter is not wider than the widest.
  assert.ok(emOf('i') < emOf('n') && emOf('n') < emOf('W') && emOf('\u4f1a') === 1);
  const fails = [];
  const check = (str, size, what) => { const est = S.textW(str, size), tab = tableW(str, size); if (est < tab) fails.push(what + ' ' + JSON.stringify(str) + ': estimate ' + est.toFixed(1) + ' < table ' + tab.toFixed(1)); };
  // Every language's weekday names (the hour numbers carry the day's name, in capitals) and every clock time it can show.
  for (const [lang, loc] of Object.entries(LANGS)) {
    for (const wd of ['long', 'short']) for (let d = 1; d <= 7; d++) {
      const name = new Intl.DateTimeFormat(loc, { weekday: wd }).format(new Date(2026, 10, 1 + d));
      check(name, 22, lang + ' weekday'); check(name.toLocaleUpperCase(loc), 22, lang + ' weekday');
    }
    for (const h12 of [false, true]) for (let min = 0; min < 1440; min += 7) {
      const t = new Intl.DateTimeFormat(loc, { hour: 'numeric', minute: '2-digit', hour12: h12 }).format(new Date(2026, 10, 20, 0, min));
      check(t + ' \u2013 ' + t, 19, lang + ' time');
    }
  }
  // Titles with wide letters, and every sample title of every language, at the sizes of the Plate (wide 25, tall 21).
  const WIDE = ['MW', 'WM', 'WWWWWWWW', 'MMMMMMMM', 'Wilhelmina Müller', '@home %', 'mmm www', '\u4f1a\u8b70\u3068\u6253\u3061\u5408\u308f\u305b', '\u30c7\u30a3\u30ca\u30fc', 'Mw Wm Mm'];
  for (const size of [25, 21]) for (const t of [...WIDE, ...Object.values(TITLES).flat()]) check(t, size, 'title');
  assert.deepEqual(fails, [], 'S.textW fell under the width table:\n' + fails.slice(0, 8).join('\n'));
}

// ---- 3. The rest of the rules, on small days ----
{
  const ev = (title, h, m, mins) => ({ title, start: at(20, h, m), end: at(20, h, m) + mins * 60000, allDay: false, cal: 'calendar.a' });
  const html = (events, now) => draw('en', '24', events, now);
  // No appointments: nothing drawn, no count.
  assert.ok(!/class="cs-ev/.test(html([], at(20, 12, 0))));
  // One appointment: a Bar, a Stem, a two-line Plate (title and times) above the line (the lead goes above).
  const one = read1(html([ev('Dentist', 14, 0, 60)], at(20, 13, 0)), 'tablet wide');
  assert.deepEqual([one.bars.length, one.stems.length, one.plates.length, one.more], [1, 1, 1, 0]);
  assert.ok(one.plates[0].y0 > 0 && !one.plates[0].one && one.plates[0].lead, 'the lead has a full Plate above the line');
  // A Plate grows to the right up to its full title; a short title has a narrow Plate.
  const wideOf = (title) => { const d = read1(html([ev(title, 14, 0, 60)], at(20, 13, 0)), 'tablet wide'); return d.plates[0].x1 - d.plates[0].x0; };
  assert.ok(wideOf('Dentist') < wideOf('Dentist and the whole long story of the tooth') && wideOf('Dentist') < 300, 'width follows the text');
  // The estimate is on the safe side (a Plate's width over the text it holds): widths in units, bold system font at 25.
  assert.ok(S.textW('Dentist', 25) > 7 * 0.5 * 25 && S.textW('MMMMMMMM', 25) > 8 * 0.8 * 25, 'estimate: wide letters count more');
  // Bars on the line take turns: the lead above, the next one below.
  const two = read1(html([ev('Dentist', 14, 0, 60), ev('Lunch', 20, 0, 60), ev('Run', 17, 0, 60)], at(20, 13, 0)), 'tablet wide');
  assert.deepEqual(two.plates.map((p) => [p.title, p.y0 > 0]).sort(), [['Dentist', true], ['Lunch', true], ['Run', false]], 'the lead above, then they take turns by start');
  assert.ok(two.ly > one.ly, 'the line moves up to make room for a Plate below');
}
console.log('ok screensaver_dayline_plates');
