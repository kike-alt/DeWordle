# ADR 0015: Matchmaking Solo Fallback Timeout

## Status

Proposed

## Context

Players join a skill-based queue. With few players online, an opponent within
`SKILL_TOLERANCE` may never arrive, and an open-ended wait blocks play.

## Decision

A queued player waits at most 30 seconds (`MATCH_TIMEOUT_MS`). If nobody compatible
joins, the service creates a match with `status = SOLO` and announces it with
`match.found` (`solo: true`).

## Alternatives Considered

| Alternative | Tradeoff | Why Not |
|-------------|----------|---------|
| Wait indefinitely | Always a real opponent | Unbounded wait and abandoned queue entries |
| Bot opponent | Feels competitive | Needs a difficulty model and must be labelled as a bot |
| Solo fallback | No competition | Chosen: simple and predictable |

## Consequences

- `Match.player2Id`, `player2SkillScore` and `player2Attempts` are nullable.
- A solo match keeps status `SOLO` after completion; `completedAt` marks it finished.
- One timer per queued player. `onModuleDestroy` clears the timers and the queue, so
  waiting players are dropped on shutdown without a match.
- The queue is in memory and is not shared between backend instances.
