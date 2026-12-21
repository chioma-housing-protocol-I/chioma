import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { Logger } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';

const logger = new Logger('CorsConfig');

/** Thrown by the `origin` callback below when an origin is not on the whitelist. */
export class CorsOriginRejectedError extends Error {
  constructor(origin: string, allowedOrigins: string[]) {
    super(
      `Origin ${origin} is not allowed by CORS policy. Allowed origins: ${allowedOrigins.join(', ')}`,
    );
    this.name = 'CorsOriginRejectedError';
  }
}

const WILDCARD_DOMAIN_PATTERN = /^(?:[a-zA-Z0-9-]+\.)+[a-zA-Z0-9-]+(?::\d+)?$/;

/**
 * Single source of truth for the CORS whitelist. Invalid configuration is
 * rejected here so startup fails instead of silently running with a broken
 * policy. An explicit `*` remains valid as the "allow any origin" token and
 * is separately warned about in production by validateCorsConfig().
 */
export function parseCorsOrigins(): string[] {
  const configured = process.env.CORS_ORIGINS;
  const origins = configured
    ? configured.split(',').map((origin) => origin.trim())
    : [process.env.FRONTEND_URL || 'http://localhost:3000'];

  if (origins.length === 0) {
    throw new Error('Invalid CORS origin: no origins configured');
  }

  for (const origin of origins) {
    if (origin === '*') {
      continue;
    }

    if (origin.startsWith('*.')) {
      const domain = origin.slice(2);
      if (!WILDCARD_DOMAIN_PATTERN.test(domain)) {
        throw new Error(`Invalid CORS origin: ${origin}`);
      }
      continue;
    }

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !parsed.hostname ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
  }

  return origins;
}

/**
 * Dynamic CORS configuration based on environment
 */
export function getCorsConfig(): CorsOptions {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const corsOrigins = parseCorsOrigins();

  const corsConfig: CorsOptions = {
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, postman)
      if (!origin) {
        return callback(null, true);
      }

      // Check if origin is in whitelist
      const isAllowed = corsOrigins.some((allowedOrigin) => {
        // Support wildcard subdomains
        if (allowedOrigin.startsWith('*.')) {
          // Match real subdomains only: "*.chioma.app" must accept
          // "https://app.chioma.app" but never "https://evilchioma.app".
          const domain = allowedOrigin.substring(2);
          let host: string;
          try {
            host = new URL(origin).hostname;
          } catch {
            return false;
          }
          return host.endsWith(`.${domain}`);
        }
        return origin === allowedOrigin;
      });

      if (isAllowed) {
        callback(null, true);
      } else {
        logger.warn(`CORS blocked request from origin: ${origin}`);
        callback(new CorsOriginRejectedError(origin, corsOrigins));
      }
    },
    credentials:
      process.env.CORS_CREDENTIALS === 'true' ||
      process.env.CORS_CREDENTIALS === undefined,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-ID',
      'X-XSRF-TOKEN',
      'X-CSRF-Token',
      'X-API-Key',
      'X-Webhook-Signature',
      'X-Webhook-Timestamp',
      'Accept',
      'Accept-Language',
      'Content-Language',
      'X-Idempotency-Key',
      'X-Client-Version',
      'X-Device-ID',
    ],
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-Request-ID',
      'X-Response-Time',
      'X-Total-Count',
      'Link',
      'ETag',
      'X-API-Version',
    ],
    // 24 hours for preflight cache
    maxAge: parseInt(process.env.CORS_MAX_AGE || '86400', 10),
    // Only set preflight continue in development
    preflightContinue: nodeEnv === 'development',
    // Only set success status in development
    optionsSuccessStatus: nodeEnv === 'development' ? 200 : 204,
  };

  logger.log(`CORS configured for environment: ${nodeEnv}`);
  logger.log(`Allowed origins: ${corsOrigins.join(', ')}`);
  logger.log(`Credentials enabled: ${corsConfig.credentials}`);

  return corsConfig;
}

/**
 * Validates CORS configuration on startup
 */
export function validateCorsConfig(): void {
  const corsOrigins = parseCorsOrigins();

  // Warn about insecure configurations in production
  if (process.env.NODE_ENV === 'production') {
    corsOrigins.forEach((origin) => {
      if (origin === '*') {
        logger.error(
          'CRITICAL: Wildcard CORS origin (*) detected in production! This is a security risk.',
        );
      }
      if (origin.startsWith('http://')) {
        logger.warn(
          `WARNING: Non-HTTPS origin detected in production: ${origin}`,
        );
      }
      if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
        logger.warn(
          `WARNING: Localhost origin detected in production: ${origin}`,
        );
      }
    });
  }
}

/**
 * The `cors` package rejects a disallowed origin by passing a
 * `CorsOriginRejectedError` to Express's `next(err)`, which Nest's own
 * exception filters never see (they only run inside the Nest request
 * pipeline, not for errors raised by raw Express middleware registered via
 * `app.enableCors`/`app.use`). Mount this immediately after
 * `app.enableCors()` so rejected origins get an explicit 403 instead of
 * falling through to Express's default 500 handler.
 */
export function corsRejectionHandler(
  err: Error,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (err instanceof CorsOriginRejectedError) {
    res.status(403).json({
      statusCode: 403,
      error: 'Forbidden',
      message: 'CORS policy does not allow this origin',
    });
    return;
  }
  next(err);
}
