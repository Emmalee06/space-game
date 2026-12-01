import { H, W, bayer, glow, line, mix, px, rect, type Ctx } from '../../engine/paint';
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { FACTIONS } from '../../game/factions';
import { controller } from '../../game/map';
import type { FactionId, GameState, LatticeState, NodeId } from '../../game/types';
import { FACTION_IDS } from '../../game/types';
import { burst } from '../fx';
import { C, R } from '../palette';
import { drawPlanet, type PlanetKind, type PlanetState } from '../planets';
import { Starfield, bakeNebula } from '../sky';

/**
 * The strategic map: the solar system as a tactical display. Purely a view of
 * GameState. Selection/targeting state lives in `ui` and is set by the HUD.
 */

const LOOK: Record<NodeId, { kind: PlanetKind | 'station'; r: number }> = {
  terra: { kind: 'terra', r: 14 },
  luna: { kind: 'luna', r: 6 },
  vanta: { kind: 'vanta', r: 12 },
  foundry: { kind: 'foundry', r: 10 },
  ceres: { kind: 'station', r: 9 },
  mire: { kind: 'mire', r: 12 },
  europa: { kind: 'europa', r: 8 },
  deep: { kind: 'gas', r: 22 },
  titan: { kind: 'titan', r: 9 },
};

export const nodeRadius = (id: NodeId) => LOOK[id].r;

export interface MapUI {
  selected: NodeId | null;
  hover: NodeId | null;
  /** Worlds that are valid targets for the order being placed. */
  targets: NodeId[];
  /** Queued orders of the local player, drawn as markers. */
  queued: { node: NodeId; kind: string }[];
  /** Strike animations: node → start time. */
  strikes: { node: NodeId; at: number }[];
  me: FactionId | null;
}

export function mapScene(getState: () => GameState | null) {
  const neb = bakeNebula({
    seed: 4242, ramp: R.deep, coverage: 0.46, scale: 0.006,
    mask: (x, y) => Math.max(0, 1.15 - Math.abs((y - 0.62) - (x - 0.5) * 0.55) * 2.6) + Math.max(0, 0.7 - Math.hypot(x - 0.92, y - 0.1) * 2.4),
  });
  const stars = new Starfield(31, 260, W + 80, H + 40);
  const ui: MapUI = { selected: null, hover: null, targets: [], queued: [], strikes: [], me: null };
  const traffic = Array.from({ length: 10 }, (_, i) => { const r = rng(i + 900); return { off: r(), sp: 0.04 + r() * 0.05, lane: Math.floor(r() * 100) }; });

  const scene: Scene & { ui: MapUI; hit: (x: number, y: number) => NodeId | null } = {
    ui,
    hit(x, y) {
      const s = getState();
      if (!s) return null;
      let best: NodeId | null = null, bd = 1e9;
      for (const n of Object.values(s.nodes)) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < LOOK[n.id].r + 10 && d < bd) { best = n.id; bd = d; }
      }
      return best;
    },
    draw(g, t) {
      g.drawImage(neb, -40 + Math.sin(t * 0.02) * 6, -20);
      stars.draw(g, t, t * 0.6, 0);
      const s = getState();
      if (!s) return;
      sun(g, t);
      // Faint orbit guides around the sun
      for (const r of [150, 230, 320, 420]) for (let a = -0.9; a < 0.9; a += 0.004) {
        const x = -60 + Math.cos(a) * r, y = 150 + Math.sin(a) * r * 0.9;
        if (Math.floor((a + t * 0.01) * 300) % 6 === 0) px(g, x, y, '#1f2650');
      }
      // Lanes
      const drawn = new Set<string>();
      const lanes: [NodeId, NodeId][] = [];
      for (const n of Object.values(s.nodes)) for (const l of n.links) {
        const k = [n.id, l].sort().join('-');
        if (drawn.has(k)) continue;
        drawn.add(k); lanes.push([n.id, l]);
        const o = s.nodes[l];
        const a = controller(n), b = controller(o);
        const col = n.lost || o.lost ? '#3a2228' : a && a === b ? mix(FACTIONS[a].color, C.ink, 0.35) : '#3a3f78';
        line(g, n.x, n.y, o.x, o.y, col, 2, Math.floor(t * 5));
      }
      // Trade traffic along lanes
      for (const tr of traffic) {
        const [a, b] = lanes[tr.lane % lanes.length];
        const A = s.nodes[a], B = s.nodes[b];
        if (A.lost || B.lost) continue;
        const k = (t * tr.sp + tr.off) % 1;
        const x = A.x + (B.x - A.x) * k, y = A.y + (B.y - A.y) * k;
        const ctrl = controller(A) ?? controller(B);
        px(g, x, y, ctrl ? FACTIONS[ctrl].color : C.white);
        px(g, x - Math.sign(B.x - A.x), y - Math.sign(B.y - A.y), mix(ctrl ? FACTIONS[ctrl].color : C.white, C.ink, 0.6));
      }
      // Lattice ring around Terra & Luna
      lattice(g, s.nodes.terra.x + 18, s.nodes.terra.y - 30, 56, 20, t, s.lattice, s.latticeHolder, 'back');
      // Worlds
      for (const n of Object.values(s.nodes)) {
        const look = LOOK[n.id];
        const isTarget = ui.targets.includes(n.id);
        if (isTarget) glow(g, n.x, n.y, look.r + 2, look.r + 9 + Math.sin(t * 5) * 1.5, C.cyan, 0.35);
        // Influence ring split by faction share
        const total = FACTION_IDS.reduce((a, f) => a + n.influence[f], 0);
        if (total > 0 && !n.lost) {
          const rr = look.r + 4, steps = Math.round(rr * 7);
          let acc = 0;
          const shares = FACTION_IDS.map((f) => ({ f, end: (acc += n.influence[f] / total) }));
          for (let i = 0; i < steps; i++) {
            const frac = i / steps;
            const f = shares.find((q) => frac <= q.end)!.f;
            const a = frac * Math.PI * 2 - Math.PI / 2;
            px(g, n.x + Math.cos(a) * rr, n.y + Math.sin(a) * rr, FACTIONS[f].color);
            if (i % 2 === 0) px(g, n.x + Math.cos(a) * (rr + 1), n.y + Math.sin(a) * (rr + 1), mix(FACTIONS[f].color, C.ink, 0.55));
          }
        }
        if (n.lost) debris(g, n.x, n.y, t);
        else if (look.kind === 'station') station(g, n.x, n.y, t);
        else drawPlanet(g, n.x, n.y, { kind: look.kind, state: planetState(n.id, s), r: look.r, spin: t * (0.012 + look.r * 0.0004) });
        if (n.scarred && !n.lost) embers(g, n.x, n.y, look.r, t);
        // Fleets: little ships under the world
        let gx = n.x - 10;
        for (const f of FACTION_IDS) {
          const k = n.garrison[f];
          for (let i = 0; i < Math.min(k, 4); i++) { fleetIcon(g, gx, n.y + look.r + 8 + (i % 2), FACTIONS[f].color); gx += 5; }
        }
        // Selection brackets
        if (ui.selected === n.id || ui.hover === n.id) {
          const r = look.r + 9 + (ui.selected === n.id ? Math.round(Math.sin(t * 6)) : 0);
          const c = ui.selected === n.id ? C.cyanHi : '#9aa8e0';
          for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const cx = n.x + sx * r, cy = n.y + sy * r;
            rect(g, cx - (sx > 0 ? 3 : 0), cy, 4, 1, c);
            rect(g, cx, cy - (sy > 0 ? 3 : 0), 1, 4, c);
          }
        }
        // Your queued orders
        ui.queued.filter((q) => q.node === n.id).forEach((q, i) => {
          const qx = n.x + look.r + 4 + i * 6, qy = n.y - look.r - 4;
          rect(g, qx - 2, qy - 2, 5, 5, C.ink); rect(g, qx - 1, qy - 1, 3, 3, q.kind === 'strike' ? C.red : q.kind === 'sabotage' ? C.pink : C.cyan);
        });
      }
      lattice(g, s.nodes.terra.x + 18, s.nodes.terra.y - 30, 56, 20, t, s.lattice, s.latticeHolder, 'front');
      // Strikes
      for (const st of ui.strikes) { const n = s.nodes[st.node]; burst(g, n.x, n.y, t - st.at, 11, 1.2, R.alert); }
    },
  };
  return scene;
}

function planetState(id: NodeId, s: GameState): PlanetState {
  if (id === 'mire' && s.flags.mireDrained) return 'drained';
  if (id === 'foundry' && s.nodes.foundry.scarred) return 'scar';
  if (id === 'vanta' && s.lattice === 'dark') return 'dark';
  return 'normal';
}

function sun(g: Ctx, t: number) {
  glow(g, -30, 150, 30, 80, '#6a2a1a', 0.35);
  glow(g, -30, 150, 10, 50, '#b0502a', 0.45 + Math.sin(t) * 0.03);
  for (let y = 100; y < 200; y++) for (let x = 0; x < 14; x++) {
    const d = Math.hypot(x + 30, y - 150);
    if (d < 44 && bayer(x, y) < (44 - d) / 16) px(g, x, y, d < 38 ? '#ffc46a' : '#ff8a3a');
  }
}

function station(g: Ctx, x: number, y: number, t: number) {
  // Ceres Exchange: a slowly turning ring station with a docking spine
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const rx = x + Math.cos(a + t * 0.2) * 9, ry = y + Math.sin(a + t * 0.2) * 3.2;
    px(g, rx, ry, Math.sin(a) > 0 ? '#b8c4b0' : '#5a6070');
  }
  rect(g, x - 1, y - 8, 3, 16, '#7a8a80'); rect(g, x - 1, y - 8, 1, 16, '#b8c4b0');
  rect(g, x - 3, y - 2, 7, 4, '#4a5658'); rect(g, x - 2, y - 1, 1, 1, '#e04a4a'); rect(g, x + 1, y - 1, 1, 1, '#e04a4a');
  if (Math.sin(t * 3) > 0.5) px(g, x, y - 9, C.red);
}

function debris(g: Ctx, x: number, y: number, t: number) {
  const r = rng(77);
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2 + t * 0.05, d = 3 + r() * 9;
    px(g, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, r() > 0.6 ? '#c86a40' : '#45528f');
  }
}

function embers(g: Ctx, x: number, y: number, r: number, t: number) {
  const q = rng(x * 3 + y);
  for (let i = 0; i < 10; i++) {
    const a = q() * Math.PI * 2, d = q() * r * 0.8;
    if (Math.sin(t * 3 + i) > 0) px(g, x + Math.cos(a) * d, y + Math.sin(a) * d, i % 2 ? C.red : '#ff8a3a');
  }
}

function fleetIcon(g: Ctx, x: number, y: number, c: string) {
  px(g, x + 1, y, c); px(g, x, y + 1, c); px(g, x + 1, y + 1, C.white); px(g, x + 2, y + 1, c); px(g, x + 1, y + 2, mix(c, C.ink, 0.4));
}

const LAT: Record<LatticeState, [string, string]> = {
  kite: [C.cyan, '#36a8c8'], web: [C.cyanHi, C.pinkHi], held: [C.amber, '#9a5a1a'], contested: [C.red, '#a01832'], dark: ['#45528f', '#2a3566'],
};

function lattice(g: Ctx, cx: number, cy: number, rx: number, ry: number, t: number, state: LatticeState, holder: FactionId | null, half: 'back' | 'front') {
  const [node, link] = state === 'held' && holder ? [FACTIONS[holder].color, FACTIONS[holder].dark] : LAT[state];
  const n = 16;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + t * (state === 'dark' ? 0.005 : 0.05);
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.sin(a) > 0] as const;
  });
  for (let i = 0; i < n; i++) {
    const [x0, y0, f0] = pts[i], [x1, y1, f1] = pts[(i + 1) % n];
    if ((half === 'front') !== (f0 && f1)) continue;
    if (state !== 'dark') line(g, x0, y0, x1, y1, half === 'back' ? mix(link, C.ink, 0.5) : link, 2, Math.floor(t * 6));
    if (state === 'web' && half === 'front' && f0) { const [x2, y2] = pts[(i + 4) % n]; line(g, x0, y0, x2, y2, mix(link, C.ink, 0.45), 3); }
  }
  for (const [x, y, f] of pts) {
    if ((half === 'front') !== f) continue;
    px(g, x, y, half === 'back' ? mix(node, C.ink, 0.4) : Math.sin(t * 3 + x) > 0.7 && state !== 'dark' ? C.white : node);
  }
}

