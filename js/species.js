/* Leaflight — species parameters.
 * Values are simplified from crop-physiology literature (radiation-use efficiency,
 * cardinal temperatures, crop coefficients). They are meant to be plausible and
 * comparable between species, not exact agronomic constants. */
window.SPECIES = {
  sunflower: {
    key: 'sunflower',
    name: 'Sunflower',
    latin: 'Helianthus annuus',
    pathway: 'C3',
    blurb: 'Sun-loving annual with a deep taproot. Thirsty and fast.',
    rue: 2.6,          // g dry matter per MJ of PAR intercepted
    tBase: 6, tOpt: 24, tOpt2: 32, tMax: 42,   // cardinal temperatures (°C, daytime): best between tOpt and tOpt2
    heatCrit: 38,      // daily max above this damages tissue
    frost: -1,         // daily min below this kills leaves
    kc: 1.05,          // crop coefficient (transpiration vs reference ET)
    k: 0.8,            // light extinction coefficient
    sla: 0.022,        // m² of leaf per g of leaf
    p: 0.45,           // fraction of root-zone water below which stress starts
    resp: 0.012,       // maintenance respiration at 20 °C (per g per day)
    maxRoot: 1.6, rootK: 25,        // max rooting depth (m), mass to reach ~63 %
    maxH: 260, stemK: 60,           // max height (cm), stem mass to reach ~63 %
    phyllo: 40,        // growing degree-days per new leaf
    maxNodes: 30,
    gddFlower: 1100, gddSeed: 1700,
    wetRot: 0,
    shade: false,
    alloc: {           // [leaf, stem, root, reproductive]
      seedling: [0.50, 0.20, 0.30, 0],
      veg:      [0.42, 0.33, 0.25, 0],
      flower:   [0.15, 0.25, 0.10, 0.50],
      seed:     [0.02, 0.08, 0.05, 0.85]
    },
    leaf: [70, 128, 52],
    reproName: 'flower head'
  },
  maize: {
    key: 'maize',
    name: 'Maize',
    latin: 'Zea mays',
    pathway: 'C4',
    blurb: 'C4 grass: turns heat and light into sugar very efficiently.',
    rue: 3.4,
    tBase: 10, tOpt: 28, tOpt2: 35, tMax: 45,
    heatCrit: 39,
    frost: 0,
    kc: 1.15,
    k: 0.65,
    sla: 0.018,
    p: 0.5,
    resp: 0.011,
    maxRoot: 1.3, rootK: 30,
    maxH: 240, stemK: 70,
    phyllo: 50,
    maxNodes: 18,
    gddFlower: 1150, gddSeed: 1750,
    wetRot: 0,
    shade: false,
    alloc: {
      seedling: [0.50, 0.20, 0.30, 0],
      veg:      [0.40, 0.40, 0.20, 0],
      flower:   [0.10, 0.25, 0.08, 0.57],
      seed:     [0.00, 0.05, 0.03, 0.92]
    },
    leaf: [64, 132, 60],
    reproName: 'cob'
  },
  opuntia: {
    key: 'opuntia',
    name: 'Prickly pear',
    latin: 'Opuntia ficus-indica',
    pathway: 'CAM',
    blurb: 'Cactus that breathes at night. Slow, tough, hates wet feet.',
    rue: 1.3,
    tBase: 8, tOpt: 24, tOpt2: 36, tMax: 52,
    heatCrit: 52,
    frost: -6,
    kc: 0.3,
    k: 0.5,
    sla: 0.008,        // thick succulent pads: little area per gram
    start: { leaf: 30, stem: 0, root: 2 },  // grown from a single pad cutting
    p: 0.12,
    resp: 0.006,
    maxRoot: 0.35, rootK: 25,
    maxH: 110, stemK: 0,
    phyllo: 120,
    maxNodes: 14,
    gddFlower: 1100, gddSeed: 1700,
    wetRot: 0.035,     // root rot when soil stays saturated
    shade: false,
    alloc: {
      seedling: [0.75, 0, 0.25, 0],
      veg:      [0.80, 0, 0.20, 0],
      flower:   [0.55, 0, 0.15, 0.30],
      seed:     [0.45, 0, 0.10, 0.45]
    },
    leaf: [92, 140, 72],
    reproName: 'flowers & fruit'
  },
  fern: {
    key: 'fern',
    name: 'Lady fern',
    latin: 'Athyrium filix-femina',
    pathway: 'C3 · shade',
    blurb: 'Forest-floor fern. Loves cool, damp shade; strong sun burns it.',
    rue: 2.0,
    tBase: 4, tOpt: 16, tOpt2: 22, tMax: 33,
    heatCrit: 31,
    frost: -4,
    kc: 0.95,
    k: 0.7,
    sla: 0.03,
    p: 0.6,
    resp: 0.012,
    maxRoot: 0.4, rootK: 15,
    maxH: 100, stemK: 0,
    phyllo: 55,
    maxNodes: 16,
    gddFlower: 700, gddSeed: 1200,
    wetRot: 0,
    shade: true,       // photo-inhibited in strong light
    alloc: {
      seedling: [0.60, 0.10, 0.30, 0],
      veg:      [0.62, 0.10, 0.28, 0],
      flower:   [0.55, 0.10, 0.25, 0.10],
      seed:     [0.50, 0.10, 0.25, 0.15]
    },
    leaf: [78, 140, 66],
    reproName: 'spores'
  }
};
window.SPECIES_ORDER = ['sunflower', 'maize', 'opuntia', 'fern'];
