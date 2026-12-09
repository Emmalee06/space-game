import { SIGILS } from '../art/cast';
import { portrait } from '../art/characters';
import { FLOOR_BOT, FLOOR_TOP, shipScene, type Actor } from '../art/ship';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { CHARACTERS, GIFT_MARK } from '../game/characters';
import { era, statusOf, waitingOn } from '../game/game';
import { ERA2, INTRO, JUMP2, OUTCOMES, councilFor, finalFor, type OptionDef } from '../game/story';
import type { CharId, GameState, Notice, Player, RoomId } from '../game/types';
import { RING } from '../game/types';
import { NPCS, ROOMS, hotspotAction, hotspotsFor, npcEntry, sayLines, variantOf, visibleOpts, type Hotspot, type NpcId } from '../game/world';
import type { Room } from '../net/room';
import { ChatDock } from './chatDock';
import { Cinema } from './cinema';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import { escapeHtml, isTyping, type ButtonDef, type Hud } from './hud';

const ITEM_NAMES: Record<string, string> = {
  biscuit: 'Kettle\'s biscuit', spark: 'Zib\'s spark', pearl: 'Planet pearl', vent_key: 'Vent key', comb: 'Silver comb', feather: 'Fluffy feather',
};
const SPEED = 78; // art px per second

/**
 * Renders the shared game for one player. The Room supplies authoritative
 * state; whenever the phase changes, the running presentation is cancelled
 * and the next phase's presentation starts. Inputs go back via room.send().
 */
export class GameView {
  private tok = new Token();
  private phaseKey = '';
  private layer = el('div', 'vp-layer');
  private toasts = el('div', 'toasts');
  private label = el('div', 'hs-label hidden');
  private chat: ChatDock;
  private cinema: Cinema;
  private off: (() => void)[] = [];
  private noticeSeq = 0;
  private pending = new Map<string, (n: Notice | null) => void>();
  private unread = 0;
  private reveals: Notice[] = [];
  private revealing = false;
  // Exploration
  private ship = shipScene();
  private ex = { room: 'hall' as RoomId, x: 240, y: 230, face: 1 as 1 | -1, moving: false, target: null as null | { x: number; y: number; h?: Hotspot }, busy: false, lastPub: 0, lastSent: '' };
  private keys = new Set<string>();
  private exploring = false;

  constructor(private stage: Stage, private hud: Hud, private room: Room, private onExit: () => void) {
    stage.overlay.replaceChildren(this.layer, this.label, this.toasts);
    this.chat = new ChatDock(room, stage.overlay);
    this.chat.onUnread = (n) => { this.unread = n; this.buttons(); };
    this.cinema = new Cinema(stage, hud, () => this.s);
    hud.menuBtn.onclick = () => { if (confirm('Leave this game? You can rejoin from the title screen while it is running.')) this.exit(false); };
    hud.onPlayer = (id) => this.playerCard(id);
    this.off.push(room.on(() => this.sync()));
    // Notices already shown survive reloads and new tabs, so nothing replays on rejoin.
    const key = `elysium.nseq.${room.code}.${room.id}`;
    let stored = NaN;
    try { stored = Number(localStorage.getItem(key) ?? NaN); } catch { /* */ }
    const s0 = room.state;
    const fresh = !s0 || s0.phase.kind === 'intro' || (s0.phase.kind === 'explore' && s0.phase.era === 1);
    this.noticeSeq = Number.isFinite(stored) ? stored : 0;
    // Rejoining mid-game with no record: the first private view we receive counts as already seen.
    this.baseline = !Number.isFinite(stored) && !fresh;
    this.saveSeq = () => { try { localStorage.setItem(key, String(this.noticeSeq)); } catch { /* */ } };
    const kd = (e: KeyboardEvent) => this.keyDown(e), ku = (e: KeyboardEvent) => this.keys.delete(e.code);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const pm = (e: PointerEvent) => this.pointerMove(e), pc = (e: MouseEvent) => this.click(e);
    stage.overlay.addEventListener('pointermove', pm); stage.overlay.addEventListener('click', pc);
    this.off.push(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); stage.overlay.removeEventListener('pointermove', pm); stage.overlay.removeEventListener('click', pc); });
    // Debug/test hook: automated playtests read the shared state through this.
    (window as unknown as { __elysium: unknown }).__elysium = { room, view: this };
    this.sync();
  }

  private saveSeq: () => void;
  private baseline = false;
  private get s(): GameState | null { return this.room.state; }
  private get meP(): Player | undefined { return this.s?.players.find((p) => p.id === this.room.id); }
  private get me(): CharId | null { return this.room.myChar; }

  exit(forget = true) {
    this.tok.kill();
    this.exploring = false;
    this.off.forEach((f) => f());
    this.room.leave(forget);
    this.stage.overlay.replaceChildren();
    this.onExit();
  }

  // ---- sync -------------------------------------------------------------------

  private sync() {
    const s = this.s;
    this.hud.update(s, this.room, this.me);
    this.chat.render();
    this.handleNotices();
    this.buttons();
    if (!s) return;
    const key = s.phase.kind + ('era' in s.phase ? s.phase.era : '');
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.exploring = false;
      this.layer.replaceChildren();
      this.label.classList.add('hidden');
      this.hud.setKnob(null);
      for (const r of this.pending.values()) r(null);
      this.pending.clear();
      void this.present(s, this.tok).catch((e) => console.error(e));
    } else this.refresh(s);
  }

  /** In-phase updates (statuses, vote panel…). */
  private refresh(s: GameState) {
    const k = s.phase.kind;
    if (k === 'explore') this.exploreKnob();
    if (k === 'council') this.councilRefresh?.();
    this.waitingBar();
  }

  private async present(s: GameState, tok: Token) {
    switch (s.phase.kind) {
      case 'lobby': return;
      case 'intro': return this.intro(tok);
      case 'explore': return this.explore(s.phase.era, tok);
      case 'council': return this.council(s.phase.era, tok);
      case 'verdict': return this.verdict(s.phase.era, tok);
      case 'final': return this.final(tok);
      case 'ending': return this.ending(tok);
    }
  }

  // ---- shared bits ---------------------------------------------------------------

  private buttons() {
    const s = this.s, p = this.meP;
    const k = s?.phase.kind;
    const revealed = !!s && k !== 'intro' && k !== 'lobby';
    const gift = this.me ? CHARACTERS[this.me].gift : null;
    const priv = this.room.priv;
    const defs: (ButtonDef | null)[] = [
      { label: 'JOURNAL', sub: p ? `${p.journal.length} notes` : '', enabled: !!p, onClick: () => this.journal() },
      { label: revealed && this.me ? GIFT_MARK[this.me] + ' GIFT' : 'GIFT', sub: revealed ? gift?.name.toLowerCase() : 'hidden', enabled: revealed, onClick: () => this.giftPanel() },
      { label: 'ALLIES', sub: priv?.allies.length ? `${priv.allies.length} secret` : 'secret', enabled: !!s && (s.players.length > 1) && k !== 'ending', badge: !!priv?.offersIn.length, onClick: () => this.alliesPanel() },
      { label: 'CHAT', sub: this.unread ? `${this.unread} new` : 'T', enabled: true, badge: this.unread > 0, active: this.chat.isOpen, onClick: () => { this.chat.toggle(); this.buttons(); } },
      { label: 'NEWS', sub: 'ship feed', enabled: !!s, onClick: () => this.newsPanel() },
      { label: 'STATUS', sub: 'who is ready', enabled: !!s, onClick: () => this.statusPanel() },
    ];
    this.hud.setButtons(defs);
  }

  private handleNotices() {
    if (!this.room.priv) return;
    const list = this.room.priv.notices;
    if (this.baseline) {
      this.baseline = false;
      this.noticeSeq = Math.max(this.noticeSeq, 0, ...list.map((n) => n.seq));
      this.saveSeq();
      return;
    }
    const fresh = list.filter((n) => n.seq > this.noticeSeq);
    if (!fresh.length) return;
    this.noticeSeq = Math.max(...fresh.map((n) => n.seq));
    this.saveSeq();
    for (const n of fresh) {
      if (n.act && this.pending.has(n.act)) { const r = this.pending.get(n.act)!; this.pending.delete(n.act); r(n); continue; }
      if (n.act === 'gift-reveal' && this.s?.phase.kind === 'explore') { this.reveals.push(n); void this.runReveals(); continue; }
      this.toast(n);
    }
  }

  private toast(n: Notice) {
    const pp = n.pp ? `<span class="t-pp">${n.pp > 0 ? '+' : ''}${n.pp} PP</span>` : '';
    const t = el('div', `toast k-${n.kind}`, `${pp}<b>${escapeHtml(n.text)}</b>${n.lines?.length ? `<div>${escapeHtml(n.lines.join(' '))}</div>` : ''}`);
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 4) this.toasts.firstChild?.remove();
    audio.sfx(n.kind === 'penalty' ? 'glitch' : n.kind === 'alliance' ? 'radio' : n.kind === 'reward' || n.kind === 'ability' ? 'reveal' : 'tick');
    if ((n.pp ?? 0) > 0) this.sparkle(n.kind === 'ability' ? (this.me ? CHARACTERS[this.me].color : '#5ee8f0') : '#ffc46a');
    if (n.kind === 'penalty' && (n.pp ?? 0) < 0) { this.stage.shake = 3; this.ship.p.flash = { at: this.ship.time(), color: '#ff4a5a' }; }
    const ms = 4200 + (n.lines?.join(' ').length ?? 0) * 35;
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 700);
  }

  private sparkle(color: string) {
    if (!this.exploring) return;
    this.ship.p.fx.push({ x: this.ex.x, y: this.ex.y - 26, at: this.ship.time(), color });
  }

  /** The hidden gift is revealed with a little ceremony, the first time you explore. */
  private async runReveals() {
    if (this.revealing) return;
    this.revealing = true;
    while (this.reveals.length) {
      const n = this.reveals.shift()!;
      const c = this.me;
      if (!c) continue;
      const d = CHARACTERS[c];
      const card = el('div', 'panel gift-reveal no-advance');
      card.style.setProperty('--fc', d.color);
      card.append(el('div', 'banner', 'A HIDDEN GIFT AWAKENS'), canvasCopy(SIGILS[c], 'gift-sigil'), el('div', 'gift-name', `${GIFT_MARK[c]} ${escapeHtml(n.text)}`), el('div', 'gift-text', escapeHtml(n.lines?.join(' ') ?? '')),
        el('div', 'dim small', 'Only you know this. Look for ' + GIFT_MARK[c] + ' options. (click to continue)'));
      this.stage.overlay.appendChild(card);
      audio.sfx('chord');
      this.stage.flash = 0.5;
      await sleep(400);
      await new Promise<void>((r) => card.addEventListener('click', () => r(), { once: true }));
      card.classList.add('out');
      setTimeout(() => card.remove(), 600);
    }
    this.revealing = false;
  }

  private waitingBar() {
    const s = this.s;
    let bar = this.stage.overlay.querySelector<HTMLElement>('.waiting');
    if (!s || !s.ready.includes(this.room.id) || s.phase.kind === 'ending') { bar?.remove(); return; }
    const w = waitingOn(s).filter((p) => p.id !== this.room.id);
    if (!bar) { bar = el('div', 'waiting'); this.stage.overlay.appendChild(bar); }
    bar.innerHTML = w.length ? `WAITING FOR ${w.map((p) => `<span style="color:${CHARACTERS[p.char].color}">${escapeHtml(p.name)}</span>`).join(', ')}` : 'EVERYONE IS READY…';
  }

  private panel(title: string, body: HTMLElement | string, cls = '') {
    this.stage.overlay.querySelectorAll('.panel.info').forEach((x) => x.remove());
    const p = el('div', `panel info no-advance ${cls}`);
    const close = el('button', 'panel-x', '×');
    close.onclick = () => p.remove();
    p.append(el('div', 'banner', title), close);
    if (typeof body === 'string') p.appendChild(el('div', 'panel-body', body)); else p.appendChild(body);
    this.stage.overlay.appendChild(p);
    return p;
  }

  private journal() {
    const p = this.meP;
    if (!p) return;
    const notes = p.journal.length ? p.journal.map((j) => `<li>${escapeHtml(j)}</li>`).join('') : '<li class="dim">Nothing yet. Explore the ship: talk to the crew, look closely at things that glint.</li>';
    const items = p.items.length ? p.items.map((i) => `<span class="pill">${escapeHtml(ITEM_NAMES[i] ?? i)}</span>`).join(' ') : '<span class="dim">empty pockets</span>';
    this.panel('JOURNAL', `<div class="stat-k">POCKETS</div><div class="pills">${items}</div><div class="stat-k">NOTES</div><ul class="notes">${notes}</ul>`);
  }

  private giftPanel() {
    const c = this.me, s = this.s;
    if (!c || !s) return;
    const d = CHARACTERS[c];
    const body = el('div', 'panel-body');
    body.innerHTML = `<div class="gift-name" style="--fc:${d.color}">${GIFT_MARK[c]} ${d.gift.name}</div><p>${escapeHtml(d.gift.text)}</p>`;
    if (c === 'nix') {
      const p = this.meP!;
      if (s.phase.kind !== 'explore') body.append(el('p', 'dim', 'You can only pick pockets while exploring.'));
      else if (p.stoleEra === era(s)) body.append(el('p', 'dim', 'Your fingers are still shaking from last time. Once per era.'));
      else {
        const near = this.nearby();
        body.append(el('p', '', near.length ? 'Who is close enough to rob? (1 in 3 chance they catch you.)' : 'Nobody is close enough. Find someone in the same room.'));
        for (const t of near) {
          const b = el('button', 'btn', `✂ ${escapeHtml(t.name)}`);
          b.onclick = () => { this.room.send({ type: 'steal', target: t.id }); audio.sfx('whoosh'); body.closest('.panel')?.remove(); };
          body.append(b, document.createTextNode(' '));
        }
      }
    } else if (c === 'vera') body.append(el('p', 'dim', 'At the Council, ◉ next to an option shows what you foresee.'));
    else if (c === 'mimi') body.append(el('p', 'dim', 'At the Council you will see the running vote totals. Clues and locked machines open up to you.'));
    else body.append(el('p', 'dim', `Look for ${GIFT_MARK[c]} options when you talk to the crew.`));
    this.panel('YOUR GIFT', body);
  }

  /** Other seated players currently in my room (for Nix). */
  private nearby() {
    const s = this.s;
    if (!s) return [];
    return s.players.filter((p) => p.id !== this.room.id && this.room.positions.get(p.id)?.room === this.ex.room && Date.now() - (this.room.positions.get(p.id)?.at ?? 0) < 30_000);
  }

  private alliesPanel(focus?: string) {
    const s = this.s, priv = this.room.priv;
    if (!s) return;
    const body = el('div', 'panel-body');
    body.append(el('p', 'dim', 'Alliances are secret. Forming one earns +1 (once per era); voting together and winning earns more. Every vote is still your own.'));
    for (const o of s.players.filter((x) => x.id !== this.room.id)) {
      const row = el('div', `ally-row${focus === o.id ? ' focus' : ''}`);
      row.style.setProperty('--fc', CHARACTERS[o.char].color);
      row.append(canvasCopy(SIGILS[o.char], 'emb-sm'), el('span', 'ally-name', `${escapeHtml(o.name)} <span class="dim">${CHARACTERS[o.char].name}</span>`));
      const btn = (label: string, op: 'offer' | 'accept' | 'decline' | 'break') => { const b = el('button', 'mini', label); b.onclick = () => { this.room.send({ type: 'ally', op, with: o.id }); audio.sfx('radio'); setTimeout(() => this.alliesPanel(o.id), 400); }; return b; };
      if (priv?.allies.includes(o.id)) row.append(el('span', 'tag-ally', 'ALLY'), btn('BREAK', 'break'));
      else if (priv?.offersIn.includes(o.id)) row.append(btn('ACCEPT', 'accept'), btn('DECLINE', 'decline'));
      else if (priv?.offersOut.includes(o.id)) row.append(el('span', 'dim small', 'offer sent…'));
      else row.append(btn('PROPOSE', 'offer'));
      const wh = el('button', 'mini', 'WHISPER');
      wh.onclick = () => { body.closest('.panel')?.remove(); this.chat.whisper(o.id); this.buttons(); };
      row.append(wh);
      body.append(row);
    }
    this.panel('SECRET ALLIANCES', body);
  }

  private playerCard(id: string) {
    const s = this.s;
    if (!s) return;
    this.alliesPanel(id);
  }

  private newsPanel() {
    const s = this.s;
    if (!s) return;
    const rows = [...s.feed].reverse().map((f) => `<div class="news-row"><div class="news-line" style="color:${f.char ? CHARACTERS[f.char].color : '#e8f0ff'}">${escapeHtml(f.text)}</div></div>`).join('') || '<p class="dim">Quiet aboard the Elysium.</p>';
    this.panel('SHIP FEED', rows);
  }

  private statusPanel() {
    const s = this.s;
    if (!s) return;
    const rows = s.players.map((p) => {
      const on = this.room.transport.label === 'offline' || p.id === this.room.id || this.room.online(p.id);
      return `<div class="ally-row" style="--fc:${CHARACTERS[p.char].color}"><span class="ally-name">${escapeHtml(p.name)} <span class="dim">${CHARACTERS[p.char].name}</span></span><span class="st">${on ? statusOf(s, p.id) : 'OFFLINE'}</span><span class="dim">${p.pp} PP</span></div>`;
    }).join('');
    this.panel('DELEGATES', `${rows}<p class="dim small">The group moves on together once everyone present is done. Delegates who drop out are waited for a little while, and can rejoin any time.</p>`);
  }

  // ---- intro ----------------------------------------------------------------------

  private async intro(tok: Token) {
    audio.setMood('space');
    this.cinema.reset();
    this.cinema.title('ELYSIUM', 'THE COUNCIL SHIP');
    await this.cinema.beats(INTRO, tok);
    if (tok.dead) return;
    this.room.send({ type: 'ready' });
    this.hud.note('<b>Waking up…</b><br><span class="dim">Waiting for the other delegates to finish the briefing.</span>');
    this.waitingBar();
  }

  // ---- explore --------------------------------------------------------------------

  private async explore(e: 1 | 2, tok: Token) {
    const s = this.s!;
    audio.setMood(variantOf(s) === 'B' ? 'tension' : variantOf(s) === 'A' ? 'council' : 'bridge');
    Object.assign(this.ex, { room: 'hall', x: 200 + Math.random() * 80, y: 226 + Math.random() * 20, face: 1, moving: false, target: null, busy: false });
    this.room.send({ type: 'room', room: 'hall' });
    this.cinema.current = 'ship-interior';
    await this.stage.show(this.ship, 'black', 1);
    this.exploring = true;
    this.publishPos(true);
    this.cinema.title(e === 1 ? 'YEAR 2240' : 'YEAR 2250', e === 1 ? 'EXPLORE THE ELYSIUM' : s.branch === 'A' ? 'THE NEW NEIGHBOURS' : 'THE SPACE RACE');
    this.idleConsole();
    this.exploreKnob();
    this.waitingBar();
    let last = performance.now();
    const loop = (now: number) => {
      if (tok.dead || !this.exploring) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private exploreKnob() {
    const s = this.s;
    if (!s || s.phase.kind !== 'explore') return;
    const ready = s.ready.includes(this.room.id);
    this.hud.setKnob(ready ? 'NOT YET' : 'COUNCIL', !ready);
    this.hud.onKnob = () => {
      this.room.send({ type: 'ready', on: !ready });
      if (!ready) this.hud.note(`<b>READY FOR COUNCIL.</b> <span class="dim">You can keep exploring while the others finish. Turn the knob again to take it back.</span>`);
    };
  }

  private idleConsole() {
    const s = this.s;
    if (!s) return;
    const v = variantOf(s);
    const r = ROOMS[this.ex.room];
    const ready = s.ready.includes(this.room.id);
    this.hud.note(`<b class="hl">${r.name}</b> <span class="dim">· ${escapeHtml(r.blurb[v])}</span><br><span class="dim small">WASD / arrows or click to walk · click things to interact · walk through the side doors · T to chat${ready ? '' : ' · turn the knob when you are READY FOR COUNCIL'}</span>`);
  }

  private keyDown(e: KeyboardEvent) {
    if (isTyping(e)) return;
    if (e.code === 'KeyT' || e.code === 'Slash') { e.preventDefault(); this.chat.open(true); this.buttons(); return; }
    if (e.code === 'Escape') { this.stage.overlay.querySelectorAll('.panel.info').forEach((x) => x.remove()); return; }
    if (!this.exploring || this.ex.busy) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { this.keys.add(e.code); this.ex.target = null; e.preventDefault(); }
    if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      const h = this.closestHotspot(40);
      if (h) { e.preventDefault(); void this.trigger(h); }
    }
  }

  private toScene(e: { clientX: number; clientY: number }) {
    const r = this.stage.overlay.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 480, y: ((e.clientY - r.top) / r.height) * 270 };
  }

  private hotspotAt(x: number, y: number) {
    const s = this.s, p = this.meP;
    if (!s || !p) return null;
    return hotspotsFor(s, p, this.ex.room).find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) ?? null;
  }

  private closestHotspot(maxD: number) {
    const s = this.s, p = this.meP;
    if (!s || !p) return null;
    let best: Hotspot | null = null, bd = maxD;
    for (const h of hotspotsFor(s, p, this.ex.room)) {
      const sp = this.standPoint(h);
      const d = Math.hypot(sp.x - this.ex.x, (sp.y - this.ex.y) * 1.5);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  private standPoint(h: Hotspot) {
    return { x: Math.max(18, Math.min(462, h.x + h.w / 2)), y: Math.max(FLOOR_TOP + 22, Math.min(FLOOR_BOT - 4, h.y + h.h + 16)) };
  }

  private pointerMove(e: PointerEvent) {
    if (!this.exploring) { this.ship.p.hover = null; return; }
    if ((e.target as HTMLElement).closest('.no-advance')) { this.label.classList.add('hidden'); return; }
    const { x, y } = this.toScene(e);
    const h = this.hotspotAt(x, y);
    this.ship.p.hover = h ? { x: h.x, y: h.y, w: h.w, h: h.h } : null;
    if (h) {
      this.label.textContent = h.label;
      this.label.style.left = `calc(var(--u) * ${Math.min(400, x + 8)})`;
      this.label.style.top = `calc(var(--u) * ${Math.max(4, y - 16)})`;
      this.label.classList.remove('hidden');
    } else this.label.classList.add('hidden');
    this.stage.overlay.style.cursor = h ? 'pointer' : 'default';
  }

  private click(e: MouseEvent) {
    if (!this.exploring || this.ex.busy) return;
    if ((e.target as HTMLElement).closest('.no-advance, .panel, .toast')) return;
    audio.unlock();
    const { x, y } = this.toScene(e);
    const h = this.hotspotAt(x, y);
    if (h) { const sp = this.standPoint(h); this.ex.target = { ...sp, h }; return; }
    // Doors at the edges
    if (x < 24) { this.ex.target = { x: 2, y: Math.max(FLOOR_TOP + 6, Math.min(FLOOR_BOT - 4, y)) }; return; }
    if (x > 456) { this.ex.target = { x: 478, y: Math.max(FLOOR_TOP + 6, Math.min(FLOOR_BOT - 4, y)) }; return; }
    this.ex.target = { x: Math.max(14, Math.min(466, x)), y: Math.max(FLOOR_TOP + 6, Math.min(FLOOR_BOT - 4, y)) };
  }

  private doors(room: RoomId) {
    if (room === 'crawl') return { left: true, right: false };
    const i = RING.indexOf(room);
    return { left: i > 0, right: i < RING.length - 1 };
  }

  private step(dt: number) {
    const s = this.s, p = this.meP;
    if (!s || !p) return;
    const ex = this.ex;
    let dx = 0, dy = 0;
    if (!ex.busy) {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
      if (!dx && !dy && ex.target) {
        const tx = ex.target.x - ex.x, ty = ex.target.y - ex.y, d = Math.hypot(tx, ty);
        if (d < 2.5) {
          const h = ex.target.h;
          ex.target = null;
          if (h) void this.trigger(h);
        } else { dx = tx / d; dy = ty / d; }
      }
    }
    const len = Math.hypot(dx, dy);
    ex.moving = len > 0;
    if (len) {
      ex.x += (dx / len) * SPEED * dt;
      ex.y += (dy / len) * SPEED * dt * 0.7;
      if (Math.abs(dx) > 0.2) ex.face = dx > 0 ? 1 : -1;
      ex.y = Math.max(FLOOR_TOP + 6, Math.min(FLOOR_BOT - 4, ex.y));
      const doors = this.doors(ex.room);
      if (ex.x < 8) { if (doors.left) this.changeRoom(ex.room === 'crawl' ? 'engine' : RING[RING.indexOf(ex.room) - 1], 'left'); else ex.x = 8; }
      else if (ex.x > 472) { if (doors.right) this.changeRoom(RING[RING.indexOf(ex.room) + 1], 'right'); else ex.x = 472; }
    }
    this.publishPos(false);
    // Scene params
    const sp = this.ship.p;
    sp.room = ex.room;
    sp.look = { v: variantOf(s), world: s.world };
    sp.me = { mbOpen: p.flags.includes('mb_open'), dronePast: p.done.includes('drone_charm') || p.done.includes('drone_sneak'), pipFound: s.world.includes('pip_found') };
    sp.doors = this.doors(ex.room);
    const hs = hotspotsFor(s, p, ex.room);
    sp.glints = hs.filter((h) => h.glint && hotspotAction(s, p, h)).map((h) => ({ x: h.x + h.w / 2, y: h.y + h.h / 2 }));
    sp.echo = hs.filter((h) => h.show && hotspotAction(s, p, h)).map((h) => ({ x: h.x + h.w / 2, y: h.y + h.h / 2 }));
    const actors: Actor[] = [{ id: this.room.id, char: p.char, x: ex.x, y: ex.y, face: ex.face, moving: ex.moving, me: true }];
    for (const o of s.players) {
      if (o.id === this.room.id) continue;
      const pos = this.room.positions.get(o.id);
      if (!pos || pos.room !== ex.room) continue;
      const online = this.room.transport.label === 'offline' || this.room.online(o.id);
      actors.push({ id: o.id, char: o.char, x: pos.x, y: pos.y, face: pos.face, moving: pos.moving && Date.now() - pos.at < 600, me: false, ghost: !online });
    }
    sp.actors = actors;
  }

  private changeRoom(room: RoomId, from: 'left' | 'right' | 'vent') {
    const ex = this.ex;
    const prev = ex.room;
    ex.room = room;
    ex.target = null;
    if (from === 'left') ex.x = room === 'engine' && prev === 'crawl' ? 412 : 466;
    else if (from === 'right') ex.x = 14;
    else ex.x = 30;
    if (prev === 'crawl' && room === 'engine') ex.y = Math.max(ex.y, 230);
    this.room.send({ type: 'room', room });
    this.publishPos(true);
    audio.sfx('whoosh');
    const f = el('div', 'fade-black');
    this.stage.overlay.appendChild(f);
    setTimeout(() => f.remove(), 450);
    this.cinema.title(ROOMS[room].name, '', 1400);
    this.idleConsole();
  }

  private publishPos(force: boolean) {
    const ex = this.ex;
    const now = Date.now();
    const sig = `${ex.room}|${Math.round(ex.x)}|${Math.round(ex.y)}|${ex.face}|${ex.moving}`;
    if (!force && (sig === ex.lastSent ? now - ex.lastPub < 2500 : now - ex.lastPub < 120)) return;
    ex.lastPub = now;
    ex.lastSent = sig;
    this.room.move({ room: ex.room, x: Math.round(ex.x), y: Math.round(ex.y), face: ex.face, moving: ex.moving });
  }

  /** Click on something in the room. */
  private async trigger(h: Hotspot) {
    const s = this.s, p = this.meP;
    if (!s || !p || this.ex.busy) return;
    const tok = this.tok;
    this.ex.busy = true;
    this.ex.moving = false;
    this.keys.clear();
    this.label.classList.add('hidden');
    try {
      if (h.npc) await this.talk(h.npc, tok);
      else if (h.vent && p.flags.includes('crawl')) this.changeRoom('crawl', 'vent');
      else {
        const id = hotspotAction(s, p, h);
        if (id) await this.perform(id, null, tok);
        else for (const l of h.look ?? ['Nothing interesting.']) await this.hud.caption(l, tok, 3000);
        if (h.vent && this.meP?.flags.includes('crawl') && !tok.dead) this.changeRoom('crawl', 'vent');
      }
    } finally {
      this.ex.busy = false;
      if (!tok.dead && this.exploring) this.idleConsole();
    }
  }

  /** Send an interaction to the host and show what happened. */
  private async perform(id: string, speaker: Parameters<Hud['say']>[0] | null, tok: Token) {
    const n = await this.ask(id);
    if (tok.dead) return;
    if (!n) { await this.hud.caption('…the ship seems not to hear you. (Connection slow? Try again.)', tok, 2500); return; }
    if (n.kind === 'reject') { await this.hud.caption(n.text, tok, 2500); return; }
    if (n.kind === 'ability') {
      this.ship.p.flash = { at: this.ship.time(), color: this.me ? CHARACTERS[this.me].color : '#5ee8f0' };
      audio.sfx('chord');
    }
    if ((n.pp ?? 0) !== 0 || n.kind === 'ability') this.toast({ ...n, lines: [] });
    for (const l of n.lines ?? []) {
      if (speaker && /^["“]/.test(l)) await this.hud.say(speaker, l.replace(/^["“]|["”]$/g, ''), tok);
      else if (speaker) await this.hud.say(speaker, l, tok);
      else await this.hud.caption(l, tok, 6000);
      if (tok.dead) return;
    }
  }

  private ask(id: string): Promise<Notice | null> {
    return new Promise((resolve) => {
      const t = setTimeout(() => { if (this.pending.get(id) === done) { this.pending.delete(id); resolve(null); } }, 6000);
      const done = (n: Notice | null) => { clearTimeout(t); resolve(n); };
      this.pending.set(id, done);
      this.room.send({ type: 'interact', id });
    });
  }

  /** Dialogue with an NPC: the tree lives in world.ts, effects go through the host. */
  private async talk(npc: NpcId, tok: Token) {
    const def = NPCS[npc];
    let node = npcEntry(this.s!, this.meP!, npc);
    let first = true;
    for (let guard = 0; guard < 30 && !tok.dead; guard++) {
      const s = this.s!, p = this.meP!;
      const n = def.nodes[node];
      if (!n) return;
      const lines = sayLines(s, p, n, CHARACTERS[p.char].name);
      const opts = visibleOpts(s, p, n);
      // Say everything but the last line; the last line becomes the prompt.
      const shown = first ? lines : lines.slice(-1);
      for (const l of shown.slice(0, -1)) { await this.hud.say(def.speaker, l, tok); if (tok.dead) return; }
      first = false;
      const prompt = shown[shown.length - 1] ?? '…';
      const pick = await this.hud.choose(prompt, opts.map((o, i) => ({ id: String(i), label: o.label, cls: /^[♥⌘✂◉✦]/.test(o.label) ? 'gift' : '' })), tok, def.speaker);
      if (pick === null || tok.dead) return;
      const o = opts[Number(pick)];
      if (!o.act && !o.go && !o.reply) return; // goodbye
      for (const r of o.reply ?? []) { await this.hud.say(def.speaker, r, tok); if (tok.dead) return; }
      if (o.act) { await this.perform(o.act, def.speaker, tok); await sleep(150); }
      // After a new node, say it in full; after an act or a reply, just re-prompt.
      const next = o.go ?? (o.act ? npcEntry(this.s!, this.meP!, npc) : node);
      first = next !== node;
      node = next;
    }
  }

  // ---- council -----------------------------------------------------------------------

  private councilRefresh: (() => void) | null = null;

  private async council(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const def = councilFor(s, e);
    audio.setMood('council');
    // Everyone gathers in the Council Hall.
    const sp = this.ship.p;
    sp.room = 'hall'; sp.look = { v: variantOf(s), world: s.world }; sp.doors = { left: true, right: true }; sp.glints = []; sp.echo = []; sp.hover = null;
    const n = s.players.length;
    sp.actors = s.players.map((p, i) => ({ id: p.id, char: p.char, x: 240 + (i - (n - 1) / 2) * 52, y: 222 + (i % 2) * 14, face: (i < n / 2 ? 1 : -1) as 1 | -1, moving: false, me: p.id === this.room.id, ghost: s.absent.includes(p.id) }));
    this.cinema.current = 'ship-interior';
    await this.stage.show(this.ship, 'black', 1);
    if (tok.dead) return;
    this.cinema.title(def.title, String(def.year), 2600);
    this.chat.open(false);
    this.buttons();

    const me = this.meP!;
    let sel: string | null = this.room.priv?.myVote?.option ?? null;
    let pts = Math.min(me.pp, Math.max(1, Math.ceil(me.pp / 2)));
    let leaned = !!sel;
    const panel = el('div', 'vote-panel no-advance');
    this.layer.appendChild(panel);

    const render = () => {
      const s = this.s!, me = this.meP!, priv = this.room.priv;
      if (s.phase.kind !== 'council') return;
      pts = Math.min(pts, me.pp);
      const voted = priv?.myVote ?? null;
      panel.replaceChildren();
      panel.append(el('div', 'banner', `${def.title} · ${def.year}`), el('div', 'vq', escapeHtml(def.question)));
      const opts = el('div', 'vopts');
      for (const o of def.options) {
        const b = el('button', `vopt${(voted?.option ?? sel) === o.id ? ' sel' : ''}`);
        b.disabled = !!voted;
        b.append(el('div', 'vopt-label', escapeHtml(o.label)), el('div', 'vopt-blurb', escapeHtml(o.blurb)));
        if (priv?.tally) b.append(el('div', 'vopt-tally', `⌘ ${priv.tally[o.id] ?? 0} PP so far`));
        if (this.me === 'vera') {
          const vb = el('span', 'vision-btn', '◉ VISION');
          vb.onclick = (ev) => { ev.stopPropagation(); void this.vision(def.visions[o.id], tok); };
          b.append(vb);
        }
        b.onclick = () => {
          if (voted) return;
          sel = o.id;
          audio.sfx('select');
          if (!leaned) { leaned = true; this.room.send({ type: 'lean', option: o.id }); }
          render();
        };
        opts.appendChild(b);
      }
      panel.appendChild(opts);
      if (voted) {
        const label = def.options.find((o) => o.id === voted.option)?.label ?? voted.option;
        panel.append(el('div', 'vdone', `YOUR VOTE: <b>${escapeHtml(label)}</b> with <b>${voted.points} PP</b>. Votes are secret until everyone has voted.`));
      } else {
        const row = el('div', 'vpts');
        const minus = el('button', 'mini', '−'), plus = el('button', 'mini', '+'), all = el('button', 'mini', 'ALL');
        const val = el('span', 'vpts-val', `${pts}`);
        minus.onclick = () => { pts = Math.max(0, pts - 1); render(); };
        plus.onclick = () => { pts = Math.min(me.pp, pts + 1); render(); };
        all.onclick = () => { pts = me.pp; render(); };
        row.append(el('span', 'stat-k', 'COMMIT POWER POINTS'), minus, val, plus, all, el('span', 'dim small', `of ${me.pp} · committed points are spent`));
        const cast = el('button', 'btn primary cast', sel ? 'CAST VOTE' : 'CHOOSE AN OPTION');
        cast.disabled = !sel;
        cast.onclick = () => {
          if (!sel) return;
          const label = def.options.find((o) => o.id === sel)!.label;
          if (!confirm(`Cast your vote for "${label}" with ${pts} Power Points? Votes are final.`)) return;
          this.room.send({ type: 'vote', option: sel, points: pts });
          audio.sfx('confirm');
          this.stage.flash = 0.3;
        };
        panel.append(row, cast);
      }
      this.waitingBar();
    };
    this.councilRefresh = render;
    render();
    this.hud.note(`<b>THE COUNCIL IS IN SESSION.</b> <span class="dim">Argue in the chat, make deals, then commit your Power Points. The option with the most points wins. Nobody sees a vote until everyone has voted.</span>`);
    this.hud.setKnob(null);
  }

  private async vision(text: string, tok: Token) {
    const v = el('div', 'vision no-advance', `<div class="stat-k">◉ VERA SEES…</div>${escapeHtml(text)}`);
    this.stage.overlay.appendChild(v);
    this.stage.glitch = 0.6;
    audio.sfx('glitch');
    await waitInput(this.stage.root, 7000, tok);
    v.classList.add('out');
    setTimeout(() => v.remove(), 600);
  }

  // ---- verdict ---------------------------------------------------------------------

  private async verdict(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const rec = s.councils[e - 1];
    if (!rec) return;
    this.councilRefresh = null;
    this.chat.close();
    this.buttons();
    const def = councilFor({ ...s, branch: e === 2 ? s.branch : null } as GameState, e);
    audio.setMood('tension');
    if (this.cinema.current !== 'ship-interior') { this.cinema.current = 'ship-interior'; await this.stage.show(this.ship, 'black', 0.8); }
    this.hud.note('<b>Every vote is in.</b> <span class="dim">The Council\'s choice is revealed.</span>');
    const panel = el('div', 'panel reveal no-advance');
    panel.append(el('div', 'banner', `THE COUNCIL HAS VOTED · ${def.year}`));
    this.layer.appendChild(panel);
    // Votes, one by one
    for (const p of s.players) {
      if (tok.dead) return;
      const v = rec.votes[p.id];
      const row = el('div', `rv-row${p.id === this.room.id ? ' me' : ''}`);
      row.style.setProperty('--fc', CHARACTERS[p.char].color);
      row.append(canvasCopy(SIGILS[p.char], 'emb-sm'), el('div', 'rv-name', escapeHtml(p.name)),
        el('div', 'rv-choice', v ? escapeHtml(def.options.find((o) => o.id === v.option)?.label ?? v.option) : '<span class="dim">did not vote</span>'),
        el('div', 'rv-pts', v ? `${v.points} PP` : ''));
      panel.appendChild(row);
      audio.sfx('tick');
      await sleep(550);
    }
    // Totals
    const totals = el('div', 'totals');
    const max = Math.max(1, ...Object.values(rec.totals));
    for (const o of def.options) {
      const r = el('div', `tot-row${o.id === rec.winner ? ' win' : ''}`);
      r.append(el('span', 'tot-label', escapeHtml(o.label)), el('span', 'tot-bar', `<i style="width:${(rec.totals[o.id] / max) * 100}%"></i>`), el('span', 'tot-n', `${rec.totals[o.id]} PP · ${rec.voters[o.id]} vote${rec.voters[o.id] === 1 ? '' : 's'}`));
      totals.appendChild(r);
    }
    panel.appendChild(totals);
    await sleep(700);
    if (rec.tiebreak) {
      panel.appendChild(el('div', 'tiebreak', `⚖ ${escapeHtml(rec.tiebreak.text)}`));
      audio.sfx('alarm');
      await sleep(1600);
    }
    const win = def.options.find((o) => o.id === rec.winner)!;
    panel.appendChild(el('div', 'winner', `THE COUNCIL CHOOSES: <b>${escapeHtml(win.label)}</b>`));
    audio.sfx('reveal');
    this.stage.flash = 0.4;
    this.hud.note('<span class="dim">Click to continue.</span>');
    await waitInput(this.stage.root, 12000, tok);
    if (tok.dead) return;
    panel.classList.add('out');
    setTimeout(() => panel.remove(), 600);
    // What happens next
    this.cinema.current = '';
    await this.cinema.beats(def.after[rec.winner] ?? [], tok);
    if (tok.dead) return;
    if (e === 1) {
      await this.cinema.jump(2240, 2250, 'The delegates return to cryo. Ten years pass.', tok);
      if (tok.dead) return;
      this.cinema.current = '';
      await this.cinema.beats(ERA2[s.branch ?? 'A'], tok);
    } else {
      await this.cinema.jump(2250, 2550, JUMP2[s.second ?? 'A1'], tok);
    }
    if (tok.dead) return;
    this.room.send({ type: 'ready' });
    this.hud.note('<b>Waking up…</b><br><span class="dim">Waiting for the other delegates.</span>');
    this.waitingBar();
  }

  // ---- final --------------------------------------------------------------------------

  private async final(tok: Token) {
    const s = this.s!;
    const f = finalFor(s);
    audio.setMood('crisis');
    this.cinema.current = '';
    if (!this.room.priv?.myFinal) {
      this.cinema.title('YEAR 2550', f.title, 3000);
      await this.cinema.beats([...f.setting, ...f.crisis], tok);
      if (tok.dead) return;
    } else await this.cinema.show(f.crisis[0].scene, 'black');
    const panel = el('div', 'vote-panel final-panel no-advance');
    this.layer.appendChild(panel);
    let sel: string | null = null;
    const render = () => {
      const mine = this.room.priv?.myFinal ?? null;
      panel.replaceChildren(el('div', 'banner pink', `${f.title} · 2550`), el('div', 'vq', escapeHtml(f.question)), el('div', 'dim small', 'This decision is yours alone. Nobody can make it for you, and nobody sees it until the end.'));
      const opts = el('div', 'vopts');
      for (const o of f.options) opts.appendChild(this.optButton(o, (mine ?? sel) === o.id, !!mine, f.visions[o.id], tok, () => { sel = o.id; audio.sfx('select'); render(); }));
      panel.appendChild(opts);
      if (mine) panel.append(el('div', 'vdone', `YOUR DECISION: <b>${escapeHtml(f.options.find((o) => o.id === mine)?.label ?? mine)}</b>`));
      else {
        const go = el('button', 'btn primary cast', sel ? 'MAKE THIS DECISION' : 'CHOOSE');
        go.disabled = !sel;
        go.onclick = () => {
          if (!sel || !confirm('This is final. Are you sure?')) return;
          this.room.send({ type: 'final', choice: sel });
          audio.sfx('confirm');
          setTimeout(render, 500);
        };
        panel.appendChild(go);
      }
      this.waitingBar();
    };
    render();
    const off = this.room.on(() => { if (this.s?.phase.kind === 'final') render(); });
    this.off.push(off);
    this.hud.note('<b>Your last decision.</b> <span class="dim">You can still talk in the chat (T).</span>');
  }

  private optButton(o: OptionDef, on: boolean, locked: boolean, vision: string | undefined, tok: Token, pick: () => void) {
    const b = el('button', `vopt${on ? ' sel' : ''}`);
    b.disabled = locked;
    b.append(el('div', 'vopt-label', escapeHtml(o.label)), el('div', 'vopt-blurb', escapeHtml(o.blurb)));
    if (this.me === 'vera' && vision) {
      const vb = el('span', 'vision-btn', '◉ VISION');
      vb.onclick = (ev) => { ev.stopPropagation(); void this.vision(vision, tok); };
      b.append(vb);
    }
    b.onclick = () => { if (!locked) pick(); };
    return b;
  }

  // ---- ending -------------------------------------------------------------------------

  private async ending(tok: Token) {
    const s = this.s!;
    const res = s.result;
    if (!res) return;
    const sec = s.second ?? 'A1';
    this.chat.close();
    const mine = res.endings[this.room.id];
    this.hud.note('<b>2550.</b> <span class="dim">Three hundred years of consequences.</span>');
    this.hud.setKnob(null);
    const mood = mine?.mood ?? 'grey';
    audio.setMood(mood === 'light' ? 'future' : mood === 'dark' ? 'dark' : 'space');
    this.cinema.reset();
    const sc = this.cinema.scene(`future:${sec}:${res.outcome}`);
    this.cinema.current = 'end';
    await this.stage.show(sc, 'white', 1.4);
    if (tok.dead) return;
    // 1. What happened to everyone
    const shared = el('div', 'panel end-card no-advance');
    shared.append(el('div', 'end-kicker', 'YEAR 2550 · WHAT THE COUNCIL BECAME'), el('div', 'end-title', escapeHtml(res.name)), el('div', 'end-epigraph', escapeHtml(res.text)), el('div', 'dim small', 'click to continue'));
    this.layer.appendChild(shared);
    audio.sfx('reveal');
    await waitInput(this.stage.root, undefined, tok);
    shared.remove();
    if (tok.dead) return;
    // 2. Your own fate
    if (mine) {
      const card = el('div', `panel end-card mood-${mine.mood} no-advance`);
      card.append(el('div', 'end-kicker', 'YOUR ENDING'), canvasCopy(portrait(this.me ?? 'juno'), 'end-portrait'), el('div', 'end-title', escapeHtml(mine.title)));
      const body = el('div', 'end-lines');
      card.append(body, el('div', 'dim small', 'click to continue'));
      this.layer.appendChild(card);
      if (mine.mood === 'dark') this.stage.tint = '#200810';
      for (const l of mine.lines) { body.appendChild(el('p', '', escapeHtml(l))); audio.sfx('tick'); await sleep(900); if (tok.dead) return; }
      await waitInput(this.stage.root, undefined, tok);
      this.stage.tint = null;
      card.remove();
      if (tok.dead) return;
    }
    // 3. Everyone's fates, alliances revealed
    const board = el('div', 'panel board no-advance');
    board.append(el('div', 'banner', 'THE DELEGATES OF THE ELYSIUM'));
    const f = finalFor(s);
    for (const p of [...s.players].sort((a, b) => b.earned - a.earned)) {
      const e = res.endings[p.id];
      const ch = s.finals?.[p.id] ?? 'absent';
      const row = el('div', `bd-row${p.id === this.room.id ? ' me' : ''}`);
      row.style.setProperty('--fc', CHARACTERS[p.char].color);
      row.append(canvasCopy(SIGILS[p.char], 'emb-sm'), el('span', 'bd-name', `${escapeHtml(p.name)}<br><span class="dim">${CHARACTERS[p.char].name}</span>`),
        el('span', 'bd-score', `${p.earned}<small> infl.</small>`),
        el('span', 'bd-legacy', `<b>${escapeHtml(e?.fate ?? '')}</b><br><span class="dim">${escapeHtml(f.options.find((o) => o.id === ch)?.label ?? 'NOT PRESENT')}</span>`));
      board.appendChild(row);
    }
    const name = (id: string) => escapeHtml(s.players.find((p) => p.id === id)?.name ?? '?');
    if (s.players.length > 1) board.append(el('div', 'end-allies', res.alliances.length ? `SECRET ALLIANCES: ${res.alliances.map(([a, b]) => `${name(a)} & ${name(b)}`).join(' · ')}` : 'No secret alliances were made.'));
    const path = `${s.councils.map((c) => councilFor({ ...s, branch: c.era === 2 ? s.branch : null } as GameState, c.era).options.find((o) => o.id === c.winner)?.label).join(' → ')} → ${OUTCOMES[sec].names[res.outcome]}`;
    board.append(el('div', 'dim small path', escapeHtml(path)));
    const again = el('button', 'btn primary', 'BACK TO TITLE');
    again.onclick = () => this.exit(true);
    board.append(again);
    this.layer.appendChild(board);
    this.hud.note('<b>The story is over.</b> <span class="dim">Other choices lead to other futures: there are four worlds and many endings.</span>');
    this.hud.setKnob('TITLE');
    this.hud.onKnob = () => this.exit(true);
  }
}
