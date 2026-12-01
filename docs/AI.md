# AI in Elysium

Following the design doc's pipeline, **PLAYER ACTION → AI INTERPRETATION → SIMULATION → GENERATED CONSEQUENCES → THE UNIVERSE CHANGES**, the rule is that AI may *voice* the world but never *decide* it. The engine owns the facts, so the AI can't contradict the game.

## Shipping today (no API keys needed)

| System | Where | What it does |
| --- | --- | --- |
| **AI civilizations** | `story/civs.ts` | Each civilization has an ideology and a value system over decision *types*. Their trust in you emerges from what kind of leader you are being, not from per-choice scripts. |
| **Propaganda news** | `Choice.news()` | Every decision is reported three times, once in each civilization's voice: the Mirrow in quiet metaphor, Vanta in all-caps state media, Halcyon as market commentary. |
| **Generated history** | `story/endings.ts` | The thousand-year future is computed from the run. Each civilization's historians then write about the Warden from their own perspective. |
| **Hidden truths** | `truths()` | Some facts are decided by the simulation but never shown (was the launch a real warhead?). They're revealed only at the end. |

## Next: an LLM narrator

`story/narrator.ts` defines `NarrativeProvider`, which is how the story is *told*. `TemplateNarrator` is the hand-written version. An `LlmNarrator` would:

1. Send the run's facts (`picks`, `flags`, `trust`, `computeFuture()`) plus each civilization's `ideology` to a **serverless function** (for example `api/history.ts` on Vercel), so the API key never reaches the browser.
2. Ask the model for the chronicle lines, news headlines, or a character's reply, in a strict JSON shape.
3. Validate the response (length, no new facts) and **fall back to the templates** on any error or timeout, so the game always works offline.

Good candidates, in order:
1. **Ending chronicle**: one call at the end, high impact, low risk.
2. **Character memory**: let Oru, Halloran and Quill refer back to specific earlier choices.
3. **Open negotiation**: type what you say to Quill; the model maps it onto one of the existing choice *tags* and the engine resolves it normally.
4. **Generated civilizations**: a fifth civilization with a generated ideology, a value vector and a palette for the procedural art.
