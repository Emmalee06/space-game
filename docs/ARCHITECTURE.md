# Architecture

## Layers

| Layer | Folder | Rule |
| --- | --- | --- |
| Rules | `src/game` | Pure TypeScript, deterministic (seeded RNG stored in state), JSON-serializable. No DOM. Runs on the host, and in tests. |
| Network | `src/net` | Moves lobby/state/actions between players. Knows nothing about rendering. |
| Art | `src/art` | Procedural pixel art drawn into a 480×270 canvas. Reads state, never writes it. |
| Engine | `src/engine` | Stage (frame + viewport + transitions + post effects), pixel primitives, audio, tweens. |
| UI | `src/ui` | The console HUD and per-phase presentation. Sends actions, renders state. |

## The game loop (`src/game/game.ts`)

```
lobby → intro → event(1) → event-result(1) → command(1) → command-result(1) → event(2) … event(4) → event-result(4) → future
```

- `act(state, faction, action, now)` applies a player's action. `tick(state, now)` advances when everyone is in or time is up.
- AI seats submit immediately when a phase opens (`src/game/ai.ts`). They play the same rules and see the same public information.
- **Crises** (`events.ts`) are N-player dilemmas. `resolve(state, choices)` looks at the *combination* of answers (for example, two powers claiming the keys at once causes a standoff). It returns scene actions, lines and per-power news.
- **Orders** (`orders.ts`) resolve simultaneously in a fixed order: diplomacy, economy, expansion, sabotage, strikes. Then income is paid, and if tension has reached 10 the sky burns.
- **The future** (`future.ts`) turns the final state into a shared ending, vignettes, a sovereignty ranking and each power's legacy.

## Presentation (`src/ui/gameView.ts`)

The view watches the room. When the phase changes, it cancels the running presentation (a `Token`) and starts the next one: scene transitions, dialogue, choices, reveals, the command console, the thousand-year jump. This means a slow reader can never desync: the host's state is always the truth.

## The console frame

`art/frame.ts` paints the bezel (metal plates, screws, recessed screens) into a 640×360 canvas. `LAYOUT` defines the recesses, and the HUD's DOM elements are positioned on exactly the same coordinates. Everything is sized in art pixels via `--u`, so text and art share one grid at any integer scale.

## Adding things

- **A crisis:** add an `EventDef` to `EVENTS` in `events.ts`, with its scene and resolution. AI scoring lives in `aiEventChoice`.
- **An order:** add it to `ORDER_DEFS`, validate it in `orderProblem`, resolve it in `resolveOrders`, and teach `aiOrders` about it.
- **A world:** add a `NodeDef` in `map.ts` and a look in `art/scenes/map.ts`.
- **A power:** add it to `FACTION_IDS`/`FACTIONS`, give it a portrait painter in `art/characters.ts`, an emblem and a ship sprite.
- **An ending:** add it to `ENDINGS` and a rule in `pickEnding`. `npm test` checks the endings stay reachable.
