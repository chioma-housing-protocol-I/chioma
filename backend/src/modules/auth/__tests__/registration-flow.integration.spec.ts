import * as bcrypt from 'bcryptjs';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

import { AuthService } from '../auth.service';
import { User, UserRole } from '../../users/entities/user.entity';
import { MfaDevice } from '../entities/mfa-device.entity';
import { EmailService } from '../../notifications/email.service';
import { PasswordPolicyService } from '../services/password-policy.service';
import { QueueManagementService } from '../../queues/services/queue-management.service';
import { MfaService } from '../services/mfa.service';
import { ReferralService } from '../../referral/referral.service';
import { LoggerService } from '../../../common/services/logger.service';
import { LockService } from '../../../common/lock';
import { EncryptedCacheService } from '../../../common/cache/encrypted-cache.service';
import { SecurityEventsService } from '../../security/security-events.service';
import type { RegisterDto } from '../dto/register.dto';

/**
 * End-to-end-style flow test for the complete user registration lifecycle
 * (#2280): register -> verify email -> log in.
 *
 * This is a service-level integration test, not an HTTP-level e2e test -
 * the existing `test/auth.e2e-spec.ts` HTTP suite is `describe.skip`'d
 * because it needs a real Postgres connection (comment in that file:
 * "User entity uses enum types not supported by SQLite"), which isn't
 * available in this environment. The existing `auth.service.spec.ts`
 * covers register/verifyEmail/login individually with fresh mocks per
 * test, but nothing chains them as one continuous flow against the same
 * evolving user record - that chaining is the actual gap this file fills,
 * using the same mocking approach as auth.service.spec.ts so it runs
 * without any external database.
 */
describe('User registration flow (register -> verify -> login)', () => {
  let service: AuthService;
  let userRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let mockJwtService: { sign: jest.Mock; verify: jest.Mock };

  const mockConfigService = {
    get: jest.fn((key: string) => {
      const config: Record<string, string> = {
        JWT_SECRET: 'test-secret',
        JWT_REFRESH_SECRET: 'test-refresh-secret',
        JWT_EXPIRATION: '15m',
        JWT_REFRESH_EXPIRATION: '7d',
      };
      return config[key];
    }),
  };

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };
    mockJwtService = { sign: jest.fn(), verify: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: userRepository },
        {
          provide: getRepositoryToken(MfaDevice),
          useValue: { findOne: jest.fn(), save: jest.fn() },
        },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: PasswordPolicyService,
          useValue: {
            validatePassword: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: EmailService,
          useValue: {
            sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
            sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
            sendAlertEmail: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: QueueManagementService,
          useValue: {
            addEmailJob: jest.fn().mockResolvedValue({
              finished: jest.fn().mockResolvedValue(undefined),
            }),
            addDataSyncJob: jest.fn().mockResolvedValue({
              finished: jest.fn().mockResolvedValue(undefined),
            }),
          },
        },
        {
          provide: MfaService,
          useValue: {
            checkMfaRequired: jest.fn().mockResolvedValue(false),
            generateMfaToken: jest.fn().mockResolvedValue(undefined),
            verifyMfaToken: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: ReferralService,
          useValue: {
            generateReferralCode: jest.fn().mockResolvedValue('REF12345'),
            trackReferral: jest.fn().mockResolvedValue(undefined),
            assignUniqueReferralCode: jest.fn(
              async (save: (code: string) => Promise<unknown>) => ({
                code: 'REF12345',
                result: await save('REF12345'),
              }),
            ),
          },
        },
        {
          provide: LoggerService,
          useValue: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
        },
        {
          provide: LockService,
          useValue: {
            withLock: jest.fn(
              async (
                _key: string,
                _ttlMs: number,
                fn: () => Promise<unknown>,
              ) => fn(),
            ),
          },
        },
        {
          provide: CACHE_MANAGER,
          useValue: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
        },
        {
          provide: EncryptedCacheService,
          useValue: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
        },
        {
          provide: SecurityEventsService,
          useValue: { createEvent: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => jest.clearAllMocks());

  it('registers, verifies, then logs in as the same user record evolves', async () => {
    const registerDto: RegisterDto = {
      email: 'flow-user@example.com',
      password: 'SecurePass123!',
      firstName: 'Flow',
      lastName: 'User',
      role: UserRole.USER,
    };

    // Step 1: register - no existing user, repository echoes back what it's given.
    let storedUser: Partial<User> = {
      id: 'flow-user-id',
      email: registerDto.email,
      firstName: registerDto.firstName,
      lastName: registerDto.lastName,
      role: UserRole.USER,
      isActive: true,
      emailVerified: false,
      failedLoginAttempts: 0,
      verificationToken: 'verification-token-123',
      verificationTokenExpires: new Date(Date.now() + 3600_000),
    };

    userRepository.findOne.mockResolvedValueOnce(null); // no existing user on register
    userRepository.create.mockReturnValue(storedUser);
    userRepository.save.mockImplementation(async (user) => {
      storedUser = { ...storedUser, ...user };
      return storedUser;
    });
    mockJwtService.sign
      .mockReturnValueOnce('register-access-token')
      .mockReturnValueOnce('register-refresh-token');
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed-password' as never);

    const registerResult = await service.register(registerDto);

    expect(registerResult.user.email).toBe(registerDto.email);
    expect(storedUser.emailVerified).toBe(false);

    // Step 2: verify email - lookup by the token issued during registration.
    userRepository.findOne.mockResolvedValueOnce(storedUser);

    await service.verifyEmail(storedUser.verificationToken as string);

    expect(storedUser.emailVerified).toBe(true);
    expect(storedUser.verificationToken).toBeNull();

    // Step 3: log in - the now-verified user should authenticate successfully.
    userRepository.findOne.mockResolvedValueOnce(storedUser);
    jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    mockJwtService.sign
      .mockReturnValueOnce('login-access-token')
      .mockReturnValueOnce('login-refresh-token');

    const loginResult = await service.login({
      email: registerDto.email,
      password: registerDto.password,
    });

    expect(loginResult).toHaveProperty('accessToken', 'login-access-token');
    expect(loginResult.user.email).toBe(registerDto.email);
  });

  it('rejects verification with a token that does not match any user', async () => {
    userRepository.findOne.mockResolvedValueOnce(null);

    await expect(service.verifyEmail('not-a-real-token')).rejects.toThrow();
  });
});
