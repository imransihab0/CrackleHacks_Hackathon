# Devpost submission: copy & paste

## Project name
Leaflight

## Elevator pitch (≤ 200 chars)
Grow a plant on your city's real weather, then grow its twin in a +2.5 °C world. A live plant-physiology sim that shows what climate change does to plants, day by day.

## About the project

### Inspiration
"+2 °C" sounds small. Plants don't live through averages, though. They live through a particular 41 °C afternoon, a run of warm nights,
or a dry fortnight in July. We wanted a way to *feel* what a couple of degrees means for a living thing in the place you actually
live, instead of reading another chart.

### What it does
Leaflight grows a simulated plant on **90 days of real, measured weather** for any place on Earth. Next to it, an identical seed
grows on the *same days*, shifted into a warmer, drier world that you control with sliders.

- **Pick a place** (search or geolocate), **a season**, and **a species**: sunflower (C3), maize (C4), prickly pear (CAM cactus)
  or lady fern (shade plant).
- Press play and watch both plants grow day by day. Leaves catch light, roots dig toward water, flowers open, and heat waves
  scorch tissue.
- Each plant keeps a **diary** in plain language: *"Heat wave (39.5 °C) above its 38 °C limit. Leaves scorched, and pores shut to save
  water."* or *"Thirsty. Sending sugar to the roots so they grow deeper (now 84 cm)."*
- A **headline insight** sums up the result, e.g. *"In a +2.5 °C world, the sunflower dies of heat on day 24."*
- **Which plant suits this place?** grows all four species on your weather and ranks them for today's climate and the warmer one,
  so it doubles as a climate-aware planting guide.
- A **gardener toggle** measures how many extra litres of water the warmer world costs.

### How we built it
Plain HTML, CSS, and vanilla JavaScript on Canvas. No frameworks, no build step, no API keys.

- **Data:** Open-Meteo's Geocoding, Forecast and Historical Weather APIs. We use daily max/min temperature, rainfall, shortwave
  radiation and FAO reference evapotranspiration.
- **Model (js/sim.js):** a daily crop-physiology model inspired by radiation-use-efficiency crop models.
  - Light capture: Beer–Lambert law, `1 − e^(−k·LAI)`
  - Photosynthesis = RUE × PAR × light captured × temperature, water and light factors
  - Maintenance respiration with Q10 = 2 (warm nights cost sugar)
  - A root-zone soil-water bucket that deepens as roots grow
  - Growing-degree-day development (seedling → growing → flowering → seed)
  - Carbon allocation that shifts to roots under drought
  - Damage from frost, heat, drought and, for the cactus, root rot in waterlogged soil
- **Renderer (js/render.js):** fully procedural. Every visual property comes from the simulation state. Stem height comes from stem
  mass, leaf size from leaf area per leaf, root reach from root mass, colour from health, droop from water stress. Maize leaves roll
  under drought, cactus pads blush purple under stress, fern fiddleheads unroll, and sunflower seeds sit in a golden-angle spiral.
- **Charts:** a small dependency-free canvas chart library for mass, soil water and temperature, with the species' comfort band
  and heat-damage threshold.
- Experiments are shareable: all settings live in the URL.

### Challenges we ran into
- **Making the model believable.** Our first sunflower in Dhaka flowered when it was only 6 g, because hot days race a plant through
  its growth stages. We switched from a single optimum temperature to a trapezoid with an optimal *range* and used more realistic
  flowering thresholds. After that the results matched intuition: cacti thrive in Phoenix, ferns burn in Dhaka, cactus roots rot in
  a wet Toronto autumn, and warming helps maize in cool climates.
- **The prickly pear wouldn't grow** because we started it from a seed. Real Opuntia is planted from a pad cutting, so each species
  now has a realistic starting size.
- **Drawing four very different plants procedurally** so they read instantly, all driven by the same numbers.

### Accomplishments that we're proud of
- It works for *anywhere*, with real weather, and the results are often surprising. Warming isn't bad everywhere, and the tool
  shows that honestly.
- What you see *is* the model. There are no canned animations.
- It runs instantly in any browser, even on a phone.

### What we learned
How plants actually budget sugar and water: why warm nights hurt yields, why C4 plants love heat, how CAM plants survive deserts,
and why drought makes plants grow roots instead of leaves. We also learned how to tune a simulation until its numbers feel right.

### What's next for Leaflight
- More species, including local crops and native plants chosen by region
- Real climate-model projections (CMIP6 deltas per location) instead of uniform warming
- Soil types (sand vs clay) and shade/mulch options for gardeners
- A classroom mode with guided experiments

## Built with
html5, css3, javascript, canvas, open-meteo-api, github-pages

## Links
- Source code: https://github.com/imransihab0/CrackleHacks_Hackathon
- Live demo: https://imransihab0.github.io/CrackleHacks_Hackathon/

## Project images
`docs/screenshot-delhi.png`, `docs/screenshot-toronto-maize.png`, `docs/screenshot-phoenix-cactus.png`, `docs/screenshot-fullpage.png`

---

## Demo video script (~2:30)

| Time | Show | Say |
|---|---|---|
| 0:00 | Title / app loaded | "This is Leaflight. It grows a plant on your city's real weather, then grows its twin in a warmer world." |
| 0:12 | Point at controls | "Pick anywhere on Earth, a season, a species, and how much warmer the second world is." |
| 0:25 | Press play on Dhaka, Jun–Aug, sunflower | "These are the real 90 days of weather in Dhaka last summer. Both seeds get the same days. The right one is 2.5 degrees hotter with 15 percent less rain." |
| 0:45 | Pause on a heat-wave day, point at diary | "Each plant keeps a diary. Here a heat wave crossed the sunflower's 38-degree limit, so its leaves scorched." |
| 1:00 | Charts | "Underneath it's a real physiology model: light capture, photosynthesis, respiration, a soil-water bucket, roots that grow toward water." |
| 1:15 | Switch to Delhi, Mar–May | "In Delhi the warmer twin dies of heat almost a month earlier." |
| 1:30 | Switch to Toronto, maize | "But warming isn't bad everywhere. In Toronto, heat-loving maize actually does better, and Leaflight shows that honestly." |
| 1:45 | Scroll to "Which plant suits…" | "It grows every species on your weather and ranks them, today and in the warmer world, so it's also a climate-aware planting guide." |
| 2:00 | Search your own city | "Try your own city. Everything runs in the browser, with no keys and no installs." |
| 2:15 | Closing shot | "Leaflight shows what a couple of degrees means for something alive. Thanks!" |
