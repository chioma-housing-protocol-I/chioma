# PII Data Masking for Non-Production Snapshots

Related issue: #1960

Production database snapshots must never reach staging, QA, or developer machines with real personally identifiable information (PII). This document sets out the masking rules and the process for applying them. It adds to [data-protection-and-privacy.md](./data-protection-and-privacy.md).

## Masking rules

| Data type    | Rule                                              | Example output              |
| ------------ | ------------------------------------------------- | --------------------------- |
| Email        | `user_<id-hash>@example.invalid`                  | `user_9f2c1a@example.invalid` |
| Phone        | Keep the country code, replace the rest with fixed digits | `+234 000 000 1234`         |
| First/last name | Replace with a deterministic fake name, seeded by the user id | `Jane Doe`                  |
| Street address | Replace the street line. Keep the city and country | `1 Masked Street, Lagos`    |
| Date of birth | Shift to January 1 of the same year             | `1990-01-01`                |
| KYC documents / IDs | Null out, or replace with a placeholder reference | `MASKED`                    |
| Wallet addresses | Keep them. They are public on-chain data         | unchanged                   |
| Password hashes / tokens | Replace with a known dev-only hash, and revoke all tokens | n/a                     |

### Principles

- **Deterministic:** the same input always gives the same masked output, so joins and uniqueness constraints still work.
- **Irreversible:** use a keyed hash with a secret that exists only in the masking job, never a reversible encoding.
- **Format-preserving:** masked values must still pass validation rules (email format, phone format).
- **Uniqueness kept:** columns with unique indexes, such as `users.email`, must stay unique after masking.

## Process

1. Restore the production snapshot into an **isolated** database that only the masking job can reach.
2. Run the masking SQL/scripts on every table that holds PII.
3. Run the verification queries (see below). If any check fails, the snapshot must not be published.
4. Dump the masked database and publish it to the non-production snapshot bucket.
5. Drop the isolated database.

## Verification queries

```sql
-- No real email domains remain
SELECT COUNT(*) FROM users WHERE email NOT LIKE '%@example.invalid';

-- No unmasked phone numbers remain
SELECT COUNT(*) FROM users
WHERE phone IS NOT NULL AND phone NOT LIKE '% 000 000 %';
```

Every query must return `0`.

## Adding new PII columns

When a migration adds a column that holds PII, the same PR must:

- add a masking rule for that column to this document and to the masking job, and
- add a verification query for it.
