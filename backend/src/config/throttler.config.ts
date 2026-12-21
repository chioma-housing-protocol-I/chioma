import type { ExecutionContext } from '@nestjs/common';
import type { ThrottlerOptions } from '@nestjs/throttler';

/**
 * Metadata key @nestjs/throttler writes when a route or controller uses
 * `@Throttle({ <name>: { limit, ttl } })`.
 */
const THROTTLER_LIMIT_KEY = 'THROTTLER:LIMIT';

function envInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * True when the handler or its controller explicitly opted into the named
 * throttler via `@Throttle({ [name]: ... })`.
 */
export function routeOptsIntoThrottler(
  context: ExecutionContext,
  name: string,
): boolean {
  const key = THROTTLER_LIMIT_KEY + name;
  return (
    Reflect.getMetadata(key, context.getHandler()) !== undefined ||
    Reflect.getMetadata(key, context.getClass()) !== undefined
  );
}

/**
 * Named throttlers for the global ThrottlerGuard.
 *
 * @nestjs/throttler applies EVERY named throttler to EVERY route unless the
 * route skips it. The `auth` and `strict` tiers are deliberately tight
 * (single-digit requests per minute), so applying them globally would cap a
 * client's entire API usage at that rate. They are therefore opt-in: they
 * only run on routes that declare them with `@Throttle({ auth: ... })` or
 * `@Throttle({ strict: ... })`. The `default` tier applies everywhere.
 *
 * Every value falls back to a safe default so a missing env var can never
 * produce a NaN limit.
 */
export function buildThrottlers(): ThrottlerOptions[] {
  return [
    {
      name: 'default',
      ttl: envInt('RATE_LIMIT_TTL', 60_000),
      limit: envInt('RATE_LIMIT_MAX', 100),
    },
    {
      name: 'auth',
      ttl: envInt('RATE_LIMIT_AUTH_TTL', 60_000),
      limit: envInt('RATE_LIMIT_AUTH_MAX', 5),
      skipIf: (context) => !routeOptsIntoThrottler(context, 'auth'),
    },
    {
      name: 'strict',
      ttl: envInt('RATE_LIMIT_STRICT_TTL', 60_000),
      limit: envInt('RATE_LIMIT_STRICT_MAX', 10),
      skipIf: (context) => !routeOptsIntoThrottler(context, 'strict'),
    },
  ];
}
