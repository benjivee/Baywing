// Source of vendor/geomagnetism/geomagnetism.js: the World Magnetic Model 2025 with the "geomagnetism" package (Apache-2.0).
// npx esbuild tools/earth/magnetic.js --bundle --format=esm --minify --outfile=vendor/geomagnetism/geomagnetism.js
import Model from 'geomagnetism/lib/model.js';
import data from 'geomagnetism/data/wmm-2025.json';
let m = null, when = 0;
// Declination in degrees, east positive. lat and lon in degrees, km above the ground
export function declination(lat, lon, km = 0, date = new Date()) { const t = Math.min(Date.UTC(2029, 10, 1), Math.max(Date.UTC(2024, 11, 1), date.getTime())); if (!m || Math.abs(t - when) > 3e9) { m = new Model(data).getTimedModel(new Date(t)); when = t; } return m.point([lat, lon, km]).decl; }
