# ELYSIUM

*A dark, story-driven multiplayer pixel-art game about the future of a civilization.*

**2240.** Thirteen living alien ships drift to the edge of Earth's territory and ask for shelter. Aboard the council ship **ELYSIUM**, up to five delegates are woken from cryo to decide what humanity answers, and they will wake again ten years later, and three hundred years later, to live with what they chose.

**Play:** https://space-game-swart-kappa.vercel.app

- **1–5 real players** online (room codes, no accounts). **No bots ever fill empty seats:** if two people join, two people play.
- **Explore the ship**: talk to its unusual crew, solve their problems, find secrets, earn **Power Points**.
- **Two Councils** where everyone spends Power Points on a vote. Then time jumps **10 years**, and **300 years**.
- **Four timelines, one final personal decision each, and personalized endings** for every delegate.
- About **5 minutes**. **No timers**: the group moves on together when everyone is ready.
- Every pixel and sound is generated in code.

![Title](docs/screenshots/title.png)
![Choose a delegate](docs/screenshots/characters.png)
![Exploring the ship](docs/screenshots/explore.png)
![Three players in the Council Hall](docs/screenshots/multiplayer.png)
![The Council votes, with chat](docs/screenshots/council.png)
![The reveal](docs/screenshots/verdict.png)
![2250: the ship has changed](docs/screenshots/era2.png)
![2550: the final decision](docs/screenshots/final.png)
![A personal ending](docs/screenshots/ending.png)
![Everyone's fates](docs/screenshots/fates.png)

---

## How a game works

```
Enter → Choose a delegate → Explore → Council (vote with PP) → 10-year jump
      → Explore the changed ship → Second Council → 300-year jump
      → Your final decision → Your ending + everyone's fates
```

Every player finishes the current phase before the group advances. The delegate list on the left shows everyone's status: **PLAYING**, **READY** (for Council), **VOTING**, **VOTED**, **DECIDING**, **DECIDED**, or **OFFLINE**.

### The story

```
2240 THE ARRIVAL ── accept ──▶ 2250 THE NEW NEIGHBOURS ── equal rights ─▶ 2550 THE SHARED CIVILIZATION   (punish the attackers / protect the peace)
                  │                                    └─ human control ─▶ 2550 THE ALIEN UPRISING       (resist / negotiate / cooperate)
                  └─ reject ──▶ 2250 THE SPACE RACE ──── cooperate ─────▶ 2550 THE INDEPENDENT ALLIANCE (unite against / allow the expansion)
                                                       └─ compete ──────▶ 2550 THE HUMAN DOMINION       (negotiate / destroy the rebellion)
```

Each era has its own cinematic scenes (the Europa border, human and Sela cities, the race for planets, occupied Earth, the Dominion) and the ship itself changes between eras: new chairs shaped for wings, protest flyers, stripped corridors, a security drone in the crawlspace.

### Power Points

| Source | How |
| --- | --- |
| **Exploration** | Hidden clues, glinting objects, a locked crawlspace, a password, a lever puzzle, a forbidden shelf. Rarer finds are worth more (common 1, uncommon 2, rare 3, legendary 5). Every find counts once per player; some relics can only be claimed by the first delegate to reach them. |
| **The crew** | Help them, understand them, and they help you: Zib the electric frog, Fluffy the six-winged horse, Motherboard (who forgot its password), the Mushroom Librarian, the Sad Little Planet, the Space Barber, Kettle the steward, and in later eras Ambassador Vess, General Goose and Pip. Some of them remember you ten years later. |
| **Chat** | Constructive messages earn a little (rate-limited, no farming). Cussing, abuse and harassment cost points and can mute you. **Persuasion** earns influence only when it actually changes someone's vote. Forming a secret alliance earns +1, and allies who vote together and win earn more. |

Chat is always open (press **T**), including during Councils. Chat never casts a vote: votes have their own **CAST VOTE** button.

### Councils

Pick an option and commit any number of your Power Points (committed points are spent). **The option with the most points wins.** For example: A votes Accept with 5, B Reject with 3, C Accept with 2, D Reject with 1 → Accept 7, Reject 4 → Accept wins.

Votes stay secret until everyone has voted, then the reveal shows every vote. **Ties** are settled fairly, never randomly: the side with more delegates wins; if still tied, the side of the most influential delegate wins; if still tied, the Charter's default applies.

### The five delegates

| Delegate | Personality | Hidden gift (revealed in play) |
| --- | --- | --- |
| **JUNO** | The Friendly One | Extra hints and secret dialogue; +1 more whenever she helps someone |
| **MIMI** | The Smart One | Reads codes and patterns, hacks machines, sees the live vote totals at Council |
| **NIX** | The Trickster | Can pickpocket up to 2 PP from someone in the same room, once per era; 1 in 3 chance of being caught |
| **VERA** | The Oracle | Incomplete visions of what each choice might lead to |
| **LUNA** | The Charmer | Charms and distracts the crew, special dialogue, slips past threats |

The selection screen shows only name, portrait and personality; the gift is revealed with an animation the first time you explore. NPCs only offer gift options for the delegates actually in the session.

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
| `npm test` | Rules tests: all branches, ties, secrecy, persuasion, anti-farming, chat moderation, 200 random games |
| `npm run relay:local` | Start a local multiplayer relay on `ws://localhost:8899` |
| `npm run test:mp` | Three browser players play a full online game against the local relay, one of them disconnecting and rejoining (needs `dev` and `relay:local` running) |

**Testing multiplayer yourself:** open several windows with `?broker=ws://localhost:8899` while `npm run relay:local` runs, or use `?net=local` to play between tabs of one browser.

**Dev tools:** `?gallery` shows every portrait. `?scene=room:hall:A` (any room, variant `e1`/`A`/`B`), `?scene=city:attack`, `?scene=race:dominion`, `?scene=europa`, `?scene=jump`… preview a single scene.

## Deploying

```bash
npx vercel deploy --prod
```

Multiplayer needs no server of our own: players connect through public MQTT relays over secure WebSockets (see [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)).

## Project layout

```
src/
  game/     the rules: pure, deterministic, host-authoritative (no DOM)
            types, characters, story (councils, finals, endings), world (rooms, hotspots, NPC dialogue,
            interactions), chat (moderation), game (the referee: actions, phases, votes, endings)
  net/      transport (MQTT / tabs / offline) and room (lobby, host referee, state + private views, chat, positions, rejoin)
  art/      procedural pixel art: cast portraits, ship rooms and NPCs, timeline scenes, space, frame (the console)
  engine/   stage (canvas, scaling, transitions), paint, audio (procedural WebAudio), tween, noise
  ui/       app (title, character select, lobby, rejoin), hud (console), gameView (phases), cinema, chatDock
tests/      rules tests
scripts/    local relay + multiplayer end-to-end test
```

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/ROADMAP.md](docs/ROADMAP.md)
