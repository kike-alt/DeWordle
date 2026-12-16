# Offline Session and Sync Specification

Sources: `frontend/src/hooks/useOfflineSession.ts`, `frontend/src/hooks/useSessionSync.ts`,
`frontend/src/lib/word-dictionary-cache.ts`.

## Storage keys

| Key | Value |
| --- | --- |
| `dewordle_offline_session` | the active `OfflineSessionRecord`, or `null` |
| `dewordle_offline_session:pending` | array of `PendingSync` |

Both prefixes follow the `storageKey` option.

```ts
interface OfflineSessionRecord {
  sessionId: string;
  guesses: string[];
  status: "active" | "completed";
  outcome?: "win" | "loss";
  startedAt: string;
  finishedAt?: string;
}

interface PendingSync {
  sessionId: string;
  record: OfflineSessionRecord;
  result: { gameId: number; score: number; durationSeconds: number; metadata?: object };
}
```

## Offline guess validation

`validateGuess` asks the injected `DictionaryStore`. The IndexedDB store uses database
`dewordle-dictionary`, object store `words`, with lowercased keys; `syncDictionary`
fills it. It resolves `true` when no dictionary is configured or the lookup throws.

## Flushing

When a session becomes `completed`, a `PendingSync` is built with `buildSyncResult`
(adding `guestId`) and queued. `flushPendingSyncs` runs:

- on mount and whenever the browser fires `online`;
- right after a session is queued while online;
- when a caller invokes it.

It does nothing while offline. Items are POSTed in order to `syncEndpoint`, by default
`<apiBase>/api/v1/sessions/guest`. Each success removes that item. The first failure
calls `onSyncError(record, error)` and stops; the item stays queued for the next
trigger. There is no timed retry or backoff.

## Live session sync

`useSessionSync` is separate: it pushes the local state when `updatedAt` changes and
polls every 10 seconds (`SYNC_POLL_INTERVAL_MS`). The newer state wins. A failure sets
the status to `retrying` and the next tick tries again.
