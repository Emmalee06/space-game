# ELYSIUM

*First contact. A story-driven, online multiplayer pixel-art RPG.*

> **2240. Thirteen living ships wait at the edge of human space. How should humanity respond?**

You are one of five delegates woken aboard the council ship **Elysium**. Walk the ship, meet its very strange crew, earn **Influence Points**, and spend them at the Council to decide how humanity answers: then live with that answer ten years later, and three hundred years after that.

**Play:** https://space-game-swart-kappa.vercel.app

- **Online, only real people play:** 1–5 delegates, room codes, no accounts, no AI seats. **Solo**, the other four delegates are played by AI: they explore, argue at the table, vote with their Influence Points and make their own last decision.
- **Time aboard.** You have two and a half minutes to explore before the first Council convenes, and two minutes in later eras (the clock is the host's, so everyone sees the same time). Take your seat early and you wait in the chamber for the others. Voting and deciding wait for everyone present.
- **Say what you decide.** The Council has two boxes: **World Chat**, where everyone talks it over, and **Final Decision**, where you type your decision in your own words. The game reads it and asks again if it is unclear. Only the Final Decision box counts. No options are listed.
- **Drop out, come back.** A delegate who disconnects is waited for a little while, then the others carry on; **REJOIN** puts you back in your seat with your Influence Points, items and notes.

---

## The story

```
2240  THE FIRST COUNCIL ......................... ACCEPT THE ALIENS | REJECT THE ALIENS
2250  A (accepted)  THE NEW NEIGHBOURS .......... EQUAL RIGHTS | HUMAN CONTROL
      B (rejected)  THE SPACE RACE .............. COOPERATE | COMPETE
2550  A1 the shared civilization, an extremist attack ... PUNISH THE ATTACKERS | PROTECT THE PEACE
      A2 the alien uprising ..................... RESIST | NEGOTIATE | COOPERATE
      B1 a faction claims unguarded worlds ...... UNITE | ALLOW EXPANSION
      B2 the weaker factions rise up ............ NEGOTIATE | DESTROY THE REBELLION
```

The two Councils decide the world. The 2550 decision is personal: every delegate makes it alone, and it decides their own ending inside the future the Council built.

## How a game works

```
2240 ARRIVAL ─▶ ABOARD ─▶ COUNCIL ─▶ VERDICT ─▶ +10 YEARS ─▶ ABOARD ─▶ COUNCIL ─▶ VERDICT ─▶ +300 YEARS ─▶ YOUR DECISION ─▶ ENDINGS
```

| Step | What happens |
| --- | --- |
| **Aboard** | Two and a half minutes on the clock the first time, two minutes after that. Walk the decks (the map in the corner shows the ship, signs point to the Council). Talk to the crew, help them, look closely at things that glimmer: discoveries, favours and clever dialogue earn Influence Points (IP). Your **hidden gift** wakes the first time you explore. Take your seat in the Council chamber when you're done, or be called there when time runs out. |
| **Council** | Talk it over in World Chat. Then type what you decide in the Final Decision box ("let them dock", "we fight") and how much IP to stake (a number, or "all in"); press Enter, check how it was read, Enter again to confirm. Committed points are spent. The option with the most points wins. Ties go to the side with more delegates, then to the side whose delegates earned more IP in all, then to the Charter. Nobody sees a vote until every vote is in. |
| **Verdict** | Every vote, the totals and any tiebreak, then what the choice did, and the jump in time. |
| **2550** | The crisis, and a decision that is yours alone. |
| **Endings** | What the Council became, your own ending, and every delegate's fate. Secret alliances are revealed. |

**Talking** (**T** or **Enter**) opens the chat and its history. The last five messages show on screen and fade a few seconds after the latest. Chat is moderated by the host's rules: constructive talk earns a little IP; spam and insults cost IP and can mute you for a while. Whisper to one delegate from your notes (**Tab**), where you can also make and break **secret alliances** (forming one earns +1 once per era; allies who vote together and win earn more).

**Controls:** **WASD** / arrows (Shift to hurry) or click to walk. **E** talks and uses things. **T** or **Enter** speaks aloud. **Tab** opens your journal (your profile, discoveries and notes). A few short tips explain the rest the first time you play.

## The delegates

| | Title | Hidden gift (revealed aboard) |
|---|---|---|
| **JUNO** | The Friendly One | Creatures trust you: ♥ options, secret dialogue, extra reward for helping. |
| **MIMI** | The Smart One | ⌘ options to analyse clues and hack machines; sees the running vote totals. |
| **NIX** | The Trickster | Pick a pocket once per era (✂), and pick locks. Sometimes gets caught. |
| **VERA** | The Oracle | Senses echoes (◉) and sees incomplete visions of every option. |
| **LUNA** | The Charmer | ✦ options to charm, distract and talk out of trouble. |

## The crew

**Zib** the electric frog (stuck in a capacitor in engineering), **Fluffy** the six-winged horse and **the Space Barber** (the garden), **Motherboard** the ship's embarrassed mainframe (the bridge), **the Mushroom Librarian** (the concourse), **the Sad Little Planet** (the observatory), **Kettle** the steward (the council chamber), and someone hiding in the sealed crew quarters. Who else is aboard, and what everyone says, changes with what the Council decided.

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
| `npm run test:mp` | Three browser players play a full online game against the local relay; one drops out and rejoins (needs `npx vite --port 5199` and `relay:local` running) |
| `npm run test:play` | One browser plays a full solo game, start to finish (needs `npx vite --port 5199`). `SHOTS=<dir>` saves screenshots. |

**Testing multiplayer yourself:**
- Open several windows with `?broker=ws://localhost:8899` while `npm run relay:local` is running.
- Or, with no relay at all, use `?net=local` to play between tabs of the same browser.

**Dev tools:** `?ship=<room>&x=<pos>` previews a room of the ship with its cast (`concourse`, `bridge`, `council`, `observatory`, `lower`, `quarters`, `engineering`, `garden`). `?scene=title`, `?scene=shot:wide|shoulder|window`, `?scene=closeup:<who>`, and `?scene=arrival|city|frontier[:mode]|galaxy|exterior` preview single scenes (e.g. `?scene=city:rebellion`).

## Deploying

The project is set up for Vercel:

```bash
npx vercel deploy --prod
```

Multiplayer needs no server of our own: players connect through public MQTT relays over secure WebSockets (see [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)).

**Reading typed votes.** The game reads what delegates type with a matcher that runs in the browser. When it is unsure, it can ask Claude through the serverless function `api/interpret.ts`, which only works if the deployment has an `ANTHROPIC_API_KEY` environment variable (Vercel → Project → Settings → Environment Variables). Without the key everything still works: unclear answers are simply asked again. The endpoint has no login, so anyone who finds it can spend the key's credit: set a spending limit on the key, or leave the key out.

## The pixel art

All game art lives in `public/assets/` as PNG sprite sheets and layered room images, with Aseprite-style JSON (frames, durations, tags) next to them. The editable sources are layered `.ase` files in `art/source/`, which open in Aseprite, LibreSprite or Pixelorama.

| What | Size | Files |
| --- | --- | --- |
| Rooms | 480–960 × 270, four layers each: `sky` (parallax 0.15), `room`, `light` (additive, flickers), `fore` (parallax 1.25) | `public/assets/rooms/<room>/` + `art/source/rooms/<room>.ase` |
| Characters | 48×64 frames: idle (4 frames) and walk (8 frames) facing side, front and back | `public/assets/sprites/<who>.png/.json` + `art/source/sprites/<who>.ase` |
| Title | layered space vista: a planet's limb, its sun and the Elysium | `public/assets/title/` + `art/source/title.ase` |
| Council chamber | 520 × 270, six layers: `sky` (Earth through the rose window), `back`, `shafts`, `table`, `light`, `fore`, plus `chamber.json` (seats, hologram) | `public/assets/rooms/chamber/` |
| Arrival in orbit | 520 × 270: `sky`, `earth`, `station`, `light`, and `ships.png` (the fleet and pickets, three frames each) | `public/assets/scenes/orbit/` |
| Cutscenes | 560 × 270 plates that drift past each other in parallax, each farther plate pulled toward the colour of the air (`art/lib/depth.py`), with dithered mist between them: **galaxy** (`sky`, `dust`, `world`, `fore`), **exterior** (the Elysium: `sky`, `giant`, `ship`, `light`, `fore`), **city** (four lights, `night`/`dawn`/`ember`/`cold`, each with `sky`, `far`, `mid`, `near`, `light`; shared `fore`, `mist`, `wall`, `bloom`, `sprites`) and **frontier** (`calm`/`war` skies and dust; `worlds`, `rocks`, `belt`, `fore`, `light`, `sprites`), each with a JSON of positions | `public/assets/scenes/<scene>/` |

Everything uses one palette built from Phlox `#CAA9F3`, Verbena `#B37AD4`, Periwinkle `#7997E6`, Atlantis `#206ABC` and Phthalo Blue `#0E155E`, with hue-shifted ramps, ordered dithering and a separate emissive light layer.

**Tools.** Aseprite, LibreSprite and Pixelorama are **not installed** in the cloud environment this was built in (none are in its package manager, and their download sites are blocked by its network). So the art was authored with Python scripts that paint pixel by pixel at native resolution and write PNG, JSON and layered `.ase` files:

```bash
pip install pillow numpy
cd art
python3 title.py
python3 rooms.py
python3 sprites.py
python3 chamber.py
python3 orbit.py
python3 galaxy.py
python3 exterior.py
python3 city.py
python3 frontier.py
```

To edit the art by hand, install one of these on your own computer and open the `.ase` files in `art/source/`:
- **Aseprite** (paid, or build it free from source): https://www.aseprite.org
- **LibreSprite** (free fork of old Aseprite): https://libresprite.github.io
- **Pixelorama** (free, open source): https://orama-interactive.itch.io/pixelorama

Export the layers back to `public/assets/` with the same file names (rooms: one PNG per layer; sprites: a horizontal sheet with JSON in Aseprite's "array" format).

## Project layout

```
art/        the pixel-art pipeline (Python): lib/ (palette, painter, .ase writer, room kit),
            rooms.py, sprites.py, title.py, chamber.py, orbit.py, galaxy.py, exterior.py, city.py, frontier.py,
            source/ (editable .ase files)
api/        interpret.ts: optional serverless reader for typed Council decisions
public/assets/  exported PNG + JSON used by the game
src/
  game/     the rules: pure, deterministic, host-authoritative (no DOM)
            types, characters (delegates, gifts), story (councils, eras, endings), world (the crew's dialogue, hotspots, discoveries),
            chat (moderation), game (phases, the exploration clock, Influence Points, tiebreaks, endings)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state sync, chat, player positions)
  world/    layout.json (rooms, doors, spots) · assets (loader, sprite drawing) · ship (walking, doors, NPCs)
            cast (where the crew and hotspots stand aboard) · councilShot (the chamber in session) · signs · title
            cutscenes: orbit (the arrival) · space (the galaxy, the Elysium) · city · frontier · cine (shared effects)
  art/      the portraits (ink/people.ts)
  engine/   stage (canvas, scaling, transitions), paint (pixel primitives), audio (procedural WebAudio), tween, noise
  ui/       app (title, lobby), hud (dialogue box, choices), gameView (the story loop), decide + interpret (typed votes),
            councilPanel, chat, shipmap, journal, onboarding, fx (discoveries, speech bubbles)
tests/      rules tests
scripts/    local relay, solo and multiplayer end-to-end play-tests
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)
