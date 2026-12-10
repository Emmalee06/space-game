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
import { onboarding } from './onboarding';

/**
 * Title (ELYSIUM, START GAME) → (create a room | join one | rejoin | play
 * solo) → choose your delegate → lobby → game. Rooms are joined with a
 * four-letter code; ?room=ABCD in the URL pre-fills it for invite links.
 * Online, only the people in the room play; solo, the empty seats are AI.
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

  /** The home screen: the sky, the name, one button. */
  title() {
    void this.stage.show(this.titleScene, this.stage.time > 0 ? 'black' : 'cut', 1.0);
    this.hud.setKnob(null);
    this.hud.menuBtn.onclick = null;
    this.hud.clearConsole();
    audio.setMood('space');
    const home = el('div', 'home');
    home.innerHTML = '<div class="home-logo">ELYSIUM</div><div class="home-tag">Five delegates. One ship. Three hundred years.</div>';
    const start = el('button', 'btn start no-advance', 'Start');
    start.onclick = () => { audio.unlock(); this.hud.syncMute(); audio.sfx('confirm'); this.menu(); };
    home.append(start, el('div', 'home-foot', `1–${MAX_PLAYERS} players online · or solo, with AI delegates`));
    this.stage.overlay.replaceChildren(home);
    if (new URLSearchParams(location.search).get('room')) this.menu();
  }

  /** After Start: your name, then create, join, rejoin or play solo. */
  private menu() {
    this.hud.clearConsole();
    this.hud.setKnob(null);
    const box = el('div', 'menu-card no-advance');
    const nameIn = el('input', 'name-in') as HTMLInputElement;
    nameIn.maxLength = 16; nameIn.value = this.name; nameIn.spellcheck = false;
    nameIn.setAttribute('aria-label', 'Your name');
    nameIn.oninput = () => { this.name = nameIn.value.trim() || 'Delegate'; try { localStorage.setItem('elysium.name', this.name); } catch { /* */ } };
    const code = el('input', 'code-in') as HTMLInputElement;
    code.maxLength = 4; code.placeholder = 'CODE'; code.value = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
    code.setAttribute('aria-label', 'Room code');
    code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); };
    const host = el('button', 'btn primary', 'Create a room');
    const join = el('button', 'btn', 'Join');
    const solo = el('button', 'btn', 'Play solo');
    const back = el('button', 'btn ghost', '← Back');
    const sess = loadSession();
    const rejoin = sess ? el('button', 'btn rejoin', `↻ Rejoin room ${sess.code}`) : null;
    const field = el('label', 'field', '<span>Your name</span>');
    field.appendChild(nameIn);
    const joinWrap = el('div', 'join-wrap');
    joinWrap.append(code, join);
    const grid = el('div', 'menu-grid');
    grid.append(host, joinWrap, solo);
    if (rejoin) grid.append(rejoin);
    box.append(el('div', 'menu-title', 'Board the Elysium'), field, grid, el('div', 'menu-foot', 'Online rooms are people only (1–5). Solo, the other four delegates are AI.'), back);
    this.stage.overlay.replaceChildren(el('div', 'home-logo small', 'ELYSIUM'), box);
    solo.onclick = () => { audio.sfx('confirm'); void this.connect(new OfflineTransport(), 'SOLO', true); };
    host.onclick = () => { audio.sfx('confirm'); void this.connect(transportFromUrl(), newCode(), true); };
    back.onclick = () => { audio.sfx('select'); this.title(); };
    join.onclick = () => { if (code.value.length !== 4) { code.focus(); code.classList.add('shake'); setTimeout(() => code.classList.remove('shake'), 400); return; } audio.sfx('confirm'); void this.connect(transportFromUrl(), code.value, false); };
    code.onkeydown = (e) => { if (e.key === 'Enter') join.click(); };
    if (rejoin && sess) rejoin.onclick = () => { audio.sfx('confirm'); void this.rejoin(sess); };
  }

  /** A small centred card with a message (connecting, errors). */
  private status(html: string) {
    this.hud.clearConsole();
    this.stage.overlay.replaceChildren(el('div', 'home-logo small', 'ELYSIUM'), el('div', 'status-card no-advance', html));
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
    this.status(`<b>Connecting${transport.label === 'offline' ? '' : ` to room ${code}`}…</b>`);
    this.hud.setKnob('BACK');
    this.hud.onKnob = () => { room.leave(); this.menu(); };
    try {
      await room.join();
    } catch (e) {
      this.status(`<b class="red">Couldn't connect.</b> ${escape(String((e as Error).message ?? e))}<br><span class="dim">Check your connection, or try again in a moment.</span>`);
      return;
    }
    this.lobby(room);
  }

  /**
   * The five delegate cards. Built once per lobby and updated in place, so
   * they never re-animate or shift when someone joins, picks or leaves. Only
   * the name and portrait are shown: what each delegate can do is found aboard.
   */
  private cards(onPick: (c: CharId) => void) {
    const wrap = el('div', 'cards no-advance');
    const parts = new Map<CharId, { card: HTMLElement; by: HTMLElement }>();
    for (const c of CHAR_IDS) {
      const d = CHARACTERS[c];
      const card = el('button', 'card');
      card.style.setProperty('--fc', d.color);
      const frame = el('div', 'card-frame');
      frame.appendChild(canvasCopy(portraitOf(c, {}, 96), 'card-portrait'));
      const by = el('div', 'card-by', 'Choose');
      card.append(frame, el('div', 'card-name', d.name), by);
      card.onclick = () => { if (!card.classList.contains('taken')) { audio.sfx('select'); onPick(c); } };
      wrap.appendChild(card);
      parts.set(c, { card, by });
    }
    const update = (owner: (c: CharId) => string | null, mine: CharId | null) => {
      for (const [c, { card, by }] of parts) {
        const who = owner(c);
        card.classList.toggle('mine', mine === c);
        card.classList.toggle('taken', !!who);
        const label = who ? `Taken · ${who}` : mine === c ? '✓ You' : 'Choose';
        if (by.textContent !== label) by.textContent = label;
      }
    };
    return { wrap, update };
  }

  private lobby(room: Room) {
    const solo = room.transport.label === 'offline';
    let started = false;
    const off = room.on(() => render());
    const leave = () => { off(); room.leave(); this.menu(); };
    // the screen is built once; renders only update it
    const ui = {
      head: el('div', 'select-head', `<div class="select-title">Choose your delegate</div><div class="select-sub">Each has a hidden gift. It wakes once you are aboard.</div>`),
      cards: this.cards((c) => room.pick(c)),
      bar: el('div', 'lobby-bar no-advance'),
      shown: false,
    };
    const status = (html: string) => { ui.shown = false; this.status(html); };
    const render = () => {
      if (started) return;
      const l = room.lobby;
      if (l.started && room.state) {
        if (room.seated) { started = true; off(); this.play(room); return; }
        status('<b>This game has already started.</b><br><span class="dim">Only the delegates who started it can rejoin. Ask the host to open a new room.</span>');
        this.hud.setKnob('BACK'); this.hud.onKnob = leave;
        return;
      }
      if (!room.isHost && !l.host) { status(`<b>Looking for room ${room.code}…</b><br><span class="dim">Make sure the host has created it and the code is right.</span>`); return; }
      if (!room.isHost && !room.me && l.players.length >= MAX_PLAYERS) { status(`<b>Room ${room.code} is full.</b> <span class="dim">Five delegates is the limit.</span>`); return; }
      const owner = (c: CharId) => { const p = l.players.find((x) => x.char === c); return p && p.id !== room.id ? p.name : null; };
      const bar = ui.bar;
      if (solo) {
        bar.innerHTML = `<span class="dim">${room.myChar ? `You are <b style="color:${CHARACTERS[room.myChar].color}">${CHARACTERS[room.myChar].name}</b>. The other four delegates are played by the ship's AI.` : 'Pick a delegate above. The other four are played by the ship\'s AI.'}</span>`;
      } else {
        const relay = (room.transport as { relay?: string }).relay;
        const net = new URLSearchParams(location.search).get('net');
        const invite = `${location.origin}${location.pathname}?room=${room.code}${relay && relay !== 'localhost' ? `&relay=${relay}` : ''}${net ? `&net=${net}` : ''}`;
        const list = l.players.map((p) => `<span class="pl" style="--fc:${p.char ? CHARACTERS[p.char].color : '#9a8ec0'}">${p.id === l.host ? '★ ' : ''}${escape(p.name)}<small>${p.char ? CHARACTERS[p.char].name : 'choosing…'}</small></span>`).join('');
        const picked = l.players.filter((p) => p.char).length;
        bar.innerHTML = `<div class="lobby-code"><span>Room</span><b>${room.code}</b><button class="mini copy">Copy invite link</button></div>
          <div class="lobby-players">${list}</div>
          <div class="lobby-hint dim">${room.isHost ? `${picked} of ${l.players.length} ready. Press <b>Start</b> when everyone has chosen.` : 'Waiting for the host to start…'}</div>`;
        bar.querySelector('.copy')?.addEventListener('click', (e) => { void navigator.clipboard?.writeText(invite); audio.sfx('confirm'); (e.target as HTMLElement).textContent = 'Copied ✓'; });
      }
      if (!ui.shown) {
        this.hud.clearConsole();
        this.stage.overlay.replaceChildren(ui.head, ui.cards.wrap, bar);
        ui.shown = true;
      }
      ui.cards.update(owner, room.myChar);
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

  private help() { void onboarding(this.stage.hud); }
}

function escape(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
