import { sprite } from '../engine/paint';
type FactionId = 'concord' | 'vanta' | 'halcyon' | 'freehold' | 'archive';
import { C } from './palette';

/** Faction emblems (10x8), shown beside names on panels. */
export const EMBLEMS: Record<FactionId, HTMLCanvasElement> = {
  // Concord: a ringed world.
  concord: sprite(['...cccc...', '..c....c..', '.c..ww..c.', 'c..wCCw..c', 'c..wCCw..c', '.c..ww..c.', '..c....c..', '...cccc...'], { c: C.cyan, w: C.white, C: '#36a8c8' }),
  // Vanta: a chevron over a star.
  vanta: sprite(['....pp....', '...pPPp...', '..pP..Pp..', '.pP.cc.Pp.', 'pP..cc..Pp', 'pPPPPPPPPp', '..........', '..pppppp..'], { p: '#a8326e', P: C.pink, c: C.cyanHi }),
  // Halcyon: a cut gem.
  halcyon: sprite(['...aaaa...', '..aAAAAa..', '.aAa..aAa.', '.aA.yy.Aa.', '.aA.yy.Aa.', '.aAa..aAa.', '..aAAAAa..', '...aaaa...'], { a: '#b0502a', A: C.amber, y: '#fff0c0' }),
  // Freehold: a rock with a flag.
  freehold: sprite(['....Gl....', '....GGl...', '....G.....', '....G.....', '..gggggg..', '.gGGGGGGg.', 'gGGgGGgGGg', '.gggggggg.'], { g: '#2f8a5e', G: '#a8f0a0', l: '#5ec87a' }),
  // Archive: an open book.
  archive: sprite(['..........', '.pp....pp.', 'pPPp..pPPp', 'pPWPppPWPp', 'pPWPPPPWPp', 'pPPPPPPPPp', '.ppppppppp', '....pp....'], { p: '#6a3fa0', P: '#b48ae6', W: '#f4eeff' }),
};
