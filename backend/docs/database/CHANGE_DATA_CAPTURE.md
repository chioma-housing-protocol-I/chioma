# Change Data Capture (#1951)

**Status: not implemented.** No CDC table, outbox, TypeORM entity subscriber or logical replication setup was found.

## What exists

`audit_logs` records selected actions (through `@AuditLog` and `AuditService`), and database triggers block updating or deleting those rows. It is not CDC: it does not capture every mutation and has no consumer offsets.

## Proposed design

Capture changes with database triggers, so ORM, bulk and raw SQL writes are all included. This is an outline, not a tested migration.

```sql
CREATE TABLE cdc_events (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name  TEXT        NOT NULL,
  operation   TEXT        NOT NULL,
  row_id      TEXT        NOT NULL,
  old_data    JSONB,
  new_data    JSONB,
  tx_id       BIGINT      NOT NULL DEFAULT txid_current(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

An `AFTER INSERT OR UPDATE OR DELETE` row trigger on each tracked table writes one event in the same transaction.

## Decisions before implementing

- Which tables to track; start with payments and agreements.
- Exclude secrets, password hashes, tokens and encrypted personal data from the JSON.
- Consumers must be idempotent. IDs can become visible out of order, so a simple "last ID" cursor can skip events.
- Define retention and partitioning.
- Measure write overhead. Logical decoding is the alternative if triggers cost too much.
