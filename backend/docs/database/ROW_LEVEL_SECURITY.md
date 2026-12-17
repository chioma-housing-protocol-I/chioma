# Row-Level Security (#1957)

**Status: not implemented.** No PostgreSQL RLS policies were found in the source or migrations.

## Current access control

Access is enforced in the application: route guards (see `../security/AUTHORIZATION_DOCUMENTATION.md`) and ownership checks in services, for example `verifyOwnership` in `properties.service.ts`. The database does not restrict rows per user, so a missing check or a raw query can expose other users' data.

## Proposed design

This is an outline, not a tested migration.

```sql
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties FORCE ROW LEVEL SECURITY;

CREATE POLICY properties_owner_or_admin ON properties
  USING (
    owner_id::text = current_setting('app.user_id', true)
    OR current_setting('app.user_role', true) = 'admin'
  )
  WITH CHECK (
    owner_id::text = current_setting('app.user_id', true)
    OR current_setting('app.user_role', true) = 'admin'
  );
```

Set the context per transaction, on the same connection as the queries:

```sql
SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true);
```

## Before implementing

- Published listings are public, so `properties` also needs a `SELECT` policy for them.
- Superusers and roles with `BYPASSRLS` skip RLS; the application role must have neither.
- Never set the context at session level: pooled connections would leak it to other requests.
- Background jobs, migrations and admin tooling need an explicit, audited path.
- Decide ownership rules per table; agreements and payments involve more than one party.
- Replica reads need the same context.
- Verify column names against the schema, and test each policy for both allowed and denied access.
