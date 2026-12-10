import { audio } from '../engine/audio';
import type { OptionDef } from '../game/story';
import { esc } from './chat';
import { readDecision } from './decide';
import { el } from './dom';

/**
 * The Council's two boxes, side by side and clearly apart:
 *
 *   WORLD CHAT      talk it over with everyone. It never votes.
 *   FINAL DECISION  what you decide, in your own words. Only this counts.
 *
 * No options are listed. The words in the decision box are read
 * (ui/decide.ts) and matched to what the Council can do; if they are unclear
 * the box asks again, if they are clear it says what it understood, and a
 * second Enter confirms. Used for both councils and for the last, personal
 * decision of 2550.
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
  /** Vera's gift: a glimpse of where a decision leads. */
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
  /** World chat: said aloud to everyone. */
  onChat?: (text: string) => void;
}

const HINT = '<span class="dim">Say it in your own words, then press <b>Enter</b>.</span>';

export class DecisionPanel {
  readonly root: HTMLElement;
  private input = el('input', 'dp-input') as HTMLInputElement;
  private chatIn = el('input', 'dp-input dp-chat-in') as HTMLInputElement;
  private hint = el('div', 'dp-hint');
  private stakeEl = el('div', 'dp-stake');
  private tallyEl = el('div', 'dp-tally');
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

    // world chat
    const talk = el('div', 'dp-col dp-talk');
    this.chatIn.type = 'text';
    this.chatIn.maxLength = 160;
    this.chatIn.placeholder = 'Say something to everyone…';
    this.chatIn.setAttribute('aria-label', 'World chat');
    const say = el('button', 'dp-send dp-say', '⏎');
    say.title = 'Send (Enter)';
    const talkRow = el('div', 'dp-row');
    talkRow.append(this.chatIn, say);
    talk.append(el('div', 'dp-label', '<i class="dp-ico">✉</i> WORLD CHAT'), talkRow, el('div', 'dp-note', 'Everyone hears this. It does not decide anything.'));
    const sendChat = () => {
      const v = this.chatIn.value.trim();
      if (!v) return;
      this.spec.onChat?.(v);
      this.chatIn.value = '';
    };
    this.chatIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
      if (e.key === 'Escape') { e.preventDefault(); this.chatIn.blur(); }
    });
    this.chatIn.addEventListener('keyup', (e) => e.stopPropagation());
    say.addEventListener('click', sendChat);

    // the decision
    const decide = el('div', 'dp-col dp-decide');
    this.input.type = 'text';
    this.input.maxLength = 160;
    this.input.spellcheck = false;
    this.input.placeholder = 'Type your decision…';
    this.input.setAttribute('aria-label', 'Final decision');
    const send = el('button', 'dp-send', '⏎');
    send.title = 'Read my answer (Enter)';
    const row = el('div', 'dp-row');
    row.append(this.input, send);
    this.ask.append(row, this.stakeEl, this.hint);
    decide.append(el('div', 'dp-label', `<i class="dp-ico">✦</i> ${spec.final ? 'YOUR FINAL DECISION' : 'FINAL DECISION'}`), this.ask, this.done, this.tallyEl);
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); void this.submit(); }
      if (e.key === 'Escape') { e.preventDefault(); this.input.blur(); }
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    this.input.addEventListener('input', () => { if (this.match && this.input.value.trim() !== this.matchedText) this.setMatch(null); });
    send.addEventListener('click', () => void this.submit());

    const cols = el('div', 'dp-cols');
    cols.append(talk, decide);
    this.root.append(el('div', 'dp-kicker', esc(spec.kicker)), el('div', 'dp-q', esc(spec.question)), cols);
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.hint.innerHTML = HINT;
    this.render();
  }

  focus() { if (!this.spec.mine()) this.input.focus(); }

  private setMatch(id: string | null) {
    this.match = id;
    if (!id) this.hint.innerHTML = HINT;
  }

  /** After an answer the Council can't read: show what kind of words it understands. */
  private example() {
    const said = this.spec.options.map((o) => `“${esc(o.label.toLowerCase())}”`);
    const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} or ${said[said.length - 1]}` : said.join('');
    return `<span class="dim dp-eg">Try something like ${list}.</span>`;
  }

  private label(id: string) { return this.spec.options.find((o) => o.id === id)?.label ?? id; }

  private async submit() {
    if (this.spec.mine() || this.reading) return;
    const text = this.input.value.trim();
    if (!text) { this.hint.innerHTML = '<span class="warn">Type what you decide.</span>'; this.input.focus(); return; }
    // Second Enter on the same words: that's the decision.
    if (this.match && text === this.matchedText) { this.cast(); return; }
    this.reading = true;
    this.hint.innerHTML = '<span class="dim reading">Reading your answer…</span>';
    const r = await readDecision(text, this.spec.options, this.spec.key, this.spec.question);
    this.reading = false;
    if (this.spec.mine()) return;
    if (!r.option) {
      this.setMatch(null);
      this.hint.innerHTML = `<span class="warn">${esc(r.clarify ?? 'Say it more plainly: what should happen?')}</span> ${this.example()}`;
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
    const seen = tally ? Object.entries(tally).filter(([, n]) => n > 0) : [];
    this.tallyEl.innerHTML = seen.length ? `⌘ So far: ${seen.map(([id, n]) => `<b>${esc(this.label(id))}</b> ${n} IP`).join(' · ')}` : '';
    this.ask.classList.toggle('hidden', !!mine);
    this.done.classList.toggle('hidden', !mine);
    if (mine) {
      this.done.innerHTML = `<div class="dp-chosen">${esc(this.label(mine.option))}${s.stake ? ` <span class="ip">${mine.points ?? 0} IP</span>` : ''}</div><div class="dim">${s.waiting()}</div>`;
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
      this.stakeEl.append(el('span', 'dp-stake-l', 'STAKE'), minus, el('b', 'dp-pts', String(this.pts)), plus, all, el('span', 'dim', `of ${max} IP`));
    }
    if (this.match) {
      const v = s.visions?.[this.match];
      this.hint.innerHTML = `Understood: <b class="ok">${esc(this.label(this.match))}</b>${s.stake ? ` with <b>${this.pts} IP</b>` : ''}. <span class="dim">Press <b>Enter</b> again to confirm, or type something else.</span>`;
      if (v) {
        const vb = el('button', 'dp-vision', `${s.mark ?? '◉'} VISION`);
        vb.title = 'Your gift: glimpse where this leads';
        vb.onclick = (e) => { e.stopPropagation(); s.onVision?.(v); };
        this.hint.append(' ', vb);
      }
    }
  }
}
