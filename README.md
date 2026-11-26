# Elysium: Space Sovereignty

*A grand strategy RPG about power, betrayal, and the consequences of controlling a universe that belongs to everyone.*

> **How can we keep space peaceful when countries depend on it for military and national security?**

You lead a space-faring faction in a solar system where nobody officially owns anything, but influence, military presence and treaties draw an invisible map of power. You have to protect your people, expand your influence and stay in power. Your generals, citizens, corporations and scientists all have their own agendas, and so does everyone else.

**This is v0.1, a bare-bones prototype.** It's meant to show the direction and lay a solid foundation, not to be the finished game.

![Title screen](docs/screenshots/title.png)
![Strategic map](docs/screenshots/map.png)
![Council chamber](docs/screenshots/council.png)

---

## Running it locally

You need **[Node.js](https://nodejs.org/) 18 or newer** (20+ recommended).

```bash
git clone https://github.com/Emmalee06/space-game.git
cd space-game
npm install
npm run dev
```

Then open the URL it prints (usually http://localhost:5173).

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server with hot reload |
| `npm run build` | Type-check and build a production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the simulation tests (includes headless random playthroughs) |
| `npm run typecheck` | TypeScript check only |

## Deploying to Vercel

The repo is set up for Vercel already (`vercel.json`, Vite preset).

1. Go to [vercel.com/new](https://vercel.com/new) and import this GitHub repository.
2. Leave the defaults (framework **Vite**, build `npm run build`, output `dist`) and click **Deploy**.

Every push to the branch you choose will redeploy automatically. To deploy from the command line instead, run `npx vercel` and then `npx vercel --prod`.

---

## How to play (v0.1)

- **One turn = one year.** Your term lasts 20 years, and you get 3 **action points** per year.
- **Power blocs:** Military (demands strength), Citizens (security), Corporations (profit), Scientists (freedom). If any bloc stays below 20% for 3 years, you risk a **coup**: a military coup, a people's revolution, a corporate takeover or a colony uprising.
- **The Leadership Paradox:** your recent actions make you a *Hawk*, a *Dove*, *Erratic* or a *Pragmatist*. Every extreme gets punished differently.
- **The map:** click a world. The coloured ring shows each faction's share of influence. Nobody owns anything.
- **Consequence chains:** most actions show an immediate result plus `?` steps that unfold in later years. Destroying a satellite network blinds your rival's military, and it also knocks out civilian navigation.
- **Treaties:** write your own clauses. The *Lunar Commons Agreement* is already active, and it has a loophole: build a research station, then declare a "temporary safety zone".
- **Characters remember:** leaders and advisors keep a memory of what you did to them. Visit the **Council Chamber** to hear what they think.
- **You don't fully control your government:** advisors build plots, and hawkish commanders may build weapons, or launch strikes, without your orders. Run **Intelligence Sweeps**.
- **Rival factions act on their own:** they expand, arm, sign pacts, and keep secrets that come out later.
- **Nothing resets:** a world ruined by a strike stays ruined for the rest of the game.

---

## Project structure

```
src/
  core/            ← the game simulation: pure TypeScript, no DOM
    types.ts         every data type (GameState is plain JSON)
    state.ts         new-game setup + helpers
    effects.ts       the ONLY code that mutates state from Effects + the consequence engine
    actions.ts       player actions and their consequence chains
    decisions.ts     crisis events with hard choices
    ai.ts            rival faction AI + your own government acting without you
    turn.ts          end-of-turn pipeline, Leadership Paradox, economy, coups
    narrative.ts     NarrativeProvider: the seam where an LLM will plug in
    save.ts          localStorage save/load
    data/            factions, locations, characters, treaty clauses
  render/          ← procedural pixel art (canvas), no assets needed
    pixel.ts         dithering, planets, nebulae, lines
    portrait.ts      procedural 24×24 character portraits
    solarMap.ts      the strategic map
    scenes.ts        title backdrop + council chamber
  ui/              ← DOM screens, panels, modals (no framework)
tests/             ← simulation tests + random headless playthroughs
docs/              ← architecture notes and roadmap
```

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for how the pieces fit together and how to add things, and **[docs/ROADMAP.md](docs/ROADMAP.md)** for what comes next.

## Tech

[Vite](https://vitejs.dev/) + TypeScript, no game engine and no UI framework. Pixel art is drawn procedurally at 384×216 and scaled up. Fonts are *Press Start 2P* and *VT323* from Google Fonts.

The simulation is deliberately engine-agnostic, so it can later run on a server (multiplayer), feed AI playtesting agents, or be ported to Godot or Unity.
