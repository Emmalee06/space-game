# Roadmap

## v0.5: the ship and the council ✅
- [x] First-contact story as a decision tree: 2240 → 2250 → 2550, four outcomes, influence and a winner
- [x] Final decisions for Outcomes 3 (unite | allow expansion) and 4 (negotiate | destroy, survival by influence); Outcome 2 ends with no option
- [x] No strategy layer, no map, no resources, no timers
- [x] Walkable ship in layered pixel art (eight rooms on two decks), crew and envoys with directional walk and idle animations
- [x] Council chamber as a scene: every member at the table, several camera angles, visual-novel dialogue box, choices in place
- [x] Online: see each other aboard, talk and whisper, pledges kept or broken, sealed orders, relay tampering and comms intercepts
- [x] Art pipeline: PNG + Aseprite-style JSON + layered `.ase` sources in `art/source`
- [x] Solo and 3-player end-to-end play-tests

## v0.6: mechanics ✅
- [x] Five delegates (JUNO, MIMI, NIX, VERA, LUNA) with hidden gifts
- [x] Power Points from exploration, the crew and moderated chat; two PP-weighted councils with fair tiebreaks
- [x] The crew: Zib, Fluffy, Motherboard, the Mushroom Librarian, the Sad Little Planet, the Space Barber
- [x] No AI seats, no timers, statuses, rejoin; personal 2550 decisions and endings

## v0.7: readability, the clock and the chamber ✅
- [x] Influence Points (renamed from Power Points); a readable font, a smaller dialogue box with larger text, sharp speech bubbles
- [x] A two-minute exploration clock synced from the host; early arrivals wait seated in the chamber
- [x] Typed Council decisions, read locally (and optionally by Claude via `api/interpret.ts`), with a second Enter to confirm
- [x] Chat: five messages on screen that fade, T or Enter for the input and the history
- [x] Ship map, signs to the Council, first-time tips, a journal, glimmering clues and discovery cards
- [x] An illustrated Council chamber, a new home vista, an arrival in orbit, a distinct look for every outcome

## v0.8: polish ✅
- [x] Character select without jumping cards; onboarding that explains without spoiling
- [x] Two and a half minutes for the first exploration
- [x] Council: a World Chat box and a Final Decision box, no listed options
- [x] A pixel font (Pixelify Sans) and a pixel skin for the whole UI in the game's palette; the dialogue box at the bottom centre, paged
- [x] The goal panel removed; a subtle edge glow for alarms; a still camera in the chamber; brighter, more frequent sparkles
- [x] The cutscenes repainted as layered pixel plates with depth: the galaxy, the Elysium, the city in four lights, the frontier

## Next
- [ ] Hand-edit the art in Aseprite/Pixelorama on a machine that has them (see the README)
- [ ] Door leaves that slide open as sprites; more props to examine in each room
- [ ] Host migration, so the game survives the host leaving
- [ ] More voiced lines per branch, so replays differ
- [ ] Accessibility: text speed, reduced motion
- [ ] Mobile layout polish
