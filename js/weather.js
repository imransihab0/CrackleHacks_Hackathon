/* Leaflight — real weather from Open-Meteo (free, no API key), with an offline fallback. */
(function () {
  const DAILY = 'temperature_2m_max,temperature_2m_min,precipitation_sum,shortwave_radiation_sum,et0_fao_evapotranspiration';

  const iso = d => d.toISOString().slice(0, 10);

  /* Growing windows. Seasonal windows use the most recent complete period. */
  function windowRange(key) {
    const today = new Date();
    if (key === 'recent') return null;
    const startMonth = { mar: 2, jun: 5, sep: 8 }[key];
    let year = today.getUTCFullYear();
    let start = new Date(Date.UTC(year, startMonth, 1));
    let end = new Date(start.getTime() + 89 * 86400000);
    if (end.getTime() > today.getTime() - 6 * 86400000) {
      year -= 1;
      start = new Date(Date.UTC(year, startMonth, 1));
      end = new Date(start.getTime() + 89 * 86400000);
    }
    return { start: iso(start), end: iso(end) };
  }

  const WINDOWS = {
    recent: 'Last 90 days',
    mar: 'Mar – May',
    jun: 'Jun – Aug',
    sep: 'Sep – Nov'
  };

  async function geocode(q) {
    const url = `https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(q)}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('geocoding failed');
    const j = await r.json();
    return (j.results || []).map(p => ({
      name: p.name, country: p.country || '', admin: p.admin1 || '',
      lat: p.latitude, lon: p.longitude
    }));
  }

  async function reverseName(lat, lon) {
    // Open-Meteo has no reverse geocoder; label with coordinates.
    return `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
  }

  function parse(j) {
    const d = j.daily;
    const out = [];
    let last = null;
    for (let i = 0; i < d.time.length; i++) {
      const row = {
        date: d.time[i],
        tmax: d.temperature_2m_max[i],
        tmin: d.temperature_2m_min[i],
        rain: d.precipitation_sum[i],
        sw: d.shortwave_radiation_sum[i],
        et0: d.et0_fao_evapotranspiration[i]
      };
      // Fill gaps (very recent archive days can be null) from the previous day.
      for (const k of ['tmax', 'tmin', 'rain', 'sw', 'et0']) {
        if (row[k] == null || isNaN(row[k])) row[k] = last ? last[k] : (k === 'rain' ? 0 : k === 'sw' ? 15 : k === 'et0' ? 3 : 20);
      }
      out.push(row);
      last = row;
    }
    return out;
  }

  async function fetchWeather(place, windowKey) {
    const range = windowRange(windowKey);
    let url;
    if (!range) {
      url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&daily=${DAILY}&past_days=90&forecast_days=1&timezone=auto`;
    } else {
      url = `https://archive-api.open-meteo.com/v1/archive?latitude=${place.lat}&longitude=${place.lon}&start_date=${range.start}&end_date=${range.end}&daily=${DAILY}&timezone=auto`;
    }
    const r = await fetch(url);
    if (!r.ok) throw new Error('weather request failed (' + r.status + ')');
    const j = await r.json();
    let days = parse(j);
    if (!range) days = days.slice(0, 90); // drop today's partial day
    return { days, source: 'Open-Meteo', synthetic: false };
  }

  /* Offline fallback: a plausible seasonal climate from latitude alone. */
  function synthetic(place, windowKey) {
    let seed = Math.abs(Math.round(place.lat * 1000 + place.lon * 7)) + 1;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const now = new Date();
    const range = windowRange(windowKey);
    const start = range ? new Date(range.start) : new Date(now.getTime() - 90 * 86400000);
    const absLat = Math.abs(place.lat);
    const south = place.lat < 0;
    const days = [];
    for (let i = 0; i < 90; i++) {
      const d = new Date(start.getTime() + i * 86400000);
      const doy = Math.floor((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 0))) / 86400000);
      const season = Math.cos(((doy - 196) / 365) * 2 * Math.PI) * (south ? -1 : 1); // +1 mid-July in the north
      const mean = 27 - 0.32 * absLat + season * (2 + absLat * 0.28);
      const range_ = 8 + rand() * 4;
      const cloudy = rand() < 0.35;
      const tmax = mean + range_ / 2 + (rand() - 0.5) * 4;
      const tmin = mean - range_ / 2 + (rand() - 0.5) * 3;
      const swClear = Math.max(4, 22 + season * absLat * 0.25 - absLat * 0.08);
      const sw = swClear * (cloudy ? 0.35 + rand() * 0.3 : 0.85 + rand() * 0.15);
      const rain = cloudy && rand() < 0.6 ? rand() * 18 : 0;
      days.push({
        date: iso(d), tmax, tmin, rain, sw,
        et0: Math.max(0.3, 0.0023 * (sw / 2.45) * (mean + 17.8) * Math.sqrt(Math.max(1, tmax - tmin)) * 2.4)
      });
    }
    return { days, source: 'synthetic climate (offline)', synthetic: true };
  }

  window.Weather = { geocode, fetchWeather, synthetic, reverseName, WINDOWS, windowRange };
})();
