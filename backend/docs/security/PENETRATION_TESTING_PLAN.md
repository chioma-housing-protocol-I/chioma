# Penetration Testing Plan

## Overview

This document defines a recurring penetration testing program for the Chioma platform: scope, cadence, methodology, roles, and how findings feed into the existing vulnerability management process.

Use this document alongside:

- [Vulnerability Management](./VULNERABILITY_MANAGEMENT.md) — how a finding from a test is triaged and tracked through to remediation.
- [Security Audit](./SECURITY_AUDIT.md) — ad-hoc manual verification snippets referenced during a test engagement.
- [Security Best Practices](./SECURITY_BEST_PRACTICES.md) — the baseline controls a test engagement checks for regressions against.

---

## Cadence

| Trigger                                   | Scope                                     | Engagement type                |
| ------------------------------------------ | ------------------------------------------ | ------------------------------- |
| Annual                                    | Full platform (frontend, backend, contract) | External, third-party           |
| Before a major release (new payment/escrow flow, auth changes) | The changed subsystem and anything it trusts | Internal or external, scoped    |
| After a Critical or High finding is remediated | The remediated area only                  | Internal, targeted retest       |
| Ad hoc, on reasonable suspicion of compromise | As directed by incident response            | Internal first, external if escalated |

An annual engagement is the floor, not the ceiling: a release that touches authentication, authorization, payment settlement, or the smart contract triggers its own scoped test regardless of when the last annual engagement ran.

---

## Scope

### In scope

- **Backend API** (`backend/`): authentication and session handling, authorization/ownership checks on resource access, input validation, rate limiting, webhook signature verification, file upload handling.
- **Frontend** (`frontend/`): XSS via user-generated content (property listings, messages), CSRF on state-changing requests, client-side authorization bypass (route guards), sensitive data exposure in client bundles.
- **Smart contract** (`contract/`): the areas already covered by [contract/docs/testing/SECURITY-TESTING.md](../../../contract/docs/testing/SECURITY-TESTING.md) — reentrancy, access control, integer overflow/underflow, escrow release conditions.
- **Infrastructure**: exposed ports, TLS configuration, CI/CD secrets handling.

### Out of scope (unless explicitly authorized per engagement)

- Denial-of-service testing against production.
- Social engineering of staff.
- Physical security.
- Third-party services the platform depends on but does not control (payment processors, hosting provider) — report suspected issues there to the vendor instead.

---

## Methodology

1. **Scoping call** — confirm target environment (a dedicated staging environment, never production, unless a production-safe read-only check is explicitly agreed), in-scope subsystems, and authorized testing windows.
2. **Reconnaissance** — route enumeration, dependency/version fingerprinting, review of this repo's own `docs/security/` and `SECURITY.md` for previously disclosed classes of issue.
3. **Automated scanning** — complements, and runs ahead of, the manual engagement: `pnpm audit`, the CI SAST/Trivy jobs described in [Vulnerability Management](./VULNERABILITY_MANAGEMENT.md#vulnerability-sources), and the ad-hoc checks in [Security Audit](./SECURITY_AUDIT.md).
4. **Manual testing** — targeted exploitation attempts against the in-scope areas above, prioritized by the severity table in [Vulnerability Management](./VULNERABILITY_MANAGEMENT.md#severity-levels).
5. **Reporting** — every finding is filed using the severity levels and response-time SLAs already defined in [Vulnerability Management](./VULNERABILITY_MANAGEMENT.md#severity-levels), so a pen test finding is tracked through the same remediation pipeline as any other vulnerability source, not a separate process.
6. **Retest** — once a finding is remediated, the specific test case that found it is re-run and recorded as closed.

---

## Roles and responsibilities

| Role                      | Responsibility                                                                 |
| ------------------------- | ------------------------------------------------------------------------------- |
| Security lead             | Owns this plan, schedules engagements, approves scope and testing window        |
| Engineering lead(s)       | Provide a current staging environment, answer scoping questions, own remediation |
| Tester (internal/external) | Executes the engagement, files findings with severity and reproduction steps   |

---

## Deliverables per engagement

- A scope and rules-of-engagement document, agreed before testing starts.
- A findings report: one entry per finding, each with severity (per [Vulnerability Management](./VULNERABILITY_MANAGEMENT.md#severity-levels)), reproduction steps, and a suggested remediation.
- Findings are filed as issues and tracked to closure through the existing vulnerability management SLAs, not only summarized in the report.
- A closure summary once all findings from that engagement are remediated or formally accepted as risk.

---

## Record of engagements

| Date | Scope | Engagement type | Findings (Critical/High/Medium/Low) | Status |
| ---- | ----- | ---------------- | ------------------------------------ | ------ |
| _none yet_ | — | — | — | — |

Update this table after each engagement closes.
