# Request/Response Logging and Correlation IDs (#1953)

Describes what the code does today. It was written from the source and was not verified against a running server.

## Components

| Component | Registered in | Role |
| --------- | ------------- | ---- |
| `RequestIdMiddleware` | `app.module.ts` | Reuses the incoming `X-Request-ID` or generates a UUID, stores it in the request context and returns it in the response header. |
| `LoggerMiddleware` | `main.ts` | Writes one structured `HTTP` record when the response finishes. |
| `LoggingInterceptor` | `main.ts` | Logs incoming, outgoing and error events for requests that reach a handler. |

`/health` is skipped by both loggers. Requests rejected by guards or earlier middleware may not appear in the interceptor's logs.

## Tracing a request

Send `X-Request-ID` with the request, or read it from the response, then search logs for that value as `correlationId`. It also appears as `error.requestId` in error responses.

## Record contents

The middleware record holds method, URL, status, response time, IP, user agent, correlation ID, headers, request and response bodies and response size. Level is `ERROR` for 5xx, `WARN` for 4xx or responses slower than `LOG_SLOW_REQUEST_THRESHOLD` (default 500 ms), otherwise `INFO`.

## Redaction and limits

- Headers: the middleware redacts `authorization` and `cookie`; the interceptor also redacts `x-api-key`.
- Body fields with credential names (`password`, `token`, `secret` and others listed in `logger.middleware.ts`) are redacted by exact, case-insensitive name.
- The middleware truncates response bodies over `LOG_MAX_BODY_CHARS` (default 4096).

## Known gaps

- The middleware does not redact `x-api-key`, and neither logger redacts `x-csrf-token` or `x-xsrf-token`.
- The `set-cookie` response header is not redacted.
- URLs are logged with their query strings, so tokens passed as query parameters appear in logs.
- Other personal data in bodies (for example email addresses) is logged as is.
- The interceptor does not truncate response bodies.
- A client-supplied `X-Request-ID` is accepted without validation.

Restrict log access and retention accordingly.
