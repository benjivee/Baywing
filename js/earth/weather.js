// Live weather from Open-Meteo: free for non-commercial use, no key, CC BY 4.0. It is only asked when live weather is chosen,
// at the start and every 140 km. Without an answer the flight keeps the weather that was picked in the menu.
import { ownWeather } from '../conditions.js';
import { RAD } from './geo.js';
const URL_ = 'https://api.open-meteo.com/v1/forecast', clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const NAME = [[0, 'Clear sky'], [1, 'Mainly clear'], [2, 'Partly cloudy'], [3, 'Overcast'], [48, 'Fog'], [57, 'Drizzle'], [67, 'Rain'], [77, 'Snow'], [82, 'Rain showers'], [86, 'Snow showers'], [99, 'Thunderstorm']];
export function fromMeteo(c) {
  const T = c.temperature_2m ?? 15, dew = c.dew_point_2m ?? T - 8, code = c.weather_code ?? 0, low = (c.cloud_cover_low ?? c.cloud_cover ?? 30) / 100, mid = (c.cloud_cover_mid ?? 0) / 100, high = (c.cloud_cover_high ?? 0) / 100, wind = c.wind_speed_10m ?? 4, gust = Math.max(wind, c.wind_gusts_10m ?? wind), rain = (c.rain ?? 0) + (c.showers ?? 0), snow = c.snowfall ?? 0, elev = c.elevation || 0;
  const T0 = T + elev * .0065, base = clamp(125 * Math.max(1, T - dew), 200, 3000), vis = clamp((c.visibility ?? 40000) / 1000 * 1.6, 1, 150), w = ownWeather({ wind: clamp(wind, 0, 25), dir: c.wind_direction_10m ?? 270, turb: clamp((gust - wind) * 6 + wind * 1.5, 0, 100), cov: clamp(Math.max(low, mid * .8) * 100, 0, 100), base, vis, rain: clamp(Math.sqrt(rain / 4) * 100, rain > 0 ? 10 : 0, 100), snow: clamp(Math.sqrt(snow / 1.5) * 100, snow > 0 ? 15 : 0, 100), temp: clamp(T0, -40, 45) });
  w.cirrus = clamp(high * .9, .05, 1); w.alto = clamp(mid * .8, 0, .8); w.snow = Math.max(w.snow, clamp((c.snow_depth ?? 0) / .12, 0, 1)); w.gust = clamp((gust - wind) / Math.max(3, wind) * .6, 0, .45); if (code >= 95) { w.bolt = 1; w.top = Math.max(w.top, 8000); w.turb = Math.max(w.turb, 1.2); } if (code === 45 || code === 48) { w.fog = .004; w.fogH = 90; } w.name = `Live: ${NAME.find(n => code <= n[0])?.[1] || 'weather'}, ${Math.round(T)} °C`; w.live = true; if (c.pressure_msl > 850) w.qnh = c.pressure_msl; return w;
}
export async function liveWeather(lat, lon) {
  const q = new URLSearchParams({ latitude: (lat / RAD).toFixed(3), longitude: (lon / RAD).toFixed(3), wind_speed_unit: 'ms', current: 'temperature_2m,dew_point_2m,rain,showers,snowfall,snow_depth,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl' }), c = new AbortController(), t = setTimeout(() => c.abort(), 6500);
  try { const r = await fetch(`${URL_}?${q}`, { signal: c.signal }); if (!r.ok) throw new Error(`weather ${r.status}`); const j = await r.json(); return fromMeteo({ ...j.current, elevation: j.elevation }); } finally { clearTimeout(t); }
}
