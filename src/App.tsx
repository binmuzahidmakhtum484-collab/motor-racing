import { useEffect, useRef, useState } from 'react';
import {
  BG_DATA_URI,
  CAR_DATA_URIS,
  DESERT_HZ_DATA_URI,
  LAMP_DATA_URI,
  LOGO_DATA_URI,
  PALM_DIST_URIS,
  PALM_NEAR_URIS,
} from './game/assets';
import { SoundEngine } from './game/audio';
import {
  createInitialHelicopterState,
  drawBombCratersAndReticles,
  drawHelicopterAndBombs,
  HELI_ATTACK_SEC,
  HELI_FIRST_WAIT_SEC,
  HELI_RETURN_SEC,
  loadBacksideHelicopterSprite,
  stepHelicopterSystem,
} from './game/helicopter';
import {
  buildClouds,
  buildDesertScenery,
  drawMapPreview,
  drawSun,
  makeCanvas,
  makeSandTile,
  MAPS,
  pixSky,
} from './game/maps';
import type {
  BlastCrater,
  BombProjectile,
  CarSpec,
  CarState,
  CloudObj,
  DriftSmokeParticle,
  ExplosionEffect,
  HelicopterState,
  MapConfig,
  MenuScreen,
  RaceState,
  SmokeParticle,
  TireSpec,
} from './game/types';

const CARS: readonly CarSpec[] = [
  { n: 'GR86', top: 290, acc: 1.15, grip: 1.0 },
  { n: 'Yellow', top: 310, acc: 1.0, grip: 1.15 },
  { n: 'GT3 RS', top: 290, acc: 1.05, grip: 1.15 },
];

const CAR_DESC = [
  'Top speed 290 km/h',
  'Top speed 310 km/h',
  'Top speed 290 km/h',
] as const;

const EXHAUST_OFFSETS: readonly [number, number, number][] = [
  [0.24, 0.75, 0.1],
  [0.44, 0.56, 0.15],
  [0.455, 0.545, 0.2],
];

const TIRES: readonly TireSpec[] = [
  { n: 'Soft', grip: 1.15, w: 1.6, c: '#e33' },
  { n: 'Medium', grip: 1.0, w: 1.0, c: '#fc3' },
  { n: 'Hard', grip: 0.88, w: 0.55, c: '#eee' },
];

const RIVAL_NAMES = ['EASY', 'NORMAL', 'HARD'] as const;
const RIVAL_SPEEDS = [0.9, 1.0, 1.07] as const;
const DOT = ['#2a3bd0', '#fd2', '#f90'] as const;

const Z0 = 12;
const YH = 650;
const CX = 514;
const GH = 258;
const TH = 500;
const LH = 0.273;
const NT = [34, 54, 80, 30] as const;
const SPAN = 450;

const hwI = (y: number): number => Math.max(8, 22 + 2.17 * (y - 650));

function loadImage(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

function makeMoonCanvas(): HTMLCanvasElement {
  const n = 40;
  const c = makeCanvas(n, n);
  const x = c.getContext('2d');
  if (!x) return c;
  const r = 17.5;
  const cr: [number, number, number][] = [
    [12, 13, 4],
    [24, 11, 3],
    [22, 25, 5],
    [11, 27, 2.5],
    [29, 19, 2],
    [17, 20, 2],
  ];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const dx = i - 19.5;
      const dy = j - 19.5;
      const d = Math.hypot(dx, dy);
      if (d > r) continue;
      let col =
        d > r - 1.6
          ? '#fffbe6'
          : dx * 0.5 + dy * 0.5 > 7
            ? '#d6d1b0'
            : '#f2eed0';
      for (const [a, b, rr] of cr) {
        if (Math.hypot(i - a, j - b) < rr) {
          col = i - a + (j - b) > 0 ? '#e9e5c4' : '#bcb897';
        }
      }
      x.fillStyle = col;
      x.fillRect(i, j, 1, 1);
    }
  }
  return c;
}

interface TreeObj {
  z: number;
  side: number;
  row: number;
  off: number;
  sc: number;
  sp: number;
  ph: number;
}

interface StarObj {
  x: number;
  y: number;
  s: number;
  p: number;
  sp: number;
}

function makeTree(z: number, side: number, row: number): TreeObj {
  const R = Math.random;
  const sc =
    row === 0 ? 0.9 + R() * 0.4 : row === 1 ? 0.75 + R() * 0.4 : 0.55 + R() * 0.4;
  const off =
    row === 0 ? 0.1 + R() * 0.6 : row === 1 ? 1 + R() * 2 : 3 + R() * 6;
  return { z, side, row, off, sc, sp: (R() * 8) | 0, ph: R() * 6.28 };
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapCanvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  const [inMenu, setInMenu] = useState(true);
  const [screen, setScreen] = useState<MenuScreen>('main');
  const [carIdx, setCarIdx] = useState(0);
  const [tireIdx, setTireIdx] = useState(1);
  const [mapIdx, setMapIdx] = useState(0);
  const [rivalIdx, setRivalIdx] = useState(1);
  const [raceLen, setRaceLen] = useState(6000);
  const [heliEnabled, setHeliEnabled] = useState(true);
  const [muted, setMuted] = useState(false);
  const [touchUiVisible, setTouchUiVisible] = useState(false);

  const apiRef = useRef<{
    reset: (i: number) => void;
    play: () => void;
    startMap: (i: number) => void;
    openMenu: () => void;
    cycleTire: () => void;
    toggleMute: () => void;
    toggleHeli: () => void;
    setRivalIdx: (idx: number) => void;
    setRaceLen: (len: number) => void;
    setTouchKey: (key: 'L' | 'R' | 'B', down: boolean) => void;
  } | null>(null);

  useEffect(() => {
    if (screen === 'maps') {
      MAPS.forEach((m, i) => {
        const cn = mapCanvasRefs.current[i];
        if (cn) drawMapPreview(cn, m);
      });
    }
  }, [screen]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const g = cv.getContext('2d');
    if (!g) return;

    const sound = new SoundEngine();

    // Load original sprites + desert horizon + backside helicopter sprite
    const bgI = loadImage(BG_DATA_URI);
    const hzI = loadImage(DESERT_HZ_DATA_URI);
    const carImgs = CAR_DATA_URIS.map(loadImage);
    const palmNear = PALM_NEAR_URIS.map(loadImage);
    const palmDist = PALM_DIST_URIS.map(loadImage);
    const lampImg = loadImage(LAMP_DATA_URI);
    const moonCanvas = makeMoonCanvas();
    const desertScenery = buildDesertScenery();

    let heliSprite: HTMLCanvasElement | null = null;
    void loadBacksideHelicopterSprite()
      .then((sprite) => {
        heliSprite = sprite;
      })
      .catch(() => {
        // Ignore if asset fails
      });

    // Sky & map caches
    const stars: StarObj[] = Array.from({ length: 130 }, () => ({
      x: Math.random(),
      y: Math.random(),
      s: Math.random() < 0.2 ? 3 : 2,
      p: Math.random() * 6.28,
      sp: 0.8 + Math.random() * 2,
    }));

    const skyCache = new Map<number, HTMLCanvasElement>();
    const patCache = new Map<number, CanvasPattern | null>();
    const sandTile = makeSandTile();

    const tintCache = new Map<HTMLImageElement, Map<string, HTMLCanvasElement>>();
    const nimg = (im: HTMLImageElement, col: string): HTMLImageElement | HTMLCanvasElement => {
      if (!im.width) return im;
      let byColor = tintCache.get(im);
      if (!byColor) {
        byColor = new Map();
        tintCache.set(im, byColor);
      }
      let c = byColor.get(col);
      if (!c) {
        c = makeCanvas(im.width, im.height);
        const x = c.getContext('2d');
        if (x) {
          x.drawImage(im, 0, 0);
          x.globalCompositeOperation = 'multiply';
          x.fillStyle = col;
          x.fillRect(0, 0, c.width, c.height);
          x.globalCompositeOperation = 'destination-in';
          x.drawImage(im, 0, 0);
        }
        byColor.set(col, c);
      }
      return c;
    };

    // Viewport metrics
    let W = 0;
    let H = 0;
    let s = 1;
    let ox = 0;
    let oy = 0;
    let yp = 900;
    let f = 0.75;
    let pw0 = 180;

    const resize = () => {
      W = cv.width = window.innerWidth;
      H = cv.height = window.innerHeight;
      s = Math.max(W, H) / 1024;
      ox = (W - 1024 * s) / 2;
      oy = Math.min(0, Math.max(H - 1024 * s, 0.42 * H - 650 * s));
      yp = (H * 0.93 - oy) / s;
      f = Math.min(0.8, ((W / 2 / s) * 0.85) / 695);
      pw0 = f * 695 * 0.36;
    };
    resize();
    window.addEventListener('resize', resize);

    // Mutable engine state
    let menuFlag = true;
    let currentMap: MapConfig = MAPS[0];
    let clouds: CloudObj[] = buildClouds(currentMap);
    let me = 0;
    let tire = 1;
    let rIdx = 1;
    let rivalK: number = RIVAL_SPEEDS[1];
    let LEN = 6000;
    let heliOn = true;
    let wear = 0;
    let state: RaceState = 'count';
    let cd = 3.5;
    let go = 0;
    let tm = 0;
    let raceElapsedMs = 0;
    let shake = 0;
    let nitro = 100;
    let touchGas = false;
    let wind = 0;
    let t0 = 0;
    let mkAcc = 0;
    let bombHitBanner = 0;

    let cars: CarState[] = [];
    let trees: TreeObj[] = [];
    const marks: { z: number; u: number }[] = [];
    const sm: SmokeParticle[] = [];
    const dsm: DriftSmokeParticle[] = [];

    // Helicopter & bomb state
    let heli: HelicopterState = createInitialHelicopterState();
    let bombs: BombProjectile[] = [];
    let explosions: ExplosionEffect[] = [];
    let craters: BlastCrater[] = [];

    const initTrees = () => {
      trees = [];
      marks.length = 0;
      NT.forEach((n, row) => {
        for (let i = 0; i < n; i++) {
          trees.push(
            makeTree(
              row === 3 ? (i >> 1) * 30 + 8 : ((i + Math.random() * 0.6) * SPAN) / n,
              i % 2 ? 1 : -1,
              row
            )
          );
        }
      });
    };

    const reset = (i: number) => {
      me = i;
      setCarIdx(i);
      wear = 0;
      nitro = 100;
      state = 'count';
      cd = 3.5;
      go = 0;
      tm = 0;
      raceElapsedMs = 0;
      shake = 0;
      bombHitBanner = 0;

      const others = [0, 1, 2].filter((k) => k !== i);
      cars = [
        { k: i, d: 0, v: 0, u: 0, sv: 0, hit: 0, fin: null, tc: '#fc3', af: 0, flash: 0 } as CarState,
      ].concat(
        others.map((k, j) => ({
          k,
          d: 0,
          v: 0,
          u: j ? 0.65 : -0.65,
          sv: 0,
          tu: j ? 0.65 : -0.65,
          tt: 2,
          hit: 0,
          fin: null,
          af: 0,
          flash: 0,
          top: CARS[k].top * (0.94 + Math.random() * 0.05) * rivalK,
          tc: (['#e33', '#eee', '#4c4'] as const)[k],
        }))
      );

      initTrees();
      sm.length = 0;
      dsm.length = 0;
      heli = createInitialHelicopterState();
      bombs = [];
      explosions = [];
      craters = [];
    };

    const play = () => {
      sound.init();
      menuFlag = false;
      setInMenu(false);
      reset(me);
    };

    const startMap = (idx: number) => {
      currentMap = MAPS[idx] ?? MAPS[0];
      setMapIdx(currentMap.id);
      clouds = buildClouds(currentMap);
      play();
    };

    const openMenu = () => {
      menuFlag = true;
      setInMenu(true);
      setScreen('main');
      reset(me);
    };

    const cycleTire = () => {
      tire = (tire + 1) % 3;
      wear = 0;
      setTireIdx(tire);
      const p = cars.find((c) => c.k === me);
      if (p) p.v *= 0.7;
    };

    const toggleMute = () => {
      const m = sound.toggleMute();
      setMuted(m);
    };

    const toggleHeli = () => {
      heliOn = !heliOn;
      setHeliEnabled(heliOn);
      if (!heliOn) {
        heli = createInitialHelicopterState();
        bombs = [];
      }
    };

    const setRivalDifficulty = (idx: number) => {
      rIdx = idx;
      rivalK = RIVAL_SPEEDS[idx] ?? 1;
      setRivalIdx(idx);
      reset(me);
    };

    const updateRaceLen = (len: number) => {
      LEN = len;
      setRaceLen(len);
    };

    // Input state
    const K: Record<string, boolean> = {};
    const T = { L: false, R: false, B: false };

    apiRef.current = {
      reset,
      play,
      startMap,
      openMenu,
      cycleTire,
      toggleMute,
      toggleHeli,
      setRivalIdx: setRivalDifficulty,
      setRaceLen: updateRaceLen,
      setTouchKey: (key, down) => {
        if (down) touchGas = true;
        T[key] = down;
      },
    };

    const onKeyDown = (e: KeyboardEvent) => {
      sound.init();
      K[e.code] = true;
      if (!menuFlag) {
        if (e.code === 'Digit1') reset(0);
        if (e.code === 'Digit2') reset(1);
        if (e.code === 'Digit3') reset(2);
        if (e.code === 'Escape') openMenu();
      }
      if (menuFlag && e.code === 'Enter') play();
      if (state === 'done' && (e.code === 'Enter' || e.code === 'Space')) reset(me);
      if (e.code === 'KeyT') cycleTire();
      if (e.code === 'KeyM') toggleMute();
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      K[e.code] = false;
    };

    const onUnlockAudio = () => sound.init();
    const onTouchStart = () => {
      sound.init();
      setTouchUiVisible(true);
    };
    const onCanvasPointerDown = () => {
      sound.init();
      if (state === 'done') reset(me);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onUnlockAudio);
    window.addEventListener('touchstart', onTouchStart, { once: true });
    cv.addEventListener('pointerdown', onCanvasPointerDown);

    const emitSmoke = (
      x1: number,
      x2: number,
      ey: number,
      k: number,
      c: CarState,
      dt: number,
      bst: boolean
    ) => {
      const pl = c.k === me;
      let n = ((pl ? 20 : 8) + c.v * (pl ? 0.2 : 0.1)) * dt;
      n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        sm.push({
          x: (i & 1 ? x1 : x2) + (Math.random() - 0.5) * 3 * k,
          y: ey,
          vx: (Math.random() - 0.5) * 16 * k + wind * 10 * k,
          vy: (-12 + c.v * 0.5) * k * (0.7 + Math.random() * 0.6),
          k,
          age: 0,
          life: 0.6 + Math.random() * 0.6,
          b: bst,
        });
      }
      if (sm.length > 320) sm.splice(0, sm.length - 320);
    };

    const updSmoke = (dt: number) => {
      for (let i = sm.length - 1; i >= 0; i--) {
        const p = sm[i];
        p.age += dt;
        if (p.age > p.life) {
          sm.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;
        const a = p.age / p.life;
        const gz = Math.max(2, Math.round(4 * p.k));
        const sz = Math.max(gz, Math.round(((3 + a * 18) * p.k) / gz) * gz);
        const x = Math.round(p.x / gz) * gz;
        const y = Math.round(p.y / gz) * gz;
        const v = (110 + a * 110) | 0;
        let col = `${v},${v},${v + 8}`;
        if (p.fire && a < 0.45) {
          col = a < 0.16 ? '255,240,140' : '255,115,35';
        } else if (p.b && a < 0.3) {
          col = '255,160,60';
        }
        g.fillStyle = `rgba(${col},${(0.65 * (1 - a)).toFixed(2)})`;
        g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      }
    };

    const dsEmit = (x: number, y: number, k: number, sg: number, v: number, n: number) => {
      for (let i = 0; i < n; i++) {
        dsm.push({
          x: x + (Math.random() - 0.5) * 10 * k,
          y: y + (Math.random() - 0.5) * 6 * k,
          vx: -sg * (70 + v * 0.28 + Math.random() * 50) * k,
          vy: (40 + v * 0.55 + Math.random() * 40) * k,
          r: (7 + Math.random() * 4) * k,
          gr: (30 + Math.random() * 14) * k,
          age: 0,
          life: 0.75 + Math.random() * 0.45,
          k,
        });
      }
      if (dsm.length > 240) dsm.splice(0, dsm.length - 240);
    };

    const dsUpd = (dt: number) => {
      for (let i = dsm.length - 1; i >= 0; i--) {
        const p = dsm[i];
        p.age += dt;
        if (p.age > p.life) {
          dsm.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;
        const a = p.age / p.life;
        const r = p.r + p.gr * a;
        const gz = Math.max(2, Math.round(3 * p.k));
        const al = Math.min(1, a * 5) * (1 - a) * 0.95;
        g.fillStyle = `rgba(250,250,255,${al.toFixed(2)})`;
        for (let dy = -r; dy <= r; dy += gz) {
          const hw = Math.sqrt(Math.max(0, r * r - dy * dy));
          g.fillRect(
            Math.round((p.x - hw) / gz) * gz,
            Math.round((p.y + dy) / gz) * gz,
            Math.round((2 * hw) / gz) * gz + gz,
            gz
          );
        }
        g.fillStyle = `rgba(188,196,216,${(al * 0.55).toFixed(2)})`;
        for (let dy = r * 0.2; dy <= r; dy += gz) {
          const hw = Math.sqrt(Math.max(0, r * r - dy * dy)) * 0.8;
          g.fillRect(
            Math.round((p.x - hw) / gz) * gz,
            Math.round((p.y + dy) / gz) * gz,
            Math.round((2 * hw) / gz) * gz + gz,
            gz
          );
        }
      }
    };

    reset(0);

    let rafId = 0;
    const frame = (ts: number) => {
      const dt = Math.min(0.05, (ts - t0) / 1000 || 0);
      t0 = ts;

      const P = cars.find((c) => c.k === me) ?? cars[0];
      const C = CARS[me];
      const TR = TIRES[tire];
      const GR = C.grip * TR.grip * (1 - (0.4 * wear) / 100);

      if (menuFlag) {
        state = 'count';
        cd = 3.5;
        go = 0;
      } else if (state === 'count') {
        cd -= dt;
        if (cd <= 0.5) {
          state = 'race';
          go = 1;
        }
      }

      go = Math.max(0, go - dt);
      if (!menuFlag && state !== 'count') {
        raceElapsedMs += dt * 1000;
      }

      const act = state === 'race' && !P.fin;
      const up = Boolean(K.ArrowUp || K.KeyW || touchGas) && act;
      const dn = Boolean(K.ArrowDown || K.KeyS) && act;
      const sh = Boolean(K.ShiftLeft || K.ShiftRight || T.B) && act;
      const steer =
        (K.ArrowRight || K.KeyD || T.R ? 1 : 0) -
        (K.ArrowLeft || K.KeyA || T.L ? 1 : 0);

      const boost = sh && nitro > 0 && P.v > 20;
      if (boost) nitro = Math.max(0, nitro - 30 * dt);
      else nitro = Math.min(100, nitro + 8 * dt);

      const max = C.top * (0.97 + 0.03 * TR.grip) + (boost ? 55 : 0);
      if (up) P.v += (boost ? 110 : 60) * C.acc * dt * (1 - P.v / (max + 40));
      else P.v -= (act ? 22 : 55) * dt;
      if (dn) P.v -= 130 * dt;
      if (P.v > max) P.v -= 80 * dt;
      P.v = Math.max(0, P.v);

      const off = Math.abs(P.u) > 1;
      if (off && P.v > 70) P.v -= (C.grip > 1.2 ? 60 : 150) * dt;

      const drT = act && steer && P.v > 95 ? steer * Math.min(1, (P.v - 95) / 55) : 0;
      const d0 = P.dr || 0;
      const ctr = Boolean(
        drT && Math.abs(d0) > 0.12 && Math.sign(drT) !== Math.sign(d0)
      );
      P.dr = d0 + ((ctr ? 0 : drT) - d0) * Math.min(1, dt * (ctr ? 9 : drT ? 3.2 : 1.6));
      const dA = Math.abs(P.dr);

      if (ctr) P.cs = 0.4;
      P.cs = Math.max(0, (P.cs || 0) - dt);
      if (dA > 0.55) P.big = 1;
      if (P.big && dA < 0.15) {
        P.big = 0;
        if (P.cs > 0) {
          nitro = Math.min(100, nitro + 10);
          P.recT = 1.4;
        }
      }

      P.dd = dA > 0.6 ? (P.dd || 0) + dt : 0;
      if (P.dd > 2.2 && act) P.v -= 45 * dt;
      P.recT = Math.max(0, (P.recT || 0) - dt);
      if (P.flash && P.flash > 0) P.flash = Math.max(0, P.flash - dt);
      bombHitBanner = Math.max(0, bombHitBanner - dt);

      const latMax =
        (1.9 - (0.7 * Math.min(P.v, 250)) / 250) *
        Math.min(1.25, GR) *
        (1 + 0.18 * dA);
      const tg = act ? steer * latMax * Math.min(1, P.v / 30) : 0;
      P.sv += (tg - P.sv) * Math.min(1, dt * (steer ? 10 : dA > 0.25 ? 4.5 : 16));
      P.u += P.sv * dt + (P.dr || 0) * 0.22 * Math.min(1, P.v / 150) * dt;

      if (dA > 0.3 && act) {
        P.v -= 16 * dA * dt;
        nitro = Math.min(100, nitro + 12 * dA * dt);
      }

      mkAcc += (P.v / 3.6) * dt;
      if (dA > 0.35 && P.v > 60 && act) {
        while (mkAcc > 0.8) {
          mkAcc -= 0.8;
          marks.push({ z: P.d, u: P.u - 0.13 }, { z: P.d, u: P.u + 0.13 });
          if (marks.length > 360) marks.splice(0, 2);
        }
      } else {
        mkAcc = 0;
      }

      if (P.u > 1.08) {
        P.u = 1.08;
        P.sv = -Math.abs(P.sv) * 0.3;
      }
      if (P.u < -1.08) {
        P.u = -1.08;
        P.sv = Math.abs(P.sv) * 0.3;
      }
      if (act) {
        wear = Math.min(
          100,
          wear + dt * TR.w * (P.v / 200) * (0.5 + Math.abs(P.sv) * 0.8 + (off ? 1 : 0))
        );
      }

      // Rival AI update (with slight evasive swerve from nearby bomb reticles)
      for (const c of cars) {
        if (c === P) continue;
        if (state === 'count' || menuFlag) {
          c.sv = 0;
          c.v = 0;
          continue;
        }
        c.tt = (c.tt ?? 0) - dt;
        if (c.tt <= 0) {
          c.tt = 2 + Math.random() * 3;
          c.tu = [-0.65, 0, 0.65][(Math.random() * 3) | 0];
        }
        for (const b of bombs) {
          if (Math.abs(b.targetD - c.d) < 32 && Math.abs(b.targetU - (c.tu ?? c.u)) < 0.36) {
            if (Math.random() < 0.08) {
              c.tu = b.targetU > 0 ? -0.65 : 0.65;
              c.tt = 1.1;
            }
          }
        }
        for (const o of cars) {
          if (o === c) continue;
          const dd = o.d - c.d;
          if (dd > 0 && dd < 30 && Math.abs(o.u - (c.tu ?? 0)) < 0.45) {
            c.tu = o.u > 0.2 ? -0.65 : o.u < -0.2 ? 0.65 : c.u > 0 ? 0.65 : -0.65;
            c.tt = 1.5;
          }
        }
        const band = Math.max(-0.06, Math.min(0.08, (P.d - c.d) / 800));
        const vt = (c.top ?? 280) * (1 + band);
        c.v += (vt - c.v) * Math.min(1, dt * 0.7);
        const tu = c.tu ?? 0;
        c.sv +=
          (Math.sign(tu - c.u) * Math.min(1, Math.abs(tu - c.u) * 3) * 1.1 - c.sv) *
          Math.min(1, dt * 6);
        c.u += c.sv * dt;
        c.u = Math.max(-0.95, Math.min(0.95, c.u));
      }

      for (const c of cars) {
        c.d += (c.v / 3.6) * dt;
        c.hit -= dt;
        if (!c.fin && c.d >= LEN) c.fin = tm;
        c.tr = c.tr || [];
        c.ta = (c.ta || 0) + (c.v / 3.6) * dt;
        while (c.ta > 1.2) {
          c.ta -= 1.2;
          c.tr.push({ z: c.d, u: c.u });
          if (c.tr.length > 90) c.tr.shift();
        }
      }

      if (state === 'race') {
        tm += dt;
        if (P.fin) state = 'done';
      }

      // Car-to-car collisions
      for (let i = 0; i < 3; i++) {
        for (let j = i + 1; j < 3; j++) {
          const a = cars[i];
          const b = cars[j];
          const dz = a.d - b.d;
          if (Math.abs(dz) < 6 && Math.abs(a.u - b.u) < 0.32) {
            const bk = dz < 0 ? a : b;
            const fr = dz < 0 ? b : a;
            const sg = a.u < b.u ? -1 : 1;
            if (bk.hit <= 0) {
              bk.v *= 0.85;
              bk.hit = 0.5;
              if (a === P || b === P) {
                shake = 0.3;
                sound.thump();
              }
            }
            bk.d = Math.min(bk.d, fr.d - 5.9);
            a.u += sg * 0.03;
            b.u -= sg * 0.03;
            a.sv = sg * 0.6;
            b.sv = -sg * 0.6;
          }
        }
      }

      // Helicopter airborne attack system (15s initial arrival, 20s attack, 20s return)
      const heliIntensity = stepHelicopterSystem({
        dt,
        racing: !menuFlag && state === 'race',
        enabled: heliOn,
        player: P,
        cars,
        heli,
        bombs,
        explosions,
        craters,
        smoke: sm,
        sound,
        onPlayerBombHit: () => {
          shake = Math.max(shake, 0.7);
          wear = Math.min(100, wear + 12);
          nitro = Math.max(0, nitro - 20);
          bombHitBanner = 1.6;
        },
        projCtx: { Z0, YH, yp, CX, f, hwI, pw0 },
      });

      shake = Math.max(0, shake - dt);

      const skid =
        P.v > 80 && (Math.abs(P.sv) > 1.2 || off || Math.abs(P.dr || 0) > 0.35);

      sound.update({
        velocity: P.v,
        active: act,
        gas: up,
        boost,
        skid,
        heliIntensity,
      });

      // === RENDER SCENE ===
      g.fillStyle = '#1d2a1f';
      g.fillRect(0, 0, W, H);
      g.save();
      g.translate(
        ox + (shake > 0 ? (Math.random() - 0.5) * 14 * shake : 0),
        oy + (shake > 0 ? (Math.random() - 0.5) * 8 * shake : 0)
      );
      g.scale(s, s);
      g.imageSmoothingEnabled = false;

      const tt = ts / 1000;
      wind = Math.sin(tt * 0.7) * 0.5 + Math.sin(tt * 1.9) * 0.3;

      const yTop = -oy / s;
      const xL = -ox / s;
      const vw = W / s;

      // Sky
      if (currentMap.pix && currentMap.pal) {
        let skyCanvas = skyCache.get(currentMap.id);
        if (!skyCanvas) {
          skyCanvas = pixSky(currentMap.pal);
          skyCache.set(currentMap.id, skyCanvas);
        }
        g.imageSmoothingEnabled = false;
        g.drawImage(skyCanvas, 0, yTop - 2, 1024, 650 - yTop + 4);
        g.fillStyle = currentMap.pal[currentMap.pal.length - 1];
        g.fillRect(0, 648, 1024, 60);
      } else if (currentMap.sky) {
        const sg = g.createLinearGradient(0, yTop, 0, 650);
        currentMap.sky.forEach((col, i) =>
          sg.addColorStop(i / (currentMap.sky!.length - 1), col)
        );
        g.fillStyle = sg;
        g.fillRect(0, 0, 1024, 700);
      }

      // Stars
      if (currentMap.stars) {
        for (const st of stars) {
          const sy = yTop + st.y * (630 - yTop);
          g.globalAlpha =
            (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tt * st.sp + st.p))) *
            (1 - st.y * 0.75);
          g.fillStyle = st.s === 3 ? '#cfe0ff' : '#fff';
          g.fillRect(Math.round(xL + st.x * vw), Math.round(sy), st.s, st.s);
        }
        g.globalAlpha = 1;
      }

      // Moon & glow
      if (currentMap.moon) {
        const mx = xL + vw * 0.76;
        const my = yTop + (650 - yTop) * 0.3;
        const mr = Math.max(
          80,
          Math.min(160, Math.round((Math.min(vw, 650 - yTop) * 0.5) / 40) * 40)
        );
        const hg = g.createRadialGradient(mx, my, 0, mx, my, mr * 2.2);
        hg.addColorStop(0, 'rgba(190,210,255,.28)');
        hg.addColorStop(1, 'rgba(190,210,255,0)');
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = hg;
        g.fillRect(mx - mr * 2.2, my - mr * 2.2, mr * 4.4, mr * 4.4);
        g.globalCompositeOperation = 'source-over';
        g.imageSmoothingEnabled = false;
        g.drawImage(moonCanvas, Math.round(mx - mr / 2), Math.round(my - mr / 2), mr, mr);
      }

      // Sun
      if (currentMap.sun) {
        drawSun(g, currentMap.sun, xL, vw, yTop);
      }

      // Clouds
      for (const cl of clouds) {
        cl.x += cl.vx * (1 + 0.25 * Math.sin(tt * 0.3 + cl.ph)) * dt;
        if (cl.x > 1060) cl.x = -cl.w - Math.random() * 150;
        g.globalAlpha = cl.a;
        g.drawImage(
          cl.im,
          Math.round(cl.x),
          Math.round(
            yTop + ((cl.y - 30) / 370) * (560 - yTop) + Math.sin(tt * 0.2 + cl.ph) * 3
          ),
          cl.w,
          cl.h
        );
      }
      g.globalAlpha = 1;

      // Desert mountain silhouette strip
      if (currentMap.strip && hzI.width) {
        const wS = 1130;
        const hS = (wS * hzI.height) / hzI.width;
        g.imageSmoothingEnabled = false;
        g.drawImage(hzI, (1024 - wS) / 2, YH - hS, wS, hS);
      }

      // Ground terrain & repeating scrolled pattern
      {
        let TW = 1376;
        let LW = 30;
        let THm = TH;
        let pat: CanvasPattern | null = null;

        if (currentMap.ground === 'green') {
          if (bgI.width) {
            const gI = currentMap.tint ? nimg(bgI, currentMap.tint) : bgI;
            g.imageSmoothingEnabled = true;
            g.drawImage(gI, 0, 650 - GH * 0.7442, 1024, 768 * 0.7442);
            g.imageSmoothingEnabled = false;
            pat = patCache.get(currentMap.id) ?? null;
            if (!pat) {
              const gt = makeCanvas(1376, TH);
              const gtCtx = gt.getContext('2d');
              if (gtCtx) gtCtx.drawImage(gI, 0, -(GH + 6));
              pat = g.createPattern(gt, 'repeat');
              patCache.set(currentMap.id, pat);
            }
          }
        } else {
          if (currentMap.gnd) {
            const sgr = g.createLinearGradient(0, 650, 0, 1030);
            sgr.addColorStop(0, currentMap.gnd[0]);
            sgr.addColorStop(1, currentMap.gnd[1]);
            g.fillStyle = sgr;
            g.fillRect(0, 650, 1024, 382);
          }
          pat = patCache.get(currentMap.id) ?? null;
          if (!pat) {
            pat = g.createPattern(sandTile, 'repeat');
            patCache.set(currentMap.id, pat);
          }
          TW = 256;
          LW = 7;
          THm = 256;
        }

        if (pat) {
          const pxm = TW / LW;
          const rpm = 8.5;
          for (let y = YH + 6; y < 1030; y++) {
            const kk = (y - YH) / (yp - YH);
            const wz = P.d + Z0 / kk - Z0;
            const tr = Math.floor(wz * rpm) % THm;
            const sx = hwI(y) / 5 / pxm;
            pat.setTransform(new DOMMatrix([sx, 0, 0, 1, CX - (TW / 2) * sx, y - tr]));
            g.globalAlpha = Math.min(1, (y - YH - 6) / 60);
            g.fillStyle = pat;
            g.fillRect(0, y, 1024, 1.3);
          }
          g.globalAlpha = 1;
        }
      }

      // Road asphalt & curbs
      for (let y = YH + 1; y < 1030; y++) {
        const kk = (y - YH) / (yp - YH);
        const wz = P.d + Z0 / kk - Z0;
        const h = hwI(y);
        const st = Math.floor(wz / 5) & 1;
        const e = Math.max(1, h * 0.012);
        g.globalAlpha = Math.min(1, (y - YH) / 20);
        g.fillStyle = currentMap.road.a[st ? 0 : 1];
        g.fillRect(CX - h, y, 2 * h, 1.3);
        g.fillStyle = currentMap.road.c[st ? 0 : 1];
        g.fillRect(CX - h, y, h * 0.07, 1.3);
        g.fillRect(CX + h * 0.93, y, h * 0.07, 1.3);
        g.fillStyle = currentMap.road.e;
        g.fillRect(CX - h * 0.88, y, e, 1.3);
        g.fillRect(CX + h * 0.88 - e, y, e, 1.3);
        g.fillStyle = currentMap.road.b;
        g.fillRect(CX - h - e * 1.6, y, e * 1.6, 1.3);
        g.fillRect(CX + h, y, e * 1.6, 1.3);
      }
      g.globalAlpha = 1;

      // Center dashed lane dividers
      {
        const dj = Math.floor((P.d - Z0 * 0.5) / 12);
        g.fillStyle = currentMap.road.d;
        for (let j = dj; j < dj + 40; j++) {
          const s0 = j * 12;
          const Za = Math.max(Z0 * 0.5, s0 - P.d + Z0);
          const Zb = s0 + 6 - P.d + Z0;
          if (Zb <= Z0 * 0.5) continue;
          const ya = YH + ((yp - YH) * Z0) / Za;
          const yb = YH + ((yp - YH) * Z0) / Zb;
          const ha = Math.max(0.4, (13 * Z0) / Za);
          const hb = Math.max(0.4, (13 * Z0) / Zb);
          g.beginPath();
          g.moveTo(CX - ha, ya);
          g.lineTo(CX + ha, ya);
          g.lineTo(CX + hb, yb);
          g.lineTo(CX - hb, yb);
          g.fill();
        }
      }

      // Car tire motion trails
      for (const c of cars) {
        const tr = c.tr;
        if (!tr || tr.length < 2) continue;
        g.fillStyle =
          c === P && Math.abs(P.dr || 0) > 0.35
            ? 'rgba(8,8,12,.4)'
            : 'rgba(8,8,12,.22)';
        for (const sd of [-0.13, 0.13]) {
          for (let i = 1; i < tr.length; i++) {
            const a = tr[i - 1];
            const b = tr[i];
            const Za = a.z - P.d + Z0;
            const Zb = b.z - P.d + Z0;
            if (Za < Z0 * 0.4 || Zb < Z0 * 0.4 || Zb > Z0 + 400) continue;
            const ka = Z0 / Za;
            const kb = Z0 / Zb;
            const ya = YH + (yp - YH) * ka;
            const yb = YH + (yp - YH) * kb;
            const xa = CX + (a.u + sd) * f * hwI(ya);
            const xb = CX + (b.u + sd) * f * hwI(yb);
            const wa = Math.max(0.8, 4 * ka);
            const wb = Math.max(0.8, 4 * kb);
            g.beginPath();
            g.moveTo(xa - wa, ya);
            g.lineTo(xa + wa, ya);
            g.lineTo(xb + wb, yb);
            g.lineTo(xb - wb, yb);
            g.fill();
          }
        }
      }

      // Drift marks
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i];
        if (m.z < P.d - 6) {
          marks.splice(i, 1);
          continue;
        }
        const Z = m.z - P.d + Z0;
        if (Z > Z0 + 300) continue;
        const k = Z0 / Z;
        const y = YH + (yp - YH) * k;
        const x = CX + m.u * f * hwI(y);
        g.fillStyle = 'rgba(20,20,24,.55)';
        g.fillRect(
          x - Math.max(1, 5 * k),
          y - Math.max(0.8, 3 * k),
          Math.max(2, 10 * k),
          Math.max(1.6, 6 * k)
        );
      }

      // Bomb blast craters, incoming target reticles & explosion shockwaves
      drawBombCratersAndReticles({
        g,
        heli,
        bombs,
        explosions,
        craters,
        heliSprite,
        player: P,
        Z0,
        YH,
        yp,
        CX,
        f,
        hwI,
        pw0,
      });

      // Finish line
      const fl = LEN - P.d;
      if (fl > 0 && fl < 400) {
        const Z = fl + Z0;
        const y = YH + ((yp - YH) * Z0) / Z;
        const h = hwI(y) * 0.97;
        g.fillStyle = '#fff';
        g.fillRect(
          CX - h,
          y - Math.max(2, (10 * Z0) / Z),
          2 * h,
          Math.max(3, (12 * Z0) / Z)
        );
      }

      // Roadside scenery (trees, cacti/desert props, street lamps)
      for (const t of trees) {
        if (t.z < P.d - 10) Object.assign(t, makeTree(t.z + SPAN, t.side, t.row));
      }
      trees.sort((a, b) => b.z - a.z);

      const lampDraw = (t: TreeObj, d: number) => {
        const k = Z0 / (Z0 + d);
        const y = YH + (yp - YH) * k;
        const h = 520 * k;
        if (!lampImg.width || h < 3) return;
        const w = (h * lampImg.width) / lampImg.height;
        const x = CX + t.side * (hwI(y) * 1.1 + w * 0.4);
        if (x < -w || x > 1024 + w) return;
        g.globalAlpha = Math.min(1, (440 - d) / 100);
        g.imageSmoothingEnabled = h < 200;
        g.save();
        g.translate(x, y);
        g.fillStyle = 'rgba(0,0,0,.2)';
        g.beginPath();
        g.ellipse(0, 0, w * 0.5, Math.max(1, h * 0.02), 0, 0, 7);
        g.fill();
        g.drawImage(lampImg, -w / 2, -h, w, h);
        g.restore();

        if (!currentMap.glow) return;
        const gl = h * 0.9;
        const gy = y - h * (1 - LH);
        const rg = g.createRadialGradient(x, gy, 0, x, gy, gl);
        rg.addColorStop(
          0,
          `rgba(255,214,140,${(0.62 + 0.08 * Math.sin(tt * 5 + t.z)).toFixed(2)})`
        );
        rg.addColorStop(1, 'rgba(255,214,140,0)');
        g.fillStyle = rg;
        g.globalCompositeOperation = 'lighter';
        g.fillRect(x - gl, gy - gl, gl * 2, gl * 2);

        g.save();
        g.translate(x - t.side * hwI(y) * 0.5, y);
        g.scale(1, 0.14);
        const pr = g.createRadialGradient(0, 0, 0, 0, 0, h * 0.6);
        pr.addColorStop(0, 'rgba(255,214,140,.42)');
        pr.addColorStop(1, 'rgba(255,214,140,0)');
        g.fillStyle = pr;
        g.beginPath();
        g.arc(0, 0, h * 0.6, 0, 7);
        g.fill();
        g.restore();
        g.globalCompositeOperation = 'source-over';
      };

      const drawTree = (t: TreeObj) => {
        const d = t.z - P.d;
        if (d < -10 || d > 440) return;
        if (t.row === 3) {
          if (currentMap.lamps) lampDraw(t, d);
          return;
        }
        const k = Z0 / (Z0 + d);
        const y = YH + (yp - YH) * k;

        let sp: HTMLImageElement | HTMLCanvasElement;
        let hb = 640;
        if (currentMap.scen === 'pine') {
          const baseImg = (t.row === 2 ? palmDist : palmNear)[t.sp & 1];
          sp = currentMap.pine ? nimg(baseImg, currentMap.pine) : baseImg;
        } else {
          const props = desertScenery[t.row];
          if (!props.length) return;
          const q = props[t.sp % props.length];
          sp = q.im;
          hb = q.h;
        }

        const h = hb * k * t.sc;
        if (!sp.width || h < 3) return;
        const w = (h * sp.width) / sp.height;
        const x = CX + t.side * (hwI(y) * (1.05 + t.off) + w * 0.45);
        if (x < -w || x > 1024 + w) return;
        g.globalAlpha = Math.min(1, (440 - d) / 100);
        g.imageSmoothingEnabled = h < 260;
        g.save();
        g.translate(x, y);
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.beginPath();
        g.ellipse(0, 0, w * 0.42, Math.max(1, h * 0.025), 0, 0, 7);
        g.fill();
        g.transform(
          1,
          0,
          0.004 + 0.008 * wind + 0.005 * Math.sin(tt * 1.5 + t.ph + t.z * 0.02),
          1,
          0,
          0
        );
        g.drawImage(sp, -w / 2, -h, w, h);
        g.restore();
      };

      for (const t of trees) if (t.z - P.d > 100) drawTree(t);

      // Horizon atmospheric fog
      g.globalAlpha = 1;
      const fg = g.createRadialGradient(CX, YH, 0, CX, YH, 380);
      fg.addColorStop(0, currentMap.fog[0]);
      fg.addColorStop(0.5, currentMap.fog[1]);
      fg.addColorStop(1, currentMap.fog[2]);
      g.fillStyle = fg;
      g.fillRect(0, 250, 1024, 560);

      for (const t of trees) if (t.z - P.d <= 100) drawTree(t);

      g.globalAlpha = 1;
      g.imageSmoothingEnabled = false;

      // Cars sorted far-to-near
      for (const c of cars.slice().sort((a, b) => b.d - a.d)) {
        const d = c.d - P.d;
        if (d < -6 || d > 420) continue;
        const k = Z0 / (Z0 + d);
        const y = YH + (yp - YH) * k;
        const x = CX + c.u * f * hwI(y);
        const w = pw0 * k;
        const im = carImgs[c.k];
        if (!im.width) continue;
        const h = (w * im.height) / im.width;
        const pl = c === P;

        const dd = P.dr || 0;
        const yw = pl
          ? Math.max(Math.abs(dd), Math.min(0.38, Math.abs(P.sv) * 0.2))
          : Math.min(0.38, Math.abs(c.sv) * 0.25);
        const sgn =
          (pl
            ? Math.abs(dd) > 0.15
              ? Math.sign(dd)
              : Math.sign(P.sv)
            : Math.sign(c.sv)) || 1;
        const tf = yw < 0.18 ? 0 : 1;
        c.af = c.af || 0;
        c.af += Math.sign(tf - c.af) * Math.min(Math.abs(tf - c.af), dt * 14);
        const fr = Math.round(c.af);

        g.save();
        g.translate(x, y - (pl && P.v > 5 ? Math.random() * 2 : 0));
        g.rotate(c.sv * 0.03);

        if (pl && skid) {
          g.fillStyle = '#e6e6e6';
          for (let q = 0; q < 6; q++) {
            g.globalAlpha = 0.15 + Math.random() * 0.25;
            g.beginPath();
            g.arc(
              (Math.random() < 0.5 ? -1 : 1) * w * 0.35 + (Math.random() - 0.5) * 20,
              -Math.random() * 30,
              6 + Math.random() * 10,
              0,
              7
            );
            g.fill();
          }
          g.globalAlpha = 1;
        }

        if (pl && boost) {
          g.fillStyle = '#ff7a1a';
          g.globalAlpha = 0.8;
          for (let q = -1; q <= 1; q += 2) {
            g.beginPath();
            g.ellipse(
              q * w * 0.25,
              -8,
              w * 0.05,
              w * 0.16 * (0.7 + Math.random() * 0.5),
              0,
              0,
              7
            );
            g.fill();
          }
          g.globalAlpha = 1;
        }

        g.fillStyle = '#0007';
        g.beginPath();
        g.ellipse(0, 0, w * 0.55, Math.max(3, 10 * k), 0, 0, 7);
        g.fill();

        if (c.hit > 0.45 && Math.floor(tt * 20) % 2 === 0) {
          g.globalAlpha = 0.72;
        }
        if (fr >= 1) {
          g.save();
          g.transform(1, 0, -sgn * 0.1, 1, 0, 0);
          g.drawImage(im, -w / 2, -h, w, h);
          g.restore();
        } else {
          g.drawImage(im, -w / 2, -h, w, h);
        }
        g.restore();

        if (pl && Math.abs(P.dr || 0) > 0.35 && P.v > 60 && act) {
          const nE = 70 * dt;
          const n = Math.floor(nE) + (Math.random() < nE % 1 ? 1 : 0);
          dsEmit(x - w * 0.45, y - h * 0.04, k, sgn, P.v, n);
          dsEmit(x + w * 0.45, y - h * 0.04, k, sgn, P.v, n);
        }

        const ex = EXHAUST_OFFSETS[c.k];
        emitSmoke(
          x - w / 2 + w * ex[0],
          x - w / 2 + w * ex[1],
          y - h * ex[2],
          k,
          c,
          dt,
          pl && boost
        );
      }

      updSmoke(dt);
      dsUpd(dt);

      // Helicopter backside sprite & falling bombs in sky
      drawHelicopterAndBombs({
        g,
        heli,
        bombs,
        explosions,
        craters,
        heliSprite,
        player: P,
        Z0,
        YH,
        yp,
        CX,
        f,
        hwI,
        pw0,
        yTop,
      });

      g.restore();

      // === SCREEN-SPACE HUD ===
      const rk = 1 + cars.filter((c) => c !== P && c.d > P.d).length;
      const ah = cars
        .filter((c) => c !== P && c.d > P.d)
        .map((c) => c.d - P.d)
        .sort((a, b) => a - b)[0];
      const bh = cars
        .filter((c) => c !== P && c.d <= P.d)
        .map((c) => P.d - c.d)
        .sort((a, b) => a - b)[0];

      if (!menuFlag) {
        g.fillStyle = '#0008';
        g.fillRect(8, 8, 210, 172);
        g.fillStyle = '#fff';
        g.font = '700 34px system-ui';
        g.fillText(String(Math.round(P.v)), 18, 46);
        g.font = '600 12px system-ui';
        g.fillText(`km/h   GEAR ${Math.min(6, 1 + Math.floor(P.v / 40))}   ${C.n}`, 86, 44);
        g.fillText(
          `P${rk}/3   ${ah != null ? `ahead ${Math.round(ah)}m` : 'leading'}${bh != null ? ` · behind ${Math.round(bh)}m` : ''}`,
          18,
          66
        );
        const ft = P.fin || tm;
        g.fillText(
          `Time ${Math.floor(ft / 60)}:${ft % 60 < 10 ? '0' : ''}${(ft % 60).toFixed(1)}`,
          18,
          84
        );

        g.fillStyle = '#333';
        g.fillRect(18, 96, 180, 10);
        g.fillStyle = boost ? '#ff7a1a' : '#35c0ff';
        g.fillRect(18, 96, 1.8 * nitro, 10);
        g.fillStyle = '#fff';
        g.font = '700 9px system-ui';
        g.fillText(`NITRO ${Math.round(nitro)}%`, 22, 105);

        if (Math.abs(P.dr || 0) > 0.4) {
          g.fillStyle = (P.dd || 0) > 1.5 ? '#ff5040' : '#ffb020';
          g.font = '800 13px system-ui';
          g.fillText((P.dd || 0) > 1.5 ? 'COUNTER-STEER!' : 'DRIFT +NITRO', 100, 26);
        }

        g.fillStyle = '#333';
        g.fillRect(18, 112, 180, 8);
        g.fillStyle = wear > 70 ? '#e33' : '#7c4';
        g.fillRect(18, 112, 1.8 * (100 - wear), 8);
        g.fillStyle = '#fff';
        g.font = '600 11px system-ui';
        g.fillText(`Tires: ${TR.n} ${Math.round(100 - wear)}%`, 18, 134);

        g.fillStyle = '#555';
        g.fillRect(18, 154, 180, 3);
        g.fillRect(196, 148, 3, 15);
        for (const c of cars) {
          g.fillStyle = DOT[c.k];
          g.beginPath();
          g.arc(18 + 180 * Math.min(1, c.d / LEN), 155.5, c === P ? 6 : 4, 0, 7);
          g.fill();
          if (c === P) {
            g.strokeStyle = '#fff';
            g.stroke();
          }
        }
        g.fillStyle = '#fff';
        g.font = '600 11px system-ui';
        g.fillText(`${Math.max(0, Math.round(LEN - P.d))} m to finish`, 18, 174);

        // Helicopter Airspace Status Box below main HUD
        if (heliOn) {
          const isHot = heli.phase === 'entering' || heli.phase === 'attacking';
          const blink = Math.sin(tt * 10) > 0;
          g.fillStyle = isHot
            ? blink
              ? 'rgba(120, 20, 20, 0.86)'
              : 'rgba(65, 16, 16, 0.86)'
            : '#0008';
          g.fillRect(8, 186, 210, 38);
          if (isHot) {
            g.strokeStyle = '#ff5240';
            g.lineWidth = 1.5;
            g.strokeRect(8.5, 186.5, 209, 37);
          }
          g.font = '700 11px system-ui';
          g.fillStyle = isHot ? '#ffd23a' : '#9fb4ff';
          if (heli.phase === 'waiting') {
            g.fillText(`CHOPPER ARRIVES: ${formatSec(heli.nextArrivalIn)}`, 18, 204);
            g.font = '600 10px system-ui';
            g.fillStyle = '#cbd5e1';
            g.fillText(
              `Airspace clear · ${HELI_ATTACK_SEC}s strike at ${formatSec(HELI_FIRST_WAIT_SEC)}`,
              18,
              218
            );
          } else if (heli.phase === 'cooldown') {
            g.fillText(`CHOPPER RETURNS: ${formatSec(heli.nextArrivalIn)}`, 18, 204);
            g.font = '600 10px system-ui';
            g.fillStyle = '#cbd5e1';
            g.fillText(
              `${HELI_RETURN_SEC}s break · stay ready to dodge`,
              18,
              218
            );
          } else if (heli.phase === 'entering') {
            g.fillText('⚠ CHOPPER INBOUND!', 18, 204);
            g.font = '600 10px system-ui';
            g.fillStyle = '#fff';
            g.fillText('Watch road reticles to dodge bombs', 18, 218);
          } else if (heli.phase === 'attacking') {
            g.fillText(
              `⚠ AIR RAID: ${Math.max(0, heli.attackRemaining).toFixed(1)}s`,
              18,
              204
            );
            g.fillStyle = '#3b0d0c';
            g.fillRect(18, 211, 180, 6);
            g.fillStyle = '#ff5240';
            g.fillRect(
              18,
              211,
              180 * Math.max(0, heli.attackRemaining / HELI_ATTACK_SEC),
              6
            );
          } else {
            g.fillText('CHOPPER BREAKING OFF', 18, 204);
            g.font = '600 10px system-ui';
            g.fillStyle = '#cbd5e1';
            g.fillText(`Returns in ${HELI_RETURN_SEC}s`, 18, 218);
          }
        }
      }

      if (!menuFlag && P.flash && P.flash > 0) {
        g.fillStyle = `rgba(255, 40, 20, ${(P.flash * 0.75).toFixed(2)})`;
        g.fillRect(0, 0, W, H);
      }

      g.textAlign = 'center';

      // Countdown / GO
      if (!menuFlag && (state === 'count' || go > 0)) {
        g.fillStyle = '#fff';
        g.strokeStyle = '#000';
        g.lineWidth = 6;
        g.font = `800 ${Math.round(Math.min(W, H) * 0.2)}px system-ui`;
        const tx = state === 'count' ? String(Math.max(1, Math.ceil(cd - 0.5))) : 'GO!';
        g.strokeText(tx, W / 2, H * 0.35);
        g.fillText(tx, W / 2, H * 0.35);
      }

      // Finish standings overlay
      if (state === 'done') {
        const o = cars
          .slice()
          .sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.d - a.d);
        g.fillStyle = '#000c';
        g.fillRect(W / 2 - 170, H * 0.14, 340, 190);
        g.fillStyle = '#fff';
        g.font = '700 24px system-ui';
        g.fillText(`Finished P${o.indexOf(P) + 1} of 3`, W / 2, H * 0.14 + 38);
        g.font = '600 15px system-ui';
        o.forEach((c, i) => {
          g.fillStyle = DOT[c.k];
          g.fillText(
            `${i + 1}. ${CARS[c.k].n}${c === P ? ' (you)' : ''}${c.fin ? `  ${c.fin.toFixed(1)}s` : '  racing…'}`,
            W / 2,
            H * 0.14 + 72 + i * 24
          );
        });
        g.fillStyle = '#fff';
        g.fillText('Enter / tap = race again · ESC = menu', W / 2, H * 0.14 + 166);
      } else if (!menuFlag && raceElapsedMs < 7000 && state !== 'count') {
        g.fillStyle = '#000a';
        g.fillRect(W / 2 - 220, H * 0.08, 440, 68);
        g.fillStyle = '#fff';
        g.font = '600 13px system-ui';
        g.fillText(
          `↑/W gas · ←→/A D steer · ↓/S brake · ${LEN / 1000} km race`,
          W / 2,
          H * 0.08 + 25
        );
        g.fillText(
          heliOn
            ? `SHIFT nitro · drift & recover · chopper arrives at ${formatSec(HELI_FIRST_WAIT_SEC)}!`
            : 'SHIFT nitro · steer fast = drift · steer opposite = recover',
          W / 2,
          H * 0.08 + 49
        );
      }

      // Pre-arrival 5s countdown or active arrival/departure banner
      if (!menuFlag && heliOn && state === 'race') {
        const approachingSoon =
          (heli.phase === 'waiting' || heli.phase === 'cooldown') &&
          heli.nextArrivalIn <= 5 &&
          heli.nextArrivalIn > 0;
        if (approachingSoon) {
          const bl = Math.sin(tt * 14) > 0;
          g.font = `800 ${Math.round(Math.min(W, H) * 0.028 + 8)}px system-ui`;
          g.fillStyle = bl ? '#ff4030' : '#ffb020';
          g.strokeStyle = '#000';
          g.lineWidth = 4;
          const msg = `⚠ HELICOPTER INBOUND IN ${Math.ceil(heli.nextArrivalIn)}s`;
          g.strokeText(msg, W / 2, H * 0.19);
          g.fillText(msg, W / 2, H * 0.19);
        } else if (heli.alertTimer > 0) {
          g.fillStyle = 'rgba(20, 8, 12, 0.78)';
          g.fillRect(W / 2 - 195, H * 0.17, 390, 36);
          g.strokeStyle = '#ff5240';
          g.lineWidth = 2;
          g.strokeRect(W / 2 - 195, H * 0.17, 390, 36);
          g.fillStyle = '#ffd23a';
          g.font = '800 15px system-ui';
          g.fillText(heli.alertText, W / 2, H * 0.17 + 24);
        }
      }

      // Bomb hit alert
      if (!menuFlag && bombHitBanner > 0) {
        g.fillStyle = '#ff442a';
        g.strokeStyle = '#000';
        g.lineWidth = 4;
        g.font = '800 28px system-ui';
        g.strokeText('BOMB HIT! SPEED LOST', W / 2, H * 0.43);
        g.fillText('BOMB HIT! SPEED LOST', W / 2, H * 0.43);
      }

      // Drift recovery bonus text
      if (P.recT && P.recT > 0) {
        g.fillStyle = '#5be37d';
        g.strokeStyle = '#000';
        g.lineWidth = 4;
        g.font = '800 26px system-ui';
        g.strokeText('RECOVERED! +10% NITRO', W / 2, H * 0.5);
        g.fillText('RECOVERED! +10% NITRO', W / 2, H * 0.5);
      }

      g.textAlign = 'left';
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onUnlockAudio);
      window.removeEventListener('touchstart', onTouchStart);
      cv.removeEventListener('pointerdown', onCanvasPointerDown);
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0d14]">
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Top-right racing controls (hidden in menu) */}
      {!inMenu && (
        <div className="fixed right-2 top-2 z-10 flex gap-1.5">
          <button
            type="button"
            className="hud-pill-btn whitespace-nowrap"
            onClick={() => apiRef.current?.openMenu()}
          >
            ☰ MENU
          </button>
          <button
            type="button"
            className="hud-pill-btn whitespace-nowrap tabular-nums"
            onClick={() => apiRef.current?.cycleTire()}
          >
            T Tires: {TIRES[tireIdx].n}
          </button>
          <button
            type="button"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="hud-pill-btn"
            onClick={() => apiRef.current?.toggleMute()}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      )}

      {/* Touch controls (shown on touch devices during race) */}
      {!inMenu && touchUiVisible && (
        <div className="fixed bottom-3.5 left-0 right-0 z-10 flex justify-between px-3.5">
          <div className="flex gap-2">
            <button
              type="button"
              className="hud-pill-btn px-5 py-4 text-xl"
              onTouchStart={(e) => {
                e.preventDefault();
                apiRef.current?.setTouchKey('L', true);
              }}
              onTouchEnd={() => apiRef.current?.setTouchKey('L', false)}
            >
              ◀
            </button>
            <button
              type="button"
              className="hud-pill-btn px-5 py-4 text-xl"
              onTouchStart={(e) => {
                e.preventDefault();
                apiRef.current?.setTouchKey('R', true);
              }}
              onTouchEnd={() => apiRef.current?.setTouchKey('R', false)}
            >
              ▶
            </button>
          </div>
          <button
            type="button"
            className="hud-pill-btn px-5 py-4 text-lg"
            onTouchStart={(e) => {
              e.preventDefault();
              apiRef.current?.setTouchKey('B', true);
            }}
            onTouchEnd={() => apiRef.current?.setTouchKey('B', false)}
          >
            BOOST
          </button>
        </div>
      )}

      {/* Retro Arcade Menu Overlay */}
      {inMenu && (
        <div className="pixel-font menu-backdrop fixed inset-0 z-20 flex flex-col items-center justify-center gap-4 overflow-auto p-4 text-center">
          <img
            src={LOGO_DATA_URI}
            alt="Pixelite Motors Racing"
            referrerPolicy="no-referrer"
            className="h-[min(36vh,320px)] w-auto max-w-[84vw] drop-shadow-[0_8px_12px_rgba(0,0,0,0.65)]"
          />

          {screen === 'main' && (
            <div className="flex flex-col items-center gap-3.5">
              <button
                type="button"
                className="arcade-btn"
                onClick={() => setScreen('maps')}
              >
                ▶ PLAY
              </button>
              <button
                type="button"
                className="arcade-btn"
                onClick={() => setScreen('garage')}
              >
                GARAGE
              </button>
              <button
                type="button"
                className="arcade-btn"
                onClick={() => setScreen('settings')}
              >
                SETTINGS
              </button>
              <div className="mt-1 text-[10px] leading-relaxed text-[#b9c4ff]">
                CAR: {CARS[carIdx].n.toUpperCase()} · TIRES:{' '}
                {TIRES[tireIdx].n.toUpperCase()} · MAP: {MAPS[mapIdx].name}
              </div>
              {heliEnabled && (
                <div className="max-w-[400px] text-[8px] leading-relaxed text-[#ffd23a]">
                  CHOPPER STRIKE AT {formatSec(HELI_FIRST_WAIT_SEC)} · {HELI_ATTACK_SEC}s ATTACKS · RETURNS EVERY {HELI_RETURN_SEC}s
                </div>
              )}
            </div>
          )}

          {screen === 'maps' && (
            <div className="flex flex-col items-center gap-3.5">
              <h2 className="m-0 text-lg text-[#ffd23a] drop-shadow-[3px_3px_0_#1a1030]">
                CHOOSE LOCATION
              </h2>
              <div className="flex flex-wrap justify-center gap-3">
                {MAPS.map((m, i) => (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => apiRef.current?.startMap(i)}
                    className={`garage-card ${i === mapIdx ? 'active' : ''}`}
                  >
                    <div className="font-bold">{m.name}</div>
                    <canvas
                      ref={(el) => {
                        mapCanvasRefs.current[i] = el;
                      }}
                      width={96}
                      height={60}
                      className="mx-auto my-2 block w-[130px] border-2 border-[#1a1030] [image-rendering:pixelated]"
                    />
                    <div className="text-[7px] leading-relaxed text-[#b9c4ff]">
                      {m.desc}
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="arcade-btn-sm"
                onClick={() => setScreen('main')}
              >
                ◀ BACK
              </button>
            </div>
          )}

          {screen === 'garage' && (
            <div className="flex flex-col items-center gap-3.5">
              <h2 className="m-0 text-lg text-[#ffd23a] drop-shadow-[3px_3px_0_#1a1030]">
                GARAGE
              </h2>
              <div className="flex flex-wrap justify-center gap-3">
                {CARS.map((c, i) => {
                  const speedPct = Math.round(((c.top - 180) / 140) * 100);
                  const accelPct = Math.round(((c.acc - 0.8) / 0.4) * 100);
                  const gripPct = Math.round(((c.grip - 0.8) / 0.6) * 100);
                  return (
                    <button
                      key={c.n}
                      type="button"
                      onClick={() => apiRef.current?.reset(i)}
                      className={`garage-card ${i === carIdx ? 'active' : ''}`}
                    >
                      <div className="font-bold">{c.n.toUpperCase()}</div>
                      <div className="mt-1.5 text-[7px] text-[#b9c4ff]">
                        {CAR_DESC[i]}
                      </div>
                      <img
                        src={CAR_DATA_URIS[i]}
                        alt={c.n}
                        referrerPolicy="no-referrer"
                        className="mx-auto my-2 block w-[110px] [image-rendering:pixelated]"
                      />
                      <div>SPEED</div>
                      <svg viewBox="0 0 100 6" className="my-1 h-1.5 w-full bg-[#222a55]">
                        <rect width={speedPct} height="6" fill="#5be37d" />
                      </svg>
                      <div>ACCEL</div>
                      <svg viewBox="0 0 100 6" className="my-1 h-1.5 w-full bg-[#222a55]">
                        <rect width={accelPct} height="6" fill="#5be37d" />
                      </svg>
                      <div>GRIP</div>
                      <svg viewBox="0 0 100 6" className="my-1 h-1.5 w-full bg-[#222a55]">
                        <rect width={gripPct} height="6" fill="#5be37d" />
                      </svg>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="arcade-btn-sm"
                onClick={() => setScreen('main')}
              >
                ◀ BACK
              </button>
            </div>
          )}

          {screen === 'settings' && (
            <div className="flex flex-col items-center gap-3.5">
              <h2 className="m-0 text-lg text-[#ffd23a] drop-shadow-[3px_3px_0_#1a1030]">
                SETTINGS
              </h2>
              <div className="flex flex-col gap-2.5">
                <div className="flex w-[min(86vw,360px)] items-center justify-between gap-3.5 text-[11px] text-white">
                  <span>SOUND</span>
                  <button
                    type="button"
                    className="min-w-[130px] cursor-pointer border-[3px] border-[#1a1030] bg-[#2b3566] px-2.5 py-2 text-[11px] text-white"
                    onClick={() => apiRef.current?.toggleMute()}
                  >
                    {muted ? 'OFF' : 'ON'}
                  </button>
                </div>
                <div className="flex w-[min(86vw,360px)] items-center justify-between gap-3.5 text-[11px] text-white">
                  <span>TIRES</span>
                  <button
                    type="button"
                    className="min-w-[130px] cursor-pointer border-[3px] border-[#1a1030] bg-[#2b3566] px-2.5 py-2 text-[11px] text-white"
                    onClick={() => apiRef.current?.cycleTire()}
                  >
                    {TIRES[tireIdx].n.toUpperCase()}
                  </button>
                </div>
                <div className="flex w-[min(86vw,360px)] items-center justify-between gap-3.5 text-[11px] text-white">
                  <span>RIVALS</span>
                  <button
                    type="button"
                    className="min-w-[130px] cursor-pointer border-[3px] border-[#1a1030] bg-[#2b3566] px-2.5 py-2 text-[11px] text-white"
                    onClick={() =>
                      apiRef.current?.setRivalIdx((rivalIdx + 1) % 3)
                    }
                  >
                    {RIVAL_NAMES[rivalIdx]}
                  </button>
                </div>
                <div className="flex w-[min(86vw,360px)] items-center justify-between gap-3.5 text-[11px] text-white">
                  <span>RACE</span>
                  <button
                    type="button"
                    className="min-w-[130px] cursor-pointer border-[3px] border-[#1a1030] bg-[#2b3566] px-2.5 py-2 text-[11px] text-white tabular-nums"
                    onClick={() =>
                      apiRef.current?.setRaceLen(raceLen >= 9000 ? 3000 : raceLen + 3000)
                    }
                  >
                    {raceLen / 1000} KM
                  </button>
                </div>
                <div className="flex w-[min(86vw,360px)] items-center justify-between gap-3.5 text-[11px] text-white">
                  <span>HELICOPTER</span>
                  <button
                    type="button"
                    className="min-w-[130px] cursor-pointer border-[3px] border-[#1a1030] bg-[#2b3566] px-2.5 py-2 text-[11px] text-white"
                    onClick={() => apiRef.current?.toggleHeli()}
                  >
                    {heliEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <div className="max-w-[min(86vw,360px)] text-[8px] leading-[1.9] text-[#b9c4ff]">
                ↑ GAS · ← → STEER · ↓ BRAKE
                <br />
                SHIFT NITRO · STEER FAST = DRIFT
                <br />
                OPPOSITE STEER = RECOVER
                <br />
                DODGE CHOPPER BOMBS AT {formatSec(HELI_FIRST_WAIT_SEC)}+
                <br />T TIRES · M MUTE · ESC MENU
              </div>
              <button
                type="button"
                className="arcade-btn-sm"
                onClick={() => setScreen('main')}
              >
                ◀ BACK
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
