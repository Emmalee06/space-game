import { endTurn, performAction, resolveDecision, saveGame, type ActionContext, type FactionId } from '../../core';
import { SolarMap } from '../../render/solarMap';
import type { App, Screen } from '../app';
import { bar, h } from '../dom';
import { openModal } from '../modal';
import {
  showActionResult, showCharacter, showChronicle, showCouncil, showDecision, showTreatyBuilder, showYearReport, stepList,
} from '../panels/dialogs';
import { inspector } from '../panels/inspector';
import { sidebar } from '../panels/sidebar';
import type { GameCtl, Tab } from '../panels/types';
import { howToPlay } from './title';

/**
 * Main strategy screen. Layout: top bar / left sidebar / map + news / inspector.
 * Re-renders panels from GameState after every change (cheap at this scale);
 * the map canvas persists and redraws itself on its own loop.
 */
export function gameScreen(app: App): Screen {
  const s = () => app.state!;
  const map = new SolarMap(s);
  const top = h('header', { class: 'topbar panel' });
  const left = h('div', { class: 'left-col' });
  const right = h('div', { class: 'right-col' });
  const labels = h('div', { class: 'map-labels' });
  const news = h('div', { class: 'news-feed panel' });
  const mapFrame = h('div', { class: 'map-frame' }, map.canvas, labels);

  const ctl: GameCtl = {
    get s() { return s(); },
    ui: { tab: 'world', locationId: s().factions[s().playerFactionId].homeLocationId, factionId: null },
    act(id: string, ctx: ActionContext) {
      const r = performAction(s(), id, ctx);
      if (!r.ok) return;
      app.save();
      refresh();
      showActionResult(r, () => checkPending());
    },
    setTab(tab: Tab) { ctl.ui.tab = tab; refresh(); },
    selectLocation(id) { ctl.ui.locationId = id; ctl.ui.tab = 'world'; map.selected = id; refresh(); },
    selectFaction(id: FactionId) { ctl.ui.factionId = id; ctl.ui.tab = 'factions'; refresh(); },
    openTreatyBuilder(f) {
      showTreatyBuilder(s(), f, (scope, clauses) => ctl.act('propose_treaty', { factionId: f, locationId: scope ?? undefined, clauses }));
    },
    openCouncil() { showCouncil(s(), (id) => showCharacter(s(), id)); },
    openCharacter(id) { showCharacter(s(), id); },
  };
  map.selected = ctl.ui.locationId;

  map.canvas.addEventListener('click', (ev) => { const id = map.hitTest(ev); if (id) ctl.selectLocation(id); });
  map.canvas.addEventListener('mousemove', (ev) => {
    map.hover = map.hitTest(ev);
    map.canvas.style.cursor = map.hover ? 'pointer' : 'default';
  });

  function doEndTurn() {
    const st = s();
    if (st.pendingDecisions.length) return checkPending();
    const before = st.news.length;
    endTurn(st);
    app.save();
    if (st.gameOver) return app.toGameOver();
    refresh();
    showYearReport(st, st.news.slice(before), () => checkPending());
  }

  /** Crises block the turn until resolved. */
  function checkPending() {
    const st = s();
    if (st.gameOver) return app.toGameOver();
    const next = st.pendingDecisions[0];
    if (!next) return;
    showDecision(st, next.id, (choice) => {
      const steps = resolveDecision(st, next.id, choice);
      app.save();
      refresh();
      openModal({ title: 'Outcome', tag: 'CONSEQUENCE REPORT', body: stepList(steps), onClose: () => checkPending() });
    });
  }

  function topbar() {
    const st = s();
    const me = st.factions[st.playerFactionId];
    top.replaceChildren(
      h('div', { class: 'brand', style: `color:${me.color}` }, me.name.toUpperCase()),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'YEAR'), h('span', null, `${st.year}`), h('span', { class: 'tiny muted' }, ` (${st.turn}/${st.termLength})`)),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'CREDITS'), h('span', { class: me.credits < 0 ? 'red' : '' }, me.credits)),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'FLEET'), h('span', null, me.military)),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'ACTIONS'),
        h('span', { class: 'pips' }, Array.from({ length: st.maxActionPoints }, (_, i) => h('span', { class: `pip${i < st.actionPoints ? ' on' : ''}` })))),
      h('div', { class: 'stat tension', title: 'Global tension. At 100, someone launches.' },
        h('span', { class: 'label' }, 'TENSION'), bar(st.tension, 100, st.tension > 70 ? '#ff4a6b' : st.tension > 45 ? '#ffc94a' : '#5ef0ff'), h('span', { class: 'tiny' }, Math.round(st.tension))),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn small', onClick: () => ctl.openCouncil() }, 'Council'),
      h('button', { class: 'btn small', onClick: () => showChronicle(st) }, 'Chronicle'),
      h('button', { class: 'btn small', onClick: () => howToPlay() }, '?'),
      h('button', { class: 'btn small', onClick: () => { saveGame(st); app.toTitle(); } }, 'Menu'),
      h('button', { class: `btn primary end-turn${st.pendingDecisions.length ? ' blink' : ''}`, onClick: doEndTurn },
        st.pendingDecisions.length ? 'Resolve Crisis' : 'End Year ▶'),
    );
  }

  function mapLabels() {
    const st = s();
    labels.replaceChildren(...Object.values(st.locations).map((l) =>
      h('div', {
        class: `map-label${l.id === ctl.ui.locationId ? ' selected' : ''}${l.habitability === 'ruined' ? ' ruined' : ''}`,
        style: `left:${(l.x / 384) * 100}%;top:${((l.y + l.radius + 5) / 216) * 100}%`,
      }, l.name)));
  }

  function newsFeed() {
    const st = s();
    news.replaceChildren(
      h('div', { class: 'news-title' }, 'SYSTEM NEWS'),
      h('ul', { class: 'news-list' }, [...st.news].reverse().slice(0, 14).map((n) =>
        h('li', { class: `news tone-${n.tone}${n.turn === st.turn ? ' fresh' : ''}` }, h('span', { class: 'year' }, n.year), ' ', n.headline))),
    );
  }

  function refresh() {
    topbar();
    left.replaceChildren(sidebar(ctl));
    right.replaceChildren(inspector(ctl));
    mapLabels();
    newsFeed();
  }

  const el = h('div', { class: 'screen game-screen' },
    top,
    h('div', { class: 'game-body' }, left, h('main', { class: 'center-col' }, mapFrame, news), right),
  );
  refresh();
  // Resume a crisis if the save was made mid-decision.
  setTimeout(() => checkPending(), 0);
  return { el, destroy: () => map.destroy() };
}
