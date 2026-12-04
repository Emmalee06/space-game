import { canvas, ctx2d, ellipse, mix, outline, poly, px, rect, type Ctx } from '../engine/paint';
import type { NpcId } from '../content/npcs';

/**
 * NPC sprites, painted in code. The playable characters live in chars.ts.
 *
 * Each NPC has a base look plus variants for later decades (Tank's bigger
 * vehicle, Miso's delivery hat, Pot's tree, what Egg hatched into…). Small
 * animations that belong to one NPC are drawn live in `drawNpc`.
 */

const INK = '#0a0816';

// ---------------------------------------------------------------------------
// NPCs: one static sprite each (outlined), bobbed and lit at draw time.
// ---------------------------------------------------------------------------

const npcCache = new Map<string, HTMLCanvasElement>();

type Creature = Exclude<NpcId, 'lab' | 'relaycore'>;

/** NPC sprite. Feet are at the bottom-centre of the canvas. */
export function npcSprite(id: NpcId, frame = 0, variant = ''): HTMLCanvasElement {
  const key = `${id}|${frame}|${variant}`;
  let c = npcCache.get(key);
  if (c) return c;
  const cid = id as Creature;
  const [w, h] = sizeOf(cid, variant);
  const base = canvas(w, h);
  const g = ctx2d(base);
  (NPC_PAINT[cid] ?? NPC_PAINT.box)(g, w, h, frame, variant);
  c = outline(base, INK);
  npcCache.set(key, c);
  return c;
}

function sizeOf(id: Creature, v: string): [number, number] {
  if (id === 'tank' && (v === 'big' || v === 'fleet')) return [34, 28];
  if (id === 'pot' && v === 'tree') return [22, 34];
  if (id === 'pot' && v === 'sapling') return [16, 28];
  if (id === 'egg' && v.startsWith('hatch')) return [16, 22];
  if (id === 'gum' && v === 'big') return [26, 22];
  if (id === 'grub' && v === 'armour') return [26, 36];
  if (id === 'miso' && v === 'boss') return [24, 24];
  return NPC_SIZE[id] ?? [16, 20];
}

const NPC_SIZE: Record<Creature, [number, number]> = {
  mochi: [18, 22], miso: [24, 18], fin: [18, 24], grub: [22, 34], moth: [30, 30], grandma: [20, 22], spoon: [18, 22], egg: [14, 18],
  sock: [16, 30], bread: [20, 18], bub: [18, 20], bell: [18, 28], pot: [14, 22], pebble: [14, 12], box: [16, 22], tub: [26, 18], bean: [22, 22],
  tank: [26, 22], dust: [18, 12], mop: [12, 28], e404: [16, 24], whale: [26, 20], gum: [20, 18], zip: [16, 24], duo: [16, 26],
};

const legs = (g: Ctx, x: number, y: number, h: number, c: string, gap = 3, f = 0) => {
  rect(g, x, y + (f ? -1 : 0), 2, h, c); rect(g, x + gap, y, 2, h + (f ? -1 : 0), c);
};

const NPC_PAINT: Record<Creature, (g: Ctx, w: number, h: number, f: number, v: string) => void> = {
  mochi(g, w, h) {
    ellipse(g, w / 2, h - 7, 7, 6, (nx, ny) => (ny < -0.4 && nx < 0 ? '#ffffff' : ny > 0.5 ? '#d8cce8' : '#f4eef8'));
    px(g, 6, h - 8, '#1a1628'); px(g, 11, h - 8, '#1a1628'); px(g, 5, h - 6, '#ffb0d0'); px(g, 12, h - 6, '#ffb0d0');
    rect(g, 8, h - 15, 2, 4, '#8a90a8');
    ellipse(g, w / 2, h - 17, 6, 3, (nx, ny) => (ny < 0 ? '#c8d0e8' : '#7a84a8'));
    rect(g, 8, h - 21, 1, 4, '#9aa8c0'); px(g, 8, h - 22, '#5ee8f0');
  },
  miso(g, w, h, f, v) {
    // A small green courier. The leaf umbrella is opened and closed live.
    ellipse(g, 10, h - 6, 7, 5.5, (nx, ny) => (ny < -0.3 ? '#8ae07a' : ny > 0.4 ? '#3a8a4a' : '#5ec06a'));
    px(g, 6, h - 10, '#ffffff'); px(g, 13, h - 10, '#ffffff'); px(g, 6, h - 9, '#1a1628'); px(g, 13, h - 9, '#1a1628');
    if (v === 'sad') { rect(g, 8, h - 5, 4, 1, '#2a6a3a'); px(g, 7, h - 6, '#2a6a3a'); px(g, 12, h - 6, '#2a6a3a'); }
    else { rect(g, 8, h - 6, 4, 1, '#2a6a3a'); }
    legs(g, 7, h - 2, 2, '#3a8a4a', 4, f);
    // satchel of letters
    rect(g, 1, h - 9, 5, 5, '#a8784a'); rect(g, 2, h - 10, 3, 1, '#f4eee0');
    // the lantern
    rect(g, 18, h - 9, 3, 4, '#ffc46a'); px(g, 19, h - 8, '#fff0c0'); rect(g, 19, h - 11, 1, 2, '#5a4a2a');
    if (v === 'post' || v === 'boss') { rect(g, 4, h - 15, 12, 2, '#d8423a'); rect(g, 6, h - 17, 8, 2, '#d8423a'); rect(g, 9, h - 16, 2, 1, '#ffd45a'); }
    if (v === 'boss') { rect(g, 13, h - 22, 1, 5, '#8a6a3a'); rect(g, 14, h - 22, 4, 3, '#ffd45a'); }
    if (v === 'badge') { rect(g, 4, h - 16, 12, 3, '#3a4a6a'); rect(g, 4, h - 14, 13, 1, '#24304a'); rect(g, 14, h - 7, 2, 2, '#c8c4dc'); }
  },
  fin(g, w, h, f) {
    legs(g, 5, h - 6, 6, '#7a84a0', 6, f);
    ellipse(g, w / 2, h - 13, 8, 8, (nx, ny) => (nx < -0.4 && ny < -0.3 ? '#e8f8ff' : ny > 0.3 ? '#4a8ac8' : '#a8d8f0'));
    ellipse(g, w / 2 + 1, h - 12, 3.5, 2.5, '#ff8a3a'); px(g, w / 2 + 3, h - 13, '#1a1628');
    px(g, w / 2 - 3, h - 12, '#ffb070'); px(g, w / 2 - 4, h - 13, '#ff8a3a'); px(g, w / 2 - 4, h - 11, '#ff8a3a');
    rect(g, 3, h - 22, 12, 1, '#c8e8f8');
    rect(g, 4, h - 5, 10, 1, '#5a6a8a');
  },
  grub(g, w, h, f, v) {
    legs(g, 5, h - 9, 9, '#4a5a4a', 8, f);
    rect(g, 3, h - 26, 16, 18, '#6a7a64'); rect(g, 3, h - 26, 16, 2, '#98a490'); rect(g, 16, h - 24, 3, 16, '#464e46');
    rect(g, 0, h - 24, 3, 10, '#5e685c'); rect(g, 19, h - 24, 3, 10, '#5e685c');
    rect(g, 6, h - 32, 10, 7, '#464e46'); rect(g, 7, h - 31, 8, 5, '#2a3a4a');
    ellipse(g, 11, h - 28, 2, 1.5, '#ff9ab8'); px(g, 12, h - 29, '#1a1628');
    rect(g, 7, h - 20, 2, 2, '#ff4a5a'); rect(g, 10, h - 20, 5, 1, '#c8c4a0');
    if (v === 'armour') { rect(g, 1, h - 27, 20, 3, '#3a4030'); rect(g, 20, h - 26, 5, 2, '#5a6a4a'); rect(g, 22, h - 30, 2, 4, '#5a6a4a'); px(g, 23, h - 31, '#ff4a5a'); }
  },
  moth(g, w, h) {
    ellipse(g, 7, 12, 7, 9, (nx, ny) => (ny < 0 ? '#c8b8e8' : '#9a8ac0'));
    ellipse(g, 23, 12, 7, 9, (nx, ny) => (ny < 0 ? '#c8b8e8' : '#9a8ac0'));
    ellipse(g, 7, 10, 2.5, 2.5, '#5a4a7a'); ellipse(g, 23, 10, 2.5, 2.5, '#5a4a7a');
    poly(g, [[9, h], [21, h], [18, 10], [12, 10]], '#2a1e40');
    rect(g, 13, 11, 4, 18, '#3a2a58');
    ellipse(g, 15, 8, 4, 4, '#f4ecd8'); px(g, 13, 8, '#1a1628'); px(g, 17, 8, '#1a1628');
    px(g, 12, 3, '#d8c8a0'); px(g, 11, 2, '#d8c8a0'); px(g, 18, 3, '#d8c8a0'); px(g, 19, 2, '#d8c8a0');
    rect(g, 22, h - 9, 3, 4, '#ffc46a'); px(g, 23, h - 8, '#fff0c0');
  },
  grandma(g, w, h, f) {
    rect(g, 7, 2, 12, 16, '#8a5a3a'); rect(g, 7, 2, 12, 2, '#b07a50'); rect(g, 9, 6, 8, 3, '#6a4228'); rect(g, 17, 4, 2, 13, '#5a3a24');
    legs(g, 6, h - 4, 4, '#4a3a5a', 3, f);
    rect(g, 4, h - 11, 8, 7, '#7a5aa0');
    ellipse(g, 8, h - 14, 4, 3.5, '#b8e0c0'); rect(g, 6, h - 19, 4, 2, '#f4f0ff');
    px(g, 6, h - 14, '#1a1628'); px(g, 9, h - 14, '#1a1628');
  },
  spoon(g, w, h, f) {
    legs(g, 5, h - 5, 5, '#5a6680', 5, f);
    rect(g, 4, h - 14, 10, 9, '#a8b4cc'); rect(g, 4, h - 14, 10, 1, '#e0e8f4'); rect(g, 12, h - 13, 2, 8, '#6a7490');
    rect(g, 5, h - 20, 8, 6, '#c8d0e0'); rect(g, 6, h - 18, 2, 2, '#5ee8f0'); rect(g, 10, h - 18, 2, 2, '#5ee8f0');
    rect(g, 14, h - 15, 1, 6, '#c8d0e0'); ellipse(g, 15.5, h - 17, 2, 3, '#e8eef8');
    rect(g, 2, h - 12, 2, 4, '#a8b4cc');
  },
  egg(g, w, h, f, v) {
    if (v.startsWith('hatch')) {
      const axis = v.slice(6);
      // Half a shell on the ground, and whatever came out of it.
      poly(g, [[2, h], [14, h], [13, h - 5], [11, h - 3], [9, h - 6], [7, h - 3], [5, h - 6], [3, h - 4]], '#f4eee0');
      ellipse(g, 8, h - 9, 4.5, 4.5, axis === 'military' ? '#8a9a6a' : axis === 'corporate' ? '#ffb0d0' : axis === 'divided' ? '#9a94b0' : '#8ae07a');
      px(g, 6, h - 10, '#1a1628'); px(g, 9, h - 10, '#1a1628');
      if (axis === 'military') { rect(g, 4, h - 15, 9, 3, '#4a5a3a'); rect(g, 3, h - 13, 11, 1, '#3a4030'); }
      if (axis === 'corporate') { rect(g, 7, h - 6, 2, 4, '#2a2a3a'); px(g, 7, h - 6, '#d8423a'); }
      if (axis === 'shared') { rect(g, 11, h - 14, 1, 6, '#7a5a3a'); ellipse(g, 12, h - 15, 2, 1.5, '#5ec06a'); }
      if (axis === 'divided') { rect(g, 5, h - 15, 6, 2, '#c8c4dc'); }
      return;
    }
    ellipse(g, w / 2, h - 7, 5.5, 7, (nx, ny) => (nx < -0.3 && ny < 0 ? '#ffffff' : nx > 0.4 ? '#d8d0c0' : '#f4eee0'));
    ellipse(g, w / 2, h - 12, 6, 3, (nx, ny) => (ny < 0 ? '#ffd040' : '#d8a020')); rect(g, 1, h - 11, 12, 1, '#c89020');
    px(g, 5, h - 7, '#1a1628'); px(g, 8, h - 7, '#1a1628');
    if (v === 'crack') { px(g, 9, h - 5, '#5a5040'); px(g, 10, h - 4, '#5a5040'); px(g, 9, h - 3, '#5a5040'); px(g, 10, h - 2, '#5a5040'); }
  },
  sock(g, w, h, f) {
    legs(g, 4, h - 8, 8, '#5a6680', 5, f);
    rect(g, 3, h - 16, 10, 8, '#7a84a0'); rect(g, 3, h - 16, 10, 1, '#a8b4cc');
    for (let y = 0; y < 13; y++) rect(g, 5, h - 29 + y, 6, 1, y % 4 < 2 ? '#e8e0f0' : '#d8423a');
    rect(g, 4, h - 29, 8, 3, '#e8e0f0');
    rect(g, 6, h - 25, 2, 2, '#1a1628'); px(g, 6, h - 25, '#ffffff');
    rect(g, 1, h - 15, 2, 6, '#7a84a0'); rect(g, 13, h - 15, 2, 6, '#7a84a0');
  },
  bread(g, w, h, f) {
    legs(g, 6, h - 3, 3, '#5a3a24', 5, f);
    ellipse(g, 9, h - 9, 8, 6, (nx, ny) => (ny < -0.3 ? '#e8a858' : ny > 0.5 ? '#a8682a' : '#d08840'));
    for (let i = 0; i < 3; i++) rect(g, 4 + i * 4, h - 13, 2, 1, '#f8d090');
    px(g, 6, h - 9, '#1a1628'); px(g, 11, h - 9, '#1a1628');
    rect(g, 15, h - 8, 5, 4, '#5a3a24'); rect(g, 16, h - 9, 3, 1, '#3a2418'); px(g, 17, h - 6, '#ffc46a');
  },
  bub(g, w, h) {
    ellipse(g, w / 2, h - 10, 8, 9, (nx, ny) => { const d = nx * nx + ny * ny; return d > 0.72 ? '#8ad8f0' : nx < -0.3 && ny < -0.3 ? '#e8fcff' : null; });
    ellipse(g, w / 2 + 1, h - 8, 4, 4, (nx, ny) => { const d = nx * nx + ny * ny; return d > 0.5 ? '#c8a8f0' : nx < -0.2 && ny < -0.2 ? '#ffffff' : null; });
    px(g, w / 2, h - 9, '#1a1628'); px(g, w / 2 + 2, h - 9, '#1a1628');
  },
  bell(g, w, h) {
    poly(g, [[3, h], [15, h], [13, h - 12], [5, h - 12]], '#2a2440');
    ellipse(g, 9, h - 19, 7, 8, (nx, ny) => (nx < -0.3 && ny < 0 ? '#fff0a0' : nx > 0.4 ? '#a07020' : '#e0b040'));
    rect(g, 2, h - 13, 14, 2, '#c89030'); ellipse(g, 9, h - 11, 1.5, 1.5, '#8a6020');
  },
  pot(g, w, h, f, v) {
    const cx = Math.floor(w / 2) - 7;
    legs(g, cx + 4, h - 3, 3, '#8a4a2a', 4, f);
    poly(g, [[cx + 2, h - 12], [cx + 12, h - 12], [cx + 11, h - 3], [cx + 3, h - 3]], '#c86a3a'); rect(g, cx + 1, h - 13, 12, 2, '#e08a50');
    px(g, cx + 5, h - 8, '#1a1628'); px(g, cx + 9, h - 8, '#1a1628');
    if (v === 'tree') {
      rect(g, cx + 6, h - 26, 2, 13, '#7a5a3a'); rect(g, cx + 4, h - 20, 2, 1, '#7a5a3a'); rect(g, cx + 8, h - 22, 3, 1, '#7a5a3a');
      ellipse(g, cx + 7, h - 28, 9, 6, (nx, ny) => (ny < -0.3 ? '#8ae07a' : ny > 0.4 ? '#2e7a3a' : '#4aa050'));
      px(g, cx + 3, h - 29, '#ff9ab8'); px(g, cx + 11, h - 27, '#ff9ab8'); px(g, cx + 7, h - 32, '#ffe0f0');
    } else if (v === 'sapling') {
      rect(g, cx + 6, h - 24, 1, 11, '#3a8a40'); ellipse(g, cx + 9, h - 18, 3, 1.5, '#5ec06a'); ellipse(g, cx + 4, h - 21, 3, 1.5, '#5ec06a');
      ellipse(g, cx + 6.5, h - 25, 2.5, 2.5, '#ff9ab8'); px(g, cx + 6, h - 25, '#ffe0f0');
    } else {
      rect(g, cx + 6, h - 21, 1, 9, '#3a8a40'); ellipse(g, cx + 9, h - 17, 3, 1.5, '#5ec06a'); ellipse(g, cx + 6.5, h - 21, 2.5, 2.5, '#ff9ab8'); px(g, cx + 6, h - 21, '#ffe0f0');
    }
  },
  pebble(g, w, h) {
    ellipse(g, 7, h - 6, 6, 5, (nx, ny) => (nx < -0.3 && ny < 0 ? '#b8b4c4' : ny > 0.4 ? '#6a6478' : '#908a9e'));
    px(g, 5, h - 7, '#1a1628'); px(g, 9, h - 7, '#1a1628'); px(g, 3, h - 5, '#6a6478');
    rect(g, 4, h - 1, 2, 1, '#e8c8a0'); rect(g, 8, h - 1, 2, 1, '#e8c8a0');
  },
  box(g, w, h, f, v) {
    const rich = v === 'rich';
    const c = rich ? ['#2a2a3a', '#4a4a6a', '#ffd45a'] : ['#9a6a3a', '#c8965a', '#e0b070'];
    legs(g, 4, h - 7, 7, '#e0b090', 5, f);
    rect(g, 3, h - 2, 4, 2, '#2a2a3a'); rect(g, 9, h - 2, 4, 2, '#2a2a3a');
    rect(g, 1, h - 19, 14, 12, c[1]); rect(g, 13, h - 18, 2, 11, c[0]);
    // Flaps: they flap when Box walks.
    const up = f ? 2 : 0;
    poly(g, [[1, h - 19], [7, h - 19], [5 - up, h - 22 - up], [0 - up, h - 21 - up]], c[2]);
    poly(g, [[8, h - 19], [15, h - 19], [16 + up, h - 21 - up], [10 + up, h - 22 - up]], c[2]);
    px(g, 5, h - 15, '#2a1a10'); px(g, 10, h - 15, '#2a1a10');
    rect(g, 5, h - 11, 6, 1, '#2a1a10'); px(g, 4, h - 12, '#2a1a10'); px(g, 11, h - 12, '#2a1a10');
    if (rich) { rect(g, 6, h - 19, 4, 1, c[2]); px(g, 3, h - 9, c[2]); }
  },
  tub(g, w, h) {
    ellipse(g, 6, h - 2, 2, 2, '#3a3a4a'); ellipse(g, 20, h - 2, 2, 2, '#3a3a4a');
    rect(g, 1, h - 11, 24, 8, '#e8eef8'); rect(g, 1, h - 11, 24, 2, '#ffffff'); rect(g, 1, h - 5, 24, 2, '#a8b4cc');
    ellipse(g, 13, h - 12, 6, 3.5, '#e8503a'); px(g, 11, h - 14, '#ffffff'); px(g, 15, h - 14, '#ffffff'); px(g, 11, h - 13, '#1a1628'); px(g, 15, h - 13, '#1a1628');
    rect(g, 5, h - 15, 3, 2, '#e8503a'); rect(g, 19, h - 15, 3, 2, '#e8503a'); px(g, 5, h - 16, '#e8503a'); px(g, 21, h - 16, '#e8503a');
    rect(g, 22, h - 16, 1, 5, '#a8b4cc');
  },
  bean(g, w, h, f, v) {
    legs(g, 6, h - 3, 3, '#3a7a40', 3, f);
    if (v === 'guard') { rect(g, 3, h - 15, 8, 3, '#5a6a90'); rect(g, 2, h - 13, 10, 1, '#3a4a6a'); }
    ellipse(g, 7, h - 8, 4, 5.5, (nx, ny) => (nx < -0.3 && ny < 0 ? '#a8f0a0' : '#5ec06a'));
    px(g, 6, h - 9, '#1a1628'); px(g, 8, h - 9, '#1a1628');
    // the enormous sword
    poly(g, [[11, h - 6], [21, h - 20], [22, h - 19], [12, h - 5]], '#c8d0e0');
    rect(g, 9, h - 7, 4, 2, '#ffc46a'); rect(g, 10, h - 5, 2, 3, '#8a5a3a');
    for (let i = 0; i < 9; i++) px(g, 13 + i, h - 8 - Math.round(i * 1.4), '#ffffff');
  },
  tank(g, w, h, f, v) {
    const big = v === 'big' || v === 'fleet';
    const body = v === 'fleet' ? ['#3a4a6a', '#5a6a90', '#8a9ac0'] : v === 'retired' ? ['#5a6a3a', '#8a9a5a', '#b8c888'] : ['#3a4030', '#6a7a4a', '#98a870'];
    const W2 = big ? 32 : 24;
    rect(g, 1, h - 6, W2, 6, body[0]); for (let i = 0; i < W2 / 4; i++) ellipse(g, 3.5 + i * 4, h - 3 + (f && i % 2 ? -0 : 0), 1.5, 1.5, '#1a1c14');
    rect(g, 3, h - (big ? 16 : 13), W2 - 4, big ? 10 : 7, body[1]); rect(g, 3, h - (big ? 16 : 13), W2 - 4, 1, body[2]);
    rect(g, W2 - 9, h - (big ? 14 : 12), big ? 13 : 11, 2, body[0]);
    ellipse(g, 10, h - (big ? 19 : 16), 4, 3.5, '#ffd040'); px(g, 11, h - (big ? 20 : 17), '#1a1628'); rect(g, 13, h - (big ? 19 : 16), 3, 1, '#ff8a3a');
    rect(g, W2 - 6, h - 11, 2, 2, '#ff4a5a');
    if (v === 'fleet') { rect(g, 7, h - 23, 6, 2, '#24304a'); rect(g, 6, h - 22, 8, 1, '#ffd45a'); rect(g, 18, h - 15, 3, 2, '#ffd45a'); }
    if (big && v !== 'fleet') rect(g, 7, h - 23, 6, 2, '#3a4030');
    if (v === 'cone') { poly(g, [[3, h - 13], [8, h - 13], [5.5, h - 20]], '#ff8a3a'); rect(g, 4, h - 16, 3, 1, '#ffffff'); }
    if (v === 'retired') { rect(g, 16, h - 15, 6, 2, '#c86a3a'); ellipse(g, 19, h - 17, 2, 2, '#ff5a4a'); ellipse(g, 17, h - 18, 1.5, 1.5, '#3a8a40'); }
  },
  dust(g, w, h) {
    ellipse(g, w / 2, h - 3, 8, 4, (nx, ny, x, y) => ((x * 7 + y * 3) % 5 === 0 ? '#8a8494' : ny < -0.2 ? '#7a7484' : '#5a5464'));
    ellipse(g, 6, h - 6, 2.5, 2, '#c8f0ff'); ellipse(g, 12, h - 6, 2.5, 2, '#c8f0ff'); rect(g, 8, h - 6, 2, 1, '#2a2a3a');
    px(g, 6, h - 6, '#1a1628'); px(g, 12, h - 6, '#1a1628');
  },
  mop(g, w, h, f) {
    rect(g, 2, h - 2, 3, 2, '#e0e0f0'); rect(g, 7, h - 2 + (f ? -1 : 0), 3, 2, '#e0e0f0');
    for (let i = 0; i < 9; i++) rect(g, 1 + i, h - 10, 1, 8, i % 2 ? '#c8c4d0' : '#a8a4b4');
    rect(g, 5, 1, 2, h - 10, '#8a5a3a');
    rect(g, 6, h - 16, 4, 3, '#ffc46a'); px(g, 7, h - 15, '#2a2a3a');
  },
  e404(g, w, h, f) {
    legs(g, 4, h - 5, 5, '#4a5068', 5, f);
    rect(g, 2, h - 14, 12, 9, '#6a7490'); rect(g, 2, h - 14, 12, 1, '#a8b4cc');
    rect(g, 1, h - 23, 14, 9, '#3a4058'); rect(g, 2, h - 22, 12, 7, '#0a1a14');
    for (const [x, y] of [[3, 2], [4, 2], [3, 3], [3, 4], [4, 4], [6, 2], [7, 2], [6, 3], [7, 3], [6, 4], [7, 4], [9, 2], [10, 2], [9, 3], [9, 4], [10, 4]] as const) px(g, 1 + x, h - 23 + y + 1, '#5ef08a');
    px(g, 15, h - 25, '#ffc46a'); rect(g, 7, h - 26, 1, 3, '#a8b4cc');
  },
  gum(g, w, h, f, v) {
    // A pink blob in a tie. Sitting down, it spreads out.
    const sit = f === 2, big = v === 'big';
    const rx = (big ? 11 : 8) + (sit ? 2 : 0), ry = (big ? 8 : 6.5) - (sit ? 1.5 : 0);
    ellipse(g, w / 2, h - ry - 1, rx, ry, (nx, ny) => (nx < -0.35 && ny < -0.2 ? '#ffd0e4' : ny > 0.45 ? '#d86a9a' : '#ff9ac4'));
    px(g, w / 2 - 3, h - ry - 3, '#1a1628'); px(g, w / 2 + 2, h - ry - 3, '#1a1628');
    rect(g, w / 2 - 2, h - ry, 4, 1, '#a83a6a');
    poly(g, [[w / 2 - 1, h - ry + 2], [w / 2 + 1, h - ry + 2], [w / 2 + 2, h - 3], [w / 2, h - 1], [w / 2 - 2, h - 3]], '#3a4a8a');
    rect(g, w / 2 - 1, h - ry + 1, 2, 1, '#5a6ab0');
    if (big) { rect(g, w / 2 - 4, h - 2 * ry - 1, 8, 2, '#2a2a3a'); rect(g, w / 2 - 3, h - 2 * ry - 5, 6, 4, '#2a2a3a'); px(g, w / 2 + 5, h - ry, '#ffd45a'); }
  },
  zip(g, w, h, f) {
    // A courier's jacket with nobody in it. The collar holds its shape.
    legs(g, 5, h - 6, 6, '#3a3a5a', 4, f);
    poly(g, [[2, h - 7], [14, h - 7], [13, h - 18], [3, h - 18]], '#d8a03a');
    rect(g, 7, h - 18, 2, 11, '#a87020'); rect(g, 2, h - 9, 12, 2, '#a87020');
    rect(g, 0, h - 17, 2, 7, '#d8a03a'); rect(g, 14, h - 17, 2, 7, '#d8a03a');
    poly(g, [[3, h - 18], [13, h - 18], [12, h - 22], [4, h - 22]], '#c89030');
    rect(g, 5, h - 21, 6, 3, '#1a1426'); // empty collar
    px(g, 10, h - 14, '#5ee8f0');
  },
  duo(g, w, h, f) {
    // Two small creatures under one long coat, pretending.
    legs(g, 4, h - 4, 4, '#4a3a2a', 5, f);
    poly(g, [[2, h - 4], [14, h - 4], [12, h - 18], [4, h - 18]], '#5a4a3a');
    rect(g, 7, h - 18, 2, 14, '#3a2e24'); rect(g, 3, h - 10, 10, 1, '#3a2e24');
    rect(g, 3, h - 13, 2, 2, '#ffd45a');
    ellipse(g, 8, h - 20, 4, 3.5, '#a8d080'); px(g, 6, h - 21, '#1a1628'); px(g, 9, h - 21, '#1a1628');
    rect(g, 4, h - 24, 8, 2, '#2a2a3a'); rect(g, 5, h - 26, 6, 2, '#2a2a3a');
    // the second one peeks out between the buttons
    px(g, 7, h - 8, '#a8d080'); px(g, 8, h - 8, '#a8d080'); px(g, 7, h - 9, '#1a1628');
  },
  whale(g, w, h) {
    ellipse(g, 12, h - 7, 11, 6, (nx, ny) => (ny > 0.35 ? '#c8d8f0' : ny < -0.4 ? '#7aa8e0' : '#4a7ac0'));
    poly(g, [[22, h - 8], [26, h - 12], [26, h - 4]], '#4a7ac0');
    px(g, 5, h - 8, '#1a1628'); rect(g, 3, h - 5, 5, 1, '#2a4a80');
    rect(g, 9, h - 18, 7, 6, '#d8423a'); rect(g, 9, h - 18, 7, 1, '#ff8a6a'); rect(g, 11, h - 16, 3, 1, '#2a1018'); rect(g, 16, h - 18, 1, 4, '#5a6680');
  },
};

/** A portrait-sized copy of a sprite with a soft backdrop, for dialogue boxes. */
export function portraitOf(src: HTMLCanvasElement, accent: string, size = 40): HTMLCanvasElement {
  const c = canvas(size, size);
  const g = ctx2d(c);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x - size / 2, y - size * 0.55) / size;
    g.fillStyle = d < 0.42 ? mix(accent, '#0e1230', 0.78 + d * 0.4) : '#0b0e24';
    g.fillRect(x, y, 1, 1);
  }
  const s = Math.min(1, (size - 4) / Math.max(src.width, src.height));
  const w = Math.round(src.width * s), h = Math.round(src.height * s);
  g.drawImage(src, Math.round((size - w) / 2), size - h - 2, w, h);
  return c;
}

// ---------------------------------------------------------------------------
// Live NPC drawing: the little things each one does.
// ---------------------------------------------------------------------------

export interface NpcLive {
  t: number;
  moving: boolean;
  face: number;
  variant: string;
  /** 0..1 while Tank is turning round. */
  turn?: number;
  /** 0..1 how far through the chapter (Pot grows). */
  grow?: number;
  /** Seconds since this NPC last moved (Gum settles). */
  still?: number;
  highlight?: boolean;
}

export function drawNpc(g: Ctx, id: NpcId, x: number, y: number, o: NpcLive) {
  const t = o.t;
  if (id === 'box' && o.variant === 'gone') return;
  let frame = o.moving ? Math.floor(t * 6) % 2 : 0;
  if (id === 'gum' && !o.moving && (o.still ?? 0) > 0.8) frame = 2;
  const img = npcSprite(id, frame, o.variant);
  const floaty = id === 'whale' || id === 'bub' || id === 'moth';
  let bob = floaty ? Math.round(Math.sin(t * 2 + x * 0.01) * 2) - (id === 'whale' ? 8 : 6) : o.moving ? 0 : Math.round(Math.sin(t * 2.4 + y) * 0.6);
  let dx = 0;
  if (id === 'egg' && o.variant !== '' && !o.variant.startsWith('hatch') || id === 'egg' && !o.variant) {
    // Egg shakes now and then, harder as it gets closer to hatching.
    const k = Math.sin(t * 0.9 + 1.3);
    if (k > (o.variant === 'crack' ? 0.4 : 0.75)) dx = Math.round(Math.sin(t * 40));
  }
  if (id === 'tank' && o.turn) { dx = Math.round(Math.sin(t * 22) * 1); bob = -Math.round(Math.abs(Math.sin(o.turn * Math.PI * 3))); }
  if (!floaty) rect(g, Math.round(x - img.width / 2 + 3), Math.round(y - 1), img.width - 6, 2, '#0a0a1a');
  else ellipse(g, Math.round(x), Math.round(y), 5, 1.5, '#0a0a1a');
  const sx = Math.round(x - img.width / 2) + dx, sy = Math.round(y - img.height + 1 + bob);
  g.save();
  let flip = o.face < 0 && id !== 'e404';
  if (id === 'tank' && o.turn) {
    // A three-point turn, done very carefully: squash, flip halfway, unsquash.
    const k = Math.abs(Math.cos(o.turn * Math.PI));
    if (o.turn < 0.5) flip = !flip;
    g.translate(Math.round(x), 0); g.scale((flip ? -1 : 1) * Math.max(0.25, k), 1); g.translate(-Math.round(x), 0);
    g.drawImage(img, sx, sy);
    g.restore();
    if (Math.floor(t * 3) % 2) { px(g, x - 14, sy + 4, '#ffd45a'); px(g, x + 14, sy + 4, '#ffd45a'); }
    return;
  }
  if (flip) { g.translate(Math.round(x) * 2, 0); g.scale(-1, 1); }
  g.drawImage(img, sx, sy);
  g.restore();
  const fx = (ax: number) => (flip ? Math.round(x) * 2 - ax : ax);
  switch (id) {
    case 'miso': {
      // Miso opens his umbrella indoors. Then remembers. Then forgets.
      const open = Math.sin(t * 0.45 + 2) > -0.2;
      const ux = fx(sx + 11);
      if (open) {
        const top = Math.round(y) - 25 + bob;
        ellipse(g, ux, top, 11, 5, (nx, ny) => (ny < -0.2 ? '#7ac860' : Math.abs(nx) < 0.08 ? '#3a7a30' : ny > 0.6 ? '#2e6a28' : '#4aa040'));
        rect(g, ux, top + 3, 1, 12, '#5a4a2a');
      } else {
        const top = Math.round(y) - 16 + bob;
        poly(g, [[ux + 7, top], [ux + 10, top], [ux + 9, top + 13], [ux + 8, top + 13]], '#4aa040');
        rect(g, ux + 8, top - 2, 1, 3, '#5a4a2a');
      }
      break;
    }
    case 'fin': {
      // The water in Fin's helmet sloshes when he moves.
      const amp = o.moving ? 1.5 : 0.6;
      for (let i = -5; i <= 5; i++) {
        const wy = sy + 7 + Math.round(Math.sin(t * 5 + i * 0.7) * amp + (i * (o.moving ? Math.sin(t * 6) * 0.15 : 0)));
        px(g, fx(sx + 9 + i), wy, '#e8f8ff');
      }
      break;
    }
    case 'pot': {
      // Pot grows through the chapter: a bud, then a leaf, then a flower.
      const k = o.grow ?? 0;
      const top = sy + (o.variant === 'tree' ? 2 : o.variant === 'sapling' ? 3 : 1);
      if (k > 0.3) px(g, fx(sx + img.width / 2 - 3), top + 3, '#8ae07a');
      if (k > 0.6) px(g, fx(sx + img.width / 2 + 3), top + 2, '#8ae07a');
      if (k > 0.85) px(g, fx(sx + img.width / 2), top - 1, '#ffe0f0');
      break;
    }
    case 'moth': {
      // Wings flutter; the light it carries flickers.
      const f = Math.sin(t * 14) > 0 ? 1 : 0;
      if (f) { px(g, sx + 1, sy + 6, '#e8dcf8'); px(g, sx + img.width - 2, sy + 6, '#e8dcf8'); }
      if (Math.sin(t * 9) > 0.3) px(g, fx(sx + 23), sy + img.height - 8, '#fff8d0');
      break;
    }
    case 'bell': break;
  }
  if (o.highlight) {
    for (let i = 0; i < 3; i++) px(g, Math.round(x) - 1 + i, sy - 4 + Math.round(Math.sin(t * 6) * 1), '#ffd45a');
  }
}

/** Moth's lamps in the observation deck. */
export function drawLamp(g: Ctx, x: number, y: number, t: number, on: boolean) {
  rect(g, x, y - 18, 1, 18, '#3a3a5a');
  rect(g, x - 2, y - 21, 5, 3, '#5a5a7a');
  if (on) {
    rect(g, x - 1, y - 20, 3, 1, Math.sin(t * 7 + x) > 0.9 ? '#fff0c0' : '#ffd27a');
    g.save(); g.globalAlpha = 0.12 + 0.04 * Math.sin(t * 3 + x); ellipse(g, x, y - 18, 9, 7, '#ffd27a'); g.restore();
  }
}

/** Mop's clean trail: a fading sheen on the floor. */
export function drawMopTrail(g: Ctx, pts: { x: number; y: number; at: number }[], now: number) {
  for (const p of pts) {
    const age = (now - p.at) / 1000;
    if (age > 6) continue;
    const a = 1 - age / 6;
    if (Math.floor(p.x + p.y) % 3 === 0) px(g, Math.round(p.x), Math.round(p.y), mix('#4a5a8a', '#c8e8ff', a));
    if (a > 0.7 && Math.floor(p.x * 7 + p.y) % 11 === 0) px(g, Math.round(p.x) + 1, Math.round(p.y) - 1, '#ffffff');
  }
}
