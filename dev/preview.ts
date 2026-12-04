import { drawCharacter, portrait, type Look } from '../src/art/chars';
import { drawNpc } from '../src/art/sprites';
import { NPCS } from '../src/content/npcs';
import type { Mood } from '../src/sim/types';

const S = 4;
const c = document.getElementById('c') as HTMLCanvasElement;
const W = 470, H = 300;
c.width = W * S; c.height = H * S;
const g = c.getContext('2d')!;
g.imageSmoothingEnabled = false;
const art = document.createElement('canvas'); art.width = W; art.height = H;
const a = art.getContext('2d')!;
const looks: Look[] = ['vera', 'mimi', 'juno', 'nix', 'crew'];
const moods: Mood[] = ['neutral', 'happy', 'angry', 'worried', 'shocked', 'smug'];
const q = new URLSearchParams(location.search);
const mode = q.get('m') ?? 'chars';
function frame(t: number) {
  a.fillStyle = '#3a3e5a'; a.fillRect(0, 0, W, H);
  if (mode === 'chars') {
    looks.forEach((l, row) => {
      const y = 48 + row * 52;
      // dirs 0..3 standing, then walk frames facing down, then side walk, then sit, then ability
      const cells: [number, number, boolean?][] = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 1], [1, 2], [1, 3], [1, 4], [0, 5], [0, 0, true]];
      cells.forEach(([dir, fr, ab], i) => {
        const x = 24 + i * 32;
        a.fillStyle = '#2a2c44'; a.fillRect(x - 15, y - 2, 30, 4);
        const id = l === 'vera' ? 'overpower' : l === 'mimi' ? 'hack' : l === 'juno' ? 'befriend' : 'sabotage';
        drawCharacter(a, l, x, y, { dir, frame: fr, t: q.get('t') ? +q.get('t')! : t, seed: 0.4, ability: ab ? { id: id as never, age: 0.3 } : null, talking: false });
      });
    });
  } else if (mode === 'one') {
    const l = (q.get('c') ?? 'mimi') as Look;
    [0, 1, 2, 3].forEach((d, i) => drawCharacter(a, l, 30 + i * 50, 60, { dir: d, frame: 0, t: +(q.get('t') ?? t), seed: 0.4 }));
  } else if (mode === 'portraits') {
    looks.forEach((l, row) => moods.forEach((m, i) => a.drawImage(portrait(l, m, 48), 10 + i * 52, 6 + row * 54)));
  } else {
    NPCS.filter((n) => !n.terminal).forEach((n, i) => drawNpc(a, n.id, 24 + (i % 9) * 50, 50 + Math.floor(i / 9) * 56, { t, moving: false, face: 1, variant: '', grow: 1 }));
    const vars: [string, string][] = [['tank', 'big'], ['tank', 'cone'], ['tank', 'fleet'], ['tank', 'retired'], ['miso', 'post'], ['miso', 'boss'], ['miso', 'badge'], ['miso', 'sad'], ['pot', 'sapling'], ['pot', 'tree'], ['egg', 'crack'], ['egg', 'hatch_shared'], ['egg', 'hatch_military'], ['egg', 'hatch_corporate'], ['egg', 'hatch_divided'], ['box', 'rich'], ['gum', 'big'], ['grub', 'armour'], ['bean', 'guard']];
    vars.forEach(([id, v], i) => drawNpc(a, id as never, 24 + (i % 10) * 44, 230 + Math.floor(i / 10) * 50, { t, moving: false, face: 1, variant: v, grow: 1 }));
  }
  g.drawImage(art, 0, 0, W * S, H * S);
}
let t0 = performance.now();
function loop(now: number) { frame((now - t0) / 1000 + 1); requestAnimationFrame(loop); }
requestAnimationFrame(loop);
(window as unknown as { ready: boolean }).ready = true;
