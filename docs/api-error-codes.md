# API Error Codes Reference

The API uses machine-readable error codes in the `error.code` field. Human-readable text is available in `error.message`; clients should switch on `code`, not localized or human-readable text.

## Response shape

```json
{
  "statusCode": 400,
  "code": "VAL_2002",
  "message": "One or more fields contain invalid data",
  "timestamp": "2026-12-19T19:10:40.992Z",
  "path": "/api/properties"
}
```

## Authentication and authorization

| Code        | Cause                                | Solution                                   |
| ----------- | ------------------------------------ | ------------------------------------------ |
| `AUTH_1001` | Invalid email or password            | Re-enter credentials or reset the password |
| `AUTH_1002` | Access token expired                 | Refresh the session and retry              |
| `AUTH_1003` | Access token is malformed or invalid | Obtain a new token                         |
| `AUTH_1004` | Authentication is required           | Sign in before retrying                    |
| `AUTH_1005` | User lacks permission                | Request the required role or permission    |
| `AUTH_1006` | Session expired                      | Sign in again                              |
| `AUTH_1007` | MFA verification is required         | Complete MFA                               |
| `AUTH_1008` | MFA verification code is invalid     | Re-enter the current code                  |
| `AUTH_1009` | Account is locked                    | Wait for lockout expiry or contact support |
| `AUTH_1010` | Account is disabled                  | Contact support                            |
| `AUTH_1011` | Requested user does not exist        | Verify the user identifier                 |

## Validation

| Code       | Cause                              | Solution                       |
| ---------- | ---------------------------------- | ------------------------------ |
| `VAL_2001` | Request failed validation          | Inspect field errors and retry |
| `VAL_2002` | Invalid input                      | Correct invalid fields         |
| `VAL_2003` | Required field missing             | Add all required fields        |
| `VAL_2004` | Format is invalid                  | Use the documented format      |
| `VAL_2005` | Value is outside the allowed range | Use an accepted range          |

## Resources

| Code       | Cause                             | Solution                   |
| ---------- | --------------------------------- | -------------------------- |
| `RES_3001` | Generic resource was not found    | Verify the identifier      |
| `RES_3002` | User was not found                | Verify the user ID         |
| `RES_3003` | Property was not found            | Verify the property ID     |
| `RES_3004` | Agreement was not found           | Verify the agreement ID    |
| `RES_3005` | Escrow was not found              | Verify the escrow ID       |
| `RES_3006` | Dispute was not found             | Verify the dispute ID      |
| `RES_3007` | Review was not found              | Verify the review ID       |
| `RES_3008` | Notification was not found        | Verify the notification ID |
| `RES_3009` | Maintenance request was not found | Verify the request ID      |
| `RES_3010` | Booking was not found             | Verify the booking ID      |

## Business rules

| Code       | Cause                              | Solution                                           |
| ---------- | ---------------------------------- | -------------------------------------------------- |
| `BUS_4001` | Operation violates a business rule | Review domain prerequisites                        |
| `BUS_4002` | Duplicate record exists            | Use the existing record or change identifying data |
| `BUS_4003` | Insufficient funds                 | Add funds or reduce the amount                     |
| `BUS_4004` | State transition is invalid        | Reload current state before retrying               |
| `BUS_4005` | Operation is not allowed           | Verify permissions and lifecycle state             |
| `BUS_4006` | Quota exceeded                     | Upgrade or wait until quota resets                 |
| `BUS_4007` | Resource already exists            | Retrieve or update the existing resource           |
| `BUS_4008` | Content is prohibited              | Remove prohibited content                          |

## Blockchain and external services

| Code range            | Category                                  | Typical causes                                                   | Solution                                                                  |
| --------------------- | ----------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `BC_5001`-`BC_5007`   | Stellar and smart contracts               | RPC outage, transaction failure, balance/address issues, timeout | Check network status, wallet balance, address, and transaction parameters |
| `EXT_6001`-`EXT_6007` | Payment, email, storage, or KYC providers | Provider unavailable or rejected request                         | Retry with backoff or check provider status/configuration                 |

## Infrastructure, rate limits, and data

| Code range              | Category                                   | Typical causes                                                          | Solution                                                                  |
| ----------------------- | ------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `NET_7001`-`NET_7004`   | Network infrastructure                     | Timeout, refused connection, retry exhaustion                           | Retry with backoff and verify service connectivity                        |
| `RATE_8001`-`RATE_8003` | Rate limiting                              | Too many requests or suspicious activity                                | Back off and use the `Retry-After` header                                 |
| `DATA_9001`-`DATA_9008` | Encryption, database, cache, and integrity | Encryption mismatch, database/cache failure, corrupted or tampered data | Verify configuration and data integrity; do not retry tampered ciphertext |

## Concurrency and system errors

| Code range                  | Category                   | Typical causes                                                            | Solution                                               |
| --------------------------- | -------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| `LOCK_10001`-`LOCK_10004`   | Locking or idempotency     | Lock unavailable, timeout, missing key, duplicate key                     | Retry safely; submit one idempotency key per operation |
| `SYS_11001`-`SYS_11005`     | System and configuration   | Internal failure, unavailable service, feature unimplemented, maintenance | Retry later or contact support                         |
| `RESIL_12001`-`RESIL_12003` | Resilience and degradation | Capacity exceeded, degraded service, feature disabled                     | Wait and retry; use documented fallback behavior       |
| `UNKNOWN`                   | Unclassified failure       | Unexpected server or client error                                         | Inspect server logs and retry only when safe           |

The authoritative enum is [`backend/src/common/errors/error-codes.ts`](../backend/src/common/errors/error-codes.ts). Update this reference whenever the enum changes.
