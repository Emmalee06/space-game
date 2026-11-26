import {
  CLAUSES, DECISIONS, advisor, narrator, rivals, treatyAcceptance,
  type ActionResult, type ChainStep, type ClauseId, type FactionId, type GameState, type NewsItem,
} from '../../core';
import { drawPortrait } from '../../render/portrait';
import { councilScene } from '../../render/scenes';
import { bar, h } from '../dom';
import { openModal } from '../modal';

const STAGE_ICON: Record<string, string> = {
  'Immediate result': '1',
  'Unexpected consequence': '2',
  'Political reaction': '3',
  'Internal reaction': '4',
  'Long-term consequence': '5',
};

export function stepList(steps: ChainStep[], pending: { stage: string; delay: number }[] = []) {
  return h('ol', { class: 'chain' },
    steps.map((st) => h('li', { class: 'chain-step' },
      h('span', { class: 'chain-num' }, STAGE_ICON[st.stage] ?? '•'),
      h('div', null, h('div', { class: 'chain-stage' }, st.stage), h('div', null, st.text)))),
    pending.map((p) => h('li', { class: 'chain-step pending' },
      h('span', { class: 'chain-num' }, '?'),
      h('div', null, h('div', { class: 'chain-stage' }, p.stage), h('div', { class: 'muted' }, `Unfolds in ${p.delay} year${p.delay > 1 ? 's' : ''}…`)))),
  );
}

export function showActionResult(r: ActionResult, onClose?: () => void) {
  openModal({ title: r.title, tag: 'CONSEQUENCE REPORT', body: stepList(r.immediate, r.pending), onClose });
}

export function showYearReport(s: GameState, items: NewsItem[], onClose: () => void) {
  const important = items.filter((n) => n.tone !== 'neutral' || n.major);
  openModal({
    title: `Year ${s.year}`,
    tag: 'INTELLIGENCE BRIEFING',
    wide: true,
    onClose,
    body: important.length
      ? h('ul', { class: 'news-list' }, important.map((n) => h('li', { class: `news tone-${n.tone}` }, n.headline, n.body ? h('div', { class: 'tiny muted' }, n.body) : null)))
      : h('p', { class: 'muted' }, 'A quiet year. Suspiciously quiet.'),
  });
}

export function showDecision(s: GameState, decisionId: string, onChoose: (choiceIndex: number) => void) {
  const pending = s.pendingDecisions.find((d) => d.id === decisionId)!;
  const ev = DECISIONS[pending.eventId];
  const speaker = ev.speakerId ? s.characters[ev.speakerId(s, pending.context)] : null;
  let portrait: HTMLCanvasElement | null = null;
  if (speaker) {
    portrait = drawPortrait(speaker.portraitSeed, speaker.role, s.factions[speaker.factionId].color, 1);
    portrait.classList.add('portrait', 'large');
  }
  openModal({
    title: ev.title,
    tag: 'CRISIS',
    wide: true,
    body: h('div', { class: 'decision' },
      portrait ? h('div', { class: 'decision-speaker' }, portrait, h('div', { class: 'tiny' }, speaker!.name), h('div', { class: 'tiny muted' }, speaker!.title)) : null,
      h('p', { class: 'big' }, ev.body(s, pending.context))),
    buttons: ev.choices.map((c, i) => ({ label: c.label, hint: c.hint, onClick: () => onChoose(i) })),
  });
}

export function showTreatyBuilder(s: GameState, target: FactionId, onPropose: (scope: string | null, clauses: ClauseId[]) => void) {
  const chosen = new Set<ClauseId>(['non_aggression']);
  let scope: string | null = null;
  const forecast = h('div', { class: 'forecast' });
  const update = () => {
    const r = treatyAcceptance(s, target, scope, [...chosen]);
    const pct = Math.max(0, Math.min(100, ((r.score + 30) / 60) * 100));
    forecast.replaceChildren(
      h('div', { class: 'row-between tiny' }, h('span', null, 'Their likely response'), h('span', null, r.accepted ? 'Likely to sign' : 'Likely to refuse')),
      bar(pct, 100, r.accepted ? '#9dff7a' : '#ff4a6b'),
      h('div', { class: 'tiny muted' }, r.reasons.join(' ')),
    );
  };
  const select = h('select', { class: 'select', onChange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; scope = v || null; update(); } },
    h('option', { value: '' }, 'The whole System'),
    Object.values(s.locations).filter((l) => l.habitability !== 'ruined').map((l) => h('option', { value: l.id }, l.name)));
  const clauseList = (Object.keys(CLAUSES) as ClauseId[]).map((id) => {
    const input = h('input', { type: 'checkbox', checked: chosen.has(id) }) as HTMLInputElement;
    input.addEventListener('change', () => { input.checked ? chosen.add(id) : chosen.delete(id); update(); });
    return h('label', { class: 'clause' }, input, h('span', null, CLAUSES[id].text));
  });
  update();
  openModal({
    title: `Treaty with ${s.factions[target].name}`,
    tag: 'NEGOTIATION',
    wide: true,
    body: h('div', null,
      h('label', { class: 'tiny' }, 'Territory covered: ', select),
      h('h4', null, 'Clauses'),
      h('div', { class: 'clauses-pick' }, clauseList),
      forecast),
    buttons: [
      { label: 'Propose', primary: true, onClick: () => chosen.size && onPropose(scope, [...chosen]) },
      { label: 'Cancel' },
    ],
  });
}

export function showCharacter(s: GameState, id: string) {
  const c = s.characters[id];
  const portrait = drawPortrait(c.portraitSeed, c.role, s.factions[c.factionId].color, 1);
  portrait.classList.add('portrait', 'large');
  const own = c.factionId === s.playerFactionId;
  openModal({
    title: c.name,
    tag: `${s.factions[c.factionId].short.toUpperCase()} · ${c.title.toUpperCase()}`,
    wide: true,
    body: h('div', { class: 'character-detail' },
      h('div', null, portrait),
      h('div', { class: 'grow' },
        h('div', { class: 'quote' }, narrator.characterLine(s, c)),
        h('div', { class: 'row-between tiny' }, h('span', null, 'Opinion of you'), h('span', null, Math.round(c.opinion))),
        bar(c.opinion, 100, c.opinion >= 0 ? '#9dff7a' : '#ff4a6b', { signed: true }),
        h('div', { class: 'traits tiny muted' },
          `Loyalty ${pct(c.traits.loyalty)} · Ambition ${pct(c.traits.ambition)} · Hawkishness ${pct(c.traits.hawkishness)}`),
        own && c.plot >= 40 ? h('div', { class: 'callout' }, 'Something about them feels… rehearsed.') : null,
        h('h4', null, 'They remember'),
        c.memories.length
          ? h('ul', { class: 'memories' }, [...c.memories].reverse().slice(0, 8).map((m) => h('li', { class: m.weight >= 0 ? 'good' : 'bad' }, `Year ${2186 + m.turn}: ${m.text || m.kind.replace('_', ' ')}`)))
          : h('p', { class: 'tiny muted' }, 'Nothing yet. Every decision you make will be remembered.'),
      )),
  });
}
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function showCouncil(s: GameState, openCharacter: (id: string) => void) {
  const roles = ['commander', 'tribune', 'executive', 'scientist', 'spymaster', 'governor'] as const;
  const advisors = roles.map((r) => advisor(s, r));
  const scene = councilScene(advisors, s.factions[s.playerFactionId].color);
  openModal({
    title: 'The Council Chamber',
    tag: `${s.factions[s.playerFactionId].name.toUpperCase()} · YEAR ${s.year}`,
    wide: true,
    onClose: scene.stop,
    body: h('div', null,
      h('div', { class: 'scene-frame small' }, scene.canvas),
      h('div', { class: 'advisor-grid' }, advisors.map((a) => {
        const p = drawPortrait(a.portraitSeed, a.role, s.factions[a.factionId].color, 1);
        p.classList.add('portrait');
        return h('button', { class: 'character-card', onClick: () => openCharacter(a.id) },
          p,
          h('div', { class: 'grow' },
            h('div', { class: 'char-name' }, a.name),
            h('div', { class: 'tiny muted' }, a.title),
            bar(a.opinion, 100, a.opinion >= 0 ? '#9dff7a' : '#ff4a6b', { signed: true }),
            h('div', { class: 'quote tiny' }, narrator.characterLine(s, a))));
      })),
      h('p', { class: 'tiny muted' }, `Rival leaders: ${rivals(s).map((f) => s.characters[`${f}_leader`].name).join(', ')}. You can't see who is plotting. Intelligence sweeps can.`),
    ),
  });
}

export function showChronicle(s: GameState) {
  const major = s.news.filter((n) => n.major);
  openModal({
    title: 'The Chronicle',
    tag: 'A HISTORY THAT WRITES ITSELF',
    wide: true,
    body: h('ul', { class: 'chronicle' }, [...major].reverse().map((n) => h('li', { class: `tone-${n.tone}` }, h('span', { class: 'year' }, n.year), ' ', n.headline))),
  });
}
