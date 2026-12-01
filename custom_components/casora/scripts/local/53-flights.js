// ── Flights (#683): the FlightRadar24 source and the tracked flights in the air ───────────────────
// One module for everything flights; other code sees window._casoraFlights only:
//   F.source(hass)            → entity_id of the tracked-flights sensor, or null
//   F.present(hass)           → FlightRadar24 is installed (any of its entities)
// The source is the sensor with the translation key additional_tracked on platform flightradar24. Never the
// "current in area" sensor; with several installs, the first by sorted entity ID. No setting.
(() => {
  const PLATFORM = 'flightradar24';
  const TRACKED_KEY = 'additional_tracked';

  const entries = (hass) => Object.values((hass && hass.entities) || {}).filter((e) => e && typeof e === 'object');

  // Registry entries only: no unique_id here (the frontend's registry has none), the translation key marks the sensor.
  const source = (hass) => {
    const ids = entries(hass)
      .filter((e) => e.platform === PLATFORM && e.translation_key === TRACKED_KEY
        && String(e.entity_id).indexOf('sensor.') === 0)
      .map((e) => e.entity_id)
      .sort();
    return ids.length ? ids[0] : null;
  };

  const present = (hass) => entries(hass).some((e) => e.platform === PLATFORM);

  window._casoraFlights = { source, present };
})();
