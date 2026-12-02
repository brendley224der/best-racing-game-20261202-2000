// Ember Circuit — tuning, palette and track layout. The playfield is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule depends on screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** 3 laps decide the race. */
export const LAPS = 3;

/** Control points of the closed circuit (Catmull-Rom loop, see track.js). */
export const TRACK_POINTS = [
  [300, 150], [560, 108], [830, 118], [1010, 200],
  [1080, 380], [960, 545], [700, 602], [470, 558],
  [300, 612], [178, 480], [168, 300],
];

/** Asphalt half-width in px (full width 120). */
export const TRACK_HALF = 60;

export const CAR = {
  length: 36,
  width: 20,
  radius: 17,
  accel: 520,
  brake: 980,
  reverseMax: 190,
  maxSpeed: 560,
  /** px/s shown as km/h = speed * KMH. */
  kmh: 0.5,
  offTrackMax: 250,
  steerRate: 2.9,
};

/** Rival drivers: name, colour, stripe, base pace (fraction of player top speed). */
export const RIVALS = [
  { name: 'Mara', color: '#2f7fe0', stripe: '#ffffff', pace: 0.965, offset: -26 },
  { name: 'Juno', color: '#f2c94c', stripe: '#222222', pace: 0.945, offset: 24 },
  { name: 'Kito', color: '#37b06a', stripe: '#ffffff', pace: 0.925, offset: -8 },
];

export const PLAYER = { name: 'You', color: '#e5484d', stripe: '#ffffff', pace: 1 };

export const PALETTE = {
  grass: '#4d7a3f',
  grassDark: '#456f39',
  sand: '#c9a86a',
  asphalt: '#3b4048',
  asphaltDark: '#343943',
  edge: '#f4f1e6',
  kerbRed: '#d8443c',
  kerbWhite: '#f4f1e6',
  centre: '#e8c84a',
  tree: '#2f5d2a',
  treeDark: '#264d22',
  grandstand: '#8a5a3b',
  panel: 'rgba(12, 16, 24, 0.78)',
  text: '#f4f1e6',
  muted: '#b9c0c9',
  accent: '#ff9d2e',
  checkDark: '#14161c',
  checkLight: '#f4f1e6',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'ember-circuit.best-ms';
