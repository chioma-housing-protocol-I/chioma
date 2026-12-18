import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferralModule } from '../referral/referral.module';
import { AuditModule } from '../audit/audit.module';
import { SecurityModule } from '../security/security.module';
import { QueuesModule } from '../queues/queues.module';
import { JWT_ACCESS_TOKEN_EXPIRY } from '../../common/constants/business-rules.constants';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthMetricsService } from './services/auth-metrics.service';
import { AuthMetricsController } from './controllers/auth-metrics.controller';
import { StellarAuthService } from './services/stellar-auth.service';
import { StellarAuthController } from './controllers/stellar-auth.controller';
import { LoginActivityController } from './controllers/login-activity.controller';
import { User } from '../users/entities/user.entity';
import { AuthMetric } from './entities/auth-metric.entity';
import { MfaDevice } from './entities/mfa-device.entity';
import { LoginActivity } from './entities/login-activity.entity';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RefreshTokenStrategy } from './strategies/refresh-token.strategy';
import { MfaService } from './services/mfa.service';
import { PasswordPolicyService } from './services/password-policy.service';
import { LoginActivityService } from './services/login-activity.service';
import { SessionCleanupService } from './cron/session-cleanup.service';
import { OAuth2Service } from './oauth/oauth2.service';
import { OAuth2ClientService } from './oauth/oauth2-client.service';
import { OAuth2Controller } from './oauth/oauth2.controller';
import { OAuthAccount } from './oauth/entities/oauth-account.entity';
import { OAuthState } from './oauth/entities/oauth-state.entity';
import { RbacService } from './rbac/rbac.service';
import { PermissionsGuard } from './guards/permissions.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      AuthMetric,
      MfaDevice,
      LoginActivity,
      OAuthAccount,
      OAuthState,
    ]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error('JWT_SECRET is required');
        }
        return {
          secret,
          signOptions: {
            expiresIn: JWT_ACCESS_TOKEN_EXPIRY,
          },
        };
      },
      inject: [ConfigService],
    }),
    NotificationsModule,
    ReferralModule,
    AuditModule,
    SecurityModule,
    // Excluded during static OpenAPI generation (no Redis available there),
    // matching how QueuesModule is already gated in app.module.ts.
    ...(process.env.OPENAPI_GENERATE !== 'true' ? [QueuesModule] : []),
  ],
  controllers: [
    AuthController,
    StellarAuthController,
    AuthMetricsController,
    LoginActivityController,
    OAuth2Controller,
  ],
  providers: [
    AuthService,
    AuthMetricsService,
    StellarAuthService,
    OAuth2Service,
    OAuth2ClientService,
    MfaService,
    PasswordPolicyService,
    LoginActivityService,
    JwtStrategy,
    RefreshTokenStrategy,
    SessionCleanupService,
    RbacService,
    PermissionsGuard,
  ],
  exports: [
    AuthService,
    AuthMetricsService,
    OAuth2Service,
    MfaService,
    PasswordPolicyService,
    LoginActivityService,
    RbacService,
    PermissionsGuard,
    JwtModule,
    PassportModule,
  ],
})
export class AuthModule {}
