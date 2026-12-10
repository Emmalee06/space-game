# Multiplayer

## How it works

```
 Guest ──up: actions──▶ ┌─────────┐ ──state (retained)──▶ every player
 Guest ──up: actions──▶ │  RELAY  │ ──lobby (retained)──▶ every player
 Host  ◀────────────────│ (MQTT)  │ ◀─chat───────────────▶ every player
   │                    └─────────┘
   └─ runs src/game (the rules) and broadcasts state
```

- **Rooms** are four-letter codes. The invite link (`?room=ABCD&relay=…`) pre-fills the code and pins the relay, so everyone meets on the same one.
- **The host is the referee.** The host's browser runs the pure rules in `src/game` and broadcasts the public state after every change. Guests send *actions* (`ready`, `seat`, council statements, `vote`, pledges, and the two sabotage actions `tamper` and `intercept`) and render whatever comes back. Nobody can see anyone else's choice until the host reveals it.
- **Hidden information:** pending votes, sealed orders and tampering never leave the host. `publicView()` strips them before broadcasting, and each player's own secrets go out on their private channel (`privateView()`).
- **One clock.** Exploration lasts two and a half minutes the first time and two minutes after that: the state carries `deadline` in host time and every client counts down to it, so everyone sees the same time. Other phases advance only when every player is ready, seated or has voted. Player positions aboard the ship are sent about ten times a second so everyone sees everyone walking.
- **Dropouts:** a player silent for 45s mid-game is marked absent and no longer waited for; nobody takes their seat. **REJOIN** on the title screen reconnects to the same relay and seat with everything they had.
- **Late messages:** `lobby` and `state` are *retained* on the relay, so a reconnecting player immediately gets the latest.

## Transports (`src/net/transport.ts`)

| Transport | Used when | Notes |
| --- | --- | --- |
| `MqttTransport` | Default online play | Public MQTT relays over `wss://` (EMQX, HiveMQ, Mosquitto, tried in order). No accounts, no server of ours. |
| `LocalTransport` | `?net=local` | BroadcastChannel between tabs of one browser. Handy for solo testing. |
| `OfflineTransport` | Solo | Loops messages back locally. |

Every transport implements the same three methods (`connect`, `publish`, `close`), so moving to a dedicated service (PartyKit, Ably, a small Node relay) is a one-file change.

## Testing

`npm run relay:local` starts a real MQTT broker locally. `npm run test:mp` then drives three separate browser players through a whole game against it. It checks that every phase transition reaches everyone, and that all three end with identical state.

## Limits of v0.3 (and what to do next)

- **Public relays are best-effort.** They're free and shared, with no uptime promise. They're fine for playtests and class demos. For a real launch, run our own relay and point the transport at it.
- **The game ends if the host leaves.** Next step: host migration (any client already has the latest public state; the hidden pending choices would be re-collected).
- **No authentication.** Anyone with the room code can join an open lobby. Rooms are short-lived and carry no personal data, but private rooms would need a server.
- **Chat is quick-chat only** (preset lines, public or whispered). Free text would need moderation.
