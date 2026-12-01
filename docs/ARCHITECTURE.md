# Architecture

```
title ─▶ intro ─▶ [scenario × 4] ─▶ outro ─▶ thousand-year jump ─▶ future ─▶ ending ─▶ chronicle ─▶ replay
                     │
                     ├─ intro beats (scenes, dialogue)
                     ├─ choice (optional timer)
                     ├─ decide() → consequence beats + news + trust shifts
                     └─ "X will remember that" + "The system reacts"
```

## The golden rule

**`src/story` decides what happens. `src/ui` + `src/art` decide how it looks and sounds.**

The story layer is pure TypeScript with no DOM, so `tests/story.test.ts` can play all 320 paths through the game in milliseconds. That's what lets us change the writing or balance with confidence.

## Beats

The script is a list of `Beat`s: plain data that the `Director` performs.

| Beat | Does |
| --- | --- |
| `scene` | Switch scene with a transition (`dissolve`, `black`, `white`, `glitch`, `cut`) |
| `say` | Dialogue box with portrait, name banner, typewriter text and voice blips |
| `cap` | Cinematic caption with no box (intro, future) |
| `act` | A named scene action: `europa:intercept`, `lattice:dark`, `bridge:alert`, `luna:strike`… |
| `fx` / `sfx` / `music` | Glitch, shake, flash, red-alert tint; sound effects; music mood |
| `wait` | A pause. Silence is part of the writing. |

## Decisions

A `Choice` has:

- `label`: a short line that never spoils what happens
- `tags`: what the choice *is* (`open`, `force`, `control`, `care`, `profit`, `wait`, `share`)
- `trust`: optional choice-specific shifts
- `beats(state)`: the consequences, built from the world as it was *before* the choice
- `apply(state)`: flags and harm
- `news(state)`: how each civilization's media reports it

Each civilization (`story/civs.ts`) has **values** over those tags. Trust changes come from what kind of leader you are being, not from per-choice scripting, so a new scenario automatically gets believable reactions.

## The thousand years (`story/endings.ts`)

`computeFuture()` reduces the run to four facts: who holds the sky (`web | cage | vanta | dark`), what happened to Mire (`thriving | drained | empty | closed`), the Foundry's fate (`scar | empire | reserve`), and whether Luna survived. `pickEnding()` maps those facts and the run's flags to one of seven endings. The art reads the same facts. Planets have `state`s (`drained`, `scar`, `dark`, `thriving`) and scenes have variants, so the future is *shown*, not just told.

## Art

- Everything is drawn in code at 320×180, using the master palette in `art/palette.ts`, which is derived from the reference art.
- Heavy per-pixel work (nebulae, planets, water) uses `Buf` (ImageData) and is baked or cached. Planets cache up to 96 rotation frames lazily.
- Characters are painted from shaded primitives with one key light and a 1px ink outline, so they share a single art language.
- To swap in hand-drawn art later, keep the same function signatures (`portrait(who, face)`, `drawPlanet(...)`, scene factories) and nothing else needs to change.

## Audio

`engine/audio.ts` synthesizes everything:
- **Moods** are layered detuned drones plus sparse events (`space`, `bridge`, `tension`, `mire` with frogs and drips, `council`, `crisis` with a heartbeat, `future`, `dark`, `silence`). They crossfade.
- **SFX** cover the boom, laser, docking chime, the Mirrow chord, radio static, alarm, power-down, the time-jump riser, and the per-character voice blips.

## Adding a scenario

1. Write a `Scenario` in `story/script.ts`: intro beats, a prompt, and 3–4 choices.
2. If it needs a new place, add a scene factory in `art/scenes/` and a case in `Director.make()`.
3. If it needs new scene actions, add them to the `Act` type and handle them in `Director.act()`.
4. Run `npm test`. It walks every path and confirms every ending is still reachable.
