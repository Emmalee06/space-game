# Architecture

The foundation follows the "Elysium AI pipeline" from the design doc:

```
PLAYER ACTION ──▶ (AI INTERPRETATION) ──▶ SIMULATION ENGINE ──▶ GENERATED CONSEQUENCES ──▶ THE UNIVERSE CHANGES
  ui/ → core/actions      core/narrative (future LLM)    core/effects + turn     core/narrative + news       GameState
```

**Golden rule: the simulation decides *what* happens, and the narrator only decides *how it's told*.**
This keeps the game fair and debuggable when we add AI-generated content.

## Layers

| Layer | Folder | Knows about | Never touches |
| --- | --- | --- | --- |
| Simulation | `src/core` | only itself | DOM, canvas, `window` (except `save.ts`) |
| Rendering | `src/render` | reads `GameState` | never mutates state |
| UI | `src/ui` | calls the `core` public API (`src/core/index.ts`) | game rules |

## Key design decisions

1. **`GameState` is plain JSON.** No classes or functions live in state, so saving is just `JSON.stringify`. It also makes it easy to send state over a network (multiplayer), diff it, or hand it to an LLM as context.
2. **Effects are data.** Every outcome (`bloc`, `relation`, `opinion`, `influence`, `habitability`, …) is an `Effect` object applied by `applyEffect()` in `effects.ts`. That function is the rulebook. An LLM could propose Effects, and the engine would validate and apply them.
3. **Consequence chains.** An action returns `ChainStep[]` with a stage (*Immediate*, *Unexpected*, *Political*, *Internal*, *Long-term*) and a `delay` in turns. Delayed steps are stored in `state.scheduled` and fire in `endTurn()`.
4. **Deterministic RNG.** `rngState` lives in `GameState` (`core/rng.ts`), so the same seed plus the same inputs gives the same game. That's essential for bug reports, automated playtesting and lockstep multiplayer. Never use `Math.random()` in `core/`.
5. **Memory.** Characters keep `memories[]` with a kind, text and weight. Today the narrator quotes the latest one. Later, the full list becomes LLM context.
6. **Secrets.** AI factions record hidden actions in `state.secrets`. These are revealed by chance or by an Intelligence Sweep, and applying their `onReveal` effects is what makes the System feel alive even when you're not watching.

## End-of-turn pipeline (`core/turn.ts`)

1. Log the year's aggression (feeds the Leadership Paradox)
2. Fire due consequence steps
3. Rival faction AI (`ai.ts`)
4. Your government's autonomy: plots, rogue commanders
5. World events (tension at 100 means someone launches)
6. Leadership Paradox drift (Hawk / Dove / Erratic / Pragmatist)
7. Economy, satellite repairs, scientists defecting
8. Secrets revealed by chance
9. Roll at most one crisis decision
10. Coup check → game over
11. Term end check

## How to add…

- **A player action:** add an entry to `ACTIONS` in `core/actions.ts` (target, cost, aggression, `chain()`). The UI picks it up automatically based on its `target`.
- **A crisis:** add it to `DECISIONS` in `core/decisions.ts` and a trigger in `rollDecisions()`.
- **An AI behaviour:** add an `AgendaId`, give it a weight in `runFactionAI`, and add a handler in `AGENDA`.
- **A new kind of Effect:** extend the `Effect` union in `types.ts` and handle it in `applyEffect()`. TypeScript will flag anywhere else you need to update.
- **A location or faction:** edit `core/data/*.ts`. Map coordinates are in 384×216 pixel space.
- **A screen:** add a `(app) => Screen` function in `ui/screens/` and a method on `App`.
- **An LLM narrator:** implement `NarrativeProvider` (`core/narrative.ts`) and call `setNarrator()`. Keep the templates as an offline fallback. Do the API call server-side (for example a Vercel Function) so keys never reach the browser.

## Testing

`tests/simulation.test.ts` plays 40 random games headless and checks invariants and determinism. It's the seed of the "AI agents playtest strategies" idea. Add strategy bots (pure hawk, pure dove, erratic) to look for exploits and balance issues.
