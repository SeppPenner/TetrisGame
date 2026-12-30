/** The game loop advances the simulation in fixed steps of this size. */
export const PHYSICS_DT = 1 / 60;
export const COUNTDOWN_SECONDS = 3;
export const SPRINT_LINES = 40;
export const LINES_PER_LEVEL = 10;
export const MAX_START_LEVEL = 15;
export const TIME_EPSILON = 1e-9;
export const BATTLE = {
  speedUpAfter: 45,
  firstBoostedLevel: 2,
  secondsPerLevel: 5,
  maxLevel: 20,
  suddenDeathAfter: 180,
  suddenDeathLines: 4,
  suddenDeathInterval: 8,
  suddenDeathIntervalDecrease: 1,
  suddenDeathMinInterval: 1,
  timeLimit: 300,
} as const;

export const BOARD = {
  width: 10,
  visibleHeight: 20,
  height: 40,
  nextCount: 5,
  spawnX: 3,
  spawnY: 19,
  iSpawnY: 18,
} as const;

export const TIMING = {
  das: 0.15,
  arr: 0.04,
  lockDelay: 0.5,
  lockResets: 15,
  clearDelay: 0.2,
  softDropFactor: 20,
  maxGravity: 20 * 60,
  gravityBase: 0.8,
  gravityDecrement: 0.007,
} as const;

export const SCORE = {
  normal: [0, 100, 300, 500, 800],
  mini: [100, 200, 400],
  full: [400, 800, 1200, 1600],
  perfect: [0, 800, 1200, 1800, 2000],
  backToBackPerfectTetris: 3200,
  backToBack: 1.5,
  combo: 50,
  softDrop: 1,
  hardDrop: 2,
} as const;

export const GARBAGE = {
  normal: [0, 0, 1, 2, 4],
  mini: [0, 0, 1],
  full: [0, 2, 4, 6],
  backToBack: 1,
  combo: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5],
  perfect: 10,
  maxPerEntry: 8,
} as const;

export const AI = {
  easy: { delay: 0.24, interval: 0.085, mistake: 0.25, noise: 22, hold: false, lookahead: 0 },
  normal: { delay: 0.13, interval: 0.045, mistake: 0.08, noise: 8, hold: true, lookahead: 0 },
  hard: { delay: 0.045, interval: 0.018, mistake: 0, noise: 0, hold: true, lookahead: 4 },
  weights: {
    landingHeight: -4.500158825,
    erodedCells: 3.41812681,
    rowTransitions: -3.217888287,
    columnTransitions: -9.348695305,
    holes: -7.899265427,
    wells: -3.385597224,
    danger: -2,
    attack: 4,
  },
  lookaheadWeight: 0.65,
  dangerHeight: 12,
  tieNoise: 0.01,
} as const;
