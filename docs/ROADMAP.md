# Roadmap

## v0.4: the ship ✅
- [x] Full-screen pixel renderer; TV frame removed
- [x] Real-time multiplayer for 3–5 players: lobby, character select, movement sync, interpolation, proximity chat
- [x] Four playable characters with 12 working abilities and 6 team-up powers
- [x] A nine-room ship where each room has a purpose; five sector consoles; a restricted archive
- [x] 22 NPCs with per-character dialogue and ability-gated options
- [x] Secret agendas, anonymous sabotage, camera log and witnesses, accusations
- [x] Council secret ballots; intro, chapter and ending cutscenes; scoreboard; ~5 minutes
- [x] Rules tests and a 3-browser end-to-end test against a real relay

## Next
- [ ] **Replace the placeholder story with the official script** (`src/content/scenario.ts`, `npcs.ts`)
- [ ] Resolve the naming questions in the character sheet (Milo/Mimi, Sol/Juno, Nix's pronouns); a fifth playable character
- [ ] Our own relay with per-client topic permissions (real secrecy) and host migration
- [ ] Hand-drawn sprite pass, if the art team wants to replace the procedural sprites (sprites are 28×36, 4 directions × 4 frames)
- [ ] Sound pass: per-room ambience, footsteps
- [ ] Touch controls and a mobile layout
- [ ] Accessibility: text speed, reduced motion, colour-blind-safe player colours
