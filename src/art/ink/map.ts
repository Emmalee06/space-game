import { HH, HW, mix, type Ctx } from '../../engine/paint';
import type { Scene } from '../../engine/stage';
import { FACTIONS } from '../../game/factions';
import { controller } from '../../game/map';
import type { FactionId, GameState, LatticeState, NodeId } from '../../game/types';
import { FACTION_IDS } from '../../game/types';
import { cel, fill, glow, line, oval, poly, rand, render, sparkle, type Pt } from './ink';
import { INK as K, MASTER } from './pal';
import { drawTwinkles, halo, paintSky, planetSprite, twinkles, type PlanetKind } from './space';

/**
 * The strategy map, painted: the solar system as an illuminated chart.
 * Game coordinates stay in the 480x270 rules space; everything is drawn at 2x.
 * Purely a view of GameState. Selection and targeting live in `ui`, set by the game view.
 */

const S = 2;
const LOOK: Record<NodeId, { kind: PlanetKind | 'station'; r: number; seed: number; ring?: boolean }> = {
  terra: { kind: 'terra', r: 14, seed: 11 },
  luna: { kind: 'moon', r: 6, seed: 12 },
  vanta: { kind: 'city', r: 12, seed: 13 },
  foundry: { kind: 'foundry', r: 10, seed: 14 },
  ceres: { kind: 'station', r: 9, seed: 15 },
  mire: { kind: 'mire', r: 12, seed: 16 },
  europa: { kind: 'ice', r: 8, seed: 17 },
  deep: { kind: 'giant', r: 22, seed: 18 },
  titan: { kind: 'amber', r: 9, seed: 19 },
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

/** The Ceres Exchange: a ring station with a docking spine. */
function stationSprite(R: number) {
  return render(R * 4, R * 4, 1, (g) => {
    const c = R * 2;
    g.strokeStyle = K.sl1; g.lineWidth = R * 0.32; g.beginPath(); g.ellipse(c, c, R * 1.25, R * 0.45, -0.25, Math.PI, Math.PI * 2); g.stroke();
    cel(g, poly([[c - R * 0.18, c - R * 1.2], [c + R * 0.18, c - R * 1.2], [c + R * 0.22, c + R * 1.2], [c - R * 0.22, c + R * 1.2]]), { base: K.sl3, shade: K.sl1, light: K.peri2 }, [R * 0.12, 0]);
    cel(g, oval(c, c, R * 0.5, R * 0.42), { base: K.sl2, shade: K.sl0, light: K.peri0 }, [R * 0.15, R * 0.12], [-R * 0.06, -R * 0.06]);
    g.fillStyle = K.amber; for (let i = -2; i <= 2; i++) g.fillRect(c + i * R * 0.16 - 1, c - 1, 2, 2);
    g.strokeStyle = K.sl3; g.lineWidth = R * 0.32; g.beginPath(); g.ellipse(c, c, R * 1.25, R * 0.45, -0.25, 0, Math.PI); g.stroke();
    g.strokeStyle = K.peri3; g.lineWidth = 1.2; g.beginPath(); g.ellipse(c, c - R * 0.1, R * 1.2, R * 0.4, -0.25, 0.2, Math.PI - 0.2); g.stroke();
    g.fillStyle = K.tq6; for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI; g.fillRect(c + Math.cos(a - 0.25) * R * 1.25 - 1, c + Math.sin(a) * R * 0.45 - Math.cos(a) * R * 0.3 - 1, 2, 2); }
  }, { pal: MASTER, outline: K.void, outlineMix: 1 });
}

function worldKey(id: NodeId, s: GameState) {
  return `${id}:${id === 'mire' && s.flags.mireDrained ? 'd' : ''}${s.nodes[id].scarred ? 's' : ''}${id === 'vanta' && s.lattice === 'dark' ? 'k' : ''}`;
}

const LAT: Record<LatticeState, [string, string]> = {
  kite: [K.tq6, K.tq3], web: [K.white, K.pk5], held: [K.amber, K.ember], contested: [K.pink, K.pk1], dark: [K.sl2, K.sl0],
};

export function mapHD(getState: () => GameState | null) {
  let sky: HTMLCanvasElement | null = null;
  const worlds = new Map<string, HTMLCanvasElement>();
  const tw = twinkles(404, 70);
  const ui: MapUI = { selected: null, hover: null, targets: [], queued: [], strikes: [], me: null };
  const traffic = Array.from({ length: 14 }, (_, i) => { const r = rand(i + 900); return { off: r(), sp: 0.03 + r() * 0.05, lane: Math.floor(r() * 100) }; });

  const world = (id: NodeId, s: GameState) => {
    const k = worldKey(id, s);
    let cv = worlds.get(k);
    if (!cv) {
      const L = LOOK[id], R = L.r * S * 1.25;
      cv = L.kind === 'station' ? stationSprite(R)
        : planetSprite(L.kind, R, L.seed, { light: Math.PI - 0.35, scar: s.nodes[id].scarred, drained: id === 'mire' && s.flags.mireDrained, dark: id === 'vanta' && s.lattice === 'dark', ring: id === 'titan' });
      worlds.set(k, cv);
    }
    return cv;
  };

  const scene: Scene & { hd: true; ui: MapUI; hit: (x: number, y: number) => NodeId | null } = {
    hd: true,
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
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW, HH, {
          seed: 4242, width: 110, stars: 1100, dust: 1.4,
          flow: [[-40, 520], [240, 420], [520, 300], [760, 200], [1000, 80]],
          cols: [K.vb1, K.vb2, K.vb3, K.periwinkle, K.peri3, K.phlox],
          core: K.phlox2,
          flow2: [[700, -40], [820, 60], [1000, 120]], cols2: [K.ph3, K.at2, K.vb2],
          extra: (b) => {
            // the sun, off the left edge, warming the inner system
            glow(b, -70, 300, 420, K.ember, 0.28);
            glow(b, -70, 300, 200, K.amber, 0.55);
            glow(b, -70, 300, 110, K.cream, 0.9);
            // orbit guides: fine chart arcs around the sun
            for (const r of [300, 460, 640, 840]) { b.globalAlpha = 0.5; b.strokeStyle = K.ph3; b.lineWidth = 1.5; b.beginPath(); b.ellipse(-120, 300, r, r * 0.9, 0, -0.9, 0.9); b.stroke(); }
            b.globalAlpha = 1;
          },
        });
      }
      g.drawImage(sky, 0, 0);
      drawTwinkles(g, tw, t);
      halo(g, -70, 300, 150 + Math.sin(t * 0.8) * 6, K.amber, 0.06, 3);
      const s = getState();
      if (!s) return;
      const P = (id: NodeId): Pt => [s.nodes[id].x * S, s.nodes[id].y * S];

      // Lanes: fine double lines, tinted by whoever holds both ends, with a moving dash
      const drawn = new Set<string>();
      const lanes: [NodeId, NodeId][] = [];
      for (const n of Object.values(s.nodes)) for (const l of n.links) {
        const k = [n.id, l].sort().join('-');
        if (drawn.has(k)) continue;
        drawn.add(k); lanes.push([n.id, l]);
        const o = s.nodes[l];
        const a = controller(n), b = controller(o);
        const col = n.lost || o.lost ? K.rust2 : a && a === b ? FACTIONS[a].color : K.periwinkle;
        const [x0, y0] = P(n.id), [x1, y1] = P(l);
        g.globalAlpha = 0.25; line(g, [[x0, y0], [x1, y1]], 5, col); g.globalAlpha = 0.75; line(g, [[x0, y0], [x1, y1]], 1.5, col); g.globalAlpha = 1;
        g.save(); g.setLineDash([3, 9]); g.lineDashOffset = -t * 12; g.strokeStyle = mix(col, K.white, 0.5); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.restore();
      }
      // Trade traffic along the lanes
      for (const tr of traffic) {
        const [a, b] = lanes[tr.lane % lanes.length];
        const A = s.nodes[a], B = s.nodes[b];
        if (A.lost || B.lost) continue;
        const k = (t * tr.sp + tr.off) % 1;
        const x = (A.x + (B.x - A.x) * k) * S, y = (A.y + (B.y - A.y) * k) * S;
        const ctrl = controller(A) ?? controller(B);
        const c = ctrl ? FACTIONS[ctrl].color : K.white;
        halo(g, x, y, 5, c, 0.12, 2); g.fillStyle = c; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); g.fillStyle = K.white; g.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
      const [tx, ty] = P('terra');
      lattice(g, tx + 36, ty - 60, 112, 40, t, s.lattice, s.latticeHolder, 'back');
      // Worlds
      for (const n of Object.values(s.nodes)) {
        const L = LOOK[n.id], R = L.r * S * 1.25, [x, y] = P(n.id);
        if (ui.targets.includes(n.id)) halo(g, x, y, R + 22 + Math.sin(t * 5) * 3, K.tq6, 0.1, 3);
        // influence ring: each power's share as an arc in its colour
        const total = FACTION_IDS.reduce((a, f) => a + n.influence[f], 0);
        if (total > 0 && !n.lost) {
          const rr = R + 9;
          g.strokeStyle = K.void; g.lineWidth = 6; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.stroke();
          let a0 = -Math.PI / 2;
          for (const f of FACTION_IDS) {
            const share = n.influence[f] / total;
            if (share <= 0) continue;
            const a1 = a0 + share * Math.PI * 2;
            g.strokeStyle = FACTIONS[f].color; g.lineWidth = 3.5; g.beginPath(); g.arc(x, y, rr, a0 + 0.04, a1 - 0.04); g.stroke();
            a0 = a1;
          }
        }
        if (n.lost) debris(g, x, y, t);
        else {
          glow(g, x, y, R * 1.8, n.id === 'mire' ? K.turq : n.id === 'vanta' ? K.pink : K.periwinkle, 0.12);
          const cv = world(n.id, s);
          const bob = L.kind === 'station' ? Math.sin(t * 0.8) * 1.5 : 0;
          g.drawImage(cv, Math.round(x - cv.width / 2), Math.round(y - cv.height / 2 + bob));
        }
        if (n.scarred && !n.lost) for (let i = 0; i < 6; i++) { const r = rand(i + x); if (Math.sin(t * 3 + i) > 0.3) sparkle(g, x + (r() - 0.5) * R * 1.4, y + (r() - 0.5) * R * 1.4, 2, K.ember, K.cream); }
        // Fleets: little craft in formation beneath the world
        let gx = x - 22;
        for (const f of FACTION_IDS) {
          const k = Math.min(n.garrison[f], 4);
          for (let i = 0; i < k; i++) { fleetIcon(g, gx, y + R + 18 + (i % 2) * 2, FACTIONS[f].color); gx += 10; }
        }
        // Selection: corner brackets in phlox, pulsing when selected
        if (ui.selected === n.id || ui.hover === n.id) {
          const sel = ui.selected === n.id;
          const r = R + 18 + (sel ? Math.round(Math.sin(t * 6) * 2) : 0);
          const c = sel ? K.white : K.phlox;
          if (sel) halo(g, x, y, r + 6, K.phlox, 0.06, 2);
          g.fillStyle = c;
          for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const cx = Math.round(x + sx * r), cy = Math.round(y + sy * r);
            g.fillRect(sx > 0 ? cx - 8 : cx, cy, 9, 2);
            g.fillRect(cx, sy > 0 ? cy - 8 : cy, 2, 9);
          }
        }
        // Your queued orders: small gem markers
        ui.queued.filter((q) => q.node === n.id).forEach((q, i) => {
          const qx = x + R + 10 + i * 12, qy = y - R - 8;
          const c = q.kind === 'strike' ? K.pink : q.kind === 'sabotage' ? K.verbena : K.tq6;
          fill(g, poly([[qx, qy - 6], [qx + 5, qy], [qx, qy + 6], [qx - 5, qy]]), K.void);
          fill(g, poly([[qx, qy - 4], [qx + 3, qy], [qx, qy + 4], [qx - 3, qy]]), c);
          g.fillStyle = K.white; g.fillRect(qx - 1, qy - 3, 1, 2);
        });
      }
      lattice(g, tx + 36, ty - 60, 112, 40, t, s.lattice, s.latticeHolder, 'front');
      // Strikes: a bloom of light, then shards
      for (const st of ui.strikes) {
        const age = t - st.at;
        if (age < 0 || age > 2.5) continue;
        const [x, y] = P(st.node);
        halo(g, x, y, 12 + age * 60, age < 0.4 ? K.white : K.pink, 0.18 * (1 - age / 2.5), 3);
        const r = rand(st.at * 100);
        for (let i = 0; i < 14; i++) { const a = r() * 6.28, d = age * (40 + r() * 50); sparkle(g, x + Math.cos(a) * d, y + Math.sin(a) * d, Math.max(1, Math.round(3 - age)), i % 2 ? K.pink : K.amber, K.cream); }
      }
    },
  };
  return scene;
}

function debris(g: Ctx, x: number, y: number, t: number) {
  const r = rand(77);
  for (let i = 0; i < 50; i++) {
    const a = r() * Math.PI * 2 + t * 0.05, d = 6 + r() * 18;
    g.fillStyle = r() > 0.6 ? K.rust : K.sl2;
    g.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.6), 2 + Math.floor(r() * 2), 2);
  }
  glow(g, x, y, 20, K.ember, 0.15);
}

function fleetIcon(g: Ctx, x: number, y: number, c: string) {
  // a tiny arrowhead craft with a lit core
  fill(g, poly([[x - 4, y + 3], [x, y - 4], [x + 4, y + 3], [x, y + 1]]), K.void);
  fill(g, poly([[x - 3, y + 2], [x, y - 3], [x + 3, y + 2], [x, y + 0.5]]), c);
  g.fillStyle = K.white; g.fillRect(Math.round(x), Math.round(y - 1), 1, 1);
}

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
    if (state !== 'dark') { g.globalAlpha = half === 'back' ? 0.45 : 0.9; line(g, [[x0, y0], [x1, y1]], 2, link); g.globalAlpha = 1; }
    if (state === 'web' && half === 'front' && f0) { const [x2, y2] = pts[(i + 4) % n]; g.globalAlpha = 0.4; line(g, [[x0, y0], [x2, y2]], 1, link); g.globalAlpha = 1; }
  }
  for (const [x, y, f] of pts) {
    if ((half === 'front') !== f) continue;
    const c = half === 'back' ? mix(node, K.void, 0.4) : node;
    g.fillStyle = K.void; g.fillRect(Math.round(x) - 3, Math.round(y) - 2, 7, 5);
    g.fillStyle = c; g.fillRect(Math.round(x) - 2, Math.round(y) - 1, 5, 3);
    if (half === 'front' && state !== 'dark' && Math.sin(t * 3 + x) > 0.7) sparkle(g, x, y, 3, K.white, K.white);
  }
}
