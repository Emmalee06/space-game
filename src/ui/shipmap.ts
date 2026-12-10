import { AREAS } from '../world/ship';
import { el } from './dom';

/**
 * The ship map, bottom left: the Elysium's two decks as a small plan. Where you
 * are, the halls you have seen, the ones you haven't (dashed), the sealed crew
 * quarters, the Council Chamber (pink, with a star), and the other delegates as
 * coloured dots. Only the ship: there is no galaxy here.
 */

interface Box { x: number; y: number; w: number; h: number; short: string }

// Plan coordinates (viewBox 96 x 62). Deck 1 above, deck 2 below, the lift between.
const BOX: Record<string, Box> = {
  council: { x: 34, y: 3, w: 26, h: 10, short: 'COUNCIL' },
  bridge: { x: 2, y: 15, w: 23, h: 10, short: 'BRIDGE' },
  concourse: { x: 27, y: 15, w: 40, h: 10, short: 'CONCOURSE' },
  observatory: { x: 69, y: 15, w: 24, h: 10, short: 'OBSERV.' },
  engineering: { x: 18, y: 37, w: 29, h: 10, short: 'ENGINES' },
  lower: { x: 49, y: 37, w: 37, h: 10, short: 'CREW RING' },
  quarters: { x: 55, y: 50, w: 17, h: 10, short: 'QUARTERS' },
  garden: { x: 74, y: 50, w: 17, h: 10, short: 'GARDEN' },
};
const LINKS: [number, number, number, number, string?][] = [
  [25, 20, 27, 20], [67, 20, 69, 20], [47, 12, 47, 15],
  [59.5, 25, 59.5, 37, 'lift'],
  [47, 42, 49, 42], [63.5, 47, 63.5, 50], [80.5, 47, 80.5, 50],
];

export interface MapDot { area: string; x: number; color: string; me?: boolean }

export class ShipMap {
  readonly root = el('div', 'shipmap no-advance');
  private svg: SVGSVGElement;
  private label = el('div', 'shipmap-label');
  private key = '';

  constructor() {
    const ns = 'http://www.w3.org/2000/svg';
    this.svg = document.createElementNS(ns, 'svg');
    this.svg.setAttribute('viewBox', '0 0 96 62');
    this.root.append(this.svg, this.label);
  }

  /** Redraw: the plan changes only when you move room or discover one; the dots every call. */
  update(here: string, visited: Set<string>, locked: Set<string>, dots: MapDot[]) {
    const key = `${here}|${[...visited].sort().join(',')}|${[...locked].join(',')}`;
    if (key !== this.key) {
      this.key = key;
      const rooms = Object.entries(BOX).map(([id, b]) => {
        const cls = ['room', id === here ? 'here' : visited.has(id) ? 'seen' : 'unknown', id === 'council' ? 'council' : '', locked.has(id) ? 'locked' : ''].join(' ');
        const glyph = id === 'council' ? `<path class="star" d="M${b.x + b.w / 2} ${b.y - 3.2} l0.9 1.9 2 .3 -1.45 1.4 .35 2 -1.8 -.95 -1.8 .95 .35 -2 -1.45 -1.4 2 -.3z"/>`
          : locked.has(id) ? `<path class="lock" d="M${b.x + b.w - 5} ${b.y + 4.5} h3.4 v3 h-3.4z M${b.x + b.w - 4.4} ${b.y + 4.5} v-1 a1.1 1.1 0 0 1 2.2 0 v1"/>` : '';
        const name = id === here || visited.has(id) || id === 'council' ? b.short : '?';
        return `<g class="${cls}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="1.6"/><text x="${b.x + 2}" y="${b.y + b.h - 3.2}">${name}</text>${glyph}</g>`;
      }).join('');
      const links = LINKS.map(([x1, y1, x2, y2, k]) => `<line class="link${k ? ` ${k}` : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join('');
      this.svg.innerHTML = `${links}${rooms}<g class="dots"></g>`;
      const a = AREAS[here];
      this.label.innerHTML = a ? `<b>${a.name}</b> <span>${a.deck}</span>` : '';
    }
    const g = this.svg.querySelector('.dots')!;
    g.innerHTML = dots.map((d) => {
      const b = BOX[d.area];
      const w = AREAS[d.area]?.w ?? 480;
      if (!b) return '';
      const x = b.x + 1.5 + Math.max(0, Math.min(1, d.x / w)) * (b.w - 3);
      return `<circle class="${d.me ? 'me' : 'peer'}" cx="${x.toFixed(1)}" cy="${b.y + b.h / 2 - 1}" r="${d.me ? 1.7 : 1.3}" fill="${d.color}"/>`;
    }).join('');
  }
}

/**
 * Which way is the Council Chamber from a hall, for the signs on the walls:
 * the door (by its x in that hall) that leads one step closer.
 */
export function towardCouncil(area: string): { x: number; kind: string } | null {
  if (area === 'council') return null;
  const prev = new Map<string, string>([['council', '']]);
  const queue = ['council'];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const d of AREAS[cur].doors) if (!prev.has(d.to)) { prev.set(d.to, cur); queue.push(d.to); }
  }
  const next = prev.get(area);
  const door = next ? AREAS[area].doors.find((d) => d.to === next) : null;
  return door ? { x: door.x, kind: door.kind } : null;
}
