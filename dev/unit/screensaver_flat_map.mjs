// The Flights saver's flat map (Studio "Flights map" = Flat): a rounded rectangle on d3.geoNaturalEarth1 instead of the disc, drawn from
// the same files and layers (S.globeLayers) as the globe, all airports with their codes (no horizon), no graticule, no other file.
// Its box: "Flat 2: wide card", as high as the globe box. Its fit: centred on the route middle, the drawn route reaches about 80% of the
// way to the box edge on its limiting side, the box at least 460 km wide at the centre's latitude.
//   node dev/unit/screensaver_flat_map.mjs
// @deckt: custom_components/casora/scripts/local/46-screensaver.js#MAP_SIZE,mapKind,flatBox,flatFit,flatProjection,fitOf,withFit,globeSvg,globeLayers,globeAirports,globePlane,DRAW,CSS
import assert from 'node:assert/strict';
import { page, globeFiles, settle, SRC } from './lib/globe_page.mjs';

const AMS = [52.3, 4.8], LHR = [51.47, -0.45], SIN = [1.36, 103.99];
const flight = (a, b, cur) => ({ latitude: cur[0], longitude: cur[1], airport_origin_latitude: a[0], airport_origin_longitude: a[1],
  airport_destination_latitude: b[0], airport_destination_longitude: b[1], airport_origin_code_iata: 'AMS', airport_destination_code_iata: 'SIN', coordinates: [a, cur] });
const show = async (fl, vars, size) => {
  const R = page(globeFiles());
  Object.assign(R.flight, fl);
  R.vars = vars || { casora_flights_map: 'flat' };
  if (size) { R.host.clientWidth = size[0]; R.host.clientHeight = size[1]; }
  R.start(); await settle(); R.api.update(); await settle(); R.api.update();
  return R;
};
const LONG = flight(AMS, SIN, [40, 40]), SHORT = flight(AMS, LHR, [52, 2]);

// The setting: only "flat" draws the flat map; empty, globe and anything else the globe.
for (const v of [undefined, '', 'globe', 'junk']) {
  const R = await show(LONG, v === undefined ? {} : { casora_flights_map: v });
  assert.match(R.host.innerHTML, /<svg class="cs-gl-svg"/, 'saved ' + JSON.stringify(v) + ': the globe');
  assert.ok(!/cs-gl-flat/.test(R.host.innerHTML), 'no flat map for ' + JSON.stringify(v));
}
{
  const R = await show(LONG), html = R.host.innerHTML;
  assert.match(html, /<svg class="cs-gl-svg cs-gl-flat"/, 'flat: the flat map');
  assert.ok(!/<circle class="cs-gl-sea"/.test(html) && /<rect class="cs-gl-sea"/.test(html), 'a rectangle of sea, not a disc');
  assert.match(html, /<path class="cs-gl-land" d="M/, 'land');
  assert.match(html, /<path class="cs-gl-border" fill="none" d="M/, 'country borders');
  assert.ok(!/graticule|cs-gl-grat/.test(html), 'no graticule');
  // The same layers as the globe, from S.globeLayers: route, trail, airports with codes, the aircraft.
  for (const c of ['cs-gl-route', 'cs-gl-trail', 'cs-gl-plane']) assert.ok(html.includes(c), c);
  assert.equal((html.match(/class="cs-gl-ap"/g) || []).length, 2, 'both airports');
  assert.ok(html.includes('data-no-i18n>AMS<') && html.includes('data-no-i18n>SIN<'), 'airport codes next to the dots');
  // Nothing but the globe's own files: no HA map, no tile, no other request.
  assert.ok(!/casora-flight-map/.test(html));
  assert.deepEqual(R.box.requests.filter((u) => !/casora_assets\/globe\//.test(u)), [], 'no request outside the globe files');
}

// The saved setting reaches the saver: S.vars reads casora_flights_map from the dashboard's variables (the tablet's saver has no other way).
{
  const R = page(globeFiles());
  const cfg = { views: [{ path: 'home', cards: [{ variables: { casora_screensaver: '5', casora_flights_map: 'flat' } }] }] };
  assert.equal(R.S.vars(cfg).casora_flights_map, 'flat', 'the saved flat reaches the saver');
  assert.equal(R.S.vars({ views: [{ cards: [{ variables: {} }] }] }).casora_flights_map, undefined, 'nothing saved: nothing');
}

// Every airport shows (no horizon): a route round the world's far side has both its ends in the picture or drawn off it, never dropped as
// "behind the horizon"; here the close ones: AMS-SIN in a 4:3 box still marks both.
{
  const R = await show(LONG, undefined, [1024, 768]);
  assert.equal((R.host.innerHTML.match(/class="cs-gl-ap"/g) || []).length, 2, 'both airports in a 4:3 box');
}

// The box per screen shape, in units of 820 (the screen's short side).
{
  const R = page(globeFiles()), box = R.S.flatBox;
  const at = (w, h) => { const b = box(w / h); return [b.w, b.h]; };
  assert.deepEqual(at(1920, 1080), [762, 615], 'desktop 16:9');
  assert.deepEqual(at(1280, 800), [616, 615], '16:10 tablet and 1280x800');
  assert.deepEqual(at(1024, 768), [411, 400], '4:3 tablet');
  assert.deepEqual(at(768, 1024), [676, 473], 'portrait tablet');
  assert.deepEqual(at(390, 844), [697, 488], 'phone');
  assert.deepEqual(at(800, 1280), [676, 473], 'portrait 5:8');
}

// One table of sizes: the stylesheet's globe boxes are the flat box's heights and widths (portrait: the same width), never a second list.
{
  const R = page(globeFiles()), css = R.S.CSS, unit = (n) => (n / 8.2).toFixed(3) + 'cqmin';
  const at = (w, h) => R.S.flatBox(w / h);
  assert.ok(css.includes('.cs-fl-live{width:' + unit(at(1920, 1080).h) + ';'), 'wide: the CSS box is the flat box height');
  assert.ok(css.includes('.cs-fl-live{width:' + unit(at(1024, 768).h) + ';'), '4:3: the CSS box is the flat box height');
  assert.ok(css.includes('.cs-fl-live{width:' + unit(at(768, 1024).w) + ';'), 'portrait: the CSS box is the flat box width');
  assert.ok(css.includes('.cs-fl-live{width:' + unit(at(390, 844).w) + ';'), 'phone: the CSS box is the flat box width');
}

// The fit: centred on the route middle, the drawn route 80% of the way to the box edge on its limiting side, at least 460 km wide.
{
  const R = await show(LONG), S = R.S, F = R.box._casoraFlights;
  const rad = Math.PI / 180, d3 = R.box.d3;
  for (const [what, [w, h]] of [['desktop', [1920, 1080]], ['16:10', [1280, 800]], ['4:3', [1024, 768]], ['portrait tablet', [768, 1024]], ['phone', [390, 844]]]) {
    const flat = S.mapKind({ casora_flights_map: 'flat' }, w / h), W = flat.size.width, H = flat.size.height;
    for (const [name, a, z] of [['AMS-SIN', AMS, SIN], ['AMS-LHR', AMS, LHR]]) {
      const v = { origin: a, destination: z, cur: [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2], trail: [] };
      const mv = S.fitOf(v, null, flat);
      const proj = flat.projection({ ...v, mapView: mv });
      // The centre of the view is the middle of the box.
      const c = proj([mv.center[1], mv.center[0]]);
      assert.ok(Math.hypot(c[0] - W / 2, c[1] - H / 2) < 1, what + ' ' + name + ': the view centre is the box centre');
      // The great circle's middle is the view centre.
      const mid = d3.geoInterpolate([a[1], a[0]], [z[1], z[0]])(0.5);
      assert.ok(Math.abs(mid[1] - mv.center[0]) < 0.01 && Math.abs(mid[0] - mv.center[1]) < 0.01, what + ' ' + name + ': the centre is the middle of the route');
      // The drawn route's reach on the limiting side.
      let reach = 0;
      for (const [la, lo] of F.greatCircle(a, z)) { const p = proj([lo, la]); reach = Math.max(reach, Math.abs(p[0] - W / 2) / (W / 2), Math.abs(p[1] - H / 2) / (H / 2)); }
      // The box's width in km across at the centre's latitude.
      const p0 = proj([mv.center[1], mv.center[0]]), p1 = proj([mv.center[1] + 0.1, mv.center[0]]);
      const km = W * 6371 * Math.cos(mv.center[0] * rad) * 0.1 * rad / Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      assert.ok(km >= 459.5, what + ' ' + name + ': at least 460 km wide (' + km.toFixed(0) + ')');
      assert.ok(Math.abs(km - mv.widthKm) / km < 0.01, what + ' ' + name + ': the view says how wide it is');
      if (name === 'AMS-SIN') assert.ok(reach > 0.77 && reach < 0.81, what + ' ' + name + ': fills about 80% (' + reach.toFixed(3) + ')');
      else assert.ok(reach > 0.7 && reach <= 0.81, what + ' ' + name + ': fills at most about 80% (' + reach.toFixed(3) + ')');
    }
  }
  // A very short route: the 460 km minimum holds.
  const v = { origin: [52, 4], destination: [52.2, 4.4], cur: [52.1, 4.2], trail: [] };
  const mv = S.fitOf(v, null, S.mapKind({ casora_flights_map: 'flat' }, 1.6));
  assert.ok(mv.widthKm >= 459.5, 'a short route: at least 460 km (' + mv.widthKm.toFixed(0) + ')');
}

// Over the date line the view's longitudes run on past 180 (SFO as 237.6): the fit still follows the route, not the whole world.
{
  const R = await show(LONG), S = R.S, flat = S.mapKind({ casora_flights_map: 'flat' }, 1.6);
  const v = { origin: [-33.9, 151.2], destination: [37.6, 237.6], cur: [-30, 170], trail: [] };
  const mv = S.fitOf(v, null, flat);
  assert.ok(mv.widthKm > 8000 && mv.widthKm < 16000, 'a Pacific route fits its own width (' + mv.widthKm.toFixed(0) + ' km)');
}

// The page: the box and the column come from the screen's shape (variables on the scene, read by the stylesheet).
{
  const R = await show(LONG, undefined, [1920, 1080]);
  assert.match(R.host.innerHTML, /<div class="cs-in cs-flat" style="--cs-fw:[\d.]+cqmin;--cs-fh:[\d.]+cqmin;--cs-fml:[\d.]+cqmin">/, 'the box size is on the scene');
  const css = R.S.CSS;
  assert.match(css, /\.cs-sv \.cs-gl-svg\.cs-gl-flat\{[^}]*border-radius/, 'the flat map has rounded corners');
  assert.match(css, /\.cs-flat \.cs-fl-live\{[^}]*width:var\(--cs-fw\)/, 'the flat box is as wide as its variable');
  const G = await show(LONG, {});
  assert.ok(!/cs-flat/.test(G.host.innerHTML), 'the globe has none of it');
}

// The box follows the screen: a resize (a turned tablet) redraws the flat map with the new shape at once, not at the next timer.
{
  const R = page(globeFiles());
  const on = {};
  R.box.addEventListener = (t, f) => { (on[t] = on[t] || []).push(f); };
  R.box.removeEventListener = (t, f) => { on[t] = (on[t] || []).filter((x) => x !== f); };
  R.box.setTimeout = (f) => { f(); return 1; }; // the quiet period of a resize burst passes at once
  Object.assign(R.flight, LONG);
  R.vars = { casora_flights_map: 'flat' };
  R.host.clientWidth = 1280; R.host.clientHeight = 800;
  R.start(); await settle(); R.api.update(); await settle();
  const fw = (html) => (html.match(/--cs-fw:([\d.]+cqmin)/) || [])[1];
  const unit = (n) => (n / 8.2).toFixed(3) + 'cqmin';
  assert.equal(fw(R.host.innerHTML), unit(616), 'landscape: the 16:10 box');
  assert.equal((on.resize || []).length, 1, 'the saver listens for a resize');
  R.host.clientWidth = 800; R.host.clientHeight = 1280; // turned, no reload and no timer
  on.resize.forEach((f) => f());
  assert.equal(fw(R.host.innerHTML), unit(676), 'portrait: the portrait box after the resize');
  assert.match(R.host.innerHTML, /viewBox="0 0 1429 1000"/, 'the picture is fitted to the portrait box too');
  R.api.destroy();
  assert.equal((on.resize || []).length, 0, 'destroy takes the listener away');
}
console.log('screensaver_flat_map: ok');
