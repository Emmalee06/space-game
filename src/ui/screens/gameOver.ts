import type { App, Screen } from '../app';
import { h } from '../dom';
import { renderNebula } from '../../render/pixel';

export function gameOverScreen(app: App): Screen {
  const s = app.state!;
  const g = s.gameOver!;
  const bg = renderNebula(384, 216, s.seed, g.kind === 'coup' ? ['#2a0a1a', '#4a0f2a', '#7a1a3a'] : undefined);
  bg.classList.add('bg-canvas');
  const chronicle = s.news.filter((n) => n.major).slice(-12);
  const el = h('div', { class: 'screen gameover-screen' },
    bg,
    h('div', { class: 'gameover panel' },
      h('div', { class: 'modal-tag' }, g.kind === 'coup' ? `YEAR ${g.year}: YOUR GOVERNMENT HAS FALLEN` : `YEAR ${g.year}: TERM COMPLETE`),
      h('h1', { class: `screen-title ${g.kind === 'coup' ? 'red' : ''}` }, g.title),
      h('p', { class: 'big' }, g.summary),
      h('h3', null, 'The Chronicle'),
      h('ul', { class: 'chronicle' }, chronicle.map((n) => h('li', null, h('span', { class: 'year' }, n.year), ' ', n.headline))),
      h('div', { class: 'menu row' },
        h('button', { class: 'btn primary', onClick: () => app.toFactionSelect() }, 'Play Again'),
        h('button', { class: 'btn', onClick: () => app.toTitle() }, 'Title'),
      ),
    ),
  );
  return { el };
}
