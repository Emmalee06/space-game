import { portraitOf } from '../art/ink/people';
import { audio } from '../engine/audio';
import { CHARACTERS, GIFT_MARK } from '../game/characters';
import { era, statusOf } from '../game/game';
import type { GameState, Player, PrivateView } from '../game/types';
import { esc } from './chat';
import { canvasCopy, el } from './dom';

/**
 * The journal (Tab): who you are, what you can do (once you've discovered it),
 * your Influence, what's in your pockets, what you've found; and, on the second
 * page, the other delegates: their Influence, and secret alliances.
 */

export const ITEMS: Record<string, { name: string; icon: string; desc: string }> = {
  biscuit: { name: 'Kettle’s biscuit', icon: '◒', desc: 'Still warm. Best not to ask how.' },
  spark: { name: 'Zib’s spark', icon: 'ϟ', desc: 'A crackle of frog electricity in a jar.' },
  pearl: { name: 'Planet pearl', icon: '◍', desc: 'A tear from the Sad Little Planet, hard as glass.' },
  vent_key: { name: 'Vent key', icon: '⚿', desc: 'Stamped VENT. It opens something in Engineering.' },
  comb: { name: 'Silver comb', icon: '≡', desc: 'The Space Barber has been looking everywhere for this.' },
  feather: { name: 'Fluffy feather', icon: '❦', desc: 'Six-winged horses moult. This one shimmers.' },
  mirror: { name: 'Pocket mirror', icon: '◐', desc: 'Small, round, and very honest.' },
};

export interface JournalCtx {
  s: GameState;
  me: Player;
  priv: PrivateView | null;
  online: (id: string) => boolean;
  isOnline: boolean;
  /** Nix: who is close enough to rob. */
  nearby: () => Player[];
  send: (a: { type: 'ally'; op: 'offer' | 'accept' | 'decline' | 'break'; with: string } | { type: 'steal'; target: string }) => void;
  whisper: (id: string) => void;
  close: () => void;
}

export class Journal {
  readonly root = el('div', 'journal no-advance');
  private tab: 'me' | 'others' = 'me';

  constructor(private get: () => JournalCtx | null) {
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  render() {
    const c = this.get();
    if (!c) return;
    const { s, me } = c;
    const d = CHARACTERS[me.char];
    const awake = s.phase.kind !== 'intro' && s.phase.kind !== 'lobby';
    this.root.style.setProperty('--fc', d.color);
    this.root.innerHTML = `
      <div class="jn-tabs"><button class="jn-tab${this.tab === 'me' ? ' on' : ''}" data-t="me">Profile</button><button class="jn-tab${this.tab === 'others' ? ' on' : ''}" data-t="others">Delegates</button><span class="jn-close">Tab / Esc to close ✕</span></div>
      <div class="jn-page"></div>`;
    this.root.querySelectorAll<HTMLButtonElement>('.jn-tab').forEach((b) => { b.onclick = () => { this.tab = b.dataset.t as 'me' | 'others'; audio.sfx('select'); this.render(); }; });
    (this.root.querySelector('.jn-close') as HTMLElement).onclick = () => c.close();
    const page = this.root.querySelector('.jn-page')!;
    if (this.tab === 'me') {
      const left = el('div', 'jn-id');
      left.append(canvasCopy(portraitOf(me.char, {}, 96), 'jn-portrait'),
        el('div', 'jn-name', esc(me.name)),
        el('div', 'jn-char', `${d.name} · ${esc(d.title)}`),
        el('div', 'jn-ip', `<b>${me.pp}</b><span>Influence Points</span>`),
        el('div', 'jn-earned', `${me.earned} earned in all`));
      const right = el('div', 'jn-cols');
      const gift = awake
        ? `<div class="jn-gift"><span class="jn-mark">${GIFT_MARK[me.char]}</span><div><b>${d.gift.name}</b><p>${esc(d.gift.text)}</p></div></div><div class="jn-steal"></div>`
        : '<p class="dim">Something in you is still asleep. It wakes when you first walk the ship.</p>';
      const items = me.items.length
        ? me.items.map((i) => { const it = ITEMS[i]; return `<div class="jn-item" title="${esc(it?.desc ?? '')}"><span class="jn-icon">${it?.icon ?? '◆'}</span><div><b>${esc(it?.name ?? i)}</b><small>${esc(it?.desc ?? '')}</small></div></div>`; }).join('')
        : '<p class="dim">Empty pockets.</p>';
      const found = me.journal.length
        ? me.journal.slice(-6).reverse().map((x) => `<li>${esc(x)}</li>`).join('')
        : '<li class="dim">Nothing yet. Talk to the crew; look closely at things.</li>';
      right.innerHTML = `<section><h4>Abilities</h4>${gift}</section><section><h4>Inventory</h4><div class="jn-items">${items}</div></section><section class="wide"><h4>Discoveries</h4><ul class="jn-found">${found}</ul></section>`;
      page.append(left, right);
      this.steal(c, right.querySelector('.jn-steal'));
    } else {
      const list = el('div', 'jn-dels');
      for (const o of [...s.players].sort((a, b) => b.pp - a.pp)) {
        const row = el('div', `jn-del${o.id === me.id ? ' me' : ''}`);
        row.style.setProperty('--fc', CHARACTERS[o.char].color);
        const on = !c.isOnline || o.id === me.id || c.online(o.id);
        row.append(canvasCopy(portraitOf(o.char, {}, 48), 'jn-mini'), el('div', 'jn-who', `<b>${esc(o.name)}${o.id === me.id ? ' (you)' : ''}</b><small>${CHARACTERS[o.char].name} · ${on ? statusOf(s, o.id).toLowerCase() : 'offline'}</small>`), el('div', 'jn-dip', `${o.pp}<small>IP</small>`));
        const box = el('div', 'jn-acts');
        if (o.id !== me.id && s.phase.kind !== 'ending') {
          const btn = (label: string, op: 'offer' | 'accept' | 'decline' | 'break') => { const b = el('button', 'mini', label); b.onclick = () => { c.send({ type: 'ally', op, with: o.id }); audio.sfx('radio'); }; return b; };
          const priv = c.priv;
          if (priv?.allies.includes(o.id)) box.append(el('span', 'jn-pact', 'ALLY'), btn('Break', 'break'));
          else if (priv?.offersIn.includes(o.id)) box.append(btn('Accept alliance', 'accept'), btn('Decline', 'decline'));
          else if (priv?.offersOut.includes(o.id)) box.append(el('span', 'dim', 'offer sent…'));
          else box.append(btn('Propose alliance', 'offer'));
          if (!o.id.startsWith('bot-')) { const w = el('button', 'mini', 'Whisper'); w.onclick = () => c.whisper(o.id); box.append(w); }
        }
        row.append(box);
        list.appendChild(row);
      }
      page.append(list);
      const notes = el('div', 'jn-notes');
      notes.innerHTML = `${s.players.length > 1 ? '<p class="dim">Alliances are secret. Forming one earns +1 (once per era); voting together and winning earns more. Every vote is still your own.</p>' : ''}<h4>Ship news</h4>${s.feed.slice(-4).reverse().map((f) => `<p style="color:${f.char ? CHARACTERS[f.char].color : 'inherit'}">${esc(f.text)}</p>`).join('') || '<p class="dim">Quiet aboard the Elysium.</p>'}`;
      page.append(notes);
    }
  }

  /** Nix: pick a pocket (once per era). */
  private steal(c: JournalCtx, box: Element | null) {
    if (!box || c.me.char !== 'nix' || c.s.phase.kind !== 'explore') return;
    if (c.me.stoleEra === era(c.s)) { box.append(el('p', 'dim', 'Your fingers are still shaking from last time. Once per era.')); return; }
    const near = c.nearby();
    box.append(el('p', 'dim', near.length ? 'Close enough to rob (1 in 3 chance they catch you):' : 'Nobody is close enough to rob. Find someone in the same room.'));
    for (const t of near) {
      const b = el('button', 'mini', `✂ ${esc(t.name)}`);
      b.onclick = () => { c.send({ type: 'steal', target: t.id }); audio.sfx('whoosh'); c.close(); };
      box.append(b);
    }
  }
}
