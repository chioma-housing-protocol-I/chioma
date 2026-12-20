declare module 'speakeasy' {
  export interface GenerateSecretOptions {
    name?: string;
    length?: number;
  }

  export interface GenerateSecretResult {
    base32: string;
    otpauth_url?: string;
  }

  export function generateSecret(
    options?: GenerateSecretOptions,
  ): GenerateSecretResult;

  export interface TotpGenerateOptions {
    secret: string;
    encoding?: string;
  }

  export interface TotpFn {
    (options: TotpGenerateOptions): string;
    verify(options: {
      secret: string;
      encoding: string;
      token: string;
      window?: number;
    }): boolean;
  }

  export const totp: TotpFn;
}
