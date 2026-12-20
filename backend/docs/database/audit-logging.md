# Audit logging for payments, disputes and escrow (#1940)

## Storage

Audit entries live in the `audit_logs` table (entity: `src/modules/audit/entities/audit-log.entity.ts`). Each row records the action, `entity_type`, `entity_id`, `old_values`, `new_values`, the actor, IP address, user agent, status and level.

Rows are immutable. Database triggers (migration `1931700000000-EnsureAuditLogImmutability`) reject `UPDATE` and `DELETE` unless the retention job sets `audit.allow_mutation = 'on'` in its transaction.

## How entries are written

- **Route decorator:** `@AuditLog(...)` together with `AuditLogInterceptor`. Used on the payment, payment method, payment schedule, payment webhook, admin refund and dispute controllers.
- **Direct calls:** `AuditService.log()`, used in places such as `DisputesService`. It logs and swallows write failures; use the transactional variant when the change must not commit without its audit row.

Admins query entries through `GET /audit` and `GET /audit/trail/:entityType/:entityId`.

## What before/after values contain

The interceptor does not load the record before it changes.

- `old_values` (when `includeOldValues` is set) holds only the route parameters, not the previous state.
- `new_values` (when `includeNewValues` is set) holds the handler result if it has an `id`, otherwise the request body.

So `old_values` cannot currently be used to reconstruct what a record looked like before a change.

## Known gaps

- No real pre-change snapshot for routes audited by the interceptor.
- The escrow routes in `src/modules/stellar/controllers/stellar.controller.ts` have no `@AuditLog` decorator.
- `POST /disputes/:disputeId/evidence` has no `@AuditLog` decorator on the controller.
- Changes made by scheduled jobs or direct repository writes are recorded only where the code calls `AuditService`.
