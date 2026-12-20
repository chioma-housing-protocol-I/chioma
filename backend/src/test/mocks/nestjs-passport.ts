export const AuthGuard = () => {
  return class {
    canActivate(): boolean {
      return true;
    }
  };
};

// Mock for passport's own PassportStrategy/Strategy/ExtractJwt. This module
// is also mapped (jest moduleNameMapper) onto the 'passport-jwt' and
// 'passport' specifiers, which the project's JwtStrategy/RefreshTokenStrategy
// import directly, so their unit tests can construct the real strategy class.
export const PassportStrategy = (_strategy?: unknown, _name?: string) => {
  return class MockPassportStrategyBase {
    constructor(..._args: unknown[]) {
      // The real passport-jwt base class parses/validates strategy options
      // (secretOrKey, jwtFromRequest, etc.) for actual request-time
      // authentication. Unit tests here only exercise each strategy's own
      // validate() method directly, so no behavior is needed from the base.
    }
  };
};

export const Strategy = jest.fn().mockImplementation(() => ({
  name: 'jwt',
  authenticate: jest.fn(),
}));

export const ExtractJwt = {
  fromAuthHeaderAsBearerToken: jest.fn(),
  fromBodyField: jest.fn(),
  fromExtractors: jest.fn(),
};
