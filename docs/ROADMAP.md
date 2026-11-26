# Roadmap

Rough order. Everything maps back to the design doc.

## v0.1 (this version): foundation ✅
- [x] Turn-based loop, 4 factions, 11 locations, influence-based map
- [x] Power struggle: 4 blocs with coup risk (military, people's, corporate, colony)
- [x] Leadership Paradox (Hawk / Dove / Erratic / Pragmatist) with different punishments
- [x] Consequence engine with delayed chains (satellite example, nuclear strike)
- [x] Treaties with player-chosen clauses + the Lunar Commons safety-zone loophole
- [x] Characters with traits, opinions and memories; Council Chamber
- [x] Your government acts without you (plots, rogue commanders, covert installations discovered)
- [x] Rival AI with secret agendas revealed later
- [x] Permanent destruction, chronicle, endings
- [x] Pixel-art title, map, council scene; procedural portraits
- [x] Save/continue, deterministic RNG, headless tests

## v0.2: depth
- [ ] Fleets as units that move along lanes; blockades
- [ ] Treaty violations detected automatically (each clause has a checker), and AI factions exploiting loopholes in player treaties
- [ ] More crisis events, multi-step storylines, characters changing roles (retire, get assassinated, become leaders)
- [ ] Helios Freight and other corporations as full actors
- [ ] Tooltips that explain *why* numbers changed (an effect log per turn)
- [ ] Sound: ambient synth loop, UI blips

## v0.3: AI inside the game
- [ ] `LlmNarrator` behind a serverless endpoint: dialogue that uses each character's memories
- [ ] Free-text negotiation: the LLM interprets the player's words into structured treaty clauses, and the engine validates them
- [ ] AI-written news and an ending chronicle generated from the real event history
- [ ] LLM "strategist" for rival factions, proposing intents that the engine validates

## Later
- [ ] Hand-drawn or AI-assisted sprite art replacing the procedural art (keep the same render function signatures)
- [ ] Multiplayer: secret alliances (the simulation is already deterministic and JSON-serialisable, so it can run on a server)
- [ ] Strategy bots for automated balance reports
- [ ] Port to Godot or Unity if we outgrow the browser (`core/` is engine-agnostic)
