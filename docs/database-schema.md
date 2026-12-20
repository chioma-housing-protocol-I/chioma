# Database Schema Reference

Chioma uses PostgreSQL with TypeORM entities and versioned migrations. Entity decorators are the source of truth for runtime relationships; migrations in `backend/src/migrations/` are the source of truth for deployed table changes.

## Where to look

- Entity definitions: `backend/src/modules/**/entities/*.entity.ts`
- Primary data entities: `backend/src/modules/users/entities/user.entity.ts`, `backend/src/modules/properties/entities/property.entity.ts`, and `backend/src/modules/rent/entities/rent-contract.entity.ts`
- Migrations: `backend/src/migrations/*.ts`
- ER diagram source: `docs/data-model.er.mmd`
- ER regeneration: `cd backend && npm run docs:er`

## Core tables

| Table                                 | Primary purpose                  | Important columns                                                                   | Key relationships                                                            |
| ------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `users`                               | Accounts and platform roles      | `id`, `email`, `role`, `is_active`, `created_at`                                    | Owns properties, agreements, payments, disputes, and reviews                 |
| `properties`                          | Landlord listings                | `id`, `landlord_id`, `title`, `status`, `rental_mode`, `city`, `state`              | Belongs to `users`; has units, images, amenities, availability, and bookings |
| `property_listing_drafts`             | Saved incomplete listings        | `id`, `owner_id`, `property_id`, `draft_data`, `current_step`                       | Belongs to a property owner                                                  |
| `rental_units`                        | Rentable units inside a property | `id`, `property_id`, `name`, `status`, `monthly_rent`                               | Belongs to `properties`                                                      |
| `rent_contracts` or `rent_agreements` | Active lease lifecycle           | `id`, `property_id`, `landlord_id`, `tenant_id`, `status`, `start_date`, `end_date` | Links properties and users; has payments, escrow, NFTs, and disputes         |
| `sublet_bookings`                     | Short-term reservations          | `id`, `property_id`, `guest_id`, `host_id`, `status`, `check_in`, `check_out`       | Links a property, guest, and host                                            |
| `payments`                            | Fiat and crypto payment records  | `id`, `user_id`, `agreement_id`, `amount`, `currency`, `status`                     | Belongs to users and optionally agreements; may use a payment method         |
| `payment_schedules`                   | Recurring rent schedules         | `id`, `agreement_id`, `amount`, `due_date`, `status`                                | Belongs to a rent agreement                                                  |
| `payment_methods`                     | Saved tenant payment instruments | `id`, `user_id`, `type`, `provider`, `is_default`                                   | Belongs to a user                                                            |
| `stellar_escrows`                     | Security-deposit escrow state    | `id`, `agreement_id`, `source_account`, `destination_account`, `status`, `amount`   | Belongs to an agreement; has conditions and signatures                       |
| `disputes`                            | Agreement and escrow disputes    | `id`, `agreement_id`, `opened_by`, `status`, `reason`, `resolution`                 | Belongs to an agreement and users; has evidence, comments, events, and votes |
| `maintenance_requests`                | Tenant maintenance cases         | `id`, `property_id`, `tenant_id`, `status`, `priority`, `category`                  | Links a property and tenant                                                  |
| `documents`                           | Stored file metadata             | `id`, `owner_id`, `name`, `mime_type`, `storage_key`, `scan_status`                 | Belongs to an owning user                                                    |
| `notifications`                       | User notification records        | `id`, `user_id`, `type`, `title`, `read_at`                                         | Belongs to a user                                                            |
| `messages`                            | Conversation messages            | `id`, `chat_room_id`, `sender_id`, `content`, `created_at`                          | Belongs to a chat room and sender                                            |
| `chat_rooms`                          | Conversations                    | `id`, `type`, `name`, `created_at`                                                  | Has participants and messages                                                |
| `audit_logs`                          | Immutable administrative events  | `id`, `actor_id`, `action`, `resource_type`, `resource_id`, `metadata`              | References an actor and affected resource                                    |
| `api_keys`                            | Developer credentials            | `id`, `user_id`, `name`, `key_hash`, `scopes`, `expires_at`                         | Belongs to a developer user                                                  |
| `kyc_verifications`                   | Identity verification state      | `id`, `user_id`, `status`, `provider`, `risk_score`                                 | Belongs to a user                                                            |

Additional modules follow the same entity-and-migration pattern, including auth, reviews, referrals, favorites, screening, fraud, webhooks, analytics, Stellar, and profile metadata. For a complete table inventory, run:

```bash
cd backend
rg '@Entity\\(' src/modules src/ --glob '*.entity.ts'
```

## Relationship conventions

- Entity primary keys are UUIDs unless a migration explicitly defines another type.
- Foreign keys use the related entity's `id` plus an explicit relation in TypeORM.
- Junction or history tables preserve many-to-many links and immutable events.
- Mutating lifecycle tables use explicit status enums and timestamps.
- Soft-deleted records retain `deleted_at` only where the entity enables soft deletion.
- Monetary values use decimal database columns and are never used as JavaScript floating-point calculations.

## Example: property search

```sql
SELECT p.id, p.title, p.city, p.monthly_rent
FROM properties p
WHERE p.status = 'published'
  AND p.city = 'Lagos'
ORDER BY p.created_at DESC
LIMIT 20;
```

## Example: agreement payment history

```sql
SELECT pay.id, pay.amount, pay.currency, pay.status, pay.created_at
FROM payments pay
WHERE pay.agreement_id = 'agreement-uuid'
ORDER BY pay.created_at DESC;
```

## Migrations

Never edit an applied migration in place. Add a new migration for schema changes, update entities consistently, and include indexes and constraints in the migration. See `docs/database-migration-standards.md` and `docs/database-performance-optimization.md`.
