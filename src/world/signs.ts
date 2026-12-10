import { ditherPattern } from '../engine/stage';
import type { Ctx } from '../engine/paint';

/**
 * Wayfinding aboard: small hanging holo-signs that point to the Council
 * Chamber, lettered in a 3x5 pixel font so they sit in the art, and the faint
 * glimmer that now and then gives away something worth a closer look.
 */

const GLYPHS: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  H: '101101111101101', I: '111010010010111', L: '100100100100111', M: '101111111101101', N: '110101101101101',
  O: '010101101101010', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111',
  ' ': '000000000000000',
};
const ARROWS: Record<'l' | 'r' | 'u', string[]> = {
  l: ['00100', '01100', '11111', '01100', '00100'],
  r: ['00100', '00110', '11111', '00110', '00100'],
  u: ['00100', '01110', '11111', '00100', '00100'],
};

function text(g: Ctx, s: string, x: number, y: number) {
  for (const ch of s) {
    const bits = GLYPHS[ch] ?? GLYPHS[' '];
    for (let i = 0; i < 15; i++) if (bits[i] === '1') g.fillRect(x + (i % 3), y + Math.floor(i / 3), 1, 1);
    x += 4;
  }
}

export interface Sign { x: number; dir: 'l' | 'r' | 'u'; label: string }

/** One hanging sign, centred at x (screen), its plate top at y. */
export function drawSign(g: Ctx, sx: number, y: number, sign: Sign, t: number) {
  const tw = sign.label.length * 4 - 1;
  const w = tw + 5 + 4 + 6, h = 11;
  const x = Math.round(sx - w / 2);
  // chains up to the ceiling
  g.fillStyle = '#2a2458';
  for (let cy = 0; cy < y; cy += 2) { g.fillRect(x + 3, cy, 1, 1); g.fillRect(x + w - 4, cy, 1, 1); }
  // plate
  g.fillStyle = '#0a0824'; g.fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle = '#17123f'; g.fillRect(x, y, w, h);
  g.fillStyle = '#231b5c'; g.fillRect(x, y, w, 1);
  const pulse = 0.75 + Math.sin(t * 2.2 + sx * 0.05) * 0.2;
  g.globalAlpha = pulse;
  g.fillStyle = '#ff8fd0'; g.fillRect(x, y + h - 1, w, 1);
  const arrowFirst = sign.dir === 'l';
  const ax = arrowFirst ? x + 3 : x + w - 8;
  const tx = arrowFirst ? x + 10 : x + 3;
  g.fillStyle = '#ffe3f4';
  text(g, sign.label, tx, y + 3);
  g.fillStyle = '#7ff0f6';
  const a = ARROWS[sign.dir];
  const nudge = Math.round(Math.sin(t * 3) * 0.8);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (a[r][c] === '1') g.fillRect(ax + c + (sign.dir === 'u' ? 0 : sign.dir === 'l' ? -nudge : nudge), y + 3 + r + (sign.dir === 'u' ? -Math.abs(nudge) : 0), 1, 1);
  g.globalAlpha = 1;
  // soft glow under the plate
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.18 * pulse;
  g.fillStyle = '#ff5fb4'; g.fillRect(x - 2, y + h + 1, w + 4, 2);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/** A brief four-pointed glimmer. `k` 0..1 is how far through the twinkle it is. */
export function drawGlint(g: Ctx, x: number, y: number, k: number) {
  g.globalCompositeOperation = 'lighter';
  // between flashes a single pixel keeps winking, so the spot can always be found
  if (k >= 1) {
    const w = Math.sin(k * 5.3);
    if (w > 0.2) { g.globalAlpha = 0.35 + w * 0.4; g.fillStyle = '#fff3c8'; g.fillRect(x, y, 1, 1); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    return;
  }
  const s = Math.sin(k * Math.PI);
  const arm = Math.round(1 + s * 5);
  // a soft square of light behind the star
  g.globalAlpha = 0.12 + s * 0.18; g.fillStyle = '#ffd98a';
  g.fillRect(x - 3, y - 3, 7, 7);
  // the four-point star: long arms, a short diagonal cross at its brightest
  g.globalAlpha = 0.45 + s * 0.55; g.fillStyle = '#ffe6a8';
  g.fillRect(x - arm, y, arm * 2 + 1, 1);
  g.fillRect(x, y - arm, 1, arm * 2 + 1);
  if (s > 0.5) { g.fillStyle = '#cdb8ff'; for (const d of [-2, 2]) { g.fillRect(x + d, y + d, 1, 1); g.fillRect(x + d, y - d, 1, 1); } }
  g.globalAlpha = 1; g.fillStyle = '#ffffff';
  g.fillRect(x, y, 1, 1);
  if (s > 0.6) g.fillRect(x - 1, y - 1, 3, 3);
  // a smaller star trails it
  const k2 = k - 0.35;
  if (k2 > 0 && k2 < 0.65) { const s2 = Math.sin((k2 / 0.65) * Math.PI); g.globalAlpha = 0.5 + s2 * 0.5; g.fillStyle = '#fff3c8'; const a2 = Math.round(s2 * 2); g.fillRect(x + 5 - a2, y - 4, a2 * 2 + 1, 1); g.fillRect(x + 5, y - 4 - a2, 1, a2 * 2 + 1); }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/**
 * Something is wrong aboard: a slow warning glow gathered at the edges of the
 * frame (never over the middle, never a flash).
 */
export function alertEdge(g: Ctx, t: number, w: number, h: number, color = '#842070') {
  const k = 0.5 + 0.5 * Math.sin(t * 1.6);
  const bands: [number, number][] = [[0, 3 + Math.round(k * 2)], [4, 2 + Math.round(k * 2)], [8, 1 + Math.round(k)]];
  for (const [d, lvl] of bands) {
    g.fillStyle = ditherPattern(g, lvl, color);
    g.fillRect(d, d, w - d * 2, 4); g.fillRect(d, h - d - 4, w - d * 2, 4);
    g.fillRect(d, d + 4, 4, h - d * 2 - 8); g.fillRect(w - d - 4, d + 4, 4, h - d * 2 - 8);
  }
}
