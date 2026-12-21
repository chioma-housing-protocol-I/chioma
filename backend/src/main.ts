import * as Sentry from '@sentry/nestjs';
import { startTracing } from './common/tracing/tracing';

// Initialize OpenTelemetry tracing FIRST
if (process.env.OTEL_ENABLED !== 'false') {
  startTracing();
}

// Initialize Sentry BEFORE loading any other module
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT || 'development',
  // Performance Monitoring: capture 100% of transactions in dev, tune for prod
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.2 : 1.0,
  // Disable Sentry if no DSN is configured (e.g. local dev without credentials)
  enabled: !!process.env.SENTRY_DSN,
});

import * as express from 'express';
import { NestFactory } from '@nestjs/core';
import {
  HttpStatus,
  ValidationPipe,
  VersioningType,
  Logger,
} from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { LoggerMiddleware } from './common/middleware/logger.middleware';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { RateLimitInterceptor } from './common/interceptors/rate-limit.interceptor';
import { ConfigService } from '@nestjs/config';
import { LoggerService } from './common/services/logger.service';
import { registerGracefulShutdown } from './config/graceful-shutdown';
import { OpenApiDocumentRegistryService } from './common/validation/openapi-document-registry.service';
import { EnvironmentVariables } from './config/environment-variables';
import { EncryptionService } from './modules/stellar/services/encryption.service';
import {
  getCorsConfig,
  validateCorsConfig,
  corsRejectionHandler,
} from './config/cors.config';
import { DataSource } from 'typeorm';
import { dataSourceWarmUpQuery, startPoolWarmUp } from './database/pool-warmer';

const bootstrapLogger = new Logger('Bootstrap');

// Graceful shutdown state
let isShuttingDown = false;
let activeConnections = 0;

async function bootstrap() {
  // ── Pre-DI encryption key check ────────────────────────────────────────────
  // Validate the raw environment variable before NestJS boots so operators
  // see a clear fatal message at the very top of the log rather than a
  // cryptic DI error buried further down.
  const rawEncryptionKey = process.env.STELLAR_ENCRYPTION_KEY ?? '';
  const { valid: envKeyValid, reason: envKeyReason } =
    EncryptionService.validateKeyString(rawEncryptionKey);

  if (!envKeyValid) {
    bootstrapLogger.fatal(
      `[STARTUP] Encryption key validation failed: ${envKeyReason}. ` +
        'Application will not start. ' +
        'Set STELLAR_ENCRYPTION_KEY to a strong random secret of at least 32 characters.',
    );
    process.exit(1);
  }

  bootstrapLogger.log('[STARTUP] Encryption key pre-check passed.');

  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  // Use custom logger service
  const loggerService = app.get(LoggerService);
  app.useLogger(loggerService);

  const configService: ConfigService<EnvironmentVariables, true> =
    app.get(ConfigService);

  // Security headers come from SecurityHeadersMiddleware (AppModule).
  app.getHttpAdapter().getInstance().disable('x-powered-by');

  // Validate CORS configuration
  validateCorsConfig();

  // Apply CORS configuration
  const corsConfig = getCorsConfig();
  app.enableCors(corsConfig);
  // Converts a rejected-origin error into an explicit 403 (see corsRejectionHandler).
  app.use(corsRejectionHandler);

  app.setGlobalPrefix('api', {
    exclude: [
      'health',
      'health/detailed',
      'security.txt',
      '.well-known',
      'developer-portal',
      'metrics',
    ],
  });

  // Configure request size limits
  const jsonLimit =
    configService.get('REQUEST_SIZE_LIMIT_JSON', { infer: true }) || '1mb';
  const urlencodedLimit =
    configService.get('REQUEST_SIZE_LIMIT_URLENCODED', { infer: true }) ||
    '1mb';
  const rawBodySaver = (
    req: express.Request & { rawBody?: string },
    _res: express.Response,
    buffer: Buffer,
  ) => {
    if (buffer.length > 0) {
      req.rawBody = buffer.toString('utf8');
    }
  };

  // Stamp request start time as the outermost layer so wall-clock latency
  // includes auth, guards, and all middleware — including rejected 401/403s.
  if (process.env.RESPONSE_TIME_ENABLED !== 'false') {
    app.use(
      (
        req: express.Request & { _startTime?: number },
        _res: express.Response,
        next: express.NextFunction,
      ) => {
        req._startTime = Date.now();
        next();
      },
    );
  }

  app.use(express.json({ limit: jsonLimit, verify: rawBodySaver }));
  app.use(
    express.urlencoded({
      extended: true,
      limit: urlencodedLimit,
      verify: rawBodySaver,
    }),
  );

  const loggerMiddleware = new LoggerMiddleware(loggerService);
  app.use(loggerMiddleware.use.bind(loggerMiddleware));

  // DeprecationInterceptor is registered once, as an APP_INTERCEPTOR in
  // AppModule; registering it here too set every deprecation header twice.
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new RateLimitInterceptor(),
  );

  // Enhanced ValidationPipe configuration
  const isProduction =
    configService.get('NODE_ENV', { infer: true }) === 'production';
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      skipMissingProperties: false,
      disableErrorMessages: isProduction,
      // 422 Unprocessable Entity (#2062): the request is syntactically
      // valid (parses as JSON) but fails schema validation, which is
      // what 422 means per RFC 4918, and matches this codebase's own
      // existing convention of using 422 for "well-formed but semantically
      // invalid" (see HttpStatus.UNPROCESSABLE_ENTITY usage in
      // common/errors/domain-errors.ts). The Nest default here is 400,
      // which this app otherwise reserves for malformed request syntax.
      errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      exceptionFactory: new ValidationPipe({
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }).createExceptionFactory(),
    }),
  );

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  const config = new DocumentBuilder()
    .setTitle('Chioma API')
    .setDescription(
      'REST API for Chioma — a Stellar blockchain-based rental payment platform. ' +
        'Supports landlords, agents, and tenants with JWT and Stellar (SEP-0010) authentication, ' +
        'rent agreements, payments, escrow, disputes, and KYC.',
    )
    .setVersion('1.0')
    .setContact('Chioma', 'https://chioma.app', 'support@chioma.app')
    .setLicense('Open Source', 'https://github.com/chioma/chioma')
    .addServer(
      configService.get('API_BASE_URL', { infer: true }) ||
        'http://localhost:5000',
      'Default',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT access token from /auth/login or /auth/register',
      },
      'JWT-auth',
    )
    .addTag(
      'Authentication',
      'Register, login, MFA, password reset, Stellar auth',
    )
    .addTag('Users', 'Current user profile and settings')
    .addTag('Rent Agreements', 'Create and manage rental agreements')
    .addTag('Properties', 'Property listings and search')
    .addTag('Payments', 'Payments, payment methods, schedules')
    .addTag('Stellar', 'Stellar accounts, payments, escrow')
    .addTag('Anchor', 'Fiat deposit/withdraw via Stellar anchors')
    .addTag('Disputes', 'Dispute creation and resolution')
    .addTag('Audit Logs', 'Audit and compliance logs')
    .addTag('Security', 'security.txt and security policy')
    .addTag('Health', 'Service health checks')
    .addTag('Storage', 'File upload/download URLs')
    .addTag('Reviews', 'Property and user reviews')
    .addTag('KYC', 'Identity verification')
    .addTag('Maintenance', 'Maintenance requests')
    .addTag('System', 'Root and misc endpoints')
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    operationIdFactory: (controllerKey: string, methodKey: string) =>
      `${controllerKey}_${methodKey}`,
  });

  // Make the generated schema available to ResponseSchemaValidationInterceptor
  // so handlers annotated with @ValidateResponseSchema can be checked against
  // it at runtime (see common/interceptors/response-schema-validation.interceptor.ts).
  app.get(OpenApiDocumentRegistryService).setDocument(document);

  // Public API docs are off in production unless explicitly enabled.
  const swaggerEnabled =
    !isProduction || process.env.SWAGGER_ENABLED === 'true';
  if (swaggerEnabled) {
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'list',
        filter: true,
        showRequestDuration: true,
      },
      customSiteTitle: 'Chioma API Docs',
    });
  }

  registerGracefulShutdown(app, { logger: bootstrapLogger });

  // ── Post-DI encryption round-trip check ────────────────────────────────────
  // onModuleInit already throws for an invalid key, but this explicit check
  // runs after all modules are initialised and confirms the fully-wired
  // service can encrypt and decrypt successfully before accepting traffic.
  try {
    const encryptionService = app.get(EncryptionService);
    encryptionService.testRoundTrip();
    bootstrapLogger.log('[STARTUP] EncryptionService round-trip check passed.');
  } catch (err) {
    bootstrapLogger.fatal(
      `[STARTUP] EncryptionService round-trip check failed: ${(err as Error).message}. ` +
        'Application will not start.',
    );
    await app.close();
    process.exit(1);
  }

  // Pre-warm half the connection pool while the listener is starting. This is
  // deliberately fire-and-forget: bootstrap never waits on a warm-up query.
  const dataSource = app.get(DataSource);
  const poolMax = Number(
    (dataSource.options as { extra?: { max?: number } }).extra?.max ?? 20,
  );
  const cancelPoolWarmUp = startPoolWarmUp(
    dataSourceWarmUpQuery(dataSource),
    { maxConnections: poolMax },
    {
      log: (message) => bootstrapLogger.log(`[STARTUP] ${message}`),
      warn: (message, context) =>
        bootstrapLogger.warn(`[STARTUP] ${message}`, context),
    },
  );

  const port = process.env.PORT ?? 5000;
  const server = await app.listen(port);
  bootstrapLogger.log(`Application started on port ${port}`);

  // ==================== GRACEFUL SHUTDOWN ====================
  // Track active connections
  server.on('connection', (conn) => {
    activeConnections++;
    conn.on('close', () => {
      activeConnections--;
    });
  });

  // Handle graceful shutdown signals
  const gracefulShutdown = async (signal: string) => {
    if (isShuttingDown) {
      bootstrapLogger.warn(`Shutdown already in progress, ignoring ${signal}`);
      return;
    }

    isShuttingDown = true;
    cancelPoolWarmUp();
    bootstrapLogger.log(`Received ${signal}, starting graceful shutdown...`);

    // Stop accepting new connections
    server.close(async () => {
      bootstrapLogger.log('HTTP server closed');
    });

    // Wait for active connections to close (with timeout)
    const shutdownTimeout = parseInt(
      process.env.GRACEFUL_SHUTDOWN_TIMEOUT || '30000',
      10,
    );
    const startTime = Date.now();

    while (activeConnections > 0) {
      const elapsed = Date.now() - startTime;
      if (elapsed > shutdownTimeout) {
        bootstrapLogger.warn(
          `Graceful shutdown timeout exceeded. Forcing exit with ${activeConnections} active connections.`,
        );
        break;
      }
      bootstrapLogger.log(
        `Waiting for ${activeConnections} active connections to close...`,
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    // Close database connections
    try {
      const dataSource = app.get('DataSource');
      if (dataSource?.isInitialized) {
        bootstrapLogger.log('Closing database connections...');
        await dataSource.destroy();
        bootstrapLogger.log('Database connections closed');
      }
    } catch (error) {
      bootstrapLogger.error('Error closing database connections:', error);
    }

    // Close Redis connections
    try {
      const redisService = app.get('RedisService');
      if (redisService?.disconnect) {
        bootstrapLogger.log('Closing Redis connections...');
        await redisService.disconnect();
        bootstrapLogger.log('Redis connections closed');
      }
    } catch (error) {
      bootstrapLogger.error('Error closing Redis connections:', error);
    }

    // Close NestJS application
    await app.close();
    bootstrapLogger.log('Application closed successfully');
    process.exit(0);
  };

  // Register signal handlers
  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT');
  });

  // Handle uncaught exceptions
  process.on('uncaughtException', (error) => {
    bootstrapLogger.error('Uncaught Exception:', error);
    gracefulShutdown('uncaughtException');
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (reason, promise) => {
    bootstrapLogger.error(
      'Unhandled Rejection at:',
      promise,
      'reason:',
      reason,
    );
    gracefulShutdown('unhandledRejection');
  });
}
void bootstrap();
