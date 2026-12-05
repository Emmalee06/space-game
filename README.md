# ELYSIUM

*A council in the dark. A multiplayer pixel-art RPG on a spaceship.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

2–4 players walk around the starship *Elysium* as four characters: **Vera** the Fighter, **Mimi** the Smart One, **Juno** the Friendly One and **Nix** the Deceptive One. Seats nobody picks are played by AI, so there are always four at the table. You claim sectors from consoles, talk to the 25 people on board, make (and break) deals, scheme in secret, and call the council when you're ready. One player wins. The future you all made together is separate from that.

There is **no timer**. The game moves on when the players do: the council meets once everyone has pressed **C** (Call the council), the ballot opens once you've read the council's scene, and every line of dialogue, cutscene and ending waits for you to click it (or press E / Space / Enter). Every cutscene has a **Skip** button. Three chapters, ten years apart (2186, 2196, 2206), follow one story: ice found on Luma, a moon nobody is allowed to touch. All pixel art and sound is generated in code.

![Title](docs/screenshots/title.png)
![Lobby and character select](docs/screenshots/lobby.png)
![Exploring the ship](docs/screenshots/ship.png)
![Per-character NPC dialogue](docs/screenshots/dialogue.png)
![Council ballot](docs/screenshots/council.png)
![Chapter result cutscene](docs/screenshots/result.png)
![Final rankings](docs/screenshots/scoreboard.png)

---

## How a game works

```
INTRO ─▶ [ EXPLORE ─▶ GATHER ─▶ COUNCIL ─▶ chamber reaction ─▶ outside ─▶ TEN YEARS LATER ] ×3 ─▶ ENDING
```

| | |
| --- | --- |
| **Explore** | Walk the ship (WASD / arrows). Five consoles each control a **sector**: hold **E** to claim one. Held sectors earn **Influence**. Doors can be locked by what the council decided (a security zone, a members-only lab). |
| **Calling the council** | Press **C** (or the button at the top of the screen) when you're ready. The council meets once every human player is ready; press C again to take it back. AI players never hold the table up. |
| **Abilities** | **1 / 2 / 3** use your character's abilities. **4** opens team-ups. **J** opens your journal (goals, deals and evidence, what you know). **Enter** to talk to people nearby. Dialogue abilities (Intimidate, Hack, Befriend, Negotiate, Manipulate) unlock options with the crew. |
| **People** | 25 NPCs, each reacting differently to each character. Box, guarding the archive, gives Vera, Mimi, Juno and Nix completely different choices. NPCs remember what they've seen, can be won over, and reappear changed after each ten-year jump. |
| **Team-ups** | Offer an alliance (E on a player), then a team-up: both must accept, and you agree a split of the shared pot first. It's paid at the next council. Until then it's a promise, and it can be broken. |
| **Schemes** | Secret actions through NPCs (leaks, jammed comms, redirected mail, rumours, sabotage, copied research, edited camera logs…). Limited per chapter. They can leave evidence: cameras, NPC memories, Mop. |
| **Council** | Everyone walks to the chamber and sits (or presses **C** to be shown to their seat). Bell, Tank, Bread and Miso play a short scene that you click through at your own pace, then each player can propose, back, oppose, accuse or defend, then cast a secret ballot. A proven accusation exposes a schemer, and a false one backfires. The chamber reacts, the hologram changes, and you see what the decision did outside. |
| **Ending** | Personal moments → one thousand years later, showing what your decisions did (Shared, Guarded, Subscribed, Separate or Rebuilding) → an object from the game in a museum → **only then** the winner → the final screen: rankings with each player's objective, the future you made, and tabs for every secret and the legacies. Play again / Back to lobby. |

Your **public goal** is known to everyone. Your **private objective** is dealt at random and only you see it. Hidden information (objectives, intel, evidence, votes) is sent only to the player it belongs to.

### The characters

| | Looks | Abilities |
| --- | --- | --- |
| **Vera**, the Fighter (she) | Short white hair, oversized mechanical arm, red military jacket, heavy boots | Overpower · Shield · Intimidate |
| **Mimi**, the Smart One (he) | Messy orange hair, big goggles, two giant floating robotic hands | Hack · Invent · Repair |
| **Juno**, the Friendly One (she) | Oversized colourful coat, mechanical halo, three floating robots | Befriend · Unite · Negotiate |
| **Nix**, the Deceptive One (he) | Long black coat, one mechanical eye, floating masks, a shadow of his own | Disguise · Sabotage · Manipulate |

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
| `npm test` | Rules tests: privacy, the Box options, schemes and evidence, team-up splits, world changes, and full games played by bots |
| `npm run relay:local` | Local multiplayer relay on `ws://localhost:8899` |
| `npm run test:mp` | **Three real browsers plus one AI seat play a whole game** against the local relay, then Replay and Return to lobby (starts the relay and dev server if needed; about 2 minutes) |

### Testing multiplayer yourself

1. Run `npm run relay:local` in one terminal and `npm run dev` in another.
2. Open `http://localhost:5173/?broker=ws://localhost:8899` in 2–4 windows. Use separate browser profiles or private windows so each window gets its own player.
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
  art/       procedural pixel art: characters (chars.ts), NPCs (sprites.ts), council chamber & world changes (chamber.ts), ship, sky
  sim/bots   the AI players that fill empty seats
  engine/    full-screen pixel renderer, paint primitives, audio, noise
  ui/        title, lobby & character select, HUD, dialogue, council statements & ballot, reveal
tests/       rules tests
scripts/     local relay, multiplayer end-to-end test
dev/         art preview page (npm run dev, then /dev/preview.html)
```

More: [docs/REHAUL_PLAN.md](docs/REHAUL_PLAN.md) (audit, architecture, open questions) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) · [docs/ROADMAP.md](docs/ROADMAP.md)
