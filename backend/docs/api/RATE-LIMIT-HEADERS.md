# Rate Limit Response Headers (#1950)

Describes what the code does today. It was written from the source and was not verified against a running server.

## Headers

| Header                 | Meaning                                  |
| ---------------------- | ---------------------------------------- |
| `X-RateLimit-Limit`    | Request allowance                        |
| `X-RateLimit-Remaining`| Requests left                            |
| `X-RateLimit-Reset`    | When the window resets (format varies)   |
| `X-RateLimit-Category` | Endpoint category (`RateLimitGuard` only)|
| `Retry-After`          | Seconds to wait, on throttled requests   |

`X-RateLimit-Limit`, `-Remaining` and `-Reset` are listed in the CORS `exposedHeaders`; `-Category` and `Retry-After` are not, so browser code on another origin cannot read those two.

## Where the values come from

| Source | Applies to | Notes |
| ------ | ---------- | ----- |
| `ThrottlerGuard` (`@nestjs/throttler`) | Global | Headers are set by the library. Three named throttlers are configured in `app.module.ts` (`default`, `auth`, `strict`), from the `RATE_LIMIT_*` variables. |
| `RateLimitGuard` | Controllers that use it (currently feedback) | `Reset` is an ISO-8601 string. |
| `RateLimitInterceptor` | Successful responses with no `X-RateLimit-Limit` yet | Sends a fixed placeholder: limit 100, remaining 100, reset now + 60 s (ISO-8601). |
| `AuthRateLimitMiddleware` | register, login, forgot-password, reset-password | Sends `Retry-After` on rejection only. |

## Known gaps

- Not every response carries these headers: errors raised before a guard sets them have none from the interceptor.
- The interceptor's values are placeholders and do not reflect real usage.
- `RateLimitGuard` derives `Limit` from the points remaining, so it is not the configured maximum.
- The library's header names and `Reset` units for named throttlers were not checked, because dependencies were not installed. Confirm them against a running instance.
- `RATE-LIMITING.md` describes `Reset` as a Unix timestamp, which does not match the ISO-8601 values above.

## Client guidance

Treat the headers as advisory. On `429`, honour `Retry-After` and back off with jitter.
