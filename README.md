# ELYSIUM

*Sovereignty in a shared sky. A grand-strategy, multiplayer pixel-art game.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

Five powers share one solar system and one web of satellites, the **Lattice**, which guides every ship and carries every voice. It was built to keep everyone safe. Anything that can keep you safe can also be aimed.

You lead one of those powers through one decade. Then the game jumps **a thousand years** ahead to show what everyone did with it.

**Play:** https://space-game-swart-kappa.vercel.app

- **2–5 players online** (room codes, no accounts), or **solo vs 4 AI powers**
- **Grand strategy:** credits, influence, fleets, trust, pacts, sabotage, strikes, and a global tension meter
- **Interactive story:** four crises where everyone answers *in secret* and the outcome depends on what *everyone* chose
- **8 possible futures**, a sovereignty scoreboard, and each power's legacy written by history
- About **6 minutes** per game. Every pixel and sound is generated in code.

![Title](docs/screenshots/title.png)
![Choose a power](docs/screenshots/factions.png)
![Command phase](docs/screenshots/command.png)
![Multiplayer, with quick-chat diplomacy](docs/screenshots/multiplayer.png)
![An unknown fleet at Europa](docs/screenshots/europa.png)
![Mire](docs/screenshots/mire.png)
![Twelve seconds](docs/screenshots/launch.png)
![Year 3300](docs/screenshots/ending.png)

---

## How a game works

```
INTRO ─▶ CRISIS 1 ─▶ COMMAND ─▶ CRISIS 2 ─▶ COMMAND ─▶ CRISIS 3 ─▶ COMMAND ─▶ CRISIS 4 ─▶ +1000 YEARS
```

| Phase | What you do |
| --- | --- |
| **Crisis** | A shared dilemma: an unknown fleet, the Lattice's targeting keys, Mire's ocean, a missile launch. Everyone picks an answer in secret. Then *The System Answered* reveals every power's choice, and each power's media reports it its own way. |
| **Command** | Give **two orders**, then turn the **TRANSMIT** knob. Everyone's orders resolve at the same time. |
| **+1000 years** | The shared future (who holds the sky, what happened to Mire, the Foundry, Luna, the Sela), the ending, the sovereignty scoreboard and each power's legacy. |

**Orders**

| Order | Cost | Effect |
| --- | --- | --- |
| EXPAND | 1₵ | +2 influence on a world you can reach |
| FORTIFY | 2₵ | Station a fleet. Counts double, but raises tension and worries neighbours. |
| TRADE | free | Credits for both sides, and more if they trade back |
| PACT | free | Non-aggression, but only if they offer one back the same turn |
| SABOTAGE | 2₵ | Erode everyone else's influence on a world. Secret, unless the sky can see you. |
| STRIKE | 3₵ | Destroy every other fleet on a world. It scars the world permanently and raises tension by 3. |

A world belongs to whoever has the most influence plus fleets there (fleets count double). Controlled worlds pay credits every round. **At tension 10, somebody fires whether they meant to or not.**

## The powers

![The cast](docs/screenshots/cast.png)

| Power | Species | Leader |
|---|---|---|
| **The Concord** | Humans | Director Ines Varga |
| **The Mirrow** | Amphibian choir-folk | Oru, Elder of the Shallows |
| **Vanta** | Augmented humans, surveillance state | Admiral Halloran |
| **Halcyon Extraction** | The Aurel (gold-crested) | Chairman Quill |
| **The Drift** | Gas-giant medusae | Lumen-of-Many |

KITE, the Lattice's caretaker AI, narrates. The Sela, moth-winged refugees, are the strangers who arrive in the first crisis.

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

**Dev tools:** `?gallery` shows every portrait. `?scene=map` (or `galaxy`, `europa`, `orbit`, `mire`, `mire:drained`, `launch`, `future`, `jump`) previews a single scene.

## Deploying

The project is set up for Vercel:

```bash
npx vercel deploy --prod
```

Multiplayer needs no server of our own: players connect through public MQTT relays over secure WebSockets (see [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)).

## Look and flow

The game opens in the council chamber, with every envoy at the table and the galaxy in the great window.
The intro is a series of illustrated cutscenes, moving outside the ark, past the Lattice and down the nave to the council.
Each crisis opens on its vista, then cuts to the council with the crisis live in the window.
Dialogue sits in one box at the lower centre of the screen, in the style of a visual novel. The speaker steps forward, and nothing advances until you click.
Decisions replace that box in place.
After every power has answered, the seats light up with each answer and the consequence plays out as a cutscene.
The thousand-year ending ages the chamber itself.
Every scene is painted at 960×540 and snapped to the palette (Phlox, Verbena, Periwinkle, Atlantis, Phthalo).
Dev previews: `?scene=council`, `?scene=x-galaxy|x-exterior|x-corridor|x-garden|x-mire:drained|x-future:web`, `?people`.

## Project layout

```
src/
  game/     the rules: pure, deterministic, host-authoritative (no DOM)
            types, factions, map, orders, events (the four crises), ai, game (phases), future (endings, scores)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state sync, chat)
  art/      ink/  the illustrated pixel-art pipeline: vector painting snapped to one palette
                  (ink: shapes, cel shading, pixelate · pal · people: the cast · space: galaxy, ark,
                  crisis vistas, the future · interior: corridor, observatory · mire: the Mirrow forest)
            hd/council.ts  the council chamber: the hub scene, title screen and dialogue stage
            frame (the console bezel around the map), scenes/ (the strategy map)
  engine/   stage (canvas, scaling, transitions), paint (pixel primitives), audio (procedural WebAudio), tween, noise
  ui/       app (title, lobby), hud (console panels, buttons, dialogue), gameView (phase presentation)
tests/      rules tests
scripts/    local relay + multiplayer end-to-end test
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/AI.md](docs/AI.md) · [docs/ROADMAP.md](docs/ROADMAP.md)
