import { HELICOPTER_SHEET_URL } from './assets';
import type { SoundEngine } from './audio';
import type {
  BlastCrater,
  BombProjectile,
  CarState,
  ExplosionEffect,
  HelicopterState,
  SmokeParticle,
} from './types';

export const HELI_FIRST_WAIT_SEC = 15; // Arrives 15s after the race starts
export const HELI_ATTACK_SEC = 20; // Continues attacking for about 20 seconds
export const HELI_RETURN_SEC = 20; // Returns after every 20 seconds

/**
 * Loads /assets/aistudio/image_df0112a7.png, crops the RIGHT half (backside view),
 * removes only the exterior connected white background using edge flood-fill
 * (preserving interior white/light highlights on the fuselage), and trims to tight bounds.
 */
export function loadBacksideHelicopterSprite(): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const halfX = Math.floor(img.width / 2);
        const halfW = img.width - halfX;
        const h = img.height;

        const work = document.createElement('canvas');
        work.width = halfW;
        work.height = h;
        const ctx = work.getContext('2d');
        if (!ctx) {
          resolve(work);
          return;
        }
        ctx.drawImage(img, halfX, 0, halfW, h, 0, 0, halfW, h);

        const imgData = ctx.getImageData(0, 0, halfW, h);
        const data = imgData.data;
        const visited = new Uint8Array(halfW * h);
        const queue = new Int32Array(halfW * h);
        let head = 0;
        let tail = 0;

        const isNearWhite = (idx: number): boolean => {
          const p = idx * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const a = data[p + 3];
          if (a < 10) return true;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          return r >= 228 && g >= 228 && b >= 228 && max - min <= 28;
        };

        const pushIfWhite = (x: number, y: number) => {
          if (x < 0 || x >= halfW || y < 0 || y >= h) return;
          const idx = y * halfW + x;
          if (visited[idx]) return;
          if (isNearWhite(idx)) {
            visited[idx] = 1;
            queue[tail++] = idx;
          }
        };

        // Seed flood fill from all 4 edges of the backside half
        for (let x = 0; x < halfW; x++) {
          pushIfWhite(x, 0);
          pushIfWhite(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          pushIfWhite(0, y);
          pushIfWhite(halfW - 1, y);
        }

        while (head < tail) {
          const idx = queue[head++];
          const p = idx * 4;
          data[p + 3] = 0;
          const x = idx % halfW;
          const y = (idx / halfW) | 0;
          if (x > 0) pushIfWhite(x - 1, y);
          if (x + 1 < halfW) pushIfWhite(x + 1, y);
          if (y > 0) pushIfWhite(x, y - 1);
          if (y + 1 < h) pushIfWhite(x, y + 1);
        }

        // Remove 1px bright anti-aliased fringe touching transparent background
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < halfW - 1; x++) {
            const idx = y * halfW + x;
            const p = idx * 4;
            if (data[p + 3] === 0) continue;
            const touchesCleared =
              visited[idx - 1] ||
              visited[idx + 1] ||
              visited[idx - halfW] ||
              visited[idx + halfW];
            if (!touchesCleared) continue;
            const r = data[p];
            const g = data[p + 1];
            const b = data[p + 2];
            const min = Math.min(r, g, b);
            const max = Math.max(r, g, b);
            if (min >= 200 && max - min <= 26) {
              data[p + 3] = 0;
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);

        // Compute tight bounding box
        let minX = halfW;
        let minY = h;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < halfW; x++) {
            const a = data[(y * halfW + x) * 4 + 3];
            if (a > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX < minX || maxY < minY) {
          resolve(work);
          return;
        }

        const pad = 2;
        const cx = Math.max(0, minX - pad);
        const cy = Math.max(0, minY - pad);
        const cw = Math.min(halfW - cx, maxX - minX + 1 + pad * 2);
        const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

        const trimmed = document.createElement('canvas');
        trimmed.width = cw;
        trimmed.height = ch;
        const tCtx = trimmed.getContext('2d');
        if (tCtx) {
          tCtx.imageSmoothingEnabled = false;
          tCtx.drawImage(work, cx, cy, cw, ch, 0, 0, cw, ch);
        }
        resolve(trimmed);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = (err) => reject(err);
    img.src = HELICOPTER_SHEET_URL;
  });
}

export function createInitialHelicopterState(): HelicopterState {
  return {
    phase: 'waiting',
    phaseTimer: 0,
    nextArrivalIn: HELI_FIRST_WAIT_SEC,
    attackRemaining: 0,
    d: 140,
    u: 0,
    v: 0,
    sv: 0,
    alt: 48,
    targetIdx: 0,
    dropCooldown: 1.0,
    rotorPhase: 0,
    alertText: '',
    alertTimer: 0,
  };
}

let nextBombId = 1;

export interface HeliStepContext {
  dt: number;
  racing: boolean;
  enabled: boolean;
  player: CarState;
  cars: CarState[];
  heli: HelicopterState;
  bombs: BombProjectile[];
  explosions: ExplosionEffect[];
  craters: BlastCrater[];
  smoke: SmokeParticle[];
  sound: SoundEngine;
  onPlayerBombHit: () => void;
  projCtx: {
    Z0: number;
    YH: number;
    yp: number;
    CX: number;
    f: number;
    hwI: (y: number) => number;
    pw0: number;
  };
}

export function stepHelicopterSystem(ctx: HeliStepContext): number {
  const { dt, racing, enabled, player, cars, heli, bombs, explosions, craters, smoke, sound } = ctx;

  heli.rotorPhase = (heli.rotorPhase + dt * 26) % (Math.PI * 2);
  heli.alertTimer = Math.max(0, heli.alertTimer - dt);

  if (racing && enabled) {
    if (heli.phase === 'waiting' || heli.phase === 'cooldown') {
      heli.nextArrivalIn -= dt;
      if (heli.nextArrivalIn <= 0) {
        heli.phase = 'entering';
        heli.phaseTimer = 1.4;
        heli.attackRemaining = HELI_ATTACK_SEC;
        heli.d = player.d + 115;
        heli.u = (Math.random() < 0.5 ? -1 : 1) * 0.9;
        heli.sv = 0;
        heli.v = Math.max(180, player.v);
        heli.alt = 44;
        heli.dropCooldown = 0.55;
        heli.targetIdx = pickTargetCarIndex(cars, player);
        heli.alertText = '⚠ CHOPPER INBOUND!';
        heli.alertTimer = 2.6;
        sound.heliAlert();
      }
    } else if (heli.phase === 'entering') {
      heli.phaseTimer -= dt;
      const tgt = cars[heli.targetIdx] ?? player;
      const desiredD = clamp(tgt.d + 46, player.d + 42, player.d + 88);
      heli.d += (desiredD - heli.d) * Math.min(1, dt * 2.8);
      heli.u += (tgt.u - heli.u) * Math.min(1, dt * 2.4);
      heli.alt += (14.2 - heli.alt) * Math.min(1, dt * 2.6);
      if (heli.phaseTimer <= 0) {
        heli.phase = 'attacking';
        heli.alertText = '⚠ AIR STRIKE ACTIVE (20s)';
        heli.alertTimer = 2.2;
      }
    } else if (heli.phase === 'attacking') {
      heli.attackRemaining -= dt;
      const tgt = cars[heli.targetIdx] ?? player;

      // Keep helicopter visible ahead of player in the sky while tracking active target
      const desiredD = clamp(tgt.d + 46, player.d + 38, player.d + 86);
      const dDiff = desiredD - heli.d;
      heli.d += dDiff * Math.min(1, dt * 3.5);

      const weave = Math.sin(heli.attackRemaining * 2.2) * 0.16;
      const desiredU = clamp(tgt.u + weave, -0.92, 0.92);
      const uErr = desiredU - heli.u;
      const targetSv = clamp(uErr * 2.5, -1.4, 1.4);
      heli.sv += (targetSv - heli.sv) * Math.min(1, dt * 5.5);
      heli.u = clamp(heli.u + heli.sv * dt, -1.0, 1.0);
      heli.alt += (13.6 + Math.sin(heli.attackRemaining * 3.2) * 0.7 - heli.alt) * Math.min(1, dt * 4);

      // Periodic bombing run targeting cars on the track
      heli.dropCooldown -= dt;
      if (heli.dropCooldown <= 0) {
        const currentTarget = cars[heli.targetIdx] ?? player;
        const flightTime = 0.95; // Gives ~1s visual telegraph to swerve/boost
        const targetSpeedMps = Math.max(14, currentTarget.v / 3.6);
        const predictedD = currentTarget.d + targetSpeedMps * flightTime * 0.94;
        const predictedU = clamp(
          currentTarget.u + currentTarget.sv * 0.28 + (Math.random() - 0.5) * 0.16,
          -0.9,
          0.9
        );

        bombs.push({
          id: nextBombId++,
          startD: heli.d,
          startU: heli.u,
          startAlt: Math.max(6, heli.alt - 1.2),
          targetD: predictedD,
          targetU: predictedU,
          d: heli.d,
          u: heli.u,
          alt: Math.max(6, heli.alt - 1.2),
          elapsed: 0,
          duration: flightTime,
        });

        sound.bombDrop();
        heli.dropCooldown = 1.35 + Math.random() * 0.65;
        // Switch target car frequently so player & AI rivals both stay under fire
        if (Math.random() < 0.65) {
          heli.targetIdx = pickTargetCarIndex(cars, player);
        }
      }

      if (heli.attackRemaining <= 0) {
        heli.phase = 'leaving';
        heli.phaseTimer = 1.8;
        heli.alertText = 'CHOPPER DEPARTING · RETURNS IN 20s';
        heli.alertTimer = 2.6;
      }
    } else if (heli.phase === 'leaving') {
      heli.phaseTimer -= dt;
      heli.d += (player.v / 3.6 + 40) * dt;
      heli.alt += 24 * dt;
      heli.u += (heli.u >= 0 ? 0.55 : -0.55) * dt;
      heli.sv += ((heli.u >= 0 ? 0.8 : -0.8) - heli.sv) * Math.min(1, dt * 3);
      if (heli.phaseTimer <= 0) {
        heli.phase = 'cooldown';
        heli.nextArrivalIn = HELI_RETURN_SEC;
      }
    }
  } else if (!enabled && heli.phase !== 'waiting') {
    Object.assign(heli, createInitialHelicopterState());
  }

  // Update falling bombs
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i];
    b.elapsed += dt;
    const t = Math.min(1, b.elapsed / b.duration);
    // Horizontal glides linearly to target; vertical accelerates with gravity (t^2)
    b.d = b.startD + (b.targetD - b.startD) * t;
    b.u = b.startU + (b.targetU - b.startU) * t;
    b.alt = b.startAlt * (1 - t * t);

    if (t >= 1) {
      bombs.splice(i, 1);
      detonateBomb(b, cars, player, craters, explosions, smoke, sound, ctx.projCtx, ctx.onPlayerBombHit);
    }
  }

  // Update explosions
  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].age += dt;
    if (explosions[i].age >= explosions[i].life) {
      explosions.splice(i, 1);
    }
  }

  // Prune passed craters
  for (let i = craters.length - 1; i >= 0; i--) {
    if (craters[i].z < player.d - 14) {
      craters.splice(i, 1);
    }
  }

  // Return normalized rotor audio intensity (0..1)
  if (!racing || !enabled) return 0;
  if (heli.phase === 'attacking') return 1;
  if (heli.phase === 'entering') return clamp(1 - heli.phaseTimer / 1.4, 0.25, 1);
  if (heli.phase === 'leaving') return clamp(heli.phaseTimer / 1.8, 0, 0.85);
  return 0;
}

function pickTargetCarIndex(cars: CarState[], player: CarState): number {
  const activeIndices: number[] = [];
  let playerIdx = 0;
  cars.forEach((c, idx) => {
    if (c === player) playerIdx = idx;
    if (!c.fin && Math.abs(c.d - player.d) < 110) {
      activeIndices.push(idx);
    }
  });
  if (activeIndices.length === 0) return playerIdx;
  // Slightly favor targeting the player so the threat stays exciting, while also hitting rivals
  if (Math.random() < 0.58) return playerIdx;
  return activeIndices[Math.floor(Math.random() * activeIndices.length)];
}

function detonateBomb(
  b: BombProjectile,
  cars: CarState[],
  player: CarState,
  craters: BlastCrater[],
  explosions: ExplosionEffect[],
  smoke: SmokeParticle[],
  sound: SoundEngine,
  proj: HeliStepContext['projCtx'],
  onPlayerBombHit: () => void
): void {
  craters.push({ z: b.targetD, u: b.targetU });
  if (craters.length > 24) craters.shift();

  let hitPlayer = false;
  for (const c of cars) {
    if (c.fin) continue;
    const dz = Math.abs(c.d - b.targetD);
    const du = Math.abs(c.u - b.targetU);
    if (dz < 8.4 && du < 0.38) {
      c.v *= c === player ? 0.42 : 0.45;
      c.hit = 0.85;
      const pushDir = c.u >= b.targetU ? 1 : -1;
      c.sv += pushDir * 1.5;
      c.u = clamp(c.u + pushDir * 0.08, -1.04, 1.04);
      if (c === player) {
        hitPlayer = true;
        c.flash = 0.45;
        onPlayerBombHit();
      }
    }
  }

  explosions.push({
    d: b.targetD,
    u: b.targetU,
    age: 0,
    life: 0.65,
    hitPlayer,
  });

  const relD = b.targetD - player.d;
  const nearPlayer = relD > -10 && relD < 110;
  sound.bombExplode(nearPlayer);

  // Spawn fiery pixel explosion debris into smoke system if visible
  if (relD > -4 && relD < 260) {
    const k = proj.Z0 / (proj.Z0 + relD);
    const y = proj.YH + (proj.yp - proj.YH) * k;
    const x = proj.CX + b.targetU * proj.f * proj.hwI(y);
    for (let q = 0; q < 18; q++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (40 + Math.random() * 140) * k;
      smoke.push({
        x: x + (Math.random() - 0.5) * 14 * k,
        y: y - Math.random() * 8 * k,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.5 - (65 + Math.random() * 90) * k,
        k: k * 1.5,
        age: 0,
        life: 0.45 + Math.random() * 0.45,
        b: true,
        fire: q < 11,
      });
    }
    if (smoke.length > 320) smoke.splice(0, smoke.length - 320);
  }
}

export interface HeliRenderContext {
  g: CanvasRenderingContext2D;
  heli: HelicopterState;
  bombs: BombProjectile[];
  explosions: ExplosionEffect[];
  craters: BlastCrater[];
  heliSprite: HTMLCanvasElement | null;
  player: CarState;
  Z0: number;
  YH: number;
  yp: number;
  CX: number;
  f: number;
  hwI: (y: number) => number;
  pw0: number;
  yTop?: number;
}

export function drawBombCratersAndReticles(ctx: HeliRenderContext): void {
  const { g, craters, bombs, explosions, player, Z0, YH, yp, CX, f, hwI, pw0 } = ctx;

  // Ground scorch craters
  for (const cr of craters) {
    const d = cr.z - player.d;
    if (d < -6 || d > 300) continue;
    const k = Z0 / (Z0 + d);
    const y = YH + (yp - YH) * k;
    const x = CX + cr.u * f * hwI(y);
    const rx = Math.max(4, pw0 * 0.28 * k);
    const ry = Math.max(2, rx * 0.34);
    g.fillStyle = 'rgba(10, 10, 14, 0.72)';
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255, 110, 30, 0.35)';
    g.lineWidth = Math.max(1, 2 * k);
    g.stroke();
  }

  // Incoming bomb target reticles on asphalt + shrinking shadow
  const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.025);
  for (const b of bombs) {
    const d = b.targetD - player.d;
    if (d < -4 || d > 320) continue;
    const k = Z0 / (Z0 + d);
    const y = YH + (yp - YH) * k;
    const x = CX + b.targetU * f * hwI(y);
    const prog = Math.min(1, b.elapsed / b.duration);
    const rx = Math.max(5, pw0 * 0.36 * k);
    const ry = Math.max(2, rx * 0.34);

    // Target hazard ring + crosshairs
    g.save();
    g.strokeStyle = `rgba(255, 68, 42, ${0.45 + 0.5 * pulse})`;
    g.lineWidth = Math.max(1.5, 3.2 * k);
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.stroke();

    g.beginPath();
    g.moveTo(x - rx * 0.5, y);
    g.lineTo(x + rx * 0.5, y);
    g.moveTo(x, y - ry * 0.5);
    g.lineTo(x, y + ry * 0.5);
    g.stroke();

    // Shrinking inner ring
    g.strokeStyle = `rgba(255, 220, 70, ${0.6 + 0.35 * prog})`;
    g.lineWidth = Math.max(1, 2 * k);
    g.beginPath();
    g.ellipse(x, y, rx * (1.25 - 0.85 * prog), ry * (1.25 - 0.85 * prog), 0, 0, Math.PI * 2);
    g.stroke();

    // Growing shadow of falling bomb
    g.fillStyle = `rgba(0, 0, 0, ${0.25 + 0.45 * prog})`;
    g.beginPath();
    g.ellipse(x, y, rx * (0.2 + 0.45 * prog), ry * (0.2 + 0.45 * prog), 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Ground flash shockwaves
  for (const ex of explosions) {
    const d = ex.d - player.d;
    if (d < -6 || d > 320) continue;
    const k = Z0 / (Z0 + d);
    const y = YH + (yp - YH) * k;
    const x = CX + ex.u * f * hwI(y);
    const t = ex.age / ex.life;
    const rad = Math.max(8, pw0 * (0.4 + 0.9 * t) * k);

    g.save();
    // Bright shock ring
    g.globalAlpha = Math.max(0, 1 - t);
    g.strokeStyle = t < 0.3 ? '#fff3a0' : '#ff6b1a';
    g.lineWidth = Math.max(2, 6 * k * (1 - t));
    g.beginPath();
    g.ellipse(x, y, rad, rad * 0.42, 0, 0, Math.PI * 2);
    g.stroke();

    // Core pixel fireball burst
    if (t < 0.65) {
      const fRad = rad * (1 - t * 0.5) * 0.65;
      g.fillStyle = t < 0.25 ? '#fff8cc' : '#ff8a1f';
      g.fillRect(x - fRad * 0.7, y - fRad * 1.1, fRad * 1.4, fRad * 1.1);
      g.fillStyle = '#ff3a1a';
      g.fillRect(x - fRad * 0.9, y - fRad * 0.7, fRad * 1.8, fRad * 0.65);
    }
    g.restore();
  }
}

export function drawHelicopterAndBombs(ctx: HeliRenderContext): void {
  const { g, heli, bombs, heliSprite, player, Z0, YH, yp, CX, f, hwI, pw0, yTop = 0 } = ctx;

  // Draw falling bombs in the air
  for (const b of bombs) {
    const d = b.d - player.d;
    if (d < -4 || d > 320) continue;
    const k = Z0 / (Z0 + d);
    const groundY = YH + (yp - YH) * k;
    const x = CX + b.u * f * hwI(groundY);
    const meterPx = pw0 * 0.52 * k;
    const y = groundY - b.alt * meterPx;
    const bw = Math.max(4, 14 * k);
    const bh = Math.max(7, 26 * k);

    g.save();
    g.translate(x, y);
    // Pixel bomb body + fins + glowing orange fuse
    g.fillStyle = '#1f2633';
    g.fillRect(-bw * 0.45, -bh * 0.8, bw * 0.9, bh * 0.65);
    g.fillStyle = '#475569';
    g.fillRect(-bw * 0.3, -bh * 0.75, bw * 0.25, bh * 0.5);
    // Tail fins
    g.fillStyle = '#dc2626';
    g.fillRect(-bw * 0.65, -bh, bw * 1.3, bh * 0.25);
    // Nose warhead
    g.fillStyle = '#f59e0b';
    g.fillRect(-bw * 0.3, -bh * 0.15, bw * 0.6, bh * 0.22);
    g.restore();
  }

  // Draw helicopter if active in sky
  if (heli.phase === 'waiting' || heli.phase === 'cooldown') return;

  const d = heli.d - player.d;
  if (d < 4 || d > 340) return;

  const k = Z0 / (Z0 + d);
  const groundY = YH + (yp - YH) * k;
  const x = CX + heli.u * f * hwI(groundY);
  const meterPx = pw0 * 0.52 * k;

  // Draw helicopter ground shadow on the road surface
  const shadowRx = Math.max(10, pw0 * 1.15 * k);
  const shadowRy = Math.max(3, shadowRx * 0.22);
  g.save();
  g.fillStyle = 'rgba(0, 0, 0, 0.34)';
  g.beginPath();
  g.ellipse(x, groundY, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Draw helicopter backside sprite in the sky
  const drawW = Math.max(24, pw0 * 3.15 * k);
  const aspect = heliSprite && heliSprite.width > 0 ? heliSprite.height / heliSprite.width : 0.46;
  const drawH = drawW * aspect;
  const rawY = groundY - heli.alt * meterPx;
  const y = Math.max(yTop + drawH * 0.62 + 12, rawY);

  g.save();
  g.translate(x, y);
  // Subtle banking roll matching lateral motion + hover bob
  g.rotate(clamp(heli.sv * 0.16, -0.22, 0.22));
  g.imageSmoothingEnabled = false;

  if (heliSprite && heliSprite.width > 0) {
    g.drawImage(heliSprite, -drawW / 2, -drawH * 0.55, drawW, drawH);
  } else {
    g.fillStyle = '#4f6d7a';
    g.fillRect(-drawW * 0.2, -drawH * 0.3, drawW * 0.4, drawH * 0.45);
  }

  // Subtle spinning rotor blur strip along top main rotor hub so blades feel active
  const rotorSpan = drawW * (0.65 + 0.32 * Math.abs(Math.cos(heli.rotorPhase)));
  g.fillStyle = 'rgba(210, 225, 245, 0.28)';
  g.fillRect(-rotorSpan / 2, -drawH * 0.43, rotorSpan, Math.max(2, drawH * 0.045));

  // Red anti-collision strobe during attack
  if (heli.phase === 'attacking') {
    const strobe = Math.sin(heli.rotorPhase * 0.35) > 0.35;
    if (strobe) {
      g.fillStyle = 'rgba(255, 65, 50, 0.9)';
      g.fillRect(
        -Math.max(2, drawW * 0.018),
        -drawH * 0.38,
        Math.max(3, drawW * 0.036),
        Math.max(3, drawW * 0.036)
      );
    }
  }
  g.restore();
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
