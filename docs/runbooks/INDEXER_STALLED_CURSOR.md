# Runbook: Stalled Indexer Cursor

Use this when the Soroban event indexer stops advancing its ledger cursor. Paths
assume the `/api/v1` prefix; set `API` to the backend origin.

## 1. Diagnose

```bash
curl -s "$API/api/v1/indexer/lag"
curl -s "$API/api/v1/indexer/health"
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$API/api/v1/admin/queues/metrics"
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$API/api/v1/admin/dlq?limit=50"
```

```sql
SELECT * FROM indexer_cursors ORDER BY "updatedAt" DESC;
```

| Symptom | Likely cause |
| --- | --- |
| `lagLedgers` is null | RPC unreachable; check `SOROBAN_RPC_URL` |
| Lag grows, `pollCycles` is flat | Worker stopped; check the logs and restart |
| Lag grows, `projectionErrors` rises | An event fails to project; see the dead-letter queue |
| Cursor ledger is older than the RPC retention window | RPC pruned those ledgers; they cannot be fetched from that node |

## 2. Malformed events

`backend/src/indexer/malformed-event-sink.ts` defines the sink interface only. Nothing
currently registers a sink, so malformed events are not stored there. Look for them in
the backend logs. Once a sink is registered with
`IndexerService.setMalformedEventSink`, each record carries `raw`, `index`, `stage`
(`structure` or `validation`) and `reason`. To reprocess one, correct it and send it to
`POST /api/v1/indexer/ingest`.

## 3. Replay

There is no `POST /admin/indexer/replay` endpoint. Recovery uses a cursor reset, which
replays from the beginning of what the RPC still retains.

1. Back up the database.
2. Note the current cursor row.
3. Reset the one affected stream:

```bash
curl -s -X POST "$API/api/v1/indexer/reset/cursor?network=testnet&streamKey=core_game_events&confirm=true"
```

4. Watch `/indexer/lag` until `lagLedgers` stops shrinking and `replaySkips` settles.
   Already processed events are deduplicated.

Do not call `POST /api/v1/indexer/reset/projections` unless you intend to delete all
projection rows; pruned ledgers cannot rebuild them.

Note: the reset and ingest endpoints have no auth guard in the controller. Restrict
them at the network edge.
