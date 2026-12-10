# Architecture

## Layers

| Layer | Folder | Rule |
| --- | --- | --- |
| Rules | `src/game` | Pure TypeScript, deterministic (seeded RNG stored in state), JSON-serializable. No DOM. Runs on the host, and in tests. |
| Network | `src/net` | Moves lobby, state, actions, chat and player positions between players. Knows nothing about rendering. |
| World | `src/world` | The walkable ship, the cast and the council chamber, drawn from the exported pixel art in `public/assets`. |
| Cutscenes | `src/world` | The story's painted scenes: the galaxy and the Elysium (`space.ts`), the arrival (`orbit.ts`), the city (`city.ts`) and the frontier (`frontier.ts`), each a stack of pixel plates from `art/*.py` drifting in parallax, with a mode per beat of the tree. Shared effects (mist, rain, fire, smoke, lanterns, dotted lanes) are in `cine.ts`. |
| Portraits | `src/art` | The delegates' and crew's portraits (`ink/people.ts`). |
| Engine | `src/engine` | Stage (480×270 canvas scaled up, transitions), pixel primitives, audio, tweens. |
| UI | `src/ui` | Title, lobby, dialogue box and choices, and the story loop (`gameView.ts`). Sends actions, renders state. |
| Art pipeline | `art/` | Python scripts that paint the rooms, sprites and title and write PNG + JSON + layered `.ase`. Not part of the build. |

## The game loop (`src/game/game.ts`)

```
lobby → intro → explore(1) → council(1) → consequence(1) → explore(2) … consequence(4) → epilogue
```

- `act(state, playerId, action, now)` applies one player's action: `ready`, `interact` (a hotspot or a line of dialogue: Influence Points, items, flags), `room`, `lean`, `vote` (an option and the IP committed), `final` (the personal 2550 decision), `steal` (Nix), `ally` (secret alliances). `chat()` moderates what is said aloud.
- `tick(state, now)` advances when everyone is ready, seated or has voted. The one clock is exploration: entering `explore` sets `deadline = now + FIRST_EXPLORE_MS` in era 1 (two and a half minutes) or `EXPLORE_MS` after that (two minutes), in host time, and the Council convenes when it passes (`timeUp`), or sooner if everyone is seated. Votes and decisions never time out.
- Online there are no AI seats: only the people in the room play. Absent players are waited for, then skipped until they rejoin. In solo play the empty seats are AI delegates (`src/game/ai.ts`), driven by the host one step per tick through the same actions.
- **The story** (`story.ts`) is the decision tree: one entry per decision node (contact → rights | space → final1 | final3 | final4, and deliberately no decision for Outcome 2), the cinematic beats for each time jump and consequence, and every voiced line. `decisionAt(state, step)` says which node the council faces.
- **Influence** (`game.ts`, `INF`) moves on votes, public stances (chat is parsed by `stanceOf`), pledges, sabotage and vouching. `standings()` adds the hidden parts at the end and picks the winner.
- **Sealed orders** (`objectives.ts`) are secret goals, sent only on each power's private channel (`privateView`).

## Presentation (`src/ui/gameView.ts`)

The view watches the room. When the phase changes it cancels the running presentation (a `Token`) and starts the next one, so a slow reader never desyncs: the host's state is always the truth.

- **Explore:** `ShipScene` (`src/world/ship.ts`) draws a room in four parallax layers with y-sorted characters, handles walking, doors and spots. `cast.ts` decides who stands where in each branch and what they say.
- **Council:** `CouncilShot` (`src/world/councilShot.ts`) draws the chamber in session with every member at the table from one still camera (the composition never moves; other angles exist only for previews), and a close-up mode where the speaker stands large in front with the crisis seen through the windows. The dialogue box and choices come from `hud.ts`; the Council's two boxes, World Chat and Final Decision, from `councilPanel.ts`.
- **Consequences:** seat-by-seat reveal, pledges kept or broken, then the crisis cinematic from `src/art`, then the ship's mood changes.

## Adding things

- **A council or ending:** `COUNCILS`, `FINALS`, `OUTCOMES` and `PERSONAL` in `story.ts`. **A crew member or discovery:** `NPCS`, `INTERACTIONS` and `HOTSPOTS` in `world.ts`, then a place aboard in `world/cast.ts`.
- **A room:** add it to `src/world/layout.json`, paint it in `art/rooms.py`, and run `python3 rooms.py`.
- **A character:** add a spec to `CAST` in `art/sprites.py`, run `python3 sprites.py`, and add the id to `ALL_WALKERS` in `src/world/assets.ts`.
- **An ending:** add it to `ENDINGS` and a rule in `pickEnding`. `npm test` checks the endings stay reachable.
