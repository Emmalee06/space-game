import { portraitOf } from '../art/ink/people';
import { councilScene } from '../art/hd/council';
import { galaxyHD } from '../art/ink/space';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { FACTIONS } from '../game/factions';
import { ENDINGS } from '../game/future';
import type { FactionId } from '../game/types';
import { FACTION_IDS } from '../game/types';
import { Room, freeFactions, newCode } from '../net/room';
import { OfflineTransport, transportFromUrl } from '../net/transport';
import { canvasCopy, el } from './dom';
import { GameView, seenEndings } from './gameView';
import { Hud } from './hud';

/**
 * Title → (solo | host | join) → lobby → game. Rooms are joined with a
 * four-letter code; ?room=ABCD in the URL pre-fills it for invite links.
 */
export class App {
  private hud: Hud;
  private name: string;

  constructor(private stage: Stage) {
    this.hud = new Hud(stage);
    this.hud.helpBtn.onclick = () => this.help();
    try { this.name = localStorage.getItem('elysium.name') || `Sovereign-${Math.floor(Math.random() * 90 + 10)}`; } catch { this.name = 'Sovereign'; }
  }

  title() {
    // The game opens in the council chamber: every envoy at the table, the galaxy in the great window.
    const sc = councilScene();
    sc.p.view = galaxyHD();
    void this.stage.show(sc, 'black', 1.2);
    this.hud.setKnob(null);
    this.hud.menuBtn.onclick = null;
    audio.setMood('space');
    const logo = el('div', 'title-logo', '<div class="logo">ELYSIUM</div><div class="logo-sub">SOVEREIGNTY IN A SHARED SKY</div>');
    this.stage.overlay.replaceChildren(logo);
    const box = el('div', 'menu no-advance');
    const nameIn = el('input', 'name-in') as HTMLInputElement;
    nameIn.maxLength = 16; nameIn.value = this.name; nameIn.spellcheck = false;
    nameIn.oninput = () => { this.name = nameIn.value.trim() || 'Sovereign'; try { localStorage.setItem('elysium.name', this.name); } catch { /* */ } };
    const code = el('input', 'code-in') as HTMLInputElement;
    code.maxLength = 4; code.placeholder = 'CODE'; code.value = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
    code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); };
    // Online first: host a room or join one. Solo is practice against AI envoys.
    const host = el('button', 'btn primary', '◆ HOST ROOM');
    const join = el('button', 'btn primary', 'JOIN');
    const solo = el('button', 'btn', 'PRACTICE OFFLINE · VS AI');
    const seen = seenEndings().length;
    box.append(
      el('div', 'menu-row', '<span class="lbl">YOUR NAME</span>'), nameIn,
      el('div', 'menu-btns'),
      el('div', 'menu-foot', `2–5 envoys online, aboard one ship · empty seats are played by AI · about 30 minutes${seen ? ` · futures found ${seen}/${Object.keys(ENDINGS).length}` : ''}`),
    );
    const btns = box.querySelector('.menu-btns')!;
    const joinWrap = el('div', 'join-wrap'); joinWrap.append(code, join);
    btns.append(host, joinWrap, solo);
    this.hud.console.replaceChildren(box);
    const unlock = () => { audio.unlock(); this.hud.syncMute(); };
    solo.onclick = () => { unlock(); audio.sfx('confirm'); this.soloPick(); };
    host.onclick = () => { unlock(); audio.sfx('confirm'); void this.lobby(newCode(), true); };
    join.onclick = () => { unlock(); if (code.value.length !== 4) { code.focus(); code.classList.add('shake'); setTimeout(() => code.classList.remove('shake'), 400); return; } audio.sfx('confirm'); void this.lobby(code.value, false); };
  }

  private factionCards(onPick: (f: FactionId) => void, owner: (f: FactionId) => string | null, mine: FactionId | null) {
    const wrap = el('div', 'cards no-advance');
    for (const f of FACTION_IDS) {
      const d = FACTIONS[f];
      const by = owner(f);
      const c = el('button', `card${mine === f ? ' mine' : ''}${by && mine !== f ? ' taken' : ''}`);
      c.style.setProperty('--fc', d.color);
      c.append(canvasCopy(portraitOf(d.envoy, {}, 96), 'card-portrait'), el('div', 'card-name', d.short), el('div', 'card-species', d.species), el('div', 'card-pitch', d.pitch), el('div', 'card-by', by ? by : 'OPEN · AI'));
      c.onclick = () => { if (!by || mine === f) { audio.sfx('select'); onPick(f); } };
      wrap.appendChild(c);
    }
    return wrap;
  }

  private soloPick() {
    this.stage.overlay.replaceChildren(this.factionCards((f) => void this.startSolo(f), () => null, null));
    this.hud.note('<b>Choose your power.</b> You will be its envoy aboard the Elysium. The other four envoys are played by AI.');
    this.hud.setKnob('BACK');
    this.hud.onKnob = () => this.title();
  }

  private async startSolo(f: FactionId) {
    const room = new Room(new OfflineTransport(), 'SOLO', true, this.name);
    await room.join();
    room.pick(f);
    room.startGame(false);
    this.play(room);
  }

  private async lobby(code: string, isHost: boolean) {
    const transport = transportFromUrl();
    const room = new Room(transport, code, isHost, this.name);
    this.hud.note(`<b>Connecting to room ${code}…</b>`);
    this.hud.setKnob('BACK');
    this.hud.onKnob = () => { room.leave(); this.title(); };
    try {
      await room.join();
    } catch (e) {
      this.hud.note(`<b class="red">Couldn't connect.</b> ${String((e as Error).message ?? e)}<br><span class="dim">Check your connection, or try again in a moment.</span>`);
      return;
    }
    let started = false;
    const render = () => {
      if (started) return;
      const l = room.lobby;
      if (!isHost && !l.host) { this.hud.note(`<b>Looking for room ${code}…</b><br><span class="dim">Make sure the host has created it and the code is right.</span>`); return; }
      if (l.started && room.state) { started = true; off(); this.play(room); return; }
      if (l.started && !room.myFaction) { this.hud.note('<b>This game already started.</b>'); return; }
      const owner = (f: FactionId) => l.players.find((p) => p.faction === f)?.name ?? null;
      this.stage.overlay.replaceChildren(this.factionCards((f) => room.pick(f), owner, room.myFaction));
      const list = l.players.map((p) => `<span class="pl" style="--fc:${p.faction ? FACTIONS[p.faction].color : '#9a8ec0'}">${p.id === l.host ? '★ ' : ''}${escape(p.name)}${p.faction ? ' · ' + FACTIONS[p.faction].short : ''}</span>`).join('');
      const relay = (room.transport as { relay?: string }).relay;
      const invite = `${location.origin}${location.pathname}?room=${code}${relay && relay !== 'localhost' ? `&relay=${relay}` : ''}`;
      const ready = l.players.filter((p) => p.faction).length;
      const free = freeFactions(l).length;
      this.hud.console.replaceChildren(el('div', 'lobby no-advance', `
        <div class="lobby-top"><span>ROOM</span><b class="big-code">${code}</b><button class="mini copy">COPY INVITE</button><span class="dim small">${room.transport.label}</span></div>
        <div class="lobby-players">${list}</div>
        <div class="dim">${room.myFaction ? '' : '<b class="hl">Pick a power above.</b> '}${isHost ? `${ready} of ${l.players.length} ready. ${free} seat${free === 1 ? '' : 's'} will be AI. Turn <b>START</b> when everyone has picked.` : 'Waiting for the host to start…'}</div>`));
      this.hud.console.querySelector('.copy')?.addEventListener('click', () => { void navigator.clipboard?.writeText(invite); audio.sfx('confirm'); });
      if (isHost) {
        const canStart = !!room.myFaction && l.players.every((p) => p.faction);
        this.hud.setKnob(canStart ? 'START' : 'BACK', canStart);
        this.hud.onKnob = () => {
          if (canStart) room.startGame(true);
          else { room.leave(); off(); this.title(); }
        };
      } else {
        this.hud.setKnob('LEAVE');
        this.hud.onKnob = () => { room.leave(); off(); this.title(); };
      }
    };
    const off = room.on(render);
    render();
    if (!isHost) setTimeout(() => { if (!room.lobby.host) render(); }, 4000);
  }

  private play(room: Room) {
    this.hud.setKnob(null);
    new GameView(this.stage, this.hud, room, () => this.title());
  }

  private help() {
    const p = el('div', 'panel help');
    p.innerHTML = `<div class="banner">HOW TO PLAY</div>
      <p><b>You are an envoy</b> aboard the ark Elysium, where five powers that share one sky meet. Walk the ship with <b>A/D</b> or <b>←/→</b> (<b>Shift</b> to run). Press <b>E</b> to talk, use terminals and go through doors. <b>Tab</b> opens your journal; <b>T</b> talks to everyone aboard.</p>
      <p><b>Explore.</b> The concourse joins the bridge, the command centre, the council chamber and the observatory; the lift goes down to the crew ring: quarters, engineering, the garden. The crew and the envoys have opinions, and they remember what you do.</p>
      <p><b>Crises.</b> Four times this decade the council meets. Talk to the envoys first: you can lobby AI envoys to change their vote. Then take your seat and answer. Everyone answers in secret; what happens depends on what <i>everyone</i> chose.</p>
      <p><b>Directives.</b> Between crises, issue up to two at the <b>war table</b> in the Command Centre: expand, fortify, trade, pact, sabotage or strike. Pacts only bind if both sides sign; propose them in person.</p>
      <p><b>Tension</b> rises with every fleet and strike. At 10, somebody fires whether they meant to or not. Then a thousand years pass, and you see what you made.</p>
      <p class="dim">Click anywhere to close.</p>`;
    p.classList.add('no-advance');
    p.onclick = () => p.remove();
    this.stage.overlay.appendChild(p);
  }
}

function escape(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
