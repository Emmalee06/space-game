# Architecture

## Layers

| Layer | Folder | Rule |
| --- | --- | --- |
| Rules | `src/game` | Pure TypeScript, deterministic (seeded RNG stored in state), JSON-serializable. No DOM. Runs on the host, and in tests. |
| Network | `src/net` | Moves lobby, state, actions, chat and player positions between players. Knows nothing about rendering. |
| World | `src/world` | The walkable ship, the cast and the council chamber, drawn from the exported pixel art in `public/assets`. |
| Art | `src/art` | Cinematic scenes for the story: the arrival at the border, the cities, the frontier (`ink/contact.ts`), each with a mode per beat of the tree. |
| Engine | `src/engine` | Stage (480×270 canvas scaled up, transitions), pixel primitives, audio, tweens. |
| UI | `src/ui` | Title, lobby, dialogue box and choices, and the story loop (`gameView.ts`). Sends actions, renders state. |
| Art pipeline | `art/` | Python scripts that paint the rooms, sprites and title and write PNG + JSON + layered `.ase`. Not part of the build. |

## The game loop (`src/game/game.ts`)

```
lobby → intro → explore(1) → council(1) → consequence(1) → explore(2) … consequence(4) → epilogue
```

- `act(state, faction, action)` applies one player's action: `ready`, `seat`, `state` (speak in council), `vote`, `persuade`, `ally` / `allyReply` (pledges), `tamper` (the relay: one vote never arrives), `intercept` (the comms array: read one envoy's sealed orders).
- `tick(state)` advances only when everyone is ready, seated or has voted. **There are no timers anywhere.**
- AI seats act through `src/game/ai.ts` with the same rules and the same public information.
- **The story** (`story.ts`) is the decision tree: one entry per decision node (contact → rights | space → final1 | final3, and no decision for Outcomes 2 and 4), the cinematic beats for each time jump and consequence, and every voiced line. `decisionAt(state, step)` says which node the council faces.
- **Influence** (`game.ts`, `INF`) moves on votes, public stances (chat is parsed by `stanceOf`), pledges, sabotage and vouching. `standings()` adds the hidden parts at the end and picks the winner.
- **Sealed orders** (`objectives.ts`) are secret goals, sent only on each power's private channel (`privateView`).

## Presentation (`src/ui/gameView.ts`)

The view watches the room. When the phase changes it cancels the running presentation (a `Token`) and starts the next one, so a slow reader never desyncs: the host's state is always the truth.

- **Explore:** `ShipScene` (`src/world/ship.ts`) draws a room in four parallax layers with y-sorted characters, handles walking, doors and spots. `cast.ts` decides who stands where in each branch and what they say.
- **Council:** `CouncilShot` (`src/world/councilShot.ts`) draws the chamber in session with every member at the table from several camera angles (wide, over the shoulder, up at the window), and a close-up mode where the speaker stands large in front with the crisis seen through the windows. The dialogue box and choices come from `hud.ts`.
- **Consequences:** seat-by-seat reveal, pledges kept or broken, then the crisis cinematic from `src/art`, then the ship's mood changes.

## Adding things

- **A decision:** add a node to `DECISIONS` in `story.ts`, route to it in `decisionAt`, give it beats in `jumpBeats`/`councilOpening`/`consequenceBeats`, crew lines in `world/cast.ts`, and AI preferences in `ai.ts`. The two unresolved branches (Outcomes 2 and 4) are where a final decision is still to be written.
- **A room:** add it to `src/world/layout.json`, paint it in `art/rooms.py`, and run `python3 rooms.py`.
- **A character:** add a spec to `CAST` in `art/sprites.py`, run `python3 sprites.py`, and add the id to `ALL_WALKERS` in `src/world/assets.ts`.
- **An ending:** add it to `ENDINGS` and a rule in `pickEnding`. `npm test` checks the endings stay reachable.
