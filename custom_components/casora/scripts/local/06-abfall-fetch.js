// ── Waste calendar fetch (moved out of the casora_trash template) ────────────
// The waste tile and popup need more dates than the sensors give, and the popup is built synchronously, so the
// calendar is read ahead: window._casoraTrashFetch(hass, calendarId) fills window._casoraTrashCal { id, ev } from the
// calendar store (00-finder.js), which keeps it live and tries a failed subscribe again.
(function () {
  if (window._casoraTrashFetch) return;
  window._casoraTrashFetch = (h, cal) => {
    if (!h || !h.connection) return;
    const s = new Date(window.casoraDayStart(Date.now(), h, 0)), e = new Date(window.casoraDayStart(Date.now(), h, 400));
    window.casoraCalendarEvents(h, cal, { s, e })
      .then((ev) => { window._casoraTrashCal = { id: cal, ev }; }, () => {});
  };
})();
