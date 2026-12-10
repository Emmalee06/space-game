import { el } from './dom';

/**
 * World chat. During play only the last five messages show (bottom left,
 * above the ship map), and they fade away five seconds after the latest one.
 * T or Enter opens the input with the whole conversation above it, scrollable;
 * Enter sends, Esc closes. While typing, the keyboard belongs to the input:
 * nothing reaches the ship, and held keys are released (see GameView).
 */

export interface ChatLine { name: string; color: string; text: string; to?: string | null; kind?: 'ai' | 'system' | 'whisper' }

const FEED_MAX = 5;
const FADE_MS = 5000;

export class ChatBox {
  readonly feed = el('div', 'chat-feed');
  readonly panel = el('div', 'chat-panel no-advance hidden');
  private history = el('div', 'chat-history');
  private input = el('input', 'chat-input') as HTMLInputElement;
  private label = el('div', 'chat-label');
  private fadeTimer = 0;
  private to: string | null = null;
  /** Called with the text and the whisper target (null = everyone). */
  onSend: ((text: string, to: string | null) => void) | null = null;
  onOpen: ((open: boolean) => void) | null = null;

  constructor() {
    this.input.maxLength = 200;
    this.input.spellcheck = false;
    this.input.setAttribute('aria-label', 'Chat message');
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = this.input.value.trim();
        if (v) this.onSend?.(v, this.to);
        this.close();
      } else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    const row = el('div', 'chat-row');
    row.append(this.input, el('span', 'chat-keys', '<b>Enter</b> send · <b>Esc</b> close'));
    this.panel.append(this.label, this.history, row);
    this.panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get isOpen() { return !this.panel.classList.contains('hidden'); }

  /** A message arrived. `live` = just now (it wakes the feed); old ones only fill the history. */
  add(c: ChatLine, live: boolean) {
    const html = `<b style="color:${c.color}">${esc(c.name)}</b>${c.to ? ` <span class="dim">→ ${esc(c.to)}</span>` : ''}<span class="msg">${esc(c.text)}</span>`;
    const cls = `chat-line${c.kind ? ` ${c.kind}` : ''}`;
    this.history.appendChild(el('div', cls, html));
    while (this.history.childElementCount > 120) this.history.firstChild!.remove();
    this.history.scrollTop = this.history.scrollHeight;
    if (!live) return;
    this.feed.appendChild(el('div', cls, html));
    while (this.feed.childElementCount > FEED_MAX) this.feed.firstChild!.remove();
    this.feed.classList.remove('faded');
    clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => this.feed.classList.add('faded'), FADE_MS);
  }

  open(to: string | null = null, toName = '') {
    this.to = to;
    this.label.innerHTML = to ? `Whisper to <b>${esc(toName)}</b> <span class="dim">(only they will see it)</span>` : 'Say it to everyone aboard';
    this.input.placeholder = to ? `Whisper to ${toName}…` : 'Type a message…';
    this.input.value = '';
    this.panel.classList.remove('hidden');
    this.feed.classList.add('hidden');
    this.history.scrollTop = this.history.scrollHeight;
    this.input.focus();
    this.onOpen?.(true);
  }

  close() {
    if (!this.isOpen) return;
    this.panel.classList.add('hidden');
    this.feed.classList.remove('hidden');
    this.input.blur();
    this.onOpen?.(false);
  }

  /** Hide the feed (cutscenes, endings). */
  show(on: boolean) { this.feed.style.visibility = on ? '' : 'hidden'; if (!on) this.close(); }
}

export function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
