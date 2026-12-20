import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import * as nock from 'nock';
import { OAuth2ClientService } from './oauth2-client.service';
import { OAuth2Provider } from './oauth2.types';
import { CertificatePinningService } from '../../../common/security/certificate-pinning.service';

describe('OAuth2ClientService', () => {
  let service: OAuth2ClientService;
  const baseUrl = 'https://mock-oauth-client.test';

  const mockConfigService = {
    get: jest.fn((key: string) => {
      const values: Record<string, string> = {
        OAUTH2_PROVIDER_URL: baseUrl,
        OAUTH2_CLIENT_ID: 'test-client',
        OAUTH2_CLIENT_SECRET: 'test-secret',
        OAUTH2_REDIRECT_URI: 'http://localhost/callback',
      };
      return values[key];
    }),
  };

  beforeEach(async () => {
    nock.cleanAll();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OAuth2ClientService,
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: CertificatePinningService,
          useValue: {
            getHttpsAgentForUrl: jest.fn(() => undefined),
            getHttpsAgent: jest.fn(() => undefined),
          },
        },
      ],
    }).compile();

    service = module.get<OAuth2ClientService>(OAuth2ClientService);
  });

  afterEach(() => {
    nock.cleanAll();
  });

  it('builds authorization URL with required parameters', () => {
    const url = service.buildAuthorizationUrl(
      OAuth2Provider.GOOGLE,
      'state-abc',
      'http://localhost/callback',
    );

    expect(url).toContain(`${baseUrl}/oauth/authorize`);
    expect(url).toContain('client_id=test-client');
    expect(url).toContain('state=state-abc');
    expect(url).toContain('response_type=code');
  });

  it('exchanges authorization code for tokens', async () => {
    nock(baseUrl).post('/oauth/token').reply(200, {
      access_token: 'access-123',
      refresh_token: 'refresh-123',
      token_type: 'Bearer',
      expires_in: 3600,
    });

    const tokens = await service.exchangeAuthorizationCode(
      OAuth2Provider.GOOGLE,
      'code-123',
      'http://localhost/callback',
    );

    expect(tokens.access_token).toBe('access-123');
    expect(tokens.refresh_token).toBe('refresh-123');
  });

  it('fetches user profile with bearer token', async () => {
    nock(baseUrl)
      .get('/oauth/userinfo')
      .matchHeader('authorization', 'Bearer access-123')
      .reply(200, {
        sub: 'user-1',
        email: 'user@example.com',
        given_name: 'Test',
        family_name: 'User',
      });

    const profile = await service.fetchUserProfile(
      OAuth2Provider.GOOGLE,
      'access-123',
    );

    expect(profile.id).toBe('user-1');
    expect(profile.email).toBe('user@example.com');
    expect(profile.firstName).toBe('Test');
  });

  it('revokes provider token', async () => {
    nock(baseUrl).post('/oauth/revoke').reply(200, {});

    await expect(
      service.revokeToken(OAuth2Provider.GOOGLE, 'token-to-revoke'),
    ).resolves.toBeUndefined();
  });

  describe('per-provider configuration (#2282)', () => {
    it('registers Discord even though only the shared vars are configured', () => {
      expect(() =>
        service.getProviderConfig(OAuth2Provider.DISCORD),
      ).not.toThrow();
      expect(service.getProviderConfig(OAuth2Provider.DISCORD).baseUrl).toBe(
        baseUrl,
      );
    });

    it('lets a provider-specific env var override the shared one, without affecting other providers', async () => {
      const googleUrl = 'https://mock-google.test';
      const configWithGoogleOverride = {
        get: jest.fn((key: string) => {
          const values: Record<string, string> = {
            OAUTH2_PROVIDER_URL: baseUrl,
            OAUTH2_CLIENT_ID: 'test-client',
            OAUTH2_CLIENT_SECRET: 'test-secret',
            OAUTH2_REDIRECT_URI: 'http://localhost/callback',
            OAUTH2_GOOGLE_PROVIDER_URL: googleUrl,
            OAUTH2_GOOGLE_CLIENT_ID: 'google-client',
            OAUTH2_GOOGLE_CLIENT_SECRET: 'google-secret',
          };
          return values[key];
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          OAuth2ClientService,
          { provide: ConfigService, useValue: configWithGoogleOverride },
          {
            provide: CertificatePinningService,
            useValue: {
              getHttpsAgentForUrl: jest.fn(() => undefined),
              getHttpsAgent: jest.fn(() => undefined),
            },
          },
        ],
      }).compile();
      const overriddenService =
        module.get<OAuth2ClientService>(OAuth2ClientService);

      const googleConfig = overriddenService.getProviderConfig(
        OAuth2Provider.GOOGLE,
      );
      expect(googleConfig.baseUrl).toBe(googleUrl);
      expect(googleConfig.clientId).toBe('google-client');

      // GitHub has no override of its own, so it still falls back to the
      // shared vars — proving Google's override is isolated to Google.
      const githubConfig = overriddenService.getProviderConfig(
        OAuth2Provider.GITHUB,
      );
      expect(githubConfig.baseUrl).toBe(baseUrl);
      expect(githubConfig.clientId).toBe('test-client');
    });
  });
});
