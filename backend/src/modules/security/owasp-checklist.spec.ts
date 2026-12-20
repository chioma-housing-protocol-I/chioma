import * as path from 'path';

import {
  OWASP_CATEGORIES,
  OWASP_CHECKS,
  createRepoReader,
  evaluateChecklist,
  summarize,
} from './owasp-checklist';

// `__dirname` is `<repo>/backend/src/modules/security`; the repository root is
// four levels up. Resolving from the compiled location keeps the guard working
// regardless of the process working directory Jest happens to run in.
const repoRoot = path.resolve(__dirname, '../../../..');
const readFile = createRepoReader(repoRoot);

describe('OWASP Top 10 checklist guard (#2345)', () => {
  describe('the real repository', () => {
    const results = evaluateChecklist(OWASP_CHECKS, readFile);

    it('passes every check against the real working tree', () => {
      const failures = results
        .filter((result) => !result.passed)
        .map((result) => `${result.check.id}: ${result.reason}`);

      expect(failures).toEqual([]);
    });

    it('covers every OWASP Top 10 category (A01–A10)', () => {
      const summary = summarize(results);

      expect(summary.failed).toBe(0);
      expect(summary.coveredCategories).toEqual(Object.keys(OWASP_CATEGORIES));
    });
  });

  describe('evaluateChecklist', () => {
    const check = {
      id: 'TEST-1',
      owasp: 'A01' as const,
      title: 'example',
      file: 'example.ts',
      mustInclude: ['present'],
    };

    it('passes when every substring is present', () => {
      const results = evaluateChecklist([check], () => 'present');

      expect(results).toEqual([{ check, passed: true }]);
    });

    it('fails when a substring is missing', () => {
      const results = evaluateChecklist([check], () => 'absent');

      expect(results[0].passed).toBe(false);
      expect(results[0].reason).toContain('present');
    });

    it('fails when the file cannot be read', () => {
      const results = evaluateChecklist([check], () => null);

      expect(results[0].passed).toBe(false);
      expect(results[0].reason).toBe('could not read example.ts');
    });
  });

  describe('summarize', () => {
    it('counts passes, failures and covered categories', () => {
      const a01 = {
        id: 'a',
        owasp: 'A01' as const,
        title: 't',
        file: 'f',
        mustInclude: ['x'],
      };
      const a02 = { ...a01, id: 'b', owasp: 'A02' as const };

      const summary = summarize([
        { check: a01, passed: true },
        { check: a02, passed: false, reason: 'nope' },
      ]);

      expect(summary).toEqual({
        total: 2,
        passed: 1,
        failed: 1,
        coveredCategories: ['A01', 'A02'],
      });
    });

    it('reports categories in canonical OWASP order', () => {
      const a10 = {
        id: 'a',
        owasp: 'A10' as const,
        title: 't',
        file: 'f',
        mustInclude: ['x'],
      };
      const a03 = { ...a10, id: 'b', owasp: 'A03' as const };

      const summary = summarize([
        { check: a10, passed: true },
        { check: a03, passed: true },
      ]);

      expect(summary.coveredCategories).toEqual(['A03', 'A10']);
    });
  });

  describe('createRepoReader', () => {
    it('reads a file relative to the repository root', () => {
      const contents = readFile(
        'backend/src/modules/security/owasp-checklist.ts',
      );

      expect(contents).toContain('OWASP_CHECKS');
    });

    it('returns null for a missing file', () => {
      expect(readFile('does/not/exist.ts')).toBeNull();
    });
  });
});
