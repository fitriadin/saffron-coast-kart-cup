// Saffron Coast Kart Cup — shared constants, the eight racers, the item
// catalogue and the two coastal circuits (sunset coast, moonlit mangrove).
// Everything here is original: names, colours, items and track layouts were
// invented for this game.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;

export const ROAD = {
  segmentLength: 200, // world units per road segment
  rumbleLength: 3, // segments per rumble-strip colour band
  roadWidth: 2100, // half-width of the road in world units
  lanes: 3,
  cameraHeight: 1150,
  cameraDepth: 0.84, // 1 / tan(fieldOfView / 2)
  drawDistance: 150, // segments drawn ahead of the camera
  fogDensity: 1.8,
  centrifugal: 0.16, // how hard a curve throws a kart outward
};

export const KART = {
  maxSpeed: ROAD.segmentLength * 60, // 12000 world units per second
  accel: ROAD.segmentLength * 60 / 4.6,
  braking: -ROAD.segmentLength * 60 * 0.9,
  decel: -ROAD.segmentLength * 60 / 5,
  offRoadDecel: -ROAD.segmentLength * 60 / 1.15,
  offRoadLimit: ROAD.segmentLength * 60 / 4,
  steerRate: 2.6, // lateral units per second at full speed
  width: 0.21, // kart half-width in road units (road half-width is 1)
  length: 420, // kart length in world units, for bump checks
};

export const RACE = {
  laps: 3,
  countdownSeconds: 3.6,
  itemRowEvery: 150, // segments between rows of item crates
  itemRowFirst: 34, // first crate row, visible beyond the start gantry
  crateRespawnSeconds: 7,
};

// The player plus seven rivals. Grid order is array order reversed:
// the player starts eighth and fights forward, items are the comeback tool.
export const RACERS = [
  { name: 'YOU', color: '#ff7847', accent: '#ffd23f', helmet: '#fff3e0', skill: 1.0 },
  { name: 'Marisol', color: '#e63b7a', accent: '#ffe3ef', helmet: '#7a1038', skill: 0.985 },
  { name: 'Bram', color: '#2f9e6e', accent: '#d8ffe9', helmet: '#0d4d30', skill: 0.975 },
  { name: 'Yuki', color: '#3a86ff', accent: '#dbeafe', helmet: '#123a7a', skill: 0.965 },
  { name: 'Petra', color: '#8338ec', accent: '#eadcff', helmet: '#3c1470', skill: 0.955 },
  { name: 'Omar', color: '#ffb703', accent: '#5c3d00', helmet: '#8a5a00', skill: 0.945 },
  { name: 'Lina', color: '#06b6c9', accent: '#d9fbff', helmet: '#075a66', skill: 0.935 },
  { name: 'Tomas', color: '#ef476f', accent: '#ffe0e8', helmet: '#6e1229', skill: 0.925 },
];

export const DIFFICULTIES = [
  { id: 'chill', label: 'Chill Cruise', aiTop: 0.96, aiAggro: 0.25 },
  { id: 'grand', label: 'Grand Prix', aiTop: 1.01, aiAggro: 0.55 },
  { id: 'legend', label: 'Legend Cup', aiTop: 1.045, aiAggro: 0.85 },
];

// Four original items. Weights shift with race position: leaders mostly
// draw defence, karts at the back draw the big comeback tools.
export const ITEMS = {
  chili: {
    id: 'chili', name: 'Turbo Chili', short: 'CHILI',
    blurb: 'A burst of saffron fire. +28% top speed for 2.4s.',
    color: '#ff4d2e',
  },
  shield: {
    id: 'shield', name: 'Bubble Shield', short: 'SHIELD',
    blurb: 'A sea-foam bubble that swallows one spin-out.',
    color: '#37c8e8',
  },
  pearl: {
    id: 'pearl', name: 'Tide Pearl', short: 'PEARL',
    blurb: 'Drop a slick pearl behind you. Rivals who touch it spin.',
    color: '#f6e7ff',
  },
  magnet: {
    id: 'magnet', name: 'Starfruit Magnet', short: 'MAGNET',
    blurb: 'Siphon speed from the kart ahead for 4s.',
    color: '#ffd23f',
  },
};

export function itemWeights(position, fieldSize) {
  const backness = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 leader, 1 last
  return [
    ['chili', 1.2 + backness * 3.2],
    ['shield', 2.6 - backness * 1.2],
    ['pearl', 2.2 - backness * 0.6],
    ['magnet', 0.7 + backness * 2.6],
  ];
}

// Track recipes: [enter, hold, leave, curve, heightDelta] sections.
// Curve sign: positive bends right. Height deltas sum to zero so the
// circuit loops smoothly. The hairpin section is flagged as the pier
// shortcut: its outside apron is a plank pier you can legally race on.
export const TRACKS = [
  {
    id: 'coast',
    name: 'Saffron Coast',
    tagline: 'Sunset grand prix, lighthouse bends',
    palette: {
      skyTop: '#2b3a8f', skyMid: '#b83a6e', skyLow: '#ff9a3d', horizon: '#ffc46b',
      sun: '#fff3b0', sunGlow: 'rgba(255,170,60,0.55)',
      sea: '#1d6f8e', seaSparkle: '#ffd9a0',
      mountainFar: '#5b3a7a', mountainNear: '#3d2a5c',
      sandLight: '#e8b877', sandDark: '#dda964',
      grassLight: '#4e9a51', grassDark: '#458c49',
      roadLight: '#5a5566', roadDark: '#524d5e',
      rumbleLight: '#f7f3e8', rumbleDark: '#e4572e',
      lane: '#ffe9c9', fog: '#f7a56b',
      pier: '#9a6a42', pierDark: '#7d5433',
      night: false,
    },
    sections: [
      [25, 25, 25, 0, 0],        // start straight under the gantry
      [30, 30, 30, 2, 900],      // gentle right, climbing
      [35, 35, 35, -3, -900],    // left sweeper back down
      [20, 20, 20, 0, 0],        // item + sun-pad straight
      [25, 40, 25, 6, 300],      // the hairpin (pier shortcut outside)
      [25, 25, 25, -4, -300],    // S-bend left
      [30, 30, 30, 3, 1400],     // lighthouse climb
      [30, 30, 30, -2, -1400],   // crest and plunge
      [25, 25, 25, 0, 0],        // harbour straight
      [30, 30, 30, -4, 500],     // final left
      [20, 20, 20, 2, -500],     // dip onto the home straight
    ],
    pierSection: 4,
    lighthouseSegments: [470, 120],
  },
  {
    id: 'mangrove',
    name: 'Moonlit Mangrove',
    tagline: 'Lantern-lit tidal forest bends',
    palette: {
      skyTop: '#071a33', skyMid: '#0e3a5c', skyLow: '#1b7f79', horizon: '#7fd8c9',
      sun: '#f4fbff', sunGlow: 'rgba(160,230,255,0.4)',
      sea: '#0a3d54', seaSparkle: '#b8fff2',
      mountainFar: '#123a4d', mountainNear: '#0b2a3a',
      sandLight: '#8a7a5c', sandDark: '#7c6c50',
      grassLight: '#1e6b4f', grassDark: '#185c43',
      roadLight: '#46525e', roadDark: '#3e4954',
      rumbleLight: '#e8f6f2', rumbleDark: '#17a398',
      lane: '#d8fff4', fog: '#2a7f86',
      pier: '#6e5138', pierDark: '#573f2b',
      night: true,
    },
    sections: [
      [25, 25, 25, 0, 0],
      [30, 35, 30, -3, 600],
      [25, 25, 25, 4, -600],
      [20, 25, 20, 0, 0],
      [25, 40, 25, -6, 400],     // left hairpin, pier on the outside
      [30, 30, 30, 3, -400],
      [25, 30, 25, -2, 1100],
      [30, 30, 30, 4, -1100],
      [25, 25, 25, 0, 0],
      [30, 30, 30, 3, 500],
      [20, 20, 20, -2, -500],
    ],
    pierSection: 4,
    lighthouseSegments: [520],
  },
];
