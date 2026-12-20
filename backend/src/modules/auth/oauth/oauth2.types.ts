export enum OAuth2Provider {
  GOOGLE = 'google',
  GITHUB = 'github',
  DISCORD = 'discord',
}

export interface OAuth2UserProfile {
  id: string;
  email: string;
  // `| undefined` (not just `?`) because tsconfig's exactOptionalPropertyTypes
  // is on, and the provider's userinfo response can return these fields as an
  // explicit `undefined`-valued property, not just omit them outright.
  firstName?: string | undefined;
  lastName?: string | undefined;
  avatarUrl?: string | undefined;
}

export interface OAuth2TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface OAuth2AuthorizationResult {
  authorizationUrl: string;
  state: string;
}

export interface OAuth2AuthResult {
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    role: string;
  };
  accessToken: string;
  refreshToken: string;
  provider: OAuth2Provider;
}

export interface OAuth2LinkResult {
  id: string;
  userId: string;
  provider: OAuth2Provider;
  providerUserId: string;
  linkedAt: Date;
}

export interface OAuth2ProviderConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  defaultRedirectUri: string;
}
