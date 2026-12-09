import { portrait } from '../art/characters';
import { galaxyScene } from '../art/scenes/space';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { tween } from '../engine/tween';
import { CHARACTERS } from '../game/characters';
import type { CharId } from '../game/types';
import { CHAR_IDS } from '../game/types';
import { MAX_PLAYERS, Room, loadSession, newCode, type Session } from '../net/room';
import { DEFAULT_BROKERS, LocalTransport, MqttTransport, OfflineTransport, transportFromUrl, type Transport } from '../net/transport';
import { canvasCopy, el } from './dom';
import { GameView } from './gameView';
import { Hud, escapeHtml } from './hud';

/**
 * Title → (solo | host | join | rejoin) → choose character → lobby → game.
 * Rooms are joined with a four-letter code; ?room=ABCD pre-fills it.
 * Only real people are seated: no bots ever fill empty chairs.
 */
export class App {
  private hud: Hud;
  private name: string;

  constructor(private stage: Stage) {
    this.hud = new Hud(stage);
    this.hud.helpBtn.onclick = () => this.help();
    try { this.name = localStorage.getItem('elysium.name') || `Delegate-${Math.floor(Math.random() * 90 + 10)}`; } catch { this.name = 'Delegate'; }
  }

  title() {
    const sc = galaxyScene();
    void this.stage.show(sc, 'black', 1.2);
    void tween(sc.cam, { y: -8 }, 24000);
    this.hud.update(null, null, null);
    this.hud.setButtons([]);
    this.hud.setKnob(null);
    this.hud.menuBtn.onclick = null;
    this.hud.onPlayer = null;
    audio.setMood('space');
    this.stage.overlay.replaceChildren(el('div', 'title-logo', '<div class="logo">ELYSIUM</div><div class="logo-sub">THE COUNCIL SHIP · 2240 – 2550</div>'));
    const box = el('div', 'menu no-advance');
    const nameIn = el('input', 'name-in') as HTMLInputElement;
    nameIn.maxLength = 16; nameIn.value = this.name; nameIn.spellcheck = false;
    nameIn.oninput = () => { this.name = nameIn.value.trim() || 'Delegate'; try { localStorage.setItem('elysium.name', this.name); } catch { /* */ } };
    const code = el('input', 'code-in') as HTMLInputElement;
    code.maxLength = 4; code.placeholder = 'CODE'; code.value = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
    code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); };
    const host = el('button', 'btn primary', '◆ HOST A ROOM');
    const join = el('button', 'btn', 'JOIN');
    const solo = el('button', 'btn', 'PLAY ALONE');
    const sess = loadSession();
    const rejoin = sess ? el('button', 'btn rejoin', `↻ REJOIN ${sess.code}`) : null;
    box.append(el('div', 'menu-row', '<span class="lbl">YOUR NAME</span>'), nameIn, el('div', 'menu-btns'),
      el('div', 'menu-foot', '1–5 real players · about 5 minutes · no timers · invite friends with the room code'));
    const btns = box.querySelector('.menu-btns')!;
    const joinWrap = el('div', 'join-wrap'); joinWrap.append(code, join);
    btns.append(host, joinWrap, solo);
    if (rejoin) btns.append(rejoin);
    this.hud.console.replaceChildren(box);
    const unlock = () => { audio.unlock(); this.hud.syncMute(); };
    host.onclick = () => { unlock(); audio.sfx('confirm'); void this.connect(transportFromUrl(), newCode(), true); };
    solo.onclick = () => { unlock(); audio.sfx('confirm'); void this.connect(new OfflineTransport(), 'SOLO', true); };
    join.onclick = () => {
      unlock();
      if (code.value.length !== 4) { code.focus(); code.classList.add('shake'); setTimeout(() => code.classList.remove('shake'), 400); return; }
      audio.sfx('confirm');
      void this.connect(transportFromUrl(), code.value, false);
    };
    if (rejoin && sess) rejoin.onclick = () => { unlock(); audio.sfx('confirm'); void this.rejoin(sess); };
  }

  /** Come back to a game after a reload or a dropped connection: same seat, same progress. */
  private async rejoin(sess: Session) {
    let t: Transport;
    if (sess.net === 'local') t = new LocalTransport();
    else {
      // Reconnect to the exact relay the room lives on.
      const pref = sess.broker ?? DEFAULT_BROKERS.find((b) => sess.relay && new URL(b).hostname === sess.relay);
      t = new MqttTransport(pref ? [pref, ...DEFAULT_BROKERS.filter((b) => b !== pref)] : DEFAULT_BROKERS);
    }
    this.name = sess.name;
    await this.connect(t, sess.code, sess.isHost, sess.id);
  }

  private async connect(transport: Transport, code: string, isHost: boolean, id?: string) {
    const room = new Room(transport, code, isHost, this.name, id);
    if (isHost && id) {
      // The host's page reloaded: pick the game up where it was.
      try {
        const snap = JSON.parse(localStorage.getItem(`elysium.host.${code}`) ?? 'null');
        if (snap) room.restore(snap);
      } catch { /* start fresh */ }
    }
    this.hud.note(`<b>Connecting${transport.label === 'offline' ? '' : ` to room ${code}`}…</b>`);
    this.hud.setKnob('BACK');
    this.hud.onKnob = () => { room.leave(); this.title(); };
    try {
      await room.join();
    } catch (e) {
      this.hud.note(`<b class="red">Couldn't connect.</b> ${escapeHtml(String((e as Error).message ?? e))}<br><span class="dim">Check your connection, or try again in a moment.</span>`);
      return;
    }
    this.lobby(room);
  }

  private cards(onPick: (c: CharId) => void, owner: (c: CharId) => string | null, mine: CharId | null) {
    const wrap = el('div', 'cards no-advance');
    for (const c of CHAR_IDS) {
      const d = CHARACTERS[c];
      const by = owner(c);
      const card = el('button', `card${mine === c ? ' mine' : ''}${by && mine !== c ? ' taken' : ''}`);
      card.style.setProperty('--fc', d.color);
      // Only name, portrait and personality: gifts stay hidden until play.
      card.append(canvasCopy(portrait(c), 'card-portrait'), el('div', 'card-name', d.name), el('div', 'card-species', d.title.toUpperCase()), el('div', 'card-pitch', escapeHtml(d.personality)),
        el('div', 'card-by', by ? escapeHtml(by) : mine === c ? 'YOU' : 'OPEN'));
      card.onclick = () => { if (!by || mine === c) { audio.sfx('select'); onPick(c); } };
      wrap.appendChild(card);
    }
    return wrap;
  }

  private lobby(room: Room) {
    const solo = room.transport.label === 'offline';
    let started = false;
    const off = room.on(() => render());
    const leave = () => { off(); room.leave(); this.title(); };
    const render = () => {
      if (started) return;
      const l = room.lobby;
      if (l.started && room.state) {
        if (room.seated) { started = true; off(); this.play(room); return; }
        this.hud.note('<b>This game has already started.</b><br><span class="dim">Only the delegates who started it can rejoin. Ask the host to open a new room.</span>');
        this.hud.setKnob('BACK'); this.hud.onKnob = leave;
        return;
      }
      if (!room.isHost && !l.host) { this.hud.note(`<b>Looking for room ${room.code}…</b><br><span class="dim">Make sure the host has created it and the code is right.</span>`); return; }
      if (!room.isHost && !room.me && l.players.length >= MAX_PLAYERS) { this.hud.note(`<b>Room ${room.code} is full.</b> <span class="dim">Five delegates is the limit.</span>`); return; }
      const owner = (c: CharId) => { const p = l.players.find((x) => x.char === c); return p && p.id !== room.id ? p.name : null; };
      this.stage.overlay.replaceChildren(this.cards((c) => room.pick(c), owner, room.myChar));
      this.hud.update(null, room, room.myChar);
      const picked = l.players.filter((p) => p.char).length;
      const relay = (room.transport as { relay?: string }).relay;
      const net = new URLSearchParams(location.search).get('net');
      const invite = `${location.origin}${location.pathname}?room=${room.code}${relay ? `&relay=${relay}` : ''}${net ? `&net=${net}` : ''}`;
      const list = l.players.map((p) => `<span class="pl" style="--fc:${p.char ? CHARACTERS[p.char].color : '#9a8ec0'}">${p.id === l.host ? '★ ' : ''}${escapeHtml(p.name)}${p.char ? ' · ' + CHARACTERS[p.char].name : ' · choosing…'}</span>`).join('');
      if (solo) {
        this.hud.console.replaceChildren(el('div', 'lobby no-advance', `<div class="dim"><b class="hl">Choose your delegate.</b> You will play alone: no one else sits at the table. Each delegate has a hidden gift you will discover aboard the ship.</div>`));
      } else {
        this.hud.console.replaceChildren(el('div', 'lobby no-advance', `
          <div class="lobby-top"><span>ROOM</span><b class="big-code">${room.code}</b><button class="mini copy">COPY INVITE</button><span class="dim small">${escapeHtml(room.transport.label)}</span></div>
          <div class="lobby-players">${list}</div>
          <div class="dim">${room.myChar ? '' : '<b class="hl">Choose your delegate above.</b> '}${room.isHost ? `${picked} of ${l.players.length} ready · up to ${MAX_PLAYERS} players. Only the people here will play. Turn <b>START</b> when everyone has chosen.` : 'Waiting for the host to start…'}</div>`));
        this.hud.console.querySelector('.copy')?.addEventListener('click', () => { void navigator.clipboard?.writeText(invite); audio.sfx('confirm'); });
      }
      if (room.isHost) {
        const canStart = !!room.myChar && l.players.every((p) => p.char);
        this.hud.setKnob(canStart ? 'START' : 'BACK', canStart);
        this.hud.onKnob = () => {
          if (canStart) { room.startGame(); render(); }
          else leave();
        };
      } else {
        this.hud.setKnob('LEAVE');
        this.hud.onKnob = leave;
      }
    };
    render();
    if (!room.isHost) setTimeout(() => { if (!room.lobby.host) render(); }, 4000);
  }

  private play(room: Room) {
    this.hud.setKnob(null);
    this.stage.overlay.replaceChildren();
    new GameView(this.stage, this.hud, room, () => this.title());
  }

  private help() {
    const p = el('div', 'panel help no-advance');
    p.innerHTML = `<div class="banner">HOW TO PLAY</div>
      <p><b>2240.</b> Alien ships wait at Earth's border. You are one of up to five delegates aboard the council ship <b>ELYSIUM</b>.</p>
      <p><b>Explore</b> (WASD or click): talk to the strange crew, solve their problems, find hidden things. Discoveries earn <b>Power Points</b> (rarer = more). Your delegate has a <b>hidden gift</b>, revealed aboard.</p>
      <p><b>Chat</b> (T) any time. Thoughtful messages earn a little; abuse costs points. Make <b>secret alliances</b> (ALLIES). Changing someone's mind earns influence.</p>
      <p><b>Council:</b> choose an option and commit Power Points. Most points wins. Votes stay secret until everyone has voted. Ties: most voters, then the most influential delegate, then the Charter.</p>
      <p>Then time jumps: <b>10 years</b>, a second Council, then <b>300 years</b> and one last decision that is yours alone. Every ending is personal.</p>
      <p class="dim">No timers: the group moves on when everyone is ready. Click to close.</p>`;
    p.onclick = () => p.remove();
    this.stage.overlay.appendChild(p);
  }
}

