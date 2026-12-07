# ELYSIUM

*Sovereignty in a shared sky. A story-driven, online multiplayer pixel-art RPG.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

Five powers share one solar system and one web of satellites, the **Lattice**, which guides every ship and carries every voice. It was built to keep everyone safe. Anything that can keep you safe can also be aimed.

You are one power's **envoy** aboard the ark **Elysium**, the ship where the five powers meet. Walk its decks, talk to its crew and the other envoys, lobby, negotiate and read the terminals. When a crisis comes, take your seat in the council chamber and answer it. Then, after one decade, the game jumps **a thousand years** ahead to show what everyone did with it.

**Play:** https://space-game-swart-kappa.vercel.app

This is **not** a strategy game. There is no map, no empire, no resources and no timer. It is a short story told in four scenarios, each around five minutes long, that you and up to four other people play together aboard one ship.

- **Online first:** 1–5 players with room codes and no accounts. You see each other walking the decks, talk aloud or whisper, make and break pledges, and vote in secret. Empty seats are played by AI envoys, who walk the ship too.
- **A walkable ship:** concourse, bridge, council chamber, observatory, crew ring, crew quarters, engineering and garden, joined by doorways, halls and a lift. The crew and envoys move around it and each know a different side of the crisis.
- **A council you sit in:** the chamber is a scene, with every member at the table. Dialogue appears in one box at the bottom centre; your choices replace the box and the others react.
- **Consequences you see:** the outcome plays as a cinematic, and then the ship itself changes (alerts, darkness, who still comes to the table).

![Title](docs/screenshots/title.png)
![Aboard the Elysium](docs/screenshots/aboard.png)
![The council chamber](docs/screenshots/council.png)
![Speaking in council](docs/screenshots/closeup.png)
![Year 3300](docs/screenshots/ending.png)

---

## How a game works

```
SCENARIO INTRO ─▶ EXPLORE & DISCUSS ─▶ COUNCIL MEETING ─▶ DECISIONS ─▶ CONSEQUENCES ─▶ NEXT SCENARIO
                                            (four scenarios, 2291–2300, then +1000 years)
```

**Controls:** walk with **WASD** or the arrow keys (hold **Shift** to hurry), or click where you want to go. **E** or **Enter** talks, uses things and goes through doors. **Tab** opens your notes (pledges, your sealed orders). Online, **T** speaks to everyone.

| Step | What happens |
| --- | --- |
| **Scenario intro** | A short cinematic of the crisis: an unknown fleet at Europa, the Lattice's targeting keys, Mire's ocean, a launch from the Foundry. |
| **Explore & discuss** | Walk the ship. The crew each have a perspective on the crisis; the other envoys can be found around the decks. Lobby them, offer pledges to vote together, or scheme: the comms array on the bridge reads one envoy's sealed orders, and the relay in engineering can make one vote never arrive. When you are ready, take your seat in the council chamber. |
| **Council meeting** | When every envoy is seated, the council sits. The crisis is put to the table, everyone speaks (argue for or against a course, vouch for or cast doubt on another envoy, ask everyone to slow down, or listen), and pledges are offered across the table. |
| **Decisions** | Everyone votes in secret. There is no timer, and nothing about the outcome is shown before the vote. |
| **Consequences** | Each seat's vote is revealed, pledges are shown kept or broken, any vote that never arrived is exposed, the outcome plays out as a cinematic, and the ship changes. |
| **+1000 years** | The shared future, the ending, and everyone's sealed orders opened at last. |

**Sealed orders.** Each envoy gets a secret agenda from their government (open the door to the refugees, or close it; hold the Lattice, share it, or blind it; drill Mire or protect it; no one dies, or make an example). Nobody else sees yours until the end.

## Aboard the Elysium

| Deck | Room | What's there |
| --- | --- | --- |
| 1 | **Concourse** | The main hall: the council doors, portholes, the lift. |
| 1 | **Bridge** | The helm and the comms array (intercept one envoy's orders, once). Ilse, the navigator. |
| 1 | **Council Chamber** | The round table and the rose window. Take your seat here. |
| 1 | **Observatory** | The telescope shows the current crisis. |
| 2 | **Crew Ring** | The lower hall. Pell, deck security. |
| 2 | **Crew Quarters** | Your bunk and the letters from home (your sealed orders). Dov, the quartermaster. |
| 2 | **Engineering** | The reactor and the council relay (make one vote vanish, once). Bram, the chief engineer. |
| 2 | **Garden** | Seed trays and a still pool of Mire water. Nim, a Mirrow gardener. |

## The powers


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
| `npm run test:play` | One browser plays a full solo game, start to finish (needs `dev`) |

**Testing multiplayer yourself:**
- Open several windows with `?broker=ws://localhost:8899` while `npm run relay:local` is running.
- Or, with no relay at all, use `?net=local` to play between tabs of the same browser.

**Dev tools:** `?ship=<room>&x=<pos>` previews a room of the ship with its cast (`concourse`, `bridge`, `council`, `observatory`, `lower`, `quarters`, `engineering`, `garden`). `?scene=title`, `?scene=shot:wide|shoulder|window`, `?scene=closeup:<who>`, and `?scene=europa|orbit|mire|launch|galaxy|exterior` preview single scenes.

## Deploying

The project is set up for Vercel:

```bash
npx vercel deploy --prod
```

Multiplayer needs no server of our own: players connect through public MQTT relays over secure WebSockets (see [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)).

## The pixel art

All game art lives in `public/assets/` as PNG sprite sheets and layered room images, with Aseprite-style JSON (frames, durations, tags) next to them. The editable sources are layered `.ase` files in `art/source/`, which open in Aseprite, LibreSprite or Pixelorama.

| What | Size | Files |
| --- | --- | --- |
| Rooms | 480–960 × 270, four layers each: `sky` (parallax 0.15), `room`, `light` (additive, flickers), `fore` (parallax 1.25) | `public/assets/rooms/<room>/` + `art/source/rooms/<room>.ase` |
| Characters | 48×64 frames: idle (4 frames) and walk (8 frames) facing side, front and back | `public/assets/sprites/<who>.png/.json` + `art/source/sprites/<who>.ase` |
| Title | layered space vista | `public/assets/title/` + `art/source/title.ase` |

Everything uses one palette built from Phlox `#CAA9F3`, Verbena `#B37AD4`, Periwinkle `#7997E6`, Atlantis `#206ABC` and Phthalo Blue `#0E155E`, with hue-shifted ramps, ordered dithering and a separate emissive light layer.

**Tools.** Aseprite, LibreSprite and Pixelorama are **not installed** in the cloud environment this was built in (none are in its package manager, and their download sites are blocked by its network). So the art was authored with Python scripts that paint pixel by pixel at native resolution and write PNG, JSON and layered `.ase` files:

```bash
pip install pillow numpy
cd art
python3 title.py
python3 rooms.py
python3 sprites.py
```

To edit the art by hand, install one of these on your own computer and open the `.ase` files in `art/source/`:
- **Aseprite** (paid, or build it free from source): https://www.aseprite.org
- **LibreSprite** (free fork of old Aseprite): https://libresprite.github.io
- **Pixelorama** (free, open source): https://orama-interactive.itch.io/pixelorama

Export the layers back to `public/assets/` with the same file names (rooms: one PNG per layer; sprites: a horizontal sheet with JSON in Aseprite's "array" format).

## Project layout

```
art/        the pixel-art pipeline (Python): lib/ (palette, painter, .ase writer, room kit),
            rooms.py, sprites.py, title.py, source/ (editable .ase files)
public/assets/  exported PNG + JSON used by the game
src/
  game/     the rules: pure, deterministic, host-authoritative (no DOM)
            types, factions, scenarios (the four crises), agendas (sealed orders), ai, game (phases), future (endings)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state sync, chat, player positions)
  world/    layout.json (rooms, doors, spots) · assets (loader, sprite drawing) · ship (walking, doors, NPCs)
            cast (who is aboard, what they say, what each spot does) · councilShot (the chamber in session) · title
  art/      cinematic scenes for the crises and the future
  engine/   stage (canvas, scaling, transitions), paint (pixel primitives), audio (procedural WebAudio), tween, noise
  ui/       app (title, lobby), hud (dialogue box, choices), gameView (the scenario loop)
tests/      rules tests
scripts/    local relay, solo and multiplayer end-to-end play-tests
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/AI.md](docs/AI.md)
