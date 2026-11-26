/** Public API of the simulation. UI code should import from here only. */
export * from './types';
export * from './state';
export { ACTIONS, ACTIONS_BY_ID, canPerform, performAction, treatyAcceptance } from './actions';
export type { ActionContext, ActionDef, ActionResult, ActionTarget } from './actions';
export { DECISIONS, resolveDecision } from './decisions';
export { endTurn, leadershipStyle, STYLE_INFO } from './turn';
export { narrator, setNarrator } from './narrative';
export { saveGame, loadGame, hasSave, deleteSave } from './save';
export { FACTIONS, BLOC_INFO } from './data/factions';
export { CLAUSES } from './data/treaties';
