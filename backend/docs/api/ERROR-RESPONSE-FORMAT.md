# Error Response Format (#1949)

Describes what the code does today. It was written from the source and was not verified against a running server.

## Standard envelope

`AllExceptionsFilter` (`src/common/filters/all-exceptions.filter.ts`) is registered globally through `APP_FILTER`. It returns:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": ["email must be an email"],
    "details": [{ "message": "email must be an email" }],
    "timestamp": "2026-01-01T00:00:00.000Z",
    "requestId": "550e8400-e29b-41d4-a716-446655440000",
    "path": "/api/v1/example"
  }
}
```

The HTTP status is carried by the response status line, not the body. `details` is omitted when there is nothing to report. `message` is a string or an array of strings. All string values are escaped before being returned. Codes are defined in `src/common/errors/error-codes.ts`.

## Mapping

| Exception                        | Status                  | `error.code`                                   |
| -------------------------------- | ----------------------- | ---------------------------------------------- |
| `BaseAppError`                   | its `statusCode`        | its `code`                                     |
| `HttpException`                  | its status              | its `code`, otherwise a per-status default     |
| Validation messages (400 or 422) | 400 or 422              | `VALIDATION_FAILED`                            |
| Any 429 `HttpException`          | 429, `Retry-After: 60`  | `RATE_LIMIT_EXCEEDED`                          |
| TypeORM `EntityNotFoundError`    | 404                     | `RESOURCE_NOT_FOUND`                           |
| Postgres unique violation        | 409                     | `DUPLICATE_ENTRY`                              |
| Other `QueryFailedError`         | 500                     | `DATABASE_ERROR`                               |
| Anything else                    | 500                     | `INTERNAL_SERVER_ERROR`                        |

For 429 responses the filter sets `Retry-After: 60`, replacing any value set earlier.

## Responses that do not use the envelope

- `ThreatDetectionMiddleware` writes its 429 directly as `{ statusCode, message, timestamp }`.
- Health endpoints write their own result bodies, including on failure statuses.

Clients should check the HTTP status first and not assume `error` is present.

## Other documents

`ERROR-CODES.md` and parts of `../ERROR_HANDLING.md` still show the older flat `{ statusCode, message, error }` shape. For the response shape, the filter is authoritative.
