import { ellipse, glow, line, mix, px, rect, type Ctx } from '../engine/paint';
import type { Hologram, World } from '../content/scenario';
import { dominant } from '../content/scenario';
import { DOOR, TILE } from '../world/map';
import { drawShip } from './ships';
import { drawPlanet } from './planets';

/**
 * The council chamber's live props (the hologram, chairs), the doors the world
 * locks, and the things on the ship that change as the decades pass.
 */

const T = (n: number) => n * TILE;

export const AXIS_COLOR: Record<string, string> = {
  military: '#ff5a5a',
  shared: '#7ae89a',
  corporate: '#ffc84a',
  divided: '#b48ae6',
};

/**
 * The hologram over the council table. `k` 0..1 = how far it has risen.
 * `tint` recolours it after a decision; null = neutral cyan.
 */
export function drawHologram(g: Ctx, x: number, y: number, t: number, holo: Hologram, k: number, tint: string | null, world: World) {
  if (k <= 0) return;
  const base = tint ?? '#5ee8f0';
  const hi = mix(base, '#ffffff', 0.55);
  const dim = mix(base, '#0b0f22', 0.55);
  // Projector beam from the table
  g.save();
  g.globalAlpha = 0.18 * k;
  for (let i = 0; i < 26; i++) {
    const w = 3 + i * 0.9;
    rect(g, x - w, y - i, w * 2, 1, base);
  }
  g.restore();
  const cy = y - 30 - Math.round(Math.sin(t * 1.3) * 1.5);
  const r = Math.round(12 * k);
  if (r < 2) return;
  // The moon, drawn in scanlines with a flicker.
  g.save();
  g.globalAlpha = 0.85;
  ellipse(g, x, cy, r, r, (nx, ny, gx, gy) => {
    if ((gy + Math.floor(t * 12)) % 3 === 0) return null;
    const d = Math.hypot(nx, ny);
    const lit = nx * -0.6 + ny * -0.5 + 0.4;
    const crater = Math.sin(gx * 0.9 + 1) * Math.cos(gy * 1.3) > 0.7;
    if (d > 0.88) return hi;
    return crater ? dim : lit > 0.4 ? hi : lit > 0 ? base : dim;
  });
  g.restore();
  // What the chapter is about
  if (holo === 'luma_zone') {
    // A boundary ring: dashed, rotating.
    for (let a = 0; a < Math.PI * 2; a += 0.12) {
      const aa = a + t * 0.6;
      if (Math.floor(a / 0.12) % 3 === 0) continue;
      px(g, x + Math.cos(aa) * (r + 6), cy + Math.sin(aa) * (r + 6) * 0.45, hi);
    }
    // Ice field marker
    const blink = Math.sin(t * 4) > 0;
    rect(g, x + 3, cy - 3, 3, 3, blink ? '#ffffff' : hi);
  } else if (holo === 'luma_pump') {
    // A pump tower on the surface, and drops that stop/start.
    rect(g, x - 1, cy - r - 8, 3, 8, hi);
    rect(g, x - 3, cy - r - 9, 7, 2, hi);
    for (let i = 0; i < 4; i++) {
      const dy = ((t * 18 + i * 7) % 28);
      const flowing = tint !== null ? tint !== AXIS_COLOR.divided : Math.sin(t * 0.7) > 0;
      if (flowing) px(g, x + 6 + i * 3, cy - r - 6 + dy, '#9ad8ff');
    }
  } else {
    // Routes: lines out to colonies. Closed ones blink red.
    const colonies = 6;
    for (let i = 0; i < colonies; i++) {
      const a = (i / colonies) * Math.PI * 2 + 0.3;
      const ex = x + Math.cos(a) * (r + 16), ey = cy + Math.sin(a) * (r + 10) * 0.6;
      const closed = i < Math.round((world.military + world.divided) / 2) % colonies;
      line(g, x + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6, ex, ey, closed ? '#ff5a5a' : hi, closed ? 2 : 0, Math.floor(t * 6));
      rect(g, ex - 1, ey - 1, 3, 3, closed && Math.sin(t * 5 + i) > 0 ? '#ff5a5a' : hi);
    }
  }
  if (tint) glow(g, x, cy, r, r + 10, tint, 0.35);
}

/** A council chair. dir: which way the sitter faces (1 left, 2 right, 3 up, 0 down). */
export function drawChair(g: Ctx, x: number, y: number, dir: number, color: string, front: boolean) {
  const X = Math.round(x), Y = Math.round(y);
  if (!front) {
    // The back of the chair, behind the sitter.
    if (dir === 1) { rect(g, X + 6, Y - 22, 3, 20, '#2a1e3a'); rect(g, X + 7, Y - 21, 1, 18, color); }
    else if (dir === 2) { rect(g, X - 9, Y - 22, 3, 20, '#2a1e3a'); rect(g, X - 8, Y - 21, 1, 18, color); }
    else if (dir === 0) { rect(g, X - 9, Y - 26, 18, 6, '#2a1e3a'); rect(g, X - 8, Y - 25, 16, 1, color); }
    rect(g, X - 8, Y - 6, 16, 4, '#3a2a4e');
    rect(g, X - 8, Y - 6, 16, 1, mix(color, '#ffffff', 0.3));
    return;
  }
  // Legs and the front edge.
  rect(g, X - 7, Y - 2, 2, 3, '#1a1226');
  rect(g, X + 5, Y - 2, 2, 3, '#1a1226');
  if (dir === 3) { rect(g, X - 9, Y - 14, 18, 10, '#2a1e3a'); rect(g, X - 8, Y - 13, 16, 1, color); }
}

/** A door the world has locked (security zone, members-only). */
export function drawLockedDoor(g: Ctx, id: string, kind: 'military' | 'corporate', t: number) {
  const d = DOOR[id];
  if (!d) return;
  const X = d.x * TILE, Y = d.y * TILE, W = d.w * TILE, H = d.h * TILE;
  if (kind === 'military') {
    // Laser bars and hazard stripes.
    for (let i = 0; i < 4; i++) {
      const yy = Y + 6 + i * 11;
      const on = Math.sin(t * 9 + i) > -0.7;
      rect(g, X, yy, W, 1, on ? '#ff4a5a' : '#7a1a2a');
      if (on) { g.save(); g.globalAlpha = 0.25; rect(g, X, yy - 1, W, 3, '#ff4a5a'); g.restore(); }
    }
    for (let x = 0; x < W; x += 4) rect(g, X + x, Y + H - 4, 2, 3, x % 8 ? '#1a1a1a' : '#ffc84a');
    rect(g, X + W / 2 - 5, Y + H / 2 - 4, 10, 7, '#2a0a10');
    rect(g, X + W / 2 - 4, Y + H / 2 - 3, 8, 1, '#ff6a7a');
    rect(g, X + W / 2 - 1, Y + H / 2 - 1, 2, 3, '#ff6a7a');
  } else {
    // A velvet rope and a price sign.
    for (let x = 0; x < W; x++) px(g, X + x, Y + H / 2 + Math.round(Math.sin((x / W) * Math.PI) * 3), x % 2 ? '#a02a4a' : '#c83a5a');
    for (const sx of [X + 1, X + W - 3]) { rect(g, sx, Y + H / 2 - 4, 2, 12, '#d8a84a'); rect(g, sx - 1, Y + H / 2 - 5, 4, 2, '#ffe08a'); }
    rect(g, X + W / 2 - 6, Y + 4, 12, 8, '#3a2a10');
    rect(g, X + W / 2 - 5, Y + 5, 10, 6, Math.sin(t * 2) > 0 ? '#ffc84a' : '#d89a2a');
    rect(g, X + W / 2 - 1, Y + 6, 2, 4, '#3a2a10');
  }
}

/** Wall spots on the corridors that get dressed differently as the world changes. */
const WALL_SPOTS: [number, number][] = [];
for (const x of [5, 15, 24, 38, 45, 58]) WALL_SPOTS.push([T(x), T(13) - 2]);
for (const x of [5, 15, 24, 38, 45, 58]) WALL_SPOTS.push([T(x), T(29) - 2]);

/** Everything that changes on the ship between chapters. */
export function drawWorldDecor(g: Ctx, world: World, chapter: number, t: number) {
  if (chapter === 0) return;
  const d = dominant(world);
  WALL_SPOTS.forEach(([x, y], i) => {
    const kind = i % 2 === 0 ? d : (world.military >= 2 ? 'military' : world.corporate >= 2 ? 'corporate' : world.shared >= 2 ? 'shared' : world.divided >= 2 ? 'divided' : d);
    switch (kind) {
      case 'military': {
        // A red beacon and a SECURITY plate.
        rect(g, x - 8, y - 12, 16, 7, '#2a0a12');
        for (let k = 0; k < 12; k += 3) rect(g, x - 6 + k, y - 10, 2, 3, '#ff6a7a');
        const on = Math.sin(t * 5 + i) > 0.3;
        rect(g, x - 1, y - 18, 3, 3, on ? '#ff4a5a' : '#6a1420');
        if (on) glow(g, x, y - 16, 1, 9, '#ff4a5a', 0.35);
        break;
      }
      case 'corporate': {
        // An advert screen, always scrolling.
        rect(g, x - 11, y - 16, 22, 12, '#1a1408');
        for (let yy = 0; yy < 10; yy++) for (let xx = 0; xx < 20; xx++) {
          const v = (xx + Math.floor(t * 8)) % 20;
          if ((yy === 3 || yy === 6) && v % 3 !== 0 && v < 15) px(g, x - 10 + xx, y - 15 + yy, yy === 3 ? '#ffc84a' : '#ff8ac8');
        }
        rect(g, x - 11, y - 16, 22, 1, '#ffe08a');
        break;
      }
      case 'shared': {
        // A hanging plant and a colony pennant string.
        rect(g, x, y - 20, 1, 6, '#5a4a2a');
        ellipse(g, x, y - 12, 4, 3, (nx, ny) => (ny < -0.2 ? '#8ae890' : '#3a8a4a'));
        for (let k = -3; k <= 3; k++) px(g, x + k * 2 + Math.round(Math.sin(t * 2 + k)), y - 9 + Math.abs(k) % 2, '#4aa040');
        for (let k = 0; k < 5; k++) { const cx = x - 16 + k * 8; rect(g, cx, y - 22, 3, 2, ['#ff7ac8', '#5ee8f0', '#ffc46a', '#8ae890', '#b48ae6'][k]); px(g, cx + 1, y - 20, '#ffffff'); }
        break;
      }
      case 'divided': {
        // Tape across the wall, and a border sign split in four colours.
        for (let k = -10; k < 10; k++) px(g, x + k, y - 8 + ((k + Math.floor(t)) % 2), (k & 2) ? '#ffc84a' : '#1a1a1a');
        ['#ff5a5a', '#7ae89a', '#ffc84a', '#5ee8f0'].forEach((c, k) => rect(g, x - 8 + k * 4, y - 16, 4, 5, c));
        break;
      }
    }
  });
  // Floors: the divided ship paints lines across its corridors.
  if (world.divided >= 2) {
    for (const x of [T(20), T(44)]) for (const y0 of [T(13), T(29)]) for (let y = 0; y < 32; y += 2) rect(g, x, y0 + y, 2, 1, (y & 4) ? '#ffc84a' : '#2a2a2a');
  }
  if (world.military >= 3) {
    // A guard post outside the Observation Deck.
    rect(g, T(55), T(13) + 4, 12, 8, '#2a0a12');
    rect(g, T(55) + 1, T(13) + 5, 10, 2, Math.sin(t * 3) > 0 ? '#ff4a5a' : '#7a1a2a');
  }
}

/** Things seen through the windows: the backdrop changes with the world. */
export function drawWindowView(g: Ctx, world: World, chapter: number, t: number, offX: number, offY: number, w: number) {
  // Luma is always out there.
  drawPlanet(g, Math.round(w * 0.7 - offX * 0.15), Math.round(28 - offY * 0.2), { kind: 'luna', r: 9, spin: t * 0.01 });
  if (chapter === 0) return;
  const d = dominant(world);
  if (d === 'military' || world.military >= 3) {
    // Patrol ships, red running lights.
    for (let i = 0; i < 2; i++) {
      const x = ((t * 14 + i * 300) % (w + 120)) - 60 - offX * 0.2;
      drawShip(g, 'vanta', Math.round(x), Math.round(40 + i * 20 - offY * 0.2), t, 1);
      if (Math.sin(t * 6 + i) > 0) px(g, Math.round(x) + 2, Math.round(42 + i * 20 - offY * 0.2), '#ff4a5a');
    }
  }
  if (d === 'corporate') {
    // A billboard satellite.
    const x = Math.round(w * 0.35 - offX * 0.18), y = Math.round(22 - offY * 0.2);
    rect(g, x - 16, y - 6, 32, 12, '#2a1e08');
    rect(g, x - 15, y - 5, 30, 10, Math.sin(t * 2) > 0 ? '#ffc84a' : '#ff8ac8');
    for (let k = 0; k < 6; k++) rect(g, x - 12 + k * 4, y - 1, 2, 2, '#2a1e08');
    rect(g, x - 1, y + 6, 2, 8, '#6a5a3a');
  }
  if (d === 'shared') {
    // Lots of small civilian ships, coming and going.
    for (let i = 0; i < 5; i++) {
      const x = ((t * (8 + i * 3) + i * 140) % (w + 80)) - 40 - offX * 0.2;
      drawShip(g, i % 2 ? 'mirrow' : 'drift', Math.round(x), Math.round(18 + (i % 3) * 18 - offY * 0.2), t, i % 2 ? 1 : -1);
    }
  }
  if (d === 'divided') {
    // Buoys strung across the sky: borders.
    for (let i = 0; i < 12; i++) {
      const x = Math.round(i * (w / 11) - offX * 0.2), y = Math.round(50 + Math.sin(i) * 6 - offY * 0.2);
      rect(g, x, y, 2, 2, ['#ff5a5a', '#7ae89a', '#ffc84a', '#5ee8f0'][Math.floor(i / 3)]);
      if (Math.sin(t * 3 + i) > 0.6) px(g, x, y - 1, '#ffffff');
    }
  }
}

/** A pointer at the edge of the screen toward somewhere off-screen. */
export function drawGuide(g: Ctx, sx: number, sy: number, tx: number, ty: number, t: number, color: string) {
  const a = Math.atan2(ty - sy, tx - sx);
  const r = 24 + Math.sin(t * 6) * 3;
  const x = sx + Math.cos(a) * r, y = sy - 18 + Math.sin(a) * r;
  const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
  // A chunky chevron with a dark outline.
  for (let i = 0; i < 9; i++) {
    const half = Math.max(0, (9 - i) * 0.9);
    for (let k = -half; k <= half; k += 0.5) {
      const X = Math.round(x + ux * i + vx * k), Y = Math.round(y + uy * i + vy * k);
      px(g, X, Y, i === 0 || Math.abs(k) > half - 1 ? '#3a2a10' : color);
    }
  }
  glow(g, x + ux * 4, y + uy * 4, 2, 12, color, 0.3);
}
