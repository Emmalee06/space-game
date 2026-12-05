# ELYSIUM

*Sovereignty in a shared sky. A story-driven, online multiplayer pixel-art RPG.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

Five powers share one solar system and one web of satellites, the **Lattice**, which guides every ship and carries every voice. It was built to keep everyone safe. Anything that can keep you safe can also be aimed.

You are one power's **envoy** aboard the ark **Elysium**, the ship where the five powers meet. Walk its decks, talk to its crew and the other envoys, lobby, negotiate and read the terminals. When a crisis comes, take your seat in the council chamber and answer it. Then, after one decade, the game jumps **a thousand years** ahead to show what everyone did with it.

**Play:** https://space-game-swart-kappa.vercel.app

- **Online first:** 2–5 players aboard the same ship with room codes and no accounts. You see each other walking the decks and can talk aloud (speech bubbles). Empty seats are played by AI envoys who walk the ship too. Solo practice against AI is also available.
- **Explore:** a connected ship on two decks. Deck 1 has the concourse, bridge, command centre, council chamber and observatory. Deck 2 is the crew ring, with crew quarters, engineering and the garden. Rooms join by doors, halls and a lift.
- **A living ship:** twelve characters walk between rooms, have opinions, talk about what you have actually done, and react to tension, the Lattice and every vote.
- **Politics:** four crises where everyone answers *in secret* and the outcome depends on what *everyone* chose. Before you vote, you can lobby AI envoys to change theirs. Between crises, issue directives at the war table: expand, fortify, trade, pact, sabotage or strike.
- **8 possible futures**, a sovereignty scoreboard, and each power's legacy written by history. Every pixel and sound is generated in code.

![Title](docs/screenshots/title.png)
![Aboard the Elysium](docs/screenshots/aboard.png)
![Talking to the crew](docs/screenshots/crew.png)
![Lobbying an envoy before the vote](docs/screenshots/lobby-envoy.png)
![The council in session](docs/screenshots/council.png)
![The war table](docs/screenshots/war-table.png)
![Other players aboard](docs/screenshots/multiplayer.png)
![An unknown fleet at Europa](docs/screenshots/europa.png)
![Year 3300](docs/screenshots/ending.png)

---

## How a game works

```
COME ABOARD ─▶ CRISIS 1 ─▶ DIRECTIVES ─▶ CRISIS 2 ─▶ DIRECTIVES ─▶ CRISIS 3 ─▶ DIRECTIVES ─▶ CRISIS 4 ─▶ +1000 YEARS
      (between every step: explore, talk, investigate)
```

**Controls:** walk with **A/D** or **←/→** and hold **Shift** to run. **E** (or W, ↑, Enter, Space) talks, uses things and goes through doors. **Tab** opens your journal and **T** speaks to everyone aboard. On touch screens use the on-screen ◀ ▶ and USE buttons.

| Phase | What you do |
| --- | --- |
| **Come aboard** | A short cutscene, then your shuttle docks and you walk the ark. Meet KITE, the crew and the envoys. When you're ready, go through the grand doors into the council chamber. The first crisis begins once every envoy is there. |
| **Crisis** | An alarm, then a look at what's happening: an unknown fleet, the Lattice's targeting keys, Mire's ocean, a missile launch. Walk the ship, ask what the envoys are leaning toward, **lobby** AI envoys to change their vote (it can work, depending on their nature and how much they trust you), then **take your seat** in the chamber. The envoys speak and you answer in secret. |
| **The reveal** | Everyone is called back to the chamber. Each seat lights with its answer, the consequence plays out as a cutscene, and each power's media reports it its own way. |
| **Directives** | Go to the **war table** in the Command Centre and issue up to two. Propose pacts and trade deals in person by talking to an envoy. Everyone's directives resolve at the same time, and the dispatches come in. |
| **+1000 years** | The shared future (who holds the sky, what happened to Mire, the Foundry, Luna, the Sela), the ending, the sovereignty scoreboard and each power's legacy. |

The ship keeps track of what happens. The notice board carries the news, the archive records every vote, and the relay in engineering shows who holds the Lattice. Letters from home react to how your power is doing, and the crew remember what you chose.

**Directives**

| Directive | Cost | Effect |
| --- | --- | --- |
| EXPAND | 1₵ | +2 influence on a world you can reach |
| FORTIFY | 2₵ | Station a fleet. Counts double, but raises tension and worries neighbours. |
| TRADE | free | Credits for both sides, and more if they trade back |
| PACT | free | Non-aggression, but only if they offer one back the same turn |
| SABOTAGE | 2₵ | Erode everyone else's influence on a world. Secret, unless the sky can see you. |
| STRIKE | 3₵ | Destroy every other fleet on a world. It scars the world permanently and raises tension by 3. |

A world belongs to whoever has the most influence plus fleets there (fleets count double). Controlled worlds pay credits every round. **At tension 10, somebody fires whether they meant to or not.**

## Aboard the Elysium

| Deck | Room | What's there |
| --- | --- | --- |
| 1 | **Concourse** | The main hall. The council doors, the notice board, portholes and the lift. Deck security patrols it. |
| 1 | **Bridge** | The star chart (the whole system: who holds what, where the fleets are), the helm and the captain's log. Ilse, the navigator. |
| 1 | **Command Centre** | The war table (directives), the intelligence terminal and the archive of every vote. |
| 1 | **Council Chamber** | Your seat. Crisis sessions and every reveal happen here. |
| 1 | **Observatory** | The telescope shows the current crisis as it happens. |
| 2 | **Crew Ring** | The lower hall, with the mural and the shuttle bay hatch. |
| 2 | **Crew Quarters** | Your bunk, the mess, and messages from home. Dov, the quartermaster. |
| 2 | **Engineering** | The reactor (it runs on Mire brine) and the Lattice relay. Bram, the chief engineer. |
| 2 | **Garden** | Seed trays, a still pool of Mire water. Nim, a Mirrow gardener. |

## The powers

![The cast](docs/screenshots/cast.png)

| Power | Species | Leader |
|---|---|---|
| **The Concord** | Humans | Director Ines Varga |
| **The Mirrow** | Amphibian choir-folk | Oru, Elder of the Shallows |
| **Vanta** | Augmented humans, surveillance state | Admiral Halloran |
| **Halcyon Extraction** | The Aurel (gold-crested) | Chairman Quill |
| **The Drift** | Gas-giant medusae | Lumen-of-Many |

KITE, the Lattice's caretaker AI, narrates and floats about the ship. The crew of the Elysium are Ilse (navigator), Bram (chief engineer), Tamsin (archivist), Dov (quartermaster), Nim (gardener) and Pell (deck security). The Sela, moth-winged refugees, are the strangers who arrive in the first crisis.

---

## Running it locally

You need **Node.js 18+**.

```bash
git clone https://github.com/Emmalee06/space-game.git
cd space-game
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build into `dist/` |
| `npm test` | Rules tests: hundreds of full games, determinism, and reachability of every ending |
| `npm run relay:local` | Start a local multiplayer relay on `ws://localhost:8899` |
| `npm run test:mp` | Three browser players play a full online game against the local relay (needs `dev` and `relay:local` running) |

**Testing multiplayer yourself:**
- Open several windows with `?broker=ws://localhost:8899` while `npm run relay:local` is running.
- Or, with no relay at all, use `?net=local` to play between tabs of the same browser.

**Dev tools:** `?gallery` shows every portrait. `?walkers` shows every walking character. `?scene=x-area:<room>&x=<camera>` previews a room of the ship (`concourse`, `bridge`, `command`, `council`, `observatory`, `lower`, `quarters`, `engineering`, `garden`). `?scene=map` (or `galaxy`, `europa`, `orbit`, `mire`, `mire:drained`, `launch`, `future`) previews a single scene.

## Deploying

The project is set up for Vercel:

```bash
npx vercel deploy --prod
```

Multiplayer needs no server of our own: players connect through public MQTT relays over secure WebSockets (see [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)).

## Look and flow

There is no frame around the game: the artwork fills the screen.
The ship is drawn side-on in layers: the sky and planets through the windows (slow parallax), the room, the people, and a foreground of columns and leaves (fast parallax).
Doors slide open as anyone approaches, and walking off the end of a hall takes you into the next room.
Characters are full-body pixel art with eight-frame walks, breathing idles and blinks.
Dialogue sits in one box at the lower centre of the screen, in the style of a visual novel, and nothing advances until you click.
Decisions replace that box in place.
Crises open on their vista, and council sessions cut to the frontal chamber with the crisis live in the great window.
The thousand-year ending ages the chamber itself.
Every scene is painted at 960×540 and snapped to the palette (Phlox, Verbena, Periwinkle, Atlantis, Phthalo).

## Project layout

```
src/
  game/     the rules: pure, deterministic, host-authoritative (no DOM)
            types, factions, map, orders, events (the four crises), ai, game (phases), future (endings, scores)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state sync, chat, player positions)
  art/      ink/  the illustrated pixel-art pipeline: vector painting snapped to one palette
                  (ink: shapes, cel shading, pixelate · pal · people: the cast · space: galaxy, ark,
                  crisis vistas, the future · interior: corridor, observatory · mire: the Mirrow forest)
                  walkers: full-body walking characters · ship: every room of the ark, in layers
                  map: the star chart / war table
            hd/council.ts  the council chamber in session: title screen and dialogue stage
  explore/  layout (the ship's rooms, doors and spots) · explore (walking, doors, NPCs, other players)
            world (who is aboard, where they go, what they say, what each terminal shows)
  engine/   stage (canvas, scaling, transitions), paint (pixel primitives), audio (procedural WebAudio), tween, noise
  ui/       app (title, lobby), hud (dialogue box, decisions, system buttons), gameView (the RPG loop around the phases)
tests/      rules tests
scripts/    local relay + multiplayer end-to-end test
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/AI.md](docs/AI.md) · [docs/ROADMAP.md](docs/ROADMAP.md)
