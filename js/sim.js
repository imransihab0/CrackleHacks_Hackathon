/* Leaflight — daily plant growth model.
 *
 * One step = one real day of weather. Each day:
 *   light   PAR = 0.48 × shortwave radiation (MJ/m²)
 *   canopy  fraction of light caught = 1 − e^(−k·LAI)       (Beer–Lambert)
 *   sugar   gross = RUE × PAR × caught × area × fT × fW × fL
 *   cost    maintenance respiration, doubling every +10 °C   (Q10 = 2)
 *   water   root-zone soil bucket: + rain/irrigation, − transpiration − evaporation
 *   growth  net sugar split between leaf / stem / root / reproduction by stage;
 *           drought shifts sugar to roots (functional balance)
 *   damage  frost, heat, drought, waterlogging reduce health; health 0 = death
 */
(function () {
  const AREA = 0.3;          // m² of ground per plant
  const PAR_FRAC = 0.48;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function tempFactor(sp, t) {
    if (t <= sp.tBase || t >= sp.tMax) return 0;
    if (t < sp.tOpt) return (t - sp.tBase) / (sp.tOpt - sp.tBase);
    if (t <= sp.tOpt2) return 1;
    return (sp.tMax - t) / (sp.tMax - sp.tOpt2);
  }

  function lightFactor(sp, par) {
    if (!sp.shade) return 1;
    // Shade plants: photo-inhibition above ~4 MJ PAR per day.
    return par <= 4 ? 1 : clamp(1 - (par - 4) * 0.075, 0.3, 1);
  }

  function rootDepthOf(sp, root) {
    return 0.05 + sp.maxRoot * (1 - Math.exp(-root / sp.rootK));
  }

  function stageOf(sp, thermal) {
    if (thermal >= sp.gddSeed) return 3;
    if (thermal >= sp.gddFlower) return 2;
    if (thermal >= sp.gddFlower * 0.12) return 1;
    return 0;
  }
  const STAGE_KEYS = ['seedling', 'veg', 'flower', 'seed'];

  function applyScenario(days, sc) {
    const dT = sc.warming || 0;
    const dR = (sc.rainDelta || 0) / 100;
    return days.map(d => ({
      date: d.date,
      tmax: d.tmax + dT,
      tmin: d.tmin + dT,
      rain: Math.max(0, d.rain * (1 + dR)),
      sw: d.sw,
      // Evaporative demand rises roughly 4 % per °C of warming.
      et0: d.et0 * (1 + 0.04 * dT)
    }));
  }

  function heightOf(sp, s) {
    if (sp.key === 'opuntia') return 4 + (sp.maxH - 4) * (1 - Math.exp(-(s.leaf + s.repro) / 600));
    if (sp.key === 'fern') return Math.min(sp.maxH, s.frondLen * 0.8);
    return 2 + (sp.maxH - 2) * (1 - Math.exp(-s.stem / sp.stemK));
  }

  function simulate(sp, rawDays, opts) {
    opts = opts || {};
    const days = applyScenario(rawDays, opts);
    const st = sp.start || { leaf: 0.25, stem: sp.stemK ? 0.08 : 0.02, root: 0.15 };
    const s = {
      leaf: st.leaf, stem: st.stem, root: st.root, repro: 0,
      thermal: 0, theta: 0.75, health: 1, scorch: 0, wilt: 0, dead: false,
      waterUsed: 0, rootDepth: 0, nodes: 2, frondLen: 3
    };
    s.rootDepth = rootDepthOf(sp, s.root);
    const records = [];
    let stressDays = 0, heatDays = 0, frostDays = 0, droughtDays = 0, diedOn = -1, causeOfDeath = '';
    let maxHeight = 0, totalGross = 0, totalRain = 0;
    let prevStage = 0;

    for (let i = 0; i < days.length; i++) {
      const w = days[i];
      const ev = [];
      const tmean = (w.tmax + w.tmin) / 2;
      const tDay = 0.75 * w.tmax + 0.25 * w.tmin;
      const par = PAR_FRAC * w.sw;
      totalRain += w.rain;

      let fT = 0, fW = 1, fL = 1, fi = 0, gross = 0, resp = 0, watered = 0;
      let heatHit = 0, frostHit = 0, rot = false;

      if (!s.dead) {
        // --- thermal time & development
        s.thermal += Math.max(0, Math.min(tmean, sp.tOpt2) - sp.tBase);
        const stage = stageOf(sp, s.thermal);
        s.nodes = Math.min(sp.maxNodes, 2 + Math.floor(s.thermal / sp.phyllo));

        // --- roots & soil water bucket
        const oldCap = Math.max(15, s.rootDepth * 120);
        const newDepth = rootDepthOf(sp, s.root);
        const cap = Math.max(15, newDepth * 120);
        if (cap > oldCap) s.theta = (s.theta * oldCap + 0.6 * (cap - oldCap)) / cap; // deeper soil starts 60 % moist
        s.rootDepth = newDepth;

        s.theta = Math.min(1, s.theta + w.rain / cap);
        if (opts.autoWater && s.theta < 0.4) {
          const mm = (0.85 - s.theta) * cap;
          s.theta = 0.85;
          watered = mm * AREA; // 1 mm over 1 m² = 1 litre
          s.waterUsed += watered;
        }

        // --- light capture
        const lai = (s.leaf * sp.sla) / AREA;
        fi = 1 - Math.exp(-sp.k * lai);
        fT = tempFactor(sp, tDay);
        fW = clamp(s.theta / sp.p, 0, 1);
        fL = lightFactor(sp, par);

        // --- extreme events
        if (w.tmax > sp.heatCrit) {
          heatHit = clamp((w.tmax - sp.heatCrit) / 6, 0, 1);
          heatDays++;
          const lost = s.leaf * 0.08 * heatHit;
          s.leaf -= lost;
          s.scorch = Math.min(1, s.scorch + 0.25 * heatHit);
          s.health -= 0.12 * heatHit;
          ev.push({ k: 'heat', v: w.tmax });
        }
        if (w.tmin < sp.frost) {
          frostHit = clamp((sp.frost - w.tmin) / 4 + 0.25, 0, 1);
          frostDays++;
          s.leaf -= s.leaf * 0.55 * frostHit;
          s.scorch = Math.min(1, s.scorch + 0.6 * frostHit);
          s.health -= 0.45 * frostHit;
          ev.push({ k: 'frost', v: w.tmin });
        }
        if (sp.wetRot && s.theta > 0.92) {
          s.health -= sp.wetRot;
          rot = true;
          ev.push({ k: 'rot' });
        }
        if (fW < 0.3) {
          s.health -= 0.05 * (0.3 - fW) / 0.3 + 0.01;
          droughtDays++;
        }

        // --- photosynthesis, respiration
        gross = sp.rue * par * fi * AREA * fT * fW * fL;
        totalGross += gross;
        const q10 = Math.pow(2, (tmean - 20) / 10);
        resp = sp.resp * (s.leaf + 0.5 * s.stem + 0.5 * s.root + 0.3 * s.repro) * q10;

        // --- water out
        const transp = w.et0 * sp.kc * fi * fW;
        const evap = w.et0 * 0.3 * (1 - fi) * s.theta;
        s.theta = Math.max(0, s.theta - (transp + evap) / cap);

        // --- growth & allocation
        const net = gross - resp;
        if (net > 0) {
          const growth = net * 0.72;
          let a = sp.alloc[STAGE_KEYS[stage]].slice();
          if (fW < 0.8 && a[0] > 0.05) { // drought: build roots instead of leaves
            const shift = Math.min(a[0] - 0.04, 0.3 * (0.8 - fW) / 0.8);
            a[0] -= shift; a[2] += shift;
          }
          s.leaf += growth * a[0];
          s.stem += growth * a[1];
          s.root += growth * a[2];
          s.repro += growth * a[3];
        } else {
          const deficit = -net;
          s.leaf = Math.max(0.005, s.leaf - deficit * 0.6);
          s.stem = Math.max(0.005, s.stem - deficit * 0.2);
          s.root = Math.max(0.01, s.root - deficit * 0.2);
        }
        if (stage === 3) s.leaf *= 0.985; // senescence after seed set

        // --- health
        if (fT > 0.3 && fW > 0.5) s.health += 0.05 * fT * fW * (1 - s.health);
        s.health = clamp(s.health, 0, 1);
        s.scorch = Math.max(0, s.scorch * 0.95 - (net > 0 ? 0.005 : 0));
        const rawWilt = clamp((0.55 - fW) / 0.55, 0, 1) + (w.tmax > sp.heatCrit - 3 ? 0.15 : 0);
        s.wilt = s.wilt * 0.5 + clamp(rawWilt, 0, 1) * 0.5;

        const nLeaves = Math.max(1, s.nodes);
        const areaPer = (s.leaf * sp.sla) / nLeaves;
        s.frondLen = Math.max(3, Math.sqrt(Math.max(areaPer, 0) * 4) * 100);

        if (Math.min(fT, fW, fL) < 0.5 || heatHit || frostHit) stressDays++;
        if (opts.autoWater && watered > 0) ev.push({ k: 'water', v: watered });
        if (w.rain >= 8) ev.push({ k: 'rain', v: w.rain });
        if (stage !== prevStage) ev.push({ k: 'stage', v: stage });
        prevStage = stage;

        if (s.health <= 0.02 || (s.leaf < 0.02 && i > 3)) {
          s.dead = true; s.health = 0; diedOn = i;
          causeOfDeath = frostHit ? 'frost' : heatHit ? 'heat' : rot ? 'root rot' : fW < 0.3 ? 'drought' : 'starvation';
          ev.push({ k: 'dead', v: causeOfDeath });
        }
      }

      const height = s.dead && records.length ? records[records.length - 1].height : heightOf(sp, s);
      maxHeight = Math.max(maxHeight, height);
      const total = s.leaf + s.stem + s.root + s.repro;

      const rec = {
        i, date: w.date, tmax: w.tmax, tmin: w.tmin, rain: w.rain, sw: w.sw, et0: w.et0, par,
        leaf: s.leaf, stem: s.stem, root: s.root, repro: s.repro, total,
        height, rootDepth: s.rootDepth, theta: s.theta, health: s.health, scorch: s.scorch,
        wilt: s.dead ? 1 : s.wilt, nodes: s.nodes, frondLen: s.frondLen,
        thermal: s.thermal, stage: stageOf(sp, s.thermal),
        fT, fW, fL, fi, gross, resp, watered, waterUsed: s.waterUsed,
        dead: s.dead, diedOn, events: ev
      };
      rec.msg = explain(sp, rec, opts);
      records.push(rec);
    }

    const last = records[records.length - 1];
    return {
      species: sp.key, records,
      summary: {
        final: last.total, height: last.height, maxHeight, repro: last.repro,
        waterUsed: last.waterUsed, stressDays, heatDays, frostDays, droughtDays,
        diedOn, causeOfDeath, rain: totalRain, gross: totalGross, stage: last.stage
      }
    };
  }

  /* Plain-language diary line for a day: what limited or hurt the plant most. */
  function explain(sp, r, opts) {
    const n = sp.name.toLowerCase();
    const has = k => r.events.find(e => e.k === k);
    const pct = x => Math.round(x * 100);
    let e;
    if ((e = has('dead'))) {
      const why = {
        frost: 'A hard frost froze the last living tissue.',
        heat: 'The heat cooked the last green leaves.',
        'root rot': 'Waterlogged soil rotted the roots.',
        drought: 'The soil ran dry for too long. The plant could not recover.',
        starvation: 'It burned more sugar than it could make, and ran out.'
      }[e.v];
      return { tone: 'bad', icon: '✝', text: `The ${n} died. ${why}` };
    }
    if (r.dead) return { tone: 'bad', icon: '·', text: `Died on day ${r.diedOn + 1}. Only the weather goes on.` };
    if ((e = has('frost'))) return { tone: 'bad', icon: '❄', text: `Frost (${e.v.toFixed(1)} °C). Ice crystals burst leaf cells, and much of the foliage is lost.` };
    if ((e = has('heat'))) return { tone: 'bad', icon: '🔥', text: `Heat wave (${e.v.toFixed(1)} °C) above its ${sp.heatCrit} °C limit. Leaves scorched, and pores shut to save water.` };
    if (has('rot')) return { tone: 'bad', icon: '≋', text: `Soggy soil. Cactus roots need air, and they are starting to rot.` };
    if ((e = has('stage'))) {
      const t = [
        '',
        'Seedling stage over. True leaves are spreading.',
        sp.key === 'fern' ? 'Mature fronds are forming spore dots (sori) underneath.' : `Flowering! It took ${Math.round(sp.gddFlower)} degree-days of warmth.`,
        sp.key === 'fern' ? 'Spores ripening. Fronds at full size.' : 'Seeds and fruit are filling. Old leaves begin to yellow.'
      ][e.v];
      return { tone: 'good', icon: '✿', text: t };
    }
    if (r.fW < 0.5) return { tone: 'warn', icon: '◌', text: `Thirsty. Root zone is ${pct(r.theta)} % full. Wilting, and sending sugar to the roots so they grow deeper (now ${Math.round(r.rootDepth * 100)} cm).` };
    if ((e = has('water'))) return { tone: 'info', icon: '💧', text: `The gardener watered ${e.v.toFixed(1)} L before the soil dried out.` };
    if ((e = has('rain'))) return { tone: 'info', icon: '☂', text: `${e.v.toFixed(0)} mm of rain refilled the soil to ${pct(r.theta)} %.` };
    const tDay = 0.75 * r.tmax + 0.25 * r.tmin;
    if (r.fT < 0.35 && tDay < sp.tOpt) return { tone: 'warn', icon: '❄', text: `Cold (${tDay.toFixed(0)} °C by day). Enzymes slow down and growth almost stops.` };
    if (r.fT < 0.6 && tDay > sp.tOpt2) return { tone: 'warn', icon: '☀', text: `Too hot (${tDay.toFixed(0)} °C by day). Photosynthesis runs at ${pct(r.fT)} %.` };
    if (r.fL < 0.75) return { tone: 'warn', icon: '☀', text: `Too much sun for a shade plant. Strong light is bleaching the chlorophyll (${pct(r.fL)} % efficiency).` };
    if (r.par < 3) return { tone: 'info', icon: '☁', text: `Dim, overcast day. Only ${r.par.toFixed(1)} MJ of usable light.` };
    if (r.resp > r.gross * 0.6 && r.gross > 0.05) return { tone: 'warn', icon: '☾', text: `Warm night (${r.tmin.toFixed(0)} °C). Respiration burned ${pct(r.resp / r.gross)} % of today's sugar.` };
    if (r.fi < 0.25) return { tone: 'good', icon: '❧', text: `Still small. Its leaves catch ${pct(r.fi)} % of the light, and every new leaf speeds growth.` };
    return { tone: 'good', icon: '❧', text: `Good day: ${tDay.toFixed(0)} °C and ${r.par.toFixed(1)} MJ of light. Made ${r.gross.toFixed(1)} g of sugar.` };
  }

  /* Best case: same day count, optimal temperature, bright sun, always watered. */
  function potential(sp, n) {
    const days = [];
    for (let i = 0; i < n; i++) days.push({ date: '', tmax: sp.tOpt2 + 1, tmin: sp.tOpt - 4, rain: 3, sw: sp.shade ? 9 : 22, et0: 4 });
    return simulate(sp, days, { autoWater: true }).summary.final;
  }

  window.Sim = { simulate, potential, applyScenario, AREA };
})();
