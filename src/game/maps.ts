import type { CloudObj, MapConfig } from './types';

export const SKY_NIGHT = [
  'rgb(3,5,18)',
  'rgb(6,10,32)',
  'rgb(10,18,52)',
  'rgb(18,30,78)',
  'rgb(32,46,104)',
  'rgb(58,66,130)',
] as const;

export const PAL_DESERT = [
  '#1a2a8c',
  '#3a2f9c',
  '#6a3aa6',
  '#a43c9c',
  '#d64a86',
  '#f0645a',
  '#ff8a3a',
  '#ffb02e',
  '#ffd84a',
] as const;

export const PAL_MEADOW = [
  '#0a4cc8',
  '#1a6ae0',
  '#2e86ee',
  '#4aa2f6',
  '#6cbcfb',
  '#92d2ff',
  '#b8e4ff',
] as const;

export const MAPS: readonly MapConfig[] = [
  {
    id: 0,
    name: 'NIGHT PINES',
    desc: 'Moonlit green hills',
    seed: 0,
    sky: SKY_NIGHT,
    pix: false,
    stars: true,
    moon: true,
    sun: null,
    cloud: 'night',
    ground: 'green',
    tint: 'rgb(62,92,120)',
    pine: 'rgb(84,108,150)',
    scen: 'pine',
    lamps: true,
    glow: true,
    road: {
      a: ['#1b1d25', '#1f212a'],
      c: ['#8d92a0', '#7d2c34'],
      e: '#aeb2c0',
      d: '#c9ccd8',
      b: 'rgba(0,0,0,.55)',
    },
    fog: ['rgba(70,90,150,.55)', 'rgba(40,60,115,.25)', 'rgba(30,50,100,0)'],
    pv: ['#030512', '#3a4282', '#2b4a5c', '#1f212a', '#f2eed0'],
  },
  {
    id: 1,
    name: 'DESERT MORNING',
    desc: 'Sunrise over red sand',
    seed: 1,
    pal: PAL_DESERT,
    pix: true,
    stars: false,
    moon: false,
    sun: { x: 0.66, y: 'hz', r: 1 },
    cloud: 'streak',
    ground: 'sand',
    gnd: ['#e0906c', '#9a5036'],
    tint: null,
    pine: null,
    scen: 'desert',
    lamps: false,
    glow: false,
    strip: true,
    road: {
      a: ['#4a4044', '#50474c'],
      c: ['#e8d4a8', '#b24a34'],
      e: '#f3e6c4',
      d: '#f6ecd0',
      b: 'rgba(60,20,10,.45)',
    },
    fog: ['rgba(255,196,120,.5)', 'rgba(255,150,100,.22)', 'rgba(255,130,90,0)'],
    pv: ['#1a2a8c', '#ffb02e', '#b0603f', '#4a4044', '#fff3a8'],
  },
  {
    id: 2,
    name: 'SUNNY MEADOW',
    desc: 'Bright day, green land',
    seed: 2,
    pal: PAL_MEADOW,
    pix: true,
    stars: false,
    moon: false,
    sun: { x: 0.74, y: 0.25, r: 0.8 },
    cloud: 'puff',
    ground: 'green',
    tint: null,
    pine: null,
    scen: 'pine',
    lamps: true,
    glow: false,
    road: {
      a: ['#3b3e46', '#40434b'],
      c: ['#d9d9d9', '#c23b3b'],
      e: '#e8e8e2',
      d: '#e9e9e4',
      b: 'rgba(0,0,0,.4)',
    },
    fog: ['rgba(225,240,252,.6)', 'rgba(190,220,245,.25)', 'rgba(170,210,245,0)'],
    pv: ['#0a4cc8', '#b8e4ff', '#6aa83a', '#3b3e46', '#ffffff'],
  },
];

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function finalizeAlpha(c: HTMLCanvasElement): HTMLCanvasElement {
  const x = c.getContext('2d');
  if (!x) return c;
  const d = x.getImageData(0, 0, c.width, c.height);
  const a = d.data;
  for (let i = 3; i < a.length; i += 4) {
    a[i] = a[i] > 110 ? 255 : 0;
  }
  x.putImageData(d, 0, 0);
  return c;
}

export function seededRng(sd: number): () => number {
  let s = sd;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function makeNightCloudSprite(sd: number, wl: number, hl: number): HTMLCanvasElement {
  const r = seededRng(sd);
  const c = makeCanvas(wl, hl);
  const x = c.getContext('2d');
  if (!x) return c;
  x.save();
  x.beginPath();
  x.rect(0, 0, wl, hl * 0.86);
  x.clip();
  const n = 4 + ((r() * 3) | 0);
  const cs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    cs.push([
      wl * (0.16 + (0.68 * i) / (n - 1)),
      hl * (0.55 - r() * 0.18),
      hl * (0.22 + 0.2 * r()) * (i === 0 || i === n - 1 ? 0.8 : 1),
    ]);
  }
  const layers: [string, number, number, number][] = [
    ['#1a2347', 0, 3, 1],
    ['#34457a', 0, 0, 0.94],
    ['#7d90c4', 1.5, -2.5, 0.62],
  ];
  for (const [col, dx, dy, sc] of layers) {
    x.fillStyle = col;
    for (const [cx, cy, cr] of cs) {
      x.beginPath();
      x.arc(cx + dx, cy + dy, cr * sc, 0, 7);
      x.fill();
    }
  }
  x.restore();
  return finalizeAlpha(c);
}

export function makePixCloudSprite(
  sd: number,
  wl: number,
  hl: number,
  pal: readonly [string, string, string],
  streak: boolean
): HTMLCanvasElement {
  const r = seededRng(sd);
  const c = makeCanvas(wl, hl);
  const x = c.getContext('2d');
  if (!x) return c;
  const n = streak ? 5 + ((r() * 4) | 0) : 4 + ((r() * 3) | 0);
  const bl: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    bl.push([
      wl * (0.12 + (0.76 * i) / (n - 1)),
      hl * (0.62 - r() * 0.2),
      streak ? hl * (0.34 + 0.25 * r()) : hl * (0.24 + 0.22 * r()),
      streak ? 3.2 : 1,
    ]);
  }
  const m: boolean[][] = [];
  for (let j = 0; j < hl; j++) {
    m.push([]);
    for (let i = 0; i < wl; i++) {
      let f = 0;
      for (const [cx, cy, rr, sx] of bl) {
        const dx = (i - cx) / sx;
        const dy = j - cy;
        f += (rr * rr) / (dx * dx + dy * dy * (streak ? 2.2 : 1) + 1);
      }
      m[j][i] = f > 1.05 && j < hl * 0.84;
    }
  }
  const at = (i: number, j: number) => j >= 0 && j < hl && i >= 0 && i < wl && m[j][i];
  for (let j = 0; j < hl; j++) {
    for (let i = 0; i < wl; i++) {
      if (m[j][i]) {
        x.fillStyle =
          !at(i, j - 1) || !at(i - 1, j - 1)
            ? pal[0]
            : !at(i, j + 2) || !at(i + 1, j + 1)
              ? pal[2]
              : pal[1];
        x.fillRect(i, j, 1, 1);
      }
    }
  }
  return c;
}

export function buildClouds(m: MapConfig): CloudObj[] {
  const r = seededRng(77 + m.seed * 13);
  const out: CloudObj[] = [];
  const N = m.cloud === 'night' ? 11 : m.cloud === 'streak' ? 9 : 8;
  for (let i = 0; i < N; i++) {
    let im: HTMLCanvasElement;
    let w: number;
    let h: number;
    const y = 30 + r() * 370;
    let a = 1;
    let vx = 7 + (1 - y / 420) * 14 + r() * 4;
    if (m.cloud === 'night') {
      const px = 3 + ((r() * 2) | 0);
      const wl = 40 + ((r() * 40) | 0);
      const hl = 18 + ((r() * 10) | 0);
      const sc = 1 - (y / 700) * 0.7;
      im = makeNightCloudSprite(100 + i, wl, hl);
      w = Math.round(wl * px * sc);
      h = Math.round(hl * px * sc);
      a = Math.max(0.5, 1 - y / 520);
    } else if (m.cloud === 'streak') {
      const wl = 70 + ((r() * 60) | 0);
      const hl = 9 + ((r() * 6) | 0);
      const px = 5;
      const pal: readonly [string, string, string] =
        y < 200
          ? ['#e07ac0', '#9a4ab0', '#4a2a8a']
          : ['#ffd27a', '#ff8a5a', '#b8408a'];
      im = makePixCloudSprite(300 + i, wl, hl, pal, true);
      w = wl * px;
      h = hl * px;
      a = 0.92;
      vx *= 0.7;
    } else {
      const wl = 36 + ((r() * 30) | 0);
      const hl = 18 + ((r() * 10) | 0);
      const px = 5;
      const sc = 1 - (y / 700) * 0.5;
      im = makePixCloudSprite(
        500 + i,
        wl,
        hl,
        ['#ffffff', '#e4eefb', '#a9c3e8'],
        false
      );
      w = Math.round(wl * px * sc);
      h = Math.round(hl * px * sc);
      a = 0.95;
    }
    out.push({ im, w, h, x: r() * 1100 - 100, y, vx, a, ph: r() * 6.28 });
  }
  return out;
}

export function pixSky(pal: readonly string[]): HTMLCanvasElement {
  const w = 170;
  const h = 96;
  const c = makeCanvas(w, h);
  const x = c.getContext('2d');
  if (!x) return c;
  const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let j = 0; j < h; j++) {
    const tt = (j / (h - 1)) * (pal.length - 1);
    for (let i = 0; i < w; i++) {
      const v = Math.max(
        0,
        Math.min(
          pal.length - 1,
          Math.round(tt + (B[(j & 3) * 4 + (i & 3)] / 16 - 0.5) * 0.9)
        )
      );
      x.fillStyle = pal[v];
      x.fillRect(i, j, 1, 1);
    }
  }
  return c;
}

export function pixCircle(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  gz: number
): void {
  for (let dy = -r; dy <= r; dy += gz) {
    const hw = Math.sqrt(Math.max(0, r * r - dy * dy));
    g.fillRect(
      Math.round((cx - hw) / gz) * gz,
      Math.round((cy + dy) / gz) * gz,
      Math.round((2 * hw) / gz) * gz + gz,
      gz
    );
  }
}

export function drawSun(
  g: CanvasRenderingContext2D,
  sn: { x: number; y: 'hz' | number; r: number },
  xL: number,
  vw: number,
  yTop: number
): void {
  const cx = xL + vw * sn.x;
  const cy = sn.y === 'hz' ? 630 : yTop + (650 - yTop) * sn.y;
  const k = sn.r;
  g.imageSmoothingEnabled = false;
  g.globalCompositeOperation = 'lighter';
  const rings: [number, string, number][] = [
    [260, '#ff9a20', 0.12],
    [190, '#ffb02e', 0.16],
    [135, '#ffc83a', 0.22],
    [96, '#ffe27a', 0.3],
  ];
  for (const [r, col, al] of rings) {
    g.globalAlpha = al;
    g.fillStyle = col;
    pixCircle(g, cx, cy, r * k, 6);
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.fillStyle = '#fff0a0';
  pixCircle(g, cx, cy, 60 * k, 6);
  g.fillStyle = '#fffbe0';
  pixCircle(g, cx, cy, 40 * k, 6);
}

export function makeSandTile(): HTMLCanvasElement {
  const n = 256;
  const c = makeCanvas(n, n);
  const x = c.getContext('2d');
  if (!x) return c;
  const r = seededRng(5);
  const pal = ['#8f4a33', '#a45a3a', '#b8693f', '#c97b48', '#d99358'];
  for (let by = 0; by < n / 8; by++) {
    for (let bx = 0; bx < n / 8; bx++) {
      const v = r();
      x.fillStyle = pal[Math.min(4, Math.floor(v * v * 5))];
      x.fillRect(bx * 8, by * 8, 8, 8);
    }
  }
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = r() < 0.5 ? '#7a3a2a' : '#e8ae6c';
    x.fillRect((r() * n) | 0, (r() * n) | 0, 1 + (r() < 0.3 ? 1 : 0), 1);
  }
  for (let i = 0; i < 70; i++) {
    const px = (r() * n) | 0;
    const py = (r() * n) | 0;
    x.fillStyle = '#5a2c26';
    x.fillRect(px, py, 3, 2);
    x.fillStyle = '#d9a070';
    x.fillRect(px, py - 1, 2, 1);
  }
  for (let i = 0; i < 40; i++) {
    const px = (r() * n) | 0;
    const py = (r() * n) | 0;
    x.fillStyle = ['#a9a04a', '#c9b45a', '#7e8a3a'][i % 3];
    x.fillRect(px, py, 1, 3);
    x.fillRect(px + 2, py + 1, 1, 2);
  }
  return c;
}

function makeCactus(v: number): HTMLCanvasElement {
  const c = makeCanvas(28, 56);
  const x = c.getContext('2d');
  if (!x) return c;
  const G = ['#2b5a2e', '#3f7a3a', '#5fa04a'];
  const col = (x0: number, y0: number, w: number, h: number) => {
    x.fillStyle = G[0];
    x.fillRect(x0, y0, w, h);
    x.fillStyle = G[1];
    x.fillRect(x0, y0, w - 2, h);
    x.fillStyle = G[2];
    x.fillRect(x0, y0, 2, h);
  };
  x.fillStyle = G[0];
  x.fillRect(11, 4, 8, 2);
  col(11, 6, 8, 50);
  x.fillStyle = '#8fd070';
  for (let j = 8; j < 54; j += 6) x.fillRect(14, j, 1, 3);
  if (v !== 1) {
    col(3, 26, 10, 4);
    col(3, 14, 4, 16);
  }
  col(17, 20, 9, 4);
  col(22, 8, 4, 16);
  return finalizeAlpha(c);
}

function makeRock(v: number): HTMLCanvasElement {
  const c = makeCanvas(36, 20);
  const x = c.getContext('2d');
  if (!x) return c;
  for (let j = 0; j < 20; j++) {
    const t = (j - 12) / 12;
    const hw = Math.sqrt(Math.max(0, 1 - t * t)) * (v ? 15 : 17);
    if (hw <= 0) continue;
    x.fillStyle = j < 5 ? '#c8794e' : j < 12 ? '#a85a40' : '#7a3f34';
    x.fillRect(Math.round(18 - hw), j, Math.round(hw * 2), 1);
  }
  x.fillStyle = '#e29a6a';
  x.fillRect(10, 3, 6, 1);
  x.fillStyle = '#5a2c26';
  x.fillRect(20, 14, 8, 1);
  return finalizeAlpha(c);
}

function makeDesertBush(sd: number): HTMLCanvasElement {
  const r = seededRng(sd);
  const c = makeCanvas(34, 26);
  const x = c.getContext('2d');
  if (!x) return c;
  const P = ['#3f4a22', '#5a6a2e', '#7f8c3e', '#b4b862'];
  const cs: [number, number, number][] = [];
  for (let i = 0; i < 5; i++) {
    cs.push([8 + i * 4.5 + (r() - 0.5) * 3, 14 + (r() - 0.5) * 5, 6 + r() * 3]);
  }
  const layers: [string, number, number, number][] = [
    [P[0], 0, 1, 1],
    [P[1], -1, 0, 0.88],
    [P[2], -2, -1.5, 0.6],
  ];
  for (const [col, dx, dy, sc] of layers) {
    x.fillStyle = col;
    for (const [a, b, rr] of cs) {
      x.beginPath();
      x.arc(a + dx, b + dy, rr * sc, 0, 7);
      x.fill();
    }
  }
  finalizeAlpha(c);
  x.fillStyle = P[3];
  for (let i = 0; i < 14; i++) {
    const px = (4 + r() * 26) | 0;
    const py = (6 + r() * 14) | 0;
    if (x.getImageData(px, py, 1, 1).data[3]) x.fillRect(px, py, 1, 1);
  }
  return c;
}

function makeDesertGrass(sd: number): HTMLCanvasElement {
  const r = seededRng(sd);
  const c = makeCanvas(30, 26);
  const x = c.getContext('2d');
  if (!x) return c;
  const P = ['#a39a42', '#c9b45a', '#e6d886', '#7e8a3a'];
  for (let i = 0; i < 15; i++) {
    const bx = 2 + i * 1.8;
    const h = 8 + r() * 16;
    const lean = (r() - 0.5) * 5;
    x.fillStyle = P[i % 4];
    for (let j = 0; j < h; j++) {
      x.fillRect(
        Math.round(bx + (lean * j) / h),
        26 - j,
        1 + (j < h * 0.4 ? 1 : 0),
        1
      );
    }
  }
  return finalizeAlpha(c);
}

export interface SceneryProp {
  im: HTMLCanvasElement;
  h: number;
}

export function buildDesertScenery(): SceneryProp[][] {
  return [
    [
      { im: makeCactus(0), h: 520 },
      { im: makeCactus(1), h: 460 },
      { im: makeDesertBush(1), h: 210 },
      { im: makeRock(0), h: 130 },
      { im: makeDesertGrass(1), h: 190 },
    ],
    [
      { im: makeDesertBush(2), h: 200 },
      { im: makeDesertBush(3), h: 170 },
      { im: makeDesertGrass(2), h: 180 },
      { im: makeDesertGrass(3), h: 160 },
      { im: makeRock(1), h: 100 },
    ],
    [
      { im: makeDesertBush(4), h: 150 },
      { im: makeDesertGrass(4), h: 140 },
      { im: makeDesertBush(5), h: 130 },
      { im: makeRock(0), h: 90 },
      { im: makeDesertGrass(5), h: 120 },
    ],
    [],
  ];
}

export function drawMapPreview(cn: HTMLCanvasElement, m: MapConfig): void {
  const x = cn.getContext('2d');
  if (!x) return;
  const w = 96;
  const h = 60;
  const hz = 34;
  const sg = x.createLinearGradient(0, 0, 0, hz);
  sg.addColorStop(0, m.pv[0]);
  sg.addColorStop(1, m.pv[1]);
  x.fillStyle = sg;
  x.fillRect(0, 0, w, hz);
  x.fillStyle = m.pv[2];
  x.fillRect(0, hz, w, h - hz);
  x.fillStyle = m.pv[3];
  x.beginPath();
  x.moveTo(46, hz);
  x.lineTo(50, hz);
  x.lineTo(84, h);
  x.lineTo(12, h);
  x.fill();
  x.fillStyle = m.pv[4];
  x.fillRect(66, 10, 8, 8);
}
