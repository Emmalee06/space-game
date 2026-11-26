import { dominantFaction, type GameState } from '../core';
import { FACTION_IDS } from '../core/types';
import {
  PALETTE, VIEW_H, VIEW_W, animate, createPixelCanvas, drawTwinklers, glow, line, makeTwinklers, planet, px, rect, renderNebula, ring,
} from './pixel';
import { mix } from './portrait';

const SUN = { x: -36, y: 118, r: 52 };

/**
 * The strategic map: "an invisible map of power". Each world gets an
 * influence ring split by faction share. Purely a view of GameState: it
 * never mutates it. Future: zoom/pan, fleets moving along lanes, a 3D view.
 */
export class SolarMap {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bg: HTMLCanvasElement;
  private stars = makeTwinklers(VIEW_W, VIEW_H, 40, 99);
  private stop: () => void;
  selected: string | null = null;
  hover: string | null = null;

  constructor(private getState: () => GameState) {
    const { canvas, ctx } = createPixelCanvas();
    this.canvas = canvas;
    this.ctx = ctx;
    this.bg = renderNebula(VIEW_W, VIEW_H, 7);
    this.stop = animate(12, (t) => this.draw(t));
  }

  destroy() {
    this.stop();
  }

  /** Convert a mouse event to a location id (or null). */
  hitTest(ev: MouseEvent): string | null {
    const rectEl = this.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rectEl.left) / rectEl.width) * VIEW_W;
    const y = ((ev.clientY - rectEl.top) / rectEl.height) * VIEW_H;
    let best: string | null = null, bestD = Infinity;
    for (const l of Object.values(this.getState().locations)) {
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < l.radius + 8 && d < bestD) { best = l.id; bestD = d; }
    }
    return best;
  }

  private draw(t: number) {
    const s = this.getState();
    const ctx = this.ctx;
    ctx.drawImage(this.bg, 0, 0);
    drawTwinklers(ctx, this.stars, t);

    // Sun + orbit guides.
    glow(ctx, SUN.x, SUN.y, SUN.r, SUN.r + 26, '#ff9a4a', 0.5);
    planet(ctx, SUN.x, SUN.y, SUN.r, ['#fff4c0', '#ffc94a', '#ff7a2a'], { light: [0.2, 0, 1] });
    for (const r of [110, 145, 205, 270, 330, 390]) ring(ctx, SUN.x, SUN.y, r, '#241a44', 2, Math.floor(t * 2));

    // Lanes.
    const locs = s.locations;
    const drawn = new Set<string>();
    for (const l of Object.values(locs)) {
      for (const id of l.links) {
        const key = [l.id, id].sort().join('-');
        if (drawn.has(key)) continue;
        drawn.add(key);
        const o = locs[id];
        const a = dominantFaction(l), b = dominantFaction(o);
        const color = a && a === b ? mix(s.factions[a].color, PALETTE.void, 0.45) : '#4a3f7a';
        line(ctx, l.x, l.y, o.x, o.y, color, 3, Math.floor(t * 4));
      }
    }

    // Worlds.
    for (const l of Object.values(locs)) {
      const ruined = l.habitability === 'ruined';
      const pal: [string, string, string] = ruined
        ? ['#6a6070', '#3a3040', '#1a1420']
        : l.habitability === 'scarred'
          ? [mix(l.palette[0], '#5a3040', 0.4), mix(l.palette[1], '#3a1a2a', 0.4), mix(l.palette[2], '#1a0a14', 0.4)]
          : l.palette;
      // Influence ring, split by faction share.
      const total = FACTION_IDS.reduce((a, f) => a + l.influence[f], 0);
      if (total > 0 && !ruined) {
        const rr = l.radius + 3, steps = Math.round(rr * 8);
        let acc = 0;
        const shares = FACTION_IDS.map((f) => ({ f, end: (acc += l.influence[f] / total) }));
        for (let i = 0; i < steps; i++) {
          const frac = i / steps;
          const f = shares.find((x) => frac <= x.end)?.f ?? FACTION_IDS[0];
          const a = frac * Math.PI * 2 - Math.PI / 2;
          px(ctx, l.x + Math.cos(a) * rr, l.y + Math.sin(a) * rr, s.factions[f].color);
        }
      }
      planet(ctx, l.x, l.y, l.radius, pal, { bands: l.kind === 'planet', seed: l.x * 31 + l.y });
      if (ruined) {
        line(ctx, l.x - l.radius, l.y - l.radius, l.x + l.radius, l.y + l.radius, PALETTE.red);
        line(ctx, l.x - l.radius, l.y + l.radius, l.x + l.radius, l.y - l.radius, PALETTE.red);
      }
      // Safety zone: the loophole, made visible.
      if (l.safetyZone) ring(ctx, l.x, l.y, l.radius + 8, s.factions[l.safetyZone].color, 2, Math.floor(t * 3));
      // Installations (public ones; your own hidden ones show as hollow).
      let ix = l.x + l.radius + 5;
      for (const inst of l.installations) {
        if (inst.hidden && inst.factionId !== s.playerFactionId) continue;
        const c = s.factions[inst.factionId].color;
        if (inst.type === 'military') { px(ctx, ix, l.y - 1, c); rect(ctx, ix - 1, l.y, 3, 1, c); if (inst.hidden) px(ctx, ix, l.y, PALETTE.void); }
        else if (inst.type === 'research') { rect(ctx, ix - 1, l.y - 1, 3, 3, c); px(ctx, ix, l.y, PALETTE.void); }
        else rect(ctx, ix, l.y - 1, 1, 3, c);
        ix += 4;
      }
      // Selection brackets.
      if (this.selected === l.id || this.hover === l.id) {
        const r = l.radius + 6 + (this.selected === l.id ? Math.round(Math.sin(t * 6)) : 0);
        const c = this.selected === l.id ? PALETTE.cyan : '#8a80c0';
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const cx = l.x + sx * r, cy = l.y + sy * r;
          rect(ctx, cx - (sx > 0 ? 2 : 0), cy, 3, 1, c);
          rect(ctx, cx, cy - (sy > 0 ? 2 : 0), 1, 3, c);
        }
      }
    }

    // Tension vignette: the System gets redder as war approaches.
    if (s.tension > 60) {
      const k = (s.tension - 60) / 40;
      for (let y = 0; y < VIEW_H; y += 1) for (let x = 0; x < VIEW_W; x += 1) {
        const edge = Math.min(x, y, VIEW_W - 1 - x, VIEW_H - 1 - y);
        if (edge < 10 * k && ((x + y + Math.floor(t * 4)) % 4 === 0)) px(ctx, x, y, '#5a0a24');
      }
    }
  }
}
