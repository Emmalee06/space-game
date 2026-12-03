# Architecture

See [REHAUL_PLAN.md](REHAUL_PLAN.md) for the audit and the reasoning behind this layout.

## Layers

| Layer | Folder | Rule |
| --- | --- | --- |
| Content | `src/content` | Data only: characters, abilities, team-ups, NPCs and their dialogue, chapters, ballots, agendas, endings. Writers can edit it without touching code. |
| World | `src/world/map.ts` | The ship as a tile grid (9 rooms, 2 corridors), doors, objects, collision and sector consoles. |
| Rules | `src/sim` | Pure TypeScript, no DOM. `createGame`, `act`, `tick` and `publicView` run on the host and in tests. |
| Network | `src/net` | Lobby, positions, actions, state, private messages and chat. Knows nothing about rendering. |
| Client | `src/client` | `game.ts` handles input, movement and collision, the camera, interaction targets, ability keys and world rendering. `cutscene.ts` has the intro, chapter results and ending. |
| Art | `src/art` | Procedural pixel art. The ship interior is baked once (`ship.ts`) with a baked lightmap. Character and NPC sprites are in `sprites.ts`, and the sky, planets and ships are reused from v0.3. |
| Engine | `src/engine` | `screen.ts` is the full-screen canvas with integer pixel scale (~360 art px tall) and dithered transitions. Also paint primitives, audio and noise. |
| UI | `src/ui` | DOM over the canvas: title, lobby and character select (`app.ts`), and the HUD, dialogue, menus, journal, chat and council (`hud.ts`). |

## Phases

```
intro → explore(ch1) → council(ch1) → result(ch1) → explore(ch2) → council(ch2) → result(ch2) → ending
```

`tick()` advances on deadlines (see `TIMING` in `scenario.ts`) or early when everyone is ready or has voted.

## Adding things

- **An NPC:** add it to `NPCS` in `content/npcs.ts` with home and wander (or a route), `say` lines per chapter and character, and `opts` (gate them with `ability`, `chars`, `chapter`, `ifFlag` or `once`). Give it a painter in `art/sprites.ts`.
- **A chapter:** add it to `CHAPTERS` in `scenario.ts` with a ballot, outcomes and its scenario type (which picks the advantage row). Add a result shot in `cutscene.ts`.
- **An ability:** add it to `ABILITIES`, handle it in `act()` (rules) and in `useAbility()` (client), and add a test.
- **A room or object:** edit `ROOMS`, `DOORS` or `OBJECTS` in `world/map.ts`. Add a painter in `art/ship.ts`, and a use in `useObj()` if it's interactive.
