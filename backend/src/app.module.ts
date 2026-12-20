import {
  Module,
  ValidationPipe,
  MiddlewareConsumer,
  NestModule,
  Logger,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/env.validation';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AgreementsModule } from './modules/agreements/agreements.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { StellarModule } from './modules/stellar/stellar.module';
import { DisputesModule } from './modules/disputes/disputes.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { StatusModule } from './modules/status/status.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { PaymentModule } from './modules/payments/payment.module';
import { ProfileModule } from './modules/profile/profile.module';
import { SecurityModule } from './modules/security/security.module';
import { AuthRateLimitMiddleware } from './modules/auth/middleware/rate-limit.middleware';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { BatchModule } from './modules/batch/batch.module';
import { FavoritesNotificationsBatchModule } from './modules/favorites-notifications-batch/favorites-notifications-batch.module';
import { SecurityHeadersMiddleware } from './common/middleware/security-headers.middleware';
import { RequestSizeLimitMiddleware } from './common/middleware/request-size-limit.middleware';
import { QueryDepthLimitMiddleware } from './common/middleware/query-depth-limit.middleware';
import { CsrfMiddleware } from './common/middleware/csrf.middleware';
import { ThreatDetectionMiddleware } from './common/middleware/threat-detection.middleware';
import { CacheModule } from '@nestjs/cache-manager';
import { redisStore } from 'cache-manager-redis-yet';
import { SentryModule } from '@sentry/nestjs/setup';
import { StorageModule } from './modules/storage/storage.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { DeveloperModule } from './modules/developer/developer.module';
import { SearchModule } from './modules/search/search.module';
import { JobQueueService } from './common/services/job-queue.service';
import { CompressionModule } from './common/middleware/compression.module';
import { CompressionMiddleware } from './common/middleware/compression.middleware';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { RateLimitingModule } from './modules/rate-limiting/rate-limiting.module';
import { upstashStore } from './common/cache/upstash-cache.store';
import { AppCacheModule } from './common/cache/cache.module';
import { I18nModule } from './modules/i18n/i18n.module';
import { LocalizationMiddleware } from './modules/i18n/middleware/localization.middleware';
import { CleanupModule } from './modules/cleanup/cleanup.module';
import { AiModule } from './modules/ai/ai.module';
import { LoggerModule } from './common/services/logger.module';
import { QueuesModule } from './modules/queues/queues.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { ScreeningModule } from './modules/screening/screening.module';
import { ReferralModule } from './modules/referral/referral.module';
import { InquiriesModule } from './modules/inquiries/inquiries.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { FinancialReportingModule } from './modules/financial-reporting/financial-reporting.module';
import { LockModule } from './common/lock';
import { IdempotencyModule } from './common/idempotency';
import { ResilienceModule } from './common/resilience';
import { ConcurrencyModule } from './common/concurrency';
import { FraudModule } from './modules/fraud/fraud.module';
import { TransactionModule } from './modules/transactions/transaction.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ApiVersionModule } from './common/api-versioning/api-version.module';
import { ResponseTimeInterceptor } from './common/interceptors/response-time.interceptor';
import { MetricsInterceptor } from './common/metrics.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { DatabaseTimeoutInterceptor } from './common/database.interceptor';
import { DeprecationInterceptor } from './common/interceptors/deprecation.interceptor';
import { ReadReplicaInterceptor } from './common/interceptors/read-replica.interceptor';
import { FieldFilteringInterceptor } from './common/interceptors/field-filtering.interceptor';
import { ContentNegotiationInterceptor } from './common/interceptors/content-negotiation.interceptor';
import { DatabaseBackpressureService } from './database/database-backpressure.service';
import { DatabaseBackpressureInterceptor } from './database/database-backpressure.interceptor';
import { createDatabaseConnectionOptions } from './database/database-config';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { FeatureFlagsModule } from './modules/feature-flags/feature-flags.module';
import { CertificatePinningModule } from './common/security/certificate-pinning.module';
import { OpenApiDocumentRegistryModule } from './common/validation/openapi-document-registry.module';
import { RbacModule } from './common/rbac/rbac.module';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { join } from 'path';

const appLogger = new Logger('AppModule');

@Module({
  imports: [
    CompressionModule,
    ...(process.env.NODE_ENV === 'test' ||
    process.env.OPENAPI_GENERATE === 'true'
      ? []
      : [SentryModule.forRoot()]),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [`.env.${process.env.NODE_ENV || 'development'}`, '.env'],
      validate: validateEnvironment,
    }),
    // Parallel, read-only GraphQL surface (#2050): lets clients request
    // only the fields they render instead of the full REST response
    // shape, which the properties list/detail REST endpoints always
    // eager-load (images, amenities, owner).
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
      sortSchema: true,
      playground: process.env.NODE_ENV !== 'production',
      introspection: process.env.NODE_ENV !== 'production',
    }),
    LoggerModule,
    LockModule,
    IdempotencyModule,
    ResilienceModule,
    ConcurrencyModule,
    RbacModule,
    CertificatePinningModule,
    OpenApiDocumentRegistryModule,
    require('./common/services/encryption.module').EncryptionModule,
    process.env.NODE_ENV === 'test' || process.env.OPENAPI_GENERATE === 'true'
      ? CacheModule.register({
          isGlobal: true,
          ttl: 600,
          max: 100,
        })
      : CacheModule.registerAsync({
          isGlobal: true,
          inject: [],
          useFactory: async () => {
            // Use Upstash REST API if URL is provided (better for serverless/Render)
            if (process.env.REDIS_URL && process.env.REDIS_TOKEN) {
              appLogger.log('[Redis] Using Upstash REST API');

              return {
                store: upstashStore({
                  url: process.env.REDIS_URL,
                  token: process.env.REDIS_TOKEN,
                  ttl: 600,
                }),
              };
            }

            // Fallback to ioredis for traditional Redis connections
            const Redis = require('ioredis');

            const redisConfig: any = {
              host: process.env.REDIS_HOST || 'localhost',
              port: parseInt(process.env.REDIS_PORT || '6379'),
              password: process.env.REDIS_PASSWORD || undefined,
              maxRetriesPerRequest: 3,
              retryStrategy(times: number) {
                const delay = Math.min(times * 50, 2000);
                return delay;
              },
              connectTimeout: 10000,
            };

            // Enable TLS for production Redis (e.g., Upstash)
            if (process.env.REDIS_TLS === 'true') {
              redisConfig.tls = {
                rejectUnauthorized: true,
              };
            }

            // Add username if provided (for Redis 6+ ACL)
            if (process.env.REDIS_USERNAME) {
              redisConfig.username = process.env.REDIS_USERNAME;
            }

            appLogger.log('[Redis] Using ioredis with TLS');

            const client = new Redis(redisConfig);

            return {
              store: await redisStore(client),
              ttl: 600,
            };
          },
        }),
    AppCacheModule,
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: parseInt(process.env.RATE_LIMIT_TTL!),
        limit: parseInt(process.env.RATE_LIMIT_MAX!),
      },
      {
        name: 'auth',
        ttl: parseInt(process.env.RATE_LIMIT_AUTH_TTL!),
        limit: parseInt(process.env.RATE_LIMIT_AUTH_MAX!),
      },
      {
        name: 'strict',
        ttl: parseInt(process.env.RATE_LIMIT_STRICT_TTL!),
        limit: parseInt(process.env.RATE_LIMIT_STRICT_MAX!),
      },
    ]),
    TypeOrmModule.forRootAsync({
      inject: [],
      useFactory: () => {
        const isTest = process.env.NODE_ENV === 'test';
        const openapiGenerate = process.env.OPENAPI_GENERATE === 'true';

        // For OpenAPI generation, return a minimal config that doesn't connect to DB
        if (openapiGenerate) {
          return {
            type: 'sqlite',
            database: ':memory:',
            namingStrategy: new SnakeNamingStrategy(),
            entities: [], // Don't load entities for OpenAPI generation
            synchronize: false,
            logging: false,
          };
        }

        if (isTest && process.env.DB_TYPE === 'sqlite') {
          return {
            type: 'sqlite',
            database: ':memory:',
            namingStrategy: new SnakeNamingStrategy(),
            entities: [__dirname + '/modules/**/*.entity{.ts,.js}'],
            synchronize: true,
            logging: false,
          };
        }
        const config = createDatabaseConnectionOptions(
          __dirname,
          isTest ? [] : [__dirname + '/migrations/*{.ts,.js}'],
        );
        const debugConfig = config as {
          host?: string;
          port?: number;
          database?: string;
          replication?: unknown;
          synchronize?: boolean;
          logging?: boolean;
          extra?: unknown;
        };
        appLogger.debug({
          host: debugConfig.host,
          port: debugConfig.port,
          database: debugConfig.database,
          // Removed username to prevent credential exposure in logs
          replicationEnabled: Boolean(debugConfig.replication),
          synchronize: debugConfig.synchronize,
          logging: debugConfig.logging,
          pool: debugConfig.extra,
        });
        return config;
      },
    }),
    AgreementsModule,
    AuditModule,
    AuthModule,
    UsersModule,
    PropertiesModule,
    StellarModule,
    DisputesModule,
    BookingsModule,
    MonitoringModule,
    StatusModule,
    // Load HealthModule only when not generating OpenAPI (avoids loading broken @nestjs/terminus in script)
    ...(process.env.OPENAPI_GENERATE !== 'true'
      ? [require('./health/health.module').HealthModule]
      : []),
    PaymentModule,
    NotificationsModule,
    BatchModule,
    ProfileModule,
    SecurityModule,
    I18nModule,
    StorageModule,
    ReviewsModule,
    FeedbackModule,
    DeveloperModule,
    SearchModule,
    CleanupModule,
    AiModule,
    FraudModule,
    FavoritesModule,
    FeatureFlagsModule,
    WebhooksModule,
    ScreeningModule,
    ReferralModule,
    InquiriesModule,
    AnalyticsModule,
    DocumentsModule,
    FinancialReportingModule,
    FavoritesNotificationsBatchModule,
    require('./modules/database-performance/database-performance.module')
      .DatabasePerformanceModule,
    TransactionModule,
    ...(process.env.OPENAPI_GENERATE !== 'true' ? [RateLimitingModule] : []),
    // Maintenance module
    require('./modules/maintenance/maintenance.module').MaintenanceModule,
    // KYC module
    require('./modules/kyc/kyc.module').KycModule,
    // Queue module
    ...(process.env.OPENAPI_GENERATE !== 'true' ? [QueuesModule] : []),
    // API versioning module
    ApiVersionModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    JobQueueService,
    {
      provide: 'APP_PIPE',
      useClass: ValidationPipe,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    DatabaseBackpressureService,
    // Registered first so it formats the response after all other mapping.
    {
      provide: APP_INTERCEPTOR,
      useClass: ContentNegotiationInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: DatabaseBackpressureInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTimeInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: MetricsInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TimeoutInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: DatabaseTimeoutInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: DeprecationInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ReadReplicaInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: FieldFilteringInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');

    consumer.apply(CompressionMiddleware).forRoutes('*');

    consumer.apply(LocalizationMiddleware).forRoutes('*');

    // Security headers middleware (applied to all routes)
    consumer.apply(SecurityHeadersMiddleware).forRoutes('*');

    // Request size limiting (applied to all routes)
    consumer.apply(RequestSizeLimitMiddleware).forRoutes('*');

    // Query depth limiting (applied to all routes)
    consumer.apply(QueryDepthLimitMiddleware).forRoutes('*');

    // CSRF protection (applied to all routes except excluded ones)
    consumer.apply(CsrfMiddleware).forRoutes('*');

    // Auth rate limiting (applied to specific auth routes)
    consumer
      .apply(AuthRateLimitMiddleware)
      .forRoutes(
        'auth/register',
        'auth/login',
        'auth/forgot-password',
        'auth/reset-password',
      );

    // Real-time threat detection (applied to all API routes)
    consumer.apply(ThreatDetectionMiddleware).forRoutes('api/*path');
  }
}
