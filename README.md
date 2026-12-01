# ELYSIUM

*A short, cinematic pixel-art story about a shared sky.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

Humanity has spread across the solar system, and every world depends on the **Lattice**, a web of satellites that guides ships, warns of storms and carries every voice. It was built to keep everyone safe. Anything that can keep you safe can also be aimed.

You are the new **Warden of the Lattice**. You make four decisions. Then the game jumps **a thousand years** into the future to show you what they became.

- About **5 minutes**, single-player, best with sound
- **4** decisions with no "right" answer, one of them on a 9-second clock
- **7** possible futures, none of them simply good or bad
- Civilizations that react to the *kind* of leader you are and remember what you did
- Every pixel and every sound is generated in code. There are no image or audio files.

**Play:** https://space-game-swart-kappa.vercel.app

![Title](docs/screenshots/title.png)
![An unknown fleet at Europa](docs/screenshots/europa.png)
![The system reacts](docs/screenshots/news.png)
![Mire, home of the Mirrow](docs/screenshots/mire.png)
![The council chamber](docs/screenshots/council.png)
![Nine seconds](docs/screenshots/crisis.png)
![How they remember you](docs/screenshots/chronicle.png)

---

## Running it locally

You need **[Node.js](https://nodejs.org/) 18+**.

```bash
git clone https://github.com/Emmalee06/space-game.git
cd space-game
npm install
npm run dev
```

Then open the URL it prints (usually http://localhost:5173).

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Play **every** path through the story (320 of them) and check all 7 endings are reachable |

**Dev tools:** add `?gallery` to the URL to see every planet, portrait and ship. Add `?scene=bridge` (or `galaxy`, `orbit`, `europa`, `council`, `mire`, `mire:drained`, `world:foundry`, `future`, `jump`, `bridge:alert`) to preview a single scene.

**Controls:** click/tap or Space/Enter to advance. Use the arrow keys or 1–4 to choose. Use the ♪ button to mute.

## Deploying

The project is set up for Vercel (`vercel.json`, Vite preset). It's currently deployed manually:

```bash
npx vercel deploy --prod
```

## The cast

| | |
|---|---|
| **KITE** | Your adjutant. An old cargo-navigation drone. Slightly too honest. |
| **Oru of the Mirrow** | Elder of an amphibian choir-democracy from the swamp world Mire. Patient, ancient, easy to exploit. |
| **Admiral Halloran** | Vanta, a neon surveillance state that believes peace is superiority nobody dares test. Nobody has seen the face under the helm. |
| **Quill** | Chair of Halcyon Extraction, a corporation that owns a moon. Not evil, exactly. Just very good at invoices. |

## How it's built

Vite + TypeScript, with no engine and no framework. Everything is drawn into a 320×180 canvas and scaled up with crisp integer scaling. The UI is a DOM overlay on the same pixel grid.

```
src/
  engine/   stage (canvas, scaling, transitions, post-fx), paint (pixel primitives,
            dithering), noise, tween, audio (procedural WebAudio music + sfx)
  art/      palette, sky (nebulae, stars, galaxy), planets (procedural, rotating,
            with future "states"), ships, characters (portraits), fx,
            scenes/ (space, interiors, mire)
  story/    PURE game logic, no DOM: types, civs (AI civilizations), script
            (the writing), engine (decisions), endings (the thousand-year future),
            narrator (the seam for AI-generated storytelling)
  ui/       director (runs scenes and pacing), ui (dialogue, choices, news),
            title
  dev/      ?gallery and ?scene= previews
tests/      exhaustive story tests
```

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for how it fits together, **[docs/AI.md](docs/AI.md)** for the AI systems, **[docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)** for the planned multiplayer mode, and **[docs/ROADMAP.md](docs/ROADMAP.md)** for what's next.

The earlier turn-based strategy prototype (v0.1) lives in this repo's git history at commit `8aae622`.
