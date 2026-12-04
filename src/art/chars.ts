import { canvas, ctx2d, ellipse, mix, outline, px, rect, type Ctx } from '../engine/paint';
import type { AbilityId, CharId } from '../content/characters';
import type { Mood } from '../sim/types';

/**
 * The four playable characters, drawn pixel by pixel.
 *
 * Bodies are authored as small pixel maps (one letter per pixel, see each
 * palette), with legs added in code so the walk cycle can differ per
 * character. Everything that floats or moves on its own is drawn live, every
 * frame:
 *   Vera   the oversized mechanical arm (idle flex, wind-up on abilities)
 *   Mimi   two giant robotic hands that follow him and touch terminals
 *   Juno   a mechanical halo and three companion robots, each with a temper
 *   Nix    rotating masks, a mechanical eye, and a shadow with ideas
 *
 * A sprite is CW×CH with the feet at (FOOT_X, FOOT_Y).
 */

export const CW = 44, CH = 50, FOOT_X = 22, FOOT_Y = 46;
const BODY_X = 12, BODY_Y = 10; // where the 20×36 body sits in the sprite
const INK = '#0c0a18';

export type Look = CharId | 'crew';
export type Pose = 'stand' | 'walk' | 'sit';

type Pal = Record<string, string>;

const SKIN = { s: '#f4cba8', S: '#d39e7e', o: '#24182c', w: '#ffffff', e: '#b4505a', r: '#ff9aa8' };

const PAL: Record<Look, Pal> = {
  vera: { ...SKIN, s: '#f0c4a0', h: '#eeecf8', H: '#ffffff', j: '#b6b2cc', J: '#7a7698', a: '#ec5a4a', b: '#c8342e', c: '#7e1a1e', y: '#f2c45a', k: '#2a1c20', x: '#ffe08a' },
  mimi: { ...SKIN, h: '#ff9a3a', H: '#ffcc78', j: '#d2661c', J: '#963e14', m: '#6a4e2e', M: '#c89a54', g: '#5ee8c8', G: '#e0fff6', a: '#ece4cc', b: '#5a7888', c: '#38505e', d: '#90aab6', y: '#c89a50', k: '#5a3a1e', x: '#ffd27a' },
  juno: { ...SKIN, s: '#f8d6bc', S: '#e2ac92', h: '#8a4a6c', H: '#c07898', j: '#5e2e4c', J: '#3c1a30', a: '#a8f4e4', b: '#4ec4b4', c: '#24828a', p: '#ff8ab4', P: '#d05a8a', y: '#ffd45a', Y: '#e0a438', v: '#a88cff' },
  nix: { ...SKIN, s: '#ebe4f2', S: '#bab0cc', h: '#2c263a', H: '#4c4468', j: '#1a1624', J: '#0e0c14', m: '#5c627a', g: '#6af0ff', G: '#ffffff', a: '#3e3a56', b: '#24202e', c: '#16131e', v: '#7048b0', y: '#c8c4dc', k: '#0a0810' },
  crew: { ...SKIN, s: '#c8c4d8', S: '#9a94b0', h: '#5a6080', H: '#7a82a4', j: '#3a4060', J: '#262a44', a: '#7a86aa', b: '#5a6488', c: '#3a4060', y: '#9aa8e0', k: '#262a40' },
};

/** Legs per character: trouser colours, boots, how wide and heavy the step. */
interface Legs { pants: [string, string]; boot: [string, string]; bootW: number; bootH: number; top: number; bob: number; stride: number; gap: number }
const LEGS: Record<Look, Legs> = {
  vera: { pants: ['#3c3244', '#26202e'], boot: ['#4a3a3c', '#1c1418'], bootW: 5, bootH: 5, top: 23, bob: 2, stride: 2, gap: 2 },
  mimi: { pants: ['#6a5a44', '#4a3e2e'], boot: ['#e8e0d0', '#9a3a2a'], bootW: 4, bootH: 2, top: 23, bob: 1, stride: 3, gap: 1 },
  juno: { pants: ['#5a4a8a', '#3e3266'], boot: ['#ff8ab4', '#a04070'], bootW: 4, bootH: 3, top: 28, bob: 1, stride: 2, gap: 1 },
  nix: { pants: ['#1a1722', '#100e16'], boot: ['#2a2636', '#0a0810'], bootW: 3, bootH: 2, top: 25, bob: 1, stride: 2, gap: 1 },
  crew: { pants: ['#2e3450', '#1e2238'], boot: ['#1a1c2a', '#101018'], bootW: 4, bootH: 2, top: 23, bob: 1, stride: 2, gap: 1 },
};

// ---------------------------------------------------------------------------
// Body maps (20 wide). Rows below a character's `top` are legs, drawn in code.
// ---------------------------------------------------------------------------

type Grids = { front: string[]; back: string[]; side: string[] };

const BODY: Record<Look, Grids> = {
  vera: {
    front: [
      '.......h.Hh..h......',
      '.....hHhhhhhhhh.....',
      '....hhhhhHhhhhhh....',
      '...hhhhhhhhhhhhhj...',
      '...jhhhjhhhhhjhhJ...',
      '....jhssjhhjsshJJ...',
      '....jssssshssssJ.J..',
      '....jsowssssowsJ....',
      '.....soossssoos.....',
      '.....ssssSSssss.....',
      '......ssseesss......',
      '.......SssssS.......',
      '........SSSS........',
      '......cayyyyac......',
      '.....cabbyybbac.....',
      '....yybbbyybbbyy....',
      '....cbbbbbbbbbbcc...',
      '....cabybbbbbybcab..',
      '....cabbbbbbbbbcab..',
      '....kkkkkxxkkkkcab..',
      '....cbbbbbbbbbbcSs..',
      '....cbbbbbbbbbbc.SS.',
      '....ccbbbcbbbbcc....',
    ],
    back: [
      '......h.hHh.h.......',
      '.....hhhhhhhhhh.....',
      '....hhhhhHhhhhhh....',
      '...hhhhhhhhhhhhhj...',
      '...hhhhhhhhhhhhhj...',
      '...jhhhhhhhhhhhjJ...',
      '....jhhhhhhhhhjJ....',
      '....jjhjhhjhhjjJ....',
      '.....jJjjJjjJjJ.....',
      '.....SssssssssS.....',
      '......sssssssss.....',
      '.......SssssS.......',
      '........SSSS........',
      '......cbbbbbbc......',
      '.....cbbbbbbbbc.....',
      '....yybbbbbbbbyy....',
      '..accbbbaaaabbbc....',
      '..abcbbayyyyabbc....',
      '..abcbbaayyaabbc....',
      '..abkkkkkkkkkkkk....',
      '..sScbbbbbbbbbbc....',
      '.SS.cbbbbbbbbbbc....',
      '....ccbbbcbbbbcc....',
    ],
    side: [
      '......h.hHh.h.......',
      '....hhhhhhhhhh......',
      '...hhhHhhhhhhhh.....',
      '..hhhhhhhhhhhhhj....',
      '...jhjhhhhhhhhjJ....',
      '...sjshhhhhhhjJ.J...',
      '..sssssjhhhhjjJ.....',
      '..sowssssjhhjJ......',
      '..ssssssssjjJ.......',
      '...SsssssssJ........',
      '...eesssssS.........',
      '....SssssS..........',
      '.....SSSS...........',
      '.....cbyycc.........',
      '....cbbbbbbc........',
      '....cbbbbbbyy.......',
      '....cabbbbbbc.......',
      '....cabybbbbc.......',
      '....cabbbbbbc.......',
      '....kkkkxkkkk.......',
      '....cbbbbbbbc.......',
      '....cbbbbbbbc.......',
      '....ccbbbbbcc.......',
    ],
  },
  mimi: {
    front: [
      '.....H..h..H........',
      '....hHhhhhhHh.......',
      '...hhhhHhhhhhhh.....',
      '..jhhhhhhhhhhhhh....',
      '..hhhHhhhhhhHhhhj...',
      '...jhhjhhhhhjhhJ....',
      '..mMMMMmmmmMMMMm....',
      '..MggGgMssMgGggM....',
      '..MgggGMssMggGgM....',
      '..mMMMMmssmMMMMm....',
      '....sssssSssss......',
      '.....ssseesss.......',
      '......SssssS........',
      '.......SSSS.........',
      '....baaaaaaaab......',
      '...bdbaaaaaabdb.....',
      '..sbdbbaaaabbdbs....',
      '..sbbxbbaabbxbbs....',
      '..SbbbbbbbbbbbbS....',
      '..SyykyykyykyyyS....',
      '...cbbbbbbbbbbc.....',
      '...cbbbbbbbbbbc.....',
      '...ccbbbbbbbbcc.....',
    ],
    back: [
      '.....h..h..h........',
      '....hhhhhhhhh.......',
      '...hhhhHhhhhhhh.....',
      '..jhhhhhhhhhhhhh....',
      '..hhhHhhhhhhHhhhj...',
      '..jhhhhhhhhhhhhjj...',
      '..mmmmmmmmmmmmmmm...',
      '..jhhhhhhhhhhhhjJ...',
      '...jhhhhhhhhhhjJ....',
      '....jjhhhhhhjjJ.....',
      '....SjjjjjjjjS......',
      '.....sssssssss......',
      '......SssssS........',
      '.......SSSS.........',
      '....bbbbbbbbbb......',
      '...bdbbbbbbbbdb.....',
      '..sbdbbbbbbbbdbs....',
      '..sbbbbbbbbbbbbs....',
      '..SbbbbbbbbbbbbS....',
      '..SyyyyyyyyyyyyS....',
      '...cbbbbbbbbbbc.....',
      '...cbbbbbbbbbbc.....',
      '...ccbbbbbbbbcc.....',
    ],
    side: [
      '......h..h..........',
      '....HhhhhhhHh.......',
      '...hhhhhhhhhhhh.....',
      '..hhhhhhhhhhhhhj....',
      '..hhhHhhhhhhhhhj....',
      '..shhhhhhhhhhhjj....',
      '.mMMMMmhhhhhhhjJ....',
      '.MggGgMmmmmhhjjJ....',
      '.MgggGMsssjhhjJ.....',
      '.mMMMMmsssssjJ......',
      '..sssssssssJ........',
      '...eessssssS........',
      '....SssssS..........',
      '.....SSSS...........',
      '....bbaabbb.........',
      '...bdbbabbbb........',
      '...bdbbbbbbb........',
      '...bbxbbbbbb........',
      '...bbbbbbbbb........',
      '...yykyykyyy........',
      '...cbbbbbbbc........',
      '...cbbbbbbbc........',
      '...ccbbbbbcc........',
    ],
  },
  juno: {
    front: [
      '........hhhh........',
      '......hhHHhhhh......',
      '.....hhHhhhhhhhh....',
      '....hhhhhhhhhhhhh...',
      '...jhhhhhhhhhhhhhj..',
      '...jhhssshhhsssshj..',
      '...jhsssssssssssjj..',
      '...jhsowssssswossJ..',
      '...jjsoosssssoosJJ..',
      '...JjrsssssssssrJ...',
      '....JjssssesssssJ...',
      '......SsssssssS.....',
      '.......SSSSSSS......',
      '....bbyyyyyyybbb....',
      '..cbbbyYYyyYYybbbc..',
      '.cbbabbbbppbbbbabbc.',
      '.cbabbbbppppbbbbabc.',
      'cbbabvvbbppbbvvbabbc',
      'cbbbbvvbbbbbbvvbbbbc',
      'cpppbbbbbyybbbbbpppc',
      'PsspbbbbbyybbbbbpssP',
      '.ss.bbppbbbbbppbb.ss',
      '....bbppbbbbbppbb...',
      '....cbbbbbbbbbbbc...',
      '....cbbbyybbyybbc...',
      '...ccbbbyybbyybbcc..',
      '...cccbbbbbbbbbccc..',
      '...PPPPPPPPPPPPPPP..',
    ],
    back: [
      '........hhhh........',
      '......hhHHhhhh......',
      '.....hhHhhhhhhhh....',
      '....hhhhhhhhhhhhh...',
      '...jhhhhhhhhhhhhhj..',
      '...jhhhhhhhhhhhhhj..',
      '...jhhhhhhhhhhhhjj..',
      '...jjhhhhhhhhhhhjJ..',
      '...jjjhhhhhhhhjjJJ..',
      '...JjjjhhhhhhjjjJ...',
      '....JjjjjjjjjjjJ....',
      '......SsssssssS.....',
      '.......SSSSSSS......',
      '....bbyyyyyyybbb....',
      '..cbbbyyyyyyyybbbc..',
      '.cbbabbbbbbbbbbabbc.',
      '.cbabbbbbyybbbbbabc.',
      'cbbabbbbyppybbbbabbc',
      'cbbbbbbbyppybbbbbbbc',
      'cpppbbbbbyybbbbbpppc',
      'PsspbbbbbbbbbbbbpssP',
      '.ss.bbvvbbbbbvvbb.ss',
      '....bbvvbbbbbvvbb...',
      '....cbbbbbbbbbbbc...',
      '....cbbbppbbppbbc...',
      '...ccbbbppbbppbbcc..',
      '...cccbbbbbbbbbccc..',
      '...PPPPPPPPPPPPPPP..',
    ],
    side: [
      '.......hhhh.........',
      '.....hhHHhhhh.......',
      '....hhHhhhhhhh......',
      '...hhhhhhhhhhhh.....',
      '..shhhhhhhhhhhhj....',
      '..sssshhhhhhhhhj....',
      '..sssssjhhhhhhjj....',
      '..sowsssjhhhhhjJ....',
      '..soossssjhhhjJJ....',
      '..rssssssjhhjjJ.....',
      '...essssssjjjJ......',
      '....SsssssS.........',
      '.....SSSSS..........',
      '....byyyyyb.........',
      '...bbyYYyybbc.......',
      '..cbbbbppbbbbc......',
      '..cbbbbbbbbbbc......',
      '.cbbvvbbbbbbbbc.....',
      '.cbbvvbbbbbbbbc.....',
      '.cbbbbbbyybbbbc.....',
      '.cbbbbbbyybbbbc.....',
      '.cbbppbbbbbbbbc.....',
      '.cbbppbbbbbbbbc.....',
      '.cbbbbbbbbbbbbc.....',
      '.cbbbbyybbbbbbc.....',
      '.ccbbbyybbbbbcc.....',
      '..ccbbbbbbbbcc......',
      '..PPPPPPPPPPPP......',
    ],
  },
  nix: {
    front: [
      '.......hhhhh........',
      '.....hhhhhhhhh......',
      '....hhHhhhhhhhh.....',
      '...hhhhhhhhhhhhh....',
      '...hhhhhhhhhhhhhj...',
      '...hhhhhhhjssssshj..',
      '...hhhhhhhsssssssj..',
      '...jhhhhhhsmmmsssJ..',
      '...jhhhhhhsmgGmssJ..',
      '...jjhhhhhsmmmsssJ..',
      '....jhhhhSssssssJ...',
      '....jjhhhSsseesS....',
      '....J.jhh.SSSSS.....',
      '......cyacccaayc....',
      '.....cbbabcbabbbc...',
      '....cbbbbacabbbbbc..',
      '....cbbbbbcbbbbbbc..',
      '...cbbbbbbcbbbbbbbc.',
      '...cbbybbbcbbbbybbc.',
      '...cbbbbbbcbbbbbbbc.',
      '...SbbbbbbcbbbbbbbS.',
      '...cbbbbbbcbbbbbbbc.',
      '...cbbbbbvcvbbbbbbc.',
      '..cbbbbbbvcvbbbbbbbc',
      '..cbbbbbvv.vvbbbbbbc',
      '..cbbbbbv...vbbbbbbc',
      '..ccbbbbv...vbbbbbcc',
      '..cccbbb.....bbbbcc.',
      '..ccccc.......cccc..',
    ],
    back: [
      '.......hhhhh........',
      '.....hhhhhhhhh......',
      '....hhHhhhhhhhh.....',
      '...hhhhhhhhhhhhh....',
      '...hhhhhhhhhhhhhj...',
      '...hhhhhhhhhhhhhj...',
      '...hhhhhhhhhhhhjj...',
      '...jhhhhhhhhhhhjJ...',
      '...jhhhhhhhhhhhjJ...',
      '...jjhhhhhhhhhjjJ...',
      '....jjhhhhhhhjjJ....',
      '....jjjhhhhhjjJ.....',
      '....J.jjjjjjj.J.....',
      '......cccccccc......',
      '.....cbbbbbbbbc.....',
      '....cbbbbbbbbbbc....',
      '....cbbbbbbbbbbbc...',
      '...cbbbbbbbbbbbbbc..',
      '...cbbbbbbbbbbbbbc..',
      '...cbbbbbbbbbbbbbc..',
      '...SbbbbbbbbbbbbbS..',
      '...cbbbbbbcbbbbbbc..',
      '...cbbbbbbcbbbbbbc..',
      '..cbbbbbbbcbbbbbbbc.',
      '..cbbbbbbbcbbbbbbbc.',
      '..cbbbbbbbcbbbbbbbc.',
      '..ccbbbbbbcbbbbbbcc.',
      '..cccbbbbbcbbbbbccc.',
      '..ccccccc...ccccccc.',
    ],
    side: [
      '.......hhhhh........',
      '.....hhhhhhhhh......',
      '....hhHhhhhhhhh.....',
      '...hhhhhhhhhhhhh....',
      '..shhhhhhhhhhhhj....',
      '..ssshhhhhhhhhhj....',
      '.sssssshhhhhhhjj....',
      '.smmmssshhhhhjjJ....',
      '.smgGsssshhhhjJJ....',
      '.smmmssssjhhhjJ.....',
      '..sssssssjhhjJJ.....',
      '..eessssSjjjJ.......',
      '...SSSSS..jJ........',
      '....ccyccc..........',
      '...cbbbbbbc.........',
      '...cbbbbbbbc........',
      '...cbbbbbbbc........',
      '...cbbbbbbbbc.......',
      '...cbbbbbbbbc.......',
      '...cbbbbbbbbc.......',
      '...cbbbbbbbbc.......',
      '...cbbbbbbbbbc......',
      '...cvbbbbbbbbc......',
      '...cvbbbbbbbbbc.....',
      '...cvbbbbbbbbbc.....',
      '...cv.bbbbbbbbc.....',
      '...c...bbbbbbbcc....',
      '.......bbbbbbccc....',
      '........cccccc......',
    ],
  },
  crew: {
    front: [
      '....................',
      '....................',
      '......hhhhhhhh......',
      '.....hhhhhhhhhh.....',
      '.....HHHHHHHHHHj....',
      '....jjjjjjjjjjjjj...',
      '.....ssssssssss.....',
      '.....ssossssoss.....',
      '.....ssossssoss.....',
      '.....ssssSSssss.....',
      '......ssssssss......',
      '.......SssssS.......',
      '........SSSS........',
      '......cbbbbbbc......',
      '.....cbbbbbbbbc.....',
      '....cbbybbbbbbbc....',
      '....cbbbbbbbbbbc....',
      '...scbbbbbbbbbbcs...',
      '...scbbbbbbbbbbcs...',
      '...SkkkkkkkkkkkkS...',
      '....cbbbbbbbbbbc....',
      '....cbbbbbbbbbbc....',
      '....ccbbbbbbbbcc....',
    ],
    back: [
      '....................',
      '....................',
      '......hhhhhhhh......',
      '.....hhhhhhhhhh.....',
      '.....hhhhhhhhhhj....',
      '....jjjjjjjjjjjjj...',
      '.....jjjjjjjjjjj....',
      '.....jjjjjjjjjjj....',
      '.....jjjjjjjjjjj....',
      '.....SjjjjjjjjjS....',
      '......ssssssss......',
      '.......SssssS.......',
      '........SSSS........',
      '......cbbbbbbc......',
      '.....cbbbbbbbbc.....',
      '....cbbbbbbbbbbc....',
      '....cbbbbbbbbbbc....',
      '...scbbbbbbbbbbcs...',
      '...scbbbbbbbbbbcs...',
      '...SkkkkkkkkkkkkS...',
      '....cbbbbbbbbbbc....',
      '....cbbbbbbbbbbc....',
      '....ccbbbbbbbbcc....',
    ],
    side: [
      '....................',
      '....................',
      '.....hhhhhhh........',
      '....hhhhhhhhh.......',
      '...HHHHhhhhhhj......',
      '..jjjjjjjjjjjj......',
      '...ssssssjjjjj......',
      '...sosssssjjj.......',
      '...sossssssjj.......',
      '...ssssssssS........',
      '....sssssssS........',
      '.....SssssS.........',
      '......SSSS..........',
      '.....cbbbbc.........',
      '....cbbbbbbc........',
      '....cbybbbbc........',
      '....cbbbbbbc........',
      '....cbbbbbbc........',
      '....cbbbbbbc........',
      '....kkkkkkkk........',
      '....cbbbbbbc........',
      '....cbbbbbbc........',
      '....ccbbbbcc........',
    ],
  },
};

/** Where the legs sit under each view (x of left leg, right leg in body coords). */
const LEG_X: Record<Look, { front: [number, number]; side: number }> = {
  vera: { front: [6, 10], side: 6 },
  mimi: { front: [5, 10], side: 5 },
  juno: { front: [7, 11], side: 5 },
  nix: { front: [7, 11], side: 6 },
  crew: { front: [6, 11], side: 6 },
};

function blit(g: Ctx, rows: string[], pal: Pal, ox: number, oy: number, upTo = 99, sway = 0) {
  rows.forEach((row, y) => {
    if (y >= upTo) return;
    const dx = sway && y > rows.length - 5 ? sway : 0;
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c === '.' || c === ' ') continue;
      const col = pal[c];
      if (col) px(g, ox + x + dx, oy + y, col);
    }
  });
}

/** 0 down, 1 left, 2 right, 3 up. */
const view = (dir: number): keyof Grids => (dir === 3 ? 'back' : dir === 0 ? 'front' : 'side');

const cache = new Map<string, HTMLCanvasElement>();

/**
 * The body (no floating parts) for a direction and frame.
 * frame: 0 stand, 1-4 walk, 5 sit.
 */
export function bodySprite(look: Look, dir: number, frame: number): HTMLCanvasElement {
  const key = `${look}|${dir}|${frame}`;
  let c = cache.get(key);
  if (c) return c;
  const base = canvas(CW, CH);
  const g = ctx2d(base);
  const pal = PAL[look];
  const L = LEGS[look];
  const v = view(dir);
  const rows = BODY[look][v];
  const walk = frame >= 1 && frame <= 4;
  const sit = frame === 5;
  const phase = walk ? frame - 1 : 0; // 0 contact, 1 pass, 2 contact, 3 pass
  const bob = walk && (phase === 1 || phase === 3) ? -L.bob : 0;
  const oy = BODY_Y + bob + (sit ? 5 : 0);
  // Legs
  const bottom = BODY_Y + 36;
  const legTop = oy + L.top - 1;
  if (sit) {
    if (v === 'side') {
      rect(g, BODY_X + LEG_X[look].side - 5, legTop + 1, 9, 3, L.pants[0]);
      rect(g, BODY_X + LEG_X[look].side - 6, legTop + 1, 3, 6, L.pants[1]);
      rect(g, BODY_X + LEG_X[look].side - 8, legTop + 6, L.bootW + 1, L.bootH, L.boot[0]);
    } else {
      const [lx, rx] = LEG_X[look].front;
      for (const x of [lx, rx]) { rect(g, BODY_X + x, legTop + 1, 3, 6, L.pants[0]); rect(g, BODY_X + x - 1, legTop + 6, L.bootW, Math.max(2, L.bootH - 1), L.boot[0]); }
    }
  } else if (v === 'side') {
    const x = BODY_X + LEG_X[look].side;
    const s = walk ? [L.stride, 0, -L.stride, 0][phase] : 0;
    const lift = walk && (phase === 1 || phase === 3) ? 1 : 0;
    // far leg (darker) then near leg
    rect(g, x - s + 1, legTop, 3, bottom - legTop - L.bootH, L.pants[1]);
    rect(g, x - s, bottom - L.bootH, L.bootW, L.bootH, L.boot[1]);
    rect(g, x + s, legTop, 3, bottom - legTop - L.bootH - lift, L.pants[0]);
    rect(g, x + s - 1, bottom - L.bootH - lift, L.bootW + 1, L.bootH, L.boot[0]);
    rect(g, x + s - 1, bottom - 1 - lift, L.bootW + 1, 1, L.boot[1]);
  } else {
    const [lx, rx] = LEG_X[look].front;
    const up = (left: boolean) => (walk ? ((phase === 1) === left ? 2 : 0) : 0);
    for (const [x, left] of [[lx, true], [rx, false]] as [number, boolean][]) {
      const u = up(left);
      rect(g, BODY_X + x, legTop, 3, bottom - legTop - L.bootH - u, L.pants[0]);
      rect(g, BODY_X + x + (left ? 0 : 2), legTop, 1, bottom - legTop - L.bootH - u, L.pants[1]);
      const bx = BODY_X + x - Math.floor((L.bootW - 3) / 2) - (left ? 0 : 0);
      rect(g, bx, bottom - L.bootH - u, L.bootW, L.bootH, L.boot[0]);
      rect(g, bx, bottom - 1 - u, L.bootW, 1, L.boot[1]);
    }
  }
  // Body (long coats sway when walking)
  const sway = walk && (look === 'nix' || look === 'juno') ? (phase === 0 ? 1 : phase === 2 ? -1 : 0) * (v === 'side' ? -1 : 1) : 0;
  blit(g, rows, pal, BODY_X, oy, sit && (look === 'nix' || look === 'juno') ? rows.length - 2 : 99, sway);
  // Arms that swing (the near arm in side view; both in front/back for the ones not in the map).
  armLayer(g, look, v, phase, walk, oy);
  let out = outline(base, INK);
  if (dir === 2) {
    const m = canvas(out.width, out.height);
    const mg = ctx2d(m);
    mg.translate(out.width, 0); mg.scale(-1, 1); mg.drawImage(out, 0, 0);
    out = m;
  }
  cache.set(key, (c = out));
  return c;
}

function armLayer(g: Ctx, look: Look, v: keyof Grids, phase: number, walk: boolean, oy: number) {
  if (v !== 'side') return;
  const P = PAL[look];
  const sw = walk ? [1, 0, -1, 0][phase] : 0;
  const x = BODY_X + (look === 'juno' ? 6 : 6) + sw, y = oy + 14;
  if (look === 'vera') return; // the mechanical arm is drawn live
  const sleeve = look === 'juno' ? P.b : look === 'mimi' ? P.b : look === 'nix' ? P.c : P.b;
  rect(g, x, y, 3, look === 'juno' ? 7 : 6, sleeve);
  if (look === 'juno') rect(g, x - 1, y + 6, 5, 1, P.p);
  if (look === 'mimi') rect(g, x, y + 4, 3, 3, P.s);
  rect(g, x, y + (look === 'juno' ? 7 : 6), 3, 2, P.s);
}

// ---------------------------------------------------------------------------
// Live parts
// ---------------------------------------------------------------------------

export interface DrawOpts {
  dir: number;
  /** 0 stand, 1-4 walk, 5 sit. */
  frame: number;
  t: number;
  seed: number;
  /** Ability used recently, and how long ago (s). */
  ability?: { id: AbilityId; age: number } | null;
  mood?: Mood;
  /** Talking right now (council speaker). */
  talking?: boolean;
  /** Something to reach toward (Mimi's hands), relative to the feet. */
  reach?: [number, number] | null;
  disguised?: boolean;
}

/** Draw a whole character at world (x, y) = feet. */
export function drawCharacter(g: Ctx, look: Look, x: number, y: number, o: DrawOpts) {
  const sx = Math.round(x - FOOT_X), sy = Math.round(y - FOOT_Y);
  if (o.disguised) look = 'crew';
  shadow(g, look, Math.round(x), Math.round(y), o);
  const back = o.dir === 3;
  // Behind the body
  if (look === 'mimi') mimiHands(g, sx, sy, o, 'back');
  if (look === 'juno') { junoHalo(g, sx, sy, o, 'back'); junoBots(g, sx, sy, o, 'back'); }
  if (look === 'nix') nixMasks(g, sx, sy, o, 'back');
  if (look === 'vera' && back) veraArm(g, sx, sy, o);
  g.drawImage(bodySprite(look, o.dir, o.frame), sx, sy);
  // In front
  if (look === 'vera' && !back) veraArm(g, sx, sy, o);
  if (look === 'mimi') mimiHands(g, sx, sy, o, 'front');
  if (look === 'juno') { junoHalo(g, sx, sy, o, 'front'); junoBots(g, sx, sy, o, 'front'); }
  if (look === 'nix') { nixMasks(g, sx, sy, o, 'front'); nixEye(g, sx, sy, o); }
}

const bobOf = (look: Look, frame: number) => (frame >= 1 && frame <= 4 && (frame === 2 || frame === 4) ? -LEGS[look].bob : 0) + (frame === 5 ? 5 : 0);

function shadow(g: Ctx, look: Look, x: number, y: number, o: DrawOpts) {
  let ox = 0, oy = 0;
  if (look === 'nix') {
    // Now and then the shadow drifts the other way and reaches for something.
    const k = Math.sin(o.t * 0.7 + o.seed) * Math.sin(o.t * 0.31 + o.seed * 2);
    if (k > 0.5) { ox = -Math.round((k - 0.5) * 26) * (o.dir === 2 ? -1 : 1); oy = Math.round((k - 0.5) * 6); }
    if (o.ability?.id === 'disguise' && o.ability.age < 1.5) ox = Math.round(Math.sin(o.ability.age * 9) * 6);
  }
  const w = look === 'juno' ? 10 : look === 'vera' ? 9 : 8;
  ellipse(g, x + ox, y + oy, w, 2.5, look === 'nix' ? '#04030a' : '#0a0a1a');
  if (look === 'nix' && Math.abs(ox) > 3) {
    const sgn = Math.sign(ox);
    rect(g, x + ox + sgn * 8 - (sgn < 0 ? 4 : 0), y + oy - 1, 5, 1, '#04030a');
    px(g, x + ox + sgn * 13, y + oy - 2, '#04030a'); px(g, x + ox + sgn * 12, y + oy - 3, '#04030a');
  }
}

// Vera ------------------------------------------------------------------------

const STEEL: Pal = { '1': '#262a3c', '2': '#4a526a', '3': '#79839e', '4': '#b4bed2', '5': '#e8eef8', r: '#c8402e', R: '#ff8a6a', o: '#ffb05a', O: '#fff0c0', y: '#f2c45a' };

/**
 * The mechanical arm, authored like the body. It hangs from her right
 * shoulder (screen left from the front), reaches below her knee, and is as
 * wide as her torso. `open` = fingers spread and glowing (abilities).
 */
const ARM_FRONT = [
  '...34455....',
  '.233444553..',
  '23333444432.',
  '2333y333332.',
  '.22333333 2.',
  '..2233322...',
  '...23332....',
  '...22322....',
  '..2333332...',
  '.233333332..',
  '2334444332..',
  '233rRr3332..',
  '2333r33332..',
  '2333333332..',
  '22333333322.',
  '.222222222..',
];
const FIST = ['.233333332..', '23434343432.', '23333333332.', '.22222222...'];
const OPEN = ['.3.3.3.3....', '.4.4.4.4.3..', '.4.4.4.4.4..', '.3.3.3.3.3..', '..........'];
const ARM_SIDE = [
  '......3445..',
  '.....234453.',
  '.....233332.',
  '......2332..',
  '......2332..',
  '..2333333332',
  '.23344444332',
  '233rRr333332',
  '2333r3333332',
  '.22333333322',
  '..222222222.',
];
const SIDE_FIST = ['.2333.', '23434', '23333', '.222.'];
const SIDE_OPEN = ['3.3...', '4.4.3.', '4.4.4.', '3.3.3.'];

const armCache = new Map<string, HTMLCanvasElement>();
function armSprite(side: boolean, open: boolean, glow: boolean) {
  const key = `${side}${open}${glow}`;
  let c = armCache.get(key);
  if (c) return c;
  const base = canvas(16, 24);
  const g = ctx2d(base);
  const pal = { ...STEEL, ...(glow ? { r: STEEL.o, R: STEEL.O } : {}) };
  if (!side) { blit(g, ARM_FRONT, pal, 2, 0); blit(g, open ? OPEN : FIST, pal, 2, ARM_FRONT.length); }
  else { blit(g, ARM_SIDE, pal, 4, 4); blit(g, open ? SIDE_OPEN : SIDE_FIST, pal, 0, 9); }
  c = outline(base, INK);
  armCache.set(key, c);
  return c;
}

function veraArm(g: Ctx, sx: number, sy: number, o: DrawOpts) {
  const bob = bobOf('vera', o.frame);
  const act = o.ability && o.ability.age < 1.6 ? o.ability : null;
  const charge = act ? Math.max(0, 1 - act.age / 1.6) : 0;
  // Idle: the arm flexes and settles. Walking: it swings, heavily.
  const walk = o.frame >= 1 && o.frame <= 4 ? [0, 1, 0, -1][o.frame - 1] : 0;
  const idle = o.frame === 0 ? Math.round(Math.sin(o.t * 1.1 + o.seed) * 0.8) : 0;
  const lean = o.mood === 'angry' || o.talking ? -1 : 0;
  const side = o.dir === 1 || o.dir === 2;
  const img = armSprite(side, charge > 0, charge > 0 || (o.talking ?? false));
  const y = sy + 21 + bob + idle + lean + (charge > 0 ? -2 : 0);
  if (!side) {
    const x = o.dir === 3 ? sx + 27 : sx + 5;
    g.drawImage(img, x, y + Math.abs(walk));
  } else {
    const flip = o.dir === 2;
    const x = flip ? sx + CW - 4 - img.width - 9 - walk : sx + 9 + walk - (charge > 0 ? 3 : 0);
    if (flip) { g.save(); g.translate(x + img.width, 0); g.scale(-1, 1); g.drawImage(img, 0, y); g.restore(); }
    else g.drawImage(img, x, y);
  }
  if (charge > 0.3) {
    const cx = side ? (o.dir === 1 ? sx + 9 : sx + CW - 9) : o.dir === 3 ? sx + 34 : sx + 10;
    const cy = y + (side ? 12 : 20);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + o.t * 9;
      px(g, cx + Math.round(Math.cos(a) * (4 + charge * 5)), cy + Math.round(Math.sin(a) * (3 + charge * 4)), i % 2 ? '#ffc46a' : '#fff0c0');
    }
  }
}

// Mimi ------------------------------------------------------------------------

const BRASS = ['#5a4222', '#8a6a34', '#c89a54', '#f0d48a'];

function mimiHands(g: Ctx, sx: number, sy: number, o: DrawOpts, layer: 'back' | 'front') {
  const bob = bobOf('mimi', o.frame);
  const t = o.t;
  const act = o.ability && o.ability.age < 2 ? o.ability : null;
  // Each hand has its own drift; they lag behind when he walks.
  const lag = o.frame >= 1 && o.frame <= 4 ? 3 : 0;
  const dirX = o.dir === 1 ? 1 : o.dir === 2 ? -1 : 0;
  const hands: [number, number, boolean][] = [
    [8 + dirX * lag + Math.sin(t * 1.9 + o.seed) * 1.5, 16 + bob + Math.sin(t * 2.3) * 2, false],
    [34 + dirX * lag + Math.sin(t * 1.6 + 2) * 1.5, 14 + bob + Math.sin(t * 2.1 + 1.4) * 2, true],
  ];
  if (o.dir === 1 || o.dir === 2) {
    // Side: one hand hovers ahead, one behind.
    const f = o.dir === 1 ? -1 : 1;
    hands[0] = [22 + f * 14 + Math.sin(t * 2) * 1, 18 + bob + Math.sin(t * 2.4) * 2, f > 0];
    hands[1] = [22 - f * 13 + Math.sin(t * 1.7) * 1, 12 + bob + Math.sin(t * 2 + 2) * 2, f < 0];
  }
  // Reaching for a terminal, or working (abilities).
  if (o.reach) { hands[0][0] = FOOT_X + o.reach[0] - 4; hands[0][1] = FOOT_Y + o.reach[1]; }
  if (act) { const k = Math.sin(act.age * 14); hands[0][1] -= 4 + k * 2; hands[1][1] -= 4 - k * 2; hands[0][0] += 3; hands[1][0] -= 3; }
  // Now and then one hand reaches up and adjusts his goggles.
  const adjust = (t + o.seed * 3) % 9;
  if (!act && !o.reach && o.frame === 0 && adjust < 1.2 && o.dir !== 3) { hands[1][0] = 26; hands[1][1] = 14 - Math.sin(adjust / 1.2 * Math.PI) * 3; }
  hands.forEach(([x, y, flip], i) => {
    const inFront = o.dir === 3 ? true : o.dir === 0 ? i === 1 && adjust < 1.2 && !act : (o.dir === 1 ? i === 0 : i === 0);
    if ((layer === 'front') !== inFront) return;
    hand(g, sx + Math.round(x), sy + Math.round(y), flip, !!act || !!o.reach);
  });
}

function hand(g: Ctx, x: number, y: number, flip: boolean, open: boolean) {
  // A big three-fingered mitt, outlined.
  rect(g, x - 1, y - 1, 10, 9, INK);
  rect(g, x, y, 8, 7, BRASS[2]); rect(g, x, y, 8, 1, BRASS[3]); rect(g, x, y + 6, 8, 1, BRASS[0]); rect(g, x + (flip ? 0 : 7), y + 1, 1, 5, BRASS[1]);
  const spread = open ? 1 : 0;
  for (let i = 0; i < 3; i++) {
    const fx = x + 1 + i * 2 + (i - 1) * spread;
    rect(g, fx - 1, y - 4 - (i === 1 ? 1 : 0), 3, 4 + (i === 1 ? 1 : 0), INK);
    rect(g, fx, y - 3 - (i === 1 ? 1 : 0), 1, 3 + (i === 1 ? 1 : 0), BRASS[2]);
  }
  const tx = flip ? x + 8 : x - 2;
  rect(g, tx - (flip ? 0 : 1), y + 1, 3, 4, INK); rect(g, tx, y + 2, 2, 2, BRASS[2]);
  px(g, x + 4, y + 3, '#5ee8c8'); px(g, x + 3, y + 3, '#2a8a78');
}

// Juno ------------------------------------------------------------------------

function junoHalo(g: Ctx, sx: number, sy: number, o: DrawOpts, layer: 'back' | 'front') {
  const bob = bobOf('juno', o.frame);
  const cx = sx + 22, cy = sy + 8 + bob + Math.sin(o.t * 1.6) * 1;
  const spin = o.t * (o.talking ? 3 : 1.2);
  const r = 8;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const front = Math.sin(a) > 0;
    if ((layer === 'front') !== front) continue;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * 2.4;
    const seg = Math.floor(((a + spin) / (Math.PI * 2)) * 6) % 6;
    px(g, x, y, seg % 2 ? '#e8e2f8' : '#9aa0c0');
  }
  // Three lights on the halo that brighten with her mood.
  const lit = o.mood === 'happy' ? '#ffe08a' : o.mood === 'worried' || o.mood === 'shocked' ? '#8ac8ff' : o.mood === 'angry' ? '#ff8a8a' : '#c8f4e8';
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3;
    if ((layer === 'front') !== (Math.sin(a) > 0)) continue;
    px(g, cx + Math.cos(a) * r, cy + Math.sin(a) * 2.4, lit);
    px(g, cx + Math.cos(a) * r, cy + Math.sin(a) * 2.4 - 1, mix(lit, '#ffffff', 0.5));
  }
}

/** Three companions: Pip (cheerful), Mope (gloomy), Zing (excitable). */
const BOT_COLS = [['#ffd45a', '#c8962a'], ['#8ab4ff', '#4a6ac8'], ['#ff8ab4', '#c04a80']];

function junoBots(g: Ctx, sx: number, sy: number, o: DrawOpts, layer: 'back' | 'front') {
  const bob = bobOf('juno', o.frame);
  const m = o.mood ?? 'neutral';
  for (let i = 0; i < 3; i++) {
    // Orbit; when she talks they gather in front of her and bounce.
    const speed = o.talking ? 1.8 : 0.8;
    const a = o.t * speed + i * ((Math.PI * 2) / 3) + o.seed;
    const front = Math.sin(a) > 0;
    if ((layer === 'front') !== front) continue;
    let x = sx + 22 + Math.cos(a) * 17 - 3;
    let y = sy + 20 + bob + Math.sin(a) * 5;
    // Personalities
    if (i === 0) y += Math.round(Math.abs(Math.sin(o.t * (o.talking ? 9 : 4))) * -2); // Pip hops
    if (i === 1) y += 2 + Math.sin(o.t * 0.8) * 1; // Mope sags
    if (i === 2) { x += Math.sin(o.t * 13) * (o.talking || m === 'angry' || m === 'shocked' ? 1.5 : 0.5); y += Math.sin(o.t * 7) * 1.5; } // Zing jitters
    x = Math.round(x); y = Math.round(y);
    const [c0, c1] = BOT_COLS[i];
    rect(g, x - 1, y - 1, 8, 8, INK);
    rect(g, x, y, 6, 6, c0); rect(g, x, y + 5, 6, 1, c1); rect(g, x + 1, y, 4, 1, '#ffffff');
    px(g, x + 3, y - 2, '#b8b4cc'); px(g, x + 3, y - 3, c0);
    botFace(g, x, y, i, m, o.talking ?? false, o.t);
  }
}

function botFace(g: Ctx, x: number, y: number, i: number, mood: Mood, talking: boolean, t: number) {
  // Each reacts to Juno's mood in its own way.
  const blink = Math.sin(t * 3 + i * 2) > 0.96;
  const eye = (ex: number, ey: number) => { if (!blink) px(g, x + ex, y + ey, INK); };
  const mouth = (pts: [number, number][]) => pts.forEach(([a, b]) => px(g, x + a, y + b, INK));
  eye(1, 2); eye(4, 2);
  const happy: [number, number][] = [[1, 4], [2, 5], [3, 5], [4, 4]];
  const sad: [number, number][] = [[1, 5], [2, 4], [3, 4], [4, 5]];
  const o: [number, number][] = [[2, 4], [3, 4], [2, 5], [3, 5]];
  const flat: [number, number][] = [[2, 4], [3, 4]];
  if (talking) { mouth(Math.floor(t * 8 + i) % 2 ? o : flat); return; }
  switch (mood) {
    case 'happy': case 'smug': mouth(i === 1 ? flat : happy); break;
    case 'worried': mouth(i === 0 ? flat : sad); break;
    case 'angry': mouth(i === 2 ? o : sad); px(g, x + 1, y + 1, INK); px(g, x + 4, y + 1, INK); break;
    case 'shocked': mouth(o); break;
    default: mouth(i === 0 ? happy : i === 1 ? sad : o);
  }
}

// Nix -------------------------------------------------------------------------

const MASK_ROWS = ['.###.', '#####', '#####', '#####', '#####', '.###.'];
/** Mask faces: smile, frown, blank, laugh, sly. */
const MASK_FACES = [
  ['.....', '.....', '.o.o.', '.....', 'o...o', '.ooo.'],
  ['.....', '.....', '.o.o.', '.....', '.ooo.', 'o...o'],
  ['.....', '.....', '.o.o.', '.....', '.....', '.....'],
  ['.....', '.....', 'oo.oo', '.....', '.ooo.', '.ooo.'],
  ['.....', '.....', '.o.oo', '.....', '..oo.', '.....'],
];

function nixMasks(g: Ctx, sx: number, sy: number, o: DrawOpts, layer: 'back' | 'front') {
  const bob = bobOf('nix', o.frame);
  const act = o.ability && o.ability.age < 2 ? o.ability : null;
  for (let i = 0; i < 3; i++) {
    const a = o.t * 0.45 + i * ((Math.PI * 2) / 3) + o.seed;
    const front = Math.sin(a) > 0.55;
    if ((layer === 'front') !== front) continue;
    const r = act ? 16 + Math.sin(act.age * 6) * 4 : 17;
    const x = Math.round(sx + 22 + Math.cos(a) * r - 2), y = Math.round(sy + 6 + bob + Math.sin(a) * 3 + Math.sin(o.t * 1.3 + i * 2) * 2);
    // Expressions change slowly, and all at once when something happens.
    let e = (((i + Math.floor(o.t / 3.1 + o.seed)) % 5) + 5) % 5;
    if (act) e = 3;
    if (o.mood === 'shocked' || o.mood === 'worried') e = 1;
    if (o.mood === 'smug' || o.mood === 'happy') e = i === 1 ? 4 : 0;
    if (o.talking) e = Math.floor(o.t * 4 + i) % 2 ? 3 : 4;
    const dim = !front;
    MASK_ROWS.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === '#') px(g, x + rx, y + ry, dim ? '#aaa4c4' : ry < 2 ? '#f6f2ff' : '#cdc6e2'); }));
    [-1, 5].forEach((rx) => { for (let ry = 1; ry < 5; ry++) px(g, x + rx, y + ry, INK); });
    for (let rx = 1; rx < 4; rx++) { px(g, x + rx, y - 1, INK); px(g, x + rx, y + 6, INK); }
    MASK_FACES[e].forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === 'o') px(g, x + rx, y + ry, i === 2 ? '#7048b0' : '#1a1628'); }));
  }
}

function nixEye(g: Ctx, sx: number, sy: number, o: DrawOpts) {
  if (o.dir === 3) return;
  const bob = bobOf('nix', o.frame);
  const act = o.ability && o.ability.age < 2 ? o.ability : null;
  // The mechanical eye: idle cyan, red while scheming, a slow scan otherwise.
  const col = act ? (act.id === 'sabotage' ? '#ff4a5a' : act.id === 'disguise' ? '#b48aff' : '#ffd27a') : o.mood === 'angry' ? '#ff6a7a' : '#6af0ff';
  const [ex, ey] = o.dir === 0 ? [24, 18] : o.dir === 1 ? [15, 18] : [CW - 16, 18];
  px(g, sx + ex, sy + ey + bob, col);
  if (act || Math.sin(o.t * 2 + o.seed) > 0.85) { px(g, sx + ex + (o.dir === 1 ? -1 : 1), sy + ey + bob, mix(col, '#ffffff', 0.4)); px(g, sx + ex, sy + ey + bob - 1, mix(col, '#000000', 0.3)); }
}

// ---------------------------------------------------------------------------
// Portraits: chest-up busts with expressions, for dialogue and the council.
// ---------------------------------------------------------------------------

const pcache = new Map<string, HTMLCanvasElement>();

/** A portrait (default 48×48) with the character's expression. */
export function portrait(look: Look, mood: Mood = 'neutral', size = 48, bg = true): HTMLCanvasElement {
  const key = `${look}|${mood}|${size}|${bg}`;
  let c = pcache.get(key);
  if (c) return c;
  // Draw the front body at 2× the pixel size, cropped to the chest.
  const src = canvas(CW, CH);
  const sg = ctx2d(src);
  const body = canvas(CW, CH);
  const bg2 = ctx2d(body);
  blit(bg2, BODY[look].front, PAL[look], BODY_X, BODY_Y);
  face(bg2, look, mood);
  sg.drawImage(outline(body, INK), 0, 0);
  // Live bits, frozen in a pose that suits the mood.
  const o: DrawOpts = { dir: 0, frame: 0, t: mood === 'happy' ? 1.2 : 0.4, seed: 0.5, mood, ability: null };
  const sx = 0, sy = 0;
  if (look === 'juno') { junoHalo(sg, sx, sy, o, 'back'); junoHalo(sg, sx, sy, o, 'front'); }
  if (look === 'nix') nixMasks(sg, sx, sy, { ...o, t: 1.1 }, 'back');
  if (look === 'mimi') { hand(sg, 3, 22, false, mood === 'happy'); hand(sg, 33, 21, true, mood === 'happy'); }
  if (look === 'vera') sg.drawImage(armSprite(false, false, mood === 'angry'), 4, 23);
  c = canvas(size, size);
  const g = ctx2d(c);
  if (bg) {
    const accent = look === 'crew' ? '#6a7090' : PAL[look][look === 'nix' ? 'v' : look === 'mimi' ? 'h' : look === 'juno' ? 'b' : 'b'];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2, y - size * 0.62) / size;
      g.fillStyle = d < 0.46 ? mix(accent, '#101430', (look === 'nix' ? 0.45 : 0.72) + d * 0.5) : '#0c0f26';
      g.fillRect(x, y, 1, 1);
    }
  }
  const scale = size / 24; // 24 art px wide crop → size
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 10, 6, 24, 24, 0, Math.round(size * 0.06), size, size);
  void scale;
  pcache.set(key, c);
  return c;
}

/** Expression overlay on the front body map (eyes, brows, mouth). */
function face(g: Ctx, look: Look, mood: Mood) {
  const P = PAL[look];
  const X = BODY_X, Y = BODY_Y;
  const eyes: Record<Look, [number, number][]> = { vera: [[6, 7], [12, 7]], mimi: [], juno: [[6, 7], [13, 7]], nix: [], crew: [[7, 7], [12, 7]] };
  const mouth: Record<Look, [number, number]> = { vera: [9, 10], mimi: [8, 11], juno: [10, 10], nix: [12, 11], crew: [9, 10] };
  const brow = (x: number, y: number, slope: number) => { px(g, X + x, Y + y + (slope > 0 ? 1 : 0), P.J ?? INK); px(g, X + x + 1, Y + y + (slope < 0 ? 1 : 0), P.J ?? INK); };
  for (const [ex, ey] of eyes[look]) {
    if (mood === 'happy' || mood === 'smug') { rect(g, X + ex, Y + ey, 2, 2, P.s); px(g, X + ex, Y + ey + 1, P.o); px(g, X + ex + 1, Y + ey, P.o); if (mood === 'happy') px(g, X + ex + 1, Y + ey + 1, P.o); }
    if (mood === 'shocked') { rect(g, X + ex, Y + ey - 1, 2, 3, P.w); px(g, X + ex, Y + ey, P.o); }
    if (mood === 'angry') brow(ex, ey - 2, ex < 10 ? 1 : -1);
    if (mood === 'worried') brow(ex, ey - 2, ex < 10 ? -1 : 1);
  }
  if (look === 'mimi') {
    // Goggle lenses carry his expression.
    if (mood === 'happy') { rect(g, X + 3, Y + 8, 4, 1, '#ffe08a'); rect(g, X + 11, Y + 8, 4, 1, '#ffe08a'); }
    if (mood === 'shocked' || mood === 'worried') { rect(g, X + 3, Y + 7, 4, 2, '#ffffff'); rect(g, X + 11, Y + 7, 4, 2, '#ffffff'); }
    if (mood === 'angry') { rect(g, X + 3, Y + 7, 4, 2, '#ff8a6a'); rect(g, X + 11, Y + 7, 4, 2, '#ff8a6a'); }
  }
  if (look === 'nix') {
    const col = mood === 'angry' ? '#ff4a5a' : mood === 'smug' ? '#b48aff' : mood === 'shocked' ? '#ffffff' : '#6af0ff';
    px(g, X + 12, Y + 8, col); px(g, X + 13, Y + 8, '#ffffff');
  }
  const [mx, my] = mouth[look];
  rect(g, X + mx - 1, Y + my, 4, 1, P.s);
  switch (mood) {
    case 'happy': rect(g, X + mx - 1, Y + my, 3, 1, P.e); px(g, X + mx - 2, Y + my - 1, P.e); px(g, X + mx + 2, Y + my - 1, P.e); break;
    case 'smug': rect(g, X + mx, Y + my, 2, 1, P.e); px(g, X + mx + 2, Y + my - 1, P.e); break;
    case 'angry': rect(g, X + mx - 1, Y + my, 3, 1, P.e); px(g, X + mx - 2, Y + my + 1, P.e); px(g, X + mx + 2, Y + my + 1, P.e); break;
    case 'worried': rect(g, X + mx, Y + my, 2, 1, P.e); px(g, X + mx - 1, Y + my + 1, P.e); break;
    case 'shocked': rect(g, X + mx, Y + my, 2, 2, P.o); break;
    default: rect(g, X + mx, Y + my, 2, 1, P.e);
  }
}

/** Full-body figure at an integer scale, for the character select. */
export function drawFigure(g: Ctx, look: Look, x: number, y: number, t: number, scale: number, o: Partial<DrawOpts> = {}) {
  const c = canvas(CW + 24, CH + 16);
  const cg = ctx2d(c);
  drawCharacter(cg, look, FOOT_X + 12, FOOT_Y + 12, { dir: 0, frame: 0, t, seed: 0.3, ...o });
  g.imageSmoothingEnabled = false;
  g.drawImage(c, Math.round(x - (FOOT_X + 12) * scale), Math.round(y - (FOOT_Y + 12) * scale), c.width * scale, c.height * scale);
}
