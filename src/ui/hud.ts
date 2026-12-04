import { ABILITIES, CHARACTERS, COMBOS } from '../content/characters';
import { NPC, npcPos, type NpcDef, type NpcId } from '../content/npcs';
import { CHAPTERS, npcVariant } from '../content/scenario';
import { audio } from '../engine/audio';
import { SCALE } from '../engine/screen';
import { portrait } from '../art/chars';
import { npcSprite, portraitOf } from '../art/sprites';
import { ballotVisible, optCost, optionsFor } from '../sim/rules';
import type { Mood, PlayerState } from '../sim/types';
import { SECTORS, type ObjDef, type RoomDef } from '../world/map';
import type { GameClient } from '../client/game';
import { el, typewrite } from './dom';

/**
 * Everything drawn in the DOM on top of the game: name tags and prompts that
 * follow the world, the HUD frame, dialogue, menus, the council (speaker strip,
 * statements and ballot), the journal and chat. Panels freeze movement.
 */

type Panel = 'dialogue' | 'menu' | 'journal' | 'chat' | null;
type Item = { label: string; tag?: string; run: () => void };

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
  private strip = el('div', 'speaker-strip hidden');
  private journalEl = el('div', 'journal panel hidden');
  private chatEl = el('div', 'chat hidden');
  private chatInput = el('input', 'chat-input') as HTMLInputElement;
  private pool: HTMLElement[] = [];
  private used = 0;
  panel: Panel = null;
  private menuItems: Item[] = [];
  private menuSel = 0;
  private dlgAdvance: (() => void) | null = null;
  private seenFeed = 0;
  private seenToasts = 0;
  private lastSecond = -1;
  private councilSel = 0;
  private councilAccuse: string | null = null;
  private councilKey = '';
  private councilOpts: string[] = [];
  private stripKey = '';
  private meKey = '';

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
    this.root.append(this.world, this.top, this.me, this.sectors, this.bar, this.feed, this.toasts, this.keys, this.roomBanner, this.strip, this.proposal, this.dlg, this.menuEl, this.councilEl, this.journalEl, this.chatEl);
    ui.append(this.root);
    this.off = gc.room.on(() => this.onRoom());
    this.seenToasts = gc.room.toasts.length;
  }
  private off: () => void;
  destroy() { this.off(); this.root.remove(); }

  // ---- keys ----------------------------------------------------------------

  /** Returns true if the HUD consumed the key. */
  handleKey(k: string): boolean {
    if (!this.proposal.classList.contains('hidden') && (k === 'y' || k === 'n')) { this.answerOffer(k === 'y'); return true; }
    if (this.panel === 'dialogue') {
      if (k === 'escape') { this.closePanel(); return true; }
      if (this.dlgAdvance && (k === 'e' || k === ' ' || k === 'enter')) { this.dlgAdvance(); return true; }
      return this.menuKeys(k);
    }
    if (this.panel === 'menu') { if (k === 'escape') { this.closePanel(); return true; } return this.menuKeys(k); }
    if (this.panel === 'journal') { if (k === 'escape' || k === 'j' || k === 'tab') this.closePanel(); return true; }
    const s = this.gc.state;
    if (s?.phase === 'council' && s.meeting && this.gc.hostNow() >= s.meeting.scriptEnds) return this.councilKeys(k);
    if (k === 'enter' && (s?.phase === 'explore' || s?.phase === 'gather')) { this.openChat(); return true; }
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

  private open(p: Panel) { this.panel = p; this.gc.frozen = p !== null; if (p) this.gc.cancelChannel(); }
  closePanel() {
    for (const e of [this.dlg, this.menuEl, this.journalEl, this.chatEl]) e.classList.add('hidden');
    this.panel = null; this.gc.frozen = false; this.dlgAdvance = null; this.menuItems = [];
    this.chatInput.blur();
  }

  // ---- dialogue --------------------------------------------------------------

  /** Show lines one at a time. Resolves when the reader has advanced through them
   *  (the last line resolves as soon as it's typed, unless waitLast). */
  private async lines(name: string, pic: HTMLCanvasElement | null, lines: string[], pitch = 1, waitLast = false) {
    this.dlg.classList.remove('hidden');
    this.dlg.innerHTML = '';
    const head = el('div', 'dlg-head');
    if (pic) head.append(copy(pic, 'dlg-portrait'));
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

  private optionsIn(host: HTMLElement, items: Item[]) {
    host.querySelector('.opts')?.remove();
    const list = el('div', 'opts');
    this.menuItems = items;
    this.menuSel = 0;
    items.forEach((it, i) => {
      const b = el('button', 'opt' + (i === 0 ? ' sel' : ''));
      b.innerHTML = `<span class="opt-n">${i + 1}</span>${it.tag ?? ''}${esc(it.label)}`;
      b.onclick = () => it.run();
      b.onmouseenter = () => { this.menuSel = i; this.paintMenuSel(); };
      list.append(b);
    });
    host.append(list);
  }

  private npcPortrait(id: NpcId) {
    const s = this.gc.state;
    const v = s ? npcVariant(id, s.chapter, s.world, s.flags) : '';
    return portraitOf(npcSprite(id, 0, v), '#7997e6', 40);
  }

  async talkTo(n: NpcDef) {
    const gc = this.gc;
    const s = gc.state!, me = gc.mePlayer!;
    this.open('dialogue');
    audio.sfx('select');
    const pic = n.terminal ? null : this.npcPortrait(n.id);
    const say = n.say[s.chapter];
    const opener = say[me.char] ?? say.any ?? '...';
    if (!(await this.lines(n.name, pic, [opener], n.pitch))) return;
    while (this.panel === 'dialogue') {
      const st = gc.state!, meNow = gc.mePlayer!;
      const rap = gc.room.secret?.rap ?? {};
      const lead = [...st.players].filter((p) => p.id !== meNow.id).sort((a, b) => b.influence - a.influence)[0];
      const opts = optionsFor(n.id, meNow, st.chapter, st.flags, rap);
      const schemes = gc.room.secret?.schemes ?? 0;
      const choice = await new Promise<{ id: string; target?: boolean } | null>((res) => {
        this.optionsIn(this.dlg, [
          ...opts.map((o) => {
            const cost = optCost(o, meNow.char);
            const tags = [
              o.ability ? `<span class="tag">${ABILITIES[o.ability].name.toUpperCase()}</span>` : o.chars ? `<span class="tag">${CHARACTERS[meNow.char].name.toUpperCase()}</span>` : '',
              o.effect?.scheme ? `<span class="tag scheme">SCHEME ${schemes}</span>` : '',
              cost ? `<span class="tag cost">${cost}</span>` : '',
            ].join('');
            return { label: o.label.replace('{leader}', lead?.name ?? 'the frontrunner'), tag: tags, run: () => res({ id: o.id, target: o.target }) };
          }),
          { label: 'Leave.', run: () => res(null) },
        ]);
      });
      if (!choice) { this.closePanel(); return; }
      let target: string | undefined;
      if (choice.target) {
        const others = st.players.filter((p) => p.id !== meNow.id);
        target = await new Promise<string | undefined>((res) => {
          const text = this.dlg.querySelector('.dlg-text');
          if (text) text.textContent = 'Who?';
          this.optionsIn(this.dlg, [...others.map((p) => ({ label: `${p.name} (${CHARACTERS[p.char].name})`, run: () => res(p.id) })), { label: 'Never mind.', run: () => res(undefined) }]);
        });
        if (!target) continue;
      }
      this.menuItems = [];
      // Close enough? (NPCs wander.)
      if (!n.terminal) {
        const [nx, ny] = npcPos(n, gc.npcTime());
        if (Math.hypot(nx - gc.x, ny - gc.y) > 80) { await this.lines(n.name, pic, ["(They've wandered off mid-sentence.)"], 1, true); this.closePanel(); return; }
      }
      this.dlg.querySelector('.opts')?.remove();
      const text = this.dlg.querySelector('.dlg-text');
      if (text) text.textContent = '…';
      const reply = await gc.room.ask({ a: 'talk', npc: n.id, opt: choice.id, req: 0, target });
      if (!(await this.lines(n.name, pic, reply, n.pitch))) return;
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

  // ---- players, alliances, team-ups --------------------------------------------

  playerMenu(p: PlayerState) {
    const gc = this.gc;
    const disguised = p.disguiseUntil > gc.hostNow();
    const deal = gc.deals().find((d) => d.partner === p.id);
    const items: Item[] = [];
    if (!deal && !disguised) items.push({ label: `Offer ${p.name} an alliance`, run: () => { gc.room.send({ a: 'propose', to: p.id }); this.closePanel(); } });
    if (deal?.canCombo) items.push({ label: `Team up: ${COMBOS[deal.al.combo!].name}…`, run: () => this.splitMenu(p.id) });
    if (deal?.canRenege) items.push({ label: `Keep the whole ${deal.al.pot} from your team-up (they'll find out)`, tag: '<span class="tag scheme">BETRAY</span>', run: () => { gc.room.send({ a: 'renege', partner: p.id }); audio.sfx('glitch'); this.closePanel(); } });
    if (!disguised) items.push({ label: `Quietly send ${p.name} Influence…`, run: () => this.giveMenu(p) });
    if (deal && !deal.canCombo && !deal.canRenege) items.push({ label: deal.al.used ? `Team-up done. ${deal.al.settled ? 'Settled.' : `Pot of ${deal.al.pot} pays out at the council.`}` : `You're allied with ${p.name}.`, run: () => this.closePanel() });
    items.push({ label: 'Never mind.', run: () => this.closePanel() });
    this.showMenu(disguised ? 'Someone in a grey uniform' : `${p.name}${p.bot ? ' (AI)' : ''} · ${CHARACTERS[p.char].name}, ${CHARACTERS[p.char].title}`, items);
  }

  private giveMenu(p: PlayerState) {
    const me = this.gc.mePlayer!;
    const amounts = [3, 6, 10].filter((n) => n <= me.influence);
    this.showMenu(`Send ${p.name} Influence (you have ${Math.floor(me.influence)})`, [
      ...amounts.map((n) => ({ label: `Send ${n}`, run: () => { this.gc.room.send({ a: 'give', to: p.id, amount: n }); audio.sfx('confirm'); this.closePanel(); } })),
      { label: 'Never mind.', run: () => this.closePanel() },
    ]);
  }

  /** Propose a team-up and how to split what it earns. */
  private splitMenu(partner: string) {
    const s = this.gc.state!;
    const deal = this.gc.deals().find((d) => d.partner === partner);
    if (!deal?.al.combo) return;
    const def = COMBOS[deal.al.combo];
    const name = s.players.find((p) => p.id === partner)?.name ?? 'them';
    this.showMenu(`${def.name} with ${name}: ${def.effect} Shared pot ${def.pot}, paid at the council. How do you split it?`, [
      ...[70, 60, 50, 40, 30].map((k) => ({ label: `${k} for you / ${100 - k} for ${name}`, run: () => { this.gc.room.send({ a: 'combo', partner, split: k }); audio.sfx('select'); this.closePanel(); } })),
      { label: 'Not yet.', run: () => this.closePanel() },
    ]);
  }

  teamMenu() {
    const s = this.gc.state!;
    const list = this.gc.deals().filter((d) => d.canCombo);
    if (!list.length) { this.toast('No team-up ready. Walk up to another player, press E and offer an alliance.'); return; }
    this.showMenu('Team-ups', [
      ...list.map((d) => ({ label: `${COMBOS[d.al.combo!].name} with ${s.players.find((p) => p.id === d.partner)?.name}: ${COMBOS[d.al.combo!].effect}`, run: () => this.splitMenu(d.partner) })),
      { label: 'Not yet.', run: () => this.closePanel() },
    ]);
  }

  private showMenu(title: string, items: Item[]) {
    this.open('menu');
    this.menuEl.classList.remove('hidden');
    this.menuEl.innerHTML = '';
    this.menuEl.append(el('div', 'dlg-name', esc(title)));
    this.optionsIn(this.menuEl, items);
  }

  /** Alliance proposals and team-up offers share one prompt. */
  private answerOffer(yes: boolean) {
    const room = this.gc.room;
    if (room.proposals.length) {
      const from = room.proposals.shift()!;
      room.send({ a: 'answer', from, yes });
    } else if (room.comboOffers.length) {
      const o = room.comboOffers.shift()!;
      room.send({ a: 'comboAnswer', from: o.from, yes });
    }
    audio.sfx(yes ? 'confirm' : 'blip');
    this.paintProposal();
  }

  private paintProposal() {
    const room = this.gc.room, s = this.gc.state, me = this.gc.mePlayer;
    if (!s || !me) return;
    const from = room.proposals[0];
    const offer = !from ? room.comboOffers[0] : null;
    const p = s.players.find((x) => x.id === (from ?? offer?.from));
    this.proposal.classList.toggle('hidden', !p);
    if (!p) return;
    let body: string;
    if (from) {
      const combo = Object.values(COMBOS).find((c) => c.pair.includes(p.char) && c.pair.includes(me.char) && p.char !== me.char);
      body = `<div class="dlg-name" style="--c:${CHARACTERS[p.char].color}">${esc(p.name)} offers an alliance</div>${combo ? `<div class="small">Together you'd unlock <b>${combo.name}</b>: ${esc(combo.effect)}</div>` : ''}`;
    } else {
      const c = COMBOS[offer!.combo];
      body = `<div class="dlg-name" style="--c:${CHARACTERS[p.char].color}">${esc(p.name)} wants to team up: ${c.name}</div><div class="small">${esc(c.effect)}</div><div class="split"><span>You get <b>${offer!.split}%</b> of ${c.pot}</span><span>${esc(p.name)} gets <b>${100 - offer!.split}%</b></span></div><div class="small dim">Paid at the next council. Until then it's a promise.</div>`;
    }
    this.proposal.innerHTML = `${body}<div class="prop-keys"><button class="btn" data-y>Y — accept</button><button class="btn ghost" data-n>N — decline</button></div>`;
    (this.proposal.querySelector('[data-y]') as HTMLElement).onclick = () => this.answerOffer(true);
    (this.proposal.querySelector('[data-n]') as HTMLElement).onclick = () => this.answerOffer(false);
  }

  // ---- journal, chat --------------------------------------------------------

  private openJournal() {
    const gc = this.gc, me = gc.mePlayer, s = gc.state;
    if (!me || !s) return;
    this.open('journal');
    const c = CHARACTERS[me.char];
    const sec = gc.room.secret;
    const name = (id: string | null) => s.players.find((p) => p.id === id)?.name ?? 'someone';
    const friends = Object.entries(sec?.rap ?? {}).filter(([, v]) => (v ?? 0) >= 2).map(([k]) => NPC[k as NpcId]?.name).filter(Boolean);
    const deals = gc.deals();
    this.journalEl.classList.remove('hidden');
    this.journalEl.innerHTML = `
      <div class="j-col">
        <div class="dlg-name" style="--c:${c.color}">${c.name}, ${c.title}</div>
        <div class="small dim">${esc(c.personality)}</div>
        <div class="j-h">Public goal (everyone knows)</div><div class="small">${esc(c.faction)}</div>
        <div class="j-h">Private objective (only you)</div><div class="agenda">${esc(sec?.objective ?? '…')}</div>
        <div class="j-h">Schemes left this chapter</div><div class="small">${'◆'.repeat(sec?.schemes ?? 0)}${'◇'.repeat(Math.max(0, (me.char === 'nix' ? 3 : 2) - (sec?.schemes ?? 0)))} <span class="dim">Secret actions you can take through people on the ship. They can leave evidence.</span></div>
        <div class="j-h">Abilities</div>
        ${c.abilities.map((a, i) => `<div class="j-ab"><b>${i + 1} ${ABILITIES[a].name}</b> ${esc(ABILITIES[a].howTo)}</div>`).join('')}
        <div class="j-h">Strong in</div><div class="small">${esc(c.advantage)}</div>
        <div class="j-h">Weak spot</div><div class="small">${esc(c.weakness)}</div>
      </div>
      <div class="j-col">
        <div class="j-h">Deals</div>
        ${deals.length ? deals.map((d) => `<div class="small">With <b>${esc(name(d.partner))}</b>${d.al.combo ? ` · ${COMBOS[d.al.combo].name}` : ''}${d.al.used ? ` · pot ${d.al.pot}, you get ${d.al.a === me.id ? d.al.split : 100 - d.al.split}%${d.al.settled ? ' (settled)' : ' at the council'}` : d.canCombo ? ' · ready (press 4 next to them)' : ''}</div>`).join('') : '<div class="small dim">No alliances yet.</div>'}
        <div class="j-h">Evidence</div>
        ${sec?.evidence.length ? sec.evidence.map((e) => `<div class="intel ev"><b>${e.actor ? esc(name(e.actor)) : 'Someone'}</b> ${esc(e.how)}${e.target ? ` <span class="dim">(against ${esc(name(e.target))})</span>` : ''}</div>`).join('') : '<div class="small dim">None. The cameras and the people on this ship notice things. Ask them.</div>'}
        ${sec && Object.keys(sec.known).length ? `<div class="j-h">Other people's objectives</div>${Object.entries(sec.known).map(([id, t]) => `<div class="small"><b>${esc(name(id))}</b>: ${esc(t)}</div>`).join('')}` : ''}
        <div class="j-h">What you've learned</div>
        ${sec?.intel.length ? sec.intel.map((i) => `<div class="intel"><b>${esc(i.title)}</b><div>${esc(i.text)}</div></div>`).join('') : '<div class="small dim">Nothing yet. People on this ship know things.</div>'}
        ${friends.length ? `<div class="j-h">On your side</div><div class="small">${friends.map((f) => esc(f!)).join(', ')}</div>` : ''}
      </div>
      <div class="j-close small dim">J or Esc to close</div>`;
  }

  private openChat() {
    this.open('chat');
    this.chatEl.classList.remove('hidden');
    this.chatInput.focus();
  }

  // ---- council ----------------------------------------------------------------

  /** Who is talking in the chamber, as a strip at the bottom with a portrait. */
  private paintStrip() {
    const gc = this.gc, s = gc.state!;
    let who = '', text = '', npc = true, mood: Mood = 'neutral';
    const sp = gc.speaker();
    if (sp) { who = sp.who; text = sp.text; npc = sp.npc; }
    else if (s.phase === 'result') {
      const res = s.council[s.council.length - 1];
      const elapsed = gc.hostNow() - s.phaseStart;
      if (res && elapsed < 7000) {
        if (res.accused && elapsed > 3500) {
          const p = s.players.find((x) => x.id === res.accused!.id);
          who = 'bread'; text = res.accused.guilty ? `The evidence against ${p?.name} holds. Noted, and not forgotten.` : `Nothing sticks to ${p?.name}. The accusers should apologise.`;
        } else { who = res.react[0]; text = res.react[1]; }
      }
    }
    if (!who) { this.strip.classList.add('hidden'); this.stripKey = ''; return; }
    const key = who + '|' + text;
    if (key === this.stripKey) return;
    this.stripKey = key;
    this.strip.classList.remove('hidden');
    this.strip.innerHTML = '';
    const p = !npc ? s.players.find((x) => x.id === who) : null;
    if (p) mood = gc.state!.players.find((x) => x.id === p.id)?.mood ?? 'neutral';
    const pic = p ? portrait(p.char, mood, 48) : NPC[who as NpcId] ? this.npcPortrait(who as NpcId) : null;
    if (pic) this.strip.append(copy(pic, 'dlg-portrait'));
    const body = el('div', 'dlg-body');
    const nm = p ? p.name : NPC[who as NpcId]?.name ?? who;
    body.append(el('div', 'dlg-name', esc(nm)));
    const t = el('div', 'dlg-text');
    body.append(t);
    this.strip.append(body);
    if (p) this.strip.style.setProperty('--c', CHARACTERS[p.char].color); else this.strip.style.removeProperty('--c');
    typewrite(t, text, 18, NPC[who as NpcId]?.pitch ?? 1);
  }

  private paintCouncil() {
    const gc = this.gc, s = gc.state!, me = gc.mePlayer!;
    const m = s.meeting;
    const open = s.phase === 'council' && !!m && gc.hostNow() >= m.scriptEnds;
    if (!open) { this.councilEl.classList.add('hidden'); this.councilKey = ''; return; }
    const ch = CHAPTERS[s.chapter];
    const intel = new Set((gc.room.secret?.intel ?? []).map((i) => i.id));
    const opts = ch.ballot.filter((o) => ballotVisible(o, me.char, intel));
    this.councilOpts = opts.map((o) => o.id);
    const mine = m!.statements.filter((x) => x.by === me.id);
    const voted = s.players.filter((p) => p.voted).length;
    const key = `${s.chapter}|${me.voted}|${voted}|${this.councilSel}|${this.councilAccuse}|${opts.length}|${m!.statements.length}`;
    if (key === this.councilKey) return;
    this.councilKey = key;
    this.councilEl.classList.remove('hidden');
    const name = (id?: string) => s.players.find((p) => p.id === id)?.name ?? '';
    const proposals = new Map(m!.statements.filter((x) => x.kind === 'propose').map((x) => [x.opt!, x.by]));
    const accusedMe = m!.statements.some((x) => x.kind === 'accuse' && x.target === me.id);
    this.councilEl.innerHTML = `<div class="c-q">${esc(ch.question)}</div>`;
    // Ballot options
    const list = el('div', 'opts c-list');
    opts.forEach((o, i) => {
      const b = el('button', 'opt c-opt' + (i === this.councilSel ? ' sel' : ''));
      const special = o.chars ? '<span class="tag">NEGOTIATE</span>' : o.needIntel ? '<span class="tag">YOU KNOW THIS</span>' : '';
      const by = proposals.get(o.id);
      b.innerHTML = `<span class="opt-n">${i + 1}</span>${special}<b>${esc(o.label)}</b>${by ? ` <span class="c-by">proposed by ${esc(name(by))}</span>` : ''}<div class="c-hint">${esc(o.hint)}</div>`;
      b.onclick = () => { this.councilSel = i; this.councilKey = ''; this.paintCouncil(); };
      list.append(b);
    });
    this.councilEl.append(list);
    if (!me.voted) {
      // Speak
      const speak = el('div', 'c-speak');
      const left = 4 - mine.length;
      speak.innerHTML = `<span class="small dim">Speak (${left} left):</span>`;
      const btn = (label: string, fn: () => void, on = true, cls = '') => { const b = el('button', 'chip ' + cls, esc(label)); b.disabled = !on || left <= 0; b.onclick = () => { fn(); audio.sfx('select'); }; speak.append(b); };
      btn('P · Propose this', () => gc.room.send({ a: 'state', kind: 'propose', opt: opts[this.councilSel]?.id }), !mine.some((x) => x.kind === 'propose'));
      if (accusedMe) btn('Defend yourself', () => gc.room.send({ a: 'state', kind: 'defend' }), !mine.some((x) => x.kind === 'defend'), 'warn');
      for (const p of s.players) {
        if (p.id === me.id) continue;
        const hasProp = m!.statements.some((x) => x.by === p.id && x.kind === 'propose');
        const said = (k: string) => mine.some((x) => x.kind === k && x.target === p.id);
        const row = el('span', 'c-pl');
        row.style.setProperty('--c', CHARACTERS[p.char].colorHi);
        row.append(el('b', '', esc(p.name)));
        speak.append(row);
        if (hasProp) { btn('back', () => gc.room.send({ a: 'state', kind: 'support', target: p.id }), !said('support') && !said('oppose')); btn('oppose', () => gc.room.send({ a: 'state', kind: 'oppose', target: p.id }), !said('support') && !said('oppose')); }
        btn('accuse', () => { gc.room.send({ a: 'state', kind: 'accuse', target: p.id }); this.councilAccuse = p.id; }, !mine.some((x) => x.kind === 'accuse'), 'bad');
      }
      this.councilEl.append(speak);
      // Vote
      const acc = el('div', 'c-accuse');
      acc.innerHTML = '<span class="small dim">Secret ballot. Also vote to expose:</span>';
      const pick = (id: string | null, label: string) => {
        const b = el('button', 'chip' + (this.councilAccuse === id ? ' on' : ''), esc(label));
        b.onclick = () => { this.councilAccuse = id; this.councilKey = ''; this.paintCouncil(); };
        acc.append(b);
      };
      pick(null, 'Nobody');
      s.players.filter((p) => p.id !== me.id).forEach((p) => pick(p.id, p.name));
      const cast = el('button', 'btn cast', `Vote: ${esc(opts[this.councilSel]?.label ?? '')} (Enter)`);
      cast.onclick = () => this.castVote();
      this.councilEl.append(acc, cast);
    } else {
      this.councilEl.append(el('div', 'c-wait', `Your ballot is in. ${voted}/${s.players.filter((p) => p.connected).length} have voted.`));
    }
  }

  private councilKeys(k: string) {
    const opts = this.councilOpts;
    if (!opts.length || this.gc.mePlayer?.voted) return k !== 'j' && k !== 'tab' ? true : (this.openJournal(), true);
    if (k === 'arrowdown' || k === 's') this.councilSel = (this.councilSel + 1) % opts.length;
    else if (k === 'arrowup' || k === 'w') this.councilSel = (this.councilSel + opts.length - 1) % opts.length;
    else if (Number(k) >= 1 && Number(k) <= opts.length) this.councilSel = Number(k) - 1;
    else if (k === 'p') { this.gc.room.send({ a: 'state', kind: 'propose', opt: opts[this.councilSel] }); audio.sfx('select'); }
    else if (k === 'enter') { this.castVote(); return true; }
    else if (k === 'j' || k === 'tab') { this.openJournal(); return true; }
    else return false;
    this.councilKey = '';
    this.paintCouncil();
    return true;
  }

  private castVote() {
    const id = this.councilOpts[this.councilSel];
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
    const chamber = s.phase === 'council' || s.phase === 'result';
    this.root.classList.toggle('council-mode', chamber || s.phase === 'gather');
    this.root.classList.toggle('hidden-hud', s.phase === 'intro' || s.phase === 'ending');

    if (!exploring && (this.panel === 'dialogue' || this.panel === 'menu')) this.closePanel();
    if (s.phase !== 'explore' && s.phase !== 'gather' && this.panel === 'chat') this.closePanel();
    if (chamber) this.paintStrip(); else if (!this.strip.classList.contains('hidden')) { this.strip.classList.add('hidden'); this.stripKey = ''; }
    if (me) this.paintCouncil();

    // ---- world labels (name tags, prompts, bubbles, channels)
    this.used = 0;
    const S = SCALE;
    const now = gc.hostNow();
    for (const p of s.players) {
      const pos = gc.playerPos(p);
      if (!pos) continue;
      const sx = (pos.x - camX) * S, sy = (pos.y - camY - (chamber ? 44 : 40)) * S;
      const disguised = p.disguiseUntil > now;
      const tag = this.label('tag');
      tag.textContent = disguised ? '???' : p.name + (p.bot ? ' · AI' : '') + (p.exposed ? ' ⚠' : '');
      tag.style.setProperty('--c', disguised ? '#9aa8e0' : CHARACTERS[p.char].colorHi);
      tag.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      if (chamber && p.voted && s.phase === 'council') { const v = this.label('voted'); v.textContent = '✓'; v.style.transform = `translate(${sx}px, ${sy - 14 * S}px) translate(-50%, -100%)`; }
      if (pos.c) {
        const bar = this.label('chbar');
        bar.style.transform = `translate(${sx}px, ${sy + 3 * S}px) translate(-50%, 0)`;
        bar.style.setProperty('--p', String(Math.min(1, pos.c[1])));
        bar.dataset.k = pos.c[0];
      }
    }
    // Speech bubble over the current council speaker.
    const sp = gc.speaker();
    if (sp) {
      const at = gc.stagePos(sp.who);
      if (at) {
        const e = this.label('bubble council-bubble');
        e.textContent = sp.text.length > 60 ? sp.text.slice(0, 58) + '…' : sp.text;
        e.style.transform = `translate(${(at[0] - camX) * S}px, ${(at[1] - camY - (sp.npc ? 30 : 52)) * S}px) translate(-50%, -100%)`;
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
      e.style.transform = `translate(${(x - camX) * S}px, ${(y - camY - 50) * S}px) translate(-50%, -100%)`;
      e.style.opacity = String(Math.min(1, (6000 - (tnow - b.at)) / 800));
    }
    // Interaction prompt
    if (gc.target && exploring && !this.panel) {
      const tg = gc.target;
      const e = this.label('prompt');
      e.innerHTML = `<span class="key">E</span>${esc(gc.promptFor(tg))}`;
      const yOff = tg.kind === 'npc' ? npcSprite(tg.npc.id).height + 6 : tg.kind === 'player' ? 48 : 8;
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
      const seated = s.players.filter((p) => p.seated).length;
      const scriptOn = s.phase === 'council' && s.meeting && now < s.meeting.scriptEnds;
      const obj = s.phase === 'gather' ? (me?.seated ? `Seated. Waiting for the others… ${seated}/${s.players.length}` : 'The bell rang. Go to the Council Chamber.')
        : s.phase === 'council' ? (scriptOn ? 'The council is in session.' : 'Make your case, then vote. Nobody sees your ballot.')
        : s.phase === 'result' ? 'The council has decided.' : ch.objective;
      const timer = s.phase === 'gather' ? 'DOORS CLOSE IN' : s.phase === 'council' ? (scriptOn ? 'BALLOT OPENS' : 'VOTE') : s.phase === 'result' ? '' : 'COUNCIL IN';
      this.top.innerHTML = `
        <div class="hud-chapter">${esc(ch.title)}</div>
        <div class="hud-obj">${esc(obj)}</div>
        ${timer ? `<div class="hud-timer ${sec <= 10 ? 'warn' : ''}">${timer} ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}</div>` : ''}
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
      if (f.kind === 'bad') audio.sfx('glitch'); else if (f.kind !== 'alert') audio.sfx('radio');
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
    const mood: Mood = now - me.moodAt < 9000 ? me.mood : 'neutral';
    if (this.meKey !== me.char + mood) {
      this.meKey = me.char + mood;
      this.me.innerHTML = '';
      this.me.append(copy(portrait(me.char, mood, 48), 'me-portrait'), el('div', 'me-info'));
    }
    const held = SECTORS.filter((s) => this.gc.state!.sectors[s.id].owner === me.id).length;
    const sec = this.gc.room.secret;
    (this.me.querySelector('.me-info') as HTMLElement).innerHTML = `
      <div class="dlg-name" style="--c:${c.color}">${esc(me.name)}</div>
      <div class="small dim">${c.name}, ${c.title}</div>
      <div class="me-control"><b>${Math.floor(me.influence)}</b> Influence <span class="dim">${held ? `· ${held} sector${held > 1 ? 's' : ''}` : ''}</span></div>
      <div class="small dim">Support ${me.support >= 0 ? '+' : ''}${me.support} · schemes ${sec?.schemes ?? 0}${me.booster ? ' · booster' : ''}${me.shieldUntil > now ? ' · shielded' : ''}${me.disguiseUntil > now ? ' · disguised' : ''}${me.jamUntil > now ? ' · <span class="red">jammed</span>' : ''}${me.exposed ? ' · <span class="red">exposed</span>' : ''}</div>`;
    // Ability bar
    const slots = c.abilities.map((a, i) => {
      const d = ABILITIES[a];
      const left = Math.max(0, Math.ceil(((me.cd[a] ?? 0) - now) / 1000));
      const kind = d.use === 'dialogue' ? 'TALK' : d.use === 'passive' ? 'PASSIVE' : '';
      return `<div class="ab ${left ? 'cool' : ''}" title="${esc(d.sheet)}"><span class="key">${i + 1}</span><b>${d.name}</b>${kind ? `<i>${kind}</i>` : ''}${left ? `<span class="cd">${left}</span>` : ''}</div>`;
    });
    const ready = this.gc.deals().filter((d) => d.canCombo);
    if (ready.length) slots.push(`<div class="ab team"><span class="key">4</span><b>${COMBOS[ready[0].al.combo!].name}</b><i>TEAM-UP</i></div>`);
    this.bar.innerHTML = slots.join('');
  }

  private paintSectors() {
    const s = this.gc.state!;
    const now = this.gc.hostNow();
    this.sectors.innerHTML = '<div class="sec-h">SECTORS</div>' + SECTORS.map((d) => {
      const st = s.sectors[d.id];
      const o = st.owner ? s.players.find((p) => p.id === st.owner) : null;
      const hidden = o && o.disguiseUntil > now;
      const flag = d.id === 'relay' && s.pumpDown ? 'DOWN' : st.sabotagedUntil > now ? 'SABOTAGED' : st.fortifiedUntil > now ? 'FORTIFIED' : '';
      return `<div class="sec"><span class="dot" style="background:${o && !hidden ? CHARACTERS[o.char].color : o ? '#9aa8e0' : '#2a3054'}"></span><span class="sec-n">${d.name}</span><span class="sec-o" style="color:${o && !hidden ? CHARACTERS[o.char].colorHi : '#7d8db0'}">${o ? (hidden ? '???' : esc(o.name)) : '—'}</span>${flag ? `<span class="sec-f">${flag}</span>` : ''}</div>`;
    }).join('');
  }
}

function copy(src: HTMLCanvasElement, cls: string) {
  const c = el('canvas', cls) as HTMLCanvasElement;
  c.width = src.width; c.height = src.height;
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

export function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
