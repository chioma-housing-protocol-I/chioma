# OWASP Top 10 (2021) Compliance Checklist

This document maps each category of the [OWASP Top 10 (2021)](https://owasp.org/Top10/)
to the concrete controls implemented in this repository, across the backend API,
the Next.js frontend, and the Soroban smart contracts.

Scope follows [`SECURITY.md`](../SECURITY.md): Smart Contracts, Backend API,
Frontend, Authentication, payment flows, and PII.

The controls below are **enforced by a test**, not just documented. The guard in
[`backend/src/modules/security/owasp-checklist.ts`](../backend/src/modules/security/owasp-checklist.ts)
declares the file + substrings that prove each control is wired up, and
[`owasp-checklist.spec.ts`](../backend/src/modules/security/owasp-checklist.spec.ts)
runs that list against the real working tree as part of `pnpm test`. If a control
is deleted or renamed, the test fails — so this checklist cannot silently rot.

```bash
# Backend (Jest)
cd backend && pnpm test owasp-checklist

# Whole backend suite
cd backend && pnpm test
```

## Status summary

| ID  | Category                                    | Control(s)                                                              |
| --- | ------------------------------------------- | ----------------------------------------------------------------------- |
| A01 | Broken Access Control                       | JWT / roles / permissions guards, on-chain `require_auth()`             |
| A02 | Cryptographic Failures                      | AES-256-GCM at rest, PBKDF2 key derivation                              |
| A03 | Injection                                   | Global `ValidationPipe`, `SanitizePipe`, parameterized TypeORM queries  |
| A04 | Insecure Design                             | Threat detection, checked arithmetic in contracts                       |
| A05 | Security Misconfiguration                   | Helmet headers, prod CORS wildcard guard, Next.js security headers      |
| A06 | Vulnerable and Outdated Components          | Dependabot, gitleaks, pnpm `overrides`                                  |
| A07 | Identification and Authentication Failures  | Auth rate limiting, TOTP MFA                                            |
| A08 | Software and Data Integrity Failures        | HMAC webhook verification, contract upgrade authorization               |
| A09 | Security Logging and Monitoring Failures    | Audit log interceptor, security events service                          |
| A10 | Server-Side Request Forgery (SSRF)          | Frontend API proxy path allow-list                                      |

---

## A01 — Broken Access Control

Access to authenticated and privileged routes is enforced by guards applied
throughout the API, and on-chain state changes require the caller's signature.

| Control                                  | Location                                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| JWT authentication guard                 | [`backend/src/modules/auth/guards/jwt-auth.guard.ts`](../backend/src/modules/auth/guards/jwt-auth.guard.ts) |
| Coarse role guard                        | [`backend/src/modules/auth/guards/roles.guard.ts`](../backend/src/modules/auth/guards/roles.guard.ts)       |
| Fine-grained permission guard (RBAC)     | [`backend/src/modules/security/guards/permissions.guard.ts`](../backend/src/modules/security/guards/permissions.guard.ts) |
| Contract entry points require caller auth | [`contract/contracts/agent_registry/src/lib.rs`](../contract/contracts/agent_registry/src/lib.rs) (`require_auth()`) |

Verification: `A01-jwt-auth-guard`, `A01-roles-guard`, `A01-permissions-guard`,
`A01-contract-require-auth`.

## A02 — Cryptographic Failures

Sensitive values (PII, secrets) are encrypted with authenticated encryption, and
keys are derived with a slow KDF rather than used raw.

| Control                              | Location                                                                                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| AES-256-GCM authenticated encryption | [`backend/src/modules/security/encryption.service.ts`](../backend/src/modules/security/encryption.service.ts) (`aes-256-gcm`, `createCipheriv`) |
| PBKDF2 key derivation                | [`backend/src/modules/security/encryption.service.ts`](../backend/src/modules/security/encryption.service.ts) (`pbkdf2Sync`) |

Verification: `A02-aes-gcm-encryption`, `A02-pbkdf2-kdf`.

## A03 — Injection

All request payloads pass through a global `ValidationPipe` that strips unknown
properties, and free-text input is sanitized. Data access uses TypeORM's
parameterized query builder (no string-concatenated SQL).

| Control                                         | Location                                                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`) | [`backend/src/main.ts`](../backend/src/main.ts)                                                     |
| Input sanitization pipe                         | [`backend/src/common/pipes/sanitize.pipe.ts`](../backend/src/common/pipes/sanitize.pipe.ts)                     |

Verification: `A03-global-validation`, `A03-sanitize-pipe`.

## A04 — Insecure Design

Abuse patterns are detected at the edge, and contract arithmetic cannot silently
overflow.

| Control                                | Location                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Threat detection service               | [`backend/src/modules/security/threat-detection.service.ts`](../backend/src/modules/security/threat-detection.service.ts) |
| Checked arithmetic for token amounts   | [`contract/contracts/chioma/src/multi_token.rs`](../contract/contracts/chioma/src/multi_token.rs) (`checked_mul`) |

Verification: `A04-threat-detection`, `A04-contract-checked-arithmetic`.

## A05 — Security Misconfiguration

Both the API and the frontend emit hardened security headers, and production
configurations that would be unsafe (wildcard CORS) are rejected.

| Control                                | Location                                                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Helmet security headers (HSTS, CSP, `X-Frame-Options`) | [`backend/src/common/middleware/security-headers.middleware.ts`](../backend/src/common/middleware/security-headers.middleware.ts) |
| CORS refuses wildcard origin in production | [`backend/src/config/cors.config.ts`](../backend/src/config/cors.config.ts)                                    |
| Next.js security headers               | [`frontend/next.config.ts`](../frontend/next.config.ts)                                                            |

Verification: `A05-helmet-headers`, `A05-cors-prod-guard`, `A05-next-security-headers`.

## A06 — Vulnerable and Outdated Components

Dependencies are monitored and updated, committed secrets are blocked in CI, and
known transitive vulnerabilities are pinned via package overrides.

| Control                                   | Location                                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| Dependency updates (pnpm/npm/docker/actions) | [`.github/dependabot.yml`](../.github/dependabot.yml)                                     |
| Secret scanning in CI (full git history)  | [`.github/workflows/secrets-scan.yml`](../.github/workflows/secrets-scan.yml) ([docs](secrets-scanning.md)) |
| Transitive dependency overrides           | [`backend/package.json`](../backend/package.json) (`"overrides"`)                             |

Verification: `A06-dependabot`, `A06-secrets-scan`, `A06-pnpm-overrides`.

## A07 — Identification and Authentication Failures

Authentication endpoints are rate limited and protected against credential
stuffing, and users can enable a second factor.

| Control                       | Location                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Auth rate limiting middleware | [`backend/src/modules/auth/middleware/rate-limit.middleware.ts`](../backend/src/modules/auth/middleware/rate-limit.middleware.ts) |
| TOTP multi-factor auth        | [`backend/src/modules/auth/services/mfa.service.ts`](../backend/src/modules/auth/services/mfa.service.ts) (`speakeasy`) |

Verification: `A07-auth-rate-limit`, `A07-mfa-totp`.

## A08 — Software and Data Integrity Failures

Inbound webhooks are authenticated with an HMAC signature (constant-time
comparison), and contract upgrades require explicit authorization.

| Control                                 | Location                                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| HMAC webhook signature verification     | [`backend/src/modules/webhooks/webhook-signature.service.ts`](../backend/src/modules/webhooks/webhook-signature.service.ts) (`createHmac`, `timingSafeEqual`) |
| Contract upgrade authorization          | [`contract/contracts/agent_registry/src/upgrade.rs`](../contract/contracts/agent_registry/src/upgrade.rs) (`require_auth`) |

Verification: `A08-webhook-signature`, `A08-contract-upgrade-auth`.

## A09 — Security Logging and Monitoring Failures

Privileged actions are recorded and security-relevant events are emitted for
monitoring/alerting.

| Control                  | Location                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Audit log interceptor    | [`backend/src/modules/audit/interceptors/audit-log.interceptor.ts`](../backend/src/modules/audit/interceptors/audit-log.interceptor.ts) |
| Security events service  | [`backend/src/modules/security/security-events.service.ts`](../backend/src/modules/security/security-events.service.ts) |

Verification: `A09-audit-interceptor`, `A09-security-events`.

## A10 — Server-Side Request Forgery (SSRF)

The frontend proxies browser calls to the backend through a fixed allow-list of
paths and a configured origin, so user input cannot redirect the proxy to an
arbitrary host.

| Control                          | Location                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| API proxy path allow-list        | [`frontend/lib/api/backend-proxy.ts`](../frontend/lib/api/backend-proxy.ts) (`ALLOWED_PATHS`, `getBackendApiBase`) |

Verification: `A10-proxy-path-allowlist`.

---

## Maintaining this checklist

1. Add or change a control → update its entry in `OWASP_CHECKS`
   ([`owasp-checklist.ts`](../backend/src/modules/security/owasp-checklist.ts)) and
   the matching table above.
2. Run `cd backend && pnpm test owasp-checklist`.
3. If a check fails, either the control regressed (fix it) or the check is stale
   (update the `file` / `mustInclude`).

Related security documentation:

- [`SECURITY.md`](../SECURITY.md) — scope and vulnerability disclosure policy.
- [`backend/docs/security/SECURITY_AUDIT.md`](../backend/docs/security/SECURITY_AUDIT.md) — audit findings and Dev/Deploy/Ops checklists.
- [`backend/docs/security/SECURITY_POLICIES_AND_STANDARDS.md`](../backend/docs/security/SECURITY_POLICIES_AND_STANDARDS.md) — security baseline.
- [`docs/secrets-scanning.md`](secrets-scanning.md) — secret scanning rationale.
