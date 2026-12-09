# Architecture

## Layers

| Layer | Folder | Rule |
| --- | --- | --- |
| Rules | `src/game` | Pure TypeScript, deterministic (seeded RNG stored in state), JSON-serializable. No DOM. Runs on the host, and in tests. |
| Network | `src/net` | Moves lobby/state/actions/chat/positions between players. Knows nothing about rendering. |
| Art | `src/art` | Procedural pixel art drawn into a 480×270 canvas. Reads state, never writes it. |
| Engine | `src/engine` | Stage (frame + viewport + transitions + post effects), pixel primitives, audio, tweens. |
| UI | `src/ui` | The console HUD and per-phase presentation. Sends actions, renders state. |

## The game loop (`src/game/game.ts`)

```
lobby → intro → explore(1) → council(1) → verdict(1) → explore(2) → council(2) → verdict(2) → final → ending
```

- **No timers.** `advance()` moves on only when every present player is in `ready` (finished the briefing, Ready for Council, voted, decided). Players who have been offline longer than the grace period are marked `absent` and not waited for; they are waited for again as soon as they come back.
- **Only humans are seated.** `createGame()` takes the players in the lobby; there is no AI.
- `act(state, player, action, now)` applies an action: `ready`, `interact`, `room`, `lean`, `vote`, `final`, `steal`, `ally`. `chat()` moderates and scores a message.
- **Interactions** (`world.ts`) are data: requirements (`char`, `item`, `flag`, `world`, `present`…), rewards, items, flags, world changes, journal lines. The host validates them with `interactionProblem()`, so a client can't award itself points.
- **NPC dialogue** is a small tree per NPC and per era (`NPCS`). Options can require a delegate (gift options), an item or a flag, and can perform an interaction.
- **Councils** (`story.ts`): `tally()` sums committed points; ties go to headcount, then the most influential delegate, then the Charter. `resolveCouncil()` also pays out alliances and sets `branch` / `second`.
- **Finals and endings:** each player's final decision pushes toward one of two collective outcomes (weighted by remaining PP and allies). `endingFor()` builds a personal ending from the branch, choice, collective outcome, influence, alliances and what they did aboard. The host freezes everything into `state.result` at the end, because it depends on secrets clients never see.

## Secrets

`state.secret` (votes, leans, alliances, offers, final choices, private notices) never leaves the host. `publicView()` strips it; each player receives `privateView()` on their own channel: their notices, allies, offers, their own vote and, for Mimi during Council, the running tally.

## Presentation (`src/ui`)

- `gameView.ts` watches the room. When the phase changes it cancels the running presentation (a `Token`) and starts the next: the intro beats, exploration (movement, hotspots, dialogue, notices → toasts), the Council panel, the vote reveal, time jumps, the final decision, endings.
- `cinema.ts` plays story beats: each beat names a scene (`europa`, `cityA`, `raceB:dominion`, `future:A1`…) and an optional act that changes what the scene shows.
- `chatDock.ts` is the always-available chat. It only sends chat.
- `hud.ts` is the console: you, the delegates and their statuses, the tool buttons, the knob, dialogue.

## Adding things

- **A discovery:** add an `Interaction` to `I` in `world.ts` and a `Hotspot` (rect in scene pixels) that triggers it. `npm test` checks every reference resolves.
- **An NPC:** add an `NpcDef` with nodes per era, a hotspot, a portrait in `art/cast.ts` and an in-room drawer in `art/ship.ts`.
- **A council or final option:** edit `COUNCILS` / `FINALS` in `story.ts`, then write `PERSONAL` endings for it. Tests check every ending exists and is reachable.
