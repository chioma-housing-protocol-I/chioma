# Bulk Deletion (#1948)

**Status: not implemented.** There is no generic `DELETE /api/resources` endpoint. This document records current behaviour and a proposed contract.

## Existing delete behaviour

| Route | Behaviour |
| ----- | --------- |
| `DELETE /api/properties/:id` | Ownership or admin check, sets status to archived, soft-removes, invalidates caches |
| `DELETE /api/storage?key=` | Deletes one file and its metadata for the requesting user |
| `DELETE /api/notifications/:id` | Deletes one of the user's notifications |
| `DELETE /api/notifications/clear-all` | Intended to delete all of the user's notifications (see below) |

`clear-all` is declared after `:id` in `notifications.controller.ts`, so the request is expected to match `:id` with `id = "clear-all"` and never reach `clearAll`.

## Proposed contract

Scope deletion per resource (for example `DELETE /api/properties`) instead of one generic route, so each keeps its own authorization and soft-delete rules.

```json
{ "ids": ["uuid-1", "uuid-2"] }
```

```json
{ "deleted": ["uuid-1"], "failed": [{ "id": "uuid-2", "code": "AUTH_FORBIDDEN" }] }
```

Requirements:

- Authenticate, and check ownership or admin role for every item.
- Require an explicit, non-empty ID list with a maximum size (for example 100). If filters are added later, never treat an empty filter as "all".
- Reuse the single-item service logic so soft delete and cache invalidation still happen.
- Audit each bulk operation.
- Accept an idempotency key so retries are safe.
