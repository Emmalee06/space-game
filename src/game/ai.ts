import { CHARACTERS } from './characters';
import { councilFor, finalFor } from './story';
import type { CharId, GameState, Player, RoomId } from './types';
import { RING } from './types';
import { INTERACTIONS, interactionProblem, variantOf } from './world';
import type { Action } from './game';

/**
 * AI delegates, for solo play only (online games are people only). They sit
 * in the empty seats and play by the same rules through the same actions:
 * they wander the ship and find a few things, take their seats, vote with
 * Influence Points by temperament, and make their own 2550 decision. They never
 * hold anything up: every step they take is immediate once it is their turn.
 */

export const BOT_PREFIX = 'bot-';
export const isBot = (id: string) => id.startsWith(BOT_PREFIX);

/** How each delegate leans: the chance of taking the open, trusting option. */
const OPEN: Record<CharId, number> = { juno: 0.85, luna: 0.6, vera: 0.55, mimi: 0.5, nix: 0.25 };
/** How many discoveries each finds per era before taking a seat. */
const FINDS: Record<CharId, number> = { juno: 2, luna: 2, vera: 1, mimi: 3, nix: 2 };

/** The open option of each choice (the rest are the hard line). */
const OPEN_IDS = new Set(['accept', 'equal', 'cooperate', 'protect', 'negotiate', 'unite']);

function hash(...xs: (string | number)[]) {
  let h = 2166136261;
  for (const c of xs.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function pickOpen(s: GameState, p: Player, ids: string[], tag: string) {
  const open = ids.filter((x) => OPEN_IDS.has(x));
  const hard = ids.filter((x) => !OPEN_IDS.has(x));
  const r = hash(s.seed, p.id, tag);
  const pool = (r < OPEN[p.char] ? open : hard).length ? (r < OPEN[p.char] ? open : hard) : ids;
  return pool[Math.floor(hash(s.seed, p.id, tag, 'x') * pool.length)];
}

/** What one AI delegate does now (one step per call, or nothing). */
export function botStep(s: GameState, p: Player): Action | null {
  const ph = s.phase;
  if (s.ready.includes(p.id) && ph.kind !== 'council') return null;
  switch (ph.kind) {
    case 'intro':
    case 'verdict':
      return { type: 'ready' };
    case 'explore': {
      const found = p.done.filter((d) => INTERACTIONS[d]?.v.includes(variantOf(s))).length;
      if (found < FINDS[p.char]) {
        const ids = Object.keys(INTERACTIONS).filter((id) => {
          const it = INTERACTIONS[id];
          return it.pp > 0 && !it.unique && (!it.gift || it.gift === p.char) && interactionProblem(s, p, id) === null;
        });
        if (ids.length) {
          // Walk somewhere first, so they are seen about the ship.
          const room: RoomId = RING[Math.floor(hash(s.seed, p.id, found, ph.era) * RING.length)];
          if (p.room !== room) return { type: 'room', room };
          return { type: 'interact', id: ids[Math.floor(hash(s.seed, p.id, 'i', found, ph.era) * ids.length)] };
        }
      }
      return { type: 'ready', on: true };
    }
    case 'council': {
      if (s.secret.votes[p.id]) return null;
      const def = councilFor(s, ph.era);
      const option = pickOpen(s, p, def.options.map((o) => o.id), `c${ph.era}`);
      const share = 0.4 + hash(s.seed, p.id, 'pts', ph.era) * 0.6;
      // The last council is the last chance to spend: everything goes in.
      const points = ph.era === 2 ? p.pp : Math.min(p.pp, Math.max(1, Math.round(p.pp * share)));
      return { type: 'vote', option, points };
    }
    case 'final': {
      if (s.secret.finals[p.id]) return null;
      return { type: 'final', choice: pickOpen(s, p, finalFor(s).options.map((o) => o.id), 'final') };
    }
  }
  return null;
}

/** An answer to a secret alliance offer from the human. */
export function botAnswers(s: GameState, p: Player, from: string): 'accept' | 'decline' {
  return hash(s.seed, p.id, from, s.players.length) < 0.4 + OPEN[p.char] * 0.5 ? 'accept' : 'decline';
}

/** A line an AI delegate says aloud at the council table. */
export function botSays(s: GameState, p: Player, option: string): string {
  const e = s.phase.kind === 'council' ? s.phase.era : 1;
  const label = councilFor(s, e).options.find((o) => o.id === option)?.label.toLowerCase() ?? option;
  const lines: Record<CharId, string[]> = {
    juno: [`I think we should ${label}. They're scared too, you know.`, `My heart says ${label}. I'm going with my heart.`],
    mimi: [`I ran the numbers. ${label[0].toUpperCase() + label.slice(1)} is the better bet.`, `Logically? ${label}. I'll explain if anyone asks.`],
    nix: [`${label[0].toUpperCase() + label.slice(1)}. Don't ask me why. Okay, ask me why.`, `I'm voting to ${label}. Probably.`],
    vera: [`I've seen where this goes. ${label[0].toUpperCase() + label.slice(1)}.`, `The echoes say: ${label}. I hope they're wrong about the rest.`],
    luna: [`Darlings, we ${label}. Trust me on this one.`, `${label[0].toUpperCase() + label.slice(1)}, and we do it with style.`],
  };
  const l = lines[p.char];
  return l[Math.floor(hash(s.seed, p.id, 'say', e) * l.length)];
}

export const botName = (c: CharId) => CHARACTERS[c].name;
