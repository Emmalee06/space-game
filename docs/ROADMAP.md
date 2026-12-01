# Roadmap

## v0.3: grand strategy + multiplayer ✅
- [x] Online rooms: 4-letter codes, lobby, 2–5 players, host-authoritative state sync, AI for empty seats and dropouts
- [x] Secret simultaneous choices; "The System Answered" reveal; quick-chat diplomacy and whispers
- [x] Strategy layer: 9 worlds, influence and fleets, credits, trust, pacts, sabotage, strikes, tension, the Lattice
- [x] Four crises rewritten as N-player dilemmas; 8 endings; sovereignty scoreboard and legacies
- [x] Finer pixel art (480×270) inside a painted console bezel; 7 new portraits; new species (Drift, Sela)
- [x] Tests: hundreds of full rule games; a 3-player end-to-end online test against a real MQTT relay

## Next
- [ ] Host migration, so the game survives the host leaving
- [ ] Our own relay (or PartyKit/Ably) for reliability; private rooms
- [ ] More crises per game, drawn from a larger pool, so replays differ
- [ ] Order animations on the map (fleets flying along lanes, influence pulses)
- [ ] Balance pass using AI-vs-AI tournaments
- [ ] LLM chronicle and diplomat voices (see `AI.md`)
- [ ] Accessibility: text speed, reduced motion, colour-blind-safe faction markers
- [ ] Mobile layout polish (it works in landscape; it could be nicer)
