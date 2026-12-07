// Manage flights (scripts/local/53-flights.js): the tile count, the popup's form and list, and the add and stop
// commands with their feedback. Checked through the module's interface (the card parts, the tile) and the real
// document listeners (click, keydown, input), with a fake page for the nodes the module paints. Synthetic
// FlightRadar24 source and hass only.
//   node dev/unit/flights_manage.mjs
// @deckt: custom_components/casora/scripts/local/53-flights.js#manageTile,manageSec,managePopup,manageWatch
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { CORE_CLOCK, coreTapHelper } from './flights_fixtures.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = read('custom_components/casora/scripts/local/53-flights.js');
const SOURCE = 'sensor.flight_tracker_one_additional_tracked';
const ADD = 'text.flight_tracker_one_add_to_track';
const REMOVE = 'text.flight_tracker_one_remove_from_track';
const PLACEHOLDER = 'Flugnummer, Rufzeichen oder Registrierung';
const CONFIRM = 'Beendet die Verfolgung in FlightRadar24 und kann zugehörige Benachrichtigungen stoppen. Automationen können den Flug erneut hinzufügen.';
const T0 = Date.parse('2026-12-01T09:00:00Z');

// Timers are kept, not run: a test fires the one it means (the 30 s wait).
let timers = [];
let listeners = {};
let nodes = [];
let asks = [];
let kicks = [];
let lastCtx = null;
const el = (attrs, extra) => Object.assign({ attrs: Object.assign({}, attrs), value: '', textContent: '',
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; },
  setAttribute(n, v) { this.attrs[n] = String(v); } }, extra);
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The core's kit as far as the module uses it: rows escape their texts, the stage passes its html through.
const UI = { v3: () => true, stage: (_k, o) => o.html,
  group: (rows) => rows.map((r) => '<row>' + esc(r.label) + '|' + esc(r.sub || '') + '|' + esc(r.action || '') + (r.actionBusy ? '|busy' : '') + (r.noChev ? '|nochev' : '') + (r.actionTone ? '|tone:' + r.actionTone : '') + '</row>').join('') };
const runtime = (opts = {}) => {
  timers = []; listeners = {}; nodes = []; asks = []; kicks = [];
  const ctx = { console, casoraLocale: () => 'de-DE', __now: T0, _casoraUI: UI,
    document: { querySelector: () => null, querySelectorAll: (sel) => { const m = /^\[([a-z-]+)\]$/.exec(sel); return m ? nodes.filter((n) => m[1] in n.attrs) : []; },
      addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, dead: false }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; },
    casoraKickAll: (reason, filter) => { kicks.push({ reason, filter }); } };
  if (opts.kit) ctx._casoraSoftKit = { secCard: (watch, code, states) => ({ code, triggers_update: (watch || []).filter((id) => states[id]) }), layout: (o) => o };
  if (opts.ask !== false) ctx.casoraAsk = (w) => new Promise((resolve) => { asks.push({ w, resolve }); });
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext('Date.now = () => globalThis.__now', ctx);
  vm.runInContext(read('custom_components/casora/scripts/local/00-finder.js'), ctx);
  vm.runInContext(CORE_CLOCK, ctx);
  vm.runInContext(coreTapHelper(), ctx);   // window.casoraTap: Add and Stop count their taps through it
  vm.runInContext(SRC, ctx);
  lastCtx = ctx;
  return ctx._casoraFlights;
};
const fire = (ms) => {
  const live = timers.filter((t) => !t.dead && t.ms === ms);
  assert.equal(live.length, 1, `one live timer of ${ms} ms`);
  live[0].dead = true;
  live[0].fn();
};
const plain = (x) => JSON.parse(JSON.stringify(x));
const flush = () => new Promise((r) => setTimeout(r, 0));
const flight = (id, extra = {}) => ({
  id, flight_number: 'KL1234', callsign: 'TST1234', aircraft_registration: 'T-AAAA', tracked_type: 'live', on_ground: 0,
  latitude: 10, longitude: 20, airline_short: 'Testair', airport_origin_city: 'Amsterdam', airport_origin_code_iata: 'AMS',
  airport_destination_city: 'Lisbon', airport_destination_code_iata: 'LIS', ...extra,
});
// A house with FlightRadar24's two text entities and a callService the test can answer.
const house = (flights = []) => {
  const hass = { config: { time_zone: 'Europe/Amsterdam' }, states: {}, calls: [], entities: {
    [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'dev1' },
    [ADD]: { entity_id: ADD, platform: 'flightradar24', translation_key: 'add_track', device_id: 'dev1' },
    [REMOVE]: { entity_id: REMOVE, platform: 'flightradar24', translation_key: 'remove_track', device_id: 'dev1' },
  } };
  hass.set = (list) => { hass.states = { [SOURCE]: { entity_id: SOURCE, state: String(list.length), attributes: { flights: list } },
    [ADD]: { entity_id: ADD, state: '' }, [REMOVE]: { entity_id: REMOVE, state: '' } }; };
  hass.set(flights);
  hass.callService = (domain, service, data, target) => {
    hass.calls.push({ domain, service, data, target });
    return hass.answer ? hass.answer(domain, service, data, target) : Promise.resolve();
  };
  lastCtx.document.querySelector = (s) => (s === 'home-assistant' ? { hass } : null);
  return hass;
};
const text = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const form = (F, hass) => F.manageSec('form', hass.states, hass, T0);
const list = (F, hass) => F.manageSec('list', hass.states, hass, T0);
// The page the popup draws: the form's nodes the module paints, and the stop controls of the list.
const mount = (F, hass) => {
  const page = { input: el({ 'data-flights-in': '' }), add: el({ 'data-flights-add': '' }),
    msg: el({ 'data-flights-msg': '' }), stopMsg: el({ 'data-flights-stop-msg': '' }) };
  nodes = [page.input, page.add, page.msg, page.stopMsg];
  page.stop = (id) => el({ 'data-flights-stop': id });
  page.ids = () => [...list(F, hass).matchAll(/data-flights-stop="([^"]*)"/g)].map((m) => m[1]);
  return page;
};
const ev = (target, extra) => Object.assign({ target, composedPath: () => [target], preventDefault() {}, stopPropagation() {} }, extra);
const type = (page, value) => { page.input.value = value; };
const click = (target) => listeners.click.forEach((f) => f(ev(target)));
const key = (k, target, extra) => listeners.keydown.forEach((f) => f(ev(target, Object.assign({ key: k }, extra))));
const later = (ms) => { lastCtx.__now += ms; };

// ── The tile: the count of every tracked flight, in the air or not; hidden without FlightRadar24 ──
{
  const F = runtime(); const hass = house([]);
  const t = plain(F.manageTile(hass));
  assert.equal(t.name, 'Flüge verwalten', 'tile name');
  assert.equal(t.hidden, false, 'always on the Dashboard where FlightRadar24 exists');
  assert.equal(t.state, 'Keine verfolgten Flüge', 'empty: the empty text');
}
{
  const F = runtime();
  assert.equal(plain(F.manageTile(house([flight('a')]))).state, '1 verfolgter Flug', 'one: the exact entry, not the pattern');
  const hass = house([flight('a'), flight('b', { flight_number: 'KL9', tracked_type: 'schedule' }), flight('c', { flight_number: 'KL8' })]);
  assert.equal(plain(F.manageTile(hass)).state, '3 verfolgte Flüge', 'n: every tracked flight counts, in the air or not');
}
{
  const F = runtime();
  const hass = { config: {}, states: {}, entities: {}, connection: {} };
  assert.equal(plain(F.manageTile(hass)).hidden, true, 'no FlightRadar24: no tile');
}
{
  // A flight listed twice (same key) counts once, in the tile and in the list.
  const F = runtime(); const hass = house([flight('a'), flight('a'), flight('b', { flight_number: 'KL9' })]);
  assert.equal(plain(F.manageTile(hass)).state, '2 verfolgte Flüge', 'a duplicate counts once');
  const page = mount(F, hass);
  assert.equal(page.ids().length, 2, 'a duplicate is listed once');
}
{
  // The tile watches the tracked list and both text entities, so a change of any redraws it.
  const F = runtime(); const hass = house([flight('a')]);
  assert.deepEqual(plain(F.manageWatch(hass)).sort(), [ADD, REMOVE, SOURCE].sort(), 'watched entities');
}

// ── The popup form: static markup, so a redraw leaves the field (its focus and caret) alone ──
{
  const F = runtime(); const hass = house([flight('a')]);
  const f0 = form(F, hass);
  assert.ok(f0.includes(`placeholder="${PLACEHOLDER}"`), 'the field has its placeholder');
  assert.ok(f0.includes(`aria-label="${PLACEHOLDER}"`), 'the field has a name for screen readers');
  assert.ok(f0.includes('spellcheck="false"') && f0.includes('autocapitalize="characters"'), 'no spell check, capitals');
  assert.ok(f0.includes('data-flights-add') && f0.includes('Hinzufügen'), 'the add button');
  assert.ok(/min-width:44px/.test(f0) && /min-height:44px/.test(f0), 'the add button is at least 44 x 44');
  assert.ok(/data-flights-msg[^>]*aria-live="polite"|aria-live="polite"[^>]*data-flights-msg/.test(f0), 'the add feedback is a polite live region');
  assert.ok(/data-flights-stop-msg[^>]*aria-live="polite"|aria-live="polite"[^>]*data-flights-stop-msg/.test(f0), 'the stop feedback is a polite live region');
  assert.ok(!/value=/.test(f0), 'the markup carries no value: a redraw would replace the typed text');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(f0 + list(F, hass)), 'no fixed hex colour: the theme variables');
  const page = mount(F, hass);
  type(page, 'KL99');
  assert.equal(form(F, hass), f0, 'typing does not change the form markup');
  hass.set([flight('a'), flight('z', { flight_number: 'KL7777' })]);
  assert.equal(form(F, hass), f0, 'a change of the list does not change the form markup');
  hass.answer = () => new Promise(() => {});
  click(page.add);
  assert.equal(form(F, hass), f0, 'a pending add does not change the form markup');
  assert.equal(page.input.value, 'KL99', 'the field keeps what was typed');
}

// ── #915: the field keeps its touches and keys (the popup section's button-card cancels a touchend inside it, and
// on Android a cancelled touchend gives no focus: a short tap did nothing). Same guard as the Assist field. ──
{
  const F = runtime(); const hass = house([flight('a')]);
  const tag = (/<input data-flights-in[^>]*>/.exec(form(F, hass)) || [''])[0];
  const handler = (name) => {
    const m = new RegExp(' ' + name + '="([^"]*)"').exec(tag);
    assert.ok(m, 'the field has ' + name + ' (#915)');
    return new Function('event', 'document', m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  };
  const fire = (name, self) => {
    const ev = { stopped: false, stopPropagation() { this.stopped = true; } };
    handler(name).call(self, ev, { activeElement: null });
    return ev;
  };
  const field = (focused) => {
    const self = { focused, focus() { this.focused = true; }, getRootNode: () => ({ activeElement: focused ? self : null }) };
    return self;
  };
  assert.ok(fire('ontouchstart', field(false)).stopped, 'touchstart stays with the field');
  const tapped = field(false);
  assert.ok(fire('ontouchend', tapped).stopped, 'touchend stays with the field: button-card never cancels it');
  assert.ok(tapped.focused, 'a short tap focuses the field');
  for (const k of ['onkeydown', 'onkeyup', 'onkeypress']) assert.ok(fire(k, field(true)).stopped, k + ' stays with the field: button-card would take Space as a tap');
}

// ── The popup list: every tracked flight, the empty text, escaped texts ──
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' }), flight('b', { flight_number: 'KL1235',
    airport_origin_city: 'Lisbon', airport_origin_code_iata: 'LIS', airport_destination_city: 'Amsterdam', airport_destination_code_iata: 'AMS' })]);
  const html = list(F, hass);
  assert.ok(text(html).includes('KL1234|Amsterdam AMS → Lisbon LIS|Verfolgung beenden'), 'a row: flight number, route, the stop word at the right');
  assert.ok(text(html).includes('KL1235|Lisbon LIS → Amsterdam AMS|Verfolgung beenden'), 'the second row');
  assert.equal(html.split('data-flights-stop=').length - 1, 2, 'one stop target per row');
  assert.ok(html.includes('aria-label="Verfolgung beenden: KL1234"'), 'each stop control names its flight');
  assert.ok(/min-height:44px/.test(html), 'the stop control is at least 44 high');
  assert.equal(html.split('|nochev').length - 1, 2, 'no arrow beside the stop word (never two controls in a row)');
  assert.ok(!/Alle|Clear|clear/.test(html), 'no stop-all control');
}
{
  const F = runtime(); const hass = house([]);
  const html = list(F, hass);
  assert.ok(html.includes('Keine verfolgten Flüge'), 'empty list: the empty text');
  assert.equal(html.includes('data-flights-stop='), false, 'empty list: no stop action');
}
{
  const F = runtime(); const hass = house([flight('x', { flight_number: '<img src=x>', airport_origin_city: '<b>A</b>' })]);
  const html = list(F, hass);
  assert.ok(html.includes('&lt;img src=x&gt;') && !html.includes('<img src=x>'), 'flight number escaped');
  assert.ok(!html.includes('<b>A</b>'), 'city escaped');
  assert.ok(html.includes('aria-label="Verfolgung beenden: &lt;img src=x&gt;"'), 'the label is escaped');
  assert.ok(!html.includes('&amp;lt;'), 'nothing is escaped twice');
}
{
  const F = runtime(); const hass = house([flight('x', { flight_number: '"><script>1</script>' })]);
  const page = mount(F, hass);
  assert.ok(!list(F, hass).includes('<script>'), 'a key with markup stays inert');
  assert.equal(page.ids().length, 1);
}

// ── Add: empty field, already tracked (normalised), one call, confirmed by the tracked list ──
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, '   ');
  click(page.add);
  assert.equal(hass.calls.length, 0, 'an empty field sends nothing');
  assert.equal(page.msg.textContent, 'Bitte eine Flugkennung eingeben.', 'empty field text');
}
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]); const page = mount(F, hass);
  type(page, 'kl1234'); click(page.add);
  assert.equal(hass.calls.length, 0, 'already tracked: nothing is sent');
  assert.equal(page.msg.textContent, 'Flug wird bereits verfolgt', 'already there text');
}
{
  // Spaces and dashes do not matter: "KL 1234" is KL1234, "t-aaaa" is the registration T-AAAA.
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]); const page = mount(F, hass);
  type(page, 'KL 1234'); click(page.add);
  assert.equal(page.msg.textContent, 'Flug wird bereits verfolgt', 'a space does not hide a tracked flight');
  type(page, 't aaaa'); click(page.add);
  assert.equal(page.msg.textContent, 'Flug wird bereits verfolgt', 'the registration without its dash');
  assert.equal(hass.calls.length, 0);
}
{
  const F = runtime(); const hass = house([flight('b', { flight_number: 'KL1', aircraft_registration: 'TAAAA' })]); const page = mount(F, hass);
  type(page, 'T-AAAA'); click(page.add);
  assert.equal(page.msg.textContent, 'Flug wird bereits verfolgt', 'a dash does not hide a tracked flight');
  assert.equal(hass.calls.length, 0);
}
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, ' KL1234 '); click(page.add);
  assert.deepEqual(plain(hass.calls), [{ domain: 'text', service: 'set_value', data: { value: 'KL1234' }, target: { entity_id: ADD } }],
    'one call: set_value on the Add to track entity');
  assert.equal(page.msg.textContent, 'Wird hinzugefügt …', 'while waiting');
  assert.equal(page.add.attrs['aria-disabled'], 'true', 'the button is disabled while waiting');
  assert.ok(/aria-disabled="true"\]/.test(form(F, hass)) && /\[data-flights-add\][^{]*aria-disabled[^{]*\{[^}]*opacity|\[data-flights-add\][^{]*aria-disabled[^{]*\{[^}]*color/.test(form(F, hass)),
    'the busy button looks grey (a style for the disabled state)');
  hass.set([flight('new', { flight_number: 'KL1234' })]);
  assert.ok(text(list(F, hass)).includes('KL1234'), 'the flight is listed');
  assert.equal(page.msg.textContent, 'Flug wird verfolgt', 'confirmed by the tracked list (the next redraw)');
  assert.equal(page.input.value, '', 'the field is cleared on success');
  assert.equal(page.add.attrs['aria-disabled'], 'false', 'the button is enabled again');
  assert.equal(plain(F.manageTile(hass)).state, '1 verfolgter Flug', 'the count follows');
}
{
  // A second send while one is pending sends nothing; also Enter held down and Space.
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  hass.answer = () => new Promise(() => {});
  type(page, 'KL1234'); click(page.add);
  click(page.add);
  key('Enter', page.input);
  key(' ', page.add);
  assert.equal(hass.calls.length, 1, 'one call while pending');
}
{
  // Enter in the field sends, Space on the button sends; a key held down (repeat) and composing do nothing.
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, 'KL1234');
  key('Enter', page.input, { repeat: true });
  key('Enter', page.input, { isComposing: true });
  assert.equal(hass.calls.length, 0, 'repeat and composing send nothing');
  key('Enter', page.input);
  assert.equal(hass.calls.length, 1, 'Enter in the field sends the draft');
  assert.equal(hass.calls[0].data.value, 'KL1234');
}
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, 'KL1234');
  key(' ', page.add);
  assert.equal(hass.calls.length, 1, 'Space on the button sends the draft');
}
{
  // The wait: the list never shows the flight within 30 s.
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, 'KL1234'); click(page.add);
  fire(30000);
  assert.equal(page.msg.textContent, 'Hinzufügen nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.', 'no confirmation within the wait');
  assert.equal(page.input.value, 'KL1234', 'the draft stays');
  assert.equal(page.add.attrs['aria-disabled'], 'false');
}
{
  // The attempt is settled against the list as it was when sent: an outside change does not confirm it.
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1', callsign: 'OLD1' })]); const page = mount(F, hass);
  type(page, 'NEW1'); click(page.add);
  hass.set([flight('a', { flight_number: 'KL1', callsign: 'NEW1' })]);
  list(F, hass);
  assert.equal(page.msg.textContent, 'Wird hinzugefügt …', 'a flight that was listed before the send does not confirm it');
  hass.set([flight('a', { flight_number: 'KL1', callsign: 'NEW1' }), flight('z', { flight_number: 'KL2' })]);
  list(F, hass);
  assert.equal(page.msg.textContent, 'Wird hinzugefügt …', 'an unrelated new flight does not confirm it');
  hass.set([flight('a', { flight_number: 'KL1', callsign: 'NEW1' }), flight('n', { flight_number: 'NEW1' })]);
  list(F, hass);
  assert.equal(page.msg.textContent, 'Flug wird verfolgt', 'a new flight with the typed identifier confirms it');
}
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  hass.answer = () => Promise.reject({ code: 'unauthorized', message: 'Unauthorized' });
  type(page, 'KL1234'); click(page.add);
  await flush();
  assert.equal(page.msg.textContent, 'Keine Berechtigung, den Flug hinzuzufügen. Bitte einen Administrator, dir die Berechtigung zu geben.', 'no permission text');
}
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  hass.answer = () => Promise.reject(new Error('timeout'));
  type(page, 'KL1234'); click(page.add);
  await flush();
  assert.equal(page.msg.textContent, 'Hinzufügen fehlgeschlagen. Prüfe die Flugkennung und die Verbindung zu FlightRadar24, dann versuche es erneut.', 'failed text');
}

// ── Stop: the shared question first (never the module's own two taps), then one call, confirmed by the list ──
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' }), flight('b', { flight_number: 'KL1235' })]);
  const page = mount(F, hass);
  click(page.stop(page.ids()[0]));
  assert.equal(hass.calls.length, 0, 'the tap sends nothing');
  assert.equal(asks.length, 1, 'the tap asks through the core');
  assert.deepEqual(plain(asks[0].w), { title: 'Verfolgung beenden', text: CONFIRM, yes: 'Verfolgung beenden', withPopup: true }, 'the confirmed question, word for word');
  hass.answer = () => Promise.resolve();
  asks[0].resolve(true);
  await flush();
  assert.deepEqual(plain(hass.calls), [{ domain: 'text', service: 'set_value', data: { value: 'KL1234' }, target: { entity_id: REMOVE } }],
    'yes: set_value on the Remove from track entity, by flight number');
  assert.equal(page.stopMsg.textContent, 'Verfolgung wird beendet …', 'while stopping');
  assert.ok(list(F, hass).includes('|busy'), 'the row of the flight shows the busy state (grey)');
  hass.set([flight('b', { flight_number: 'KL1235' })]);
  const html = list(F, hass);
  assert.equal(page.stopMsg.textContent, 'Verfolgung beendet', 'confirmed by the tracked list');
  assert.equal(html.includes('KL1234'), false, 'the stopped flight is gone from the list');
  assert.ok(!html.includes('|busy'), 'no busy row any more');
  assert.equal(page.msg.textContent, '', 'the add feedback is its own row: untouched');
}
{
  // No: nothing is sent, and the control can ask again.
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  const id = page.ids()[0];
  click(page.stop(id));
  asks[0].resolve(false);
  await flush();
  assert.equal(hass.calls.length, 0, 'no: nothing is sent');
  later(1000);
  click(page.stop(id));
  assert.equal(asks.length, 2, 'asks again after a no');
}
{
  // The question is asked once: a second tap while it is open, a double tap and a held Enter do not stack it.
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  const id = page.ids()[0];
  click(page.stop(id));
  later(1000);
  click(page.stop(id));
  key('Enter', page.stop(id));
  assert.equal(asks.length, 1, 'the open question is not asked twice');
}
{
  // The core's arm guard (400 ms between taps, shared with the rows' arming) holds: a tap right after another is dropped.
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  lastCtx._casoraUILastTap = lastCtx.__now - 100;
  click(page.stop(page.ids()[0]));
  assert.equal(asks.length, 0, 'a tap within 400 ms of another is dropped');
  later(500);
  click(page.stop(page.ids()[0]));
  assert.equal(asks.length, 1, 'after 400 ms it counts');
  assert.equal(lastCtx._casoraUILastTap, lastCtx.__now, 'the tap is recorded for the guard');
}
{
  // Keys: Enter and Space ask; a held key and composing do not.
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  const id = page.ids()[0];
  key('Enter', page.stop(id), { repeat: true });
  key(' ', page.stop(id), { isComposing: true });
  assert.equal(asks.length, 0, 'repeat and composing ask nothing');
  key(' ', page.stop(id));
  assert.equal(asks.length, 1, 'Space asks');
  asks[0].resolve(false); await flush(); later(1000);
  key('Enter', page.stop(id));
  assert.equal(asks.length, 2, 'Enter asks');
}
{
  // Without the core's question nothing is stopped; nor when the flight is gone while the question was open.
  const F = runtime({ ask: false }); const hass = house([flight('a')]); const page = mount(F, hass);
  click(page.stop(page.ids()[0]));
  await flush();
  assert.equal(hass.calls.length, 0, 'no question, no stop');
  const G = runtime(); const h2 = house([flight('a')]); const p2 = mount(G, h2);
  const id = p2.ids()[0];
  click(p2.stop(id));
  h2.set([]);
  asks[0].resolve(true);
  await flush();
  assert.equal(h2.calls.length, 0, 'the flight is gone: nothing is sent');
}
{
  // A second stop while one is pending is dropped; a pending stop shows busy.
  const F = runtime(); const hass = house([flight('a'), flight('b', { flight_number: 'KL9' })]); const page = mount(F, hass);
  hass.answer = () => new Promise(() => {});
  const [a, b] = page.ids();
  click(page.stop(a)); asks[0].resolve(true); await flush();
  later(1000);
  click(page.stop(b));
  assert.equal(asks.length, 1, 'no second question while a stop is pending');
  assert.equal(hass.calls.length, 1);
}
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]); const page = mount(F, hass);
  click(page.stop(page.ids()[0])); asks[0].resolve(true); await flush();
  fire(30000);
  assert.equal(page.stopMsg.textContent, 'Beenden nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.', 'stop not confirmed');
  assert.ok(!list(F, hass).includes('|busy'), 'not busy after the wait');
}
{
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  hass.answer = () => Promise.reject(new Error('boom'));
  click(page.stop(page.ids()[0])); asks[0].resolve(true); await flush();
  assert.equal(page.stopMsg.textContent, 'Beenden fehlgeschlagen. Prüfe die Verbindung zu FlightRadar24, dann versuche es erneut.', 'stop failed');
}
{
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  hass.answer = () => Promise.reject({ code: 'unauthorized' });
  click(page.stop(page.ids()[0])); asks[0].resolve(true); await flush();
  assert.equal(page.stopMsg.textContent, 'Keine Berechtigung, die Verfolgung zu beenden. Bitte einen Administrator, dir die Berechtigung zu geben.', 'stop denied');
}
{
  // The removal goes by callsign, or registration, when the flight has no number.
  const F = runtime(); const hass = house([flight('a', { flight_number: '', callsign: '' })]); const page = mount(F, hass);
  click(page.stop(page.ids()[0])); asks[0].resolve(true); await flush();
  assert.equal(hass.calls[0].data.value, 'T-AAAA', 'the registration when nothing else is there');
}

// ── Live: a change made elsewhere shows in the list without reopening ──
{
  const F = runtime(); const hass = house([flight('a', { flight_number: 'KL1234' })]);
  assert.ok(list(F, hass).includes('KL1234'));
  hass.set([flight('a', { flight_number: 'KL1234' }), flight('z', { flight_number: 'KL7777' })]);
  assert.ok(list(F, hass).includes('KL7777'), 'a flight added elsewhere shows');
  assert.equal(plain(F.manageTile(hass)).state, '2 verfolgte Flüge', 'and the count follows');
  assert.equal(hass.calls.length, 0, 'nothing was sent');
}

// ── A state change redraws only the flights cards ──
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, 'KL1234'); click(page.add);
  assert.ok(kicks.length > 0, 'a started add redraws the cards');
  assert.ok(kicks.every((k) => typeof k.filter === 'function'), 'every kick has a filter');
}

// ── Closed and opened again: the feedback and the draft are gone ──
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  hass.answer = () => Promise.reject(new Error('boom'));
  type(page, 'KL1234'); click(page.add);
  await flush();
  assert.ok(page.msg.textContent.startsWith('Hinzufügen fehlgeschlagen'));
  F.managePopup(hass);
  assert.equal(page.msg.textContent, '', 'the feedback is cleared when the popup opens');
  assert.equal(page.input.value, '', 'the field is cleared when the popup opens');
  click(page.add);
  assert.equal(page.msg.textContent, 'Bitte eine Flugkennung eingeben.', 'the draft is gone: the field reads empty');
  assert.equal(hass.calls.length, 1, 'nothing more was sent');
}


// ── The popup's two cards (the kit): the list follows the source, the form is never redrawn ──
{
  const F = runtime({ kit: true }); const hass = house([flight('a')]);
  const pop = F.managePopup(hass);
  const form0 = pop.fields.form.card, list0 = pop.fields.list.card;
  assert.deepEqual(plain(pop.top), ['form'], 'the form sits on top');
  assert.deepEqual(plain(list0.triggers_update), [SOURCE], 'the list card watches the source');
  assert.deepEqual(plain(form0.triggers_update), [], 'the form card watches nothing');
  // A kick (every minute, or after a started add) redraws the list card and never the form card.
  const page = mount(F, hass);
  type(page, 'KL1234'); click(page.add);
  const wants = kicks[kicks.length - 1].filter;
  assert.equal(wants({ _config: form0 }), false, 'a kick never redraws the form card');
  assert.equal(wants({ _config: list0 }), true, 'a kick redraws the list card');
  assert.equal(wants({ _config: { template: ['casora_flights'] } }), true, 'the Flights tile still redraws');
}
{
  // The source is not there when the popup opens: the list card watches it for when it appears.
  const F = runtime({ kit: true }); const hass = house([]);
  hass.states = {};
  const pop = F.managePopup(hass);
  assert.ok(plain(pop.fields.list.card.triggers_update).includes(SOURCE), 'the list watches the source once it appears');
}

// ── Input contrast (popup §12): placeholder and border, 16 px so iOS does not zoom ──
{
  const F = runtime(); const hass = house([]);
  const f = form(F, hass);
  assert.ok(f.includes('::placeholder'), 'the placeholder has its own rule');
  assert.ok(/inset 0 0 0 1px/.test(f), 'the field has a 1 px inset border');
  assert.ok(/font-size:16px/.test(f), 'the field is at least 16 px');
}
{
  const F = runtime(); const hass = house([flight('a')]);
  assert.ok(list(F, hass).includes('|tone:accent'), 'the stop word is in the accent colour');
}

// ── What is sent: the field's value without any space; the field's current text, not an older draft ──
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, ' KL 12 34 '); click(page.add);
  assert.equal(hass.calls[0].data.value, 'KL1234', 'inner spaces are dropped');
}
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, 'T-AAAB'); click(page.add);
  assert.equal(hass.calls[0].data.value, 'T-AAAB', 'dashes stay');
}
{
  // The field changed without an input event (autofill, paste by the keyboard): its current value counts.
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  page.input.value = 'KL77';
  click(page.add);
  assert.equal(hass.calls[0].data.value, 'KL77', 'the current value of the field is sent');
}
{
  // Text typed after the send stays when the add is confirmed; the sent text is cleared.
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  type(page, 'KL1234'); click(page.add);
  page.input.value = 'KL9';
  hass.set([flight('n', { flight_number: 'KL1234' })]);
  list(F, hass);
  assert.equal(page.msg.textContent, 'Flug wird verfolgt');
  assert.equal(page.input.value, 'KL9', 'newer text is not cleared');
  const G = runtime(); const h2 = house([]); const p2 = mount(G, h2);
  type(p2, 'KL1234'); click(p2.add);
  h2.set([flight('n', { flight_number: 'KL1234' })]);
  list(G, h2);
  assert.equal(p2.input.value, '', 'the sent text is cleared');
}

// ── One install: a second evaluation of the module adds no listeners ──
{
  const F = runtime();
  vm.runInContext(SRC, lastCtx);
  assert.equal(listeners.click.length, 1, 'one click listener after two evaluations');
  assert.equal(listeners.keydown.length, 1, 'one keydown listener');
  assert.equal(lastCtx._casoraFlights, F, 'the first module stays');
}

// ── Missing entities and a throwing call: the failed text, nothing stuck ──
{
  const F = runtime(); const hass = house([]); const page = mount(F, hass);
  delete hass.entities[ADD]; delete hass.states[ADD];
  type(page, 'KL1234'); click(page.add);
  assert.equal(page.msg.textContent, 'Hinzufügen fehlgeschlagen. Prüfe die Flugkennung und die Verbindung zu FlightRadar24, dann versuche es erneut.', 'no add entity');
  assert.equal(hass.calls.length, 0);
  assert.equal(page.add.attrs['aria-disabled'], 'false');
}
{
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  delete hass.entities[REMOVE]; delete hass.states[REMOVE];
  click(page.stop(page.ids()[0])); asks[0].resolve(true); await flush();
  assert.equal(page.stopMsg.textContent, 'Beenden fehlgeschlagen. Prüfe die Verbindung zu FlightRadar24, dann versuche es erneut.', 'no remove entity');
  assert.equal(hass.calls.length, 0);
  assert.ok(!list(F, hass).includes('|busy'));
}
{
  const F = runtime(); const hass = house([flight('a')]); const page = mount(F, hass);
  hass.callService = () => { throw new Error('sync'); };
  type(page, 'KL5'); click(page.add);
  await flush();
  assert.ok(page.msg.textContent.startsWith('Hinzufügen fehlgeschlagen'), 'a synchronous throw while adding');
  click(page.stop(page.ids()[0])); asks[0].resolve(true); await flush();
  assert.ok(page.stopMsg.textContent.startsWith('Beenden fehlgeschlagen'), 'a synchronous throw while stopping');
}

// ── Narrow popups: the route drops the city names first, the IATA codes stay ──
{
  const F = runtime(); const hass = house([flight('a')]);
  lastCtx.matchMedia = (q) => ({ matches: /max-width:\s*600px/.test(q) });
  assert.ok(text(list(F, hass)).includes('AMS → LIS') && !list(F, hass).includes('Amsterdam'), 'narrow: IATA only');
  lastCtx.matchMedia = () => ({ matches: false });
  assert.ok(list(F, hass).includes('Amsterdam AMS → Lisbon LIS'), 'wide: city and code');
}

// ── The empty feedback rows take no height ──
{
  const F = runtime(); const hass = house([]);
  const f = form(F, hass);
  assert.ok(!/min-height:20px/.test(f), 'the feedback rows have no minimum height');
  assert.ok(/data-flights-msg[^>]*>/.test(f) && /:empty\s*\{[^}]*display:none/.test(f), 'an empty feedback row is not shown');
}

console.log('flights_manage: ok');
