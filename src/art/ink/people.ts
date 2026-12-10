import { canvas, ctx2d, mix, type Ctx } from '../../engine/paint';
/** Anyone with a face: the cast of the story, by speaker id. */
type Speaker = string;

/**
 * The delegates and the ship's crew wear the existing designs: each speaker
 * is drawn as one of the illustrated portraits or walking sprites.
 */
export const ALIAS: Record<string, string> = {
  juno: 'quill', mimi: 'varga', nix: 'ilse', vera: 'tamsin', luna: 'halloran',
  ely: 'kite', motherboard: 'kite', kettle: 'bram', barber: 'dov', goose: 'pell', vess: 'lumen',
  librarian: 'shroom', planetglad: 'planet',
};
const real = (who: Speaker) => ALIAS[who] ?? who;
import { sheet, sheetNow } from '../../world/assets';
import { brush, cel, fill, glow, line, moved, oval, pixelate, poly, rand, smooth, within, type Pt } from './ink';

/**
 * THE CAST, drawn from the character references:
 *  - Varga    ← the tired noir figure: slicked hair falling loose, heavy-lidded
 *               eyes, cigarette, overcoat worn over the shoulders.
 *  - Halloran ← the masked wastelander: yellow helmet with two round screen
 *               eyes and horn spikes, ear cans, headset mic, tattered scarf,
 *               spiked box pauldron, bandaged arm, hand on hip.
 *  - Quill    ← the white-haired mercenary: topknot, fur collar,
 *               bolted orange pauldrons, chain pendant, sword over the shoulder.
 *  - Oru      ← the antlered druid: embroidered hood, charms on the antlers,
 *               fringed capelet, rune stole, crystal staff, a wisp in one hand,
 *               black fur below (an elder of the amphibious Mirrow).
 *  - Lumen    ← the moon jellies of the palette card.
 *  - KITE and the Sela complete the set.
 *
 * Each is a bust in a 200 x 260 unit box, drawn as organic vector shapes with
 * cel shading, then pixelated at any scale with hue-shifted outlines and a
 * cool rim light from the room's bioluminescence.
 */

export type Mood = 'neutral' | 'stern' | 'warm' | 'grave' | 'alarm';
export interface Pose { mood?: Mood; talk?: boolean; blink?: boolean }

export const DW = 200, DH = 260;

interface Expr { brow: number; lid: number; smile: number; open: number; wide: number }
const EXPR: Record<Mood, Expr> = {
  neutral: { brow: 0, lid: 0.32, smile: 0, open: 0, wide: 0 },
  stern: { brow: -1, lid: 0.45, smile: -0.35, open: 0, wide: 0 },
  warm: { brow: 0.35, lid: 0.3, smile: 0.6, open: 0, wide: 0 },
  grave: { brow: 0.7, lid: 0.55, smile: -0.55, open: 0, wide: 0 },
  alarm: { brow: 1, lid: 0, smile: -0.2, open: 0.5, wide: 1 },
};

export const MOOD_DEFAULT: Record<string, Mood> = { varga: 'neutral', oru: 'warm', halloran: 'stern', quill: 'warm', lumen: 'neutral', kite: 'neutral', sela: 'grave', ilse: 'warm', tamsin: 'neutral' };

export function moodOf(who: Speaker, text = ''): Mood {
  if (/(fire|broke apart|burns|gone|dying|seeds|blind|died|lost|nobody said)/i.test(text)) return 'grave';
  if (/!/.test(text)) return 'alarm';
  if (/(welcome|thank|good|singing|not forget|kind)/i.test(text)) return 'warm';
  return MOOD_DEFAULT[real(who)] ?? 'neutral';
}

// --- shared drawing helpers --------------------------------------------------

/** An almond eye. lid: 0 open … 1 closed. look: iris offset. */
function eye(g: Ctx, cx: number, cy: number, w: number, h: number, o: { iris: string; irisHi?: string; lid: number; skin: string; lash: string; white?: string; flip?: boolean; tilt?: number; pupil?: string; bags?: string; r?: number }) {
  const f = o.flip ? -1 : 1, t = o.tilt ?? 0;
  const pts: Pt[] = [[cx - w * f, cy + t], [cx - w * 0.3 * f, cy - h], [cx + w * 0.55 * f, cy - h * 0.85 - t], [cx + w * f, cy - t * 0.5], [cx + w * 0.2 * f, cy + h * 0.55], [cx - w * 0.5 * f, cy + h * 0.45]];
  const shape = smooth(pts, true, 0.6);
  fill(g, shape, o.white ?? '#e4dcec');
  within(g, shape, () => {
    const r = o.r ?? h * 1.05;
    fill(g, oval(cx + w * 0.05 * f, cy - h * 0.05, r, r), o.iris);
    fill(g, oval(cx + w * 0.05 * f, cy - h * 0.05, r * 0.45, r * 0.5), o.pupil ?? '#120c1c');
    g.fillStyle = o.irisHi ?? '#ffffff';
    g.fillRect(cx - r * 0.45 + w * 0.05 * f, cy - h * 0.55, r * 0.42, r * 0.42);
    // the lid's shadow on the eyeball
    fill(g, oval(cx, cy - h * 1.35, w * 1.4, h * 0.75), 'rgba(40,20,60,0.45)');
    // lid
    if (o.lid > 0) { g.fillStyle = o.skin; g.fillRect(cx - w * 1.2, cy - h * 1.3, w * 2.4, h * 2.3 * o.lid); }
  });
  // upper lash line (thick, tapering out)
  const ly = cy - h + h * 2 * Math.min(1, o.lid) * 0.9;
  brush(g, [[cx - w * 1.05 * f, cy + t + (ly - cy + h) * 0.3], [cx - w * 0.2 * f, ly - h * 0.05], [cx + w * 0.7 * f, ly + h * 0.1 - t], [cx + w * 1.15 * f, cy - t * 0.5 + h * 0.15]], h * 0.35, h * 0.55, o.lash);
  if (o.bags) line(g, [[cx - w * 0.6 * f, cy + h * 0.95], [cx + w * 0.2 * f, cy + h * 1.15], [cx + w * 0.8 * f, cy + h * 0.7]], h * 0.18, o.bags);
}

function brow(g: Ctx, cx: number, cy: number, w: number, e: number, c: string, flip = false, thick = 3) {
  const f = flip ? -1 : 1;
  // e < 0 → inner end down (frown); e > 0 → inner end up (worry/surprise)
  const inner: Pt = [cx - w * f, cy - e * 3.2], outer: Pt = [cx + w * f, cy + (e > 0 ? -e * 1.2 : 1.2)];
  brush(g, [inner, [cx, cy - 1.8 - Math.max(0, e) * 1.4], outer], thick, thick * 0.4, c);
}

function mouth(g: Ctx, cx: number, cy: number, w: number, e: Expr, talk: boolean, c: { line: string; inside: string; lip?: string }) {
  const open = Math.max(e.open, talk ? 0.55 : 0);
  const s = e.smile;
  if (open > 0.05) {
    const h = 2 + open * 4.5;
    const shape = smooth([[cx - w, cy - s * 1.5], [cx, cy - 1 + s], [cx + w, cy - s * 1.5], [cx + w * 0.4, cy + h], [cx - w * 0.4, cy + h]], true, 0.5);
    fill(g, shape, c.inside);
    within(g, shape, () => { g.fillStyle = '#d8cce0'; g.fillRect(cx - w, cy - 3, w * 2, 2.2); });
    if (c.lip) line(g, [[cx - w * 0.4, cy + h + 1.4], [cx + w * 0.4, cy + h + 1.4]], 1.2, c.lip);
  } else {
    line(g, [[cx - w, cy - s * 2.2], [cx - w * 0.3, cy + s * 0.6], [cx + w * 0.4, cy + s * 0.4], [cx + w, cy - s * 2]], 1.6, c.line);
    if (c.lip) line(g, [[cx - w * 0.35, cy + 2.6], [cx + w * 0.35, cy + 2.6]], 1.4, c.lip);
  }
}

// --- VARGA: Director of the Concord --------------------------------------------

const VC = {
  coat: '#25213c', coatSh: '#161329', coatDp: '#0c0a19', coatLt: '#3b3558', coatRim: '#4c4a78',
  suit: '#1b1a2e', suitLt: '#2e2b48', shirt: '#d4d0e6', shirtSh: '#8f8ab4', tie: '#121020', tieLt: '#2a2644',
  skin: '#e2cdb8', skinSh: '#ab93a0', skinDp: '#755f80', skinLt: '#f3e6d8', blush: '#c99c9e',
  hair: '#17131f', hairLt: '#3a3150', hairHi: '#5d5478', eye: '#7d9ccc', lash: '#1e1424',
  cig: '#ece6ee', ember: '#ff8a5a', emberHi: '#ffd2a0', ash: '#8a8496', pin: '#5ee8f0',
};

function varga(g: Ctx, p: Pose) {
  const e = EXPR[p.mood ?? 'neutral'];
  const C = VC;
  // Overcoat over the shoulders: square, heavy shoulders, long drape, sleeves hanging empty.
  const coat = smooth([[78, 100], [50, 106], [30, 116], [24, 132], [22, 180], [12, 262], [188, 262], [178, 180], [176, 132], [170, 116], [150, 106], [122, 100], [100, 116]], true, 0.3);
  cel(g, coat, { base: C.coat, shade: C.coatSh, deep: C.coatDp, light: C.coatLt }, [-10, -6], [3, 2]);
  // the empty sleeves: long folds hanging from the shoulder seams
  for (const f of [1, -1]) {
    const sl = smooth([[100 - 66 * f, 120], [100 - 52 * f, 126], [100 - 54 * f, 262], [100 - 74 * f, 262], [100 - 74 * f, 140]], true, 0.3);
    cel(g, sl, { base: f > 0 ? C.coatLt : C.coat, shade: C.coatSh }, [-5 * f, -3]);
    line(g, [[100 - 62 * f, 136], [100 - 64 * f, 200], [100 - 62 * f, 258]], 1.4, C.coatDp);
    line(g, [[100 - 70 * f, 150], [100 - 71 * f, 230]], 1, C.coatSh);
  }
  line(g, [[34, 118], [52, 110]], 1, C.coatRim);
  // Suit under the coat
  const suit = smooth([[78, 104], [124, 104], [138, 262], [62, 262]], true, 0.2);
  cel(g, suit, { base: C.suit, shade: C.coatDp, light: C.suitLt }, [-6, -4]);
  // Shirt and tie
  const shirt = poly([[86, 100], [114, 100], [108, 150], [100, 158], [92, 150]]);
  cel(g, shirt, { base: C.shirt, shade: C.shirtSh }, [-3, -3]);
  const tie = smooth([[96, 110], [104, 110], [108, 168], [100, 184], [92, 168]], true, 0.3);
  cel(g, tie, { base: C.tie, light: C.tieLt }, [-2, -2], [1.4, 0]);
  fill(g, poly([[95, 104], [105, 104], [104, 112], [96, 112]]), C.tieLt);
  // Jacket lapels
  for (const f of [1, -1]) {
    const lp = poly([[100 - 22 * f, 102], [100 - 12 * f, 102], [100 - 4 * f, 150], [100 - 14 * f, 196], [100 - 28 * f, 140]]);
    cel(g, lp, { base: C.suitLt, shade: C.suit }, [-3 * f, -3]);
  }
  // Coat collar, popped against the neck
  for (const f of [1, -1]) {
    const cl = smooth([[100 - 44 * f, 108], [100 - 28 * f, 90], [100 - 20 * f, 98], [100 - 26 * f, 132]], true, 0.5);
    cel(g, cl, { base: C.coatLt, shade: C.coat, light: C.coatRim }, [-4 * f, -3]);
  }
  // Concord pin
  fill(g, oval(72, 130, 2.4, 2.4), C.pin); g.fillStyle = '#ffffff'; g.fillRect(71, 129, 1.2, 1.2);
  // Neck
  const neck = poly([[88, 74], [112, 74], [114, 104], [100, 110], [86, 104]]);
  cel(g, neck, { base: C.skinSh, shade: C.skinDp }, [-4, -6]);
  // The head: long face, sharp jaw, slight tilt — tired.
  g.save();
  g.translate(100, 60); g.rotate(-0.07); g.translate(-100, -60);
  // back hair mass (slicked, behind ears)
  fill(g, smooth([[72, 62], [70, 34], [86, 16], [110, 12], [128, 22], [134, 44], [132, 66], [124, 58], [78, 58]], true, 0.5), C.hair);
  const face = smooth([[78, 44], [100, 30], [123, 40], [126, 60], [121, 80], [111, 94], [100, 98], [89, 94], [80, 82], [76, 62]], true, 0.5);
  cel(g, face, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-6, -3], [2, 1.6]);
  // ears
  for (const [x, f] of [[76, 1], [125, -1]] as const) {
    const ear = smooth([[x, 56], [x - 5 * f, 54], [x - 6 * f, 64], [x - 1 * f, 72]], true, 0.5);
    cel(g, ear, { base: f > 0 ? C.skin : C.skinSh, shade: C.skinDp }, [-2 * f, -2]);
  }
  // cheek hollows, jaw shadow, stubble
  within(g, face, () => {
    fill(g, smooth([[112, 66], [122, 62], [120, 82], [110, 90]], true, 0.5), C.skinSh);
    fill(g, smooth([[80, 70], [86, 72], [88, 86], [82, 80]], true, 0.5), 'rgba(171,147,160,0.6)');
    const r = rand(7);
    for (let i = 0; i < 70; i++) { const x = 84 + r() * 34, y = 82 + r() * 14; if (Math.hypot(x - 100, y - 84) < 16) { g.fillStyle = 'rgba(117,95,128,0.5)'; g.fillRect(x, y, 0.9, 0.9); } }
  });
  // eyes: heavy lids, bags
  const lid = p.blink ? 1 : Math.min(0.85, e.lid + 0.18 - e.wide * 0.25);
  eye(g, 90, 59, 6.5, 3.2, { iris: C.eye, lid, skin: C.skinSh, lash: C.lash, bags: C.skinSh, tilt: 0.6 });
  eye(g, 111, 58, 6.2, 3.1, { iris: C.eye, lid, skin: C.skinSh, lash: C.lash, bags: C.skinSh, flip: true, tilt: 0.6 });
  brow(g, 90, 50, 7.5, e.brow - 0.2, C.hair, false, 3.2);
  brow(g, 111, 49, 7.5, e.brow + 0.25, C.hair, true, 3.2);
  // long nose
  line(g, [[102, 58], [104, 70], [106, 76], [102, 79]], 1.4, C.skinDp);
  fill(g, oval(98, 78, 1.6, 0.9), C.skinDp);
  line(g, [[98, 60], [99, 72]], 1.2, C.skinLt);
  // mouth: thin, cigarette at the corner
  mouth(g, 101, 87, 6.5, { ...e, smile: e.smile * 0.6 - 0.1 }, !!p.talk, { line: '#6e4458', inside: '#2a1424', lip: C.blush });
  if (!p.talk) {
    line(g, [[95, 88], [78, 94]], 2.6, C.cig);
    line(g, [[95, 88.8], [80, 94.6]], 0.8, '#b8b0c8');
    fill(g, oval(77.5, 94.3, 1.8, 1.6), C.ember);
    g.fillStyle = C.emberHi; g.fillRect(76.4, 93.4, 1.2, 1.2);
  }
  // Hair: slicked back with strands that have given up.
  const cap = smooth([[74, 60], [73, 40], [82, 24], [100, 16], [120, 20], [131, 36], [132, 56], [126, 44], [114, 34], [100, 34], [86, 40], [79, 50]], true, 0.5);
  cel(g, cap, { base: C.hair, light: C.hairLt }, [-3, -3], [1.6, 2.4]);
  for (const [a, b, c2] of [[[84, 36], [92, 26], [104, 22]], [[90, 34], [102, 26], [118, 26]], [[80, 44], [86, 30], [98, 22]], [[106, 32], [118, 28], [128, 38]]] as Pt[][]) line(g, [a, b, c2], 1.1, C.hairHi);
  // loose strands over the forehead
  brush(g, [[98, 32], [94, 42], [90, 52], [92, 60]], 2.8, 0.4, C.hair);
  brush(g, [[104, 32], [101, 44], [98, 54]], 2.2, 0.4, C.hair);
  brush(g, [[110, 34], [112, 46], [116, 52]], 1.8, 0.4, C.hair);
  // sweat bead when alarmed / grave
  if (e.wide || p.mood === 'grave') { fill(g, smooth([[121, 48], [123, 53], [121, 55], [119, 53]], true, 0.6), '#c8e8ff'); }
  g.restore();
}

// --- HALLORAN: Admiral of the Vanta ------------------------------------------

const HC = {
  helm: '#e6ab2c', helmSh: '#a8662a', helmDp: '#6e3a2e', helmLt: '#ffd66a', helmHi: '#fff1b0',
  screen: '#0c1222', bezel: '#2a2438', glyph: '#3fe0b0', glyphHi: '#c8fff0',
  skin: '#8e5c4e', skinSh: '#5e3a48', skinDp: '#3c2236', skinLt: '#b67e64', lip: '#4a2634',
  hair: '#2f5cba', hairLt: '#5a8ae6', hairDp: '#1c2a6e',
  jacket: '#7c705e', jacketSh: '#4c4258', jacketDp: '#2e2840', jacketLt: '#a4987a',
  collar: '#d6d2de', collarSh: '#8e88a8', shirt: '#e8c45a', scarf: '#c8bca6', scarfSh: '#867c8a', scarfDp: '#564e66',
  wrap: '#e6e0d6', wrapSh: '#9e98b0', glove: '#d8a22e', gloveSh: '#8a5a2a', spike: '#c8c4d6', spikeSh: '#6e6a86', decal: '#ff5fb4', strap: '#3a2c2e', metal: '#9c98b0',
};

function halloran(g: Ctx, p: Pose) {
  const e = EXPR[p.mood ?? 'stern'];
  const C = HC;
  // Scarf streaming back on the wind (behind the body)
  brush(g, [[84, 104], [60, 96], [34, 86], [14, 90], [4, 80]], 18, 6, C.scarfSh);
  const tail = smooth([[60, 94], [36, 84], [16, 86], [2, 76], [10, 90], [0, 98], [20, 98], [40, 102], [62, 108]], true, 0.4);
  cel(g, tail, { base: C.scarf, shade: C.scarfSh }, [-3, -4]);
  // Hand-on-hip arm (viewer right), elbow out
  brush(g, [[140, 116], [160, 136], [174, 166]], 24, 18, C.jacketSh);
  brush(g, [[138, 114], [158, 134], [171, 164]], 20, 16, C.jacket);
  brush(g, [[174, 166], [166, 190], [152, 210]], 16, 13, C.jacketSh);
  brush(g, [[171, 166], [163, 188], [150, 208]], 13, 11, C.jacket);
  line(g, [[150, 128], [166, 150]], 1, C.jacketLt);
  const gloveR = smooth([[142, 202], [158, 204], [158, 222], [140, 220]], true, 0.5);
  cel(g, gloveR, { base: C.glove, shade: C.gloveSh }, [-3, -3]);
  // Bandaged hanging arm (viewer left)
  const armL = smooth([[50, 120], [36, 140], [30, 196], [34, 236], [48, 236], [52, 196], [62, 146]], true, 0.4);
  cel(g, armL, { base: C.wrap, shade: C.wrapSh }, [-4, -3]);
  for (let y = 150; y < 232; y += 7) line(g, [[33, y], [44, y + 3], [53, y + 1]], 0.9, C.wrapSh);
  const gloveL = smooth([[28, 226], [50, 226], [52, 252], [40, 260], [28, 252]], true, 0.4);
  cel(g, gloveL, { base: C.glove, shade: C.gloveSh, light: C.helmLt }, [-4, -3]);
  // Torso: cropped jacket over a yellow shirt
  const torso = smooth([[58, 106], [144, 106], [150, 140], [142, 262], [62, 262], [52, 150]], true, 0.3);
  cel(g, torso, { base: C.jacket, shade: C.jacketSh, deep: C.jacketDp, light: C.jacketLt }, [-9, -6], [3, 2]);
  const shirt = poly([[86, 110], [116, 110], [114, 200], [88, 200]]);
  cel(g, shirt, { base: C.shirt, shade: C.helmSh }, [-4, -3]);
  line(g, [[92, 150], [108, 152], [104, 164], [96, 160]], 1.2, C.helmDp);
  // checked collar flaps
  for (const f of [1, -1]) {
    const flap = poly([[100 - 14 * f, 104], [100 - 46 * f, 108], [100 - 40 * f, 150], [100 - 12 * f, 166]]);
    cel(g, flap, { base: C.collar, shade: C.collarSh }, [-4 * f, -3]);
    within(g, flap, () => { for (let i = -60; i < 80; i += 6) { line(g, [[100 - 50 * f + i, 100], [100 - 50 * f + i + 40, 170]], 0.6, C.collarSh); line(g, [[100 - 50 * f + i + 40, 100], [100 - 50 * f + i, 170]], 0.6, C.collarSh); } });
  }
  // belt + straps
  fill(g, poly([[58, 232], [146, 226], [146, 238], [58, 244]]), C.strap);
  fill(g, poly([[92, 228], [108, 227], [108, 241], [92, 242]]), C.metal);
  fill(g, poly([[96, 231], [104, 231], [104, 238], [96, 238]]), C.strap);
  line(g, [[140, 112], [70, 222]], 4, C.strap);
  // Box pauldron with spike (viewer left)
  const pd = smooth([[30, 106], [66, 98], [74, 132], [38, 142]], true, 0.25);
  cel(g, pd, { base: C.helm, shade: C.helmSh, deep: C.helmDp, light: C.helmLt }, [-6, -5], [2, 2]);
  fill(g, poly([[44, 116], [52, 114], [53, 132], [45, 133]]), C.decal);
  const sp = poly([[46, 104], [52, 74], [58, 102]]);
  cel(g, sp, { base: C.spike, shade: C.spikeSh }, [-3, 0]);
  for (const [x, y] of [[36, 112], [66, 106], [42, 136], [70, 128]]) { fill(g, oval(x, y, 1.6, 1.6), C.helmDp); g.fillStyle = C.helmHi; g.fillRect(x - 1, y - 1, 1, 1); }
  // spiked arm band (viewer right)
  fill(g, poly([[160, 150], [178, 146], [180, 156], [162, 160]]), C.strap);
  cel(g, poly([[176, 146], [186, 140], [180, 152]]), { base: C.spike, shade: C.spikeSh }, [-2, 0]);
  // Choker + neck
  const neck = poly([[88, 80], [112, 80], [114, 106], [86, 106]]);
  cel(g, neck, { base: C.skinSh, shade: C.skinDp }, [-4, -5]);
  fill(g, poly([[86, 94], [114, 94], [114, 102], [86, 102]]), C.strap);
  fill(g, oval(100, 98, 3, 3), C.metal);
  // Lower face (below the screens)
  const jaw = smooth([[78, 58], [122, 58], [121, 78], [111, 92], [100, 95], [89, 92], [79, 78]], true, 0.5);
  cel(g, jaw, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-5, -3]);
  mouth(g, 100, 84, 6, { ...e, smile: e.smile * 0.8 }, !!p.talk, { line: C.lip, inside: '#1c0c18', lip: C.skinLt });
  line(g, [[110, 74], [114, 86]], 1, C.skinDp); // scar
  // blue hair tufts escaping the helmet
  for (const [pts, w] of [[[[74, 52], [68, 66], [70, 78]], 6], [[[78, 56], [76, 70], [80, 76]], 4], [[[126, 52], [132, 66], [128, 78]], 6], [[[122, 58], [124, 70]], 3]] as [Pt[], number][]) brush(g, pts, w, 0.6, C.hair);
  line(g, [[70, 60], [70, 72]], 0.9, C.hairLt);
  line(g, [[130, 60], [130, 72]], 0.9, C.hairDp);
  // Helmet dome, spikes, ear cans
  for (const f of [1, -1]) {
    const horn = poly([[100 - 14 * f, 22], [100 - 22 * f, -4], [100 - 8 * f, 18]]);
    cel(g, horn, { base: C.helm, shade: C.helmSh, light: C.helmHi }, [-2 * f, 0], [1 * f, 1]);
  }
  for (const [x, f] of [[56, 1], [144, -1]] as const) {
    const can = smooth([[x - 14 * f, 24], [x + 4 * f, 18], [x + 12 * f, 34], [x + 8 * f, 56], [x - 12 * f, 54], [x - 18 * f, 38]], true, 0.5);
    cel(g, can, { base: C.helm, shade: C.helmSh, deep: C.helmDp, light: C.helmLt }, [-5, -5]);
    fill(g, oval(x - 8 * f, 38, 6, 11, 0.2 * f), C.helmDp);
    fill(g, oval(x - 8 * f, 38, 3.5, 8, 0.2 * f), C.screen);
  }
  const dome = smooth([[66, 54], [68, 30], [84, 14], [100, 10], [116, 14], [132, 30], [134, 54], [100, 60]], true, 0.5);
  cel(g, dome, { base: C.helm, shade: C.helmSh, deep: C.helmDp, light: C.helmLt }, [-8, -6], [2.4, 2.4]);
  line(g, [[78, 22], [90, 14], [104, 12]], 1.4, C.helmHi);
  fill(g, poly([[94, 12], [106, 12], [106, 34], [94, 34]]), C.helmSh);
  line(g, [[96, 14], [96, 32]], 1, C.helmLt);
  fill(g, poly([[108, 22], [122, 24], [121, 30], [108, 28]]), C.helmDp); // stencil "ICC" plate
  for (let i = 0; i < 3; i++) { g.fillStyle = C.helmLt; g.fillRect(110 + i * 4, 25, 2, 2.4); }
  // Twin round screen-eyes
  for (const [x, f] of [[86, 1], [114, -1]] as const) {
    fill(g, oval(x, 48, 15, 13), C.helmSh);
    fill(g, oval(x, 48, 13, 11.5), C.bezel);
    const scr = oval(x, 48.5, 11, 9.5);
    fill(g, scr, C.screen);
    within(g, scr, () => {
      g.fillStyle = 'rgba(63,224,176,0.08)'; for (let y = 38; y < 60; y += 2) g.fillRect(x - 12, y, 24, 1);
      fill(g, oval(x - 4 * f, 43, 6, 3), 'rgba(255,255,255,0.08)');
    });
    glyph(g, x, 48.5, f, p, C);
  }
  // headset mic
  line(g, [[136, 50], [132, 72], [118, 84], [110, 86]], 1.6, '#2a2438');
  fill(g, oval(108, 86, 3, 2.4), '#2a2438'); fill(g, oval(108, 86, 1.6, 1.2), C.decal);
}

function glyph(g: Ctx, x: number, y: number, f: number, p: Pose, C: typeof HC) {
  const m = p.mood ?? 'stern';
  g.save();
  g.strokeStyle = C.glyph; g.fillStyle = C.glyph; g.lineWidth = 2; g.lineCap = 'square';
  const L = (pts: Pt[]) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(x + a, y + b) : g.moveTo(x + a, y + b))); g.stroke(); };
  if (p.blink) L([[-6, 0], [6, 0]]);
  else if (p.talk && f < 0) { for (let i = -2; i <= 2; i++) { const h = [3, 6, 8, 5, 2][i + 2]; g.fillRect(x + i * 3.2 - 1, y - h / 2, 2, h); } }
  else if (m === 'stern') L(f > 0 ? [[-6, -4], [5, 1]] : [[6, -4], [-5, 1]]);
  else if (m === 'warm') L([[-5, 2], [0, -3], [5, 2]]);
  else if (m === 'grave') { L([[-6, -1], [6, 2]].map(([a, b]) => [a * f, b] as Pt)); g.fillRect(x - 1, y + 4, 2, 2); }
  else if (m === 'alarm') { g.fillRect(x - 1.2, y - 6, 2.4, 7); g.fillRect(x - 1.2, y + 3, 2.4, 2.4); }
  else if (f > 0) { g.beginPath(); g.ellipse(x, y - 2, 2.6, 4, 0, 0, 7); g.fill(); g.fillRect(x - 4, y + 3, 8, 1.4); g.fillRect(x - 0.7, y + 3, 1.4, 3); }
  else { for (let i = -1; i <= 1; i++) g.fillRect(x + i * 3.6 - 1, y + 2 - Math.abs(i) * 2, 2, 2); }
  g.fillStyle = C.glyphHi; g.fillRect(x - 1, y - 1, 1, 1);
  g.restore();
}

// --- QUILL: Chairman of Halcyon -----------------------------------------------

const QC = {
  hair: '#ebe6f2', hairSh: '#aba4cc', hairDp: '#6c6896', hairTip: '#45405e', hairTipLt: '#6e6a8a',
  ear: '#ebe6f2', earIn: '#f39a86', earInSh: '#b0607a',
  skin: '#f1ddd2', skinSh: '#bc9eae', skinDp: '#866a8c', skinLt: '#fff2ea', mark: '#6e3e66', lip: '#c07890',
  iris: '#e8a83a', irisHi: '#fff2c0', lash: '#2e2234',
  fur: '#ebdfc8', furSh: '#ab97a4', furDp: '#6e5e78', furLt: '#fff6e8',
  pad: '#e2622c', padSh: '#9c3a32', padDp: '#5e2434', padLt: '#ff9e60', bolt: '#a8a4bc', boltSh: '#5a5670',
  top: '#3a2836', topSh: '#22182a', chain: '#c8c0d0', chainSh: '#6e6880', bone: '#ece4d4',
  wrap: '#ece4d8', wrapSh: '#a8a0b8', hilt: '#6a4a3a', hiltLt: '#9a6e52', guard: '#a8a4bc', belt: '#4e3a34',
};

function quill(g: Ctx, p: Pose) {
  const e = EXPR[p.mood ?? 'warm'];
  const C = QC;
  // Sword over the shoulder (behind everything)
  line(g, [[150, 118], [188, 30]], 7, C.hilt);
  for (let i = 0; i < 6; i++) { const t = i / 6; line(g, [[152 + 34 * t, 108 - 80 * t], [158 + 34 * t, 112 - 80 * t]], 1.4, C.hiltLt); }
  fill(g, poly([[140, 124], [162, 112], [164, 118], [144, 130]]), C.guard);
  // Topknot ponytail (behind the head), dark tip
  const tail = smooth([[96, 18], [92, 2], [100, -4], [118, 0], [128, 12], [120, 6], [110, 6], [104, 20]], true, 0.5);
  cel(g, tail, { base: C.hair, shade: C.hairSh }, [-3, -2]);
  within(g, tail, () => { fill(g, oval(118, 4, 14, 10), C.hairTip); line(g, [[106, 2], [124, 6]], 1, C.hairTipLt); });
  // back hair falling behind the shoulders
  fill(g, smooth([[72, 40], [64, 76], [70, 104], [84, 100], [86, 66]], true, 0.5), C.hairSh);
  fill(g, smooth([[128, 40], [136, 76], [130, 104], [116, 100], [114, 66]], true, 0.5), C.hairDp);
  // Arms hanging, bandaged forearms
  for (const f of [1, -1]) {
    const arm = smooth([[100 - 54 * f, 124], [100 - 66 * f, 150], [100 - 70 * f, 210], [100 - 64 * f, 262], [100 - 50 * f, 262], [100 - 52 * f, 200], [100 - 44 * f, 140]], true, 0.4);
    cel(g, arm, { base: C.skin, shade: C.skinSh, deep: C.skinDp }, [-5 * f, -3]);
    const wr = smooth([[100 - 70 * f, 196], [100 - 52 * f, 194], [100 - 50 * f, 244], [100 - 66 * f, 246]], true, 0.4);
    cel(g, wr, { base: C.wrap, shade: C.wrapSh }, [-3 * f, -2]);
    for (let y = 200; y < 244; y += 6) line(g, [[100 - 69 * f, y + 3], [100 - 51 * f, y]], 0.8, C.wrapSh);
  }
  // Torso: dark crop top, bare midriff, belt
  const body = smooth([[64, 112], [136, 112], [142, 170], [134, 262], [66, 262], [58, 170]], true, 0.35);
  cel(g, body, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-8, -5]);
  line(g, [[100, 196], [100, 228]], 1, C.skinSh);
  fill(g, oval(100, 232, 1.3, 2), C.skinDp);
  const top = smooth([[64, 120], [136, 120], [140, 186], [118, 196], [100, 190], [82, 196], [60, 186]], true, 0.4);
  cel(g, top, { base: C.top, shade: C.topSh, light: '#54405a' }, [-6, -5]);
  fill(g, poly([[56, 246], [144, 240], [146, 254], [56, 260]]), C.belt);
  fill(g, poly([[90, 242], [106, 241], [106, 256], [90, 257]]), C.bolt);
  // Fur collar: a heavy, ragged mantle around the shoulders and neck
  const furPts: Pt[] = [[30, 128], [38, 108], [56, 96], [78, 90], [100, 88], [122, 90], [144, 96], [162, 108], [170, 128]];
  const fr = rand(31);
  for (let x = 166; x >= 34; x -= 7) { const d = Math.abs(x - 100) / 66; furPts.push([x + 3, 136 - d * 6 + fr() * 3], [x - 1, 144 - d * 10 + fr() * 6]); }
  const fur = smooth(furPts, true, 0.3);
  cel(g, fur, { base: C.fur, shade: C.furSh, deep: C.furDp, light: C.furLt }, [-7, -7], [2, 2]);
  within(g, fur, () => { const r = rand(5); for (let i = 0; i < 70; i++) { const x = 34 + r() * 132, y = 92 + r() * 46; brush(g, [[x, y], [x + 1.5, y + 5], [x + 0.5, y + 10]], 2.2, 0.3, r() > 0.45 ? C.furSh : C.furLt); } });
  // the neck rises out of the fur
  // Bolted pauldrons
  for (const f of [1, -1]) {
    const pd = smooth([[100 - 34 * f, 118], [100 - 64 * f, 112], [100 - 78 * f, 132], [100 - 72 * f, 162], [100 - 44 * f, 158], [100 - 32 * f, 136]], true, 0.35);
    cel(g, pd, { base: C.pad, shade: C.padSh, deep: C.padDp, light: C.padLt }, [-6 * f, -6], [2 * f, 2]);
    for (const [bx, by] of [[100 - 60 * f, 126], [100 - 66 * f, 150]]) {
      cel(g, oval(bx, by, 5, 5), { base: C.bolt, shade: C.boltSh, light: '#ffffff' }, [-1.5, -1.5], [0.7, 0.7]);
      fill(g, oval(bx, by, 2, 2), C.boltSh);
    }
    within(g, pd, () => { const r = rand(9 + f); for (let i = 0; i < 8; i++) { const x = 100 - (40 + r() * 34) * f, y = 120 + r() * 38; line(g, [[x, y], [x + 4, y + 1]], 0.7, C.padLt); } });
  }
  // Chain with a little skull
  line(g, [[80, 114], [92, 140], [100, 150], [108, 140], [120, 114]], 2, C.chainSh);
  for (let t = 0; t <= 1; t += 0.08) { const x = 80 + 40 * t, y = 114 + Math.sin(t * Math.PI) * 34; fill(g, oval(x, y, 1.6, 1.2), C.chain); }
  const skull = smooth([[95, 150], [105, 150], [106, 158], [102, 164], [98, 164], [94, 158]], true, 0.5);
  cel(g, skull, { base: C.bone, shade: C.wrapSh }, [-2, -2]);
  fill(g, oval(98, 156, 1.3, 1.5), C.topSh); fill(g, oval(102, 156, 1.3, 1.5), C.topSh);
  // Neck
  const neck = poly([[90, 78], [110, 78], [112, 104], [88, 104]]);
  cel(g, neck, { base: C.skinSh, shade: C.skinDp }, [-4, -6]);
  // Face: sharp chin, a touch of a pout
  const face = smooth([[78, 46], [100, 30], [122, 46], [122, 66], [114, 84], [100, 94], [86, 84], [78, 66]], true, 0.5);
  cel(g, face, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-6, -4], [2, 1.5]);
  const lid = p.blink ? 1 : e.lid - e.wide * 0.3;
  eye(g, 90, 62, 6, 3.4, { iris: C.iris, irisHi: C.irisHi, lid, skin: C.skinSh, lash: C.lash, tilt: -0.8 });
  eye(g, 110, 62, 6, 3.4, { iris: C.iris, irisHi: C.irisHi, lid, skin: C.skinSh, lash: C.lash, flip: true, tilt: -0.8 });
  brow(g, 90, 52, 6, e.brow, C.hairSh, false, 1.8);
  brow(g, 110, 52, 6, e.brow, C.hairSh, true, 1.8);
  // face markings (under the right eye) and a nick on the cheek
  line(g, [[86, 70], [87, 78]], 1.2, C.mark); line(g, [[90, 70], [90.6, 76]], 1.2, C.mark);
  line(g, [[114, 72], [118, 70]], 0.9, C.skinDp);
  line(g, [[101, 66], [102, 74], [99, 76]], 1, C.skinSh);
  mouth(g, 100, 84, 4.6, { ...e, smile: e.smile * 0.5 }, !!p.talk, { line: C.lip, inside: '#4a1e34', lip: '#e0a0b0' });
  // Hair: blunt fringe, long side locks
  const crown = smooth([[74, 50], [76, 28], [92, 16], [108, 16], [124, 28], [126, 50], [118, 40], [100, 36], [82, 40]], true, 0.5);
  cel(g, crown, { base: C.hair, shade: C.hairSh, light: '#ffffff' }, [-5, -4], [1.4, 2]);
  const fringe = poly([[78, 34], [122, 34], [124, 50], [116, 46], [112, 54], [106, 46], [100, 54], [94, 46], [88, 53], [84, 46], [76, 52]]);
  cel(g, fringe, { base: C.hair, shade: C.hairSh }, [-4, -3]);
  for (const f of [1, -1]) {
    const lock = smooth([[100 - 25 * f, 40], [100 - 31 * f, 60], [100 - 29 * f, 80], [100 - 23 * f, 92], [100 - 21 * f, 70], [100 - 18 * f, 46]], true, 0.4);
    cel(g, lock, { base: C.hair, shade: C.hairSh }, [-3 * f, -2]);
  }
  line(g, [[86, 22], [96, 18], [108, 18]], 1.2, '#ffffff');
}

// --- ORU: Elder of the Shallows (the Mirrow) -----------------------------------

const OC = {
  hood: '#6d7a44', hoodSh: '#465232', hoodDp: '#28321f', hoodLt: '#9aa45a',
  trim: '#d6caa0', trimSh: '#968a72', rune: '#3a3424', runeLt: '#f0e4b0',
  fringe: '#cbb98e', fringeSh: '#8a7a64',
  fur: '#1c1a26', furSh: '#100e18', furLt: '#34304a',
  antler: '#6a4c34', antlerLt: '#9a7a54', antlerDp: '#3a2a24', charm: '#ece2c6', bead: '#3fe0d0',
  skin: '#8ea488', skinSh: '#5c7266', skinDp: '#38485a', skinLt: '#b6c8a2', wart: '#6f8a70', belly: '#c8ccA2',
  eye: '#e0b040', eyeHi: '#fff4c0', lash: '#1a2420', mouth: '#2a3436',
  staff: '#5a3e2c', staffLt: '#8a6648', wrap: '#d6c8a2', crystal: '#3fe0d0', crystalHi: '#d8fff6', crystalDp: '#127a80',
  wisp: '#5ee8f0', wispHi: '#e8ffff', wispDp: '#2a80c8',
};

function oru(g: Ctx, p: Pose) {
  const e = EXPR[p.mood ?? 'warm'];
  const C = OC;
  // Antlers (behind the hood), branching, with charms
  const antler = (sx: number, f: number) => {
    const main: Pt[] = [[sx, 40], [sx - 8 * f, 22], [sx - 12 * f, 4], [sx - 20 * f, -6]];
    brush(g, main, 6, 2.4, C.antler);
    brush(g, [[sx - 8 * f, 22], [sx - 22 * f, 16], [sx - 30 * f, 6]], 3.6, 1.6, C.antler);
    brush(g, [[sx - 11 * f, 8], [sx - 2 * f, 0], [sx + 2 * f, -8]], 3, 1.4, C.antler);
    brush(g, [[sx - 22 * f, 16], [sx - 30 * f, 22]], 2.6, 1.2, C.antler);
    line(g, [[sx - 1 * f, 38], [sx - 8 * f, 20], [sx - 11 * f, 6]], 1, C.antlerLt);
    for (const [x, y, k] of [[sx - 30 * f, 22, 0], [sx - 26 * f, 10, 1], [sx - 4 * f, 0, 2]]) {
      line(g, [[x, y], [x, y + 8 + k * 2]], 0.7, C.trimSh);
      if (k === 1) { fill(g, poly([[x - 2.4, y + 10], [x, y + 6], [x + 2.4, y + 10], [x, y + 15]]), C.bead); g.fillStyle = '#ffffff'; g.fillRect(x - 0.6, y + 8, 1, 1); }
      else fill(g, smooth([[x - 2.4, y + 9], [x + 2.4, y + 9], [x + 1.6, y + 14], [x - 1.6, y + 14]], true, 0.5), C.charm);
    }
  };
  antler(64, 1); antler(136, -1);
  // Black fur robe below
  const furPts: Pt[] = [[32, 170]];
  const r = rand(19);
  for (let x = 32; x <= 168; x += 6) furPts.push([x, 166 + r() * 10]);
  furPts.push([182, 262], [18, 262]);
  const fur = smooth(furPts, true, 0.3);
  cel(g, fur, { base: C.fur, shade: C.furSh, light: C.furLt }, [-8, -6]);
  within(g, fur, () => { const rr = rand(4); for (let i = 0; i < 90; i++) { const x = 20 + rr() * 160, y = 170 + rr() * 90; brush(g, [[x, y], [x + 1, y + 6], [x - 1, y + 12]], 2.2, 0.3, rr() > 0.6 ? C.furLt : C.furSh); } });
  // Hood mantle: shoulders and body, olive
  const mantle = smooth([[100, 30], [138, 52], [160, 100], [174, 150], [180, 186], [20, 186], [26, 150], [40, 100], [62, 52]], true, 0.4);
  cel(g, mantle, { base: C.hood, shade: C.hoodSh, deep: C.hoodDp, light: C.hoodLt }, [-12, -6], [3, 2]);
  // rune stole down the centre
  const stole = poly([[86, 118], [114, 118], [118, 220], [82, 220]]);
  cel(g, stole, { base: C.hood, shade: C.hoodSh, light: C.hoodLt }, [-5, -3]);
  for (const x of [88, 112]) line(g, [[x, 120], [x + (x < 100 ? -2 : 2), 218]], 1.4, C.trim);
  for (let y = 134; y < 214; y += 12) {
    g.save(); g.strokeStyle = C.runeLt; g.lineWidth = 1.1; g.beginPath();
    const k = Math.floor(y / 12) % 3;
    if (k === 0) { g.moveTo(96, y); g.lineTo(100, y - 5); g.lineTo(104, y); g.moveTo(100, y - 5); g.lineTo(100, y + 4); }
    else if (k === 1) { g.moveTo(96, y - 4); g.lineTo(104, y + 2); g.moveTo(104, y - 4); g.lineTo(96, y + 2); }
    else { g.moveTo(97, y - 4); g.lineTo(97, y + 3); g.lineTo(103, y + 3); g.moveTo(103, y - 4); g.lineTo(100, y); }
    g.stroke(); g.restore();
  }
  // Fringed capelet across the chest
  const cape = smooth([[44, 104], [100, 96], [156, 104], [160, 124], [100, 128], [40, 124]], true, 0.4);
  cel(g, cape, { base: C.fringe, shade: C.fringeSh }, [-6, -4]);
  for (let x = 42; x <= 158; x += 2.4) { const len = 10 + Math.sin(x * 0.7) * 2; line(g, [[x, 124 + (Math.abs(x - 100) / 60) * -1], [x + 0.6, 124 + len]], 1, (x * 10) % 3 < 1.5 ? C.fringeSh : C.fringe); }
  // Embroidered band on the capelet
  within(g, cape, () => { for (let x = 44; x < 158; x += 6) { g.fillStyle = C.trimSh; g.fillRect(x, 112, 3, 1.4); g.fillRect(x + 1, 114, 1.4, 2); } });
  // Staff in the right hand (viewer left)
  brush(g, [[34, 262], [36, 160], [38, 70], [40, 40]], 6, 5, C.staff);
  line(g, [[33, 250], [35, 150], [37, 60]], 1.2, C.staffLt);
  for (const y of [92, 98, 104]) line(g, [[34, y], [42, y + 2]], 2, C.wrap);
  // forked antler crown + crystal
  brush(g, [[40, 44], [30, 30], [26, 16]], 3.4, 1.6, C.staff);
  brush(g, [[40, 44], [50, 30], [54, 16]], 3.4, 1.6, C.staff);
  brush(g, [[29, 28], [22, 24]], 2, 1, C.staff); brush(g, [[51, 28], [58, 24]], 2, 1, C.staff);
  const cry = poly([[40, 14], [46, 26], [40, 40], [34, 26]]);
  cel(g, cry, { base: C.crystal, shade: C.crystalDp, light: C.crystalHi }, [-3, 0], [1, 1]);
  line(g, [[40, 40], [40, 48]], 0.8, C.trimSh);
  fill(g, poly([[38.6, 48], [41.4, 48], [40, 52]]), C.bead);
  // Hands: one grips the staff, the other lifts a wisp
  const handL = smooth([[30, 112], [46, 108], [48, 124], [32, 126]], true, 0.5);
  cel(g, handL, { base: C.skin, shade: C.skinSh, light: C.skinLt }, [-3, -3]);
  line(g, [[34, 114], [44, 112]], 0.8, C.skinDp); line(g, [[34, 119], [45, 117]], 0.8, C.skinDp);
  const sleeve = smooth([[140, 140], [170, 122], [176, 128], [152, 154]], true, 0.4);
  cel(g, sleeve, { base: C.hood, shade: C.hoodSh, light: C.hoodLt }, [-4, -4]);
  const handR = smooth([[160, 118], [178, 116], [184, 108], [188, 114], [180, 128], [164, 130]], true, 0.5);
  cel(g, handR, { base: C.skin, shade: C.skinSh, light: C.skinLt }, [-3, -3]);
  // webbed fingers
  for (const [x, y] of [[166, 116], [171, 114], [176, 113]]) brush(g, [[x, y + 3], [x - 1, y - 4]], 2.2, 1.2, C.skin);
  // the wisp
  wisp(g, 174, 92, p);
  // Hood around the head: deep opening, embroidered trim
  const hood = smooth([[100, 6], [128, 30], [142, 66], [136, 100], [100, 108], [64, 100], [58, 66], [72, 30]], true, 0.45);
  cel(g, hood, { base: C.hood, shade: C.hoodSh, deep: C.hoodDp, light: C.hoodLt }, [-9, -6], [3, 2]);
  const opening = smooth([[100, 30], [122, 46], [128, 72], [122, 96], [100, 102], [78, 96], [72, 72], [78, 46]], true, 0.5);
  fill(g, opening, C.hoodDp);
  // trim band around the opening
  g.save(); g.strokeStyle = C.trim; g.lineWidth = 4; g.stroke(opening); g.restore();
  g.save(); g.setLineDash([2, 2.4]); g.strokeStyle = C.rune; g.lineWidth = 1.4; g.stroke(opening); g.restore();
  // Face: an old amphibian, wide and calm, half in the hood's shadow
  const face = smooth([[76, 64], [86, 44], [100, 40], [114, 44], [124, 64], [124, 82], [112, 96], [100, 98], [88, 96], [76, 82]], true, 0.5);
  cel(g, face, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-6, -4], [2, 2]);
  within(g, face, () => {
    fill(g, smooth([[70, 30], [130, 30], [130, 52], [100, 56], [70, 52]], true, 0.5), 'rgba(40,50,40,0.55)'); // hood shadow
    fill(g, smooth([[86, 82], [114, 82], [110, 98], [90, 98]], true, 0.5), C.belly);
    const rr = rand(12);
    for (let i = 0; i < 24; i++) { const x = 80 + rr() * 40, y = 56 + rr() * 30; fill(g, oval(x, y, 0.9 + rr(), 0.9 + rr()), rr() > 0.5 ? C.wart : C.skinLt); }
  });
  // big heavy-lidded eyes, set high and wide
  const lid = p.blink ? 1 : Math.min(0.9, e.lid + 0.25);
  for (const [x, f] of [[86, 1], [114, -1]] as const) {
    fill(g, oval(x, 60, 9, 8), C.skinSh);
    const ball = oval(x, 60.5, 7, 6.2);
    fill(g, ball, C.eye);
    within(g, ball, () => {
      fill(g, oval(x, 61, 5, 1.6), '#18140c');
      g.fillStyle = C.eyeHi; g.fillRect(x - 4, 56.5, 2, 2);
      g.fillStyle = C.skinSh; g.fillRect(x - 8, 53, 16, 14 * lid);
    });
    brush(g, [[x - 8 * f, 58 + lid * 6], [x, 54 + lid * 13], [x + 8 * f, 58 + lid * 6]], 1.6, 1.6, C.lash);
    brow(g, x, 50, 7, e.brow * 0.6, C.skinDp, f < 0, 2.2);
  }
  // nostrils, wide mouth, barbels
  fill(g, oval(96, 76, 1.1, 0.8), C.skinDp); fill(g, oval(104, 76, 1.1, 0.8), C.skinDp);
  mouth(g, 100, 86, 15, { ...e, smile: e.smile * 0.5 }, !!p.talk, { line: C.mouth, inside: '#14201e' });
  brush(g, [[86, 90], [84, 98], [86, 106]], 1.6, 0.4, C.skinSh);
  brush(g, [[114, 90], [116, 98], [114, 106]], 1.6, 0.4, C.skinSh);
}

function wisp(g: Ctx, x: number, y: number, p: Pose) {
  const C = OC;
  glow(g, x, y + 4, 26, C.wisp, 0.35);
  const flame = smooth([[x - 8, y + 16], [x - 10, y + 4], [x - 4, y - 8], [x + 2, y - 20], [x + 4, y - 6], [x + 10, y + 2], [x + 8, y + 16], [x, y + 20]], true, 0.5);
  fill(g, flame, C.wispDp);
  fill(g, smooth([[x - 6, y + 14], [x - 7, y + 4], [x - 2, y - 4], [x + 2, y - 12], [x + 3, y - 2], [x + 7, y + 4], [x + 5, y + 14], [x, y + 17]], true, 0.5), C.wisp);
  fill(g, smooth([[x - 3, y + 12], [x - 3, y + 6], [x + 1, y + 1], [x + 3, y + 7], [x + 2, y + 12]], true, 0.5), C.wispHi);
  // two dark "eyes" in the wisp, as in the reference spirit
  const o = p.talk ? 1 : 0;
  fill(g, oval(x - 2, y + 7 - o, 0.9, 1.3), '#0a3a5a'); fill(g, oval(x + 2, y + 7 - o, 0.9, 1.3), '#0a3a5a');
}

// --- LUMEN-OF-MANY: the Drift (a moon jelly envoy) ------------------------------

function lumen(g: Ctx, p: Pose) {
  const m = p.mood ?? 'neutral';
  const loops = m === 'alarm' ? '#ff5fb4' : m === 'grave' ? '#b37ad4' : '#ff9ad8';
  const glowC = m === 'alarm' ? '#ff5fb4' : '#caa9f3';
  glow(g, 100, 70, 90, glowC, 0.28);
  // tentacles: long, thin, swaying (behind the bell)
  for (let i = 0; i < 26; i++) {
    const x0 = 46 + i * 4.3, sw = Math.sin(i * 1.7) * 8;
    line(g, [[x0, 96], [x0 + sw * 0.4, 150], [x0 - sw, 200], [x0 + sw * 0.6, 262]], i % 3 ? 0.8 : 1.2, i % 2 ? 'rgba(202,169,243,0.6)' : 'rgba(230,221,255,0.75)');
  }
  // oral arms: frilled ribbons
  for (const [x, f] of [[86, -1], [100, 1], [114, 1]] as const) {
    const pts: Pt[] = [];
    for (let k = 0; k <= 10; k++) pts.push([x + Math.sin(k * 0.9 + x) * 6 * f, 96 + k * 15]);
    brush(g, pts, 10, 3, 'rgba(179,122,212,0.55)');
    for (let k = 1; k < 10; k++) { const [px, py] = pts[k]; fill(g, oval(px + 3, py, 3.4, 2), 'rgba(255,180,228,0.55)'); }
  }
  // the bell: translucent dome with a thick lit rim
  const bell = smooth([[22, 98], [30, 56], [60, 26], [100, 18], [140, 26], [170, 56], [178, 98], [160, 104], [140, 98], [120, 104], [100, 98], [80, 104], [60, 98], [40, 104]], true, 0.45);
  fill(g, bell, 'rgba(121,151,230,0.55)');
  within(g, bell, () => {
    fill(g, oval(100, 104, 70, 54), 'rgba(202,169,243,0.42)');
    fill(g, oval(80, 44, 30, 14, -0.3), 'rgba(230,221,255,0.55)');
    // radial canals
    for (let a = -2.8; a < -0.2; a += 0.22) line(g, [[100, 76], [100 + Math.cos(a) * 84, 82 + Math.sin(a) * 62]], 0.8, 'rgba(230,221,255,0.4)');
    // four gonad loops (the "flower")
    const pulse = p.talk ? 1.08 : 1;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const cx = 100 + Math.cos(a) * 15 * pulse, cy = 66 + Math.sin(a) * 10 * pulse;
      g.save(); g.strokeStyle = loops; g.lineWidth = 3.2; g.beginPath(); g.ellipse(cx, cy, 10 * pulse, 6.4 * pulse, a, 0, Math.PI * 2); g.stroke(); g.restore();
      g.save(); g.strokeStyle = '#ffffff'; g.lineWidth = 0.9; g.beginPath(); g.ellipse(cx, cy, 10 * pulse, 6.4 * pulse, a, 3.6, 5.2); g.stroke(); g.restore();
    }
    fill(g, oval(100, 66, 4, 3), '#ffe8f8');
  });
  g.save(); g.strokeStyle = 'rgba(230,221,255,0.95)'; g.lineWidth = 2; g.stroke(bell); g.restore();
  // marginal fringe
  for (let x = 24; x <= 176; x += 4) line(g, [[x, 100 - (Math.abs(x - 100) < 60 ? 0 : 2)], [x + 1, 108]], 1, 'rgba(255,180,228,0.7)');
  // the translator ring (Drift diplomacy hardware)
  g.save(); g.strokeStyle = '#3fe0d0'; g.lineWidth = 1.6; g.setLineDash([6, 3]); g.beginPath(); g.ellipse(100, 112, 54, 9, 0, 0, Math.PI * 2); g.stroke(); g.restore();
}

// --- KITE: the Lattice's caretaker -------------------------------------------------

function kite(g: Ctx, p: Pose) {
  const m = p.mood ?? 'neutral';
  const lens = m === 'alarm' ? '#ff5fb4' : m === 'warm' ? '#b4fff4' : m === 'grave' ? '#7997e6' : '#3fe0d0';
  glow(g, 100, 110, 70, lens, 0.3);
  // halo ring (tilted)
  g.save(); g.strokeStyle = '#caa9f3'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(100, 112, 76, 18, -0.15, Math.PI, Math.PI * 2); g.stroke(); g.restore();
  // fins
  for (const f of [1, -1]) {
    const fin = smooth([[100 - 34 * f, 100], [100 - 74 * f, 80], [100 - 82 * f, 92], [100 - 46 * f, 124]], true, 0.4);
    cel(g, fin, { base: '#7997e6', shade: '#206abc', deep: '#0e155e', light: '#caa9f3' }, [-4 * f, -3]);
    line(g, [[100 - 44 * f, 104], [100 - 74 * f, 88]], 1, '#e6ddff');
  }
  // shell
  const shell = oval(100, 110, 42, 40);
  cel(g, shell, { base: '#2a3e9a', shade: '#16205e', deep: '#0b1038', light: '#7997e6' }, [-10, -9], [3, 3]);
  fill(g, oval(100, 110, 30, 29), '#0b0f2e');
  // aperture blades
  const open = p.blink ? 0.1 : m === 'alarm' ? 1 : p.talk ? 0.85 : 0.65;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const ir = 6 + open * 12;
    fill(g, poly([[100 + Math.cos(a) * 28, 110 + Math.sin(a) * 28], [100 + Math.cos(a + 0.9) * 28, 110 + Math.sin(a + 0.9) * 28], [100 + Math.cos(a + 0.5) * ir, 110 + Math.sin(a + 0.5) * ir]]), k % 2 ? '#1c2a6e' : '#24348a');
  }
  const ir = 6 + open * 12;
  fill(g, oval(100, 110, ir, ir), lens);
  fill(g, oval(100, 110, ir * 0.5, ir * 0.5), '#ffffff');
  g.fillStyle = '#ffffff'; g.fillRect(90, 98, 4, 4);
  // antenna
  line(g, [[112, 72], [122, 50]], 1.6, '#7997e6');
  fill(g, oval(122, 49, 2.6, 2.6), m === 'alarm' ? '#ff5fb4' : '#5ee8f0');
  g.save(); g.strokeStyle = '#caa9f3'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(100, 112, 76, 18, -0.15, 0, Math.PI); g.stroke(); g.restore();
}

// --- THE SELA: refugees whose sun is dying (always seen as a transmission) --------

function sela(g: Ctx, p: Pose) {
  glow(g, 100, 80, 100, '#caa9f3', 0.3);
  // crystalline wing-fins fanned behind
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI / 2 + (k - 3) * 0.34, len = 96 - Math.abs(k - 3) * 10;
    const tip: Pt = [100 + Math.cos(a) * len, 96 + Math.sin(a) * len];
    const fin = poly([[100 + Math.cos(a - 0.12) * 20, 96 + Math.sin(a - 0.12) * 20], tip, [100 + Math.cos(a + 0.12) * 20, 96 + Math.sin(a + 0.12) * 20]]);
    cel(g, fin, { base: 'rgba(121,151,230,0.75)', shade: 'rgba(32,106,188,0.75)', light: 'rgba(230,221,255,0.9)' }, [-2, 0]);
  }
  // veiled body
  const veil = smooth([[100, 24], [130, 50], [140, 110], [170, 262], [30, 262], [60, 110], [70, 50]], true, 0.45);
  cel(g, veil, { base: '#b37ad4', shade: '#5a3a9a', deep: '#2a1e5e', light: '#caa9f3' }, [-12, -6], [3, 2]);
  for (const x of [80, 92, 108, 120]) line(g, [[x, 70], [x - (100 - x) * 0.6, 260]], 1.2, '#5a3a9a');
  // face: a dark mask with three eyes
  const mask = smooth([[100, 44], [118, 56], [120, 82], [100, 98], [80, 82], [82, 56]], true, 0.5);
  fill(g, mask, '#120c2e');
  const lid = p.blink ? 0.2 : 1;
  for (const [x, y, r] of [[92, 66, 3], [108, 66, 3], [100, 78, 2.4]]) { fill(g, oval(x, y, r, r * lid), '#ffb4e4'); g.fillStyle = '#ffffff'; g.fillRect(x - 0.5, y - 0.5, 1, 1); }
  // circlet
  g.save(); g.strokeStyle = '#ffd6a0'; g.lineWidth = 1.6; g.beginPath(); g.arc(100, 64, 26, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore();
  if (p.talk) for (let k = 0; k < 3; k++) { g.save(); g.strokeStyle = 'rgba(255,180,228,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(100, 88, 8 + k * 5, 0.3, Math.PI - 0.3); g.stroke(); g.restore(); }
}

// --- NIX (Ilse): the Trickster -------------------------------------------------------
// A silver bob with a fringe swept over one eye, a crooked smile, one brow up;
// the long blue coat of the walking sprite, collar popped; a violet sash; an
// ace tucked in the breast pocket and a gold coin at one ear.

const NC = {
  coat: '#1c4898', coatSh: '#142a7a', coatDp: '#0e155e', coatLt: '#206abc', coatRim: '#4a86d4',
  inner: '#1c1042', innerLt: '#2e1a60', sash: '#8452b8', sashSh: '#62389c', sashLt: '#b37ad4',
  skin: '#f1ddd2', skinSh: '#bc9eae', skinDp: '#866a8c', skinLt: '#fff2ea', lip: '#c07890', blush: '#e0a0b0',
  hair: '#e4e6f6', hairSh: '#a6a6cc', hairDp: '#6c6896', hairLt: '#ffffff',
  iris: '#48a056', irisHi: '#dcffd0', lash: '#1e1a34',
  card: '#f4f0fa', cardSh: '#a6a6cc', cardInk: '#e04aae', coin: '#f6b468', coinLt: '#ffe0a0', coinSh: '#b8583e',
};

function nix(g: Ctx, p: Pose) {
  const e = EXPR[p.mood ?? 'warm'];
  const C = NC;
  // the bob, behind the head: falls straight to the jaw
  const back = smooth([[70, 44], [74, 22], [92, 10], [112, 10], [128, 22], [132, 46], [132, 92], [122, 96], [78, 96], [68, 92]], true, 0.45);
  cel(g, back, { base: C.hairSh, shade: C.hairDp }, [-4, -3]);
  // the coat: long, square shoulders, collar popped high
  const coat = smooth([[60, 108], [36, 116], [26, 136], [22, 190], [16, 262], [184, 262], [178, 190], [174, 136], [164, 116], [140, 108], [100, 118]], true, 0.3);
  cel(g, coat, { base: C.coat, shade: C.coatSh, deep: C.coatDp, light: C.coatLt }, [-10, -6], [3, 2]);
  line(g, [[34, 122], [56, 112]], 1.2, C.coatRim);
  for (const f of [1, -1]) line(g, [[100 - 66 * f, 150], [100 - 70 * f, 250]], 1.2, C.coatDp);
  // the dark top underneath, a high neck
  const inner = smooth([[80, 100], [120, 100], [126, 262], [74, 262]], true, 0.2);
  cel(g, inner, { base: C.inner, light: C.innerLt }, [-4, -4], [1.6, 0]);
  // lapels, wide and sharp
  for (const f of [1, -1]) {
    const lp = poly([[100 - 26 * f, 104], [100 - 14 * f, 106], [100 - 8 * f, 150], [100 - 20 * f, 206], [100 - 36 * f, 146]]);
    cel(g, lp, { base: C.coatLt, shade: C.coat }, [-3 * f, -3]);
    line(g, [[100 - 14 * f, 108], [100 - 9 * f, 150]], 0.9, C.coatRim);
  }
  // the sash at the waist
  const sash = smooth([[54, 222], [146, 216], [150, 236], [52, 242]], true, 0.3);
  cel(g, sash, { base: C.sash, shade: C.sashSh, light: C.sashLt }, [-3, -3], [1, 1.2]);
  fill(g, poly([[112, 234], [122, 232], [126, 262], [114, 262]]), C.sashSh);
  // an ace in the breast pocket, a corner showing
  const card = poly([[124, 138], [138, 134], [142, 152], [128, 156]]);
  cel(g, card, { base: C.card, shade: C.cardSh }, [-1.5, -1.5]);
  fill(g, oval(133, 144, 2.2, 2.2), C.cardInk);
  fill(g, poly([[118, 150], [146, 146], [148, 154], [120, 158]]), C.coatSh);
  // the collar, popped against the jaw
  for (const f of [1, -1]) {
    const cl = smooth([[100 - 46 * f, 112], [100 - 34 * f, 82], [100 - 24 * f, 88], [100 - 24 * f, 124]], true, 0.5);
    cel(g, cl, { base: C.coatLt, shade: C.coat, light: C.coatRim }, [-4 * f, -3]);
  }
  // neck
  const neck = poly([[89, 76], [111, 76], [113, 102], [100, 106], [87, 102]]);
  cel(g, neck, { base: C.skinSh, shade: C.skinDp }, [-4, -6]);
  // the head, tipped a little: amused
  g.save();
  g.translate(100, 60); g.rotate(0.06); g.translate(-100, -60);
  const face = smooth([[78, 46], [100, 30], [122, 46], [122, 66], [115, 83], [101, 93], [87, 84], [78, 66]], true, 0.5);
  cel(g, face, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-6, -4], [2, 1.5]);
  within(g, face, () => { fill(g, oval(112, 76, 6, 3), 'rgba(224,160,176,0.45)'); fill(g, oval(87, 76, 5, 2.6), 'rgba(224,160,176,0.3)'); });
  // sly eyes: lids low, the left brow up, the right one down
  const lid = p.blink ? 1 : Math.min(0.8, e.lid + 0.16 - e.wide * 0.3);
  eye(g, 90, 62, 6, 3.2, { iris: C.iris, irisHi: C.irisHi, lid, skin: C.skinSh, lash: C.lash, tilt: -0.6 });
  eye(g, 110, 62, 6, 3.2, { iris: C.iris, irisHi: C.irisHi, lid: Math.min(1, lid + 0.08), skin: C.skinSh, lash: C.lash, flip: true, tilt: -0.6 });
  brow(g, 90, 52, 6.4, e.brow + 0.9, C.hairDp, false, 2);
  brow(g, 110, 53, 6.4, e.brow - 0.5, C.hairDp, true, 2);
  line(g, [[101, 64], [102, 73], [99, 75]], 1, C.skinSh);
  // the crooked smile: one corner up
  if (p.talk) mouth(g, 101, 84, 4.8, { ...e, smile: 0.4 }, true, { line: C.lip, inside: '#4a1e34', lip: C.blush });
  else {
    line(g, [[94, 85], [99, 86], [104, 85], [109, 81]], 1.5, C.lip);
    line(g, [[108.5, 81.5], [110, 80]], 1.1, C.skinDp);
  }
  // the bob in front: a blunt line at the jaw, the fringe swept across one eye
  for (const f of [1, -1]) {
    const side = smooth([[100 - 24 * f, 40], [100 - 30 * f, 62], [100 - 31 * f, 90], [100 - 24 * f, 94], [100 - 22 * f, 70], [100 - 19 * f, 46]], true, 0.35);
    cel(g, side, { base: C.hair, shade: C.hairSh }, [-3 * f, -2]);
  }
  const crown = smooth([[74, 50], [76, 28], [92, 16], [110, 16], [126, 28], [127, 50], [118, 40], [100, 36], [82, 40]], true, 0.5);
  cel(g, crown, { base: C.hair, shade: C.hairSh, light: C.hairLt }, [-5, -4], [1.4, 2]);
  const fringe = smooth([[80, 30], [108, 28], [126, 40], [124, 56], [116, 50], [110, 58], [104, 46], [94, 44], [86, 46], [78, 44]], true, 0.4);
  cel(g, fringe, { base: C.hair, shade: C.hairSh, light: C.hairLt }, [-3, -3], [1, 1]);
  for (const [a, b, c2] of [[[86, 30], [100, 34], [116, 46]], [[92, 26], [108, 30], [122, 42]], [[84, 36], [96, 38], [110, 52]]] as Pt[][]) line(g, [a, b, c2], 1, C.hairSh);
  line(g, [[88, 22], [100, 18], [112, 20]], 1.2, C.hairLt);
  // a gold coin at the ear
  line(g, [[77, 70], [77, 76]], 0.8, C.coinSh);
  cel(g, oval(77, 80, 3.2, 3.2), { base: C.coin, shade: C.coinSh, light: C.coinLt }, [-1, -1], [0.6, 0.6]);
  g.restore();
}

// --- VERA (Tamsin): the Oracle --------------------------------------------------------
// A long violet braid over one shoulder, round glasses, pale eyes that look a
// little past you; a high-collared coat stitched with constellations; the
// tablet in her hands lights her face from below.

const TC = {
  coat: '#62389c', coatSh: '#46287e', coatDp: '#2e1a60', coatLt: '#8452b8', stitch: '#caa9f3', star: '#ffe6f4',
  inner: '#1c1042', skin: '#e8cfc4', skinSh: '#b08ea4', skinDp: '#7a5a82', skinLt: '#fbeae0', lip: '#b8788e',
  hair: '#46287e', hairSh: '#2e1a60', hairDp: '#1c1042', hairLt: '#8452b8', hairHi: '#b37ad4',
  iris: '#caa9f3', irisHi: '#ffffff', lash: '#1c1042', glass: '#c8caea', glint: '#dcfff6',
  tab: '#0e155e', tabLt: '#2a3e9a', screen: '#55dcc6', screenHi: '#dcfff6', clip: '#ffe6f4',
};

function vera(g: Ctx, p: Pose) {
  const e = EXPR[p.mood ?? 'neutral'];
  const C = TC;
  // hair behind the head, gathered back
  const back = smooth([[72, 46], [74, 22], [92, 10], [112, 10], [128, 22], [130, 48], [126, 76], [114, 70], [86, 70], [74, 76]], true, 0.45);
  cel(g, back, { base: C.hair, shade: C.hairDp }, [-4, -3]);
  // the coat, high mandarin collar, narrow shoulders
  const coat = smooth([[66, 108], [42, 116], [30, 138], [26, 192], [20, 262], [180, 262], [174, 192], [170, 138], [158, 116], [134, 108], [100, 112]], true, 0.32);
  cel(g, coat, { base: C.coat, shade: C.coatSh, deep: C.coatDp, light: C.coatLt }, [-10, -6], [3, 2]);
  line(g, [[100, 112], [100, 262]], 1.2, C.coatDp);
  // stitched constellations across the chest
  const stars: Pt[] = [[58, 140], [70, 152], [64, 170], [80, 176], [134, 142], [146, 156], [140, 172], [152, 184]];
  line(g, stars.slice(0, 4), 0.7, C.stitch);
  line(g, stars.slice(4), 0.7, C.stitch);
  for (const [x, y] of stars) { fill(g, oval(x, y, 1.4, 1.4), C.star); }
  // the collar
  const collar = smooth([[82, 92], [118, 92], [122, 112], [100, 118], [78, 112]], true, 0.4);
  cel(g, collar, { base: C.coatLt, shade: C.coatSh }, [-3, -3]);
  line(g, [[84, 104], [100, 110], [116, 104]], 0.8, C.stitch);
  // neck
  const neck = poly([[90, 76], [110, 76], [112, 98], [88, 98]]);
  cel(g, neck, { base: C.skinSh, shade: C.skinDp }, [-4, -6]);
  // the face: soft oval, calm
  const face = smooth([[79, 46], [100, 31], [121, 46], [121, 66], [113, 84], [100, 93], [87, 84], [79, 66]], true, 0.5);
  cel(g, face, { base: C.skin, shade: C.skinSh, deep: C.skinDp, light: C.skinLt }, [-6, -4], [2, 1.5]);
  // the tablet's light from below
  within(g, face, () => { fill(g, oval(100, 98, 26, 14), 'rgba(85,220,198,0.22)'); });
  const lid = p.blink ? 1 : Math.max(0.36, e.lid + 0.12 - e.wide * 0.3);
  eye(g, 90, 62, 6, 3.3, { iris: C.iris, irisHi: C.irisHi, lid, skin: C.skinSh, lash: C.lash, tilt: -0.3, pupil: '#2e1a60', r: 3 });
  eye(g, 110, 62, 6, 3.3, { iris: C.iris, irisHi: C.irisHi, lid, skin: C.skinSh, lash: C.lash, flip: true, tilt: -0.3, pupil: '#2e1a60', r: 3 });
  brow(g, 90, 52, 6.2, e.brow + 0.25, C.hairSh, false, 1.8);
  brow(g, 110, 52, 6.2, e.brow + 0.25, C.hairSh, true, 1.8);
  line(g, [[101, 65], [101.5, 73], [99, 75]], 1, C.skinSh);
  mouth(g, 100, 84, 4.4, { ...e, smile: e.smile * 0.4 + 0.08 }, !!p.talk, { line: C.lip, inside: '#3a1430', lip: '#d8a0b4' });
  // round glasses
  for (const x of [90, 110]) {
    g.save(); g.strokeStyle = C.glass; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x, 62, 8.4, 7.4, 0, 0, Math.PI * 2); g.stroke(); g.restore();
    line(g, [[x - 4, 58], [x - 1, 55]], 0.9, C.glint);
  }
  line(g, [[98, 61], [100, 59.6], [102, 61]], 1, C.glass);
  line(g, [[81.6, 61], [77, 59]], 1, C.glass);
  line(g, [[118.4, 61], [123, 59]], 1, C.glass);
  // hair: a middle part, soft curtains, a star clip
  const crown = smooth([[76, 50], [77, 28], [92, 16], [108, 16], [124, 28], [125, 50], [116, 36], [100, 30], [84, 36]], true, 0.5);
  cel(g, crown, { base: C.hair, shade: C.hairSh, light: C.hairLt }, [-5, -4], [1.4, 2]);
  line(g, [[100, 18], [100, 31]], 1, C.hairDp);
  for (const f of [1, -1]) {
    const cur = smooth([[100 - 6 * f, 30], [100 - 22 * f, 36], [100 - 27 * f, 56], [100 - 25 * f, 72], [100 - 21 * f, 54], [100 - 14 * f, 38]], true, 0.4);
    cel(g, cur, { base: C.hair, shade: C.hairSh, light: C.hairLt }, [-2 * f, -2], [0.8 * f, 0.8]);
    line(g, [[100 - 10 * f, 32], [100 - 20 * f, 40], [100 - 24 * f, 56]], 0.8, C.hairHi);
  }
  fill(g, poly([[118, 30], [120, 26], [122, 30], [126, 31], [122, 33], [121, 37], [119, 33], [115, 32]]), C.clip);
  // the braid, over her left shoulder and down the coat: a tight plait of slanted lobes
  const r = rand(17);
  for (let i = 0; i < 12; i++) {
    const t = i / 11, x = 121 + t * 14 + Math.sin(t * 2.4) * 2, y = 86 + t * 116, w = 5.6 - t * 1.6;
    const lobe = oval(x + (i % 2 ? 1.6 : -1.6), y, w, 6.4, i % 2 ? -0.55 : 0.55);
    cel(g, lobe, { base: i % 2 ? C.hair : C.hairLt, shade: C.hairSh, deep: C.hairDp }, [-1.8, -1.8]);
    line(g, [[x - w * 0.5, y - 2], [x + w * 0.4, y + 2.4 + r() * 0.6]], 0.7, C.hairHi);
  }
  fill(g, oval(135.5, 208, 3.4, 2.2), C.clip);
  brush(g, [[136, 210], [134, 222], [131, 232]], 5, 1, C.hairLt);
  // hands and the tablet at the bottom of the frame
  const tab = poly([[64, 226], [136, 222], [140, 262], [60, 262]]);
  cel(g, tab, { base: C.tab, light: C.tabLt }, [-2, -2], [1, 1]);
  fill(g, poly([[69, 230], [131, 227], [134, 262], [66, 262]]), C.screen);
  within(g, poly([[69, 230], [131, 227], [134, 262], [66, 262]]), () => {
    for (let y = 233; y < 262; y += 5) line(g, [[72, y], [96 + r() * 30, y - 0.6]], 1, C.screenHi);
    glow(g, 100, 244, 30, '#dcfff6', 0.35);
  });
  for (const f of [1, -1]) {
    const hand = smooth([[100 - 44 * f, 232], [100 - 34 * f, 226], [100 - 28 * f, 236], [100 - 32 * f, 254], [100 - 44 * f, 256]], true, 0.5);
    cel(g, hand, { base: C.skin, shade: C.skinSh, light: C.skinLt }, [-2 * f, -2], [0.8, 0.8]);
  }
}

// --- registry ------------------------------------------------------------------------

export interface Design { pal?: string[]; draw: (g: Ctx, p: Pose) => void; face: [number, number, number]; accent: string; translucent?: boolean; rim: string; outline: string }

export const DESIGNS: Record<string, Design> = {
  varga: { pal: Object.values(VC), draw: varga, face: [100, 64, 30], accent: '#5ee8f0', rim: '#7997e6', outline: '#07051a' },
  halloran: { pal: Object.values(HC), draw: halloran, face: [100, 56, 34], accent: '#ff5fb4', rim: '#caa9f3', outline: '#120820' },
  quill: { pal: Object.values(QC), draw: quill, face: [100, 60, 32], accent: '#ffc46a', rim: '#7997e6', outline: '#140a24' },
  oru: { pal: Object.values(OC), draw: oru, face: [100, 68, 34], accent: '#a8f0a0', rim: '#3fe0d0', outline: '#0a0e18' },
  lumen: { draw: lumen, face: [100, 66, 46], accent: '#caa9f3', translucent: true, rim: '#ffffff', outline: '#2a2a7a' },
  kite: { pal: ['#7997e6', '#206abc', '#0e155e', '#caa9f3', '#e6ddff', '#2a3e9a', '#16205e', '#0b1038', '#0b0f2e', '#1c2a6e', '#24348a', '#3fe0d0', '#b4fff4', '#ff5fb4', '#5ee8f0', '#ffffff', '#12305a', '#1a4a6a'], draw: kite, face: [100, 108, 44], accent: '#3fe0d0', rim: '#b4fff4', outline: '#060a2a' },
  sela: { draw: sela, face: [100, 70, 38], accent: '#ff9ad8', translucent: true, rim: '#ffffff', outline: '#2a1e5e' },
  ilse: { pal: Object.values(NC), draw: nix, face: [100, 62, 32], accent: '#a8f0a0', rim: '#9af2e0', outline: '#0a0a24' },
  tamsin: { pal: Object.values(TC), draw: vera, face: [100, 62, 32], accent: '#b48ae6', rim: '#9af2e0', outline: '#120a24' },
};

const DEPTH = ['#0e155e', '#0a0f40', '#161a4e', '#22225a', '#2e2a66', '#3a3470', '#4a3e6e', '#5a4a72'];

export interface Sprite { cv: HTMLCanvasElement; k: number; face: [number, number, number]; w: number; h: number }
const cache = new Map<string, Sprite>();

/** A character bust at k pixels per design unit, pixelated. */
export function person(who: Speaker, k: number, pose: Pose = {}): Sprite {
  const mood = pose.mood ?? MOOD_DEFAULT[who] ?? 'neutral';
  const key = `${who}|${k}|${mood}|${pose.talk ? 1 : 0}|${pose.blink ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const d = DESIGNS[who]!;
  // margin for outline
  const W = Math.ceil(DW * k) + 4, H = Math.ceil((DH + 8) * k) + 4;
  const cv = canvas(W, H);
  const g = ctx2d(cv);
  g.save(); g.translate(2, 2 + 8 * k); g.scale(k, k); d.draw(g, { ...pose, mood });
  if (!d.translucent) {
    // form light: warm-ish from the upper left, falling to the room's blue on the far side and below
    g.globalCompositeOperation = 'source-atop';
    const lg = g.createLinearGradient(30, 30, 190, 250);
    lg.addColorStop(0, 'rgba(255,236,226,0.14)'); lg.addColorStop(0.45, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(14,21,94,0.42)');
    g.fillStyle = lg; g.fillRect(-10, -10, DW + 20, DH + 20);
    const dg = g.createLinearGradient(0, 170, 0, DH);
    dg.addColorStop(0, 'rgba(6,10,42,0)'); dg.addColorStop(1, 'rgba(6,10,42,0.55)');
    g.fillStyle = dg; g.fillRect(-10, 160, DW + 20, DH);
  }
  g.restore();
  pixelate(cv, {
    pal: d.pal ? [...d.pal, ...DEPTH] : undefined,
    cut: d.translucent ? 0.18 : 0.5,
    alphaSteps: d.translucent ? 4 : 0,
    outline: d.translucent ? null : d.outline,
    outlineMix: 0.85,
    rim: { c: d.rim, dx: 1, dy: 0, k: 0.45, w: Math.max(1, Math.round(k * 0.8)) },
  });
  const s: Sprite = { cv, k, face: [d.face[0] * k + 2, d.face[1] * k + 2 + 8 * k, d.face[2] * k], w: W, h: H };
  cache.set(key, s);
  return s;
}

/** Recolour into a projection: luminance → cyan/lavender, scanlines. */
export function projection(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = canvas(src.width, src.height);
  const g = ctx2d(out);
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, out.width, out.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const y = Math.floor(i / 4 / out.width);
    const l = (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) / 255;
    d[i] = 60 + l * 170; d[i + 1] = 150 + l * 105; d[i + 2] = 210 + l * 45;
    d[i + 3] = y % 3 === 0 ? 70 : 190;
  }
  g.putImageData(img, 0, 0);
  return out;
}

/** A square portrait (face crop on the character's accent haze). */
export function portraitOf(who: Speaker, pose: Pose = {}, size = 64): HTMLCanvasElement {
  who = real(who);
  const d = DESIGNS[who];
  if (!d) return spritePortrait(who, size);
  const k = Math.round(((size * 0.5) / d.face[2]) * 100) / 100;
  const s = person(who, k, pose);
  const out = canvas(size, size);
  const g = ctx2d(out);
  const gr = g.createRadialGradient(size * 0.45, size * 0.4, 2, size * 0.5, size * 0.5, size * 0.75);
  gr.addColorStop(0, mix(d.accent, '#0e155e', 0.55));
  gr.addColorStop(1, '#060a2a');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  g.drawImage(s.cv, Math.round(size / 2 - s.face[0]), Math.round(size * 0.48 - s.face[1]));
  pixelate(out, { pal: undefined });
  return out;
}

/** Accent colours for characters drawn from their walking sprite. */
export const ACCENTS: Record<string, string> = {
  juno: '#ffc46a', mimi: '#5ee8f0', nix: '#a8f0a0', vera: '#b896d8', luna: '#ff5fb4', zib: '#55dcc6', fluffy: '#ffb4e0', shroom: '#e04aae', planet: '#9e9ec8', pip: '#f6b468',
  kite: '#3fe0d0', varga: '#5ee8f0', halloran: '#ff5fb4', quill: '#ffc46a', ilse: '#a8f0a0', tamsin: '#b48ae6',
  lumen: '#caa9f3', oru: '#a8f0a0', nim: '#7ac66c', sela: '#ff9ad8', bram: '#f6b468', dov: '#e4d2fa', pell: '#ff7cc8',
};
export const accentOf = (who: Speaker) => ACCENTS[who] ?? DESIGNS[real(who)]?.accent ?? ACCENTS[real(who)] ?? '#caa9f3';

const spriteCache = new Map<string, HTMLCanvasElement>();
/**
 * A portrait for someone without a painted bust: the head and shoulders of
 * their walking sprite, scaled up by a whole number on their accent haze.
 * Drawn as soon as the sprite sheet has loaded.
 */
export function spritePortrait(who: Speaker, size = 64): HTMLCanvasElement {
  who = real(who);
  const key = `${who}|${size}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const out = canvas(size, size);
  const g = ctx2d(out);
  const paint = () => {
    const gr = g.createRadialGradient(size * 0.45, size * 0.4, 2, size * 0.5, size * 0.5, size * 0.75);
    gr.addColorStop(0, mix(ACCENTS[who] ?? '#7997e6', '#0e155e', 0.55));
    gr.addColorStop(1, '#060a2a');
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    const sh = sheetNow(who);
    if (!sh) return false;
    const tag = sh.tags.get('idle_front')!;
    const f = sh.json.frames[tag.from].frame;
    // The head sits in the top of the 48x64 frame; crop 24x24 around it.
    const crop = 24, k = Math.max(1, Math.floor(size / crop)), top = who === 'lumen' || who === 'kite' || who === 'planet' ? 10 : who === 'fluffy' ? 12 : who === 'zib' || who === 'pip' ? 14 : 3;
    g.imageSmoothingEnabled = false;
    g.drawImage(sh.img, f.x + 12, f.y + top, crop, crop, Math.round((size - crop * k) / 2), Math.round((size - crop * k) / 2) + Math.round(k * 2), crop * k, crop * k);
    return true;
  };
  if (!paint()) void sheet(who).then(() => paint()).catch(() => undefined);
  spriteCache.set(key, out);
  return out;
}

export { moved };
