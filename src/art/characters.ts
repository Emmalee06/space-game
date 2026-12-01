import { bayer, canvas, ctx2d, ellipse, line, mix, outline, poly, px, ramp, rect, sprite, type Ctx } from '../engine/paint';
import type { FactionId, Speaker } from '../game/types';
import { C, R, type Ramp } from './palette';

/**
 * Character portraits (64x64). One key light from the upper left, a rim light
 * on the right in each character's accent colour, 1px ink outline. Every
 * species has a silhouette you could recognise in shadow.
 */
export interface Face { blink?: boolean; talk?: boolean }

const S = 64;
const cache = new Map<string, HTMLCanvasElement>();

/** Shaded ellipse, lit from the top-left, dithered between tones. */
function ball(g: Ctx, cx: number, cy: number, rx: number, ry: number, pal: Ramp, bias = 0, d = 0.8) {
  ellipse(g, cx, cy, rx, ry, (nx, ny, x, y) => ramp(pal, 0.6 - nx * 0.3 - ny * 0.32 + bias, x, y, d));
}

function shadedPoly(g: Ctx, pts: [number, number][], pal: Ramp, bias = 0) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const tmp = canvas(S, S);
  const tg = ctx2d(tmp);
  poly(tg, pts, '#ffffff');
  const d = tg.getImageData(0, 0, S, S).data;
  for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) {
    if (x < 0 || y < 0 || x >= S || y >= S || !d[(y * S + x) * 4 + 3]) continue;
    const nx = (x - (x0 + x1) / 2) / Math.max(1, (x1 - x0) / 2), ny = (y - (y0 + y1) / 2) / Math.max(1, (y1 - y0) / 2);
    px(g, x, y, ramp(pal, 0.55 - nx * 0.3 - ny * 0.2 + bias, x, y, 0.8));
  }
}

/** Rim light: paint the right-hand silhouette edge in an accent colour. */
function rim(cv: HTMLCanvasElement, color: string, width = 1) {
  const g = ctx2d(cv);
  const img = g.getImageData(0, 0, cv.width, cv.height);
  const a = (x: number, y: number) => x >= 0 && y >= 0 && x < cv.width && y < cv.height && img.data[(y * cv.width + x) * 4 + 3] > 0;
  const hits: [number, number][] = [];
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    if (!a(x, y)) continue;
    for (let k = 1; k <= width; k++) if (!a(x + k, y)) { hits.push([x, y]); break; }
  }
  for (const [x, y] of hits) px(g, x, y, (x + y) % 3 === 0 ? mix(color, '#ffffff', 0.3) : color);
}

const ACCENT: Record<Speaker, string> = { kite: C.cyan, oru: '#a8f0a0', halloran: C.pink, quill: C.amber, lumen: '#c8a8ff', varga: C.cyan, sela: '#b896d8' };

export function portrait(who: Speaker, face: Face = {}): HTMLCanvasElement {
  const key = `${who}|${face.blink ? 1 : 0}|${face.talk ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fig = canvas(S - 2, S - 2);
  const g = ctx2d(fig);
  PAINT[who](g, face);
  rim(fig, ACCENT[who]);
  const out = canvas(S, S);
  const og = ctx2d(out);
  // Background: a deep panel with a dithered glow in the character's colour + scanlines
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - S * 0.4, y - S * 0.38) / S;
    og.fillStyle = (0.6 - d) * 0.8 > bayer(x, y) ? mix(ACCENT[who], '#101828', 0.82) : y % 2 ? '#0a0f1a' : '#0c1220';
    og.fillRect(x, y, 1, 1);
  }
  og.drawImage(outline(fig, '#05080f'), 0, 0);
  cache.set(key, out);
  return out;
}

const SKIN_BROWN = ['#3a1e14', '#6a3a26', '#94573a', '#b8784e', '#d89a6c', '#f0c09a'];
const SILVER = ['#2a2a3a', '#4a4a60', '#7a7a94', '#a8a8c0', '#d4d4e6', '#f4f4ff'];

const PAINT: Record<Speaker, (g: Ctx, f: Face) => void> = {
  // ------------------------------------------------------------------------
  varga(g, f) {
    // Coat with a high collar
    shadedPoly(g, [[2, 61], [8, 46], [20, 42], [42, 42], [54, 46], [60, 61]], ['#0a1022', '#121a36', '#1f2a50', '#2e3a6a', '#45528f']);
    shadedPoly(g, [[18, 42], [24, 52], [31, 46], [38, 52], [44, 42], [40, 38], [22, 38]], ['#121a36', '#1f2a50', '#2e3a6a', '#45528f']);
    line(g, 24, 52, 31, 46, C.cyan); line(g, 38, 52, 31, 46, '#36a8c8');
    ellipse(g, 46, 52, 2, 2, C.cyan); px(g, 46, 52, C.white);
    // Neck
    ball(g, 31, 40, 5, 5, SKIN_BROWN, -0.15);
    // Face
    ball(g, 31, 26, 11, 14, SKIN_BROWN, 0.05);
    // Jaw shadow + cheekbone light
    for (let x = 23; x < 40; x++) px(g, x, 37 + Math.round(Math.abs(x - 31) * 0.15), '#6a3a26');
    px(g, 23, 28, '#f0c09a'); px(g, 24, 29, '#f0c09a');
    // Eyes
    for (const [ex, dir] of [[26, -1], [36, 1]] as const) {
      if (f.blink) { rect(g, ex - 2, 26, 5, 1, '#3a1e14'); continue; }
      rect(g, ex - 2, 25, 5, 2, '#f4eeff');
      rect(g, ex - 1 + (dir < 0 ? 0 : 0), 25, 2, 2, ex === 36 ? C.cyan : '#3a2a20');
      px(g, ex, 25, '#0a0a14');
      rect(g, ex - 2, 24, 5, 1, '#3a1e14');
      rect(g, ex - 3, 22, 6, 1, '#4a4a60'); // brow
    }
    // Cybernetic eye ring (right)
    for (let a = 0; a < 6.28; a += 0.4) px(g, 36 + Math.cos(a) * 4, 26 + Math.sin(a) * 3.5, a > 3 ? '#36a8c8' : '#1f6a8a');
    // Nose + mouth
    line(g, 31, 27, 32, 32, '#94573a'); px(g, 30, 32, '#6a3a26'); px(g, 33, 32, '#6a3a26');
    if (f.talk) { rect(g, 28, 35, 7, 2, '#3a1e14'); rect(g, 29, 36, 5, 1, '#a8326e'); } else rect(g, 28, 35, 7, 1, '#6a3a26');
    // Hair: silver, asymmetric, swept
    shadedPoly(g, [[19, 26], [18, 14], [24, 8], [34, 7], [42, 10], [45, 18], [44, 24], [38, 16], [30, 15], [24, 19], [22, 30]], SILVER);
    for (const [x0, y0, x1, y1] of [[24, 10, 38, 15], [21, 16, 26, 26], [30, 8, 43, 17], [19, 20, 22, 30]] as const) line(g, x0, y0, x1, y1, '#f4f4ff');
    // Earpiece
    rect(g, 42, 26, 2, 5, '#1f6a8a'); px(g, 43, 27, C.cyanHi);
  },

  // ------------------------------------------------------------------------
  oru(g, f) {
    // Robe with a hood draped behind the head
    shadedPoly(g, [[0, 61], [6, 40], [16, 34], [46, 34], [56, 40], [62, 61]], R.violet);
    shadedPoly(g, [[14, 36], [31, 44], [48, 36], [44, 61], [18, 61]], ['#2e1a52', '#4a2f7e', '#6a3fa0', '#8c5cc8']);
    // Beads
    for (let i = 0; i < 13; i++) ball(g, 16 + i * 2.5, 39 + Math.sin((i / 12) * Math.PI) * 4, 1.2, 1.2, R.warm, 0.25);
    // Head: wide, flat, frog
    ball(g, 31, 27, 23, 14, R.frog, 0.05);
    // Throat sac
    ellipse(g, 31, 35, 13, 5, (nx, ny, x, y) => ramp(['#2f8a5e', '#5ec87a', '#a8f0a0', '#e4ffd0'], 0.6 - ny * 0.3 - nx * 0.1 + (f.talk ? 0.15 : 0), x, y));
    // Spots & wrinkles
    for (const [x, y, r] of [[13, 25, 2], [16, 30, 1.5], [49, 24, 2], [46, 30, 1.5], [26, 19, 1.5], [38, 20, 1.2]] as const) ellipse(g, x, y, r, r, '#1e5a4a');
    for (let x = 22; x < 41; x += 3) px(g, x, 22, '#2f8a5e');
    // Eyes: big, bulging, on top
    for (const ex of [16, 46]) {
      ball(g, ex, 15, 9, 9, R.frog, 0.12);
      if (f.blink) { ellipse(g, ex, 16, 7, 3, (_nx, ny, x, y) => ramp(R.frog, 0.4 - ny * 0.2, x, y)); line(g, ex - 6, 16, ex + 6, 16, '#12322e'); continue; }
      ellipse(g, ex, 15, 6.5, 6.5, (nx, ny, x, y) => ramp(R.warm, 0.92 - ny * 0.35 - Math.hypot(nx, ny) * 0.25, x, y));
      rect(g, ex - 5, 14, 11, 2, '#0d0b1e');
      rect(g, ex - 3, 13, 7, 1, '#2a1010');
      px(g, ex - 3, 11, C.white); px(g, ex - 2, 11, C.white); px(g, ex - 3, 12, '#fff0c0');
      // Heavy upper lid (old, patient)
      for (let x = ex - 6; x <= ex + 6; x++) px(g, x, 9 + Math.round(Math.abs(x - ex) * 0.25), '#1e5a4a');
    }
    // Mouth: a long, kind line
    for (let x = 10; x <= 52; x++) px(g, x, 31 + Math.round(Math.sin(((x - 10) / 42) * Math.PI) * 1.6), '#0a1c1e');
    if (f.talk) { ellipse(g, 31, 34, 9, 2, '#3a1030'); rect(g, 26, 34, 10, 1, '#a8326e'); }
    // Cheeks
    ellipse(g, 9, 29, 2, 1, '#ff7ac8'); ellipse(g, 53, 29, 2, 1, '#ff7ac8');
    // Reed staff with a glowing bulb
    line(g, 58, 61, 60, 20, '#6e3424'); line(g, 59, 61, 61, 20, '#a85a34');
    ellipse(g, 60, 17, 3, 3, (nx, ny) => (Math.hypot(nx + 0.3, ny + 0.3) < 0.5 ? C.white : '#a8f0a0'));
  },

  // ------------------------------------------------------------------------
  halloran(g, f) {
    // Armoured shoulders with neon edges
    shadedPoly(g, [[0, 61], [4, 46], [16, 40], [46, 40], [58, 46], [62, 61]], ['#0d0b1e', '#1a1030', '#2e1a52', '#4a2f7e']);
    line(g, 4, 46, 16, 40, C.pink); line(g, 46, 40, 58, 46, '#a8326e');
    for (let i = 0; i < 3; i++) { rect(g, 8 + i * 4, 50, 2, 6, i === 0 ? C.pink : '#a8326e'); }
    rect(g, 26, 52, 10, 2, C.amber); rect(g, 28, 55, 6, 1, C.amber); rect(g, 29, 57, 4, 1, C.amber);
    // Cables from collar to helm (lit)
    for (const [x0, x1, c] of [[20, 22, C.pink], [42, 40, C.cyan]] as const) for (let y = 30; y < 44; y++) px(g, x0 + (x1 - x0) * ((y - 30) / 14), y, (y + 1) % 4 ? c : C.white);
    // High collar
    shadedPoly(g, [[16, 44], [20, 34], [42, 34], [46, 44]], ['#1a1030', '#2e1a52', '#4a2f7e', '#6a3fa0']);
    // The helm: tall, faceted, no face
    shadedPoly(g, [[19, 36], [18, 12], [24, 3], [38, 3], [44, 12], [43, 36]], ['#0d0b1e', '#1f1a4a', '#2c2766', '#3d3a8a', '#6a5ab8', '#9a8ae0']);
    for (const rx of [24, 28, 34, 38]) line(g, rx, 5, rx, 15, '#151233');
    line(g, 31, 3, 31, 16, '#6a5ab8');
    // Visor slit
    rect(g, 19, 20, 24, 4, '#05080f');
    const v = f.blink ? '#163a5a' : f.talk ? C.cyanHi : C.cyan;
    rect(g, 20, 21, 22, 1, v); rect(g, 22, 22, 18, 1, f.blink ? '#0e2033' : '#36a8c8');
    if (!f.blink) { const sx = 21 + ((Date.now() / 120) % 20); px(g, sx, 21, C.white); }
    // Mouth grille
    for (let i = 0; i < 5; i++) rect(g, 25 + i * 3, 29, 1, 4, f.talk && i % 2 ? '#a8326e' : '#151233');
    rect(g, 24, 28, 15, 1, '#3d3a8a');
  },

  // ------------------------------------------------------------------------
  quill(g, f) {
    // Gold-plated collar
    shadedPoly(g, [[2, 61], [10, 44], [52, 44], [60, 61]], ['#2a1010', '#6a2a1a', '#9a5a1a']);
    for (let i = 0; i < 7; i++) shadedPoly(g, [[10 + i * 6, 44], [16 + i * 6, 44], [15 + i * 6, 61], [11 + i * 6, 61]], i % 2 ? ['#6a2a1a', '#b0502a', '#ff8a3a'] : ['#b0502a', '#ffc46a', '#fff0c0']);
    rect(g, 10, 44, 42, 1, '#fff0c0');
    // Neck
    ball(g, 31, 41, 5, 5, R.violet, 0);
    // Face: long, violet
    ball(g, 31, 28, 10, 13, R.violet, 0.18);
    // Crest fins
    const fins: [number, number][] = [[10, 4], [16, 0], [24, -2], [31, -3], [38, -2], [46, 0], [52, 4]];
    for (const [tx, ty] of fins) shadedPoly(g, [[27, 18], [35, 18], [tx + 2, ty + 2], [tx - 1, ty + 2]], tx < 31 ? ['#b0502a', '#ffc46a', '#fff0c0'] : ['#9a5a1a', '#ff8a3a', '#ffc46a']);
    rect(g, 21, 15, 20, 4, '#ffc46a'); rect(g, 21, 15, 20, 1, '#fff0c0'); rect(g, 21, 18, 20, 1, '#9a5a1a');
    ellipse(g, 31, 16, 2, 2, C.cyan); px(g, 31, 16, C.white);
    // Eyes: pale glow, half-lidded, knowing
    for (const ex of [26, 36]) {
      if (f.blink) { rect(g, ex - 3, 27, 6, 1, '#2e1a52'); continue; }
      rect(g, ex - 3, 26, 6, 1, '#2e1a52');
      rect(g, ex - 3, 27, 6, 1, C.cyanHi); px(g, ex, 27, C.white);
      rect(g, ex - 3, 28, 6, 1, '#4a2f7e');
    }
    // Gold cheek marks
    for (const x of [21, 41]) { px(g, x, 30, C.amber); px(g, x, 31, '#ff8a3a'); px(g, x, 32, C.amber); }
    line(g, 31, 28, 31, 33, '#6a3fa0');
    // A smile that costs extra
    if (f.talk) { rect(g, 27, 36, 8, 2, '#1a1030'); rect(g, 28, 37, 6, 1, '#a8326e'); }
    else { rect(g, 27, 36, 8, 1, '#2e1a52'); px(g, 35, 35, '#2e1a52'); }
    // Earrings
    rect(g, 20, 32, 1, 3, C.amber); rect(g, 42, 32, 1, 3, C.amber);
  },

  // ------------------------------------------------------------------------
  lumen(g, f) {
    // Tentacles with lights, hanging and swaying
    const tcols = ['#4a2f7e', '#6a3fa0', '#8c5cc8'];
    for (let i = 0; i < 9; i++) {
      const bx = 12 + i * 5;
      for (let y = 34; y < 62; y++) {
        const x = bx + Math.sin(y * 0.25 + i) * 2;
        px(g, x, y, tcols[(i + y) % 3]);
        if ((y + i * 3) % 7 === 0) px(g, x, y, (i % 3 ? C.cyanHi : '#f0c8ff'));
      }
    }
    // Bell: translucent dome (dithered), glowing organs inside
    ellipse(g, 31, 24, 24, 18, (nx, ny, x, y) => {
      if (ny > 0.55) return null;
      const d = Math.hypot(nx, ny);
      const edge = d > 0.82;
      if (!edge && bayer(x, y) > 0.55 + ny * 0.2) return null; // translucency
      return ramp(['#2e1a52', '#4a2f7e', '#8c5cc8', '#c8a8ff', '#f0e0ff'], 0.75 - nx * 0.3 - ny * 0.35 - (edge ? 0 : 0.2), x, y);
    });
    // Frilled rim
    for (let x = 8; x <= 54; x++) px(g, x, 34 + ((x % 4) < 2 ? 0 : 1), x % 3 ? '#b48ae6' : '#f0e0ff');
    // Inner organs: a cluster of light (its "face")
    const pulse = f.talk ? 1 : 0;
    ellipse(g, 31, 22, 7 + pulse, 6 + pulse, (nx, ny) => (Math.hypot(nx, ny) < 0.4 ? C.white : Math.hypot(nx, ny) < 0.75 ? '#c8fcff' : '#5ee8f0'));
    for (const [ox, oy] of [[20, 18], [42, 18], [25, 28], [38, 28]] as const) ellipse(g, ox, oy, 2, 2, f.blink ? '#4a2f7e' : '#f0c8ff');
    // Translator ring floating beside it
    for (let a = 0; a < 6.28; a += 0.25) px(g, 54 + Math.cos(a) * 5, 46 + Math.sin(a) * 2, a < 3.14 ? C.cyan : '#1f6a8a');
    px(g, 54, 46, f.talk ? C.white : '#36a8c8');
  },

  // ------------------------------------------------------------------------
  kite(g, f) {
    // Little thruster arms
    shadedPoly(g, [[4, 30], [14, 26], [14, 38], [4, 36]], R.slate, -0.1);
    shadedPoly(g, [[58, 30], [48, 26], [48, 38], [58, 36]], R.slate, -0.25);
    px(g, 4, 33, C.cyan); px(g, 58, 33, C.cyan);
    // Body
    ball(g, 31, 32, 19, 19, R.slate, 0.05, 0.6);
    // Panel seams + rivets
    for (let a = 0.4; a < 2.7; a += 0.05) px(g, 31 + Math.cos(a) * 15, 32 - Math.sin(a) * 15, '#2a3566');
    for (let a = 3.6; a < 5.8; a += 0.05) px(g, 31 + Math.cos(a) * 15, 32 - Math.sin(a) * 15, '#2a3566');
    for (const [x, y] of [[18, 22], [44, 22], [18, 42], [44, 42]] as const) { px(g, x, y, '#d0d8ff'); px(g, x + 1, y + 1, '#2a3566'); }
    // Scuffs and a faded sticker
    line(g, 20, 44, 25, 46, '#9aa8e0'); rect(g, 38, 40, 6, 4, '#a8326e'); rect(g, 39, 41, 4, 1, '#ffb8e2');
    // Antenna
    line(g, 24, 14, 18, 3, '#45528f'); ellipse(g, 18, 2, 2, 2, C.pink); px(g, 17, 1, C.pinkHi);
    // Lens
    ellipse(g, 33, 32, 11, 11, '#05080f');
    for (let a = 0; a < 6.28; a += 0.1) px(g, 33 + Math.cos(a) * 10, 32 + Math.sin(a) * 10, a > 2.5 && a < 5 ? '#45528f' : '#1a1d3a');
    if (f.blink) rect(g, 25, 32, 17, 1, C.cyan);
    else {
      ellipse(g, 33, 32, 7, 7, (nx, ny, x, y) => ramp(R.cyan, 0.95 - Math.hypot(nx, ny) * 0.55 + (f.talk ? 0.12 : 0), x, y));
      ellipse(g, 33, 32, 3, 3, f.talk ? C.white : '#0e2033');
      rect(g, 28, 27, 2, 2, C.white); px(g, 30, 28, C.cyanHi);
    }
  },

  // ------------------------------------------------------------------------
  sela(g, f) {
    // Wings folded behind: big, patterned, lavender
    for (const side of [-1, 1]) ellipse(g, 31 + side * 18, 34, 15, 26, (nx, ny, x, y) => {
      const d = Math.hypot(nx * 1.2 - side * 0.1, ny + 0.2);
      if (d < 0.25) return C.cyanHi;
      if (d < 0.38) return '#1f6a8a';
      if (d > 0.93) return '#4a2f7e';
      return ramp(['#4a2f7e', '#6a5ab8', '#8e74c0', '#b896d8', '#e0ccf2'], 0.65 - ny * 0.3 + (x + y) % 2 * 0.05, x, y, 0.7);
    });
    // Fur collar
    ellipse(g, 31, 46, 16, 9, (nx, ny, x, y) => ((x + y * 2) % 3 === 0 ? '#ffffff' : ramp(['#8e74c0', '#b896d8', '#e0ccf2', '#f4eeff'], 0.7 - ny * 0.3 - nx * 0.2, x, y)));
    // Head: round, fuzzy
    ball(g, 31, 28, 12, 11, ['#4a2f7e', '#8e74c0', '#b896d8', '#e0ccf2', '#f4eeff'], 0.1);
    // Compound eyes: huge, glossy, dark
    for (const ex of [24, 38]) {
      ellipse(g, ex, 27, 6, 7, (_nx, _ny, x, y) => (f.blink ? ramp(['#4a2f7e', '#8e74c0'], 0.5, x, y) : ((x + y) % 2 ? '#0d0b1e' : '#1a1030')));
      if (!f.blink) { rect(g, ex - 3, 23, 2, 2, C.white); px(g, ex + 2, 30, '#36a8c8'); px(g, ex - 1, 25, '#8e74c0'); }
    }
    // Feathered antennae
    for (const side of [-1, 1]) for (let i = 0; i < 16; i++) {
      const x = 31 + side * (4 + i * 0.9), y = 18 - i * 1.0;
      px(g, x, y, '#b896d8');
      if (i % 2 === 0) { px(g, x + side, y - 1, '#e0ccf2'); px(g, x - side, y - 1, '#8e74c0'); }
    }
    // Small mouthparts
    if (f.talk) { px(g, 30, 36, '#2e1a52'); px(g, 32, 36, '#2e1a52'); px(g, 31, 37, '#2e1a52'); }
  },
};

// ---------------------------------------------------------------------------
// Faction emblems (10x8)
// ---------------------------------------------------------------------------

export const EMBLEMS: Record<FactionId, HTMLCanvasElement> = {
  concord: sprite(['...cccc...', '..c....c..', '.c..ww..c.', 'c..wCCw..c', 'c..wCCw..c', '.c..ww..c.', '..c....c..', '...cccc...'], { c: C.cyan, w: C.white, C: '#36a8c8' }),
  mirrow: sprite(['....gg....', '...gGGg...', '.g.gGGg.g.', 'gGg.gg.gGg', '.gGGggGGg.', '..gGGGGg..', '...gggg...', '....ll....'], { g: '#2f8a5e', G: '#a8f0a0', l: '#5ec87a' }),
  vanta: sprite(['....pp....', '...pPPp...', '..pP..Pp..', '.pP.cc.Pp.', 'pP..cc..Pp', 'pPPPPPPPPp', '..........', '..pppppp..'], { p: '#a8326e', P: C.pink, c: C.cyanHi }),
  halcyon: sprite(['...aaaa...', '..aAAAAa..', '.aAa..aAa.', '.aA.yy.Aa.', '.aA.yy.Aa.', '.aAa..aAa.', '..aAAAAa..', '...aaaa...'], { a: '#b0502a', A: C.amber, y: '#fff0c0' }),
  drift: sprite(['...pppp...', '..pPPPPp..', '.pPPWWPPp.', '.pPPPPPPp.', '..p.p.p.p.', '..p..p..p.', '.p..p..p..', '..........'], { p: '#6a3fa0', P: '#b48ae6', W: '#f4eeff' }),
};
