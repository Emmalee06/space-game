# Multiplayer

Real networking: each player is a separate browser on a separate connection. Players on different machines meet through a relay.

## How it works

```
            pos (12 Hz, fire-and-forget) ──────────────▶ every player
 Player ──  up: actions (claim, talk, vote…) ──▶ ┌───────┐
 Player ──  chat (proximity bubbles) ──────────▶ │ RELAY │ ──state (retained)──▶ every player
 Host   ◀────────────────────────────────────────│ MQTT  │ ──lobby (retained)──▶ every player
   │      priv/<id>: agenda, intel, replies ───▶ └───────┘ ──▶ one player only
   └─ runs src/sim/rules.ts (the referee)
```

Topics per room live under `elysium/v4/<ROOM>/…`:

| Topic | Direction | Content |
| --- | --- | --- |
| `lobby` | host → all, retained | players, characters, started |
| `state` | host → all, retained | public game state (max ~7/s) |
| `up` | client → host | actions: claim, ability, repair, invent, door, talk, use, propose, answer, combo, vote, ready |
| `pos` | client → all | own position, facing, walking, and current channel (12 Hz, 2 Hz when idle) |
| `chat` | client → all | proximity chat. Clients only show bubbles from people within ~12 tiles. |
| `priv/<id>` | host → one | secret agenda, intel, NPC replies, toasts, alliance proposals |

- **Movement is client-owned.** You move instantly with no input lag, and other players are drawn from a ~110 ms interpolation buffer, so they look smooth at 12 updates a second.
- **Everything that matters is host-owned.** Claims, abilities, tension, NPC effects, votes and scoring all go through `act()` on the host. The host checks the sender's last reported position (with some slack) before accepting anything that needs proximity.
- **Hidden information** (agendas, intel, ballots, who really sabotaged what) lives in the host's `Secret` object. `publicView()` strips it before broadcasting, and private details go only to `priv/<id>`.
- **NPCs cost no bandwidth.** Their paths are a pure function of time since the game started, so every client computes the same positions.
- **Timers** are host-owned. Clients correct their countdowns for clock offset. Intro, results and council advance early once everyone is ready or has voted.
- **Late joiners and reloads** get the retained `lobby` and `state` immediately.

## Transports (`src/net/transport.ts`)

| Transport | URL | Notes |
| --- | --- | --- |
| `MqttTransport` | default | Public MQTT relays over `wss://` (EMQX, HiveMQ, tried in order). No accounts and no server of ours. Invite links pin the relay. |
| `MqttTransport` | `?broker=ws://host:port` | Your own relay, for example `npm run relay:local` → `ws://localhost:8899`. |
| `LocalTransport` | `?net=local` | BroadcastChannel between tabs of one browser. |
| `OfflineTransport` | "Try it alone" | Loops back locally. |

## Testing

```bash
npm run test:mp
```

This starts the local relay and dev server if they aren't running. Then three separate Chromium contexts play a full game against the relay: lobby, character select, intro skip, claims, sabotage, NPC dialogue with an ability-gated option, private intel, an alliance, proximity chat, two councils (one with an accusation), chapter two, the ending and the scoreboard. Set `SHOTS=/some/dir` to save screenshots.

## Limits, and what to do about them

- **Public relays are best-effort**: free, shared, with no uptime promise. They're fine for playtests and class demos. For anything bigger, run your own relay (the `aedes` one in `scripts/local-relay.cjs` deploys as-is on Fly.io, Render or Railway) and open the game with `?broker=wss://your-relay`.
- **Secrecy is honest but not tamper-proof.** Private topics are only *addressed* to one player. On a public relay, someone with devtools could subscribe to another player's `priv/` topic. Real secrecy needs a relay that enforces topic permissions per client, or an authoritative server (PartyKit, Colyseus or a small Node WebSocket server). Because the rules are already isolated in `sim/rules.ts`, moving them server-side is mostly a transport change.
- **If the host leaves, the game stops.** Host migration is the next networking step.
- No accounts and no moderation. Chat is proximity-only and capped at 90 characters.
