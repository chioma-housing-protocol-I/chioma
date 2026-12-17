# Read Replicas for Analytics (#1955)

Written from the source; not verified against a running database.

## Configuration

`src/database/database-config.ts` enables TypeORM replication (one primary, one replica) when all of these are set and `DATABASE_URL` is **not** set:

| Variable              | Required | Default |
| --------------------- | -------- | ------- |
| `DB_REPLICA_HOST`     | yes      |         |
| `DB_REPLICA_USERNAME` | yes      |         |
| `DB_REPLICA_PASSWORD` | yes      |         |
| `DB_REPLICA_NAME`     | yes      |         |
| `DB_REPLICA_PORT`     | no       | 5432    |

`DB_SSL` settings apply to both nodes. With `DATABASE_URL` set, replica variables are ignored without an error.

## Routing

TypeORM decides where a query goes: ordinary `find` and query-builder reads can use the replica, while writes and transactions use the primary. This applies to the whole application, not only analytics.

`@UseReplica()` (used on analytics, search and some property routes) only sets `req.__useReplica`. Nothing reads that flag, so it does not change routing, and `maxStaleness` is not enforced.

## Consequences

- Any read may be stale by the replication lag, including reads straight after a write. Code that needs fresh data should use a query runner on the primary.
- Raw `query()` calls can behave differently from query-builder reads; verify before relying on them.

## Pointing analytics tools at the replica

Connect BI tools directly to the replica host with a separate role limited to `SELECT` on the needed tables. Exclude or mask personal data, and set a `statement_timeout` for that role so long queries do not hold up replication.

## Not covered by the repository

Provisioning the replica server and streaming replication is an infrastructure task. Monitor replication lag before depending on the replica.
