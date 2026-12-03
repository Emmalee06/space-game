# ELYSIUM rehaul: audit, architecture and build plan

This document covers the move from v0.3 (a grand-strategy game played through menus) to v0.4 (a multiplayer RPG where everyone walks around one ship).

---

## 1. Audit of v0.3

| Question | Answer |
| --- | --- |
| Framework | Vite 5 + TypeScript (strict). No game engine: one 2D `<canvas>`, every pixel drawn in code. The UI is DOM laid over the canvas. Deployed on Vercel as a static site. |
| Existing gameplay | Grand strategy on a 9-world star map: orders (expand, fortify, trade, pact, sabotage, strike), four crises with secret simultaneous choices, a tension meter, eight endings and AI opponents. |
| Existing multiplayer | **Real, and it works.** Room codes over public MQTT relays (EMQX/HiveMQ/Mosquitto via `wss://`). The host's browser runs the rules and broadcasts state; guests send actions. Also a BroadcastChannel transport for tabs, a local MQTT relay (`aedes`) and a 3-browser Playwright test. It is turn-based, though: nothing in it sends real-time movement. |
| Visual layer | Procedural pixel art at 480×270 inside a painted **TV/console bezel** (`art/frame.ts`) that letterboxes the game. Good procedural nebulae, starfields, planets, stations and dithering helpers. |
| Audio | Procedural WebAudio moods and SFX. No files. |

### Keep / replace / remove

| Keep (reused as-is or extended) | Replace | Remove |
| --- | --- | --- |
| `engine/paint` (pixel primitives, dithering, sprites) | `engine/stage`: the fixed console canvas becomes a **full-screen** renderer with integer pixel scaling | `art/frame.ts` (the TV bezel) |
| `engine/noise`, `rng`, `tween`, `audio` | `net/room`: turn-based sync becomes a real-time room (lobby, positions, authoritative state, private channels) | `src/game/*` (map, orders, factions, AI, crises of the strategy game) |
| `art/sky` (nebula, starfield, galaxy), `art/planets`, `art/ships`, `art/fx`, `art/palette` | `ui/*`: console HUD becomes a game HUD, dialogue panel and council screen | `art/scenes/*`, `art/characters.ts` (old cast), `dev/gallery` |
| `net/transport` (MQTT, tabs, offline), `scripts/local-relay.cjs` | `tests/game.test.ts` becomes tests of the new rules | |

---

## 2. Architecture

```
src/
  content/   WHAT the game is: data only, safe to edit without touching code
             characters.ts  the four playable characters, stats, abilities, team-up powers, advantage table
             npcs.ts        NPCs: look, home room, personality, dialogue per playable character
             scenario.ts    chapters, crises, council options, outcomes, secret agendas, endings, cutscene lines
  world/     map.ts         the ship: rooms, walls, doors, consoles, objects, collision, NPC routes
  sim/       rules.ts       host-authoritative game rules (pure, no DOM, unit-tested)
             types.ts       shared state and message types
  net/       transport.ts   MQTT / BroadcastChannel / offline (topics, retained messages)
             room.ts        lobby, real-time positions, host referee, private messages, chat
  client/    game.ts        the in-game loop: input, movement, camera, interpolation, interactions, world rendering
             cutscene.ts    intro, chapter and ending cinematics
  art/       ship.ts        ship interior tiles and furniture (baked once)
             sprites.ts     playable character and NPC sprites (4-direction walk cycles)
             + the reused sky / planets / ships / fx / palette
  ui/        title, lobby + character select, HUD, dialogue, council vote, toasts, scoreboard
```

### Multiplayer model

* **Transport:** the existing MQTT relay transport, now with per-topic subscriptions. It is real networking (players on different machines connect through a relay), needs no server of our own and already works on Vercel. Every transport has the same three methods, so swapping to a dedicated service later (PartyKit, Colyseus, a small Node WebSocket server) touches one file.
* **Topics per room:** `lobby` (retained), `state` (retained, host → all), `up` (client → host actions), `pos` (real-time movement, ~12 Hz, fire-and-forget), `chat`, `priv/<playerId>` (host → one player: secret agenda, intel, NPC replies).
* **Authority:** the host's browser is the referee for everything that matters: claims, abilities, tension, votes, NPC reactions, scoring and phase timers. Each client owns its own *movement* (instant response with no input lag). The host checks positions before accepting proximity-based actions.
* **Other players** are drawn from a ~100 ms interpolation buffer, so movement looks smooth even at 12 updates a second.
* **3–5 players:** the lobby holds up to 5. The four characters are unique until all four are taken, then a 5th player may double one (alternate colours).
* **Privacy:** secret agendas, intel and ballots go only to the right player's private topic. (A determined player with devtools could still snoop on a public relay. Real secrecy needs our own server, see the open questions.)

### Gameplay systems

| System | How it works |
| --- | --- |
| Movement | 8-direction walking with tile collision and sliding along walls. The camera follows the player; NPCs wander on deterministic routes (same on every screen, no network traffic). |
| Interaction | The nearest NPC, object or player in reach shows a prompt. **E** interacts and **1 / 2 / 3** use your character's abilities. **Enter** opens proximity chat: only players near you see the speech bubble. |
| Sectors of space | Five consoles on the ship each control a sector (Relay Network, Outer Lanes, Shipyards, Ice Mines, Defence Grid). Hold **E** to claim one. Held sectors earn **Control** every second. Whoever controls the most space at the end wins. |
| Tension | Shared by everyone. Taking from others, overpowering and sabotage raise it; diplomacy and some council outcomes lower it. If it hits 100, the chapter ends in a breach. This is the wicked problem as a mechanic: every player wants control, and everyone pays for the grab. |
| Abilities | All 12 abilities on the character sheet do something mechanical (see `content/characters.ts`). The scenario advantage table multiplies each character's Control gains per chapter (High ×1.5, Medium ×1, Low ×0.6). |
| Team-ups | Walk up to a player and press E, then propose an alliance. If they accept, the pair unlocks their combined power from the sheet (War Machine, Peacekeepers, Inside Job, Innovation Pact, Ghost Network, Double Deal). |
| NPCs | Each NPC has a home, a voice and dialogue that branches on who you're playing (Intimidate, Hack, Befriend, Negotiate, Manipulate…) and on what has happened. Some know things that matter at council. |
| Hidden agendas | Every player gets a private objective (for example, "end with tension under 40" or "be in an alliance at the end"). Meeting it earns bonus Control at the end, so players can't fully trust each other. |
| Surveillance | The Security console shows the recent activity log. Disguise hides identities and Manipulate can frame someone. Mop the janitor witnesses what happens near him. A correct **accusation** at council strips the accused of Control. |
| Council | When the bell rings, everyone gathers in the council chamber for a secret ballot. Some options only exist for certain characters (Sol can Negotiate). Outcomes change tension, sectors and Control. |
| Cutscenes | The intro, a short cutscene after each chapter's vote and an ending cinematic that shows the sky split by who controls it, then the scoreboard. |

### Five-minute timeline

| Segment | Length |
| --- | --- |
| Intro cinematic (skippable once everyone is ready) | ~25 s |
| Chapter 1: explore, claim, talk, scheme | 90 s |
| Council 1: vote, then the result cutscene | ~45 s |
| Chapter 2: explore | 70 s |
| Council 2: vote | ~35 s |
| Ending cinematic + scoreboard | ~35 s |
| **Total** | **~5 minutes** |

---

## 3. Build order

1. **Foundation** — full-screen renderer, ship map with collision, lobby and character select, real-time movement over the network, other players visible, NPC/object interaction, the dialogue system, multi-browser testing.
2. **Mechanics** — sectors and Control, tension, abilities, team-ups, agendas, the surveillance log.
3. **Structure** — phases (intro, explore, council, result, ending), voting, cutscenes, scoreboard.
4. **Content pass** — replace the placeholder scenario text with the official script once it's provided.
5. **Polish** — sprite detail, lighting, sound, accessibility, mobile.

## 4. Open questions (for the team)

* **The script wasn't in the uploaded files.** The two chapters in `content/scenario.ts` are deliberately short placeholders built only from the character sheet and the overall idea. They're structured so the script can replace them without code changes.
* **Character names conflict in the sheet:** the Smart One is titled "MIMI" but is "Milo" in the stats chart and team-up table, and MIMI is also an NPC. The Friendly One is titled "JUNO" but is "Sol" elsewhere. The build uses **Milo** and **Sol**.
* **Nix's gender:** the sheet says "Male" but the Disguise text says "her". The in-game text avoids pronouns for Nix until this is settled (Disguise reads "Conceal identity during certain actions").
* **A fifth playable character:** the sheet has four. A fifth player currently doubles a character.
* **Real secrecy and reliability** would need our own relay server (a small Node WebSocket service on Fly/Render, or PartyKit). Not required to play.
