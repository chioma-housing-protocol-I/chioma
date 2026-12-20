# Database connection pooling (#1941)

The pool is configured in `src/database/database-config.ts`, shared by the application and the TypeORM CLI.

| Variable | Code default | `.env.example` | Issue target |
| --- | --- | --- | --- |
| `DB_POOL_MIN` | 5 | 2 | 5 |
| `DB_POOL_MAX` | 20 | 10 | 20 |
| `DB_POOL_CONNECTION_TIMEOUT` (ms) | 2000 | 5000 | 30000 |
| `DB_POOL_IDLE_TIMEOUT` (ms) | 30000 | 10000 | not specified |

`DB_POOL_BACKPRESSURE_QUEUE_TIMEOUT_MS` defaults to the connection timeout and `DB_POOL_BACKPRESSURE_MAX_QUEUE` to 100.

## Matching the issue's settings

```
DB_POOL_MIN=5
DB_POOL_MAX=20
DB_POOL_CONNECTION_TIMEOUT=30000
```

The pool validator warns only above 30000 ms, so this value raises no warning. A long timeout means requests wait longer before failing.

## Load testing

The pool has not been load tested as part of this change.
