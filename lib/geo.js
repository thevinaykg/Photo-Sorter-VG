"use strict";
// Offline place lookup: GPS -> nearest city + country, using a tiny bundled table (no network).
// The table is coarse: it names the nearest listed city, which may be a suburb or a neighbouring town.
let idx;
const countries = new Intl.DisplayNames(["en"], { type: "region" });
function build() { // GeoNames "cities1000" (every place with 1000+ people), bucketed into 1 degree cells
  const all = require("all-the-cities"), grid = new Map();
  for (const c of all) {
    if (c.featureCode === "PPLX") continue; // neighbourhoods and city sections: "East Village" is less useful than "New York City"
    const lon = c.loc.coordinates[0], lat = c.loc.coordinates[1], k = Math.floor(lat) * 1000 + Math.floor(lon);
    (grid.get(k) || grid.set(k, []).get(k)).push([lat, lon, c.name + (c.country === "US" && /^[A-Z]{2}$/.test(c.adminCode) ? ", " + c.adminCode : ""), c.country, Math.log10(c.population + 10)]);
  }
  return grid;
}
const rad = Math.PI / 180;
function nearest(lat, lon) {
  idx ||= build();
  let best = null, bs = 1e9;
  const la = Math.floor(lat), lo = Math.floor(lon), reach = Math.abs(lat) > 60 ? 3 : 1; // wider search near the poles where degrees of longitude are short
  for (let dy = -1; dy <= 1; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const arr = idx.get((la + dy) * 1000 + (((lo + dx + 180) % 360) - 180));
    if (!arr) continue;
    for (const c of arr) {
      const x = (c[1] - lon) * Math.cos(lat * rad), y = c[0] - lat, km = Math.hypot(x, y) * 111.2;
      if (km > 80) continue;
      const sc = (km + 0.3) / c[4]; // closer wins, but a real city beats a hamlet that is only slightly nearer
      if (sc < bs) { bs = sc; best = c; }
    }
  }
  return best && { cityName: best[2], countryName: (() => { try { return countries.of(best[3]) || best[3]; } catch { return best[3]; } })() };
}
async function load() { return { getNearestCity: nearest }; }

/** Adds `city`, `country`, `placeFrom` ("gps" | "nearby") to items that have lat/lon or sit near one in time. */
async function resolvePlaces(items, { nearbyMs = 3 * 3600e3 } = {}) {
  const g = await load();
  const cache = new Map();
  const look = (lat, lon) => {
    const k = lat.toFixed(2) + "," + lon.toFixed(2); // ~1 km cells, many photos share one
    if (!cache.has(k)) { let r = null; try { r = g.getNearestCity(lat, lon) || null; } catch {} cache.set(k, r); }
    return cache.get(k);
  };
  const withGps = [];
  for (const it of items) {
    if (typeof it.lat === "number" && typeof it.lon === "number" && Math.abs(it.lat) <= 90 && Math.abs(it.lon) <= 180 && (it.lat || it.lon)) {
      const r = look(it.lat, it.lon);
      if (r) { it.city = r.cityName; it.country = r.countryName; it.placeFrom = "gps"; withGps.push(it); }
    }
  }
  // Photos without GPS (screenshots excluded by having no EXIF date) borrow the place of the closest-in-time GPS photo.
  withGps.sort((a, b) => a.date - b.date);
  let guessed = 0;
  if (withGps.length) for (const it of items) {
    if (it.placeFrom) continue;
    let lo = 0, hi = withGps.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (withGps[m].date < it.date) lo = m + 1; else hi = m; }
    const cand = [withGps[lo], withGps[lo - 1]].filter(Boolean).sort((a, b) => Math.abs(a.date - it.date) - Math.abs(b.date - it.date))[0];
    if (cand && it.exif && Math.abs(cand.date - it.date) <= nearbyMs) { it.city = cand.city; it.country = cand.country; it.placeFrom = "nearby"; guessed++; }
  }
  return { withGps: withGps.length, guessed, none: items.length - withGps.length - guessed };
}
module.exports = { resolvePlaces };
