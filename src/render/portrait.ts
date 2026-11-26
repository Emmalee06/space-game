import { seededRandom } from '../core/rng';
import type { CharacterRole } from '../core/types';
import { PALETTE, bayer, createPixelCanvas } from './pixel';

/**
 * Procedural 24x24 pixel portraits, deterministic per character seed.
 * Placeholder for AI-generated / hand-drawn portraits: keep the signature
 * (seed, role, colour) -> canvas so the art can be swapped without touching UI.
 */
const SIZE = 24;
const SKINS = [
  ['#f6d2b4', '#d9a989', '#a87458'],
  ['#e0a77e', '#b9805c', '#86553a'],
  ['#a8704e', '#83533a', '#5a3524'],
  ['#6e4632', '#53331f', '#38200f'],
  ['#a8c0ff', '#7890d8', '#4a5aa0'], // spacer-born
  ['#d0b0f0', '#a080c8', '#6a4a98'], // gene-modded
];
const HAIR = ['#1a1020', '#3a2418', '#8a5a2a', '#d8c070', '#e8e8f0', '#ff5ec4', '#5ef0ff', '#7a2a2a'];

const OUTFIT: Record<CharacterRole, { main: string; accent: string }> = {
  leader: { main: '#4a2a6a', accent: '#ffc94a' },
  commander: { main: '#2e3a30', accent: '#ffc94a' },
  tribune: { main: '#6a3a4a', accent: '#ff9a7a' },
  executive: { main: '#22222e', accent: '#ff5ec4' },
  scientist: { main: '#d8d8e8', accent: '#5ef0ff' },
  spymaster: { main: '#16141f', accent: '#5a5070' },
  governor: { main: '#3a4a5a', accent: '#9dff7a' },
};

type Grid = (string | null)[][];

export function drawPortrait(seed: number, role: CharacterRole, factionColor: string, scale = 1): HTMLCanvasElement {
  const rnd = seededRandom(seed);
  const skin = SKINS[Math.floor(rnd() * SKINS.length)];
  const hair = HAIR[Math.floor(rnd() * HAIR.length)];
  const style = Math.floor(rnd() * 5); // 0 short, 1 long, 2 bald, 3 crest, 4 cap/helmet
  const cyber = rnd() < 0.25;
  const outfit = OUTFIT[role];
  const g: Grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  const set = (x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) g[y][x] = c; };

  // Shoulders / outfit.
  for (let y = 17; y < SIZE; y++) {
    const half = 5 + (y - 17) * 1.4;
    for (let x = Math.round(11.5 - half); x <= Math.round(11.5 + half); x++) set(x, y, x > 13 + (y - 17) ? shade(outfit.main) : outfit.main);
  }
  // Role details.
  if (role === 'commander' || role === 'leader') { for (let x = 4; x <= 7; x++) set(x, 19, outfit.accent); for (let x = 16; x <= 19; x++) set(x, 19, outfit.accent); }
  if (role === 'executive') { set(11, 18, '#e8e4ff'); set(12, 18, '#e8e4ff'); for (let y = 19; y < SIZE; y++) { set(11, y, outfit.accent); set(12, y, outfit.accent); } }
  if (role === 'scientist') { for (let y = 18; y < SIZE; y++) set(11 + (y % 2), y, outfit.accent); }
  if (role === 'tribune') { for (let x = 7; x <= 16; x++) set(x, 18, outfit.accent); }
  if (role === 'governor') { set(16, 20, outfit.accent); set(17, 20, outfit.accent); }
  // Faction pin.
  set(7, 21, factionColor); set(8, 21, factionColor);

  // Neck.
  for (let y = 15; y <= 17; y++) for (let x = 10; x <= 13; x++) set(x, y, skin[2]);

  // Head (ellipse), lit from the left.
  for (let y = 3; y <= 16; y++) {
    for (let x = 5; x <= 18; x++) {
      const dx = (x - 11.5) / 5.6, dy = (y - 9.5) / 6.6;
      const d = dx * dx + dy * dy;
      if (d > 1) continue;
      const lit = -dx * 0.8 - dy * 0.3 + bayer(x, y) * 0.5;
      set(x, y, lit > 0.45 ? skin[0] : lit > -0.35 ? skin[1] : skin[2]);
    }
  }

  // Hair / headgear.
  if (style === 0 || style === 1) {
    for (let y = 2; y <= 6; y++) for (let x = 5; x <= 18; x++) {
      const dx = (x - 11.5) / 6.2, dy = (y - 8.5) / 6.8;
      if (dx * dx + dy * dy <= 1 && (y < 5 || x < 7 || x > 16)) set(x, y, y === 2 ? shade(hair) : hair);
    }
    if (style === 1) for (let y = 6; y <= 16; y++) { set(5, y, hair); set(6, y, hair); set(17, y, hair); set(18, y, hair); }
  } else if (style === 3) {
    for (let y = 0; y <= 5; y++) { set(11, y, hair); set(12, y, hair); if (y < 3) { set(10, y + 1, shade(hair)); set(13, y + 1, shade(hair)); } }
  } else if (style === 4) {
    const cap = role === 'commander' ? '#4a5a4a' : outfit.main;
    for (let y = 1; y <= 5; y++) for (let x = 5; x <= 18; x++) {
      const dx = (x - 11.5) / 6.4, dy = (y - 6) / 5.2;
      if (dx * dx + dy * dy <= 1) set(x, y, y === 5 ? outfit.accent : cap);
    }
  }
  if (role === 'spymaster') {
    for (let y = 1; y <= 17; y++) { set(4, y, outfit.main); set(5, y, outfit.main); set(18, y, outfit.main); set(19, y, outfit.main); }
    for (let x = 5; x <= 18; x++) { set(x, 1, outfit.main); set(x, 2, outfit.main); }
  }

  // Face.
  const eye = cyber ? PALETTE.cyan : '#120c1c';
  set(9, 10, eye); set(14, 10, eye);
  if (cyber) { set(8, 10, PALETTE.cyan); set(15, 10, '#2a6a80'); }
  if (rnd() > 0.4) { set(9, 8, shade(skin[2])); set(10, 8, shade(skin[2])); set(13, 8, shade(skin[2])); set(14, 8, shade(skin[2])); }
  set(11, 12, skin[2]);
  set(11, 14, shade(skin[2])); set(12, 14, shade(skin[2]));

  // Compose: background, outline, pixels.
  const { canvas, ctx } = createPixelCanvas(SIZE * scale, SIZE * scale);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    ctx.fillStyle = (y / SIZE) + bayer(x, y) * 0.5 > 0.9 ? mix(factionColor, PALETTE.deep, 0.75) : PALETTE.deep;
    ctx.fillRect(x * scale, y * scale, scale, scale);
  }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (g[y][x]) continue;
    const n = [g[y - 1]?.[x], g[y + 1]?.[x], g[y]?.[x - 1], g[y]?.[x + 1]];
    if (n.some(Boolean)) { ctx.fillStyle = PALETTE.void; ctx.fillRect(x * scale, y * scale, scale, scale); }
  }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const c = g[y][x];
    if (c) { ctx.fillStyle = c; ctx.fillRect(x * scale, y * scale, scale, scale); }
  }
  return canvas;
}

export function shade(hex: string, k = 0.65): string {
  return mix(hex, '#000000', 1 - k);
}

export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const m = (s: number) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t);
  return `#${((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1)}`;
}
