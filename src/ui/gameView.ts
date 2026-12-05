import { EMBLEMS } from '../art/characters';
import { mapScene, nodeRadius } from '../art/scenes/map';
import { councilScene, seatHead, warmCast } from '../art/hd/council';
import { corridorHD, gardenHD } from '../art/ink/interior';
import { mireHD } from '../art/ink/mire';
import { moodOf } from '../art/ink/people';
import { europaHD, exteriorHD, futureHD, galaxyHD, launchHD, orbitHD } from '../art/ink/space';
import { audio, type Mood } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import { eventFor } from '../game/events';
import { FACTIONS } from '../game/factions';
import { ENDINGS, computeFuture, pickEnding, standings, truths, vignettes } from '../game/future';
import { NODE_DEF, controller } from '../game/map';
import { ORDER_DEFS, orderProblem } from '../game/orders';
import type { FactionId, GameState, Line, NodeId, Order, OrderKind } from '../game/types';
import { FACTION_IDS, ORDERS_PER_TURN } from '../game/types';
import type { Room } from '../net/room';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import type { Hud } from './hud';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any; cam?: { x: number; y: number; z: number }; ui?: any; hit?: (x: number, y: number) => NodeId | null };

const QUICK_CHAT = ['Pact?', 'Trust me.', 'Back off.', 'Deal.', 'Not this time.', '...'];

/**
 * Renders the shared game for one player. The Room supplies authoritative
 * state; whenever the phase changes, the running presentation is cancelled
 * and the new phase's presentation starts. Inputs go back via room.send().
 */
export class GameView {
  private scenes = new Map<string, AnyScene>();
  private current = '';
  private tok = new Token();
  private phaseKey = '';
  private labels = el('div', 'map-labels');
  private inspector = el('div', 'inspector panel hidden');
  private ticker = el('div', 'ticker');
  private layer = el('div', 'vp-layer');
  private queued: Order[] = [];
  private placing: OrderKind | null = null;
  private submittedLocal = false;
  private off: () => void;
  private chatSeen = 0;

  constructor(private stage: Stage, private hud: Hud, private room: Room, private onExit: () => void) {
    stage.overlay.replaceChildren(this.labels, this.layer, this.inspector, this.ticker);
    hud.onOrder = (k) => this.beginOrder(k);
    hud.onPower = (f) => this.pickPower(f);
    hud.menuBtn.onclick = () => { if (confirm('Leave this game?')) this.exit(); };
    hud.onSpeak = (line, talking) => this.speak(line, talking);
    warmCast();
    this.off = room.on(() => this.sync());
    // Debug/test hook: lets automated playtests read the shared state.
    (window as unknown as { __elysium: unknown }).__elysium = { room, view: this };
    this.stage.overlay.addEventListener('pointermove', (e) => this.hover(e));
    this.stage.overlay.addEventListener('click', (e) => this.click(e));
    this.sync();
  }

  private get s(): GameState | null { return this.room.state; }
  private get me(): FactionId | null { return this.room.myFaction; }
  private hostNowToLocal(t: number) { return t - this.room.clockOffset; }

  exit() {
    this.tok.kill();
    this.off();
    this.hud.onSpeak = null;
    this.stage.setMode('console');
    this.room.leave();
    this.stage.overlay.replaceChildren();
    this.onExit();
  }

  // ---- scenes ---------------------------------------------------------------

  private scene(id: string): AnyScene {
    let sc = this.scenes.get(id);
    if (!sc) {
      sc = (id === 'map' ? mapScene(() => this.s)
        : id === 'galaxy' ? galaxyHD()
        : id === 'exterior' ? exteriorHD()
        : id === 'corridor' ? corridorHD()
        : id === 'garden' ? gardenHD()
        : id === 'council' ? councilScene()
        : id === 'europa' ? europaHD()
        : id === 'orbit' ? orbitHD()
        : id === 'mire' ? mireHD()
        : id === 'launch' ? launchHD()
        : this.futureLook()) as AnyScene;
      this.scenes.set(id, sc);
    }
    return sc;
  }

  /** The council chamber, with `view` live in its great window. */
  private council(view: string | null) {
    const c = this.scene('council');
    c.p.view = view ? this.scene(view) : null;
    c.p.me = this.me;
    return c;
  }

  private async show(id: string, trans: Transition = 'dissolve') {
    const sc = this.scene(id);
    this.current = id;
    this.stage.setMode(id === 'map' ? 'console' : 'cinema');
    this.labels.classList.toggle('hidden', id !== 'map');
    if (id !== 'map') this.inspector.classList.add('hidden');
    await this.stage.show(sc, trans, trans === 'black' ? 1.2 : 0.7);
  }

  /** Dialogue → the speaker steps forward in the council (visual-novel style). */
  private speak(line: Line | null, talking: boolean) {
    if (this.current !== 'council') return;
    const c = this.scene('council');
    if (!line) { c.p.focus = null; return; }
    const prev = c.p.focus;
    const since = prev && prev.who === line.who ? prev.since : this.stage.time;
    c.p.focus = { who: line.who, mood: moodOf(line.who, line.text), talking, since };
  }

  private futureLook() {
    const s = this.s!;
    const fu = computeFuture(s);
    const skyColor = fu.sky === 'iron' ? '#ff5fb4' : fu.sky === 'cage' ? (s.latticeHolder ? FACTIONS[s.latticeHolder].color : '#ff4a5a') : fu.sky === 'web' ? '#d8fff6' : '#3fe0d0';
    const traffic: string[] = fu.sky === 'dark' ? ['drift'] : fu.sky === 'iron' ? ['vanta', 'vanta', 'vanta', 'drift'] : ['concord', 'halcyon', 'drift', 'vanta'];
    if (fu.mire === 'thriving') traffic.push('mirrow', 'mirrow');
    if (fu.sela === 'home') traffic.push('mirrow', 'mirrow', 'mirrow');
    return futureHD({
      sky: fu.sky, skyColor,
      mire: fu.mire === 'drained' ? 'drained' : fu.mire === 'thriving' ? 'thriving' : 'normal',
      foundry: fu.foundry === 'scar' ? 'scar' : 'normal',
      vanta: fu.sky === 'dark' ? 'dark' : 'normal', lunaGone: fu.lunaGone, traffic, sela: fu.sela === 'home',
    });
  }

  // ---- sync -----------------------------------------------------------------

  private sync() {
    const s = this.s;
    this.hud.update(s, this.room, this.me);
    this.renderChat();
    if (!s) return;
    this.renderLabels();
    const key = s.phase.kind + ('era' in s.phase ? s.phase.era : '');
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.layer.replaceChildren();
      this.placing = null; this.queued = []; this.submittedLocal = false;
      this.hud.setOrders(false);
      this.hud.setKnob(null);
      void this.present(s, this.tok).catch((e) => console.error(e));
    } else if (s.phase.kind === 'command') this.refreshCommand();
  }

  private async present(s: GameState, tok: Token) {
    switch (s.phase.kind) {
      case 'intro': return this.intro(tok);
      case 'event': return this.event(s.phase.era, tok);
      case 'event-result': return this.eventResult(tok);
      case 'command': return this.command(tok);
      case 'command-result': return this.commandResult(tok);
      case 'future': return this.future(tok);
    }
  }

  private waitingFor(kind: 'submitted' | 'ready') {
    const s = this.s!;
    const names = s.seats.filter((x) => x.playerId && !s[kind].includes(x.faction)).map((x) => FACTIONS[x.faction].short);
    return names.length ? `Waiting for ${names.join(', ')}…` : 'Everyone is in.';
  }

  private deadlineLocal(): number | undefined {
    const s = this.s!;
    if (!('until' in s.phase) || s.phase.until >= Number.MAX_SAFE_INTEGER / 2) return undefined;
    return this.hostNowToLocal(s.phase.until);
  }

  private music(m: Mood) { audio.setMood(m); }

  // ---- intro ----------------------------------------------------------------

  private async intro(tok: Token) {
    this.music('space');
    // Room to room: outside the ark → the Lattice → down the nave → the council.
    const lines: [string, string][] = [
      ['galaxy', 'Humanity reached the outer planets. It did not arrive alone.'],
      ['exterior', 'The powers that share this sky meet aboard one ship: the ark Elysium.'],
      ['orbit', 'Every ship, every voice, every warning runs through one web of satellites: the Lattice.'],
      ['orbit!', 'Anything that can keep you safe can also be aimed.'],
      ['corridor', 'Five powers share this sky. Nobody owns it.'],
      ['council', 'Four crises will decide who does. Then a thousand years will decide what it meant.'],
    ];
    this.hud.setKnob('SKIP');
    this.hud.onKnob = () => tok.kill();
    for (const [sc, text] of lines) {
      if (tok.dead) break;
      const id = sc.replace('!', '');
      if (id === 'council') this.council('galaxy');
      if (id !== this.current) await this.show(id, this.current === '' ? 'black' : 'dissolve');
      if (sc.endsWith('!')) { this.stage.glitch = 1; audio.sfx('glitch'); const o = this.scene('orbit'); o.p.lattice = 'cage'; o.p.color = '#ff5fb4'; setTimeout(() => { o.p.lattice = 'kite'; o.p.color = '#3fe0d0'; }, 1400); }
      await this.hud.caption(text, tok);
    }
    if (this.current !== 'map') await this.show('map');
    this.music('strategy');
    this.hud.setKnob(null);
    this.hud.note(`You lead <b style="color:${FACTIONS[this.me!].color}">${FACTIONS[this.me!].name}</b>. ${FACTIONS[this.me!].pitch}`);
    this.room.send({ type: 'ready' });
  }

  // ---- event ----------------------------------------------------------------

  private async event(era: number, tok: Token) {
    const s = this.s!;
    const ev = eventFor(era);
    this.music(era === 4 ? 'crisis' : era === 3 ? 'mire' : 'tension');
    this.room.chat = this.room.chat.slice(-3);
    this.hud.clearConsole();
    // Establishing shot: the crisis itself, full screen.
    const sceneId = ev.scene;
    await this.show(sceneId, era === 4 ? 'glitch' : 'black');
    this.title(`${ev.year} · ${ev.title}`);
    const sc = this.scene(sceneId);
    if (era === 1) void tween(sc.p, { fleet: 0.45 }, 6000, ease.out);
    if (era === 2) { sc.p.lattice = s.lattice === 'held' ? 'held' : s.lattice; void tween(sc.cam!, { x: 40 }, 12000); }
    if (era === 4) { this.stage.tint = '#5a0f26'; audio.sfx('alarm'); this.stage.glitch = 1; }
    await sleep(3200);
    if (tok.dead) return;
    // Then the council convenes, the crisis live in the great window.
    const c = this.council(sceneId);
    c.p.alert = era === 4;
    c.p.lit = {};
    await this.show('council', 'dissolve');
    for (const line of ev.intro(s)) await this.hud.say(line, tok);
    if (tok.dead) return;
    let deadline = this.deadlineLocal();
    if (ev.alwaysTimed && !s.timed) deadline = Date.now() + ev.timer * 1000;
    // The dialogue box becomes the decision, in place.
    const pick = await this.hud.choose(ev.prompt, ev.options, tok, deadline);
    if (tok.dead) return;
    this.room.send({ type: 'event', choice: pick ?? ev.fallback });
    if (this.me) c.p.lit[this.me] = this.stage.time;
    const others = this.s!.seats.filter((x) => x.playerId && x.faction !== this.me && !this.s!.submitted.includes(x.faction)).map((x) => FACTIONS[x.faction].short);
    const wait = others.length ? `Waiting for ${others.join(', ')}…` : 'The other powers are deciding…';
    this.hud.note(pick ? `You chose: <b>${ev.options.find((o) => o.id === pick)!.label}</b><br><span class="dim">${wait}</span>` : `<b>You hesitated.</b> <span class="dim">Silence is also an answer.</span><br><span class="dim">${wait}</span>`);
  }

  private async eventResult(tok: Token) {
    const s = this.s!;
    const r = s.lastEvent!;
    const ev = eventFor(r.era);
    this.stage.tint = null;
    this.hud.note('<span class="dim">Every power has answered.</span>');
    // The reveal, around the table: each seat lights with its answer.
    const c = this.council(ev.scene);
    c.p.lit = {};
    c.p.alert = false;
    if (this.current !== 'council') await this.show('council', 'cut');
    const tags = el('div', 'seat-tags no-advance');
    this.layer.replaceChildren(tags);
    for (const f of FACTION_IDS) {
      const [hx, hy] = seatHead(f);
      const tag = el('div', `seat-tag${f === this.me ? ' me' : ''}`);
      tag.style.setProperty('--fc', FACTIONS[f].color);
      tag.style.left = `calc(var(--u) * ${(hx * 2) / 3})`;
      tag.style.top = `calc(var(--u) * ${(hy * 2) / 3 - 18})`;
      tag.append(el('span', 'rv-name', FACTIONS[f].short), el('span', 'rv-choice', ev.options.find((o) => o.id === r.choices[f])?.label ?? '—'));
      tags.appendChild(tag);
      c.p.lit[f] = this.stage.time;
      audio.sfx('blip', 0.7 + FACTION_IDS.indexOf(f) * 0.15);
      await sleep(520);
      if (tok.dead) return;
    }
    this.hud.note('<span class="dim">Click to watch what happens.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // Cutscene: the consequence plays out, full screen.
    tags.classList.add('out');
    await this.show(ev.scene, 'dissolve');
    this.hud.clearConsole();
    this.playAct(r.act);
    await sleep(r.act.startsWith('launch:luna') ? 5200 : 3800);
    if (tok.dead) return;
    // Back to the table for the fallout.
    this.layer.replaceChildren();
    await this.show('council', 'dissolve');
    for (const line of r.lines) await this.hud.say(line, tok);
    if (tok.dead) return;
    this.layer.replaceChildren(this.newsPanel(r.news));
    this.continueKnob(tok);
  }

  private newsPanel(news: Partial<Record<FactionId, string>>) {
    const p = el('div', 'panel news');
    p.appendChild(el('div', 'banner', 'THE SYSTEM REACTS'));
    for (const f of FACTION_IDS) {
      if (!news[f]) continue;
      const r = el('div', `news-row civ-${f}`);
      r.append(canvasCopy(EMBLEMS[f], 'emb-md'), el('div', 'news-txt', `<div class="news-src">${FACTIONS[f].name.toUpperCase()}</div><div class="news-line">${news[f]}</div>`));
      p.appendChild(r);
    }
    return p;
  }

  private continueKnob(tok: Token) {
    const s = this.s!;
    const humansLeft = () => this.waitingFor('ready');
    this.hud.setKnob('CONTINUE', true);
    if (!s.timed) this.hud.note('Press <b>CONTINUE</b> when you\'re ready.');
    else this.hud.note(`Press <b>CONTINUE</b> when you're ready. <span class="dim">${humansLeft()}</span>`);
    this.hud.onKnob = () => {
      if (tok.dead) return;
      this.room.send({ type: 'ready' });
      this.hud.setKnob(null);
      this.hud.note(`<span class="dim">${this.waitingFor('ready')}</span>`);
    };
  }

  private playAct(act: string) {
    const [kind, arg] = act.split(':');
    const sc = this.scene(kind === 'lattice' ? 'orbit' : kind);
    const now = this.stage.time;
    if (kind === 'europa' && sc.p) { sc.p.mode = arg; sc.p.eventAt = now; if (arg === 'intercept') { audio.sfx('laser'); setTimeout(() => { audio.sfx('boom'); this.stage.shake = 1; }, 1200); } if (arg === 'welcome') audio.sfx('dock'); if (arg === 'hold') audio.sfx('chord'); }
    if (kind === 'lattice' && sc.p) {
      const s = this.s!;
      sc.p.lattice = arg === 'held' ? 'held' : arg;
      sc.p.color = arg === 'held' && s.latticeHolder ? FACTIONS[s.latticeHolder].color : arg === 'cage' ? '#ff5fb4' : arg === 'web' ? '#d8fff6' : '#3fe0d0';
      if (arg === 'dark') { audio.sfx('powerdown'); this.stage.glitch = 1; }
      if (arg === 'cage') { this.stage.glitch = 0.8; audio.sfx('alarm'); }
    }
    if (kind === 'mire' && sc.p) { sc.p.state = arg === 'drained' ? 'drained' : 'normal'; if (arg === 'drained') audio.sfx('powerdown'); else audio.sfx('chord'); }
    if (kind === 'launch' && sc.p) {
      sc.p.mode = arg; sc.p.eventAt = now;
      if (arg === 'strike') { audio.sfx('laser'); setTimeout(() => { audio.sfx('boom'); this.stage.flash = 1; this.stage.shake = 1.6; sc.p.state = 'scar'; }, 600); }
      if (arg === 'luna') setTimeout(() => { audio.sfx('boom'); this.stage.flash = 1; this.stage.shake = 1.4; }, 2600);
      if (arg === 'dark') { audio.sfx('powerdown'); audio.setMood('dark'); }
    }
  }

  // ---- command --------------------------------------------------------------

  private async command(tok: Token) {
    const s = this.s!;
    this.music('strategy');
    this.title(`${eventFor(s.phase.kind === 'command' ? s.phase.era : 1).year + 1} · COMMAND`);
    if (this.current !== 'map') await this.show('map', 'dissolve');
    if (tok.dead) return;
    this.hud.setOrders(true, null, (k) => this.affordable(k));
    this.hud.setKnob('TRANSMIT', true);
    this.hud.onKnob = () => this.transmit();
    this.refreshCommand();
    // Countdown display
    const deadline = this.deadlineLocal();
    while (!tok.dead && deadline) {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      const t = this.hud.console.querySelector('.cmd-timer');
      if (t) t.textContent = `${left}s`;
      if (left <= 0) { if (!this.submittedLocal) this.transmit(); break; }
      await sleep(250);
    }
  }

  private affordable(k: OrderKind) {
    const s = this.s!;
    const spent = this.queued.reduce((a, o) => a + ORDER_DEFS[o.kind].cost, 0);
    return !this.submittedLocal && this.queued.length < ORDERS_PER_TURN && s.factions[this.me!].credits - spent >= ORDER_DEFS[k].cost;
  }

  private beginOrder(k: OrderKind) {
    const s = this.s;
    if (!s || s.phase.kind !== 'command' || this.submittedLocal) return;
    this.placing = k;
    this.refreshCommand();
  }

  private addOrder(o: Order) {
    const s = this.s!;
    const problem = orderProblem(s, this.me!, o, this.queued);
    if (problem) { this.flash(problem); audio.sfx('glitch'); return; }
    this.queued.push(o);
    this.placing = null;
    audio.sfx('confirm');
    this.refreshCommand();
  }

  private pickPower(f: FactionId) {
    if (!this.placing || ORDER_DEFS[this.placing].target !== 'faction' || f === this.me) return;
    this.addOrder({ kind: this.placing, target: f });
  }

  private transmit() {
    if (this.submittedLocal || this.s?.phase.kind !== 'command') return;
    this.submittedLocal = true;
    this.room.send({ type: 'orders', orders: this.queued });
    this.placing = null;
    this.hud.setOrders(false);
    this.hud.setKnob(null);
    this.refreshCommand();
  }

  private refreshCommand() {
    const s = this.s;
    if (!s || s.phase.kind !== 'command') return;
    const map = this.scene('map');
    const me = this.me!;
    map.ui.me = me;
    map.ui.queued = this.queued.filter((o) => o.node).map((o) => ({ node: o.node!, kind: o.kind }));
    const placingNode = this.placing && ORDER_DEFS[this.placing].target === 'node';
    map.ui.targets = placingNode ? (Object.keys(s.nodes) as NodeId[]).filter((n) => orderProblem(s, me, { kind: this.placing!, node: n }, this.queued) === null) : [];
    this.hud.setOrders(!this.submittedLocal, this.placing, (k) => this.affordable(k));
    document.querySelectorAll('.power').forEach((p) => p.classList.toggle('targetable', !!this.placing && ORDER_DEFS[this.placing].target === 'faction' && !p.classList.contains('me')));

    const box = el('div', 'cmd no-advance');
    const left = el('div', 'cmd-left');
    const deadline = this.deadlineLocal();
    left.appendChild(el('div', 'cmd-head', `<span>ORDERS ${this.queued.length}/${ORDERS_PER_TURN}</span>${deadline ? '<span class="cmd-timer"></span>' : ''}`));
    for (let i = 0; i < ORDERS_PER_TURN; i++) {
      const o = this.queued[i];
      const slot = el('div', `slot${o ? ' full' : ''}`);
      if (o) {
        const tgt = o.node ? NODE_DEF[o.node].name : FACTIONS[o.target!].short;
        slot.innerHTML = `<b>${ORDER_DEFS[o.kind].name}</b> → ${tgt}`;
        if (!this.submittedLocal) { const x = el('button', 'slot-x', '✕'); x.onclick = () => { this.queued.splice(i, 1); this.refreshCommand(); }; slot.appendChild(x); }
      } else slot.innerHTML = '<span class="dim">— empty —</span>';
      left.appendChild(slot);
    }
    const right = el('div', 'cmd-right');
    if (this.submittedLocal) right.innerHTML = `<b>Orders transmitted.</b><br><span class="dim">${this.waitingFor('submitted')}</span>`;
    else if (this.placing) {
      const d = ORDER_DEFS[this.placing];
      right.innerHTML = `<b>${d.name}</b>: ${d.hint}<br><span class="hl">${d.target === 'node' ? 'Click a highlighted world on the map.' : 'Click a power on the left.'}</span>`;
      const cancel = el('button', 'mini', 'CANCEL'); cancel.onclick = () => { this.placing = null; this.refreshCommand(); };
      right.appendChild(cancel);
    } else right.innerHTML = this.queued.length < ORDERS_PER_TURN ? 'Pick an order on the right, then a target. Hover worlds to inspect them.<br><span class="dim">Everyone\'s orders resolve at the same time.</span>' : 'Ready. Turn the <b>TRANSMIT</b> knob.';
    if (this.room.transport.label !== 'offline') right.appendChild(this.chatBar());
    box.append(left, right);
    this.hud.console.replaceChildren(box);
    if (!this.submittedLocal) this.hud.setKnob('TRANSMIT', this.queued.length > 0);
  }

  private chatBar() {
    const bar = el('div', 'chatbar');
    const to = el('select', 'chat-to');
    to.innerHTML = '<option value="">ALL</option>' + FACTION_IDS.filter((f) => f !== this.me && this.s?.seats.find((x) => x.faction === f)?.playerId).map((f) => `<option value="${f}">${FACTIONS[f].short}</option>`).join('');
    bar.appendChild(to);
    for (const q of QUICK_CHAT) {
      const b = el('button', 'mini', q);
      b.onclick = () => { this.room.say(q, (to.value || null) as FactionId | null); audio.sfx('blip'); };
      bar.appendChild(b);
    }
    return bar;
  }

  private renderChat() {
    const c = this.room.chat;
    if (c.length === this.chatSeen) return;
    this.chatSeen = c.length;
    this.ticker.replaceChildren(...c.slice(-3).map((m) => {
      const row = el('div', 'tick');
      if (m.fromFaction) row.style.setProperty('--fc', FACTIONS[m.fromFaction].color);
      row.innerHTML = `<b>${m.fromFaction ? FACTIONS[m.fromFaction].short : m.from}</b>${m.to ? ' <span class="dim">(whisper)</span>' : ''}: ${escapeHtml(m.text)}`;
      return row;
    }));
    if (c.length) audio.sfx('radio');
  }

  private async commandResult(tok: Token) {
    const s = this.s!;
    if (this.current !== 'map') await this.show('map', 'cut');
    const map = this.scene('map');
    map.ui.queued = []; map.ui.targets = [];
    document.querySelectorAll('.power').forEach((p) => p.classList.remove('targetable'));
    const r = s.lastCommand!;
    map.ui.strikes = r.strikes.map((node, i) => ({ node, at: this.stage.time + 0.4 + i * 0.6 }));
    r.strikes.forEach((_, i) => setTimeout(() => { audio.sfx('boom'); this.stage.shake = 1; }, 400 + i * 600));
    const log = el('div', 'log no-advance');
    log.appendChild(el('div', 'cmd-head', `<span>DISPATCHES · ERA ${r.era}</span>`));
    for (const l of r.log) {
      const line = el('div', `log-line tone-${l.tone}`);
      if (l.faction) line.style.setProperty('--fc', FACTIONS[l.faction].color);
      line.textContent = l.text;
      log.appendChild(line);
    }
    this.hud.console.replaceChildren(log);
    await sleep(600);
    if (tok.dead) return;
    this.hud.setKnob('CONTINUE', true);
    this.hud.onKnob = () => { this.room.send({ type: 'ready' }); this.hud.setKnob(null); log.appendChild(el('div', 'log-line dim', this.waitingFor('ready'))); };
  }

  // ---- map interaction -----------------------------------------------------

  private toArt(e: MouseEvent) {
    const r = this.stage.overlay.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 480, y: ((e.clientY - r.top) / r.height) * 270 };
  }

  private hover(e: MouseEvent) {
    if (this.current !== 'map' || !this.s) return;
    const { x, y } = this.toArt(e);
    const map = this.scene('map');
    const id = map.hit!(x, y);
    map.ui.hover = id;
    this.stage.overlay.style.cursor = id ? 'pointer' : 'default';
    if (id) this.inspect(id);
    else if (!map.ui.selected) this.inspector.classList.add('hidden');
  }

  private click(e: MouseEvent) {
    if (this.current !== 'map' || !this.s) return;
    if ((e.target as HTMLElement).closest('.no-advance')) return;
    const { x, y } = this.toArt(e);
    const map = this.scene('map');
    const id = map.hit!(x, y);
    if (!id) return;
    if (this.placing && ORDER_DEFS[this.placing].target === 'node') this.addOrder({ kind: this.placing, node: id });
    else { map.ui.selected = map.ui.selected === id ? null : id; this.inspect(id); }
  }

  private inspect(id: NodeId) {
    const s = this.s!;
    const n = s.nodes[id];
    const ctrl = controller(n);
    const rows = FACTION_IDS.filter((f) => n.influence[f] > 0 || n.garrison[f] > 0).sort((a, b) => n.influence[b] + n.garrison[b] * 2 - (n.influence[a] + n.garrison[a] * 2))
      .map((f) => `<div class="ins-row" style="--fc:${FACTIONS[f].color}"><span>${FACTIONS[f].short}</span><span class="bar"><i style="width:${Math.min(100, n.influence[f] * 8)}%"></i></span><span>${n.influence[f]}${n.garrison[f] ? ` · ${'▲'.repeat(Math.min(4, n.garrison[f]))}` : ''}</span></div>`).join('');
    this.inspector.innerHTML = `<div class="ins-name">${n.name}${n.scarred ? ' <span class="red">· SCARRED</span>' : ''}${n.lost ? ' <span class="red">· LOST</span>' : ''}</div>
      <div class="ins-ctrl">${ctrl ? `Held by <b style="color:${FACTIONS[ctrl].color}">${FACTIONS[ctrl].short}</b>` : 'Contested'} · +${NODE_DEF[id].value}₵</div>
      <div class="ins-blurb">${NODE_DEF[id].blurb}</div>${rows}`;
    this.inspector.classList.remove('hidden');
  }

  private renderLabels() {
    const s = this.s!;
    this.labels.replaceChildren(...Object.values(s.nodes).map((n) => {
      const ctrl = controller(n);
      const l = el('div', `map-label${n.lost ? ' lost' : ''}`, n.name.toUpperCase());
      l.style.left = `calc(var(--u) * ${n.x})`;
      l.style.top = `calc(var(--u) * ${n.y + nodeRadius(n.id) + (Object.values(n.garrison).some((g) => g > 0) ? 13 : 7)})`;
      if (ctrl) l.style.setProperty('--fc', FACTIONS[ctrl].color);
      else l.classList.add('free');
      return l;
    }));
  }

  private title(text: string) {
    const t = el('div', 'era-title', text);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3300);
  }

  private flash(text: string) {
    const t = el('div', 'flash-msg', text);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.remove(), 1800);
  }

  // ---- the thousand years ----------------------------------------------------

  private async future(tok: Token) {
    const s = this.s!;
    this.stage.tint = null;
    this.ticker.replaceChildren();
    this.layer.replaceChildren();
    audio.setMood('silence', 1);
    const fu = computeFuture(s);
    // The thousand years, in the council itself: the envoys fade, the growth comes in.
    const c = this.council('galaxy');
    c.p.focus = null; c.p.lit = {}; c.p.alert = false; c.p.age = 0; c.p.after = null;
    await this.show('council', 'black');
    this.hud.caption('Your decade is over. The sky keeps going.', tok);
    const year = el('div', 'year-counter', '2300');
    this.stage.overlay.appendChild(year);
    audio.sfx('riser');
    const y = { y: 2300 };
    const iv = setInterval(() => { year.textContent = String(Math.floor(y.y)); }, 30);
    void tween(c.p, { age: 1 }, 7000, ease.inOut);
    await tween(y, { y: 3300 }, 7000, ease.in);
    clearInterval(iv);
    year.textContent = '3300';
    this.stage.flash = 1;
    audio.sfx('reveal');
    await sleep(900);
    year.remove();
    if (tok.dead) return;
    audio.setMood('future');
    const ending = pickEnding(s, fu);
    for (const v of vignettes(fu)) {
      if (tok.dead) return;
      const id = v.scene === 'mire' ? 'mire' : v.scene === 'foundry' ? 'launch' : 'future';
      const sc = this.scene(id);
      if (id === 'mire') { sc.p.state = fu.mire === 'drained' ? 'drained' : fu.mire === 'thriving' ? 'thriving' : 'empty'; sc.p.oru = fu.mire !== 'closed'; }
      if (id === 'launch') { sc.p.mode = 'quiet'; sc.p.eventAt = -10; sc.p.state = fu.foundry === 'scar' ? 'scar' : 'normal'; }
      if (id !== this.current) await this.show(id, this.current === 'council' ? 'white' : 'dissolve');
      await this.hud.caption(v.text, tok);
    }
    // Back where it began: the chamber, a thousand years on, the future in its window.
    const bright = fu.sky === 'web' || fu.sky === 'kite';
    const end = this.council('future');
    end.p.after = bright ? 'kept' : 'ruin';
    end.p.age = 1;
    await this.show('council', 'dissolve');
    // Ending card
    const card = el('div', 'panel end-card no-advance');
    card.append(el('div', 'end-kicker', 'YEAR 3300'), el('div', 'end-title', ending.title.toUpperCase()), el('div', 'end-epigraph', ending.epigraph));
    this.layer.replaceChildren(card);
    this.hud.note('<span class="dim">The future you made together.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // Standings
    const st = standings(s);
    const board = el('div', 'panel board no-advance');
    board.appendChild(el('div', 'banner', 'SOVEREIGNTY · HOW HISTORY REMEMBERS'));
    st.forEach((x, i) => {
      const r = el('div', `bd-row${x.faction === this.me ? ' me' : ''}`);
      r.style.setProperty('--fc', FACTIONS[x.faction].color);
      r.append(el('span', 'bd-rank', i === 0 ? '★' : String(i + 1)), canvasCopy(EMBLEMS[x.faction], 'emb-sm'), el('span', 'bd-name', FACTIONS[x.faction].short), el('span', 'bd-score', `${x.score}`), el('span', 'bd-legacy', x.legacy));
      board.appendChild(r);
    });
    this.layer.replaceChildren(board);
    const winner = st[0].faction;
    this.hud.note(winner === this.me ? `<b style="color:${FACTIONS[winner].color}">Your power is ascendant.</b> <span class="dim">Whether that was good for anyone is another question.</span>` : `<b style="color:${FACTIONS[winner].color}">${FACTIONS[winner].name}</b> is ascendant.`);
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // Truths + exit
    const tr = el('div', 'panel truths no-advance');
    tr.appendChild(el('div', 'banner pink', 'WHAT NOBODY KNEW'));
    for (const t of truths(s)) tr.appendChild(el('p', 'truth', t));
    const seen = recordEnding(ending.id);
    tr.appendChild(el('div', 'end-kicker', `FUTURES DISCOVERED · ${seen.length}/${Object.keys(ENDINGS).length}`));
    const again = el('button', 'btn primary', '◆ MAIN MENU');
    again.onclick = () => this.exit();
    tr.appendChild(again);
    this.layer.replaceChildren(tr);
  }
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

export function seenEndings(): string[] {
  try { return JSON.parse(localStorage.getItem('elysium.endings3') ?? '[]'); } catch { return []; }
}
function recordEnding(id: string) {
  const s = seenEndings();
  if (!s.includes(id)) s.push(id);
  try { localStorage.setItem('elysium.endings3', JSON.stringify(s)); } catch { /* ignore */ }
  return s;
}
