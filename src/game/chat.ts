/**
 * Chat moderation and scoring. Pure functions, run by the host.
 *
 *  - Profanity and harassment are masked and cost Influence Points.
 *  - Constructive messages (sharing clues, proposing, thanking, reasoning)
 *    can earn a small reward, rarely: at most once a minute, twice an era,
 *    and never for repeats or near-repeats. Volume earns nothing.
 *  - Rate limits stop flooding; repeated abuse mutes for a while.
 *
 * Persuasion (changing someone's vote) is scored in game.ts, not here: it
 * depends on what people actually did, not on what they typed.
 */

export const CHAT = {
  maxLen: 160,
  minGapMs: 1200,
  burst: 4,
  burstWindowMs: 8000,
  rewardGapMs: 60_000,
  rewardsPerEra: 2,
  penaltyGapMs: 15_000,
  muteAfter: 3,
  muteMs: 30_000,
};

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '+': 't', '8': 'b', '9': 'g' };

/** Lower-case, undo leetspeak, collapse repeated letters ("fuuuck" → "fuck"). */
export function normalizeWord(w: string): string {
  const lower = [...w.toLowerCase()].map((c) => LEET[c] ?? c).join('').replace(/[^a-z]/g, '');
  return lower.replace(/(.)\1+/g, '$1');
}

// Stems match the start of a word; exact words match whole words only (so
// "class", "Scunthorpe", "assess" and "cocktail" are fine).
const SWEAR_STEMS = ['fuck', 'fuk', 'fck', 'shit', 'bitch', 'bastard', 'cunt', 'motherf', 'whore', 'slut', 'wank', 'dickhead', 'asshole', 'arsehole', 'bollock', 'twat', 'retard', 'fag', 'nigg', 'pusy', 'pussy'];
const SWEAR_WORDS = ['ass', 'arse', 'dick', 'cock', 'piss', 'damn', 'crap', 'prick', 'tit', 'tits', 'wtf', 'stfu', 'af', 'bs', 'fu', 'sht', 'btch'];
const INSULT_WORDS = ['idiot', 'idiots', 'moron', 'morons', 'loser', 'losers', 'stupid', 'dumb', 'dumbass', 'trash', 'pathetic', 'worthless', 'ugly', 'noob', 'clown', 'freak', 'kys', 'scum'];
const HARASS_PHRASES = ['kill yourself', 'kill urself', 'go die', 'shut up', 'nobody likes you', 'i hate you', 'you suck', 'u suck', 'hope you die', 'get lost', 'you are worthless', 'ur worthless'];

export type Offense = 'none' | 'profanity' | 'harassment';

export interface Moderated { text: string; offense: Offense }

/** Mask bad words; report the worst offense. */
export function moderate(raw: string): Moderated {
  let offense: Offense = 'none';
  const text = raw.replace(/[^\s]+/g, (tok) => {
    const n = normalizeWord(tok);
    if (!n) return tok;
    const swear = SWEAR_STEMS.some((s) => n.startsWith(s) || n.includes(s) && s.length >= 5) || SWEAR_WORDS.includes(n);
    const insult = INSULT_WORDS.includes(n);
    if (insult) offense = 'harassment';
    else if (swear && offense === 'none') offense = 'profanity';
    return swear || insult ? tok[0] + '*'.repeat(Math.max(2, tok.length - 1)) : tok;
  });
  const flat = ' ' + raw.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ';
  let masked = text;
  for (const ph of HARASS_PHRASES) {
    if (flat.includes(' ' + ph + ' ')) {
      offense = 'harassment';
      masked = masked.replace(new RegExp(ph.split(' ').join('\\W+'), 'ig'), (m) => m[0] + '*'.repeat(m.length - 1));
    }
  }
  return { text: masked, offense };
}

const CONSTRUCTIVE = ['thank', 'thanks', 'please', 'agree', 'because', 'idea', 'suggest', 'what if', 'we should', "let's", 'lets', 'together', 'deal', 'promise', 'sorry', 'careful', 'found', 'clue', 'hint', 'password', 'key', 'vote', 'council', 'think', 'help', 'trust', 'alliance', 'ally', 'plan', 'why', 'how about', 'good point', 'fair', 'compromise'];
const LORE = ['zib', 'kettle', 'fluffy', 'motherboard', 'librarian', 'planet', 'barber', 'pip', 'vess', 'goose', 'sela', 'alien', 'charter', 'vent', 'archive', 'engine', 'vault', 'observatory', 'crawl', 'spark', 'comb', 'mirror', 'biscuit', 'lever'];

const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);

/** Similarity of two messages' word sets (0..1). */
export function similarity(a: string, b: string): number {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((w) => { if (B.has(w)) inter++; });
  return inter / (A.size + B.size - inter);
}

/** Does this message look like a real contribution (not volume)? */
export function isConstructive(text: string): boolean {
  const ws = words(text);
  if (ws.length < 4 || text.length < 16) return false;
  if (new Set(ws).size < Math.ceil(ws.length * 0.6)) return false; // "go go go go go"
  const letters = text.replace(/[^a-z]/gi, '');
  if (letters.length && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) return false; // shouting
  const lower = ' ' + ws.join(' ') + ' ';
  return CONSTRUCTIVE.some((k) => lower.includes(' ' + k)) || LORE.some((k) => lower.includes(' ' + k));
}
