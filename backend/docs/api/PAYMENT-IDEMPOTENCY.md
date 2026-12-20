# Payment Idempotency Keys (#1954)

Written from the source; not verified against a running server.

## Usage

| Endpoint                        | Key supplied as                                                             |
| ------------------------------- | --------------------------------------------------------------------------- |
| `POST /api/v1/payments`            | `Idempotency-Key` header (takes precedence) or `idempotencyKey` body field  |
| `POST /api/v1/payments/stellar/rent`   | `idempotencyKey` body field                                             |
| `POST /api/v1/payments/stellar/escrow` | `idempotencyKey` body field                                             |

The key is **optional**; without it there is no deduplication. Generate one UUID per intended payment and reuse it for retries of that payment only.

## Behaviour

- Successful results are cached for 24 hours per user and key, in Redis, or in process memory when Redis is unavailable.
- `POST /api/v1/payments` also looks up an existing payment by user and key, backed by a unique index.
- Locks (5 seconds) serialise concurrent requests by payment method or agreement.

## Limitations

- The request body is not compared: reusing a key with different data returns the first result.
- A declined charge is saved with the key. Retrying with that key returns the `FAILED` payment as a success response, so check `status`, and use a new key for a new attempt.
- The key has no length validation but the column holds 100 characters. A longer key would be expected to fail on save, after the gateway charge.
- The in-memory fallback is not shared between instances.
- A request lasting longer than the lock can overlap with a retry.
- Browser clients on another origin cannot send `Idempotency-Key`: the CORS `allowedHeaders` list in `src/config/cors.config.ts` contains `X-Idempotency-Key`, which the endpoint does not read. Such clients should use the `idempotencyKey` body field (#1934).
