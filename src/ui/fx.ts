import { audio } from '../engine/audio';
import { el, sleep } from './dom';
import { esc } from './chat';

/**
 * Small pieces of HUD theatre: the exploration countdown, speech bubbles over
 * people's heads (sharp DOM text, never painted into the pixels), and the
 * discovery card that pops when you find something.
 */

/** The big clock at the top: quiet at first, then louder as the Council draws near. */
export class Countdown {
  readonly root = el('div', 'countdown hidden');
  private digits = el('div', 'cd-digits');
  private label = el('div', 'cd-label');
  private pips = el('div', 'cd-pips');
  private lastSec = -1;

  constructor() { this.root.append(this.label, this.digits, this.pips); }

  hide() { this.root.classList.add('hidden'); this.lastSec = -1; }

  /** ms left (null = untimed), and who has taken their seat. */
  show(ms: number | null, seats: { color: string; seated: boolean; name: string }[]) {
    this.root.classList.remove('hidden');
    this.pips.innerHTML = seats.map((p) => `<i class="${p.seated ? 'on' : ''}" style="--fc:${p.color}" title="${esc(p.name)}${p.seated ? ' · seated' : ''}"></i>`).join('');
    if (ms === null) { this.label.textContent = 'THE COUNCIL'; this.digits.textContent = '—'; return; }
    const sec = Math.max(0, Math.ceil(ms / 1000));
    this.root.classList.toggle('soon', sec <= 30 && sec > 10);
    this.root.classList.toggle('urgent', sec <= 10);
    this.label.textContent = sec > 0 ? 'THE COUNCIL CONVENES IN' : 'THE COUNCIL CONVENES';
    this.digits.textContent = sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : 'NOW';
    if (sec !== this.lastSec) {
      if (this.lastSec > 0 && sec <= 10 && sec > 0) audio.sfx('tick', 1 + (10 - sec) * 0.05);
      if (this.lastSec > 30 && sec <= 30) audio.sfx('alarm');
      this.lastSec = sec;
    }
  }
}

export interface BubbleSpec {
  key: string; x: number; y: number; text: string; color: string;
  /** Raised this many units on a stem (so neighbours at a table don't collide). */
  lift?: number;
  /** Narrower, for the Council table. */
  narrow?: boolean;
}

/** Speech bubbles over heads. Positions are in overlay units (640x360). */
export class Bubbles {
  readonly root = el('div', 'bubbles');
  private nodes = new Map<string, HTMLElement>();

  set(list: BubbleSpec[]) {
    const keep = new Set(list.map((b) => b.key));
    for (const [k, n] of this.nodes) if (!keep.has(k)) { n.remove(); this.nodes.delete(k); }
    for (const b of list) {
      let n = this.nodes.get(b.key);
      if (!n) { n = el('div', 'bubble'); this.root.appendChild(n); this.nodes.set(b.key, n); }
      const text = b.text.length > 90 ? `${b.text.slice(0, 88)}…` : b.text;
      if (n.dataset.t !== text) { n.dataset.t = text; n.textContent = text; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); }
      n.style.setProperty('--fc', b.color);
      n.style.setProperty('--lift', `calc(var(--u) * ${(b.lift ?? 0).toFixed(1)})`);
      n.classList.toggle('lifted', !!b.lift);
      n.classList.toggle('narrow', !!b.narrow);
      n.style.left = `calc(var(--u) * ${Math.max(60, Math.min(580, b.x)).toFixed(1)})`;
      n.style.top = `calc(var(--u) * ${Math.max(24, b.y - (b.lift ?? 0)).toFixed(1)})`;
    }
  }
}

export interface Discovery {
  kicker: string; title: string; text: string; pts: number; color?: string; kind?: 'find' | 'gift';
  /** An item's glyph, or a portrait (the gift reveal). */
  icon?: string; portrait?: HTMLCanvasElement;
  /** A last dim line. */
  foot?: string;
  /** Stay until clicked (long texts). */
  hold?: boolean;
}

/** "You found something": a burst, the name, what it is, and the Influence it earned. */
export async function discoveryCard(parent: HTMLElement, d: Discovery) {
  const card = el('div', `discovery no-advance ${d.kind ?? 'find'}`);
  if (d.color) card.style.setProperty('--fc', d.color);
  card.innerHTML = `
    <div class="dc-burst"></div>
    <div class="dc-sparks">${Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg;--d:${(i % 3) * 0.07}s;--r:${54 + (i % 4) * 9}"></i>`).join('')}</div>
    <div class="dc-body">
      <div class="dc-kicker">${esc(d.kicker)}</div>
      ${d.portrait ? '<div class="dc-portrait"></div>' : d.icon ? `<div class="dc-icon">${esc(d.icon)}</div>` : ''}
      <div class="dc-title">${esc(d.title)}</div>
      ${d.text ? `<div class="dc-text">${esc(d.text)}</div>` : ''}
      ${d.pts ? `<div class="dc-pts"><span class="dc-plus">+${d.pts}</span> Influence Point${d.pts === 1 ? '' : 's'}</div>` : ''}
      ${d.foot ? `<div class="dc-foot">${esc(d.foot)}</div>` : ''}
      <div class="dc-close">${d.hold ? 'click to continue' : ''}</div>
    </div>`;
  if (d.portrait) { d.portrait.className = 'dc-face'; card.querySelector('.dc-portrait')!.appendChild(d.portrait); }
  parent.appendChild(card);
  audio.sfx(d.kind === 'gift' ? 'chord' : 'reveal');
  if (d.pts) setTimeout(() => audio.sfx('coin'), 380);
  let done = false;
  const close = () => { done = true; };
  card.addEventListener('pointerdown', close);
  const key = (e: KeyboardEvent) => { if (['Space', 'Enter', 'KeyE', 'Escape'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); close(); } };
  // keys close it only after a moment (so a key held from before doesn't); if it
  // was already clicked away by then, the listener is never added at all
  const arm = window.setTimeout(() => { if (!done) window.addEventListener('keydown', key, true); }, 600);
  // long enough to read: a little longer for a longer text
  const ms = d.hold ? Infinity : Math.min(9000, 3600 + (d.text.length + d.title.length) * 35);
  for (let t = 0; t < ms && !done; t += 100) await sleep(100);
  clearTimeout(arm);
  window.removeEventListener('keydown', key, true);
  card.classList.add('leaving');
  await sleep(320);
  card.remove();
}
