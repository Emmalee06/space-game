# Multiplayer (concept, not built yet)

Single-player is the main game. This is the plan for an **optional** 3–5 player mode that doesn't touch it.

## The idea

Each player is one civilization: **the Concord, the Mirrow, Vanta, Halcyon**, plus an optional fifth seat that is a generated civilization (see `AI.md`). Any empty seats are played by the existing AI civilizations.

The same four crises play out, but now every player decides at once, **in secret**:

1. **Briefing:** everyone sees the scene and the crisis.
2. **Whispers (60s):** private 1-to-1 messages. Promise things, form alliances, lie.
3. **Decide (9–20s):** each player locks in a choice from their own civilization's options.
4. **Reveal:** all choices resolve together. The news panel shows the event through every civilization's eyes, and some choices stay hidden until the end.
5. After four rounds, **the thousand-year jump** shows the shared future, and the chronicle reveals every secret deal.

The tension is the wicked problem itself: each player is rewarded for protecting themselves, and if everyone does, the sky becomes a cage.

## Why the current code is ready for it

- `story/` is pure and deterministic: state in, state out. It can run on a server as-is.
- Decisions are data (`{scenario, choiceId}`), so the network messages are tiny.
- `decide()` already returns per-civilization news and trust reactions. Multiplayer needs a `decideAll(state, choices[])` that resolves simultaneous choices.

## Suggested stack

- A lobby with a 4-letter room code, and a host-authoritative room on a small realtime service (Vercel plus a hosted websocket or PartyKit-style room). The room holds the `StoryState`; clients only render.
- No accounts. Rooms are ephemeral.

## Not doing yet

Building a networked mode would have taken time away from the 5-minute single-player experience. This doc and the pure story engine are the foundation.
