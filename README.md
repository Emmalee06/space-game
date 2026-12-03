# ELYSIUM

*A council in the dark. A multiplayer pixel-art RPG on a spaceship.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

3–5 players walk around the starship *Elysium* as four characters with different abilities. You claim sectors of space from consoles on the ship, talk to the crew, make and break alliances, sabotage each other, and meet in the council chamber to vote when the bell rings. Whoever controls the most space at the end wins. Everyone shares the tension meter, though, and if it reaches 100 everyone loses.

About **5 minutes** per game: a cinematic intro, two chapters each with a council vote and a cutscene, then an ending cinematic and a scoreboard. All pixel art and sound is generated in code.

> The story in `src/content/scenario.ts` is a **placeholder**. The script wasn't in the material we received. It's kept short and structured so the real script can replace it without code changes. See [docs/REHAUL_PLAN.md](docs/REHAUL_PLAN.md).

![Title](docs/screenshots/title.png)
![Lobby and character select](docs/screenshots/lobby.png)
![Exploring the ship](docs/screenshots/ship.png)
![Per-character NPC dialogue](docs/screenshots/dialogue.png)
![Council ballot](docs/screenshots/council.png)
![Chapter result cutscene](docs/screenshots/result.png)
![Scoreboard](docs/screenshots/scoreboard.png)

---

## How a game works

```
INTRO ─▶ CHAPTER 1 (explore 90s) ─▶ COUNCIL ─▶ cutscene ─▶ CHAPTER 2 (explore 70s) ─▶ COUNCIL ─▶ cutscene ─▶ ENDING + scoreboard
```

| | |
| --- | --- |
| **Explore** | Walk the ship (WASD / arrows). Nine rooms, each with a purpose. Five consoles each control a **sector of space**: hold **E** at one to claim it. Held sectors earn **Control** every second. |
| **Abilities** | **1 / 2 / 3** use your character's abilities, and **4** uses a team-up power. Each one is a real mechanic: overpower a console, shield yourself, hack the archive door, build a booster, repair sabotage, disguise yourself, sabotage a rival's console, and so on. |
| **NPCs** | 22 crew members wander the ship. What they say depends on which character you're playing, and ability-gated options (Intimidate, Hack, Befriend, Negotiate, Manipulate) get you intel, support or favours. |
| **Social** | **E** on another player lets you offer an alliance, and an alliance unlocks a combined power. **Enter** opens proximity chat: only people near you see your speech bubble. **J** opens your journal (secret agenda, abilities, intel). |
| **Hidden** | Everyone has a **secret agenda** worth bonus Control. Sabotage is anonymous unless a camera, Mop the janitor or the security log catches you. |
| **Council** | A secret ballot. Some options appear only for certain characters or for players who found the right intel. You can also **accuse** someone. If the evidence holds, they lose Control, and if it doesn't, the accusers lose Control. |
| **Tension** | Grabbing, overpowering and sabotage raise it, and diplomacy lowers it. If it reaches 100, there's a breach and the game ends for everyone. |

### The characters

| | Strong at | Abilities |
| --- | --- | --- |
| **Vera**, the Fighter | Military conflicts, territorial disputes | Overpower · Shield · Intimidate |
| **Milo**, the Smart One | Technical emergencies, discoveries | Hack · Invent · Repair |
| **Sol**, the Friendly One | Negotiations, civilian crises | Befriend · Unite · Negotiate |
| **Nix**, the Deceptive One | Political scandals, secret deals | Disguise · Sabotage · Manipulate |

Each chapter scales every character's Control by the advantage table on the character sheet (High ×1.5 / Medium ×1 / Low ×0.6).

---

## Running it

You need **Node.js 18+**.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build into `dist/` |
| `npm test` | Rules tests: privacy, abilities, dialogue gating, councils, endings, and 300 random 1–5 player games |
| `npm run relay:local` | Local multiplayer relay on `ws://localhost:8899` |
| `npm run test:mp` | **Three real browsers play a whole game** against the local relay (starts the relay and dev server if needed; about 4 minutes) |

### Testing multiplayer yourself

1. Run `npm run relay:local` in one terminal and `npm run dev` in another.
2. Open `http://localhost:5173/?broker=ws://localhost:8899` in 3–5 windows. Use separate browser profiles or private windows so each window gets its own player.
3. One window clicks **Host a game**, and the others type the room code and click **Join** (or use **Copy invite link**).

You can also skip the relay and open several tabs of the same browser with `?net=local`, which uses a BroadcastChannel between tabs. **Try it alone** plays offline.

Without `?broker=`, the game connects through public MQTT relays over secure WebSockets, so players on different machines can play with no server of our own. See [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md).

## Deploying

It's a static site, already set up for Vercel:

```bash
npx vercel deploy --prod
```

No environment variables are needed. For private matches (where hidden information can't be read from the relay by a player with devtools) and for reliability, run your own relay. See [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md).

## Project layout

```
src/
  content/   data only: characters & abilities, NPCs & dialogue, scenario (chapters, ballots, agendas, endings)
  world/     the ship map: rooms, doors, consoles, objects, collision
  sim/       host-authoritative rules (pure, no DOM, unit-tested) and shared types
  net/       transport (MQTT / tabs / offline) and room (lobby, positions, referee, private messages, chat)
  client/    in-game view (movement, camera, interaction, rendering) and cutscenes
  art/       procedural pixel art: ship interior, character & NPC sprites, sky, planets, ships
  engine/    full-screen pixel renderer, paint primitives, audio, noise
  ui/        title, lobby & character select, HUD, dialogue, council, scoreboard
tests/       rules tests
scripts/     local relay, multiplayer end-to-end test
```

More: [docs/REHAUL_PLAN.md](docs/REHAUL_PLAN.md) (audit, architecture, open questions) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/ROADMAP.md](docs/ROADMAP.md)
