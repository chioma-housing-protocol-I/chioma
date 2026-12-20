import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { RefreshTokenStrategy } from './refresh-token.strategy';

function configServiceWithSecret(secret: string | undefined): ConfigService {
  return {
    get: jest.fn((key: string) =>
      key === 'JWT_REFRESH_SECRET' ? secret : undefined,
    ),
  } as unknown as ConfigService;
}

describe('RefreshTokenStrategy (#2283)', () => {
  it('throws on construction when JWT_REFRESH_SECRET is not configured', () => {
    expect(
      () => new RefreshTokenStrategy(configServiceWithSecret(undefined)),
    ).toThrow('JWT_REFRESH_SECRET is required');
  });

  describe('validate', () => {
    let strategy: RefreshTokenStrategy;

    beforeEach(() => {
      strategy = new RefreshTokenStrategy(
        configServiceWithSecret('refresh-secret'),
      );
    });

    it('maps a valid refresh-token payload to the request user', () => {
      const req = {} as Request;

      const result = strategy.validate(req, {
        sub: 'user-1',
        email: 'user@example.com',
        role: 'tenant',
        type: 'refresh',
      });

      expect(result).toEqual({
        id: 'user-1',
        email: 'user@example.com',
        role: 'tenant',
      });
    });

    it('rejects a payload whose type is not "refresh" (e.g. a replayed access token)', () => {
      const req = {} as Request;

      expect(() =>
        strategy.validate(req, {
          sub: 'user-1',
          email: 'user@example.com',
          role: 'tenant',
          type: 'access',
        }),
      ).toThrow('Invalid token type');
    });
  });
});
