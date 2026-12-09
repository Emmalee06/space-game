import { portraitOf } from '../art/ink/people';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { CHARACTERS } from '../game/characters';
import type { CharId } from '../game/types';
import { CHAR_IDS } from '../game/types';
import { MAX_PLAYERS, Room, loadSession, newCode, type Session } from '../net/room';
import { DEFAULT_BROKERS, LocalTransport, MqttTransport, OfflineTransport, transportFromUrl, type Transport } from '../net/transport';
import { canvasCopy, el } from './dom';
import { TitleScene } from '../world/title';
import { GameView } from './gameView';
import { Hud } from './hud';

/**
 * Title (ELYSIUM, START GAME) → (create a room | join one | rejoin | play
 * solo) → choose your delegate → lobby → game. Rooms are joined with a
 * four-letter code; ?room=ABCD in the URL pre-fills it for invite links.
 * Only the people in the room play: there are no AI seats.
 */
export class App {
  private hud: Hud;
  private name: string;

  constructor(private stage: Stage) {
    this.hud = new Hud(stage);
    this.hud.helpBtn.onclick = () => this.help();
    try { this.name = localStorage.getItem('elysium.name') || `Delegate-${Math.floor(Math.random() * 90 + 10)}`; } catch { this.name = 'Delegate'; }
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

  /** After START: your name, then create, join, rejoin or play solo. */
  private menu() {
    this.stage.overlay.replaceChildren(el('div', 'title-logo small', '<div class="logo">ELYSIUM</div>'));
    const box = el('div', 'menu no-advance');
    const nameIn = el('input', 'name-in') as HTMLInputElement;
    nameIn.maxLength = 16; nameIn.value = this.name; nameIn.spellcheck = false;
    nameIn.oninput = () => { this.name = nameIn.value.trim() || 'Delegate'; try { localStorage.setItem('elysium.name', this.name); } catch { /* */ } };
    const code = el('input', 'code-in') as HTMLInputElement;
    code.maxLength = 4; code.placeholder = 'CODE'; code.value = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
    code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); };
    const host = el('button', 'btn primary', 'CREATE A ROOM');
    const join = el('button', 'btn primary', 'JOIN');
    const solo = el('button', 'btn', 'PLAY SOLO');
    const back = el('button', 'btn ghost', 'BACK');
    const sess = loadSession();
    const rejoin = sess ? el('button', 'btn rejoin', `↻ REJOIN ${sess.code}`) : null;
    box.append(
      el('div', 'menu-row', '<span class="lbl">YOUR NAME</span>'), nameIn,
      el('div', 'menu-btns'),
      el('div', 'menu-foot', `1–${MAX_PLAYERS} players online (people only) · solo with AI delegates · no timers`),
    );
    const btns = box.querySelector('.menu-btns')!;
    const joinWrap = el('div', 'join-wrap'); joinWrap.append(code, join);
    btns.append(host, joinWrap);
    if (rejoin) btns.append(rejoin);
    btns.append(solo, back);
    this.hud.console.replaceChildren(box);
    solo.onclick = () => { audio.sfx('confirm'); void this.connect(new OfflineTransport(), 'SOLO', true); };
    host.onclick = () => { audio.sfx('confirm'); void this.connect(transportFromUrl(), newCode(), true); };
    back.onclick = () => { audio.sfx('select'); this.title(); };
    join.onclick = () => { if (code.value.length !== 4) { code.focus(); code.classList.add('shake'); setTimeout(() => code.classList.remove('shake'), 400); return; } audio.sfx('confirm'); void this.connect(transportFromUrl(), code.value, false); };
    if (rejoin && sess) rejoin.onclick = () => { audio.sfx('confirm'); void this.rejoin(sess); };
  }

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
    this.hud.onKnob = () => { room.leave(); this.menu(); };
    try {
      await room.join();
    } catch (e) {
      this.hud.note(`<b class="red">Couldn't connect.</b> ${escape(String((e as Error).message ?? e))}<br><span class="dim">Check your connection, or try again in a moment.</span>`);
      return;
    }
    this.lobby(room);
  }

  private cards(onPick: (c: CharId) => void, owner: (c: CharId) => string | null, mine: CharId | null) {
    const wrap = el('div', 'cards no-advance');
    for (const c of CHAR_IDS) {
      const d = CHARACTERS[c];
      const by = owner(c);
      const card = el('button', `card${mine === c ? ' mine' : ''}${by ? ' taken' : ''}`);
      card.style.setProperty('--fc', d.color);
      card.append(canvasCopy(portraitOf(c, {}, 96), 'card-portrait'), el('div', 'card-name', d.name), el('div', 'card-species', d.title), el('div', 'card-pitch', d.personality), el('div', 'card-by', by ?? (mine === c ? 'YOU' : 'OPEN')));
      card.onclick = () => { if (!by) { audio.sfx('select'); onPick(c); } };
      wrap.appendChild(card);
    }
    return wrap;
  }

  private lobby(room: Room) {
    const solo = room.transport.label === 'offline';
    let started = false;
    const off = room.on(() => render());
    const leave = () => { off(); room.leave(); this.menu(); };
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
      if (solo) {
        this.hud.console.replaceChildren(el('div', 'lobby no-advance', '<div class="dim"><b class="hl">Choose your delegate.</b> The other four delegates are played by the ship\'s AI. Each delegate has a hidden gift, which wakes once you are aboard.</div>'));
      } else {
        const relay = (room.transport as { relay?: string }).relay;
        const net = new URLSearchParams(location.search).get('net');
        const invite = `${location.origin}${location.pathname}?room=${room.code}${relay && relay !== 'localhost' ? `&relay=${relay}` : ''}${net ? `&net=${net}` : ''}`;
        const list = l.players.map((p) => `<span class="pl" style="--fc:${p.char ? CHARACTERS[p.char].color : '#9a8ec0'}">${p.id === l.host ? '★ ' : ''}${escape(p.name)}${p.char ? ' · ' + CHARACTERS[p.char].name : ' · choosing…'}</span>`).join('');
        const picked = l.players.filter((p) => p.char).length;
        this.hud.console.replaceChildren(el('div', 'lobby no-advance', `
          <div class="lobby-top"><span>ROOM</span><b class="big-code">${room.code}</b><button class="mini copy">COPY INVITE LINK</button><span class="dim small">${escape(room.transport.label)}</span></div>
          <div class="lobby-players">${list}</div>
          <div class="dim">${room.myChar ? '' : '<b class="hl">Choose your delegate above.</b> '}${room.isHost ? `${picked} of ${l.players.length} ready. Only the people here will play. Press <b>START</b> when everyone has chosen.` : 'Waiting for the host to start…'}</div>`));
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
    const p = el('div', 'panel help');
    p.innerHTML = `<div class="banner">HOW TO PLAY</div>
      <p><b>2240. Thirteen living ships wait at the edge of human space.</b> You are one of five delegates aboard the council ship Elysium. Together you decide how humanity answers, then live with that answer for three hundred years.</p>
      <p><b>Walk the ship</b> with WASD or the arrow keys (or click). <b>E</b> talks and uses things. Talk to the strange crew: Zib the electric frog, Fluffy the six-winged horse, Motherboard, the Mushroom Librarian, the Sad Little Planet, the Space Barber. Help them, find what is hidden, and you earn <b>Power Points</b>.</p>
      <p><b>Your hidden gift</b> wakes the first time you explore. Options marked with your gift's sign are yours alone.</p>
      <p><b>Two councils.</b> Each delegate picks an option and commits Power Points. The side with the most points wins; ties go to the most delegates, then to the most points earned, then to the Charter. Committed points are spent. Nobody sees a vote until every vote is in.</p>
      <p><b>Talk.</b> Press <b>T</b> to speak to everyone aboard. Constructive talk earns a little; spam and insults cost you. Secret alliances are made in your notes (Tab).</p>
      <p><b>2550.</b> The last decision is yours alone, and so is your ending. No timers: the story moves on when everyone present is ready, and a delegate who drops out can rejoin.</p>
      <p class="dim">Click anywhere to close.</p>`;
    p.classList.add('no-advance');
    p.onclick = () => p.remove();
    this.stage.overlay.appendChild(p);
  }
}

function escape(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
