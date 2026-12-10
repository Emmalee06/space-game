import { interpret, type Choice, type Reading } from '../game/interpret';

/**
 * Reading a typed decision: the words go to the AI reader (/api/interpret,
 * Claude) when the game is deployed with an API key, and are read locally
 * (src/game/interpret.ts) otherwise, or when the local reading is already
 * certain, or when the AI is slow. Either way the result is only ever used by
 * the Council input: world chat never votes.
 */

let aiOff = false;

export interface Decision extends Reading { by: 'ai' | 'local' }

export async function readDecision(text: string, options: Choice[], key: string, question: string): Promise<Decision> {
  const local = interpret(text, options, key);
  if (local.sure || aiOff || typeof fetch !== 'function' || location.protocol === 'file:') return { ...local, by: 'local' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch('/api/interpret', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ question, text, options: options.map(({ id, label, blurb }) => ({ id, label, blurb })) }),
    });
    if (r.status === 404 || r.status === 503 || r.status === 405) { aiOff = true; return { ...local, by: 'local' }; }
    if (!r.ok) return { ...local, by: 'local' };
    const d = await r.json() as { option: string | null; clarify: string | null; stake: number | 'all' | null };
    const option = d.option && options.some((o) => o.id === d.option) ? d.option : null;
    return { option, sure: !!option, clarify: option ? null : d.clarify ?? local.clarify, stake: d.stake ?? local.stake, by: 'ai' };
  } catch {
    return { ...local, by: 'local' };
  } finally { clearTimeout(timer); }
}
