// Flights tile in the Studio preview (casora-panel-types.js casoraTileState): the tile has no entity of its own, and
// with no flight in the air the preview still shows its state text, as the Studio shows every tile. Synthetic
// FlightRadar24 source and hass only.
//   node dev/unit/flights_studio.mjs
// @deckt: custom_components/casora/panel/casora-panel-types.js#casoraTileState,OWN_DATA, dashboards/casora/button_card_templates.json#casora_flights
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
globalThis.window = globalThis;
const typesSrc = read('custom_components/casora/panel/casora-panel-types.js');
new Function(typesSrc.replace(/import\.meta\.url/g, '"http://x/casora-panel.js?v=0"'))();
globalThis.fetch = () => Promise.reject(new Error('offline'));
new Function(read('custom_components/casora/scripts/local/00-finder.js'))();
new Function(read('custom_components/casora/scripts/local/53-flights.js'))();
assert.ok(window._casoraFlights, 'the flights module loads');
globalThis.DOMParser = class { parseFromString(t) { return { body: { textContent: String(t).replace(/<[^>]*>/g, ''), querySelectorAll: () => [] } }; } };
const templates = JSON.parse(read('dashboards/casora/button_card_templates.json'));

const SOURCE = 'sensor.flight_tracker_one_additional_tracked';
const hass = {
  entities: { [SOURCE]: { entity_id: SOURCE, platform: 'flightradar24', translation_key: 'additional_tracked', device_id: 'd1' } },
  states: { [SOURCE]: { entity_id: SOURCE, state: '0', attributes: { flights: [] } } },
  connection: {},
};
const tile = { type: 'custom:button-card', template: 'casora_flights', entity: '' };

// ── Studio preview, no flight in the air: the state text, not null ──
{
  const txt = window.casoraTileState(tile, null, hass, templates);
  assert.equal(txt, 'Kein Flug in der Luft', 'the preview shows the state text with no flight in the air');
}

// ── Registrations the Studio needs: the icon name is known, the tile is house-wide ──
assert.ok(window.CASORA_EXTRA_ICONS && window.CASORA_EXTRA_ICONS.flights, 'the flights icon is in CASORA_EXTRA_ICONS');
const panelSrc = read('custom_components/casora/panel/casora-panel.js');
const wide = panelSrc.slice(panelSrc.indexOf('const HOUSE_WIDE_TILES = new Set(['), panelSrc.indexOf('const HOUSE_WIDE_TILES = new Set([') + 400);
assert.ok(wide.slice(0, wide.indexOf(']);')).includes('"casora_flights"'), 'casora_flights is a house-wide tile');
assert.equal(window.CASORA_TILE_TYPES.find((t) => t.id === 'casora_flights').color === undefined, false, 'the Studio type has its colour');

console.log('flights_studio: ok');
