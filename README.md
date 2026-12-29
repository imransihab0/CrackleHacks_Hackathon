# 🌱 Leaflight

**Grow a plant on your city's real weather. Then grow its twin in a warmer world, and watch them side by side.**

▶ **Live demo: https://imransihab0.github.io/CrackleHacks_Hackathon/**

Leaflight is a browser-based plant-physiology simulator built for **CrackleHacks 2026** (theme: *Plants*).
Pick any place on Earth and a 90-day growing window. Leaflight downloads the real measured weather for
those days and grows a plant on it one day at a time: sunlight becomes sugar, sugar becomes leaves, stems and
roots, and rain and heat waves leave their mark. Next to it grows an identical seed in the *same* days, shifted to a
warmer, drier climate. You can watch exactly what a couple of degrees does to a living thing.

![Leaflight screenshot](docs/screenshot-delhi.png)

## Why

Climate change can feel abstract: "+2.5 °C" is just a number. Plants don't experience averages. They live
through specific hot afternoons, warm nights, dry weeks and late frosts. Leaflight shows that. In Dhaka's
real summer weather a sunflower grows to full size. Shift those same days by +2.5 °C and it ends up 44 % smaller. In
Delhi's summer the warmer twin dies of heat on day 24. In Toronto, warming barely hurts it, and maize actually
does *better*. The answer depends on where you are, and
Leaflight lets anyone find their own.

It's also a planting guide. The **"Which plant suits this place?"** table grows every species on your weather
and tells you which one thrives there today, and which one will still thrive if the climate warms.

## Features

- 🌍 **Any place, real data.** City search and geolocation, plus 90 days of daily weather from Open-Meteo
  (temperature, rain, solar radiation, evapotranspiration). No API key.
- 🌻 **Four species, four strategies.** Sunflower (C3, deep taproot), maize (C4, heat-efficient), prickly
  pear (CAM cactus, drought-proof but rots in wet soil), and lady fern (shade plant that gets sunburned).
- 🧪 **A real (simplified) physiology model.** Beer–Lambert light capture, radiation-use efficiency,
  cardinal temperatures, Q10 respiration, a root-zone water bucket, stage-dependent carbon allocation,
  drought-driven root growth, and damage from frost, heat, drought and root rot.
- 🎨 **Procedural art driven by the model.** Stem height comes from stem mass, leaf size from leaf area, root
  reach from root mass, leaf colour from health, and wilting from water stress. Maize leaves roll under
  drought, cactus pads blush purple under stress, sunflower seeds sit in a golden-angle spiral, and fern
  fiddleheads unroll.
- 📔 **The plant keeps a diary.** Each day it explains, in plain language, what limited or hurt it.
- 🔥 **Warmer-world twin.** Sliders for warming (0 to +5 °C) and rainfall change (−50 to +30 %). Evaporative
  demand rises about 4 % per °C.
- 💧 **Gardener toggle.** Water automatically and measure how many litres the warmer world costs, or leave it to
  the rain.
- 📈 **Live charts** for dry mass, soil water and daily highs, with the species' comfort band and heat-damage line.
- 🔗 **Shareable experiments.** Every setting (and the day, via `&d=`) is stored in the URL.
- 📱 Works on phones and offline. Without a connection it falls back to a synthetic climate for the latitude.

## Run it

No build step and no dependencies. Plain HTML, CSS and JavaScript.

```bash
# any static server works
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly also works.

## How the model works

Each simulated day:

| Step | Equation / rule |
|---|---|
| Light | PAR = 0.48 × shortwave radiation (MJ m⁻²) |
| Light caught | f = 1 − e^(−k·LAI), LAI = leaf mass × specific leaf area ÷ ground area |
| Sugar made | gross = RUE × PAR × f × area × f(T) × f(W) × f(L) |
| Temperature | trapezoid between base, optimum range and max daytime temperature |
| Respiration | r = r₂₀ × biomass × 2^((T − 20)/10) |
| Water | root-zone bucket (120 mm per metre of roots) + rain/irrigation − ET₀·Kc·f − soil evaporation |
| Water stress | f(W) = soil water fraction ÷ p (p differs per species) |
| Growth | 72 % of net sugar becomes tissue, split by stage; drought shifts allocation to roots |
| Development | thermal time (growing degree-days) drives seedling → vegetative → flowering → seed |
| Damage | frost, heat above a critical max, prolonged drought, and waterlogging (cactus) reduce health |

Parameters (`js/species.js`) are simplified from crop-physiology literature so that species compare
plausibly. Leaflight is a teaching model, not an agronomic forecast.

## Project structure

```
index.html        page layout
styles.css        design (botanical field-journal look)
js/species.js     species parameters
js/sim.js         daily growth model + plain-language diary
js/weather.js     Open-Meteo geocoding/weather + offline fallback
js/render.js      procedural canvas renderer (plants, roots, soil, sky, weather)
js/charts.js      dependency-free line charts
js/app.js         controls, playback, headline insight, species ranking
```

## Built with

HTML5 Canvas · vanilla JavaScript · CSS · [Open-Meteo](https://open-meteo.com) Weather, Historical Weather and Geocoding APIs.

## Credits

- Weather data: [Open-Meteo.com](https://open-meteo.com), licensed CC BY 4.0.
- Model concepts: radiation-use-efficiency crop models (e.g. Monteith), FAO-56 crop coefficients and reference evapotranspiration.
- All code and artwork are original, written during CrackleHacks 2026.

## License

MIT
