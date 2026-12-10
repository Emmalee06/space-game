import { audio } from '../engine/audio';
import type { OptionDef } from '../game/story';
import { esc } from './chat';
import { readDecision } from './decide';
import { el } from './dom';

/**
 * The Council's decision box. The options are listed, not buttons: the
 * delegate types what they want ("reject them", "let them in, they need us")
 * and the words are read (ui/decide.ts) and matched to an option. If the words
 * are unclear the box asks again; if they are clear it shows what it
 * understood, and Enter casts the vote. Only this box votes: world chat never
 * does. Used for both councils and for the last, personal decision of 2550.
 */

export interface PanelSpec {
  kicker: string;
  question: string;
  options: OptionDef[];
  /** The decision's vocabulary key (C1, A, B, A1, A2, B1, B2). */
  key: string;
  final?: boolean;
  /** Council only: how many Influence Points to commit. */
  stake?: { pp: () => number; start: number } | null;
  /** Vera's gift: a glimpse of each option's future. */
  visions?: Record<string, string> | null;
  mark?: string;
  /** Mimi's gift: running totals. */
  tally?: () => Record<string, number> | null;
  /** The decision already made (after casting, or after a reload). */
  mine: () => { option: string; points?: number } | null;
  waiting: () => string;
  onLean?: (option: string) => void;
  onCast: (option: string, points: number) => void;
  onVision?: (text: string) => void;
}

export class DecisionPanel {
  readonly root: HTMLElement;
  private rows = new Map<string, HTMLElement>();
  private input = el('input', 'dp-input') as HTMLInputElement;
  private hint = el('div', 'dp-hint');
  private stakeEl = el('div', 'dp-stake');
  private ask = el('div', 'dp-ask');
  private done = el('div', 'dp-done hidden');
  private match: string | null = null;
  private matchedText = '';
  private leaned = false;
  private reading = false;
  private pts: number;

  constructor(private spec: PanelSpec) {
    this.root = el('div', `panel decision no-advance${spec.final ? ' final' : ''}`);
    this.pts = spec.stake?.start ?? 0;
    const opts = el('div', 'dp-opts');
    spec.options.forEach((o, i) => {
      const row = el('div', 'dp-opt', `<span class="dp-n">${i + 1}</span><div class="dp-o"><b>${esc(o.label)}</b><small>${esc(o.blurb)}</small></div><span class="dp-tally"></span>`);
      const v = spec.visions?.[o.id];
      if (v) {
        const vb = el('button', 'dp-vision', `${spec.mark ?? '◉'} VISION`);
        vb.title = 'Your gift: glimpse where this leads';
        vb.onclick = (e) => { e.stopPropagation(); spec.onVision?.(v); };
        row.appendChild(vb);
      }
      opts.appendChild(row);
      this.rows.set(o.id, row);
    });
    this.input.type = 'text';
    this.input.maxLength = 160;
    this.input.spellcheck = false;
    this.input.placeholder = spec.final ? 'Type your decision… e.g. "I’ll negotiate"' : `Type your decision… e.g. "${spec.key === 'C1' ? 'let them in' : 'I say we ' + spec.options[0].label.split(' ')[0].toLowerCase()}"`;
    this.input.setAttribute('aria-label', 'Your decision');
    const send = el('button', 'dp-send', '⏎');
    send.title = 'Read my answer (Enter)';
    const row = el('div', 'dp-row');
    row.append(this.input, send);
    this.ask.append(el('div', 'dp-label', spec.final ? 'YOUR DECISION · only this box decides' : 'YOUR VOTE · only this box counts, chat never does'), row, this.stakeEl, this.hint);
    this.root.append(el('div', 'dp-kicker', esc(spec.kicker)), el('div', 'dp-q', esc(spec.question)), opts, this.ask, this.done);
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); void this.submit(); }
      if (e.key === 'Escape') { e.preventDefault(); this.input.blur(); }
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    this.input.addEventListener('input', () => { if (this.match && this.input.value.trim() !== this.matchedText) this.setMatch(null); });
    send.addEventListener('click', () => void this.submit());
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.hint.innerHTML = '<span class="dim">Say it in your own words, then press <b>Enter</b>.</span>';
    this.render();
  }

  focus() { if (!this.spec.mine()) this.input.focus(); }

  private setMatch(id: string | null) {
    this.match = id;
    for (const [k, r] of this.rows) r.classList.toggle('match', k === id);
    if (!id) this.hint.innerHTML = '<span class="dim">Say it in your own words, then press <b>Enter</b>.</span>';
  }

  private label(id: string) { return this.spec.options.find((o) => o.id === id)?.label ?? id; }

  private async submit() {
    if (this.spec.mine() || this.reading) return;
    const text = this.input.value.trim();
    if (!text) { this.hint.innerHTML = '<span class="warn">Type what you want the Council to do.</span>'; this.input.focus(); return; }
    // Second Enter on the same words: that's the vote.
    if (this.match && text === this.matchedText) { this.cast(); return; }
    this.reading = true;
    this.hint.innerHTML = '<span class="dim reading">Reading your answer…</span>';
    const r = await readDecision(text, this.spec.options, this.spec.key, this.spec.question);
    this.reading = false;
    if (this.spec.mine()) return;
    if (!r.option) {
      this.setMatch(null);
      this.hint.innerHTML = `<span class="warn">${esc(r.clarify ?? 'Which option do you mean?')}</span>`;
      audio.sfx('glitch', 1.4);
      this.input.focus();
      this.input.select();
      return;
    }
    if (this.spec.stake && r.stake !== null) this.pts = r.stake === 'all' ? this.spec.stake.pp() : Math.max(0, Math.min(this.spec.stake.pp(), r.stake));
    this.matchedText = text;
    this.setMatch(r.option);
    if (!this.leaned) { this.leaned = true; this.spec.onLean?.(r.option); }
    audio.sfx('select');
    this.render();
    this.input.focus();
  }

  private cast() {
    const id = this.match;
    if (!id) return;
    this.spec.onCast(id, this.spec.stake ? this.pts : 0);
    this.input.disabled = true;
    audio.sfx('confirm');
  }

  /** Refresh what changes with the shared state: totals, the stake's limit, done. */
  render() {
    const s = this.spec;
    const mine = s.mine();
    const tally = s.tally?.() ?? null;
    for (const [id, r] of this.rows) {
      (r.querySelector('.dp-tally') as HTMLElement).textContent = tally ? `⌘ ${tally[id] ?? 0} IP so far` : '';
      r.classList.toggle('chosen', mine?.option === id);
    }
    this.ask.classList.toggle('hidden', !!mine);
    this.done.classList.toggle('hidden', !mine);
    if (mine) {
      this.done.innerHTML = `<div class="dp-label">${s.final ? 'YOUR DECISION' : 'YOUR VOTE'}</div><div class="dp-chosen">${esc(this.label(mine.option))}${s.stake ? ` <span class="ip">${mine.points ?? 0} IP</span>` : ''}</div><div class="dim">${s.waiting()}</div>`;
      return;
    }
    if (s.stake) {
      const max = s.stake.pp();
      this.pts = Math.max(0, Math.min(max, this.pts));
      this.stakeEl.innerHTML = '';
      const minus = el('button', 'mini', '−'), plus = el('button', 'mini', '+'), all = el('button', 'mini', 'ALL');
      minus.onclick = () => { this.pts = Math.max(0, this.pts - 1); audio.sfx('select'); this.render(); };
      plus.onclick = () => { this.pts = Math.min(max, this.pts + 1); audio.sfx('select'); this.render(); };
      all.onclick = () => { this.pts = max; audio.sfx('select'); this.render(); };
      this.stakeEl.append(el('span', 'dp-stake-l', 'STAKE'), minus, el('b', 'dp-pts', String(this.pts)), plus, all, el('span', 'dim', `of ${max} IP · staked points are spent`));
    }
    if (this.match) this.hint.innerHTML = `Understood: <b class="ok">${esc(this.label(this.match))}</b>${s.stake ? ` with <b>${this.pts} IP</b>` : ''}. <span class="dim">Press <b>Enter</b> to ${s.final ? 'decide' : 'cast your vote'}, or type something else.</span>`;
  }
}
