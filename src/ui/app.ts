import { portraitOf } from '../art/ink/people';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { FACTIONS } from '../game/factions';
import { ENDINGS } from '../game/future';
import type { FactionId } from '../game/types';
import { FACTION_IDS } from '../game/types';
import { Room, freeFactions, newCode } from '../net/room';
import { OfflineTransport, transportFromUrl } from '../net/transport';
import { canvasCopy, el } from './dom';
import { TitleScene } from '../world/title';
import { GameView, seenEndings } from './gameView';
import { Hud } from './hud';

/**
 * Title (ELYSIUM, START GAME) → (create a room | join one | play solo) →
 * pick your power → lobby → game. Rooms are joined with a four-letter code;
 * ?room=ABCD in the URL pre-fills it for invite links.
 */
export class App {
  private hud: Hud;
  private name: string;

  constructor(private stage: Stage) {
    this.hud = new Hud(stage);
    this.hud.helpBtn.onclick = () => this.help();
    try { this.name = localStorage.getItem('elysium.name') || `Envoy-${Math.floor(Math.random() * 90 + 10)}`; } catch { this.name = 'Envoy'; }
  }

  private titleScene = new TitleScene();

  /** The home screen: the vista, the name, one button. */
  title() {
    void this.stage.show(this.titleScene, this.stage.time > 0 ? 'black' : 'cut', 1.0);
    this.hud.setKnob(null);
    this.hud.menuBtn.onclick = null;
    this.hud.clearConsole();
    audio.setMood('space');
    const logo = el('div', 'title-logo', '<div class="logo">ELYSIUM</div>');
    const start = el('button', 'btn start no-advance', 'START GAME');
    start.onclick = () => { audio.unlock(); this.hud.syncMute(); audio.sfx('confirm'); this.menu(); };
    logo.appendChild(start);
    this.stage.overlay.replaceChildren(logo);
    if (new URLSearchParams(location.search).get('room')) this.menu();
  }

  /** After START: your name, then create, join or play solo. */
  private menu() {
    this.stage.overlay.replaceChildren(el('div', 'title-logo small', '<div class="logo">ELYSIUM</div>'));
    const box = el('div', 'menu no-advance');
    const nameIn = el('input', 'name-in') as HTMLInputElement;
    nameIn.maxLength = 16; nameIn.value = this.name; nameIn.spellcheck = false;
    nameIn.oninput = () => { this.name = nameIn.value.trim() || 'Envoy'; try { localStorage.setItem('elysium.name', this.name); } catch { /* */ } };
    const code = el('input', 'code-in') as HTMLInputElement;
    code.maxLength = 4; code.placeholder = 'CODE'; code.value = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
    code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); };
    const host = el('button', 'btn primary', 'CREATE A ROOM');
    const join = el('button', 'btn primary', 'JOIN');
    const solo = el('button', 'btn', 'PLAY SOLO');
    const back = el('button', 'btn ghost', 'BACK');
    const seen = seenEndings().length;
    box.append(
      el('div', 'menu-row', '<span class="lbl">YOUR NAME</span>'), nameIn,
      el('div', 'menu-btns'),
      el('div', 'menu-foot', `1–5 players aboard one ship · empty seats are played by the ship's AI · about 5 minutes a scenario${seen ? ` · futures found ${seen}/${Object.keys(ENDINGS).length}` : ''}`),
    );
    const btns = box.querySelector('.menu-btns')!;
    const joinWrap = el('div', 'join-wrap'); joinWrap.append(code, join);
    btns.append(host, joinWrap, solo, back);
    this.hud.console.replaceChildren(box);
    solo.onclick = () => { audio.sfx('confirm'); this.soloPick(); };
    host.onclick = () => { audio.sfx('confirm'); void this.lobby(newCode(), true); };
    back.onclick = () => { audio.sfx('select'); this.title(); };
    join.onclick = () => { if (code.value.length !== 4) { code.focus(); code.classList.add('shake'); setTimeout(() => code.classList.remove('shake'), 400); return; } audio.sfx('confirm'); void this.lobby(code.value, false); };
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
    this.hud.note('<b>Choose your power.</b> You will be its envoy aboard the Elysium. The other envoys are played by the ship\'s AI.');
    this.hud.setKnob('BACK');
    this.hud.onKnob = () => this.menu();
  }

  private async startSolo(f: FactionId) {
    const room = new Room(new OfflineTransport(), 'SOLO', true, this.name);
    await room.join();
    room.pick(f);
    room.startGame();
    this.play(room);
  }

  private async lobby(code: string, isHost: boolean) {
    const transport = transportFromUrl();
    const room = new Room(transport, code, isHost, this.name);
    this.hud.note(`<b>Connecting to room ${code}…</b>`);
    this.hud.setKnob('BACK');
    this.hud.onKnob = () => { room.leave(); this.menu(); };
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
        <div class="lobby-top"><span>ROOM</span><b class="big-code">${code}</b><button class="mini copy">COPY INVITE LINK</button><span class="dim small">${room.transport.label}</span></div>
        <div class="lobby-players">${list}</div>
        <div class="dim">${room.myFaction ? '' : '<b class="hl">Pick a power above.</b> '}${isHost ? `${ready} of ${l.players.length} ready. ${free} seat${free === 1 ? '' : 's'} will be AI. Press <b>START</b> when everyone has picked.` : 'Waiting for the host to start…'}</div>`));
      this.hud.console.querySelector('.copy')?.addEventListener('click', () => { void navigator.clipboard?.writeText(invite); audio.sfx('confirm'); });
      if (isHost) {
        const canStart = !!room.myFaction && l.players.every((p) => p.faction);
        this.hud.setKnob(canStart ? 'START' : 'BACK', canStart);
        this.hud.onKnob = () => {
          if (canStart) room.startGame();
          else { room.leave(); off(); this.menu(); }
        };
      } else {
        this.hud.setKnob('LEAVE');
        this.hud.onKnob = () => { room.leave(); off(); this.menu(); };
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
      <p><b>You are an envoy</b> aboard the ark Elysium, where five powers that share one sky meet. The question in front of the council: <i>how do you keep space peaceful when every power depends on it for its own security?</i></p>
      <p><b>Walk the ship</b> with WASD or the arrow keys (Shift to hurry), or click where you want to go. <b>E</b> talks, uses things and goes through doors. <b>Tab</b> opens your notes. Online, <b>T</b> speaks to everyone in earshot of the ship; walk up to another player to whisper or offer a pledge.</p>
      <p><b>Four scenarios.</b> Each starts with a short cinematic. Then explore: the crew each know a different side of it, and the other envoys can be found around the ship. Lobby them, pledge to vote together, or scheme: the comms array on the bridge can read one envoy's sealed orders, and the council relay in engineering can make one vote vanish. Each works once.</p>
      <p><b>The council</b> sits when everyone has taken their seat in the chamber. Everyone speaks; then everyone votes in secret. There is no timer. Nothing is revealed until every vote is in, and then the consequences play out, for the sky and for the ship.</p>
      <p><b>Your sealed orders</b> are your government's secret agenda. Nobody else knows them. At the end, a thousand years later, everyone's are opened.</p>
      <p class="dim">Click anywhere to close.</p>`;
    p.classList.add('no-advance');
    p.onclick = () => p.remove();
    this.stage.overlay.appendChild(p);
  }
}

function escape(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
