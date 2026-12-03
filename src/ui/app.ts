import { ABILITIES, CHARACTERS, CHAR_IDS, type CharId } from '../content/characters';
import { audio } from '../engine/audio';
import type { Ctx } from '../engine/paint';
import type { Screen, View } from '../engine/screen';
import { R } from '../art/palette';
import { drawPlanet } from '../art/planets';
import { drawBigStation } from '../art/ships';
import { bakeNebula, drawMeteors, Starfield } from '../art/sky';
import { charSprite, drawBehind, drawFront, portraitOf } from '../art/sprites';
import { GameClient } from '../client/game';
import { Captions, EndingView, IntroView, ResultView, playEnding, playIntro, playResult } from '../client/cutscene';
import { MAX_PLAYERS, Room, newCode, takenChars } from '../net/room';
import { MqttTransport, OfflineTransport, transportFromUrl } from '../net/transport';
import type { Phase } from '../sim/types';
import { el } from './dom';

/** The title backdrop: the Elysium drifting in the reference palette. */
class TitleView implements View {
  private neb = bakeNebula({ seed: 12, w: 1000, h: 560, ramp: R.deep, base: R.space, scale: 0.005, coverage: 0.5 });
  private stars = new Starfield(2, 260, 1000, 560);
  draw(g: Ctx, w: number, h: number, t: number) {
    g.drawImage(this.neb, Math.round((w - this.neb.width) / 2 - Math.sin(t * 0.05) * 20), Math.round((h - this.neb.height) / 2));
    this.stars.draw(g, t, t * 4, 0);
    drawMeteors(g, t, 3, 2);
    drawPlanet(g, w * 0.16, h * 1.02, { kind: 'terra', r: Math.round(h * 0.42), spin: t * 0.003 });
    drawBigStation(g, Math.round(w * 0.62 + Math.sin(t * 0.2) * 4), Math.round(h * 0.42 + Math.cos(t * 0.17) * 3), t);
  }
}

/** Character preview for the lobby: a sprite walking in place. */
function charPreview(id: CharId, alt = false): HTMLCanvasElement {
  const c = el('canvas', 'char-preview') as HTMLCanvasElement;
  c.width = 56; c.height = 48;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const tick = (ms: number) => {
    if (!c.isConnected && ms > 2000) return;
    const t = ms / 1000;
    g.clearRect(0, 0, c.width, c.height);
    const frame = Math.floor(t * 6) % 4;
    const sx = 14, sy = 8;
    drawBehind(g, id, 0, sx, sy, t, 1, alt);
    g.drawImage(charSprite(id, 0, frame === 2 ? 0 : frame, alt), sx, sy);
    drawFront(g, id, 0, sx, sy, t, 1, alt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return c;
}

export class App {
  private ui: HTMLElement;
  private name = '';
  constructor(private screen: Screen) {
    this.ui = screen.ui;
    try { this.name = localStorage.getItem('elysium.name') ?? ''; } catch { /* ignore */ }
    const unlock = () => { audio.unlock(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  title() {
    this.screen.setView(new TitleView());
    audio.setMood('space');
    const q = new URLSearchParams(location.search);
    const invite = (q.get('room') ?? '').toUpperCase();
    const p = el('div', 'title-screen');
    p.innerHTML = `
      <div class="logo">ELYSIUM</div>
      <div class="tagline">How do you keep space peaceful when everyone depends on it for their security?</div>
      <div class="title-card panel">
        <label class="small dim">YOUR NAME</label>
        <input class="name" maxlength="14" placeholder="Delegate" />
        ${invite ? `<button class="btn big join-invite">Join room ${invite}</button>` : '<button class="btn big host">Host a game</button>'}
        <div class="row"><input class="code" maxlength="4" placeholder="CODE" value="${invite}" /><button class="btn ghost join">Join</button></div>
        <button class="btn ghost solo">Try it alone</button>
        <div class="small dim note">3–5 players · about 5 minutes · keyboard</div>
      </div>
      <div class="title-foot small dim">Testing on one computer? Open this page in several tabs with <b>?net=local</b> in the address.</div>`;
    this.ui.replaceChildren(p);
    const nameIn = p.querySelector('.name') as HTMLInputElement;
    nameIn.value = this.name;
    const go = (fn: () => void) => () => {
      this.name = nameIn.value.trim().slice(0, 14) || `Delegate ${Math.floor(Math.random() * 90 + 10)}`;
      try { localStorage.setItem('elysium.name', this.name); } catch { /* ignore */ }
      audio.unlock(); audio.sfx('confirm');
      fn();
    };
    p.querySelector('.host')?.addEventListener('click', go(() => this.lobby(newCode(), true)));
    p.querySelector('.join-invite')?.addEventListener('click', go(() => this.lobby(invite, false)));
    p.querySelector('.join')?.addEventListener('click', go(() => {
      const code = (p.querySelector('.code') as HTMLInputElement).value.trim().toUpperCase();
      if (code.length === 4) this.lobby(code, false);
    }));
    p.querySelector('.solo')?.addEventListener('click', go(() => this.lobby(newCode(), true, true)));
  }

  private async lobby(code: string, isHost: boolean, solo = false) {
    const transport = solo ? new OfflineTransport() : transportFromUrl();
    const room = new Room(transport, code, isHost, this.name);
    const box = el('div', 'lobby-screen');
    box.innerHTML = '<div class="panel lobby-status">Connecting…</div>';
    this.ui.replaceChildren(box);
    try {
      await room.join();
    } catch (e) {
      box.innerHTML = `<div class="panel lobby-status"><b class="red">Couldn't connect.</b><br>${String((e as Error).message ?? e)}<br><button class="btn ghost back">Back</button></div>`;
      box.querySelector('.back')?.addEventListener('click', () => this.title());
      return;
    }
    let started = false;
    const render = () => {
      if (started) return;
      const l = room.lobby;
      if (l.started && room.state) { started = true; off(); this.play(room); return; }
      if (!isHost && !l.host) { box.innerHTML = `<div class="panel lobby-status"><b>Looking for room ${code}…</b><br><span class="dim">Make sure the host has created it and the code is right.</span><br><button class="btn ghost back">Back</button></div>`; box.querySelector('.back')?.addEventListener('click', () => { room.leave(); off(); this.title(); }); return; }
      if (l.started && !room.me?.char) { box.innerHTML = '<div class="panel lobby-status"><b>This game already started.</b></div>'; return; }
      const taken = takenChars(l);
      const allTaken = CHAR_IDS.every((c) => taken.has(c));
      const mine = room.me?.char ?? null;
      const relay = (transport as MqttTransport).relay;
      const invite = `${location.origin}${location.pathname}?room=${code}${location.search.includes('net=local') ? '&net=local' : ''}${relay ? `&relay=${relay}` : ''}`;
      box.innerHTML = '';
      const head = el('div', 'lobby-head panel');
      head.innerHTML = `<div><div class="small dim">ROOM</div><div class="room-code">${code}</div></div>
        <div class="lobby-players">${l.players.map((p) => `<div class="lp" style="--c:${p.char ? CHARACTERS[p.char].color : '#7d8db0'}">${p.id === l.host ? '★ ' : ''}${esc(p.name)}<span>${p.char ? CHARACTERS[p.char].name : 'choosing…'}</span></div>`).join('')}
        ${Array.from({ length: Math.max(0, 3 - l.players.length) }, () => '<div class="lp empty">waiting…</div>').join('')}</div>
        <div class="lobby-actions">${solo ? '' : '<button class="btn ghost copy">Copy invite link</button>'}<span class="small dim">${esc(transport.label)} · ${l.players.length}/${MAX_PLAYERS}</span></div>`;
      head.querySelector('.copy')?.addEventListener('click', () => { void navigator.clipboard?.writeText(invite); audio.sfx('confirm'); (head.querySelector('.copy') as HTMLElement).textContent = 'Copied!'; });
      const cards = el('div', 'char-cards');
      for (const id of CHAR_IDS) {
        const c = CHARACTERS[id];
        const owner = l.players.find((p) => p.char === id && p.id !== room.id);
        const isMine = mine === id;
        const blocked = !!owner && !allTaken && !isMine;
        const card = el('button', `char-card ${isMine ? 'mine' : ''} ${blocked ? 'taken' : ''}`);
        card.style.setProperty('--c', c.color);
        const statBar = (n: number) => '<i>' + '▰'.repeat(n) + '<em>' + '▱'.repeat(5 - n) + '</em></i>';
        card.innerHTML = `<div class="cc-top"></div>
          <div class="cc-name">${c.name}</div><div class="cc-title">${c.title}</div>
          <div class="cc-stats"><span>STR</span>${statBar(c.stats.str)}<span>INT</span>${statBar(c.stats.int)}<span>CHA</span>${statBar(c.stats.cha)}<span>DEC</span>${statBar(c.stats.dec)}</div>
          <div class="cc-abs">${c.abilities.map((a) => `<div><b>${ABILITIES[a].name}</b> ${esc(ABILITIES[a].sheet)}</div>`).join('')}</div>
          <div class="cc-adv small"><b>Strong:</b> ${esc(c.advantage)}</div>
          <div class="cc-adv small dim"><b>Weak:</b> ${esc(c.weakness)}</div>
          ${owner ? `<div class="cc-owner">${esc(owner.name)}${allTaken && !isMine ? ' · you can double up' : ''}</div>` : isMine ? '<div class="cc-owner">You</div>' : ''}`;
        card.querySelector('.cc-top')!.append(charPreview(id));
        card.disabled = blocked;
        card.onclick = () => { room.pick(id); audio.sfx('select'); };
        cards.append(card);
      }
      const foot = el('div', 'lobby-foot panel');
      const allPicked = l.players.every((p) => p.char);
      if (isHost) {
        const canStart = !!mine && allPicked;
        foot.innerHTML = `<span class="small">${!mine ? 'Pick your character.' : !allPicked ? 'Waiting for everyone to pick…' : l.players.length < 3 && !solo ? `<span class="amber">ELYSIUM is made for 3–5 players. You can still start to try it out.</span>` : 'Everyone is ready.'}</span><button class="btn big start" ${canStart ? '' : 'disabled'}>Start</button><button class="btn ghost back">Leave</button>`;
        foot.querySelector('.start')?.addEventListener('click', () => { if (canStart) { audio.sfx('reveal'); room.startGame(); } });
      } else {
        foot.innerHTML = `<span class="small">${mine ? 'Waiting for the host to start…' : 'Pick your character.'}</span><button class="btn ghost back">Leave</button>`;
      }
      foot.querySelector('.back')?.addEventListener('click', () => { room.leave(); off(); this.title(); });
      box.append(head, cards, foot);
    };
    const off = room.on(render);
    render();
  }

  // ---- in game ------------------------------------------------------------------

  private play(room: Room) {
    this.ui.replaceChildren();
    const gameLayer = el('div', 'game-layer');
    const cineLayer = el('div', 'cine-layer');
    this.ui.append(gameLayer, cineLayer);
    const gc = new GameClient(room, gameLayer);
    (window as unknown as { elysium: unknown }).elysium = { room, gc };
    let phase: Phase | null = null;
    let token = 0;
    const route = () => {
      const s = room.state;
      if (!s || s.phase === phase) return;
      const prev = phase;
      phase = s.phase;
      const my = ++token;
      const alive = () => my === token;
      cineLayer.replaceChildren();
      const ready = () => { if (alive()) room.send({ a: 'ready' }); };
      const skippable = (cap: Captions) => {
        const waiting = () => {
          const st = room.state!;
          const n = st.players.filter((p) => p.connected).length;
          cap.footer(st.ready.includes(room.id) ? `Waiting for the others… ${st.ready.length}/${n}` : 'Press <b>E</b> to skip');
        };
        const onKey = (e: KeyboardEvent) => { if (!alive()) { window.removeEventListener('keydown', onKey); return; } if (e.key.toLowerCase() === 'e' || e.key === ' ' || e.key === 'Enter') { ready(); audio.sfx('blip'); } };
        window.addEventListener('keydown', onKey);
        const offR = room.on(() => { if (alive()) waiting(); else offR(); });
        waiting();
      };
      gameLayer.classList.toggle('hidden', s.phase === 'intro' || s.phase === 'result' || s.phase === 'ending');
      switch (s.phase) {
        case 'intro': {
          const v = new IntroView();
          this.screen.setView(v);
          const cap = new Captions(cineLayer);
          skippable(cap);
          void playIntro(v, cap, alive).then(ready);
          break;
        }
        case 'explore':
          void this.screen.transition(() => { if (alive()) { this.screen.setView(gc); if (prev !== 'council') gc.placeAtSpawn(); } }, prev === 'intro' || prev === 'result' ? 400 : 1);
          audio.setMood(s.chapter === 0 ? 'bridge' : 'tension');
          break;
        case 'council':
          void this.screen.transition(() => { if (alive()) { this.screen.setView(gc); gc.placeAtSeat(); } }, 350);
          audio.setMood('council');
          break;
        case 'result': {
          const v = new ResultView(s);
          void this.screen.transition(() => { if (alive()) this.screen.setView(v); }, 350);
          const cap = new Captions(cineLayer);
          skippable(cap);
          void playResult(s, cap, alive).then(ready);
          break;
        }
        case 'ending': {
          const v = new EndingView(s);
          void this.screen.transition(() => { if (alive()) this.screen.setView(v); }, 500);
          const cap = new Captions(cineLayer);
          void playEnding(s, cap, alive).then(() => { if (alive()) this.scoreboard(cineLayer, room); });
          break;
        }
      }
    };
    room.on(route);
    route();
  }

  private scoreboard(layer: HTMLElement, room: Room) {
    const s = room.state!;
    const e = s.ending!;
    layer.querySelectorAll('.cine').forEach((c) => c.remove());
    const box = el('div', 'scoreboard panel');
    const winner = s.players.find((p) => p.id === e.scores[0]?.id);
    box.innerHTML = `<div class="sb-title">${esc(e.title)}</div>
      <div class="small dim">${winner ? `${esc(winner.name)} controls the most space.` : ''} Final tension: ${Math.round(s.tension)}</div>
      <div class="sb-rows">${e.scores.map((sc, i) => {
        const p = s.players.find((x) => x.id === sc.id)!;
        const c = CHARACTERS[p.char];
        return `<div class="sb-row" style="--c:${c.color}">
          <span class="sb-rank">${i + 1}</span><span class="sb-portrait" data-id="${p.id}"></span>
          <span class="sb-name">${esc(p.name)}<small>${c.name}, ${c.title}${p.exposed ? ' · exposed' : ''}</small></span>
          <span class="sb-bar"><span style="width:${Math.round(sc.share * 100)}%"></span></span>
          <span class="sb-pct">${Math.round(sc.share * 100)}%</span>
          <span class="sb-agenda ${sc.agendaMet ? 'met' : ''}">${sc.agendaMet ? '✓' : '✗'} ${esc(sc.agendaText)}</span></div>`;
      }).join('')}</div>
      <button class="btn big again">Play again</button>`;
    box.querySelectorAll<HTMLElement>('.sb-portrait').forEach((slot) => {
      const p = s.players.find((x) => x.id === slot.dataset.id)!;
      const img = portraitOf(charSprite(p.char, 0, 0, p.alt), CHARACTERS[p.char].color, 32);
      const cv = el('canvas') as HTMLCanvasElement; cv.width = 32; cv.height = 32; cv.getContext('2d')!.drawImage(img, 0, 0);
      slot.append(cv);
    });
    box.querySelector('.again')?.addEventListener('click', () => { room.leave(); location.href = location.pathname + (location.search.includes('net=local') ? '?net=local' : ''); });
    layer.append(box);
  }
}

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
