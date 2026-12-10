export type MenuScreen = 'main' | 'maps' | 'garage' | 'settings';
export type RaceState = 'count' | 'race' | 'done';

export interface CarSpec {
  n: string;
  top: number;
  acc: number;
  grip: number;
}

export interface TireSpec {
  n: string;
  grip: number;
  w: number;
  c: string;
}

export interface TrailPoint {
  z: number;
  u: number;
}

export interface CarState {
  k: number;
  d: number;
  v: number;
  u: number;
  sv: number;
  hit: number;
  fin: number | null;
  tc: string;
  tu?: number;
  tt?: number;
  top?: number;
  dr?: number;
  cs?: number;
  big?: number;
  dd?: number;
  recT?: number;
  af?: number;
  flash?: number;
  tr?: TrailPoint[];
  ta?: number;
}

export interface SmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  k: number;
  age: number;
  life: number;
  b: boolean;
  fire?: boolean;
}

export interface DriftSmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  gr: number;
  age: number;
  life: number;
  k: number;
}

export interface CloudObj {
  im: HTMLCanvasElement;
  w: number;
  h: number;
  x: number;
  y: number;
  vx: number;
  a: number;
  ph: number;
}

export interface MapConfig {
  id: number;
  name: string;
  desc: string;
  seed: number;
  sky?: readonly string[];
  pal?: readonly string[];
  pix: boolean;
  stars: boolean;
  moon: boolean;
  sun: { x: number; y: 'hz' | number; r: number } | null;
  cloud: 'night' | 'streak' | 'puff';
  ground: 'green' | 'sand';
  gnd?: readonly [string, string];
  tint: string | null;
  pine: string | null;
  scen: 'pine' | 'desert';
  lamps: boolean;
  glow: boolean;
  strip?: boolean;
  road: {
    a: readonly [string, string];
    c: readonly [string, string];
    e: string;
    d: string;
    b: string;
  };
  fog: readonly [string, string, string];
  pv: readonly [string, string, string, string, string];
}

export type HeliPhase = 'waiting' | 'entering' | 'attacking' | 'leaving' | 'cooldown';

export interface HelicopterState {
  phase: HeliPhase;
  phaseTimer: number;
  nextArrivalIn: number; // 15s initially, then 20s cooldown between waves
  attackRemaining: number; // 20s attack window countdown
  d: number; // longitudinal track distance (m)
  u: number; // lateral lane coordinate (-1..1)
  v: number; // forward speed (km/h)
  sv: number; // lateral velocity for banking tilt
  alt: number; // height above road (m)
  targetIdx: number; // index into cars[]
  dropCooldown: number;
  rotorPhase: number;
  alertText: string;
  alertTimer: number;
}

export interface BombProjectile {
  id: number;
  startD: number;
  startU: number;
  startAlt: number;
  targetD: number;
  targetU: number;
  d: number;
  u: number;
  alt: number;
  elapsed: number;
  duration: number;
}

export interface ExplosionEffect {
  d: number;
  u: number;
  age: number;
  life: number;
  hitPlayer: boolean;
}

export interface BlastCrater {
  z: number;
  u: number;
}
