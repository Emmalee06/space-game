# Architecture

## Layers

| Layer | Folder | Rule |
| --- | --- | --- |
| Rules | `src/game` | Pure TypeScript, deterministic (seeded RNG stored in state), JSON-serializable. No DOM. Runs on the host, and in tests. |
| Network | `src/net` | Moves lobby, state, actions, chat and player positions between players. Knows nothing about rendering. |
| World | `src/world` | The walkable ship, the cast and the council chamber, drawn from the exported pixel art in `public/assets`. |
| Art | `src/art` | Cinematic scenes for the crises and the thousand-year future. |
| Engine | `src/engine` | Stage (480×270 canvas scaled up, transitions), pixel primitives, audio, tweens. |
| UI | `src/ui` | Title, lobby, dialogue box and choices, and the scenario loop. Sends actions, renders state. |
| Art pipeline | `art/` | Python scripts that paint the rooms, sprites and title and write PNG + JSON + layered `.ase`. Not part of the build. |

## The game loop (`src/game/game.ts`)

```
lobby → intro → explore(1) → council(1) → consequence(1) → explore(2) … consequence(4) → epilogue
```

- `act(state, faction, action)` applies one player's action: `ready`, `seat`, `state` (speak in council), `vote`, `persuade`, `ally` / `allyReply` (pledges), `tamper` (the relay: one vote never arrives), `intercept` (the comms array: read one envoy's sealed orders).
- `tick(state)` advances only when everyone is ready, seated or has voted. **There are no timers anywhere.**
- AI seats act through `src/game/ai.ts` with the same rules and the same public information.
- **Scenarios** (`scenarios.ts`) each have an intro, per-power briefings, options, and a `resolve` that looks at the *combination* of votes. The outcome is only computed after every vote is in.
- **Sealed orders** (`agendas.ts`) are secret goals, sent only on each power's private channel (`privateView`).
- **The future** (`future.ts`) turns the final state into a shared ending, vignettes, and the opened orders.

## Presentation (`src/ui/gameView.ts`)

The view watches the room. When the phase changes it cancels the running presentation (a `Token`) and starts the next one, so a slow reader never desyncs: the host's state is always the truth.

- **Explore:** `ShipScene` (`src/world/ship.ts`) draws a room in four parallax layers with y-sorted characters, handles walking, doors and spots. `cast.ts` decides who stands where each scenario and what they say.
- **Council:** `CouncilShot` (`src/world/councilShot.ts`) draws the chamber in session with every member at the table from several camera angles (wide, over the shoulder, up at the window), and a close-up mode where the speaker stands large in front with the crisis seen through the windows. The dialogue box and choices come from `hud.ts`.
- **Consequences:** seat-by-seat reveal, pledges kept or broken, then the crisis cinematic from `src/art`, then the ship's mood changes.

## Adding things

- **A scenario:** add it to `scenarios.ts` with its options and `resolve`, crew perspectives in `world/cast.ts` (`crewTalk`, `envoyTalk`), and AI preferences in `ai.ts`.
- **A room:** add it to `src/world/layout.json`, paint it in `art/rooms.py`, and run `python3 rooms.py`.
- **A character:** add a spec to `CAST` in `art/sprites.py`, run `python3 sprites.py`, and add the id to `ALL_WALKERS` in `src/world/assets.ts`.
- **An ending:** add it to `ENDINGS` and a rule in `pickEnding`. `npm test` checks the endings stay reachable.
