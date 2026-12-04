// Calendar rules shared by the Agenda tile, the greeting, the screensavers and the Studio's Agenda tile preview.
// Loaded before 06-kalender.js on the dashboard. The Studio's Agenda tile preview loads only this file,
// so the Studio gets no calendar module (event cache, popup) from it.
(function () {
  if (window.casoraCalendarAllows) return;
  // Timed first (Studio switch in calendar_options, off by default): the Agenda tile ranks a timed event above an all-day one.
  window.casoraCalendarTimedFirst = function (settings) {
    var saved = settings || (window.casoraSettings ? window.casoraSettings() : (window.CASORA_SETTINGS || {}));
    return !!(saved && saved.calendar_options && saved.calendar_options.timed_first === true);
  };
  // The calendar popup keeps every event. settings: the object to read the words from (the Studio passes
  // its settings draft); omitted, the saved settings. An entry hides a title when the entry's words appear in the
  // title as whole words, together and in the same order. A word is a run of Unicode letters, combining marks or digits
  // (JavaScript's \b knows only a-z); everything else is a word break. Text is normalized to NFC first, so ü and
  // u + combining diaeresis are the same word. Case is ignored; no plurals. Without a recorded decision only the title and the entries decide.
  // attrs: the calendar state's attributes (or, from the screensaver, { casora_filter_match } for the event). uid:
  // undefined for the state's own message; for an API event its uid, or null when it has none (then the decision is
  // the message one, which the screensaver hands over only for the event that is the state's current message).
  // A recorded decision (casora_filter_match, from the mock's replay) decides for an entry the export knew
  // (meta.entries), and only while the title is still the one recorded; any other entry uses the word rule.
  // A decision without a title (the older replay format) decides for every entry it names.
  var words = function (text) { return String(text || '').normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []; };
  var hasPhrase = function (title, entry) {
    for (var i = 0; i + entry.length <= title.length; i++) {
      var j = 0;
      while (j < entry.length && title[i + j] === entry[j]) j++;
      if (j === entry.length) return true;
    }
    return false;
  };
  // The entries (word lists) that hold at least one word; the Studio uses the count for its "filter on" summary.
  // saver (screensavers only): the Screensaver filter's words (calendar_filter_screensaver) count too.
  window.casoraCalendarFilterEntries = function (settings, saver) {
    var saved = settings || (window.casoraSettings ? window.casoraSettings() : (window.CASORA_SETTINGS || {}));
    var text = String((saved && saved.calendar_filter) || '');
    if (saver) text += ',' + String((saved && saved.calendar_filter_screensaver) || '');
    return text.split(',').map(words).filter(function (e) { return e.length; });
  };
  // saver (5th argument, screensavers only): the Screensaver filter's words hide a title on top of the rule above.
  // They use the plain word rule only; a recorded decision never speaks for them (it is not about these words).
  window.casoraCalendarAllows = function (title, settings, attrs, uid, saver) {
    var meta = attrs && attrs.casora_filter_match;
    // A uid with its own decision takes that one; otherwise the state's message decision (the screensaver hands
    // it over only for the event that is the state's current message). An event decision needs its title.
    var byEvent = !!(uid && meta && meta.events && meta.events[uid]);
    var decision = meta && (byEvent ? meta.events[uid] : meta.message);
    if (decision && (byEvent ? decision.title !== title : decision.title != null && decision.title !== title)) decision = null;
    if (decision && !Array.isArray(decision.matches)) decision = null;
    var known = decision && Array.isArray(meta.entries) ? meta.entries.map(function (e) { return String(e).trim().toLowerCase(); }) : null;
    var named = decision ? decision.matches.map(function (m) { return String(m).trim().toLowerCase(); }) : [];
    var text = words(title);
    var saved = settings || (window.casoraSettings ? window.casoraSettings() : (window.CASORA_SETTINGS || {}));
    var hidden = String((saved && saved.calendar_filter) || '').split(',').some(function (raw) {
      var entry = raw.trim().toLowerCase();
      if (!entry) return false;
      // The decision speaks for the entries the export knew (meta.entries), or without that list only for the entries it names.
      if (decision && (known ? known.indexOf(entry) !== -1 : named.indexOf(entry) !== -1)) return named.indexOf(entry) !== -1;
      var wanted = words(raw);
      return wanted.length > 0 && hasPhrase(text, wanted);
    });
    if (hidden) return false;
    if (!saver) return true;
    return !String((saved && saved.calendar_filter_screensaver) || '').split(',').some(function (raw) {
      var wanted = words(raw);
      return wanted.length > 0 && hasPhrase(text, wanted);
    });
  };
  // The calendar state's exported decision for one event (its casora_filter_match), or null. The screensaver and
  // the Agenda tile's pick (06-kalender.js) use it; the event's uid decides, the message only for the current event.
  window.casoraFilterAttrsForEvent = function (hass, event) {
    var state = event && event.cal && hass && hass.states && hass.states[event.cal];
    var attrs = state && state.attributes;
    if (!attrs || !attrs.casora_filter_match) return null;
    // An exported event is identified by its uid: its own decision applies, whatever the state shows now.
    var own = event.uid && attrs.casora_filter_match.events;
    if (own && own[event.uid]) return { casora_filter_match: attrs.casora_filter_match };
    // Otherwise only the state's current message can take the recorded message decision, at the same time.
    if (String(attrs.message || '') !== String(event.title || '')) return null;
    var stamp = function (value) { return value == null ? NaN : Date.parse(String(value).replace(' ', 'T')); };
    if (stamp(attrs.start_time) !== Number(event.start)) return null;
    if (typeof attrs.all_day === 'boolean' && attrs.all_day !== !!event.allDay) return null;
    var stateEnd = stamp(attrs.end_time);
    if (isFinite(stateEnd) && event.end != null && isFinite(Number(event.end)) && stateEnd !== Number(event.end)) return null;
    return { casora_filter_match: attrs.casora_filter_match };
  };
  // The one ranking of the Agenda tile's candidates, used by K.next (tile) and casoraCalendarNext (Studio preview).
  // events: [{ name, start (Date), end, allDay, on, cal }], already filtered. Off (Upstream's rule): a running event
  // wins, then the earliest start. timedFirst (the Studio switch): running timed, then a timed event later today,
  // then running all-day, then the rest; each group by the earliest start. A tie keeps the event listed first.
  window.casoraCalendarBest = function (events, now, timedFirst) {
    var sameDay = function (a, b) {
      return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    };
    var rank = function (ev) {
      if (!timedFirst) return ev.on ? 0 : 1;
      if (!ev.allDay && ev.on) return 0;
      if (!ev.allDay && ev.start > now && sameDay(ev.start, now)) return 1;
      if (ev.allDay && ev.on) return 2;
      return 3;
    };
    var best = null;
    (events || []).forEach(function (ev) {
      if (!best) { best = ev; return; }
      var r = rank(ev), rb = rank(best);
      if (r < rb || (r === rb && ev.start < best.start)) best = ev;
    });
    return best;
  };
  // The Agenda tile's pick (Upstream's rule): one event per calendar from the calendar states (message,
  // start_time, all_day). The order is casoraCalendarBest's. cals: [{ entity, tile }] (tile false is
  // left out); allows(title) skips filtered titles, so a filtered state event leaves its calendar out.
  // timedFirst (optional): the Timed first order; omitted, Upstream's order.
  window.casoraCalendarNext = function (states, cals, now, allows, timedFirst) {
    var events = [];
    (cals || []).forEach(function (c) {
      if (c.tile === false) return;
      var s = states[c.entity], a = s && s.attributes;
      if (!a || !a.message || !a.start_time) return;
      if (allows && !allows(a.message, a)) return;
      var st = new Date(String(a.start_time).replace(' ', 'T')), en = new Date(String(a.end_time || a.start_time).replace(' ', 'T'));
      if (isNaN(st)) return;
      var ev = { name: a.message, start: st, end: en, allDay: !!a.all_day, on: s.state === 'on', cal: c };
      if (!ev.on && en < now) return;
      events.push(ev);
    });
    return window.casoraCalendarBest(events, now, timedFirst);
  };
})();
