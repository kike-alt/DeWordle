# Matchmaking Architecture

Source: `backend/src/matchmaking/matchmaking.module.ts`.

## Skill score

```
skillScore = winRate * 100 + (6 - avgAttempts) * 5
```

- `winRate`: historic win rate from 0 to 1.
- `avgAttempts`: historic average attempts per win, from 1 to 6.

Two players can be paired when their scores differ by at most `SKILL_TOLERANCE = 25`.
The closest waiting player wins. Both inputs are sent by the client and are not
checked against stored statistics.

## Pairing and solo fallback

```mermaid
sequenceDiagram
    participant A as Player A
    participant B as Player B
    participant Q as MatchmakingService
    participant DB as Match table
    A->>Q: POST /matches/queue
    Q-->>A: queued (timeoutMs 30000)
    alt B joins within 30s and is within tolerance
        B->>Q: POST /matches/queue
        Q->>DB: save match (ACTIVE)
        Q-->>B: matched
        Note over Q,A: A learns of it from the match.found event
    else 30s pass with no opponent
        Q->>DB: save match (SOLO, player2Id null)
        Note over Q,A: match.found event with solo = true
    end
```

## MatchStatus

| Status | Set when | Next |
| --- | --- | --- |
| `ACTIVE` | Two players are paired | `COMPLETED` once both submit |
| `SOLO` | Queue timeout | Stays `SOLO`; `completedAt` is set on submission |
| `COMPLETED` | Both attempts are in | Terminal; further submissions are rejected |

## Result submission

`POST /matches/:id/result` with `playerId` and `attempts` (1 to 6). The player must
belong to the match. `match.completed` is emitted when all expected results are in.
A solo match does not reject a second submission.

## Limits

The queue and its timers are held in memory, so a restart drops waiting players and
each backend instance has its own queue. The endpoints have no auth guard.
