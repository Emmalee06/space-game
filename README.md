# ELYSIUM

*First contact. A story-driven, online multiplayer pixel-art RPG, about five minutes long.*

> **2240. Something has arrived at the edge of human space. How should humanity respond?**

You are the envoy of one of humanity's five factions aboard the ark **Elysium**, the ship where they meet. A mysterious group of 2,240 alien lifeforms has arrived near Earth's territory in space, asking to come in. The council decides, by secret vote, and then lives with the answer: ten years later, and three hundred years after that.

**Play:** https://space-game-swart-kappa.vercel.app

This is **not** a strategy game. There is no map, no empire and **no timer**. Every step waits for the players. It is a short story told as a decision tree, played by 1–5 people aboard one ship (empty seats are played by AI envoys).

- **Online first:** room codes, no accounts. You see each other walking the decks, speak aloud or whisper, make and break pledges, sabotage, and vote in secret.
- **Talking matters:** what you type in the chat is your public stance. The AI envoys can be won over by it, and at the vote you're held to it.
- **Influence decides the winner:** whoever holds the most influence in the solar system when the story ends wins.

---

## The story (the decision tree)

```
2240  SCENARIO 1  THE ARRIVAL ............................ ACCEPT THE ALIENS | REJECT THE ALIENS
2250  SCENARIO 2  ten years later
        A (accepted)  how should humans and aliens live together? ... EQUAL RIGHTS | HUMAN CONTROL
        B (rejected)  how should factions gain control of space? ..... COOPERATE | COMPETE
2550  SCENARIO 3  three hundred years later
        Outcome 1 (equal rights)  the extremist attack ........... PUNISH THE ATTACKERS | PROTECT THE FRAGILE PEACE
        Outcome 2 (human control) humanity loses control ......... no option: nobody survives
        Outcome 3 (cooperate)     a faction claims unguarded worlds  UNITE | ALLOW EXPANSION
        Outcome 4 (compete)       the weaker factions rise up .... NEGOTIATE | DESTROY THE REBELLION
                                  (who survives depends on influence)
```

Every node is its own decision in `src/game/story.ts`; branches are never merged.

- **Outcome 2** is deliberately bleak: the council has no vote left to take, and nobody aboard survives. The final board still shows where everyone stood.
- **Outcome 3:** before the final council, envoys earn territory (+1 influence each) by completing tasks aboard: the helm (chart a system), the reactor (power a colony) and the seed trays (seed a moon). The faction holding the most influence when 2550 begins is the one claiming unprotected planets.
- **Outcome 4:** the faction holding the most influence when 2550 begins is the dominant empire. At the end, the empire always survives; everyone else survives only with enough influence (at least the table's average if the rebellion is destroyed, or within 3 of it after a negotiation). The winner is whoever survives with the most influence.

## How a game works

```
2240 ARRIVAL ─▶ COUNCIL ─▶ REVEAL ─▶ +10 YEARS ─▶ ABOARD ─▶ COUNCIL ─▶ REVEAL ─▶ +300 YEARS ─▶ ABOARD ─▶ COUNCIL ─▶ REVEAL ─▶ ENDING & WINNER
```

| Step | What happens |
| --- | --- |
| **Cinematic** | A few painted shots set the scene (the fleet at the border, the cities, the frontier), with year labels and time jumps. |
| **Aboard** | Walk the ship. The crew, the visitors living aboard (in the accepted branch) and the other envoys each see things differently. Argue with an envoy, offer a pledge, read someone's sealed orders at the comms array, or open the council relay to make one vote vanish. Type in the chat (**T**) to say where you stand. **GO TO THE COUNCIL** takes you straight to the chamber. |
| **Council** | When everyone is seated, the council sits. The situation is put to the table, every envoy says where they stand, and you can vouch for or cast doubt on another envoy. Then the decision is put to you once, in one box: click an option, press its number, or type your answer in plain words and press Enter. Everyone votes in secret, and the story moves on only when every player has voted. The chat (**T**) is separate and never counts as a vote. The options say what the choice is, never what it will cause. |
| **Reveal** | Every vote is shown, then the result (ties go to the side holding more influence), pledges kept or broken, sabotage, anyone who said one thing and voted another, two envoys' reactions, and who gained or lost influence and why. Then the consequence plays out. |
| **Ending** | The outcome, the path you took, and the winner: everyone's influence with the hidden parts (sealed orders carried out, sabotage nobody saw) finally counted. |

**Influence.** Everyone starts at 5. Voting with the council (+2), calling it right in public (+1), winning an envoy over (+1), keeping a pledge (+1) and being vouched for (+1) raise it. Breaking a pledge (−1), being doubted (−1), arguing one way and voting the other (−2) and being caught sabotaging (−3) lower it. In 2550, the expanding power or empire gains 3 if it gets its way and loses 2 if it doesn't. Sealed orders carried out are worth +4 at the end.

**Controls:** **WASD** / arrows (Shift to hurry) or click to walk. **E** talks and uses things. **T** speaks aloud. **Tab** opens your notes.

## The factions

| Faction | Who | Envoy |
|---|---|---|
| **The Concord** | Earth's governments | Director Ines Varga |
| **Vanta Command** | The fleet | Admiral Halloran |
| **Halcyon Extraction** | The corporations | Chairman Quill |
| **The Freehold** | The outer colonies | Captain Ilse Marr |
| **The Archive** | Scholars and scientists | Archivist Tamsin Reyes |

KITE, the ship's mind, chairs the council. The crew are Bram (chief engineer), Dov (quartermaster) and Pell (deck security). The visitors are never named by humans: their envoy is Lumen-of-Many, and Oru and Nim live aboard if humanity lets them in.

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
| `npm run test:play` | One browser plays a full solo game, start to finish (needs `dev`). `node scripts/play-test.cjs <url> <players> <shotsDir> reject,compete` picks the branch every player votes for. |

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
            types, factions, story (the decision tree, every line of it), objectives (sealed orders), ai, game (phases, influence, winner)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state sync, chat, player positions)
  world/    layout.json (rooms, doors, spots) · assets (loader, sprite drawing) · ship (walking, doors, NPCs)
            cast (who is aboard, what they say, what each spot does) · councilShot (the chamber in session) · title
  art/      cinematic scenes (ink/contact.ts: the arrival, the cities, the frontier), portraits, emblems
  engine/   stage (canvas, scaling, transitions), paint (pixel primitives), audio (procedural WebAudio), tween, noise
  ui/       app (title, lobby), hud (dialogue box, choices), gameView (the story loop)
tests/      rules tests
scripts/    local relay, solo and multiplayer end-to-end play-tests
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/AI.md](docs/AI.md)
