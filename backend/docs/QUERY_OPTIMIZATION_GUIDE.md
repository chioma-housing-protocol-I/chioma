# Database Query Optimization Guide

A practical reference for writing efficient TypeORM queries in this codebase
and for diagnosing slow ones. For a worked example of this process end to
end, see [database-performance-optimization.md](./database-performance-optimization.md).

## Query Optimization Checklist

Before shipping a new query or endpoint that reads from the database:

- [ ] Select only the columns you need (`select: [...]` or `.select(...)` on
      a `QueryBuilder`) instead of hydrating full entities for list views.
- [ ] Load relations explicitly (`relations: [...]` or `leftJoinAndSelect`)
      rather than relying on lazy relations inside a loop (see N+1 section
      below).
- [ ] Add `LIMIT`/`take` and `OFFSET`/`skip` (or keyset pagination) to any
      endpoint that can return an unbounded result set.
- [ ] Confirm every `WHERE`, `ORDER BY`, and `JOIN ... ON` column is backed
      by an index, or document why it isn't (e.g. low-cardinality column,
      table is always small).
- [ ] Run `EXPLAIN (ANALYZE, BUFFERS)` on the query against a
      representative data volume, not just the dev seed data.
- [ ] For aggregate/report queries, prefer a single query with `GROUP BY`
      over fetching rows and aggregating in application code.

## N+1 Query Detection

An N+1 happens when a query for a list of N records is followed by one
additional query per record (or per related record) instead of a single
batched query.

### How it shows up in this codebase

```ts
// BAD: one query to fetch properties, then one query per property to
// fetch its owner, because `property.owner` is a lazy/unloaded relation.
const properties = await this.propertyRepo.find();
for (const property of properties) {
  const owner = await property.owner; // separate query per iteration
}
```

```ts
// GOOD: the owner relation is loaded in the same query via a join.
const properties = await this.propertyRepo.find({
  relations: ['owner'],
});
```

```ts
// GOOD: equivalent using QueryBuilder, useful when you also need to
// filter/order on the joined table.
const properties = await this.propertyRepo
  .createQueryBuilder('property')
  .leftJoinAndSelect('property.owner', 'owner')
  .getMany();
```

### How to catch it

- **Log-based:** enable TypeORM's `logging: ['query']` (or
  `maxQueryExecutionTime` to flag slow ones) in a local/staging environment
  and look for repeated, near-identical `SELECT` statements with only the
  `WHERE id = ?` parameter differing — that's the N+1 signature.
- **Code review:** any `await` on a relation property, or a repository call,
  inside a `for`/`map`/`forEach` loop is a strong signal to check for a
  batched alternative (`relations`, `leftJoinAndSelect`, or `In(ids)`).
- **Test-based:** in integration tests, spy on the query runner / repository
  and assert the expected query count for a given endpoint, so a future
  regression that reintroduces an N+1 fails CI instead of only showing up
  as a production latency regression.

## Index Creation Patterns

- **Single-column index:** for columns used alone in a `WHERE` or `JOIN`
  (e.g. foreign keys like `owner_id`).
- **Composite index:** when multiple columns are filtered together, order
  columns from most selective / most frequently used alone, to least, and
  put range predicates (`>`, `<`, `BETWEEN`) last, since a btree index can't
  use later columns past the first range predicate. See the composite index
  migration in `database-performance-optimization.md` for a concrete
  before/after.
- **Expression index:** when a query filters on a transformed value (e.g.
  `LOWER(city)` for case-insensitive search), the index must be built on
  that same expression (`LOWER("city")`), not the raw column, or the
  planner can't use it.
- **Partial index:** `WHERE status = 'published'` style indexes shrink the
  index when most queries only care about a subset of rows. Only use this
  when you've confirmed (via `EXPLAIN`) that the broader composite index
  isn't already serving those queries efficiently — a partial index that
  isn't the best match for the query's `WHERE` clause won't be selected by
  the planner.
- **GIN/full-text indexes:** for free-text search columns (`search_vector`),
  not interchangeable with btree indexes; don't expect them to help
  equality/range filters on other columns.

New indexes are added via TypeORM migrations in `backend/src/migrations/`,
not via `synchronize: true`.

## Query Plan Analysis Examples

Run `EXPLAIN (ANALYZE, BUFFERS)` for the actual query TypeORM generates
(log it, or copy it from `logging: ['query']` output) against a database
with realistic row counts and data distribution — `EXPLAIN` on a mostly
empty dev database will often show a sequential scan as "cheap" when it
would be expensive in production.

Things to look for in the plan:

- **`Seq Scan`** on a table with a non-trivial row count, where you expected
  an index to be used — either the planner found the index not selective
  enough (e.g. not enough matching rows to beat a seq scan), or no suitable
  index exists.
- **`Index Scan` vs `Index Only Scan`** — an Index Only Scan avoids a heap
  fetch entirely because the index already has every column the query
  needs; a covering index (`INCLUDE`) can convert an Index Scan into an
  Index Only Scan for read-heavy, narrow-column queries.
- **Estimated vs actual rows** (`rows=X` vs `actual rows=Y` from
  `ANALYZE`) — a large mismatch usually means stale table statistics
  (`ANALYZE tablename;`) or a correlation between columns the planner
  can't account for.
- **`Buffers: shared hit=X read=Y`** — a high `read` count relative to `hit`
  means the query is going to disk rather than the cache; repeated runs of
  the same query should trend toward higher `hit` counts.

See the "EXPLAIN evidence" section of
[database-performance-optimization.md](./database-performance-optimization.md)
for a full annotated before/after example on this codebase's property
search endpoint.
