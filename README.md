# ELYSIUM

*First contact. A story-driven, online multiplayer pixel-art RPG.*

> **2240. Thirteen living ships wait at the edge of human space. How should humanity respond?**

You are one of five delegates woken aboard the council ship **Elysium**. Walk the ship, meet its very strange crew, earn **Power Points**, and spend them at the Council to decide how humanity answers: then live with that answer ten years later, and three hundred years after that.

**Play:** https://space-game-swart-kappa.vercel.app

- **Online, only real people play:** 1–5 delegates, room codes, no accounts, no AI seats. **Solo**, the other four delegates are played by AI: they explore, argue at the table, vote with their Power Points and make their own last decision.
- **No timers.** Every step waits for the delegates present. Everyone sees who is still playing, voting or deciding.
- **Drop out, come back.** A delegate who disconnects is waited for a little while, then the others carry on; **REJOIN** puts you back in your seat with your Power Points, items and notes.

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
| **Aboard** | Walk the decks. Talk to the crew, help them, look closely at things: discoveries, favours and clever dialogue earn Power Points (PP). Your **hidden gift** wakes the first time you explore. **GO TO THE COUNCIL**, then **TAKE YOUR SEAT** when you're done. |
| **Council** | Pick an option and commit as many PP as you like. Committed points are spent. The option with the most points wins. Ties go to the side with more delegates, then to the side whose delegates earned more PP in all, then to the Charter. Nobody sees a vote until every vote is in. |
| **Verdict** | Every vote, the totals and any tiebreak, then what the choice did, and the jump in time. |
| **2550** | The crisis, and a decision that is yours alone. |
| **Endings** | What the Council became, your own ending, and every delegate's fate. Secret alliances are revealed. |

**Talking** (**T**) is moderated by the host's rules: constructive talk earns a little PP; spam and insults cost PP and can mute you for a while. Whisper to one delegate from your notes (**Tab**), where you can also make and break **secret alliances** (forming one earns +1 once per era; allies who vote together and win earn more).

**Controls:** **WASD** / arrows (Shift to hurry) or click to walk. **E** talks and uses things. **T** speaks aloud. **Tab** opens your notes.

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
            types, characters (delegates, gifts), story (councils, eras, endings), world (the crew's dialogue, hotspots, discoveries),
            chat (moderation), game (phases, Power Points, tiebreaks, endings)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state sync, chat, player positions)
  world/    layout.json (rooms, doors, spots) · assets (loader, sprite drawing) · ship (walking, doors, NPCs)
            cast (where the crew and hotspots stand aboard) · councilShot (the chamber in session) · title
  art/      cinematic scenes (ink/contact.ts: the arrival, the cities, the frontier), portraits, emblems
  engine/   stage (canvas, scaling, transitions), paint (pixel primitives), audio (procedural WebAudio), tween, noise
  ui/       app (title, lobby), hud (dialogue box, choices), gameView (the story loop)
tests/      rules tests
scripts/    local relay, solo and multiplayer end-to-end play-tests
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)
