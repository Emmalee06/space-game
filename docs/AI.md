# AI in Elysium

The rule is that AI may *play* and *voice* the world, but the rules engine owns the facts.

## Shipping today

| System | Where | What it does |
| --- | --- | --- |
| **AI powers** | `src/game/ai.ts` | Empty seats are played by utility-based AI with a personality per power (aggression, greed, care, openness). They walk the ship, speak in council, offer and keep (or break) pledges, and vote under the same rules and information as humans. |
| **Dropout takeover** | `src/net/room.ts` | If a human disconnects mid-game, the AI takes their seat after 20s. |
| **Propaganda news** | `events.ts` | Every crisis is reported by each power's media in its own voice. |
| **Generated history** | `future.ts` | The future, the ending and each power's legacy are derived from what actually happened. |

## Next

- **LLM narrator:** send the final state's facts (deeds, trust, flags, scores) to a serverless function that calls a language model, and have it write the chronicle in each power's voice. Validate the result and fall back to the templates. Keep API keys server-side.
- **LLM diplomats:** let AI powers answer quick-chat ("Pact?") with in-character replies whose *decision* still comes from `ai.ts`.
- **Strategy bots for balance:** run thousands of AI-vs-AI games (see `tests/game.test.ts`) to tune costs, income and ending frequencies.
