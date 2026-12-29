/* Leaflight — app wiring: controls, data loading, playback, summaries. */
(function () {
  const $ = id => document.getElementById(id);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  const PRESETS = [
    { name: 'Dhaka', country: 'Bangladesh', lat: 23.71, lon: 90.41 },
    { name: 'Delhi', country: 'India', lat: 28.61, lon: 77.21 },
    { name: 'Phoenix', country: 'USA', lat: 33.45, lon: -112.07 },
    { name: 'London', country: 'UK', lat: 51.51, lon: -0.13 },
    { name: 'Nairobi', country: 'Kenya', lat: -1.29, lon: 36.82 },
    { name: 'Toronto', country: 'Canada', lat: 43.65, lon: -79.38 },
    { name: 'São Paulo', country: 'Brazil', lat: -23.55, lon: -46.63 }
  ];

  const state = {
    place: PRESETS[0],
    win: 'jun',
    sp: 'sunflower',
    warming: 2.5,
    rainDelta: -15,
    autoWater: true,
    weather: null,
    now: null, fut: null,
    pos: 0, playing: false, speed: 6,
    lastDay: -1
  };
  const weatherCache = {};
  const potentialCache = {};

  /* ---------- URL hash (shareable experiments) ---------- */
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.has('lat') && h.has('lon')) {
      state.place = { name: h.get('name') || 'Pinned place', country: h.get('c') || '', lat: +h.get('lat'), lon: +h.get('lon') };
    }
    if (h.has('w') && Weather.WINDOWS[h.get('w')]) state.win = h.get('w');
    if (h.has('sp') && SPECIES[h.get('sp')]) state.sp = h.get('sp');
    if (h.has('dt')) state.warming = clamp(+h.get('dt'), 0, 5);
    if (h.has('dr')) state.rainDelta = clamp(+h.get('dr'), -50, 30);
    if (h.has('water')) state.autoWater = h.get('water') === '1';
    if (h.has('d')) state.startDay = Math.max(0, +h.get('d') - 1);
  }
  function writeHash() {
    const p = state.place;
    const h = new URLSearchParams({
      name: p.name, c: p.country || '', lat: p.lat.toFixed(3), lon: p.lon.toFixed(3),
      w: state.win, sp: state.sp, dt: state.warming, dr: state.rainDelta, water: state.autoWater ? 1 : 0
    });
    history.replaceState(null, '', '#' + h.toString());
  }

  /* ---------- formatting ---------- */
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(s + 'T00:00:00');
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const signed = (x, unit) => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x) + unit;
  const STAGES = { default: ['Seedling', 'Growing', 'Flowering', 'Seeding'], fern: ['Sporeling', 'Growing', 'Sori forming', 'Spores ripe'], opuntia: ['Rooting', 'Growing', 'Flowering', 'Fruiting'] };
  const stageName = (sp, i) => (STAGES[sp] || STAGES.default)[i];
  const placeLabel = p => p.name + (p.country ? ', ' + p.country : '');

  /* ---------- controls ---------- */
  function buildPresets() {
    const el = $('presets');
    el.innerHTML = '';
    for (const p of PRESETS) {
      const b = document.createElement('button');
      b.className = 'chip' + (p.name === state.place.name ? ' on' : '');
      b.textContent = p.name;
      b.onclick = () => setPlace(p);
      el.appendChild(b);
    }
  }

  function buildWindows() {
    const el = $('windows');
    el.innerHTML = '';
    for (const [k, label] of Object.entries(Weather.WINDOWS)) {
      const b = document.createElement('button');
      b.className = k === state.win ? 'on' : '';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', k === state.win);
      const r = Weather.windowRange(k);
      b.innerHTML = `${label}<small>${r ? r.start.slice(0, 4) : 'up to today'}</small>`;
      b.onclick = () => { state.win = k; buildWindows(); load(); };
      el.appendChild(b);
    }
  }

  function buildSpecies() {
    const el = $('species');
    el.innerHTML = '';
    for (const key of SPECIES_ORDER) {
      const sp = SPECIES[key];
      const b = document.createElement('button');
      b.className = 'sp' + (key === state.sp ? ' on' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', key === state.sp);
      b.title = sp.blurb;
      b.innerHTML = `<canvas></canvas><b>${sp.name}</b><i>${sp.latin}</i><span class="tag">${sp.pathway}</span>`;
      b.onclick = () => selectSpecies(key);
      el.appendChild(b);
      requestAnimationFrame(() => drawThumb(b.querySelector('canvas'), sp));
    }
  }

  const thumbRecs = {};
  function drawThumb(canvas, sp) {
    if (!thumbRecs[sp.key]) {
      const days = [];
      for (let i = 0; i < 120; i++) days.push({ date: '', tmax: sp.tOpt2, tmin: sp.tOpt - 4, rain: 3, sw: sp.shade ? 9 : 22, et0: 4 });
      const recs = Sim.simulate(sp, days, { autoWater: true }).records;
      const i = recs.findIndex(r => r.stage >= 2);
      thumbRecs[sp.key] = { ...recs[i > 0 ? Math.min(recs.length - 1, i + 12) : recs.length - 1], rain: 0, sw: 25, theta: 0.7 };
    }
    Render.drawScene(canvas, sp, thumbRecs[sp.key], { t: 0, swMax: 25, mini: true });
  }

  function selectSpecies(key) {
    state.sp = key;
    buildSpecies();
    run(true);
  }

  function setPlace(p) {
    state.place = p;
    buildPresets();
    $('q').value = '';
    hideResults();
    load();
  }

  /* ---------- search ---------- */
  let searchTimer = null, results = [], active = -1;
  function hideResults() { $('results').hidden = true; active = -1; }
  function showResults() {
    const ul = $('results');
    ul.innerHTML = '';
    if (!results.length) { ul.innerHTML = '<li><small>No places found</small></li>'; ul.hidden = false; return; }
    results.forEach((p, i) => {
      const li = document.createElement('li');
      if (i === active) li.className = 'active';
      li.innerHTML = `${p.name} <small>${[p.admin, p.country].filter(Boolean).join(', ')}</small>`;
      li.onmousedown = e => { e.preventDefault(); setPlace(p); };
      ul.appendChild(li);
    });
    ul.hidden = false;
  }
  $('q').addEventListener('input', e => {
    clearTimeout(searchTimer);
    const q = e.target.value.trim();
    if (q.length < 2) { hideResults(); return; }
    searchTimer = setTimeout(async () => {
      try { results = await Weather.geocode(q); active = results.length ? 0 : -1; showResults(); }
      catch (err) { status('Place search needs an internet connection.', true); }
    }, 280);
  });
  $('q').addEventListener('keydown', e => {
    if ($('results').hidden) return;
    if (e.key === 'ArrowDown') { active = Math.min(results.length - 1, active + 1); showResults(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); showResults(); e.preventDefault(); }
    else if (e.key === 'Enter' && results[active]) { setPlace(results[active]); }
    else if (e.key === 'Escape') hideResults();
  });
  $('q').addEventListener('blur', () => setTimeout(hideResults, 120));
  $('geo').onclick = () => {
    if (!navigator.geolocation) return status('Your browser does not share location.', true);
    status('Finding you…');
    navigator.geolocation.getCurrentPosition(
      pos => setPlace({ name: 'My location', country: '', lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => status('Location permission was denied. Search for a city instead.', true),
      { timeout: 10000 }
    );
  };

  /* ---------- scenario controls ---------- */
  function syncScenarioUI() {
    $('warming').value = state.warming;
    $('rain').value = state.rainDelta;
    $('water').checked = state.autoWater;
    $('warmingOut').textContent = signed(state.warming, ' °C');
    $('rainOut').textContent = signed(state.rainDelta, ' %');
  }
  $('warming').addEventListener('input', e => { state.warming = +e.target.value; syncScenarioUI(); run(false); });
  $('rain').addEventListener('input', e => { state.rainDelta = +e.target.value; syncScenarioUI(); run(false); });
  $('water').addEventListener('change', e => { state.autoWater = e.target.checked; run(false); });

  function status(msg, err) {
    const el = $('status');
    el.textContent = msg || '';
    el.className = 'status' + (err ? ' err' : '');
  }

  /* ---------- data ---------- */
  async function load() {
    const p = state.place;
    const key = `${p.lat.toFixed(3)},${p.lon.toFixed(3)},${state.win}`;
    status(`Fetching 90 days of weather for ${placeLabel(p)}…`);
    try {
      if (!weatherCache[key]) weatherCache[key] = await Weather.fetchWeather(p, state.win);
      state.weather = weatherCache[key];
      status('');
    } catch (err) {
      state.weather = Weather.synthetic(p, state.win);
      status(`Couldn't reach Open-Meteo (${err.message}). Showing a synthetic climate for this latitude instead.`, true);
    }
    run(true);
  }

  function run(restart) {
    if (!state.weather) return;
    const sp = SPECIES[state.sp];
    const days = state.weather.days;
    state.now = Sim.simulate(sp, days, { autoWater: state.autoWater });
    state.fut = Sim.simulate(sp, days, { autoWater: state.autoWater, warming: state.warming, rainDelta: state.rainDelta });
    const n = days.length;
    $('scrub').max = n - 1;
    if (restart) { state.pos = 0; state.playing = true; }
    if (state.startDay != null) { state.pos = state.startDay; state.playing = false; state.startDay = null; $('scrub').value = state.pos; }
    state.pos = Math.min(state.pos, n - 1);
    state.lastDay = -1;
    writeHash();
    updatePlay();
    headline();
    ticks();
    matchTable();
    const range = `${fmtDate(days[0].date)} – ${fmtDate(days[n - 1].date)}`;
    $('whereNow').textContent = `${state.place.name} · ${range}`;
    $('whereFuture').textContent = `${signed(state.warming, ' °C')} · ${signed(state.rainDelta, ' % rain')}`;
    $('matchPlace').textContent = state.place.name;
  }

  /* ---------- headline insight ---------- */
  function headline() {
    const sp = SPECIES[state.sp];
    const a = state.now.summary, b = state.fut.summary;
    const nm = sp.name.toLowerCase();
    const w = `<span class="f">${signed(state.warming, ' °C')}</span>`;
    const place = state.place.name;
    let s;
    if (a.diedOn >= 0 && b.diedOn >= 0) {
      s = `Tough place for a ${nm}. In ${place}'s real weather it dies of <span class="n">${a.causeOfDeath}</span> on day ${a.diedOn + 1}. Its ${w} twin dies of <span class="f">${b.causeOfDeath}</span> on day ${b.diedOn + 1}.`;
    } else if (b.diedOn >= 0) {
      s = `In a ${w} world, the ${nm} <span class="f">dies of ${b.causeOfDeath} on day ${b.diedOn + 1}</span>. In ${place}'s real weather it reaches <span class="n">${Math.round(a.maxHeight)} cm</span>.`;
    } else if (a.diedOn >= 0) {
      s = `A twist: today's ${nm} dies of <span class="n">${a.causeOfDeath}</span> on day ${a.diedOn + 1}, but its ${w} twin <span class="f">survives</span>. Warming takes away the ${a.causeOfDeath === 'frost' ? 'killing frost' : 'stress that killed it'}.`;
    } else {
      const d = Math.round((b.final / a.final - 1) * 100);
      const parts = [];
      if (d <= -5) parts.push(`ends up <span class="f">${-d}% smaller</span>`);
      else if (d >= 5) parts.push(`grows <span class="f">${d}% bigger</span>, because ${place} is cooler than a ${nm} likes`);
      else parts.push(`grows <span class="f">about the same</span>`);
      if (state.autoWater && a.waterUsed > 0.5) {
        const wd = Math.round((b.waterUsed / a.waterUsed - 1) * 100);
        if (wd >= 5) parts.push(`needs <span class="f">${wd}% more water</span> from the gardener`);
        else if (wd <= -5) parts.push(`needs ${-wd}% less watering`);
      } else if (state.autoWater && b.waterUsed > 1) {
        parts.push(`needs <span class="f">${b.waterUsed.toFixed(0)} L of watering</span> where rain was enough before`);
      }
      const hd = (b.heatDays + b.stressDays) - (a.heatDays + a.stressDays);
      if (hd >= 3) parts.push(`suffers <span class="f">${hd} more stress days</span>`);
      const last = parts.pop();
      s = `In a ${w} world, the ${place} ${nm} ` + (parts.length ? parts.join(', ') + ' and ' + last : last) + '.';
    }
    $('headline').innerHTML = s;
  }

  /* ---------- event ticks on the timeline ---------- */
  function ticks() {
    const el = $('ticks');
    el.innerHTML = '';
    const n = state.now.records.length;
    const add = (recs, top, base) => recs.forEach(r => {
      const k = r.events.find(e => ['dead', 'frost', 'heat', 'rot'].includes(e.k)) || (r.fW < 0.5 && !r.dead ? { k: 'dry' } : null);
      if (!k) return;
      const i = document.createElement('i');
      i.style.left = `calc(${(r.i / (n - 1)) * 100}% - 1px)`;
      i.style.top = top + 'px';
      i.style.height = '3px';
      i.style.background = { dead: '#5a1d14', frost: '#4f86b8', heat: base, rot: '#7b5a3a', dry: '#c9a24a' }[k.k];
      i.title = `Day ${r.i + 1}: ${r.msg.text}`;
      el.appendChild(i);
    });
    add(state.now.records, -1, '#2f7a4b');
    add(state.fut.records, 3, '#c4562a');
  }

  /* ---------- species match table ---------- */
  function potentialOf(key, n) {
    const k = key + n;
    if (!(k in potentialCache)) potentialCache[k] = Sim.potential(SPECIES[key], n);
    return potentialCache[k];
  }

  function matchTable() {
    const days = state.weather.days;
    const rows = SPECIES_ORDER.map(key => {
      const sp = SPECIES[key];
      const pot = potentialOf(key, days.length);
      const a = Sim.simulate(sp, days, { autoWater: state.autoWater }).summary;
      const b = Sim.simulate(sp, days, { autoWater: state.autoWater, warming: state.warming, rainDelta: state.rainDelta }).summary;
      const sa = a.diedOn >= 0 ? 0 : clamp(a.final / pot * 100, 0, 100);
      const sb = b.diedOn >= 0 ? 0 : clamp(b.final / pot * 100, 0, 100);
      return { key, sp, a, b, sa, sb };
    }).sort((x, y) => y.sa - x.sa);
    const alive = rows.filter(r => r.sa > 0);
    const best = alive[0];
    const resilient = rows.filter(r => r.sb > 15).sort((x, y) => y.sb - x.sb)[0];
    const el = $('matchTable');
    el.innerHTML = `<div class="mrow head"><div>Plant</div><div>Today's climate</div><div>Warmer world (${signed(state.warming, ' °C')})</div><div>Verdict</div></div>`;
    for (const r of rows) {
      const div = document.createElement('div');
      div.className = 'mrow' + (r.key === state.sp ? ' on' : '');
      const badges = [];
      if (best && r === best) badges.push('<span class="badge best">Best here today</span>');
      if (resilient && r === resilient) badges.push('<span class="badge res">Best in warmer world</span>');
      if (r.a.diedOn >= 0) badges.push(`<span class="badge dead">Dies today: ${r.a.causeOfDeath}</span>`);
      if (r.b.diedOn >= 0 && r.a.diedOn < 0) badges.push(`<span class="badge dead">Dies warmer: ${r.b.causeOfDeath}</span>`);
      if (r.a.diedOn < 0 && r.b.diedOn < 0) {
        const d = Math.round((r.b.final / r.a.final - 1) * 100);
        if (d >= 5) badges.push(`<span class="badge gain">+${d}% with warming</span>`);
        else if (d <= -5) badges.push(`<span class="badge loss">${d}% with warming</span>`);
      }
      const meter = (v, cls, sum) => `<div class="meter ${cls}"><div class="track"><i style="width:${v}%"></i></div><b>${sum.diedOn >= 0 ? '✝' : Math.round(v) + '%'}</b></div>`;
      div.innerHTML = `<div class="nm"><b>${r.sp.name}</b><i>${r.sp.blurb}</i></div>${meter(r.sa, 'n', r.a)}${meter(r.sb, 'f', r.b)}<div>${badges.join('') || '<span class="badge gain">Steady</span>'}</div>`;
      div.onclick = () => { selectSpecies(r.key); window.scrollTo({ top: document.querySelector('.headline').offsetTop - 20, behavior: 'smooth' }); };
      el.appendChild(div);
    }
  }

  /* ---------- playback ---------- */
  const LERP_KEYS = ['leaf', 'stem', 'root', 'repro', 'total', 'height', 'rootDepth', 'theta', 'health', 'scorch', 'wilt', 'frondLen', 'thermal'];
  function interp(recs, pos) {
    const i = Math.floor(pos), f = pos - i;
    const a = recs[i], b = recs[Math.min(recs.length - 1, i + 1)];
    if (!b || f === 0 || a.dead) return a;
    const o = Object.assign({}, a);
    for (const k of LERP_KEYS) o[k] = a[k] + (b[k] - a[k]) * f;
    return o;
  }

  function statsHTML(sp, rec, sum) {
    const h = Math.round(rec.health * 100);
    const hc = h > 66 ? 'var(--good)' : h > 33 ? 'var(--warn)' : 'var(--bad)';
    const water = state.autoWater
      ? `<div class="stat"><span>Watered</span><b>${rec.waterUsed.toFixed(1)} L</b></div>`
      : `<div class="stat"><span>Soil water</span><b>${Math.round(rec.theta * 100)}%</b></div>`;
    return `
      <div class="stat"><span>Height</span><b>${Math.round(rec.height)} cm</b></div>
      <div class="stat"><span>Dry mass</span><b>${rec.total.toFixed(rec.total < 10 ? 1 : 0)} g</b></div>
      <div class="stat"><span>Health</span><b>${rec.dead ? '✝' : h + '%'}</b><div class="bar"><i style="width:${h}%;background:${hc}"></i></div></div>
      ${water}
      <div class="stat"><span>Stage</span><b style="font-size:13px">${rec.dead ? 'Dead' : stageName(sp.key, rec.stage)}</b></div>`;
  }

  function diaryHTML(rec) {
    return `<span class="ic">${rec.msg.icon}</span><span><small>${rec.tmax.toFixed(0)}° / ${rec.tmin.toFixed(0)}° · ${rec.rain.toFixed(1)} mm · ${rec.sw.toFixed(0)} MJ sun</small>${rec.msg.text}</span>`;
  }

  function updateDay() {
    const day = Math.floor(state.pos);
    if (day === state.lastDay) return;
    state.lastDay = day;
    const sp = SPECIES[state.sp];
    const a = state.now.records[day], b = state.fut.records[day];
    $('sNow').innerHTML = statsHTML(sp, a, state.now.summary);
    $('sFuture').innerHTML = statsHTML(sp, b, state.fut.summary);
    $('dNow').className = 'diary ' + a.msg.tone; $('dNow').innerHTML = diaryHTML(a);
    $('dFuture').className = 'diary ' + b.msg.tone; $('dFuture').innerHTML = diaryHTML(b);
    $('dayNum').textContent = `Day ${day + 1} / ${state.now.records.length}`;
    $('dateStr').textContent = fmtDate(a.date);
    drawCharts();
  }

  function drawCharts() {
    if (!state.now) return;
    const sp = SPECIES[state.sp];
    const A = state.now.records, B = state.fut.records;
    const cur = state.pos;
    Charts.lineChart($('chMass'), {
      series: [{ data: A.map(r => r.total), color: '#2f7a4b' }, { data: B.map(r => r.total), color: '#c4562a' }],
      yMin: 0, cursor: cur, fmt: v => v >= 100 ? Math.round(v) : v.toFixed(0)
    });
    Charts.lineChart($('chWater'), {
      series: [{ data: A.map(r => r.theta * 100), color: '#2f7a4b' }, { data: B.map(r => r.theta * 100), color: '#c4562a' }],
      yMin: 0, yMax: 100, cursor: cur,
      lines: [{ y: sp.p * 100, color: 'rgba(185,128,42,0.9)', label: 'stress below' }]
    });
    Charts.lineChart($('chTemp'), {
      series: [{ data: A.map(r => r.tmax), color: '#2f7a4b', width: 1.6 }, { data: B.map(r => r.tmax), color: '#c4562a', width: 1.6 }],
      cursor: cur,
      band: { lo: sp.tOpt, hi: sp.tOpt2, color: 'rgba(47,122,75,0.10)' },
      lines: [{ y: sp.heatCrit, color: 'rgba(178,59,43,0.85)', label: 'heat damage' }]
    });
  }

  function updatePlay() {
    $('play').textContent = state.playing ? '❚❚' : '▶';
    $('play').setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  }
  $('play').onclick = () => {
    if (!state.now) return;
    const n = state.now.records.length;
    if (!state.playing && state.pos >= n - 1) state.pos = 0;
    state.playing = !state.playing;
    updatePlay();
  };
  $('scrub').addEventListener('input', e => { state.pos = +e.target.value; state.playing = false; updatePlay(); });
  $('speed').addEventListener('change', e => { state.speed = +e.target.value; });
  document.addEventListener('keydown', e => {
    if (e.target.matches('input[type=search], input[type=text]')) return;
    if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
    if (e.key === 'ArrowRight') { state.pos = Math.min(state.now.records.length - 1, Math.floor(state.pos) + 1); state.playing = false; updatePlay(); }
    if (e.key === 'ArrowLeft') { state.pos = Math.max(0, Math.ceil(state.pos) - 1); state.playing = false; updatePlay(); }
  });
  window.addEventListener('resize', () => { state.lastDay = -1; document.querySelectorAll('.sp canvas').forEach((c, i) => drawThumb(c, SPECIES[SPECIES_ORDER[i]])); });

  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    if (state.now) {
      const n = state.now.records.length;
      if (state.playing) {
        state.pos += dt * state.speed;
        if (state.pos >= n - 1) { state.pos = n - 1; state.playing = false; updatePlay(); }
        $('scrub').value = state.pos;
      }
      const sp = SPECIES[state.sp];
      const t = now / 1000;
      const swMax = Math.max(...state.weather.days.map(d => d.sw), 1);
      Render.drawScene($('cNow'), sp, interp(state.now.records, state.pos), { t, swMax, warming: 0 });
      Render.drawScene($('cFuture'), sp, interp(state.fut.records, state.pos), { t, swMax, warming: state.warming });
      updateDay();
    }
    requestAnimationFrame(frame);
  }

  /* ---------- boot ---------- */
  readHash();
  syncScenarioUI();
  buildPresets();
  buildWindows();
  buildSpecies();
  load();
  requestAnimationFrame(frame);
})();
