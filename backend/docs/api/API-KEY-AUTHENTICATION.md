# API Key Authentication (#1943)

Written from the source; not verified against a running server.

**Status:** keys can be managed, and `ApiKeyGuard` can validate them, but no route currently applies the guard. An API key therefore does not authenticate any request today.

## Managing keys

All routes are under `/developer` and require a user JWT.

| Method and path                                | Purpose                       |
| ---------------------------------------------- | ----------------------------- |
| `POST /developer/api-keys`                     | Create; raw key returned once |
| `GET /developer/api-keys`                      | List (masked)                 |
| `GET /developer/api-keys/expiring-soon`        | Keys expiring within 30 days  |
| `GET /developer/api-keys/:id`                  | Details                       |
| `PATCH /developer/api-keys/:id`                | Update                        |
| `POST /developer/api-keys/:id/rotate`          | Rotate with a 7-day overlap   |
| `GET /developer/api-keys/:id/rotation-history` | History                       |
| `DELETE /developer/api-keys/:id`               | Revoke                        |

Keys start with `chioma_sk_`, are stored as hashes and expire after 90 days by default.

## What the guard does

It accepts `X-API-Key: <key>` or `Authorization: Bearer <key>`, rejects invalid, expired or revoked keys with `401` (`API_KEY_INVALID`), and rejects missing scopes with `403` (`API_KEY_SCOPE_INSUFFICIENT`). It sets `request.user` to `{ id, apiKeyId }`, with no role or email.

Scopes: `properties:read`, `properties:write`, `bookings:read`, `bookings:write`, `payments:read`, `analytics:read`.

## Enabling it on a route (not done)

```ts
@UseGuards(ApiKeyGuard)
@RequireApiScopes('properties:read')
```

Before doing so:

- Stacking it with `JwtAuthGuard` requires both to pass. Accepting either needs a combined guard.
- A route without `@RequireApiScopes` accepts any valid key.
- Handlers that rely on `user.role` or `user.email` will not have them.
