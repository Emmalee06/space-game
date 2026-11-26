import {
  ACTIONS, CLAUSES, FACTION_IDS, allianceMembersWith, canPerform, dominantFaction, leaderOf, narrator, rivals,
  type ActionContext, type ActionDef, type ActionTarget,
} from '../../core';
import { drawPortrait } from '../../render/portrait';
import { bar, h, relationColor, relationLabel } from '../dom';
import type { GameCtl, Tab } from './types';

/** Right column: tabs for World / Factions / Domestic / Treaties, each with its actions. */
export function inspector(ctl: GameCtl): HTMLElement {
  const tabs: [Tab, string][] = [['world', 'World'], ['factions', 'Factions'], ['domestic', 'Domestic'], ['treaties', 'Treaties']];
  const body =
    ctl.ui.tab === 'world' ? worldTab(ctl)
    : ctl.ui.tab === 'factions' ? factionsTab(ctl)
    : ctl.ui.tab === 'domestic' ? domesticTab(ctl)
    : treatiesTab(ctl);
  return h('aside', { class: 'inspector panel' },
    h('nav', { class: 'tabs' }, tabs.map(([id, label]) =>
      h('button', { class: `tab${ctl.ui.tab === id ? ' active' : ''}`, onClick: () => ctl.setTab(id) }, label))),
    h('div', { class: 'tab-body' }, body),
  );
}

export function actionButton(ctl: GameCtl, a: ActionDef, ctx: ActionContext) {
  const reason = canPerform(ctl.s, a.id, ctx);
  const aggro = a.aggression >= 4 ? 'aggro-high' : a.aggression > 0 ? 'aggro-mid' : a.aggression < 0 ? 'aggro-low' : '';
  return h('button', {
    class: `action ${aggro}`,
    disabled: !!reason,
    title: reason ?? a.description,
    onClick: () => ctl.act(a.id, ctx),
  },
    h('div', { class: 'row-between' },
      h('span', { class: 'action-name' }, a.name),
      h('span', { class: 'action-cost' }, `${'◆'.repeat(a.ap)}${a.credits ? ` ${a.credits}cr` : ''}`)),
    h('div', { class: 'tiny muted' }, reason && reason !== 'Not enough action points.' ? `✕ ${reason}` : a.description),
  );
}

const actionsFor = (t: ActionTarget) => ACTIONS.filter((a) => a.target === t);

function worldTab(ctl: GameCtl) {
  const s = ctl.s;
  const id = ctl.ui.locationId;
  if (!id) return h('p', { class: 'muted' }, 'Select a world on the map.');
  const loc = s.locations[id];
  const dom = dominantFaction(loc);
  const treaties = s.treaties.filter((t) => t.active && t.scope === id);
  return h('div', null,
    h('h2', { class: 'loc-name' }, loc.name),
    h('div', { class: 'tiny muted' },
      `${loc.kind.toUpperCase()} · pop ${loc.population.toLocaleString()}M · `,
      h('span', { class: `hab-${loc.habitability}` }, loc.habitability.toUpperCase())),
    h('p', { class: 'small' }, loc.description),
    h('h4', null, 'Influence', dom ? h('span', { class: 'tiny', style: `color:${s.factions[dom].color}` }, ` (${s.factions[dom].short} leads)`) : h('span', { class: 'tiny muted' }, ' (contested)')),
    FACTION_IDS.filter((f) => loc.influence[f] > 0).sort((a, b) => loc.influence[b] - loc.influence[a]).map((f) =>
      h('div', { class: 'inf-row' },
        h('span', { class: 'inf-name', style: `color:${s.factions[f].color}` }, s.factions[f].short, f === s.playerFactionId ? ' (you)' : ''),
        bar(loc.influence[f], 100, s.factions[f].color),
        h('span', { class: 'num tiny' }, Math.round(loc.influence[f])))),
    loc.installations.length ? h('h4', null, 'Installations') : null,
    h('div', { class: 'tags' }, loc.installations
      .filter((i) => !i.hidden || i.factionId === s.playerFactionId)
      .map((i) => h('span', { class: 'tag', style: `border-color:${s.factions[i.factionId].color}` },
        `${s.factions[i.factionId].short} ${i.type}${i.hidden ? ' (covert)' : ''}`))),
    loc.safetyZone ? h('div', { class: 'callout', style: `border-color:${s.factions[loc.safetyZone].color}` },
      `⚠ ${s.factions[loc.safetyZone].short} "temporary safety zone" in effect.`) : null,
    treaties.map((t) => h('div', { class: 'callout' }, `Covered by ${t.name}: `, t.clauses.map((c) => CLAUSES[c].text).join(' '))),
    h('h4', null, 'Actions'),
    actionsFor('location').map((a) => actionButton(ctl, a, { locationId: id })),
  );
}

function factionsTab(ctl: GameCtl) {
  const s = ctl.s;
  const f = ctl.ui.factionId ?? rivals(s)[0];
  const fac = s.factions[f];
  const leader = leaderOf(s, f);
  const rel = s.relations[f][s.playerFactionId];
  const portrait = drawPortrait(leader.portraitSeed, leader.role, fac.color, 1);
  portrait.classList.add('portrait');
  const pacts = s.alliances.filter((a) => a.members.includes(f));
  return h('div', null,
    h('div', { class: 'sub-tabs' }, rivals(s).map((r) =>
      h('button', { class: `chip${r === f ? ' active' : ''}`, style: `--fc:${s.factions[r].color}`, onClick: () => ctl.selectFaction(r) }, s.factions[r].short))),
    h('h2', { style: `color:${fac.color}` }, fac.name),
    h('p', { class: 'small' }, fac.description),
    h('div', { class: 'row-between tiny' }, h('span', null, 'Relations with you'), h('span', { style: `color:${relationColor(rel)}` }, `${relationLabel(rel)} (${Math.round(rel)})`)),
    bar(rel, 100, relationColor(rel), { signed: true }),
    h('div', { class: 'row-between tiny muted' }, h('span', null, `Fleet ${fac.military}`), h('span', null, `Credits ${fac.credits}`),
      h('span', null, fac.satelliteNetwork ? 'Sats online' : 'Sats DOWN')),
    pacts.length ? h('div', { class: 'tiny' }, 'Pacts: ', pacts.map((p) => `${p.name}${p.against === s.playerFactionId ? ' (against you!)' : ''}`).join(', ')) : null,
    h('button', { class: 'character-card', onClick: () => ctl.openCharacter(leader.id) },
      portrait,
      h('div', null,
        h('div', { class: 'char-name' }, leader.name),
        h('div', { class: 'tiny muted' }, leader.title),
        h('div', { class: 'quote' }, narrator.characterLine(s, leader)))),
    h('h4', null, 'Actions'),
    actionsFor('faction').filter((a) => a.id !== 'propose_treaty').map((a) => actionButton(ctl, a, { factionId: f })),
    h('button', { class: 'action aggro-low', disabled: s.actionPoints < 1 || s.pendingDecisions.length > 0, onClick: () => ctl.openTreatyBuilder(f) },
      h('div', { class: 'row-between' }, h('span', { class: 'action-name' }, 'Negotiate a Treaty…'), h('span', { class: 'action-cost' }, '◆')),
      h('div', { class: 'tiny muted' }, 'Draft your own clauses.')),
    allianceMembersWith(s, s.playerFactionId).includes(f) ? h('div', { class: 'callout' }, 'You are in a pact with this faction.') : null,
  );
}

function domesticTab(ctl: GameCtl) {
  const s = ctl.s;
  const me = s.factions[s.playerFactionId];
  return h('div', null,
    h('h2', { style: `color:${me.color}` }, me.name),
    h('p', { class: 'small muted' }, 'Your faction, but not entirely under your control.'),
    h('button', { class: 'btn wide', onClick: () => ctl.openCouncil() }, '▶ Enter the Council Chamber'),
    h('h4', null, 'Domestic Policy'),
    actionsFor('domestic').map((a) => actionButton(ctl, a, {})),
  );
}

function treatiesTab(ctl: GameCtl) {
  const s = ctl.s;
  const list = s.treaties.filter((t) => t.active);
  return h('div', null,
    h('p', { class: 'small muted' }, 'Treaties are promises. Promises have loopholes. Breaking one makes you unpredictable.'),
    list.length ? null : h('p', { class: 'muted' }, 'No active treaties.'),
    list.map((t) => h('div', { class: 'treaty-card' },
      h('div', { class: 'treaty-name' }, t.name),
      h('div', { class: 'tiny muted' }, `Covers: ${t.scope ? s.locations[t.scope].name : 'the whole System'} · Signed: ${t.signedTurn === 0 ? 'before your time' : `turn ${t.signedTurn}`}`),
      h('div', { class: 'tiny' }, 'Signatories: ', t.signatories.map((f) => h('span', { style: `color:${s.factions[f].color}` }, s.factions[f].short, ' '))),
      h('ul', { class: 'clauses' }, t.clauses.map((c) => h('li', null, CLAUSES[c].text,
        s.flags.loopholeKnown && CLAUSES[c].loophole ? h('div', { class: 'loophole' }, `Loophole: ${CLAUSES[c].loophole}`) : null))),
      t.signatories.includes(s.playerFactionId) ? actionButton(ctl, ACTIONS.find((a) => a.id === 'withdraw_treaty')!, { treatyId: t.id }) : null,
    )),
  );
}
