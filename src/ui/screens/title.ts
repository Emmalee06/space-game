import { hasSave } from '../../core';
import { titleScene } from '../../render/scenes';
import type { App, Screen } from '../app';
import { h } from '../dom';
import { openModal } from '../modal';

export function titleScreen(app: App): Screen {
  const scene = titleScene();
  const el = h('div', { class: 'screen title-screen' },
    h('div', { class: 'scene-frame' }, scene.canvas),
    h('div', { class: 'title-overlay' },
      h('h1', { class: 'logo' }, 'ELYSIUM'),
      h('div', { class: 'logo-sub' }, 'SPACE SOVEREIGNTY'),
      h('p', { class: 'tagline' }, 'Nobody owns space. Everyone wants control.'),
      h('div', { class: 'menu' },
        h('button', { class: 'btn primary', onClick: () => app.toFactionSelect() }, 'New Game'),
        hasSave() ? h('button', { class: 'btn', onClick: () => app.continueGame() }, 'Continue') : null,
        h('button', { class: 'btn', onClick: () => howToPlay() }, 'How to Play'),
      ),
      h('div', { class: 'version' }, 'v0.1 prototype'),
    ),
  );
  return { el, destroy: scene.stop };
}

export function howToPlay() {
  openModal({
    title: 'How to Play',
    wide: true,
    body: h('div', { class: 'prose' },
      h('p', null, 'You lead a space-faring faction for a 20-year term. Each turn is one year, and you get ', h('b', null, '3 action points'), '.'),
      h('ul', null,
        h('li', null, h('b', null, 'Power blocs: '), 'Military, Citizens, Corporations and Scientists each want something different. Let one stay below 20% for 3 years and you risk a coup.'),
        h('li', null, h('b', null, 'The Leadership Paradox: '), 'Too aggressive and the System unites against you. Too peaceful and you get exploited. Too erratic and nobody trusts you.'),
        h('li', null, h('b', null, 'Influence, not borders: '), 'Click a world on the map. The coloured ring shows who holds sway there.'),
        h('li', null, h('b', null, 'Consequences: '), 'Most actions set off a chain of effects, some of them years later.'),
        h('li', null, h('b', null, 'Treaties: '), 'Write your own clauses. Then find the loopholes, or watch others find them.'),
        h('li', null, h('b', null, 'People remember: '), 'Leaders and advisors keep a memory of what you did to them. Visit the Council to hear what they think.'),
        h('li', null, h('b', null, 'You don\'t fully control your government. '), 'Advisors plot, and commanders act alone. Run intelligence sweeps.'),
      ),
      h('p', { class: 'muted' }, 'There is no perfect balance. There is only a series of difficult decisions.'),
    ),
  });
}
