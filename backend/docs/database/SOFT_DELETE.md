# Soft Delete (#1944)

Written from the source; not verified against a running database.

## How it works

Entities with `@DeleteDateColumn({ name: 'deleted_at' })` are excluded from TypeORM `find` and query-builder results by default. Pass `withDeleted: true` (or `.withDeleted()`) to include them. Raw SQL is not filtered: add `WHERE deleted_at IS NULL`.

Use `softDelete` or `softRemove` to delete and `restore` to undo. `delete` and `remove` erase rows even when the column exists.

## Covered entities

User, Property, Document, PaymentMethod, WebhookEndpoint, Review, GuestReview, HostReview, TenantScreeningConsent, TenantScreeningRequest, TenantScreeningReport.

Other entities are hard-deleted, including notifications, favorites, saved searches and property drafts.

## Behaviour to know

- Account deletion (`deleteAccount`) sets `deleted_at`. Users can restore with their credentials, and admins can restore accounts.
- `hardDeleteAccount` permanently removes the user row and can fail on foreign keys, for example when payments exist.
- Soft delete does not automatically cascade; related records must be handled explicitly.
- Soft-deleted rows still occupy unique constraints unless the index excludes them.

## Adding soft delete to an entity

1. Add the `@DeleteDateColumn` field and a migration.
2. Switch `delete`/`remove` calls to `softDelete`/`softRemove`.
3. Check raw queries and unique indexes.
4. Decide retention: personal data may still need real erasure.
