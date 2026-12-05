import { canvas, ctx2d, type Ctx } from '../../engine/paint';
import { brush, cel, fill, glow, line, oval, pixelate, poly, smooth, type Pt } from './ink';
import { INK as K, MASTER } from './pal';

/**
 * Full-body characters for exploring the ark: the five envoys, KITE and the
 * ship's crew. Drawn facing right in three-quarter view, in design units
 * (feet at FOOT, about 150 units tall), then pixelated to the palette with a
 * hue-shifted outline and rim light, like the busts. Each character has an
 * eight-frame walk, two breathing idles and a blink; facing left is a mirror.
 */

export type WalkerId =
  | 'varga' | 'halloran' | 'quill' | 'oru' | 'lumen' | 'kite'
  | 'ilse' | 'bram' | 'tamsin' | 'dov' | 'nim' | 'pell';

export const WALKER_W = 110, WALKER_H = 190;
const FOOT: Pt = [55, 182];

interface F { ph: number; moving: boolean; blink: boolean; breath: number }

// ---------------------------------------------------------------------------
// parts

const rad = (d: number) => (d * Math.PI) / 180;
const at = (p: Pt, a: number, l: number): Pt => [p[0] + Math.sin(a) * l, p[1] + Math.cos(a) * l];

/** A leg from the hip: thigh and shin (knee bends on the forward swing), and a shoe. */
function leg(g: Ctx, hip: Pt, swing: number, lift: number, len: number, w: number, c: { c: string; sh: string; lt?: string }, shoe: { c: string; sh: string }, back: boolean) {
  const a1 = swing, knee = at(hip, a1, len * 0.5);
  const a2 = a1 - Math.max(0, lift) * 0.9;
  const ankle = at(knee, a2, len * 0.5);
  const col = back ? c.sh : c.c;
  brush(g, [hip, [(hip[0] + knee[0]) / 2 + 1, (hip[1] + knee[1]) / 2], knee], w, w * 0.8, col);
  brush(g, [knee, ankle], w * 0.8, w * 0.62, col);
  if (!back && c.lt) brush(g, [[hip[0] - w * 0.3, hip[1] + 2], [knee[0] - w * 0.3, knee[1]]], w * 0.18, w * 0.1, c.lt);
  const toe: Pt = [ankle[0] + 9, ankle[1] + 1 - Math.max(0, lift) * 3];
  cel(g, smooth([[ankle[0] - 4, ankle[1] - 3], [ankle[0] + 3, ankle[1] - 4], [toe[0], toe[1] - 1], [toe[0] + 1, toe[1] + 3], [ankle[0] - 4, ankle[1] + 3]], true, 0.4), { base: back ? shoe.sh : shoe.c, shade: shoe.sh }, [0, 2]);
}

/** An arm from the shoulder: upper arm, forearm (slightly bent), a hand. */
function arm(g: Ctx, sh: Pt, swing: number, len: number, w: number, c: { c: string; sh: string }, hand: string, back: boolean, bend = 0.35) {
  const elbow = at(sh, swing, len * 0.5);
  const wrist = at(elbow, swing - bend, len * 0.46);
  brush(g, [sh, elbow], w, w * 0.85, back ? c.sh : c.c);
  brush(g, [elbow, wrist], w * 0.85, w * 0.7, back ? c.sh : c.c);
  fill(g, oval(wrist[0] + 1, wrist[1] + 2, w * 0.42, w * 0.5), hand);
  return wrist;
}

function walkPose(f: F) {
  const s = Math.sin(f.ph * Math.PI * 2), cc = Math.cos(f.ph * Math.PI * 2);
  const amp = f.moving ? 1 : 0;
  return {
    s, amp,
    bob: f.moving ? -Math.abs(cc) * 2.4 : f.breath * 0.8,
    front: { swing: rad(24) * s * amp, lift: amp * Math.max(0, cc) * 0.9 },
    back: { swing: -rad(24) * s * amp, lift: amp * Math.max(0, -cc) * 0.9 },
    armF: -rad(20) * s * amp + rad(4),
    armB: rad(20) * s * amp + rad(4),
  };
}

/** Eyes for a three-quarter head facing right. */
function eyes(g: Ctx, x: number, y: number, c: string, blink: boolean, lash = K.void, gap = 7, size = 1.6) {
  for (const [dx, k] of [[0, 1], [gap, 0.8]] as const) {
    if (blink) { line(g, [[x + dx - 2, y], [x + dx + 2, y]], 1, lash); continue; }
    fill(g, oval(x + dx, y, size * 1.3 * k, size), K.white);
    fill(g, oval(x + dx + 0.4, y, size * 0.75 * k, size * 0.9), c);
    line(g, [[x + dx - 2.2, y - 1.4], [x + dx + 2, y - 1.8]], 0.9, lash);
  }
}

// ---------------------------------------------------------------------------
// the envoys

const VC = { coat: '#25213c', coatSh: '#161329', coatLt: '#3b3558', suit: '#1b1a2e', suitLt: '#2e2b48', shirt: '#d4d0e6', tie: '#121020', skin: '#e2cdb8', skinSh: '#ab93a0', hair: '#17131f', hairLt: '#3a3150', eye: '#7d9ccc', shoe: '#0c0a19', shoeLt: '#2e2b48' };
function varga(g: Ctx, f: F) {
  const P = walkPose(f), y0 = P.bob;
  const hip: Pt = [54, 104 + y0];
  leg(g, [hip[0] - 3, hip[1]], P.back.swing, P.back.lift, 76, 10, { c: VC.suit, sh: VC.coatSh }, { c: VC.shoe, sh: VC.shoe }, true);
  // the overcoat worn over the shoulders: a long dark cape-like mass, sleeves empty
  const sway = Math.sin(f.ph * Math.PI * 2) * P.amp * 2;
  const coat = smooth([[40, 46 + y0], [56, 40 + y0], [70, 46 + y0], [74, 80 + y0], [72, 140 + y0], [64 + sway, 160 + y0], [36 + sway, 158 + y0], [32, 120 + y0], [34, 70 + y0]], true, 0.4);
  cel(g, coat, { base: VC.coat, shade: VC.coatSh, light: VC.coatLt }, [6, 2], [-2, -1]);
  leg(g, [hip[0] + 3, hip[1]], P.front.swing, P.front.lift, 76, 11, { c: VC.suit, sh: VC.coatSh, lt: VC.suitLt }, { c: VC.shoe, sh: VC.shoe }, false);
  // suit front visible between the coat's lapels
  cel(g, smooth([[52, 48 + y0], [66, 48 + y0], [68, 100 + y0], [54, 104 + y0]], true, 0.3), { base: VC.suit, shade: VC.coatSh, light: VC.suitLt }, [3, 0]);
  fill(g, poly([[57, 48 + y0], [64, 48 + y0], [61, 64 + y0]]), VC.shirt);
  brush(g, [[60.5, 50 + y0], [61, 62 + y0], [60, 80 + y0]], 3, 2.2, VC.tie);
  // arms hang inside the coat: only the hands show, one carrying a cigarette
  fill(g, oval(66, 104 + y0 + P.armF * 6, 3, 3.5), VC.skin);
  // empty coat sleeve hanging from the far shoulder, swaying
  brush(g, [[40, 54 + y0], [36 - sway, 90 + y0], [38 - sway, 118 + y0]], 9, 7, VC.coatSh);
  // collar up
  cel(g, poly([[44, 40 + y0], [54, 46 + y0], [50, 56 + y0], [40, 50 + y0]]), { base: VC.coatLt, shade: VC.coat }, [2, 2]);
  cel(g, poly([[68, 40 + y0], [72, 50 + y0], [64, 56 + y0], [62, 46 + y0]]), { base: VC.coatLt, shade: VC.coat }, [2, 2]);
  // neck + head
  brush(g, [[58, 46 + y0], [59, 36 + y0]], 7, 6, VC.skinSh);
  const head = smooth([[52, 18 + y0], [60, 12 + y0], [69, 16 + y0], [71, 28 + y0], [68, 37 + y0], [60, 40 + y0], [53, 34 + y0]], true, 0.5);
  cel(g, head, { base: VC.skin, shade: VC.skinSh }, [-4, 0], [1, 1]);
  fill(g, oval(54, 28 + y0, 2.4, 3.2), VC.skinSh); // ear
  // slicked hair with a loose strand
  cel(g, smooth([[50, 22 + y0], [56, 11 + y0], [66, 9 + y0], [72, 15 + y0], [70, 19 + y0], [60, 17 + y0], [54, 26 + y0]], true, 0.5), { base: VC.hair, light: VC.hairLt }, [0, 0], [1, 1.4]);
  brush(g, [[64, 16 + y0], [68, 22 + y0], [67, 27 + y0]], 1.2, 0.5, VC.hair);
  eyes(g, 62, 26 + y0, VC.eye, f.blink, VC.hair, 6, 1.3);
  line(g, [[61, 29 + y0], [64, 30 + y0]], 0.7, VC.skinSh); // bags
  line(g, [[66, 34 + y0], [69, 34 + y0]], 0.9, '#8a6a7a');
  // cigarette with a live ember
  brush(g, [[69, 34.5 + y0], [76, 33.5 + y0]], 1.6, 1.6, '#ece6ee');
  fill(g, oval(76.5, 33.5 + y0, 1.2, 1.2), '#ff8a5a');
  glow(g, 76.5, 33.5 + y0, 6, '#ff8a5a', 0.3);
}

const HC = { helm: '#e6ab2c', helmSh: '#a8662a', helmLt: '#ffd66a', screen: '#0c1222', glyph: '#3fe0b0', skin: '#8e5c4e', skinSh: '#5e3a48', hair: '#2f5cba', hairLt: '#5a8ae6', jacket: '#7c705e', jacketSh: '#4c4258', jacketLt: '#a4987a', scarf: '#c8bca6', scarfSh: '#867c8a', wrap: '#e6e0d6', wrapSh: '#9e98b0', glove: '#d8a22e', spike: '#c8c4d6', decal: '#ff5fb4', boot: '#2e2840', bootLt: '#4c4258', pants: '#3a3450', pantsSh: '#241f36' };
function halloran(g: Ctx, f: F) {
  const P = walkPose(f), y0 = P.bob;
  const hip: Pt = [54, 104 + y0];
  arm(g, [46, 56 + y0], P.armB, 50, 9, { c: HC.wrap, sh: HC.wrapSh }, HC.glove, true);
  leg(g, [hip[0] - 4, hip[1]], P.back.swing, P.back.lift, 76, 12, { c: HC.pants, sh: HC.pantsSh }, { c: HC.boot, sh: HC.boot }, true);
  leg(g, [hip[0] + 3, hip[1]], P.front.swing, P.front.lift, 76, 13, { c: HC.pants, sh: HC.pantsSh, lt: '#4c4268' }, { c: HC.boot, sh: HC.boot }, false);
  // flak jacket, belt with pouches
  const torso = smooth([[40, 50 + y0], [68, 48 + y0], [72, 76 + y0], [68, 108 + y0], [40, 108 + y0], [36, 78 + y0]], true, 0.35);
  cel(g, torso, { base: HC.jacket, shade: HC.jacketSh, light: HC.jacketLt }, [5, 3], [-2, -1]);
  for (let i = 0; i < 3; i++) line(g, [[42, 66 + i * 12 + y0], [68, 64 + i * 12 + y0]], 0.8, HC.jacketSh);
  fill(g, poly([[38, 98 + y0], [70, 96 + y0], [70, 103 + y0], [38, 105 + y0]]), '#3a2c2e');
  for (const x of [44, 56, 64]) cel(g, poly([[x, 99 + y0], [x + 6, 99 + y0], [x + 6, 108 + y0], [x, 108 + y0]]), { base: HC.jacketSh, light: HC.jacketLt }, [0, 0], [-1, -1]);
  // checked collar and scarf
  cel(g, smooth([[44, 44 + y0], [66, 42 + y0], [70, 52 + y0], [56, 58 + y0], [42, 54 + y0]], true, 0.4), { base: HC.scarf, shade: HC.scarfSh }, [3, 2]);
  // box pauldron with spike and pink decal on the near shoulder
  cel(g, poly([[58, 44 + y0], [76, 46 + y0], [78, 62 + y0], [60, 64 + y0]]), { base: HC.helm, shade: HC.helmSh, light: HC.helmLt }, [3, 3], [-1, -1]);
  fill(g, poly([[72, 46 + y0], [84, 36 + y0], [76, 50 + y0]]), HC.spike);
  fill(g, poly([[64, 52 + y0], [70, 52 + y0], [70, 58 + y0], [64, 58 + y0]]), HC.decal);
  // bandaged near arm
  arm(g, [66, 58 + y0], P.armF, 50, 9.5, { c: HC.wrap, sh: HC.wrapSh }, HC.glove, false);
  // head: skin under a horned yellow helmet with ear cans and twin round screens
  brush(g, [[57, 46 + y0], [58, 38 + y0]], 7, 6, HC.skinSh);
  cel(g, smooth([[52, 24 + y0], [64, 22 + y0], [70, 30 + y0], [67, 40 + y0], [58, 42 + y0], [52, 36 + y0]], true, 0.5), { base: HC.skin, shade: HC.skinSh }, [-3, 0]);
  // blue hair tufts out the back
  for (let i = 0; i < 4; i++) brush(g, [[48, 22 + i * 4 + y0], [40 - i, 24 + i * 5 + y0]], 4, 1, i % 2 ? HC.hairLt : HC.hair);
  const helm = smooth([[46, 22 + y0], [52, 8 + y0], [62, 4 + y0], [72, 8 + y0], [76, 20 + y0], [74, 26 + y0], [48, 26 + y0]], true, 0.45);
  cel(g, helm, { base: HC.helm, shade: HC.helmSh, light: HC.helmLt }, [-4, 3], [1, 1.5]);
  // horns
  brush(g, [[52, 8 + y0], [46, 0 + y0], [44, -6 + y0]], 4, 1, HC.spike);
  brush(g, [[68, 6 + y0], [72, -2 + y0], [76, -6 + y0]], 4, 1, HC.spike);
  // ear can
  cel(g, oval(50, 24 + y0, 6, 6.5), { base: HC.helm, shade: HC.helmSh, light: HC.helmLt }, [2, 2]);
  // twin screens (goggles) with glowing glyphs
  for (const [x, r] of [[62, 4.6], [71, 3.8]] as const) {
    fill(g, oval(x, 26 + y0, r + 1.2, r + 1.2), '#2a2438');
    fill(g, oval(x, 26 + y0, r, r), HC.screen);
    if (!f.blink) { line(g, [[x - r * 0.5, 26 + y0], [x + r * 0.5, 26 + y0]], 1.2, HC.glyph); glow(g, x, 26 + y0, r * 2.5, HC.glyph, 0.25); }
  }
  // headset mic
  line(g, [[52, 30 + y0], [58, 38 + y0], [63, 38 + y0]], 0.9, '#2a2438');
  line(g, [[60, 40 + y0], [64, 39 + y0]], 1, HC.skinSh);
}

const QC = { hair: '#ebe6f2', hairSh: '#aba4cc', hairTip: '#45405e', earIn: '#f39a86', skin: '#f1ddd2', skinSh: '#bc9eae', mark: '#6e3e66', iris: '#e8a83a', fur: '#ebdfc8', furSh: '#ab97a4', pad: '#e2622c', padSh: '#9c3a32', padLt: '#ff9e60', top: '#3a2836', topSh: '#22182a', chain: '#c8c0d0', wrap: '#ece4d8', wrapSh: '#a8a0b8', hilt: '#6a4a3a', guard: '#a8a4bc', belt: '#4e3a34', pants: '#2e2234', pantsSh: '#1c1424', blade: '#d6d4e6' };
function quill(g: Ctx, f: F) {
  const P = walkPose(f), y0 = P.bob;
  const hip: Pt = [54, 104 + y0];
  // sword across the back, hilt over the shoulder
  brush(g, [[38, 120 + y0], [72, 20 + y0]], 4, 3.4, QC.blade);
  fill(g, poly([[66, 30 + y0], [76, 34 + y0], [74, 37 + y0], [64, 33 + y0]]), QC.guard);
  brush(g, [[72, 22 + y0], [77, 8 + y0]], 3.4, 3, QC.hilt);
  // long white hair falling behind, dark tips
  const swayH = Math.sin(f.ph * Math.PI * 2 + 1) * P.amp * 2;
  cel(g, smooth([[46, 16 + y0], [60, 10 + y0], [62, 30 + y0], [52 + swayH, 80 + y0], [40 + swayH, 86 + y0], [38, 50 + y0]], true, 0.45), { base: QC.hair, shade: QC.hairSh }, [3, 2]);
  brush(g, [[44 + swayH, 78 + y0], [42 + swayH, 88 + y0]], 7, 2, QC.hairTip);
  arm(g, [46, 54 + y0], P.armB, 48, 8, { c: QC.wrap, sh: QC.wrapSh }, QC.skinSh, true);
  leg(g, [hip[0] - 4, hip[1]], P.back.swing, P.back.lift, 76, 11, { c: QC.pants, sh: QC.pantsSh }, { c: QC.belt, sh: QC.belt }, true);
  leg(g, [hip[0] + 3, hip[1]], P.front.swing, P.front.lift, 76, 12, { c: QC.wrap, sh: QC.wrapSh, lt: '#fff6e8' }, { c: QC.belt, sh: '#2e2026' }, false);
  // bare midriff, crop top, belt with chain and skull
  cel(g, smooth([[44, 70 + y0], [64, 70 + y0], [66, 98 + y0], [44, 98 + y0]], true, 0.3), { base: QC.skin, shade: QC.skinSh }, [4, 0]);
  cel(g, smooth([[40, 50 + y0], [68, 48 + y0], [68, 72 + y0], [42, 74 + y0]], true, 0.35), { base: QC.top, shade: QC.topSh }, [4, 2]);
  fill(g, poly([[40, 96 + y0], [68, 94 + y0], [68, 102 + y0], [40, 104 + y0]]), QC.belt);
  line(g, [[46, 102 + y0], [56, 110 + y0], [66, 102 + y0]], 1, QC.chain);
  fill(g, oval(56, 111 + y0, 2.4, 2.2), '#ece4d4');
  // short skirt panel over the hips
  cel(g, poly([[40, 102 + y0], [68, 100 + y0], [72, 122 + y0], [38, 124 + y0]]), { base: QC.pants, shade: QC.pantsSh, light: QC.top }, [4, 0], [-1, -1]);
  // fur collar
  for (let i = 0; i < 7; i++) cel(g, oval(42 + i * 4, 46 + Math.sin(i) * 2 + y0, 5, 4), { base: QC.fur, shade: QC.furSh }, [1, 2]);
  // bolted orange pauldron
  cel(g, smooth([[58, 46 + y0], [74, 46 + y0], [78, 58 + y0], [64, 64 + y0], [56, 56 + y0]], true, 0.45), { base: QC.pad, shade: QC.padSh, light: QC.padLt }, [3, 3], [-1, -1]);
  for (const [x, y] of [[62, 50], [72, 52], [70, 60]] as const) fill(g, oval(x, y + y0, 1.2, 1.2), QC.guard);
  arm(g, [66, 58 + y0], P.armF, 48, 8, { c: QC.wrap, sh: QC.wrapSh }, QC.skin, false);
  // head: pale, face markings, gold eyes, cat ears and a topknot
  brush(g, [[57, 44 + y0], [58, 36 + y0]], 6, 5, QC.skinSh);
  cel(g, smooth([[52, 18 + y0], [62, 13 + y0], [70, 18 + y0], [70, 30 + y0], [66, 38 + y0], [58, 40 + y0], [52, 32 + y0]], true, 0.5), { base: QC.skin, shade: QC.skinSh }, [-3, 0]);
  line(g, [[66, 30 + y0], [69, 33 + y0]], 0.9, QC.mark); line(g, [[59, 32 + y0], [61, 35 + y0]], 0.9, QC.mark);
  eyes(g, 61, 26 + y0, QC.iris, f.blink, '#2e2234', 6.5, 1.5);
  // fringe
  cel(g, smooth([[50, 22 + y0], [56, 10 + y0], [68, 9 + y0], [72, 18 + y0], [66, 16 + y0], [62, 22 + y0], [58, 18 + y0], [54, 26 + y0]], true, 0.5), { base: QC.hair, shade: QC.hairSh }, [1, 2]);
  // ears
  for (const [x, w] of [[52, 1], [64, 0.85]] as const) {
    fill(g, poly([[x - 4 * w, 12 + y0], [x + 1, -2 + y0], [x + 5 * w, 11 + y0]]), QC.hair);
    fill(g, poly([[x - 1.6 * w, 11 + y0], [x + 1, 3 + y0], [x + 3 * w, 11 + y0]]), QC.earIn);
  }
  // topknot
  cel(g, oval(58, 6 + y0, 4.5, 3.5), { base: QC.hair, shade: QC.hairSh }, [1, 1]);
}

const OC = { hood: '#6d7a44', hoodSh: '#465232', hoodDp: '#28321f', hoodLt: '#9aa45a', trim: '#d6caa0', trimSh: '#968a72', rune: '#3a3424', fringe: '#cbb98e', fur: '#1c1a26', furLt: '#34304a', antler: '#6a4c34', antlerLt: '#9a7a54', charm: '#ece2c6', bead: '#3fe0d0', skin: '#8ea488', skinSh: '#5c7266', eye: '#e0b040', staff: '#5a3e2c', staffLt: '#8a6648', crystal: '#3fe0d0', crystalHi: '#d8fff6', wisp: '#5ee8f0' };
function oru(g: Ctx, f: F) {
  const P = walkPose(f), y0 = P.bob * 0.5;
  const sway = Math.sin(f.ph * Math.PI * 2) * P.amp * 3;
  // staff held in the near hand, planted with each step
  const sx = 80 + sway * 0.5;
  brush(g, [[sx, 178], [sx - 2, 60 + y0], [sx - 1, 34 + y0]], 3.4, 3, OC.staff);
  brush(g, [[sx - 1, 176], [sx - 2.5, 64 + y0]], 1, 1, OC.staffLt);
  cel(g, poly([[sx - 1, 18 + y0], [sx + 5, 28 + y0], [sx - 1, 40 + y0], [sx - 6, 28 + y0]]), { base: OC.crystal, shade: '#127a80', light: OC.crystalHi }, [2, 1], [-1, -1]);
  glow(g, sx - 1, 28 + y0, 20, OC.crystal, 0.35);
  // the robe to the ground: broad, heavy, hem swinging with the walk
  const robe = smooth([[38, 44 + y0], [70, 42 + y0], [78, 90 + y0], [86 + sway, 176], [64 + sway, 182], [36 + sway * 0.5, 182], [24 + sway * 0.3, 176], [30, 90 + y0]], true, 0.4);
  cel(g, robe, { base: OC.hood, shade: OC.hoodSh, deep: OC.hoodDp, light: OC.hoodLt }, [7, 2], [-2, -1]);
  // embroidered stole with runes down the front
  cel(g, poly([[56, 50 + y0], [66, 50 + y0], [70 + sway * 0.6, 176], [60 + sway * 0.6, 176]]), { base: OC.trim, shade: OC.trimSh }, [2, 0]);
  for (let i = 0; i < 8; i++) { const y = 62 + i * 14 + y0, x = 61.5 + (i / 8) * sway * 0.6 + i * 0.6; line(g, [[x, y], [x + 3, y + 4], [x, y + 8]], 0.8, OC.rune); }
  // hem trim
  brush(g, [[24 + sway * 0.3, 175], [52 + sway * 0.6, 180], [86 + sway, 175]], 3, 3, OC.trim);
  // black fur capelet with a fringe
  cel(g, smooth([[32, 50 + y0], [50, 38 + y0], [74, 42 + y0], [80, 64 + y0], [56, 72 + y0], [30, 66 + y0]], true, 0.45), { base: OC.fur, light: OC.furLt }, [0, 0], [-1, -1.5]);
  for (let i = 0; i < 12; i++) brush(g, [[32 + i * 4, 66 + Math.sin(i * 0.7) * 3 + y0], [32 + i * 4 + 1, 74 + Math.sin(i * 0.7) * 3 + y0]], 2, 0.5, OC.fringe);
  // near hand on the staff
  fill(g, oval(sx - 2, 82 + y0, 4.5, 4), OC.skin);
  // a little wisp of light orbiting the far hand
  const wa = f.ph * Math.PI * 2;
  glow(g, 36 + Math.cos(wa) * 4, 96 + Math.sin(wa) * 3 + y0, 12, OC.wisp, 0.4);
  fill(g, oval(36 + Math.cos(wa) * 4, 96 + Math.sin(wa) * 3 + y0, 2.4, 3.2), '#e8ffff');
  // hood and frog face
  cel(g, smooth([[38, 26 + y0], [50, 6 + y0], [68, 6 + y0], [78, 22 + y0], [78, 46 + y0], [40, 48 + y0]], true, 0.45), { base: OC.hood, shade: OC.hoodSh, light: OC.hoodLt }, [3, 2], [-1, -1]);
  cel(g, smooth([[52, 20 + y0], [66, 16 + y0], [76, 24 + y0], [76, 38 + y0], [66, 44 + y0], [54, 42 + y0], [50, 32 + y0]], true, 0.5), { base: OC.skin, shade: OC.skinSh }, [-3, 1]);
  for (const [x, y] of [[62, 23], [72, 24]] as const) { fill(g, oval(x, y + y0, 3.4, 3), OC.skin); if (!f.blink) { fill(g, oval(x, y + 0.5 + y0, 2.4, 2), OC.eye); fill(g, poly([[x - 0.4, y - 1 + y0], [x + 0.4, y - 1 + y0], [x + 0.4, y + 2 + y0], [x - 0.4, y + 2 + y0]]), '#1a2420'); } else line(g, [[x - 2, y + 0.5 + y0], [x + 2, y + 0.5 + y0]], 1, '#1a2420'); }
  line(g, [[58, 37 + y0], [66, 38 + y0], [74, 35 + y0]], 1, '#2a3436');
  // hood trim and antlers with charms
  brush(g, [[40, 30 + y0], [50, 14 + y0], [66, 10 + y0], [78, 24 + y0]], 2.4, 2.4, OC.trim);
  for (const [x, d] of [[48, -1], [72, 1]] as const) {
    brush(g, [[x, 10 + y0], [x + d * 6, -4 + y0], [x + d * 10, -14 + y0]], 3.2, 1.2, OC.antler);
    brush(g, [[x + d * 5, -2 + y0], [x + d * 12, -4 + y0]], 2, 1, OC.antlerLt);
    fill(g, oval(x + d * 9, 2 + y0, 1.6, 2.4), OC.charm);
    fill(g, oval(x + d * 4, 4 + y0, 1.2, 1.2), OC.bead);
  }
}

function lumen(g: Ctx, f: F) {
  // a moon jelly drifting at head height: translucent bell, four pink loops, trailing tendrils
  const t = f.ph * Math.PI * 2, y0 = Math.sin(t) * 4 - 20, pulse = 1 + Math.sin(t * 2) * 0.04;
  for (let i = 0; i < 9; i++) {
    const x = 34 + i * 5, pts: Pt[] = [];
    for (let k = 0; k <= 6; k++) pts.push([x + Math.sin(t + k * 0.8 + i) * (2 + k), 70 + y0 + k * 16]);
    g.globalAlpha = 0.65; brush(g, pts, 2.2, 0.6, i % 3 ? '#caa9f3' : '#ff9ad8'); g.globalAlpha = 1;
  }
  for (let i = 0; i < 4; i++) { g.globalAlpha = 0.5; brush(g, [[46 + i * 6, 70 + y0], [44 + i * 6 + Math.sin(t + i) * 3, 100 + y0], [48 + i * 6, 126 + y0]], 4, 2, '#e6ddff'); g.globalAlpha = 1; }
  g.save(); g.translate(55, 54 + y0); g.scale(pulse, 1 / pulse);
  const bell = smooth([[-32, 16], [-30, -6], [-18, -26], [0, -32], [18, -26], [30, -6], [32, 16], [16, 20], [0, 18], [-16, 20]], true, 0.5);
  g.globalAlpha = 0.72; cel(g, bell, { base: '#aab4f0', shade: '#7997e6', light: '#f6f0ff' }, [5, 4], [-2, -2]); g.globalAlpha = 1;
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; g.strokeStyle = '#ff5fb4'; g.lineWidth = 2.2; g.beginPath(); g.ellipse(Math.cos(a) * 9, -6 + Math.sin(a) * 5, 6, 4, a, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  glow(g, 55, 46 + y0, 40, '#caa9f3', 0.3);
}

function kite(g: Ctx, f: F) {
  // the ship's caretaker drone: a round hull, an aperture lens, two little fins
  const t = f.ph * Math.PI * 2, y0 = Math.sin(t) * 3 - 70;
  glow(g, 55, 100 + y0, 30, '#3fe0d0', 0.25);
  for (const d of [-1, 1]) cel(g, poly([[55 + d * 14, 96 + y0], [55 + d * 28, 88 + y0 + Math.sin(t * 2) * 2], [55 + d * 24, 104 + y0]]), { base: '#7997e6', shade: '#206abc', light: '#caa9f3' }, [0, 2]);
  cel(g, oval(55, 100 + y0, 16, 15), { base: '#2a3e9a', shade: '#16205e', deep: '#0b1038', light: '#7997e6' }, [-4, 4], [1, 1]);
  line(g, [[41, 100 + y0], [69, 100 + y0]], 1, '#0b1038');
  fill(g, oval(60, 98 + y0, 8, 8), '#0b0f2e');
  fill(g, oval(60, 98 + y0, f.blink ? 1.5 : 5, f.blink ? 1.5 : 5), '#3fe0d0');
  fill(g, oval(61.5, 96.5 + y0, 1.6, 1.6), '#b4fff4');
  brush(g, [[55, 85 + y0], [56, 76 + y0]], 1.4, 1, '#7997e6');
  fill(g, oval(56, 75 + y0, 1.8, 1.8), '#ff5fb4');
  // hover beam
  g.globalAlpha = 0.12; fill(g, poly([[51, 116 + y0], [59, 116 + y0], [66, 150 + y0], [44, 150 + y0]]), '#3fe0d0'); g.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// the crew: a shared body with a uniform, a head and a signature detail

interface CrewSpec {
  skin: string; skinSh: string; hair: string; hairLt: string; eye: string;
  coat: string; coatSh: string; coatLt: string; trim: string; pants: string; pantsSh: string; shoe: string;
  build?: number; height?: number;
  hairStyle: 'bob' | 'short' | 'braid' | 'bald' | 'frog' | 'crop';
  long?: boolean; apron?: string; goggles?: boolean; glasses?: boolean; beard?: boolean; visor?: string; tablet?: boolean; tools?: boolean;
}

function crew(c: CrewSpec) {
  return (g: Ctx, f: F) => {
    const P = walkPose(f), y0 = P.bob, b = c.build ?? 1, hh = (c.height ?? 1);
    g.save(); g.translate(55, 182); g.scale(1, hh); g.translate(-55, -182);
    const hip: Pt = [54, 104 + y0];
    arm(g, [46 - b * 2, 54 + y0], P.armB, 50, 9 * b, { c: c.coat, sh: c.coatSh }, c.skinSh, true);
    leg(g, [hip[0] - 4, hip[1]], P.back.swing, P.back.lift, 76, 11 * b, { c: c.pants, sh: c.pantsSh }, { c: c.shoe, sh: c.shoe }, true);
    leg(g, [hip[0] + 3, hip[1]], P.front.swing, P.front.lift, 76, 12 * b, { c: c.pants, sh: c.pantsSh, lt: c.coatLt }, { c: c.shoe, sh: c.shoe }, false);
    const w = 16 * b, sway = Math.sin(f.ph * Math.PI * 2) * P.amp * 2;
    const coatPath = c.long
      ? smooth([[54 - w, 50 + y0], [54 + w, 48 + y0], [56 + w + 2, 100 + y0], [60 + w + sway, 146 + y0], [48 - w + sway, 148 + y0], [50 - w, 100 + y0]], true, 0.35)
      : smooth([[54 - w, 50 + y0], [54 + w, 48 + y0], [56 + w, 80 + y0], [56 + w, 110 + y0], [52 - w, 112 + y0], [50 - w, 80 + y0]], true, 0.35);
    cel(g, coatPath, { base: c.coat, shade: c.coatSh, light: c.coatLt }, [5, 2], [-2, -1]);
    // uniform trim: a lavender seam and collar tabs
    brush(g, [[60, 50 + y0], [61, 108 + y0]], 1.6, 1.6, c.trim);
    fill(g, poly([[52, 46 + y0], [60, 50 + y0], [54, 56 + y0]]), c.trim);
    if (c.apron) { cel(g, poly([[50, 66 + y0], [68, 64 + y0], [70, 130 + y0], [50, 132 + y0]]), { base: c.apron, shade: c.coatSh }, [3, 0]); line(g, [[50, 66 + y0], [64, 50 + y0]], 1, c.apron); }
    if (c.tools) { fill(g, poly([[44, 100 + y0], [70, 98 + y0], [70, 105 + y0], [44, 107 + y0]]), '#3a2c2e'); for (const x of [48, 58, 64]) fill(g, poly([[x, 104 + y0], [x + 4, 104 + y0], [x + 4, 114 + y0], [x, 114 + y0]]), '#5a4a50'); }
    const hand = arm(g, [64 + b * 2, 56 + y0], c.tablet ? rad(-40) : P.armF, 50, 9 * b, { c: c.coat, sh: c.coatSh }, c.skin, false, c.tablet ? 1.4 : 0.35);
    if (c.tablet) { cel(g, poly([[hand[0] - 2, hand[1] - 12], [hand[0] + 8, hand[1] - 10], [hand[0] + 6, hand[1] + 4], [hand[0] - 4, hand[1] + 2]]), { base: '#1e3090', light: '#3fe0d0' }, [0, 0], [-1, -1]); glow(g, hand[0] + 2, hand[1] - 4, 10, '#3fe0d0', 0.3); }
    // head
    brush(g, [[57, 46 + y0], [58, 38 + y0]], 6.5 * b, 6 * b, c.skinSh);
    if (c.hairStyle === 'frog') {
      cel(g, smooth([[48, 22 + y0], [60, 14 + y0], [72, 18 + y0], [74, 30 + y0], [66, 40 + y0], [52, 40 + y0], [46, 32 + y0]], true, 0.5), { base: c.skin, shade: c.skinSh }, [-3, 1]);
      for (const [x, y] of [[60, 20], [70, 21]] as const) { fill(g, oval(x, y + y0, 3.2, 3), c.skin); fill(g, oval(x, y + 0.5 + y0, 2.2, f.blink ? 0.4 : 1.9), c.eye); }
      line(g, [[56, 34 + y0], [64, 35 + y0], [71, 32 + y0]], 1, '#2a3436');
      cel(g, smooth([[44, 26 + y0], [52, 10 + y0], [66, 8 + y0], [74, 16 + y0], [60, 16 + y0], [50, 30 + y0]], true, 0.45), { base: c.hair, light: c.hairLt }, [0, 0], [-1, -1]);
    } else {
      cel(g, smooth([[52, 18 + y0], [62, 13 + y0], [70, 18 + y0], [71, 30 + y0], [67, 38 + y0], [58, 40 + y0], [52, 33 + y0]], true, 0.5), { base: c.skin, shade: c.skinSh }, [-3, 0]);
      fill(g, oval(53.5, 28 + y0, 2.2, 3), c.skinSh);
      eyes(g, 62, 26 + y0, c.eye, f.blink, '#1a1224', 6, 1.4);
      line(g, [[64, 34 + y0], [67, 34 + y0]], 0.9, c.skinSh);
      if (c.beard) cel(g, smooth([[57, 32 + y0], [70, 32.5 + y0], [69, 39 + y0], [62, 44 + y0], [56, 39 + y0]], true, 0.5), { base: c.hair, light: c.hairLt }, [0, 0], [-1, -1]);
      if (c.hairStyle === 'bob') cel(g, smooth([[48, 34 + y0], [50, 16 + y0], [60, 9 + y0], [72, 14 + y0], [72, 22 + y0], [62, 18 + y0], [56, 24 + y0], [56, 36 + y0]], true, 0.5), { base: c.hair, light: c.hairLt }, [0, 0], [1, 1.2]);
      if (c.hairStyle === 'short') cel(g, smooth([[50, 24 + y0], [54, 12 + y0], [66, 10 + y0], [72, 16 + y0], [64, 16 + y0], [56, 26 + y0]], true, 0.5), { base: c.hair, light: c.hairLt }, [0, 0], [1, 1]);
      if (c.hairStyle === 'crop') cel(g, smooth([[50, 22 + y0], [56, 12 + y0], [68, 12 + y0], [70, 17 + y0], [58, 18 + y0]], true, 0.5), { base: c.hair, light: c.hairLt }, [0, 0], [1, 1]);
      if (c.hairStyle === 'braid') {
        cel(g, smooth([[50, 26 + y0], [53, 12 + y0], [66, 9 + y0], [72, 16 + y0], [62, 16 + y0], [56, 26 + y0]], true, 0.5), { base: c.hair, light: c.hairLt }, [0, 0], [1, 1]);
        for (let i = 0; i < 6; i++) cel(g, oval(48 - i * 0.5, 30 + i * 7 + y0, 3.4, 4), { base: c.hair, light: c.hairLt }, [0, 0], [-1, -1]);
      }
      if (c.hairStyle === 'bald') { fill(g, oval(62, 16 + y0, 6, 2), 'rgba(255,255,255,0.18)'); }
      if (c.glasses) { g.strokeStyle = '#2a2438'; g.lineWidth = 0.9; for (const x of [62, 68]) { g.beginPath(); g.arc(x, 26 + y0, 2.6, 0, Math.PI * 2); g.stroke(); } }
      if (c.goggles) { brush(g, [[52, 16 + y0], [70, 14 + y0]], 3, 3, '#3a2c2e'); for (const x of [60, 67]) { fill(g, oval(x, 14 + y0, 3, 2.6), '#ffc46a'); fill(g, oval(x - 0.6, 13.4 + y0, 1, 0.8), '#ffe8c0'); } }
      if (c.visor) { brush(g, [[56, 25 + y0], [73, 25 + y0]], 4, 4, c.visor); glow(g, 66, 25 + y0, 10, c.visor, 0.35); }
    }
    g.restore();
  };
}

const SPECS: Partial<Record<WalkerId, CrewSpec>> = {
  ilse: { skin: '#e8d2c4', skinSh: '#b09aa8', hair: '#d6d4e6', hairLt: '#ffffff', eye: '#3f4386', coat: '#1c1f58', coatSh: '#0e155e', coatLt: '#3f4386', trim: '#caa9f3', pants: '#16184a', pantsSh: '#0b0e33', shoe: '#0b0a1a', hairStyle: 'bob', long: true },
  bram: { skin: '#6e4a3e', skinSh: '#48303a', hair: '#1a1424', hairLt: '#3a3150', eye: '#2a1a1a', coat: '#a8502e', coatSh: '#5e2a2e', coatLt: '#ff8a5a', trim: '#ffc46a', pants: '#5e2a2e', pantsSh: '#3a1c24', shoe: '#1a1214', hairStyle: 'crop', beard: true, goggles: true, tools: true, build: 1.18, height: 1.05 },
  tamsin: { skin: '#c8a088', skinSh: '#8e6a72', hair: '#3a2470', hairLt: '#7e52b4', eye: '#2a1a3a', coat: '#5a3a9a', coatSh: '#2a1a5a', coatLt: '#9a64c4', trim: '#ffe8c0', pants: '#1e1c3c', pantsSh: '#14122a', shoe: '#14122a', hairStyle: 'braid', glasses: true, tablet: true, long: true },
  dov: { skin: '#d6a88e', skinSh: '#9a6e72', hair: '#5a3a3a', hairLt: '#8a5a50', eye: '#2a1a1a', coat: '#2c2a52', coatSh: '#1e1c3c', coatLt: '#55538a', trim: '#ffc46a', pants: '#1e1c3c', pantsSh: '#14122a', shoe: '#14122a', hairStyle: 'bald', beard: true, apron: '#e6ddff', build: 1.3, height: 0.96 },
  nim: { skin: '#8ea488', skinSh: '#5c7266', hair: '#5aa070', hairLt: '#a8f0a0', eye: '#e0b040', coat: '#1e5a48', coatSh: '#12403a', coatLt: '#2e7a5a', trim: '#d6caa0', pants: '#12403a', pantsSh: '#0c2a2a', shoe: '#0c2a2a', hairStyle: 'frog', apron: '#cbb98e', height: 0.86, build: 0.95 },
  pell: { skin: '#b48a7a', skinSh: '#7a5a66', hair: '#ff5fb4', hairLt: '#ff9ad8', eye: '#ff5fb4', coat: '#14122a', coatSh: '#020310', coatLt: '#2c2a52', trim: '#ff5fb4', pants: '#14122a', pantsSh: '#020310', shoe: '#020310', hairStyle: 'crop', visor: '#ff5fb4', build: 1.08 },
};

const CREW = Object.fromEntries(Object.entries(SPECS).map(([k, v]) => [k, crew(v!)]));
const DRAW: Record<WalkerId, (g: Ctx, f: F) => void> = { varga, halloran, quill, oru, lumen, kite, ...CREW } as Record<WalkerId, (g: Ctx, f: F) => void>;

export const WALKER_INFO: Record<WalkerId, { name: string; role: string; accent: string; floats?: boolean }> = {
  varga: { name: 'Director Ines Varga', role: 'The Concord', accent: '#5ee8f0' },
  halloran: { name: 'Admiral Halloran', role: 'Vanta', accent: '#ff5fb4' },
  quill: { name: 'Chairman Quill', role: 'Halcyon Extraction', accent: '#ffc46a' },
  oru: { name: 'Oru', role: 'The Mirrow', accent: '#a8f0a0' },
  lumen: { name: 'Lumen-of-Many', role: 'The Drift', accent: '#caa9f3', floats: true },
  kite: { name: 'KITE', role: 'Lattice caretaker', accent: '#3fe0d0', floats: true },
  ilse: { name: 'Ilse Marr', role: 'Navigator', accent: '#caa9f3' },
  bram: { name: 'Bram Okonkwo', role: 'Chief engineer', accent: '#ffc46a' },
  tamsin: { name: 'Tamsin Reyes', role: 'Archivist', accent: '#9a64c4' },
  dov: { name: 'Dov', role: 'Quartermaster', accent: '#ffe8c0' },
  nim: { name: 'Nim', role: 'Gardener', accent: '#a8f0a0' },
  pell: { name: 'Pell', role: 'Deck security', accent: '#ff5fb4' },
};

const PAL: Partial<Record<WalkerId, string[]>> = {
  varga: Object.values(VC), halloran: Object.values(HC), quill: Object.values(QC), oru: Object.values(OC),
  ...Object.fromEntries(Object.entries(SPECS).map(([k, v]) => [k, Object.values(v!).filter((x): x is string => typeof x === 'string' && x.startsWith('#'))])),
};
const DEPTH = ['#0e155e', '#0a0f40', '#161a4e', '#22225a', '#2e2a66', '#3a3470', '#4a3e6e', '#5a4a72'];

export type WalkFrame = { kind: 'walk'; i: number } | { kind: 'idle'; i: number; blink: boolean };
const cache = new Map<string, HTMLCanvasElement>();

/** One frame of a character, pixelated (WALKER_W x WALKER_H, feet at the bottom centre). */
export function walker(who: WalkerId, fr: WalkFrame): HTMLCanvasElement {
  const key = `${who}|${fr.kind}|${fr.i}|${fr.kind === 'idle' && fr.blink ? 1 : 0}`;
  let cv = cache.get(key);
  if (cv) return cv;
  cv = canvas(WALKER_W, WALKER_H);
  const g = ctx2d(cv);
  const f: F = fr.kind === 'walk' ? { ph: fr.i / 8, moving: true, blink: false, breath: 0 } : { ph: fr.i / 2, moving: false, blink: fr.blink, breath: fr.i ? 1 : 0 };
  const info = WALKER_INFO[who];
  g.save(); g.translate(0, WALKER_H - 4 - FOOT[1]);
  DRAW[who](g, f);
  if (!info.floats && who !== 'oru') {
    // form light: warm from the upper left, cool and dark toward the floor
    g.globalCompositeOperation = 'source-atop';
    const lg = g.createLinearGradient(30, 0, 90, 180);
    lg.addColorStop(0, 'rgba(255,236,226,0.12)'); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(14,21,94,0.4)');
    g.fillStyle = lg; g.fillRect(0, -20, WALKER_W, WALKER_H + 20);
  }
  g.restore();
  pixelate(cv, {
    pal: info.floats ? undefined : [...(PAL[who] ?? []), ...DEPTH, ...MASTER],
    cut: info.floats ? 0.18 : 0.5,
    alphaSteps: info.floats ? 4 : 0,
    outline: info.floats ? null : '#07051a',
    outlineMix: 0.85,
    rim: { c: info.accent, dx: 1, dy: 0, k: 0.35, w: 1 },
  });
  cache.set(key, cv);
  return cv;
}

/** Pick the frame for a character at time t, walking or standing. */
export function frameAt(t: number, moving: boolean, seed = 0): WalkFrame {
  if (moving) return { kind: 'walk', i: Math.floor(t * 9) % 8 };
  const blink = ((t + seed * 1.7) % 4.2) < 0.14;
  return { kind: 'idle', i: Math.floor(t * 0.8 + seed) % 2, blink };
}

/** Warm every frame up front (avoids hitches on first sight). */
export function warmWalkers(ids: WalkerId[]) {
  for (const id of ids) { for (let i = 0; i < 8; i++) walker(id, { kind: 'walk', i }); for (let i = 0; i < 2; i++) walker(id, { kind: 'idle', i, blink: false }); walker(id, { kind: 'idle', i: 0, blink: true }); }
}
