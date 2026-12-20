import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

/**
 * Guards the recommended security HTTP headers emitted by the Next.js frontend
 * (issue #2346).
 *
 * `next.config.ts` is read as source rather than imported so the assertions do
 * not depend on the object shape returned by `@next/bundle-analyzer`, which
 * wraps the config. If a header is removed or renamed, this test fails.
 */
const configSource = readFileSync(
  join(process.cwd(), 'next.config.ts'),
  'utf-8',
);

/** Extracts every `{ key: 'X', value: 'Y' }` pair (whitespace tolerant). */
function headerPairs(): Map<string, string> {
  const pairs = new Map<string, string>();
  const pattern = /key:\s*'([^']+)',\s*value:\s*'([^']*)'/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(configSource)) !== null) {
    pairs.set(match[1].toLowerCase(), match[2]);
  }
  return pairs;
}

describe('Next.js security headers (#2346)', () => {
  const headers = headerPairs();

  const expected: Array<[string, string]> = [
    ['x-frame-options', 'DENY'],
    ['x-content-type-options', 'nosniff'],
    ['strict-transport-security', 'max-age=31536000; includeSubDomains'],
    ['referrer-policy', 'strict-origin-when-cross-origin'],
    [
      'permissions-policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    ],
    ['cross-origin-opener-policy', 'same-origin'],
    ['cross-origin-resource-policy', 'same-origin'],
    ['x-permitted-cross-domain-policies', 'none'],
    ['x-dns-prefetch-control', 'off'],
    ['x-xss-protection', '0'],
    ['origin-agent-cluster', '?1'],
  ];

  it.each(expected)('sets %s to "%s"', (name, value) => {
    expect(headers.get(name)).toBe(value);
  });

  it('sets a Content-Security-Policy that blocks framing', () => {
    expect(configSource).toContain('Content-Security-Policy');
    expect(configSource).toContain("frame-ancestors 'none'");
  });
});
