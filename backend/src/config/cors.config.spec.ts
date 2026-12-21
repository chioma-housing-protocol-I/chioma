import {
  getCorsConfig,
  parseCorsOrigins,
  validateCorsConfig,
  corsRejectionHandler,
  CorsOriginRejectedError,
} from './cors.config';

describe('CORS configuration validation (#2181)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.CORS_ORIGINS;
    delete process.env.FRONTEND_URL;
  });

  afterAll(() => {
    process.env = { ...originalEnv };
  });

  it('parses valid origins and wildcard subdomains once', () => {
    process.env.CORS_ORIGINS = 'https://app.example.com, *.example.com';

    expect(parseCorsOrigins()).toEqual([
      'https://app.example.com',
      '*.example.com',
    ]);
    expect(() => validateCorsConfig()).not.toThrow();
  });

  it('fails startup validation for invalid URL formats', () => {
    for (const invalid of [
      'not-a-url',
      'ftp://example.com',
      'https://',
      'https://exa mple.com',
      'https://example.com/path',
    ]) {
      process.env.CORS_ORIGINS = invalid;
      expect(() => validateCorsConfig()).toThrow(/Invalid CORS origin/);
    }
  });

  it('fails startup validation for empty whitelist entries', () => {
    process.env.CORS_ORIGINS = 'https://a.example.com,,https://b.example.com';

    expect(() => validateCorsConfig()).toThrow(/Invalid CORS origin/);
  });

  it('allows only whitelisted origins through the CORS callback', () => {
    process.env.CORS_ORIGINS = 'https://app.example.com,*.example.com';
    const config = getCorsConfig();
    const origin = config.origin as (
      origin: string,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => void;
    const callback = jest.fn();

    origin('https://app.example.com', callback);
    origin('https://api.example.com', callback);
    origin('https://evil.test', callback);

    expect(callback).toHaveBeenNthCalledWith(1, null, true);
    expect(callback).toHaveBeenNthCalledWith(2, null, true);
    expect(callback).toHaveBeenNthCalledWith(
      3,
      expect.any(CorsOriginRejectedError),
    );
  });

  describe('corsRejectionHandler', () => {
    const buildResponse = () => {
      const res: { status: jest.Mock; json: jest.Mock } = {
        status: jest.fn(),
        json: jest.fn(),
      };
      res.status.mockReturnValue(res);
      return res;
    };

    it('responds 403 for a rejected CORS origin', () => {
      const res = buildResponse();
      const next = jest.fn();
      const err = new CorsOriginRejectedError('https://evil.test', [
        'https://app.example.com',
      ]);

      corsRejectionHandler(err, {} as never, res as never, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403 }),
      );
      expect(next).not.toHaveBeenCalled();
    });

    it('forwards any other error to next() unchanged', () => {
      const res = buildResponse();
      const next = jest.fn();
      const err = new Error('unrelated failure');

      corsRejectionHandler(err, {} as never, res as never, next);

      expect(res.status).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(err);
    });
  });
});
