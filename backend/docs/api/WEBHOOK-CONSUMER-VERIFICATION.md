# Verifying Chioma Webhooks (#1952)

For consumers receiving events from Chioma. Verification of webhooks sent *to* Chioma is covered in `WEBHOOK_SIGNATURE_VERIFICATION.md`.

## Request

Each delivery is a `POST` with a JSON body `{ "event", "timestamp", "data" }` and these headers:

- `X-Webhook-Timestamp`: Unix time in **milliseconds**
- `X-Webhook-Signature`: lowercase hex HMAC-SHA256 of `<X-Webhook-Timestamp>.<raw body>`

The key is the endpoint's `secret`. Register endpoints with your own high-entropy `secret`: none is generated for you, and without one the server falls back to its shared `WEBHOOK_SIGNATURE_SECRET`.

## Verification (Node.js)

```ts
import crypto from 'crypto';

function verify(
  rawBody: string,
  timestamp: string,
  signature: string,
  secret: string,
): boolean {
  if (!(Math.abs(Date.now() - Number(timestamp)) <= 5 * 60 * 1000)) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest();
  const received = Buffer.from(signature, 'hex');
  return (
    received.length === expected.length &&
    crypto.timingSafeEqual(received, expected)
  );
}
```

Verify against the raw bytes received, before any JSON parsing or re-serialisation. Reject with `401` on failure. The five-minute window is a recommendation matching what Chioma applies to inbound webhooks.

## Delivery and retries

- Events: see `src/modules/webhooks/webhook-event.ts`.
- A delivery succeeds on a 2xx response; the request timeout is 10 seconds.
- Failed deliveries are retried on a jittered backoff (see `webhook-backoff.ts`), and each attempt is signed with a new timestamp.
- Automatic retries are held in process memory, so a server restart drops pending ones.
- Deliveries can repeat, so make handlers idempotent. No unique delivery ID is sent.
- A manual retry by `deliveryId` currently wraps the stored envelope again, so the original payload arrives at `data.data`.
