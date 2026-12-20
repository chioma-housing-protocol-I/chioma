import * as fs from 'fs';
import * as path from 'path';

/**
 * OWASP Top 10 (2021) compliance checklist — machine-checkable guard (#2345).
 *
 * Each entry maps one OWASP Top 10 category to a concrete control that exists
 * in this repository, and records the file + substrings that prove the control
 * is still wired up. `owasp-checklist.spec.ts` runs this list against the real
 * working tree, so removing a control fails `pnpm test` instead of silently
 * drifting away from the checklist in `docs/OWASP_TOP_10.md`.
 *
 * The checks are intentionally shallow (does this file still contain this
 * string?) because a deeper behavioural check would duplicate the unit/e2e
 * suites that already own those behaviours. This guard exists to catch
 * *deletion and regression of the control itself*.
 */

export const OWASP_CATEGORIES = {
  A01: 'Broken Access Control',
  A02: 'Cryptographic Failures',
  A03: 'Injection',
  A04: 'Insecure Design',
  A05: 'Security Misconfiguration',
  A06: 'Vulnerable and Outdated Components',
  A07: 'Identification and Authentication Failures',
  A08: 'Software and Data Integrity Failures',
  A09: 'Security Logging and Monitoring Failures',
  A10: 'Server-Side Request Forgery (SSRF)',
} as const;

export type OwaspCode = keyof typeof OWASP_CATEGORIES;

export interface OwaspCheck {
  /** Stable id, e.g. `A01-jwt-auth-guard`. */
  id: string;
  /** OWASP 2021 category code. */
  owasp: OwaspCode;
  /** Human description of the control being asserted. */
  title: string;
  /** Implementing file, as a path relative to the repository root. */
  file: string;
  /** Every string here must appear in the file for the check to pass. */
  mustInclude: string[];
}

export interface OwaspCheckResult {
  check: OwaspCheck;
  passed: boolean;
  reason?: string;
}

export type FileReader = (relativePath: string) => string | null;

/**
 * Builds a reader that resolves paths against the repository root and returns
 * `null` for anything that cannot be read (missing file, permission error).
 */
export function createRepoReader(repoRoot: string): FileReader {
  return (relativePath: string): string | null => {
    try {
      return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
    } catch {
      return null;
    }
  };
}

/** Runs each check against the supplied reader and reports pass/fail. */
export function evaluateChecklist(
  checks: OwaspCheck[],
  readFile: FileReader,
): OwaspCheckResult[] {
  return checks.map((check) => {
    const contents = readFile(check.file);

    if (contents === null) {
      return { check, passed: false, reason: `could not read ${check.file}` };
    }

    const missing = check.mustInclude.filter(
      (needle) => !contents.includes(needle),
    );

    if (missing.length > 0) {
      return {
        check,
        passed: false,
        reason: `missing in ${check.file}: ${missing.join(', ')}`,
      };
    }

    return { check, passed: true };
  });
}

export interface OwaspSummary {
  total: number;
  passed: number;
  failed: number;
  coveredCategories: OwaspCode[];
}

export function summarize(results: OwaspCheckResult[]): OwaspSummary {
  const covered = new Set<OwaspCode>();
  for (const result of results) {
    covered.add(result.check.owasp);
  }

  const passed = results.filter((result) => result.passed).length;

  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    coveredCategories: (Object.keys(OWASP_CATEGORIES) as OwaspCode[]).filter(
      (code) => covered.has(code),
    ),
  };
}

/**
 * One check (or more) per OWASP Top 10 category, spanning the backend API, the
 * Next.js frontend, and the Soroban contracts.
 */
export const OWASP_CHECKS: OwaspCheck[] = [
  // A01 — Broken Access Control
  {
    id: 'A01-jwt-auth-guard',
    owasp: 'A01',
    title: 'Authenticated routes are protected by the JWT auth guard',
    file: 'backend/src/modules/auth/guards/jwt-auth.guard.ts',
    mustInclude: ['JwtAuthGuard'],
  },
  {
    id: 'A01-roles-guard',
    owasp: 'A01',
    title: 'Coarse role checks are enforced by a guard',
    file: 'backend/src/modules/auth/guards/roles.guard.ts',
    mustInclude: ['RolesGuard'],
  },
  {
    id: 'A01-permissions-guard',
    owasp: 'A01',
    title: 'Fine-grained permission checks are enforced by a guard',
    file: 'backend/src/modules/security/guards/permissions.guard.ts',
    mustInclude: ['PermissionsGuard'],
  },
  {
    id: 'A01-contract-require-auth',
    owasp: 'A01',
    title: 'On-chain entry points require caller authorization',
    file: 'contract/contracts/agent_registry/src/lib.rs',
    mustInclude: ['require_auth'],
  },

  // A02 — Cryptographic Failures
  {
    id: 'A02-aes-gcm-encryption',
    owasp: 'A02',
    title: 'Sensitive data is encrypted with AES-256-GCM',
    file: 'backend/src/modules/security/encryption.service.ts',
    mustInclude: ['aes-256-gcm', 'createCipheriv'],
  },
  {
    id: 'A02-pbkdf2-kdf',
    owasp: 'A02',
    title: 'Encryption keys are derived with PBKDF2',
    file: 'backend/src/modules/security/encryption.service.ts',
    mustInclude: ['pbkdf2Sync'],
  },

  // A03 — Injection
  {
    id: 'A03-global-validation',
    owasp: 'A03',
    title: 'Global ValidationPipe rejects non-whitelisted properties',
    file: 'backend/src/main.ts',
    mustInclude: ['whitelist: true', 'forbidNonWhitelisted: true'],
  },
  {
    id: 'A03-sanitize-pipe',
    owasp: 'A03',
    title: 'Input sanitization pipe strips markup from user input',
    file: 'backend/src/common/pipes/sanitize.pipe.ts',
    mustInclude: ['SanitizePipe'],
  },

  // A04 — Insecure Design
  {
    id: 'A04-threat-detection',
    owasp: 'A04',
    title: 'Requests are inspected for abuse patterns',
    file: 'backend/src/modules/security/threat-detection.service.ts',
    mustInclude: ['ThreatDetectionService'],
  },
  {
    id: 'A04-contract-checked-arithmetic',
    owasp: 'A04',
    title: 'On-chain amounts use checked arithmetic (no silent overflow)',
    file: 'contract/contracts/chioma/src/multi_token.rs',
    mustInclude: ['checked_mul'],
  },

  // A05 — Security Misconfiguration
  {
    id: 'A05-helmet-headers',
    owasp: 'A05',
    title: 'Helmet sets HSTS, CSP, and frame-deny headers',
    file: 'backend/src/common/middleware/security-headers.middleware.ts',
    mustInclude: [
      'helmet',
      'X-Frame-Options',
      'Strict-Transport-Security',
    ],
  },
  {
    id: 'A05-cors-prod-guard',
    owasp: 'A05',
    title: 'CORS refuses a wildcard origin in production',
    file: 'backend/src/config/cors.config.ts',
    mustInclude: ['Wildcard CORS origin'],
  },
  {
    id: 'A05-next-security-headers',
    owasp: 'A05',
    title: 'The Next.js frontend ships security headers',
    file: 'frontend/next.config.ts',
    mustInclude: [
      'Strict-Transport-Security',
      'X-Frame-Options',
      'Content-Security-Policy',
    ],
  },

  // A06 — Vulnerable and Outdated Components
  {
    id: 'A06-dependabot',
    owasp: 'A06',
    title: 'Dependencies are updated automatically (Dependabot)',
    file: '.github/dependabot.yml',
    mustInclude: ['package-ecosystem'],
  },
  {
    id: 'A06-secrets-scan',
    owasp: 'A06',
    title: 'CI scans every commit for committed secrets (gitleaks)',
    file: '.github/workflows/secrets-scan.yml',
    mustInclude: ['gitleaks'],
  },
  {
    id: 'A06-pnpm-overrides',
    owasp: 'A06',
    title: 'Transitive dependency vulnerabilities are pinned via overrides',
    file: 'backend/package.json',
    mustInclude: ['"overrides"'],
  },

  // A07 — Identification and Authentication Failures
  {
    id: 'A07-auth-rate-limit',
    owasp: 'A07',
    title: 'Authentication endpoints are rate limited',
    file: 'backend/src/modules/auth/middleware/rate-limit.middleware.ts',
    mustInclude: ['AuthRateLimitMiddleware'],
  },
  {
    id: 'A07-mfa-totp',
    owasp: 'A07',
    title: 'Multi-factor authentication (TOTP) is available',
    file: 'backend/src/modules/auth/services/mfa.service.ts',
    mustInclude: ['speakeasy'],
  },

  // A08 — Software and Data Integrity Failures
  {
    id: 'A08-webhook-signature',
    owasp: 'A08',
    title: 'Inbound webhooks are verified with an HMAC signature',
    file: 'backend/src/modules/webhooks/webhook-signature.service.ts',
    mustInclude: ['createHmac', 'timingSafeEqual'],
  },
  {
    id: 'A08-contract-upgrade-auth',
    owasp: 'A08',
    title: 'Contract upgrades require multi-party authorization',
    file: 'contract/contracts/agent_registry/src/upgrade.rs',
    mustInclude: ['require_auth'],
  },

  // A09 — Security Logging and Monitoring Failures
  {
    id: 'A09-audit-interceptor',
    owasp: 'A09',
    title: 'Privileged actions produce audit records',
    file: 'backend/src/modules/audit/interceptors/audit-log.interceptor.ts',
    mustInclude: ['AuditLogInterceptor'],
  },
  {
    id: 'A09-security-events',
    owasp: 'A09',
    title: 'Security events are recorded for monitoring',
    file: 'backend/src/modules/security/security-events.service.ts',
    mustInclude: ['SecurityEventsService'],
  },

  // A10 — Server-Side Request Forgery (SSRF)
  {
    id: 'A10-proxy-path-allowlist',
    owasp: 'A10',
    title: 'The frontend API proxy forwards only allow-listed paths',
    file: 'frontend/lib/api/backend-proxy.ts',
    mustInclude: ['ALLOWED_PATHS', 'getBackendApiBase'],
  },
];
