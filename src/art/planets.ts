import { Buf, bayer, mix, ramp } from '../engine/paint';
import { makeNoise3 } from '../engine/noise';
import { C, R, type Ramp } from './palette';

/**
 * Procedural planets. Each world has its own surface function so no two look
 * alike, plus "states" so the same world can be shown thriving, drained,
 * scarred or dark after the 1,000-year jump.
 *
 * Rendering: per-pixel sphere mapping into 3D noise, rotated about the Y axis.
 * Frames are cached lazily, so a rotating planet costs one bake per frame
 * index and is then a cheap blit.
 */

export type PlanetKind = 'terra' | 'mire' | 'vanta' | 'foundry' | 'europa' | 'gas' | 'luna' | 'titan';
export type PlanetState = 'normal' | 'thriving' | 'drained' | 'scar' | 'dark' | 'web' | 'cage';

interface Surface {
  /** Returns [ramp, value 0..1, nightLight colour or null]. p is a unit-sphere point. */
  sample: (x: number, y: number, z: number) => [Ramp, number, string | null];
  atmo?: string;
}

const N = {
  terra: makeNoise3(11), mire: makeNoise3(22), vanta: makeNoise3(33), foundry: makeNoise3(44),
  europa: makeNoise3(55), gas: makeNoise3(66), luna: makeNoise3(77), titan: makeNoise3(88),
};

function surface(kind: PlanetKind, state: PlanetState): Surface {
  switch (kind) {
    case 'terra':
      return {
        atmo: '#7ac8e8',
        sample: (x, y, z) => {
          const n = N.terra.fbm(x * 2.2 + 5, y * 2.2, z * 2.2, 5);
          const cloud = N.terra.fbm(x * 3 + 20, y * 6, z * 3, 4);
          if (cloud > 0.6) return [R.ice, 0.75 + (cloud - 0.6), null];
          if (n > 0.52) return [R.land, (n - 0.52) * 4, n > 0.56 && bayer(Math.floor(x * 80), Math.floor(y * 80)) > 0.8 ? C.amber : null];
          return [R.terra, 0.25 + n * 0.6, null];
        },
      };
    case 'mire': {
      if (state === 'drained')
        return { atmo: '#c8c0c8', sample: (x, y, z) => {
          const n = N.mire.fbm(x * 3, y * 3, z * 3, 5);
          const crack = Math.abs(N.mire.noise(x * 14, y * 14, z * 14) - 0.5) < 0.04;
          return [R.salt, crack ? 0.2 : 0.35 + n * 0.6, null];
        } };
      return {
        atmo: '#a8f0a0',
        sample: (x, y, z) => {
          const n = N.mire.fbm(x * 2.6, y * 2.6, z * 2.6, 5);
          const mist = N.mire.fbm(x * 2 + 9, y * 5, z * 2, 3);
          if (mist > 0.62) return [['#2f8a5e', '#5ec87a', '#a8f0a0', '#e4ffd0'], 0.5 + (mist - 0.62) * 3, null];
          const pool = n < 0.45;
          const lights = state === 'thriving' ? 0.55 : 0.72;
          const glow = N.mire.noise(x * 30, y * 30, z * 30) > lights ? (state === 'thriving' ? C.cyanHi : '#a8f0a0') : null;
          return pool ? [R.cyan, 0.2 + n * 0.5, glow] : [R.frog, 0.25 + (n - 0.45) * 2.4, glow];
        },
      };
    }
    case 'vanta':
      return {
        atmo: '#ff7ac8',
        sample: (x, y, z) => {
          const n = N.vanta.fbm(x * 3, y * 3, z * 3, 4);
          const lon = Math.atan2(x, z), lat = Math.asin(Math.max(-1, Math.min(1, y)));
          const grid = Math.abs(Math.sin(lon * 18)) < 0.12 || Math.abs(Math.sin(lat * 14)) < 0.1;
          const lit = state !== 'dark' && grid && n > 0.4;
          return [R.violet, 0.15 + n * 0.55, lit ? (n > 0.55 ? C.pink : C.cyan) : null];
        },
      };
    case 'foundry': {
      const scar = state === 'scar';
      return {
        atmo: scar ? '#e02a44' : '#d8904a',
        sample: (x, y, z) => {
          const n = N.foundry.fbm(x * 3.2, y * 3.2, z * 3.2, 5);
          const crater = N.foundry.noise(x * 9, y * 9, z * 9);
          const seam = Math.abs(N.foundry.noise(x * 6 + 3, y * 6, z * 6) - 0.5) < 0.035;
          if (scar) return [R.ash, 0.2 + n * 0.6 - (crater > 0.7 ? 0.25 : 0), seam || crater > 0.82 ? C.red : null];
          return [R.rust, 0.25 + n * 0.6 - (crater > 0.72 ? 0.2 : 0), seam ? '#ff8a3a' : null];
        },
      };
    }
    case 'europa':
      return {
        atmo: '#d0e8ff',
        sample: (x, y, z) => {
          const n = N.europa.fbm(x * 2.5, y * 2.5, z * 2.5, 4);
          const linea = Math.abs(N.europa.noise(x * 7, y * 7, z * 7) - 0.5) < 0.03 || Math.abs(N.europa.noise(x * 11 + 4, y * 11, z * 11) - 0.5) < 0.02;
          return linea ? [R.rust, 0.6, null] : [R.ice, 0.35 + n * 0.6, null];
        },
      };
    case 'gas':
      return {
        atmo: '#f8e0b0',
        sample: (x, y, z) => {
          const turb = N.gas.fbm(x * 3, y * 3, z * 3, 3) * 0.5;
          const band = Math.sin((y + turb * 0.35) * 16) * 0.5 + 0.5;
          const spot = Math.hypot(x - 0.35, (y + 0.3) * 1.6) < 0.16 && z > 0;
          return spot ? [R.warm, 0.55, null] : [R.gas, 0.2 + band * 0.7, null];
        },
      };
    case 'titan':
      return {
        atmo: '#f0c070',
        sample: (x, y, z) => {
          const n = N.titan.fbm(x * 2, y * 5, z * 2, 3);
          const sea = N.titan.fbm(x * 4 + 3, y * 4, z * 4, 3) < 0.4;
          return sea ? [R.ash, 0.4 + n * 0.3, null] : [R.haze, 0.3 + n * 0.55, null];
        },
      };
    case 'luna':
    default:
      return {
        sample: (x, y, z) => {
          const n = N.luna.fbm(x * 4, y * 4, z * 4, 4);
          const crater = N.luna.noise(x * 10, y * 10, z * 10) > 0.74;
          return [R.slate, 0.3 + n * 0.6 - (crater ? 0.2 : 0), null];
        },
      };
  }
}

export interface PlanetOpts {
  kind: PlanetKind;
  state?: PlanetState;
  r: number;
  /** Rotation in turns (0..1). */
  spin?: number;
  /** Light direction (towards the light), normalised-ish. */
  light?: [number, number, number];
  /** Axial tilt in radians. */
  tilt?: number;
}

const cache = new Map<string, HTMLCanvasElement>();
const FRAMES = 96;

export function planetImage(o: PlanetOpts): HTMLCanvasElement {
  const state = o.state ?? 'normal';
  const frame = Math.floor((((o.spin ?? 0) % 1) + 1) % 1 * FRAMES);
  const L = o.light ?? [-0.85, -0.3, 0.42];
  const key = `${o.kind}|${state}|${o.r}|${frame}|${L.join(',')}|${o.tilt ?? 0}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const s = surface(o.kind, state);
  const r = o.r, pad = 3, size = r * 2 + pad * 2;
  const b = new Buf(size, size);
  const rot = (frame / FRAMES) * Math.PI * 2;
  const tilt = o.tilt ?? 0.25;
  const ll = Math.hypot(...L);
  const [lx, ly, lz] = [L[0] / ll, L[1] / ll, L[2] / ll];
  const cx = size / 2, cy = size / 2;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5 - cx) / r, ny = (py + 0.5 - cy) / r;
      const d2 = nx * nx + ny * ny;
      if (d2 > 1) {
        // Atmosphere rim on the lit side.
        if (s.atmo && d2 < (1 + 2.2 / r) ** 2) {
          const lit = nx * lx + ny * ly;
          if (lit > 0.1 + bayer(px, py) * 0.5) b.set(px, py, mix(s.atmo, C.ink, 0.35));
        }
        continue;
      }
      const nz = Math.sqrt(1 - d2);
      // Tilt, then rotate about the planet's axis.
      const ty = ny * Math.cos(tilt) - nz * Math.sin(tilt);
      const tz = ny * Math.sin(tilt) + nz * Math.cos(tilt);
      const sx = nx * Math.cos(rot) + tz * Math.sin(rot);
      const sz = -nx * Math.sin(rot) + tz * Math.cos(rot);
      const [pal, v, night] = s.sample(sx, ty, sz);
      const light = nx * lx + ny * ly + nz * lz;
      const shade = light * 0.55 + 0.45;
      if (light < -0.05 + (bayer(px, py) - 0.5) * 0.15) {
        // Night side: dark base + city/bio lights.
        if (night && light < -0.08) { b.set(px, py, night); continue; }
        b.set(px, py, ramp(pal.slice(0, 2), v * 0.6, px, py, 0.6));
        continue;
      }
      let c = ramp(pal, v * shade + (light > 0.85 ? 0.1 : 0), px, py, 0.55);
      // Edge-of-disc rim light on the sunward limb.
      if (d2 > 0.86 && light > 0.35 && s.atmo) c = mix(c, s.atmo, 0.35);
      b.set(px, py, c);
    }
  }
  const img = b.toCanvas();
  if (cache.size > 900) cache.clear();
  cache.set(key, img);
  return img;
}

/** Draw a planet centred at (x, y). */
export function drawPlanet(g: CanvasRenderingContext2D, x: number, y: number, o: PlanetOpts) {
  const img = planetImage(o);
  g.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2));
}

/** Pre-bake every rotation frame for a planet (call during loading/intro). */
export function warmPlanet(o: Omit<PlanetOpts, 'spin'>) {
  for (let f = 0; f < FRAMES; f++) planetImage({ ...o, spin: f / FRAMES });
}
