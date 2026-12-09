# Multiplayer

## How it works

```
 Guest ──up: actions, chat──▶ ┌─────────┐ ──state (retained)────────▶ every player
 Guest ──pos (cosmetic)─────▶ │  RELAY  │ ──priv/<id> (retained)────▶ that player only
 Host  ◀──────────────────────│ (MQTT)  │ ──lobby, chatlog (retained)▶ every player
   │                          └─────────┘
   └─ runs src/game (the rules), moderates chat, broadcasts state
```

- **Rooms** are four-letter codes, up to **5 players**. The invite link (`?room=ABCD&relay=…`) pre-fills the code and pins the relay.
- **No bots.** Only the people in the lobby are seated. Solo play is just you.
- **The host is the referee.** Guests send actions and chat; the host validates them, applies the rules and broadcasts the public state. Points can't be awarded client-side.
- **Hidden information:** votes, alliances, offers, final decisions and private notices stay on the host. Each player gets their own `priv/<id>` view. (This is client-filtered on a shared relay: fine for a game among friends, not a security boundary.)
- **Movement** is cosmetic and sent on the `pos` channel at most ~8×/s; room changes are also reported to the host, which uses them for Nix's same-room check.
- **Chat** goes through the host: moderation (profanity and harassment filters, masks), rate limits, duplicates, mutes, small rewards for constructive messages, persuasion tracking during councils. Whispers are only shown to the two people involved.

## Disconnects and rejoining

- A player who stops sending heartbeats shows as **OFFLINE** after 10 s.
- The group keeps waiting for them for **45 s**; after that they are marked absent so the others aren't stuck. Absent players at a Council simply don't vote.
- Coming back (reload, or **REJOIN** on the title screen, which remembers the room, seat and relay for 3 hours) puts them back in the same seat with all their points, items and journal.
- **The host can reload too:** the host keeps a snapshot of the game in localStorage and resumes from it on REJOIN.

## Transports (`src/net/transport.ts`)

| Transport | Used when | Notes |
| --- | --- | --- |
| `MqttTransport` | Default online play | Public MQTT relays over `wss://` (EMQX, HiveMQ, Mosquitto, tried in order). |
| `LocalTransport` | `?net=local` | BroadcastChannel between tabs of one browser. |
| `OfflineTransport` | Play alone | Loops messages back locally. |

## Testing

`npm run relay:local` starts a real MQTT broker. `npm run test:mp` drives three separate browsers through a whole game through the real UI: picking delegates, exploring, chatting, a secret alliance, Nix's pickpocket, a changed vote, both Councils, the final decisions and endings. One player closes their tab mid-game and rejoins; the test checks they keep their seat and points, and that everyone ends with the same outcome.

## Limits (and what next)

- Public relays are best-effort; for a real launch run our own relay.
- If the host leaves for good, the game pauses until they rejoin. Next step: host migration.
- No accounts: anyone with the code can join an open lobby.
