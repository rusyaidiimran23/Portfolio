// "System architecture" (was "Under the hood"): the cinematic walkthrough on each case study page.
// One config per project (keyed by the project id in port_backend/app/data.py). The engine
// (src/scripts/uth/engine.ts) and the overlays (src/components/UnderTheHood.astro) read only this.
// Plain words: a non-technical reader should be able to explain it back.
// Configs marked `todo: true` are prefilled from the project data but need checking; anything
// with "TODO" in it is a guess or a gap.

import { LKM_PLOTS, LKM_ROAD, plotStats } from './lkmPlots';

export type SensorModel = 'station' | 'flux';      // models in public/under-the-hood/models/
export type ExtraProp = 'cctv';                    // optional props mounted on the sensor's mast
// the scenes a project walks through, in order (default: all four)
export type StepKind = 'sensors' | 'network' | 'cloud' | 'dashboard' | 'desktop' | 'city' | 'server' | 'camera' | 'edge' | 'survey' | 'plot' | 'estate';
export const STEP_INFO: Record<StepKind, { name: string; c: string; icon: string }> = {
  sensors: { name: 'Sensors', c: 'var(--teal)', icon: 'sensor' },
  network: { name: 'Network', c: 'var(--purple)', icon: 'cell' },
  cloud: { name: 'Cloud', c: 'var(--amber)', icon: 'cloud' },
  dashboard: { name: 'Dashboard', c: 'var(--pink)', icon: 'dashboard' },
  desktop: { name: 'Desktop', c: 'var(--pink)', icon: 'dashboard' },
  city: { name: 'Stations', c: 'var(--teal)', icon: 'map' },          // a city map with readings flowing in from many stations
  server: { name: 'Server', c: 'var(--amber)', icon: 'server' },      // the rack in a dark room, without the cloud layer
  camera: { name: 'Camera', c: 'var(--teal)', icon: 'camera' },      // a dome CCTV over a yard; push into the lens and see what the AI sees
  edge: { name: 'Edge AI', c: 'var(--amber)', icon: 'edge' },        // a small board on a desk that runs the model on site
  survey: { name: 'Paper grid', c: 'var(--amber)', icon: 'file' },   // LKM: the hand-marked tree-grid sheet under a lamp
  plot: { name: 'Tree map', c: 'var(--teal)', icon: 'map' },         // the sheet burns away and every cell grows into its tree
  estate: { name: 'Estate', c: 'var(--pink)', icon: 'flag' },        // drone view, plot markers, hover cards
};
export type UthConfig = {
  label: string;                                   // short project name
  intro?: string;                                  // the title screen's line (default: follow one reading from a sensor…)
  steps?: StepKind[];                              // default ['sensors', 'network', 'cloud', 'dashboard']
  sensor: SensorModel;
  extras?: ExtraProp[];
  desk?: 'console' | 'gaming';                     // the desktop/dashboard prop (default the holographic console)
  enclosure?: 'fence';                             // a 6 × 6 m chain-link compound on gravel around the station
  backdrop?: string;                               // visible panorama (env/…), default the TRX plaza
  light?: string;                                  // lighting HDRI (env/…), default the city-night HDRI
  panoAt?: number;                                 // 0–1 across the backdrop: the part to frame behind the subject (default 0.635)
  rain?: boolean;                                  // default true; false = a dry night
  mood?: { exp?: number; dim?: number; envI?: number; key?: number };   // brightness overrides for Sensors + Network (exposure, backdrop dim, HDRI strength, key light)
  say: string[];                                   // one plain sentence per step
  tags: string[][];                                // labels pinned to objects, per step
  hud: string[];                                   // processing lines (sample values): beside the rack, or the desktop if there's no cloud
  screen: { title: string; metric: string; unit: string; base: number; swing: number; chart: string;
    kind?: 'dashboard' | 'loggernet' | 'stars' | 'alert'; table?: [string, string, string][] };   // loggernet: a data table of [field, value, unit]; stars: map + status across two monitors; alert: a detection alert with a snapshot from the camera step
  recap: string[];                                 // one line per step, real details
  facts: [string, string, string];                 // LED fact chips
  estate?: { plots: { id: string; grid: string[] }[]; road: string };   // survey/plot/estate steps: the tree grids to grow (see lkmPlots.ts)
  cards?: { title: string; rows: [string, string][]; pct: number }[];     // hover cards, one per estate plot
  venue?: 'sepang';                                // the Sepang circuit scene for the sensors + network steps (F1 cars, storm)
  badge?: string;                                  // a small persistent badge on the stage, e.g. for a proposal
  recapTitle?: string;                             // the recap's heading (default: 'N steps. End to end.')
  stepHud?: { step: number; lines: string[] };     // a second HUD for one step (index into steps), e.g. a forecast
  todo?: boolean;
};

export const UTH: Record<string, UthConfig> = {
  trx: {
    label: 'TRX City',
    sensor: 'station',
    say: [
      'Two all-in-one stations measure the air at TRX: dust, gases, weather and noise.',
      'A multi-IMSI SIM card sends each reading out over the mobile network every 5 minutes.',
      'Kunak Cloud stores it and works out the air-quality index.',
      'The TRX team sees it live on their dashboard. Public LED screens are next.',
    ],
    tags: [['Air quality station'], ['Cell tower'], ['Cloud servers'], ['Live dashboard']],
    hud: ['PM2.5 18 µg/m³ · O₃ 41 ppb', '→ AQI 52 · MODERATE', 'sample values'],
    screen: { title: 'TRX AIR QUALITY', metric: 'AQI · RAINTREE PLAZA', unit: 'AQI', base: 48, swing: 10, chart: 'AQI trend' },
    recap: ['2 air quality stations at Raintree Plaza + MRT Plaza', 'Multi-IMSI SIM card, every 5 minutes', 'Kunak Cloud works out the AQI', 'Live dashboards for the TRX team'],
    facts: ['2 STATIONS', 'EVERY 5 MIN', 'SOLAR POWERED'],
  },
  rht: {
    label: 'RHT Mine',
    steps: ['sensors', 'network', 'server', 'dashboard'],
    sensor: 'station',
    backdrop: 'env/rht_quarry.webp',
    light: 'env/quarry_cloudy_512.hdr',
    panoAt: 0.22,
    mood: { exp: 0.95, dim: 0.75, envI: 1.8, key: 3 },
    say: [
      'Three stations log the weather and rainfall across an open-pit tin mine.',
      'A Bivocom TG452 logger in each one sends an hourly file over the mobile network.',
      'The files go straight to the mine’s own server by FTP, which stores every reading and skips duplicates.',
      'The values show live on the portal I built, up in the mine’s control room.',
    ],
    tags: [['Weather station'], ['Cell tower'], ['Client server'], ['Live portal']],
    hud: ['RAIN 4.2 mm · WIND 3.1 m/s', '→ STORED · 0 DUPLICATES', 'sample values'],
    screen: { title: 'RHT MINE PORTAL', metric: 'RAINFALL · PIT STATION', unit: 'mm', base: 6, swing: 5, chart: 'Rainfall today' },
    recap: ['3 stations: 1 GMX500 weather station, 2 rain gauges', 'Bivocom TG452: hourly file over the mobile network', 'FTP to the client’s server: FastAPI + PostgreSQL, de-duplicated', 'Portal in the mine’s control room'],
    facts: ['3 STATIONS', 'HOURLY', 'END TO END'],
  },

  mpob: {
    label: 'MPOB',
    steps: ['sensors', 'network', 'desktop'],
    sensor: 'station',
    enclosure: 'fence',
    backdrop: 'env/mpob_night.webp',
    light: 'env/dikhololo_night_512.hdr',
    rain: false,
    mood: { exp: 1.05, dim: 0.8, envI: 2.6, key: 3.6 },
    say: [
      'A solar-powered weather station in a fenced 6 × 6 m plot logs the conditions every 10 minutes.',
      'A CELL220 4G modem with an M2M SIM card lets the data be collected remotely over the mobile network.',
      "The CR350 works out how much water the oil palms lose (ET). LoggerNet on MPOB's desktop downloads it.",
    ],
    tags: [['Weather station'], ['Cell tower'], ['LoggerNet desktop']],
    hud: ['AirT 27.4 °C · RH 82 % · WS 1.8 m/s', 'CR350: Rs 612 W/m² → ET₀ 4.1 mm/day', 'sample values'],
    screen: { title: 'LoggerNet', metric: 'MPOB ET STATION · LAHAD DATU · CR350', unit: 'mm/day', base: 4, swing: 1.5, chart: 'ET₀', kind: 'loggernet',
      table: [['AirTC_Avg', '27.4', '°C'], ['RH', '82.1', '%'], ['BP_mbar', '1008', 'mbar'], ['WS_ms_Avg', '1.8', 'm/s'], ['WindDir', '214', '°'], ['SlrW_Avg', '612', 'W/m²'], ['Rain_mm_Tot', '0.2', 'mm'], ['ETos', '4.1', 'mm/day']] },
    recap: ['Campbell CR350 on a 3 m tripod, in a 6 × 6 m fenced plot', 'CELL220 4G modem + M2M SIM: remote collection', 'LoggerNet desktop: ET for oil palm research'],
    facts: ['EVERY 10 MIN', 'SOLAR POWERED', 'ET FOR OIL PALM'],
  },
  stars: {
    label: 'STARS',
    steps: ['city', 'server', 'desktop'],
    sensor: 'station',
    desk: 'gaming',
    backdrop: 'env/stars_sky.webp',
    light: 'env/kloppenheim_night_512.hdr',
    rain: false,
    say: [
      'Over 100 stations across Malaysia, from different makers, each send their readings their own way.',
      'STARS pulls them all onto the company server, into one database, whatever the logger.',
      'Every station ends up on one map, with status cards and data tables.',
    ],
    tags: [['SenseCAP · cloud API', 'Campbell · over IP', 'Bivocom · FTP', 'Neon · API'], ['Company server'], ['STARS dashboard']],
    hud: ['SenseCAP · Campbell · Bivocom · Neon', '→ ONE SCHEMA · 100+ STATIONS', 'sample values'],
    screen: { title: 'STARS', metric: 'STATIONS ONLINE', unit: '', base: 104, swing: 3, chart: 'Live status', kind: 'stars' },
    recap: ['100+ stations across Malaysia, mostly JPS', 'FastAPI connectors + logger-agnostic PostgreSQL', 'Map, status cards, data tables, connector dashboards'],
    facts: ['100+ STATIONS', '5 PLATFORMS', 'ONE MAP'],
  },
  // ---- TODO: prefilled from the project data, check every line ----
  surecam: {
    label: 'SureCam AI',
    intro: 'Follow one frame from a CCTV camera to the alert on screen. Three steps, start to finish.',
    steps: ['camera', 'edge', 'dashboard'],
    sensor: 'station',
    backdrop: 'env/surecam_courtyard.webp',
    light: 'env/courtyard_night_512.hdr',
    panoAt: 0.3,
    rain: false,
    say: [
      'An ordinary CCTV camera watches the yard. The AI marks a person, then spots the gun.',
      'A small computer next to the camera runs my YOLOv8 model on every frame, right there on site.',
      'The moment it sees a weapon, an alert pops up on the dashboard with a snapshot.',
    ],
    tags: [['CCTV camera'], ['Edge device'], ['Alert dashboard']],
    hud: ['YOLOv8 · PERSON 0.94 · PISTOL 0.88', '→ ALERT RAISED', 'sample values'],
    screen: { title: 'SURECAM AI', metric: 'CAM 01 · FRONT YARD', unit: '', base: 1, swing: 0, chart: 'Alerts', kind: 'alert' },
    recap: ['An ordinary dome CCTV camera', 'YOLOv8 trained on ~2,000 images, on an NVIDIA Jetson (FP16, ~2× faster)', 'Live alerts with a snapshot'],
    facts: ['PROOF OF CONCEPT', '~2,000 IMAGES', 'AI ON SITE'],
  },
  lkm: {
    label: 'LKM',
    intro: 'Follow one hand-drawn tree survey as it becomes a live map of the estate. Three steps, start to finish.',
    steps: ['survey', 'plot', 'estate'],
    sensor: 'station',
    light: 'env/kloppenheim_night_512.hdr',
    rain: false,
    estate: { plots: LKM_PLOTS.map((p) => ({ id: p.id, grid: p.grid })), road: LKM_ROAD },
    cards: LKM_PLOTS.map((p) => { const t = plotStats(p); return { title: p.id, pct: t.cocoaPct,
      rows: [['Total trees', String(t.total)], ['Cocoa', `${t.cocoa} · ${t.cocoaPct}%`], ['Coconut', String(t.coconut)], ['Dead', String(t.dead)], ['Replanting', String(t.sapling)], ['Empty', String(t.empty)]] }; }),
    say: [
      'Every plot started as a hand-drawn grid on paper: one letter for every tree.',
      'I traced each grid against satellite maps, so every tree lands where it really stands.',
      'Now the estates live on one map. Hover over a plot to see what grows there.',
    ],
    tags: [['Hardcopy tree grid'], [], [...LKM_PLOTS.map((p) => p.id), LKM_ROAD]],
    hud: ['GRID 12 × 10 · 120 TREES', '→ GEOJSON · SAVED TO THE DATABASE', 'sample values'],
    screen: { title: 'LKM', metric: '', unit: '', base: 0, swing: 0, chart: '' },
    recap: ['Hardcopy tree-grid surveys, one letter per tree', 'Traced against satellite maps into GeoJSON, stored in a database', 'A live map of every tree: 200+ plots, 3 estates'],
    facts: ['200+ PLOTS', '3 ESTATES', 'EVERY TREE MAPPED'],
  },
  sic: {
    label: 'Sepang',
    intro: 'Follow one reading through the system I proposed for Sepang International Circuit. Four steps, start to finish.',
    venue: 'sepang',
    sensor: 'station',
    backdrop: 'env/sic_dusk.webp',
    light: 'env/qwantani_dusk_512.hdr',
    rain: false,
    badge: 'PROPOSED SYSTEM · POC: 2026 PORSCHE CUP',
    recapTitle: 'Proposed for Sepang International Circuit',
    say: [
      'Proposed: weather stations on the scoreboard towers, infrared sensors over the track and an air-quality station at the grandstand.',
      'Each unit would send its readings over 4G and radio, all solar powered, no mains needed.',
      'Weather, track and air data would land in one place: my STARS dashboard.',
      'Race control would see track temperature, air quality and an on-site forecast on one screen.',
    ],
    tags: [['Weather station (A1)', 'Infrared track sensor', 'Air-quality station'], ['Cell tower'], [], ['STARS dashboard']],
    stepHud: { step: 0, lines: ['RAIN IN 25 MIN', '→ ON-SITE FORECAST', 'sample'] },
    hud: ['TRACK 52 °C · AIR 33 °C · PM2.5 18', '→ AQI 41 · RAIN RISK HIGH', 'sample values'],
    screen: { title: 'SEPANG LIVE CONDITIONS', metric: 'TRACK °C', unit: '°C', base: 52, swing: 5, chart: 'Track temperature today' },
    recap: ['Weather + track IR + air quality, solar powered', '4G / radio', 'One dashboard: STARS', 'Race control sees it live'],
    facts: ['PROPOSAL', '3 SYSTEMS, 1 DASHBOARD', 'POC: SCOREBOARD'],
  },
};

// CC BY credits for the models the section uses (read from each file's metadata)
export const UTH_CREDITS = [
  'Weather station 3d model by vinuu369 (CC BY 4.0)',
  'Cell Tower by HippoStance (CC BY 4.0)',
  'Server box by sanyaork (CC BY-NC 4.0)',
  'Monitoring Station by PolyPhantom (CC BY 4.0)',
  "NEON's Micrometeorological Station by NEONscience (CC BY 4.0)",
  'Cctv by 1-3D.com (CC BY-SA 4.0)',
  'chainlink fence (tileable) by ChoboiAssets (CC BY 4.0)',
  'Kuala Lumpur City [3D MODEL] by MrMaskYT (CC BY 4.0)',
  'Gaming Setup (low-poly) by LagzDesign (CC BY 4.0)',
  'Kloppenheim 07 (Pure Sky) HDRI from Poly Haven (CC0)',
  'Quarry Cloudy HDRI from Poly Haven (CC0)',
  'Courtyard Night HDRI from Poly Haven (CC0)',
  'Indian Man in suit by Pixel_Monster (CC BY 4.0)',
  'Raspberry Pi 3 by JoSaCo (CC BY 4.0)',
  '9 mm by Slava Zemlyanik (Sketchfab Standard)',
  'Cocoa Tree by MVP_Kobesh (CC BY 4.0)',
  'Coconut Palm by evolveduk (CC BY 4.0)',
  'Ground Tree Stump by Free 3D Models (CC BY 4.0)',
  'Trees by Helindu (CC BY 4.0)',
  'Sepang International Circuit 2025 layout by Dave Bored (CC BY 4.0)',
  'F1 2021 McLaren MCL35M by Excalibur (CC BY 4.0)',
  'Oracle Red Bull F1 Car RB19 2023 by Redgrund (CC BY 4.0)',
  'Aston Martin F1 AMR23 2023 by Redgrund (CC BY 4.0)',
  'Ferrari F1 2019 by vecarz (CC BY 4.0)',
  'Mercedes W13 Concept F1 by vecarz (CC BY 4.0)',
  'Scrabble Sensor Electronic Word Game by denisstephane (CC BY 4.0)',
  'Enclosure for Arduino Uno by Tejas V. (CC BY-NC-SA 4.0)',
  'Solar Panel by ART_NOVA (CC BY 4.0)',
  'Qwantani Dusk 2 (Pure Sky) HDRI from Poly Haven (CC0)',
]
