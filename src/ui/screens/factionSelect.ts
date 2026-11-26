import { FACTIONS, FACTION_IDS } from '../../core';
import { seededRandom } from '../../core/rng';
import { createPixelCanvas, planet, renderNebula } from '../../render/pixel';
import { drawPortrait } from '../../render/portrait';
import type { App, Screen } from '../app';
import { h } from '../dom';
import { LOCATIONS } from '../../core/data/locations';

export function factionSelectScreen(app: App): Screen {
  const bg = renderNebula(384, 216, 77);
  bg.classList.add('bg-canvas');
  const cards = FACTION_IDS.map((id) => {
    const f = FACTIONS[id];
    const home = LOCATIONS.find((l) => l.id === f.homeLocationId)!;
    const { canvas: world, ctx } = createPixelCanvas(40, 40);
    planet(ctx, 20, 20, 16, home.palette, { bands: home.kind === 'planet', seed: 4 });
    const seed = [...id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
    const portrait = drawPortrait(Math.floor(seededRandom(seed)() * 1e9), 'leader', f.color, 1);
    return h('button', { class: 'faction-card panel', style: `--fc:${f.color}`, onClick: () => app.startNewGame(id) },
      h('div', { class: 'faction-art' }, world, portrait),
      h('h3', { style: `color:${f.color}` }, f.name),
      h('div', { class: 'faction-tag' }, f.tagline),
      h('p', null, f.description),
      h('div', { class: 'faction-stats' },
        h('span', null, `Credits ${f.credits}`), h('span', null, `Fleet ${f.military}`), h('span', null, `Home: ${home.name}`)),
    );
  });
  const el = h('div', { class: 'screen select-screen' },
    bg,
    h('div', { class: 'select-inner' },
      h('h1', { class: 'screen-title' }, 'Choose Your Faction'),
      h('p', { class: 'muted center' }, 'Every faction plays the same rules from a different starting position.'),
      h('div', { class: 'faction-grid' }, cards),
      h('button', { class: 'btn', onClick: () => app.toTitle() }, 'Back'),
    ),
  );
  return { el };
}
