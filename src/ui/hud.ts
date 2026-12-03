import { ABILITIES, CHARACTERS, COMBOS } from '../content/characters';
import { npcPos, type NpcDef } from '../content/npcs';
import { CHAPTERS } from '../content/scenario';
import { audio } from '../engine/audio';
import { SCALE } from '../engine/screen';
import { charSprite, npcSprite, portraitOf } from '../art/sprites';
import { optVisible, ballotVisible } from '../sim/rules';
import type { PlayerState } from '../sim/types';
import { SECTORS, type ObjDef, type RoomDef } from '../world/map';
import type { GameClient } from '../client/game';
import { el, typewrite } from './dom';

/**
 * Everything drawn in the DOM on top of the game: name tags and prompts that
 * follow the world, the HUD frame, dialogue, menus, the council ballot, the
 * journal and chat. Panels freeze movement while open.
 */

type Panel = 'dialogue' | 'menu' | 'council' | 'journal' | 'chat' | null;

export class Hud {
  readonly root: HTMLElement;
  private world = el('div', 'world-labels');
  private top = el('div', 'hud-top');
  private sectors = el('div', 'hud-sectors panel');
  private me = el('div', 'hud-me panel');
  private bar = el('div', 'hud-abilities');
  private feed = el('div', 'hud-feed');
  private toasts = el('div', 'hud-toasts');
  private keys = el('div', 'hud-keys');
  private roomBanner = el('div', 'room-banner');
  private proposal = el('div', 'proposal panel hidden');
  private dlg = el('div', 'dialogue panel hidden');
  private menuEl = el('div', 'menu panel hidden');
  private councilEl = el('div', 'council panel hidden');
  private journalEl = el('div', 'journal panel hidden');
  private chatEl = el('div', 'chat hidden');
  private chatInput = el('input', 'chat-input') as HTMLInputElement;
  private pool: HTMLElement[] = [];
  private used = 0;
  panel: Panel = null;
  private menuItems: { label: string; run: () => void }[] = [];
  private menuSel = 0;
  private dlgAdvance: (() => void) | null = null;
  private seenFeed = 0;
  private seenToasts = 0;
  private lastSecond = -1;
  private councilSel = 0;
  private councilAccuse: string | null = null;
  private councilKey = '';

  constructor(private gc: GameClient, ui: HTMLElement) {
    this.root = el('div', 'hud');
    this.chatEl.append(el('span', 'chat-label', 'SAY'), this.chatInput);
    this.chatInput.maxLength = 90;
    this.chatInput.placeholder = 'Only people nearby will hear you';
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = this.chatInput.value; this.chatInput.value = ''; this.closePanel(); if (v.trim()) gc.room.say(v, gc.x, gc.y); }
      if (e.key === 'Escape') { this.chatInput.value = ''; this.closePanel(); }
    });
    this.keys.innerHTML = '<b>WASD</b> move <b>E</b> interact <b>1 2 3</b> abilities <b>4</b> team-up <b>Enter</b> talk <b>J</b> journal';
    this.root.append(this.world, this.top, this.me, this.sectors, this.bar, this.feed, this.toasts, this.keys, this.roomBanner, this.proposal, this.dlg, this.menuEl, this.councilEl, this.journalEl, this.chatEl);
    ui.append(this.root);
    gc.room.on(() => this.onRoom());
  }

  // ---- keys ----------------------------------------------------------------

  /** Returns true if the HUD consumed the key. */
  handleKey(k: string): boolean {
    if (this.proposal.classList.contains('hidden') === false && (k === 'y' || k === 'n')) { this.answerProposal(k === 'y'); return true; }
    if (this.panel === 'dialogue') {
      if (k === 'escape') { this.closePanel(); return true; }
      if (this.dlgAdvance && (k === 'e' || k === ' ' || k === 'enter')) { this.dlgAdvance(); return true; }
      return this.menuKeys(k);
    }
    if (this.panel === 'menu') { if (k === 'escape') { this.closePanel(); return true; } return this.menuKeys(k); }
    if (this.panel === 'journal') { if (k === 'escape' || k === 'j' || k === 'tab') this.closePanel(); return true; }
    if (this.panel === 'council') return this.councilKeys(k);
    if (k === 'enter' && this.gc.state?.phase === 'explore') { this.openChat(); return true; }
    if (k === 'j' || k === 'tab') { this.openJournal(); return true; }
    return false;
  }

  private menuKeys(k: string) {
    if (!this.menuItems.length) return false;
    if (k === 'arrowdown' || k === 's') { this.menuSel = (this.menuSel + 1) % this.menuItems.length; this.paintMenuSel(); audio.sfx('blip'); return true; }
    if (k === 'arrowup' || k === 'w') { this.menuSel = (this.menuSel + this.menuItems.length - 1) % this.menuItems.length; this.paintMenuSel(); audio.sfx('blip'); return true; }
    if (k === 'e' || k === ' ' || k === 'enter') { this.menuItems[this.menuSel]?.run(); return true; }
    const n = Number(k);
    if (n >= 1 && n <= this.menuItems.length) { this.menuItems[n - 1].run(); return true; }
    return true;
  }

  private paintMenuSel() {
    const host = this.panel === 'menu' ? this.menuEl : this.dlg;
    host.querySelectorAll('.opt').forEach((o, i) => o.classList.toggle('sel', i === this.menuSel));
  }

  private open(p: Panel) { this.panel = p; this.gc.frozen = p !== null && p !== 'council'; if (p) this.gc.cancelChannel(); }
  closePanel() {
    for (const e of [this.dlg, this.menuEl, this.journalEl, this.chatEl]) e.classList.add('hidden');
    this.panel = null; this.gc.frozen = false; this.dlgAdvance = null; this.menuItems = [];
    this.chatInput.blur();
  }

  // ---- dialogue --------------------------------------------------------------

  /** Show lines one at a time. Resolves when the reader has advanced through them
   *  (the last line resolves as soon as it's typed, unless waitLast). */
  private async lines(name: string, portrait: HTMLCanvasElement | null, lines: string[], pitch = 1, waitLast = false) {
    this.dlg.classList.remove('hidden');
    this.dlg.innerHTML = '';
    const head = el('div', 'dlg-head');
    if (portrait) { const c = el('canvas', 'dlg-portrait') as HTMLCanvasElement; c.width = portrait.width; c.height = portrait.height; c.getContext('2d')!.drawImage(portrait, 0, 0); head.append(c); }
    const body = el('div', 'dlg-body');
    body.append(el('div', 'dlg-name', esc(name)));
    const text = el('div', 'dlg-text');
    body.append(text);
    head.append(body);
    const more = el('div', 'dlg-more hidden', '▼');
    this.dlg.append(head, more);
    this.dlg.onclick = (e) => { if (!(e.target as HTMLElement).closest('.opt')) this.dlgAdvance?.(); };
    for (let i = 0; i < lines.length; i++) {
      if (this.panel !== 'dialogue') return false;
      const last = i === lines.length - 1 && !waitLast;
      const tw = typewrite(text, lines[i], 16, pitch);
      let typing = true;
      more.classList.add('hidden');
      await new Promise<void>((res) => {
        this.dlgAdvance = () => { if (typing) tw.skip(); else res(); };
        void tw.done.then(() => { typing = false; if (last) res(); else more.classList.remove('hidden'); });
      });
    }
    this.dlgAdvance = null;
    more.classList.add('hidden');
    return this.panel === 'dialogue';
  }

  private optionsIn(host: HTMLElement, items: { label: string; tag?: string; run: () => void }[]) {
    const list = el('div', 'opts');
    this.menuItems = items;
    this.menuSel = 0;
    items.forEach((it, i) => {
      const b = el('button', 'opt' + (i === 0 ? ' sel' : ''));
      b.innerHTML = `<span class="opt-n">${i + 1}</span>${it.tag ? `<span class="tag">${it.tag}</span>` : ''}${esc(it.label)}`;
      b.onclick = () => it.run();
      b.onmouseenter = () => { this.menuSel = i; this.paintMenuSel(); };
      list.append(b);
    });
    host.append(list);
  }

  async talkTo(n: NpcDef) {
    const gc = this.gc;
    const s = gc.state!, me = gc.mePlayer!;
    this.open('dialogue');
    audio.sfx('select');
    const portrait = portraitOf(npcSprite(n.id), '#7997e6', 40);
    const say = n.say[s.chapter];
    const opener = say[me.char] ?? say.any ?? '...';
    if (!(await this.lines(n.name, portrait, [opener], n.pitch))) return;
    while (this.panel === 'dialogue') {
      const st = gc.state!, meNow = gc.mePlayer!;
      const lead = [...st.players].filter((p) => p.id !== meNow.id).sort((a, b) => b.control - a.control)[0];
      const opts = n.opts.filter((o) => optVisible(o, meNow, st.chapter, st.flags, n.id));
      const choice = await new Promise<string | null>((res) => {
        this.optionsIn(this.dlg, [
          ...opts.map((o) => ({ label: o.label.replace('{leader}', lead?.name ?? 'the frontrunner'), tag: o.ability ? ABILITIES[o.ability].name.toUpperCase() : o.chars ? CHARACTERS[meNow.char].name.toUpperCase() : undefined, run: () => res(o.id) })),
          { label: 'Leave.', run: () => res(null) },
        ]);
      });
      if (!choice) { this.closePanel(); return; }
      this.menuItems = [];
      // Close enough? (NPCs wander.)
      const [nx, ny] = npcPos(n, gc.npcTime());
      if (Math.hypot(nx - gc.x, ny - gc.y) > 80) { await this.lines(n.name, portrait, ["(They've wandered off mid-sentence.)"], 1, true); this.closePanel(); return; }
      this.dlg.querySelector('.opts')?.remove();
      const text = this.dlg.querySelector('.dlg-text');
      if (text) text.textContent = '…';
      const reply = await gc.room.ask({ a: 'talk', npc: n.id, opt: choice, req: 0 });
      if (!(await this.lines(n.name, portrait, reply, n.pitch))) return;
    }
  }

  async useObject(o: ObjDef) {
    const gc = this.gc;
    this.open('dialogue');
    this.dlg.classList.remove('hidden');
    this.dlg.innerHTML = '<div class="dlg-head"><div class="dlg-body"><div class="dlg-name">' + esc(o.label ?? '') + '</div><div class="dlg-text">…</div></div></div>';
    const reply = await gc.room.ask({ a: 'use', obj: o.id, req: 0 });
    if (this.panel !== 'dialogue') return;
    if (reply[0] === 'CAMERA LOG' || reply[0]?.startsWith('ARCHIVE')) {
      // Show the log as a list in one page.
      this.dlg.innerHTML = '';
      this.dlg.append(el('div', 'dlg-name', esc(reply[0])));
      const list = el('div', 'dlg-log');
      reply.slice(1).forEach((l) => list.append(el('div', '', esc(l))));
      this.dlg.append(list);
      this.optionsIn(this.dlg, [{ label: 'Close.', run: () => this.closePanel() }]);
      return;
    }
    await this.lines(o.label ?? '', null, reply, 1, true);
    this.closePanel();
  }

  // ---- players, alliances ---------------------------------------------------

  playerMenu(p: PlayerState) {
    const gc = this.gc, s = gc.state!;
    const me = gc.room.id;
    const disguised = p.disguiseUntil > gc.hostNow();
    const ally = s.alliances.find((a) => (a.a === me && a.b === p.id) || (a.b === me && a.a === p.id));
    const items: { label: string; run: () => void }[] = [];
    if (!ally && !disguised) items.push({ label: `Offer ${p.name} an alliance`, run: () => { gc.room.send({ a: 'propose', to: p.id }); this.closePanel(); } });
    if (ally?.combo && !ally.used) items.push({ label: `Use ${COMBOS[ally.combo].name} with ${p.name}`, run: () => { gc.room.send({ a: 'combo', partner: p.id }); audio.sfx('reveal'); this.closePanel(); } });
    if (ally && (!ally.combo || ally.used)) items.push({ label: `You're allied with ${p.name}.`, run: () => this.closePanel() });
    items.push({ label: 'Never mind.', run: () => this.closePanel() });
    this.showMenu(disguised ? 'Someone in a grey uniform' : `${p.name} — ${CHARACTERS[p.char].title}`, items);
  }

  teamMenu() {
    const list = this.gc.comboList();
    if (!list.length) { this.toast('No team-up ready. Walk up to another player, press E and offer an alliance.'); return; }
    const s = this.gc.state!;
    this.showMenu('Team-up powers', [
      ...list.map((c) => ({ label: `${c.combo.name} with ${s.players.find((p) => p.id === c.partner)?.name}: ${c.combo.effect}`, run: () => { this.gc.room.send({ a: 'combo', partner: c.partner }); audio.sfx('reveal'); this.closePanel(); } })),
      { label: 'Not yet.', run: () => this.closePanel() },
    ]);
  }

  private showMenu(title: string, items: { label: string; run: () => void }[]) {
    this.open('menu');
    this.menuEl.classList.remove('hidden');
    this.menuEl.innerHTML = '';
    this.menuEl.append(el('div', 'dlg-name', esc(title)));
    this.optionsIn(this.menuEl, items);
  }

  private answerProposal(yes: boolean) {
    const from = this.gc.room.proposals.shift();
    if (from) this.gc.room.send({ a: 'answer', from, yes });
    audio.sfx(yes ? 'confirm' : 'blip');
    this.paintProposal();
  }

  private paintProposal() {
    const from = this.gc.room.proposals[0];
    const p = from ? this.gc.state?.players.find((x) => x.id === from) : null;
    this.proposal.classList.toggle('hidden', !p);
    if (!p) return;
    const combo = Object.values(COMBOS).find((c) => c.pair.includes(p.char) && c.pair.includes(this.gc.mePlayer!.char) && p.char !== this.gc.mePlayer!.char);
    this.proposal.innerHTML = `<div class="dlg-name" style="--c:${CHARACTERS[p.char].color}">${esc(p.name)} offers an alliance</div>${combo ? `<div class="small">Together you'd unlock <b>${combo.name}</b>: ${esc(combo.effect)}</div>` : ''}<div class="prop-keys"><button class="btn" data-y>Y — accept</button><button class="btn ghost" data-n>N — decline</button></div>`;
    (this.proposal.querySelector('[data-y]') as HTMLElement).onclick = () => this.answerProposal(true);
    (this.proposal.querySelector('[data-n]') as HTMLElement).onclick = () => this.answerProposal(false);
  }

  // ---- journal, chat --------------------------------------------------------

  private openJournal() {
    const gc = this.gc, me = gc.mePlayer;
    if (!me) return;
    this.open('journal');
    const c = CHARACTERS[me.char];
    const intel = gc.room.intel;
    const combos = gc.comboList();
    this.journalEl.classList.remove('hidden');
    this.journalEl.innerHTML = `
      <div class="j-col">
        <div class="dlg-name" style="--c:${c.color}">${c.name} — ${c.title}</div>
        <div class="small dim">${esc(c.personality)}</div>
        <div class="j-h">Secret agenda</div><div class="agenda">${esc(gc.room.agenda || '…')}</div>
        <div class="j-h">Abilities</div>
        ${c.abilities.map((a, i) => `<div class="j-ab"><b>${i + 1} ${ABILITIES[a].name}</b> ${esc(ABILITIES[a].howTo)}</div>`).join('')}
        <div class="j-h">Strong in</div><div class="small">${esc(c.advantage)}</div>
        <div class="j-h">Weak spot</div><div class="small">${esc(c.weakness)}</div>
        ${combos.length ? `<div class="j-h">Team-ups ready</div>${combos.map((x) => `<div class="small"><b>${x.combo.name}</b>: ${esc(x.combo.effect)}</div>`).join('')}` : ''}
      </div>
      <div class="j-col">
        <div class="j-h">What you've learned</div>
        ${intel.length ? intel.map((i) => `<div class="intel"><b>${esc(i.title)}</b><div>${esc(i.text)}</div></div>`).join('') : '<div class="small dim">Nothing yet. People on this ship know things. Ask them.</div>'}
      </div>
      <div class="j-close small dim">J or Esc to close</div>`;
  }

  private openChat() {
    this.open('chat');
    this.chatEl.classList.remove('hidden');
    this.chatInput.focus();
  }

  // ---- council ----------------------------------------------------------------

  private paintCouncil() {
    const gc = this.gc, s = gc.state!, me = gc.mePlayer!;
    const ch = CHAPTERS[s.chapter];
    const intel = new Set(gc.room.intel.map((i) => i.id));
    const opts = ch.ballot.filter((o) => ballotVisible(o, me.char, intel));
    const voted = s.players.filter((p) => p.voted).length;
    const key = `${s.chapter}|${me.voted}|${voted}|${this.councilSel}|${this.councilAccuse}|${opts.length}`;
    if (key === this.councilKey) return;
    this.councilKey = key;
    this.councilEl.classList.remove('hidden');
    if (me.voted) {
      this.councilEl.innerHTML = `<div class="c-q">${esc(ch.question)}</div><div class="c-wait">Your ballot is in. Waiting for the council… ${voted}/${s.players.filter((p) => p.connected).length}</div>`;
      return;
    }
    const others = s.players.filter((p) => p.id !== me.id);
    this.councilEl.innerHTML = `<div class="c-q">${esc(ch.question)}</div><div class="small dim">Secret ballot. Nobody sees how you voted.</div>`;
    const list = el('div', 'opts');
    opts.forEach((o, i) => {
      const b = el('button', 'opt c-opt' + (i === this.councilSel ? ' sel' : ''));
      const special = o.chars ? '<span class="tag">NEGOTIATE</span>' : o.needIntel ? '<span class="tag">YOU KNOW THIS</span>' : '';
      b.innerHTML = `<span class="opt-n">${i + 1}</span>${special}<b>${esc(o.label)}</b><div class="c-hint">${esc(o.hint)}</div>`;
      b.onclick = () => { this.councilSel = i; this.paintCouncil(); };
      list.append(b);
    });
    const acc = el('div', 'c-accuse');
    acc.innerHTML = `<span class="small dim">Accuse someone of sabotage (optional):</span>`;
    const pick = (id: string | null, label: string) => {
      const b = el('button', 'chip' + (this.councilAccuse === id ? ' on' : ''), esc(label));
      b.onclick = () => { this.councilAccuse = id; this.paintCouncil(); };
      acc.append(b);
    };
    pick(null, 'Nobody');
    others.forEach((p) => pick(p.id, p.name));
    const cast = el('button', 'btn cast', 'Cast ballot (Enter)');
    cast.onclick = () => this.castVote(opts.map((o) => o.id));
    this.councilEl.append(list, acc, cast);
    (this.councilEl as HTMLElement & { _opts?: string[] })._opts = opts.map((o) => o.id);
  }

  private councilKeys(k: string) {
    const opts = (this.councilEl as HTMLElement & { _opts?: string[] })._opts ?? [];
    if (!opts.length || this.gc.mePlayer?.voted) return true;
    if (k === 'arrowdown' || k === 's') this.councilSel = (this.councilSel + 1) % opts.length;
    else if (k === 'arrowup' || k === 'w') this.councilSel = (this.councilSel + opts.length - 1) % opts.length;
    else if (Number(k) >= 1 && Number(k) <= opts.length) this.councilSel = Number(k) - 1;
    else if (k === 'enter' || k === 'e') { this.castVote(opts); return true; }
    this.paintCouncil();
    return true;
  }

  private castVote(opts: string[]) {
    const id = opts[this.councilSel];
    if (!id) return;
    this.gc.room.send({ a: 'vote', opt: id, accuse: this.councilAccuse });
    audio.sfx('confirm');
  }

  // ---- toasts, feed, banners ---------------------------------------------------

  toast(text: string) {
    const t = el('div', 'toast', esc(text));
    this.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 4800);
    while (this.toasts.children.length > 4) this.toasts.firstChild?.remove();
  }

  roomTitle(r: RoomDef) {
    this.roomBanner.innerHTML = `<div class="rb-name">${esc(r.name)}</div><div class="rb-blurb">${esc(r.blurb)}</div>`;
    this.roomBanner.classList.remove('show');
    void this.roomBanner.offsetWidth;
    this.roomBanner.classList.add('show');
  }

  private onRoom() {
    const room = this.gc.room;
    while (this.seenToasts < room.toasts.length) this.toast(room.toasts[this.seenToasts++]);
    this.paintProposal();
  }

  // ---- per frame -------------------------------------------------------------

  frame(camX: number, camY: number, t: number) {
    const gc = this.gc, s = gc.state;
    if (!s) return;
    const me = gc.mePlayer;
    const exploring = s.phase === 'explore';
    this.root.classList.toggle('council-mode', s.phase === 'council');
    this.root.classList.toggle('hidden-hud', s.phase !== 'explore' && s.phase !== 'council');

    // Council panel
    if (s.phase === 'council' && me) { if (this.panel !== 'council') { this.closePanel(); this.panel = 'council'; this.councilSel = 0; this.councilAccuse = null; this.councilKey = ''; } this.paintCouncil(); }
    else if (this.panel === 'council') { this.panel = null; this.councilEl.classList.add('hidden'); }
    if (!exploring && (this.panel === 'dialogue' || this.panel === 'menu' || this.panel === 'chat')) this.closePanel();

    // ---- world labels (name tags, prompts, bubbles, channels)
    this.used = 0;
    const S = SCALE;
    const now = gc.hostNow();
    for (const p of s.players) {
      const pos = gc.playerPos(p);
      if (!pos) continue;
      const sx = (pos.x - camX) * S, sy = (pos.y - camY - 38) * S;
      const disguised = p.disguiseUntil > now;
      const tag = this.label('tag');
      tag.textContent = disguised ? '???' : p.name + (p.exposed ? ' ⚠' : '');
      tag.style.setProperty('--c', disguised ? '#9aa8e0' : CHARACTERS[p.char].colorHi);
      tag.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      if (pos.c) {
        const bar = this.label('chbar');
        bar.style.transform = `translate(${sx}px, ${sy + 3 * S}px) translate(-50%, 0)`;
        bar.style.setProperty('--p', String(Math.min(1, pos.c[1])));
        bar.dataset.k = pos.c[0];
      }
    }
    // Chat bubbles (only from people near you)
    const tnow = performance.now();
    for (const b of gc.room.bubbles) {
      if (tnow - b.at > 6000) continue;
      if (Math.hypot(b.x - gc.x, b.y - gc.y) > 190) continue;
      const p = s.players.find((x) => x.id === b.id);
      const pos = p ? gc.playerPos(p) : null;
      const x = pos?.x ?? b.x, y = pos?.y ?? b.y;
      const e = this.label('bubble');
      e.textContent = b.text;
      e.style.transform = `translate(${(x - camX) * S}px, ${(y - camY - 46) * S}px) translate(-50%, -100%)`;
      e.style.opacity = String(Math.min(1, (6000 - (tnow - b.at)) / 800));
    }
    // Interaction prompt
    if (gc.target && exploring && !this.panel) {
      const tg = gc.target;
      const e = this.label('prompt');
      e.innerHTML = `<span class="key">E</span>${esc(gc.promptFor(tg))}`;
      const yOff = tg.kind === 'npc' ? npcSprite(tg.npc.id).height + 6 : tg.kind === 'player' ? 44 : 8;
      e.style.transform = `translate(${(tg.x - camX) * S}px, ${(tg.y - camY - yOff) * S}px) translate(-50%, -100%)`;
    }
    // Your own channel
    if (gc.channel) {
      const e = this.label('chlabel');
      e.textContent = gc.channel.label;
      e.style.transform = `translate(${(gc.x - camX) * S}px, ${(gc.y - camY + 6) * S}px) translate(-50%, 0)`;
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].style.display = 'none';

    // ---- HUD
    const sec = Math.max(0, Math.ceil((s.phaseEnds - now) / 1000));
    if (sec !== this.lastSecond || t % 0.5 < 0.02) {
      this.lastSecond = sec;
      if (sec <= 10 && sec > 0 && s.phase === 'explore') audio.sfx('tick');
      const ch = CHAPTERS[s.chapter];
      const tens = Math.round(s.tension);
      this.top.innerHTML = `
        <div class="hud-chapter">${esc(ch.title)}</div>
        <div class="hud-obj">${s.phase === 'council' ? 'The council is voting.' : esc(ch.objective)}</div>
        <div class="hud-timer ${sec <= 10 ? 'warn' : ''}">${s.phase === 'council' ? 'VOTE' : 'COUNCIL IN'} ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}</div>
        <div class="tension"><span>TENSION</span><div class="tbar"><div class="tfill ${tens >= 75 ? 'crit' : tens >= 40 ? 'warn' : ''}" style="width:${tens}%"></div></div><span class="tnum">${tens}</span></div>`;
      if (me) this.paintMe(me);
      this.paintSectors();
    }
    // Feed
    const fresh = s.feed.filter((f) => f.id > this.seenFeed);
    for (const f of fresh) {
      this.seenFeed = f.id;
      const e = el('div', `feed-item ${f.kind}`, esc(f.text));
      this.feed.append(e);
      if (f.kind === 'alert') audio.sfx('alarm'); else if (f.kind === 'bad') audio.sfx('glitch'); else audio.sfx('radio');
      setTimeout(() => e.classList.add('out'), 9000);
      setTimeout(() => e.remove(), 9800);
      while (this.feed.children.length > 5) this.feed.firstChild?.remove();
    }
  }

  private label(cls: string) {
    let e = this.pool[this.used];
    if (!e) { e = el('div'); this.pool.push(e); this.world.append(e); }
    this.used++;
    e.className = 'wl ' + cls;
    e.style.display = '';
    e.style.opacity = '';
    return e;
  }

  private paintMe(me: PlayerState) {
    const c = CHARACTERS[me.char];
    const now = this.gc.hostNow();
    if (!this.me.dataset.char || this.me.dataset.char !== me.char + me.alt) {
      this.me.dataset.char = me.char + me.alt;
      this.me.innerHTML = '';
      const img = portraitOf(charSprite(me.char, 0, 0, me.alt), c.color, 40);
      const cv = el('canvas', 'me-portrait') as HTMLCanvasElement;
      cv.width = img.width; cv.height = img.height; cv.getContext('2d')!.drawImage(img, 0, 0);
      this.me.append(cv, el('div', 'me-info'));
    }
    const rate = SECTORS.filter((s) => this.gc.state!.sectors[s.id].owner === me.id).length;
    (this.me.querySelector('.me-info') as HTMLElement).innerHTML = `
      <div class="dlg-name" style="--c:${c.color}">${esc(me.name)}</div>
      <div class="small dim">${c.name}, ${c.title}</div>
      <div class="me-control"><b>${Math.floor(me.control)}</b> Control <span class="dim">${rate ? `· ${rate} sector${rate > 1 ? 's' : ''}` : ''}</span></div>
      <div class="small dim">Civilian support ${me.support >= 0 ? '+' : ''}${me.support}${me.booster ? ' · booster on' : ''}${me.shieldUntil > now ? ' · shielded' : ''}${me.disguiseUntil > now ? ' · disguised' : ''}</div>`;
    // Ability bar
    const slots = c.abilities.map((a, i) => {
      const d = ABILITIES[a];
      const left = Math.max(0, Math.ceil(((me.cd[a] ?? 0) - now) / 1000));
      const kind = d.use === 'dialogue' ? 'TALK' : d.use === 'passive' ? 'PASSIVE' : '';
      return `<div class="ab ${left ? 'cool' : ''}" title="${esc(d.sheet)}"><span class="key">${i + 1}</span><b>${d.name}</b>${kind ? `<i>${kind}</i>` : ''}${left ? `<span class="cd">${left}</span>` : ''}</div>`;
    });
    const combos = this.gc.comboList();
    if (combos.length) slots.push(`<div class="ab team"><span class="key">4</span><b>${combos[0].combo.name}</b><i>TEAM-UP</i></div>`);
    this.bar.innerHTML = slots.join('');
  }

  private paintSectors() {
    const s = this.gc.state!;
    const now = this.gc.hostNow();
    this.sectors.innerHTML = '<div class="sec-h">SPACE CONTROL</div>' + SECTORS.map((d) => {
      const st = s.sectors[d.id];
      const o = st.owner ? s.players.find((p) => p.id === st.owner) : null;
      const flag = d.id === 'relay' && s.relayDown ? 'DOWN' : st.sabotagedUntil > now ? 'SABOTAGED' : st.fortifiedUntil > now ? 'FORTIFIED' : '';
      return `<div class="sec"><span class="dot" style="background:${o ? CHARACTERS[o.char].color : '#2a3054'}"></span><span class="sec-n">${d.name}</span><span class="sec-o" style="color:${o ? CHARACTERS[o.char].colorHi : '#7d8db0'}">${o ? esc(o.name) : '—'}</span>${flag ? `<span class="sec-f">${flag}</span>` : ''}</div>`;
    }).join('');
  }
}

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

