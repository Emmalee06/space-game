/**
 * Reading a typed decision. At the Council (and at the last decision of 2550)
 * delegates type what they want in their own words; this matches the words to
 * one of the options, or says why it can't. It runs everywhere, offline too,
 * and is the fallback for the AI reading in /api/interpret (see ui/decide.ts).
 *
 * The reading is deliberately cautious: a vote is final, so anything
 * ambiguous ("accept or reject?", "I don't know") asks the delegate to say it
 * again rather than guessing.
 */

export interface Choice { id: string; label: string; blurb?: string }

export interface Reading {
  /** The option meant, or null when it isn't clear. */
  option: string | null;
  /** True when the words point one way only (no negation tricks, no rival option). */
  sure: boolean;
  /** What to ask the delegate when it isn't clear. */
  clarify: string | null;
  /** Influence Points mentioned ("all in", "3 points"), if any. */
  stake: number | 'all' | null;
}

/** Cue phrases per decision. `*` ends a prefix ("welcom*" = welcome, welcoming…). Keys: `<decision>:<option>`. */
export const CUES: Record<string, string[]> = {
  // 2240 · the first council
  'C1:accept': ['accept*', 'welcom*', 'let* them in', 'let* them stay', 'let* them live', 'let* them land', 'let* them come', 'let* them dock', 'take them in', 'allow*', 'admit*', 'embrac*', 'shelter*', 'refuge*', 'asylum', 'sanctuary', 'help them', 'save them', 'open*', 'invit*', 'host them', 'yes', 'yeah', 'yep', 'sure', 'trust*', 'give them a home', 'kind*', 'compassion*', 'merc*', 'friend*', 'coexist*', 'live among us', 'live with us', 'together', 'airlock*', 'come in'],
  'C1:reject': ['no', 'reject*', 'refus*', 'deny', 'denied', 'turn them away', 'turn away', 'send them away', 'send them back', 'send them home', 'go away', 'away', 'block*', 'ban', 'close*', 'shut*', 'keep them out', 'keep out', 'border*', 'expel*', 'kick them out', 'deport*', 'alone', 'defen*', 'fight*', 'attack*', 'risk*', 'danger*', 'threat*', 'invad*', 'invasion', 'nope', 'no way', 'declin*', 'dismiss*', 'repel*', 'forbid*', 'wall*', 'humanity first', 'humans first', 'ourselves', 'not welcome', 'leave'],
  // 2250 · rights or control
  'A:equal': ['equal*', 'same rights', 'rights', 'citizen*', 'vote', 'votes', 'voting', 'one law', 'one people', 'fair*', 'freedom', 'free', 'integrat*', 'inclus*', 'include them', 'respect*', 'dignit*', 'democra*', 'same as us', 'as equals', 'liberty', 'justice'],
  'A:control': ['control*', 'contain*', 'restrict*', 'limit*', 'under human', 'humans decide', 'human rules', 'our rules', 'govern*', 'watch them', 'monitor*', 'regist*', 'curfew*', 'in line', 'keep them under', 'supervis*', 'surveil*', 'rule them', 'dominat*', 'in charge', 'segregat*', 'separat*', 'police*', 'guests', 'leash', 'track*', 'regulat*', 'safety'],
  // 2250 · the space race
  'B:cooperate': ['cooperat*', 'co operat*', 'coop*', 'share*', 'sharing', 'divid*', 'split*', 'together', 'border*', 'treaty', 'treaties', 'collaborat*', 'work together', 'partner*', 'peace*', 'alliance', 'ally', 'allies', 'fair share', 'negotiat*', 'deal', 'agree*', 'compromis*', 'team*', 'territor*'],
  'B:compete': ['compet*', 'dominan*', 'dominat*', 'race', 'racing', 'win', 'winner', 'winning', 'strongest', 'best worlds', 'take it all', 'take everything', 'conquer*', 'claim*', 'grab*', 'fight*', 'rival*', 'expand*', 'first', 'fittest', 'outrun*', 'outpac*', 'beat them', 'ours', 'free market', 'every faction for itself'],
  // 2550 finals
  'A1:punish': ['punish*', 'justice', 'trial*', 'try them', 'prosecut*', 'jail*', 'prison*', 'lock them up', 'sentenc*', 'accountab*', 'consequenc*', 'arrest*', 'hunt*', 'reveng*', 'aveng*', 'pay for', 'make them pay', 'retribut*', 'execut*', 'guilty', 'the law', 'court*'],
  'A1:protect': ['protect*', 'peace*', 'pardon*', 'forgiv*', 'merc*', 'calm*', 'quiet*', 'heal*', 'reconcil*', 'let it go', 'move on', 'amnesty', 'stabil*', 'unity', 'unite', 'fragile', 'de escalat*', 'cool down', 'keep the cities calm'],
  'A2:resist': ['resist*', 'fight*', 'rebel*', 'tunnel*', 'revolt*', 'uprising', 'sabotag*', 'liberat*', 'take back', 'overthrow*', 'war', 'never surrender', 'free earth', 'freedom', 'freedom fighter*'],
  'A2:negotiate': ['negotiat*', 'talk*', 'bargain*', 'diplomac*', 'diplomat*', 'deal', 'compromis*', 'treaty', 'discuss*', 'dialogue', 'terms', 'mediat*', 'parley', 'reason with', 'middle ground', 'government'],
  'A2:cooperate': ['cooperat*', 'co operat*', 'compl*', 'obey*', 'submit*', 'head down', 'go along', 'collaborat*', 'work with them', 'family', 'survive', 'surviv*', 'safe*', 'surrender*', 'give in', 'occupation', 'stay quiet', 'keep quiet'],
  'B1:unite': ['unit*', 'together', 'alliance', 'ally', 'allies', 'coalition', 'stand together', 'band together', 'join forces', 'stop them', 'stop it', 'oppos*', 'resist*', 'fight*', 'defend*', 'against'],
  'B1:allow': ['allow*', 'let them', 'let it', 'avoid war', 'avoid a war', 'peace*', 'wait*', 'ignor*', 'leave them', 'stay out', 'neutral*', 'appeas*', 'do nothing', 'nothing', 'let it happen', 'stop on its own', 'tolerat*', 'expan*'],
  'B2:negotiate': ['negotiat*', 'talk*', 'terms', 'offer*', 'channel', 'deal', 'diplomac*', 'peace*', 'bargain*', 'compromis*', 'mediat*', 'listen*', 'dialogue', 'amnesty', 'hear them'],
  'B2:destroy': ['destroy*', 'crush*', 'strike*', 'attack*', 'end it', 'eliminat*', 'wipe*', 'annihilat*', 'bomb*', 'kill*', 'obliterat*', 'fight*', 'force', 'war', 'first strike', 'stamp out', 'extermina*', 'tonight'],
};

/** Words that turn a cue around when they come just before it ("no" only right before). */
const NEGATORS = new Set(['not', 'never', 'nor', 'without', 'against', 'stop', 'instead']);
const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'with', 'for', 'in', 'on', 'it', 'its', 'them', 'they', 'we', 'i', 'us', 'our', 'is', 'be', 'let', 'should', 'all', 'one', 'who', 'what', 'into', 'under', 'from', 'this', 'that']);
const NUM: Record<string, number> = { zero: 0, none: 0, nothing: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const ORD: Record<string, number> = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3 };

/** Lower case, contractions spelled out, punctuation gone. */
export function normalize(text: string): string {
  return text.toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\bcan't\b|\bcannot\b/g, 'can not').replace(/\bwon't\b/g, 'will not').replace(/\bshan't\b/g, 'shall not')
    .replace(/n't\b/g, ' not').replace(/\bdont\b/g, 'do not').replace(/\bdoesnt\b/g, 'does not').replace(/\bshouldnt\b/g, 'should not')
    .replace(/'s\b/g, '').replace(/'(re|ve|ll|d|m)\b/g, '')
    .replace(/[^a-z0-9#\s-]/g, ' ').replace(/-/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const wordMatch = (cue: string, w: string) => (cue.endsWith('*') ? w.startsWith(cue.slice(0, -1)) : w === cue);

/** Every place a cue phrase occurs in the words: start index and length. */
function find(cue: string, words: string[]): { at: number; len: number }[] {
  const parts = cue.split(' ');
  const out: { at: number; len: number }[] = [];
  for (let i = 0; i + parts.length <= words.length; i++) if (parts.every((p, k) => wordMatch(p, words[i + k]))) out.push({ at: i, len: parts.length });
  return out;
}

/** "all in", "3 points", "spend two"… Points are only read when the words say they are points. */
export function readStake(words: string[]): number | 'all' | null {
  const s = words.join(' ');
  if (/\b(all in|all of (my|them|it)|everything|every point|all (my )?(points|influence|ip))\b/.test(s)) return 'all';
  for (let i = 0; i < words.length; i++) {
    const n = /^\d+$/.test(words[i]) ? Number(words[i]) : NUM[words[i]];
    if (n === undefined) continue;
    const next = words[i + 1] ?? '', prev = words[i - 1] ?? '';
    if (/^(points?|pts?|ip|influence)$/.test(next) || /^(spend|stake|bet|commit|put|use|using|with|wager)$/.test(prev)) return n;
  }
  if (/\b(no points|zero points|nothing)\b/.test(s) && /\b(spend|stake|commit|bet|points)\b/.test(s)) return 0;
  return null;
}

/**
 * Read typed words as one of the options. `key` names the decision (C1, A, B,
 * A1, A2, B1, B2) for its vocabulary; the options' own labels always count too.
 */
export function interpret(text: string, options: Choice[], key: string): Reading {
  const raw = normalize(text);
  const words = raw ? raw.split(' ') : [];
  const stake = readStake(words);
  const names = options.map((o) => o.label.toLowerCase()).join(' or ');
  const ask = (why: string): Reading => ({ option: null, sure: false, clarify: why, stake });
  if (!words.length) return ask('Type what you want the Council to do.');

  // "1", "option 2", "#3", "the second one"
  const num = raw.match(/^(?:option |choice |number |#)?([1-4])$/);
  const ord = raw.match(/^(?:the )?(first|second|third|fourth|1st|2nd|3rd|4th)(?: one| option| choice)?$/);
  const byNumber = num ? Number(num[1]) - 1 : ord ? ORD[ord[1]] : -1;
  if (byNumber >= 0 && byNumber < options.length) return { option: options[byNumber].id, sure: true, clarify: null, stake };

  const score: Record<string, number> = {};
  const against: Record<string, number> = {};
  let negated = false;
  for (const o of options) { score[o.id] = 0; against[o.id] = 0; }
  const hit = (o: Choice, at: number, w: number) => {
    // a negation just before the cue ("do not accept", "never turn them away", "no shelter") counts against it
    const neg = words[at - 1] === 'no' || words.slice(Math.max(0, at - 3), at).some((x) => NEGATORS.has(x));
    if (neg) { against[o.id] += w; negated = true; } else score[o.id] += w;
  };
  for (const o of options) {
    const used = new Set<number>();
    const cues = [...(CUES[`${key}:${o.id}`] ?? [])].sort((a, b) => b.split(' ').length - a.split(' ').length);
    for (const cue of cues) {
      for (const m of find(cue, words)) {
        if ([...Array(m.len).keys()].some((k) => used.has(m.at + k))) continue; // a longer phrase already took these words
        for (let k = 0; k < m.len; k++) used.add(m.at + k);
        hit(o, m.at, 1 + (m.len - 1) * 0.6);
      }
    }
    // the option's own words ("ACCEPT THE ALIENS", "Close the border")
    const own = new Set(o.label.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !STOP.has(w) && !['aliens', 'alien', 'human', 'humans', 'their', 'them'].includes(w)));
    words.forEach((w, i) => { if (!used.has(i) && own.has(w)) hit(o, i, 0.7); });
  }
  // With two options, "not X" is a vote for the other one.
  if (options.length === 2) {
    const [a, b] = options;
    const sa = score[a.id] + against[b.id], sb = score[b.id] + against[a.id];
    score[a.id] = sa; score[b.id] = sb;
  } else for (const o of options) score[o.id] -= against[o.id];

  const ranked = [...options].sort((p, q) => score[q.id] - score[p.id]);
  const best = ranked[0], second = ranked[1];
  const top = score[best.id], next = second ? score[second.id] : 0;
  if (top <= 0) {
    if (/\b(idk|dunno|not sure|unsure|don t know|do not know|maybe|whatever|either|both|neither)\b/.test(raw)) return ask(`The Council needs one answer: ${names}?`);
    return ask(`I couldn't tell which you mean. Try something like "${options[0].label.toLowerCase()}".`);
  }
  if (/\b(or|either|both|neither)\b/.test(raw) && next > 0) return ask(`Sounds like you're torn. Which one: ${names}?`);
  if (top - next < 0.6) return ask(`That could go either way. Which one: ${best.label.toLowerCase()} or ${second.label.toLowerCase()}?`);
  const sure = next === 0 && !negated && !/\?\s*$/.test(text.trim());
  return { option: best.id, sure, clarify: null, stake };
}
