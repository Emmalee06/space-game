import { BLOC_IDS, BLOC_INFO, leadershipStyle, rivals, STYLE_INFO, totalInfluence } from '../../core';
import { bar, h, relationColor, relationLabel } from '../dom';
import type { GameCtl } from './types';

/** Left column: the internal power struggle and how the System sees you. */
export function sidebar(ctl: GameCtl): HTMLElement {
  const s = ctl.s;
  const lead = leadershipStyle(s);
  return h('aside', { class: 'sidebar' },
    h('section', { class: 'panel' },
      h('h3', null, 'Power Blocs'),
      BLOC_IDS.map((b) => {
        const info = BLOC_INFO[b];
        const v = s.blocs[b];
        const danger = v < 20;
        return h('div', { class: `bloc${danger ? ' danger' : ''}`, title: `${info.demand}. ${info.threat}` },
          h('div', { class: 'row-between' },
            h('span', null, info.name),
            h('span', { class: 'num' }, `${v}%`, s.coupPressure[b] > 0 ? h('span', { class: 'warn blink' }, ` ⚠${s.coupPressure[b]}`) : null)),
          bar(v, 100, danger ? '#ff4a6b' : info.color),
          h('div', { class: 'tiny muted' }, info.demand),
        );
      }),
      h('div', { class: 'tiny muted' }, 'Below 20% for 3 years risks a coup.'),
    ),
    h('section', { class: 'panel' },
      h('h3', null, 'Leadership'),
      h('div', { class: `style-badge style-${lead.style.toLowerCase()}` }, lead.style),
      h('p', { class: 'tiny' }, STYLE_INFO[lead.style]),
      h('div', { class: 'row-between tiny' }, h('span', null, 'Aggression'), h('span', null, lead.aggression.toFixed(1))),
      bar(Math.max(0, lead.aggression), 6, '#ff6b4a'),
      h('div', { class: 'row-between tiny' }, h('span', null, 'Unpredictability'), h('span', null, Math.round(lead.unpredictability))),
      bar(lead.unpredictability, 100, '#ff5ec4'),
    ),
    h('section', { class: 'panel' },
      h('h3', null, 'The System'),
      rivals(s).map((f) => {
        const fac = s.factions[f];
        const rel = s.relations[f][s.playerFactionId];
        return h('button', { class: 'faction-row', onClick: () => ctl.selectFaction(f) },
          h('span', { class: 'swatch', style: `background:${fac.color}` }),
          h('span', { class: 'grow' }, fac.short),
          h('span', { class: 'tiny', style: `color:${relationColor(rel)}` }, `${relationLabel(rel)} ${rel > 0 ? '+' : ''}${Math.round(rel)}`),
        );
      }),
      h('div', { class: 'row-between tiny muted' }, h('span', null, 'Your influence'), h('span', null, totalInfluence(s, s.playerFactionId))),
    ),
  );
}
