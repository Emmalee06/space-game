import { audio } from '../engine/audio';
import { CHAT } from '../game/chat';
import { CHARACTERS } from '../game/characters';
import type { Room } from '../net/room';
import { visibleChat } from '../net/room';
import { el } from './dom';
import { escapeHtml } from './hud';

/**
 * Text chat. Always reachable (T or / opens it), including during the
 * Council. It only ever sends chat: votes are cast with their own button, so
 * no message can ever trigger a vote. Messages go through the host, which
 * moderates them and scores them.
 */
export class ChatDock {
  readonly root = el('div', 'chat-dock no-advance hidden');
  private log = el('div', 'chat-log');
  private input = el('input', 'chat-in') as HTMLInputElement;
  private to = el('select', 'chat-to') as HTMLSelectElement;
  private peek = el('div', 'chat-peek');
  private lastSeq = 0;
  private seen = 0;
  private peekTimer = 0;
  onUnread: ((n: number) => void) | null = null;

  constructor(private room: Room, overlay: HTMLElement) {
    const head = el('div', 'chat-head');
    const close = el('button', 'chat-x', '×');
    close.onclick = () => this.close();
    head.append(el('span', '', 'CHAT'), el('span', 'dim small', 'T to type · Esc to close'), close);
    this.input.maxLength = CHAT.maxLen;
    this.input.placeholder = 'Say something…';
    this.input.spellcheck = false;
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); this.send(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.input.blur(); this.close(); }
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    const sendBtn = el('button', 'mini', 'SEND');
    sendBtn.onclick = () => this.send();
    const bar = el('div', 'chat-bar');
    bar.append(this.to, this.input, sendBtn);
    this.root.append(head, this.log, bar);
    this.peek.classList.add('hidden');
    this.peek.onclick = () => this.open(true);
    overlay.append(this.root, this.peek);
  }

  get isOpen() { return !this.root.classList.contains('hidden'); }

  open(focus = false) {
    this.root.classList.remove('hidden');
    this.peek.classList.add('hidden');
    this.markSeen();
    if (focus) this.input.focus();
  }
  close() { this.root.classList.add('hidden'); this.input.blur(); }
  toggle() { if (this.isOpen) this.close(); else this.open(true); }

  /** Whisper to someone. */
  whisper(id: string) { this.render(true); this.to.value = id; this.open(true); }

  private send() {
    const text = this.input.value.trim();
    if (!text) return;
    this.room.say(text, this.to.value || null);
    this.input.value = '';
    audio.sfx('tick');
  }

  private markSeen() { this.seen = this.lastSeq; this.onUnread?.(0); }

  render(force = false) {
    const s = this.room.state;
    // Recipients: everyone else who is seated.
    const others = (s?.players ?? []).filter((p) => p.id !== this.room.id);
    const want = ['', ...others.map((p) => p.id)].join('|');
    if (this.to.dataset.k !== want) {
      const cur = this.to.value;
      this.to.replaceChildren(new Option('To: everyone', ''), ...others.map((p) => new Option(`Whisper: ${p.name}`, p.id)));
      this.to.dataset.k = want;
      this.to.value = others.some((p) => p.id === cur) ? cur : '';
    }
    const msgs = visibleChat(this.room);
    const last = msgs[msgs.length - 1]?.seq ?? 0;
    if (last === this.lastSeq && !force) return;
    const fresh = msgs.filter((m) => m.seq > this.lastSeq && m.from !== this.room.id);
    this.lastSeq = last;
    this.log.replaceChildren(...msgs.slice(-40).map((m) => {
      const sys = !m.from;
      const color = m.char ? CHARACTERS[m.char].color : sys ? '#ff8a96' : '#9aa8e0';
      const whisper = m.to ? (m.from === this.room.id ? ` → ${escapeHtml(s?.players.find((p) => p.id === m.to)?.name ?? '?')}` : ' (whisper)') : '';
      const line = el('div', `chat-line${sys ? ' sys' : ''}${m.to ? ' wh' : ''}`, `<b>${escapeHtml(m.name)}${whisper}</b> ${escapeHtml(m.text)}`);
      line.style.setProperty('--fc', color);
      return line;
    }));
    this.log.scrollTop = this.log.scrollHeight;
    if (this.isOpen) this.markSeen();
    else {
      const unread = msgs.filter((m) => m.seq > this.seen && m.from !== this.room.id).length;
      this.onUnread?.(unread);
      if (fresh.length) {
        const m = fresh[fresh.length - 1];
        this.peek.innerHTML = `<b>${escapeHtml(m.name)}${m.to ? ' (whisper)' : ''}</b> ${escapeHtml(m.text)}`;
        this.peek.style.setProperty('--fc', m.char ? CHARACTERS[m.char].color : '#ff8a96');
        this.peek.classList.remove('hidden');
        audio.sfx('blip', 1.6);
        clearTimeout(this.peekTimer);
        this.peekTimer = window.setTimeout(() => this.peek.classList.add('hidden'), 6000);
      }
    }
  }
}
