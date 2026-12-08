/**
 * The test-summary must never call a run green that tested nothing.
 *
 * Measured 2026-10-15: three local-DB suites gated by RUN_LOCAL_DB_TESTS,
 * targeted without the flag, printed "Tests: 0 | Skipped: 20" and then
 * "All tests passed!". Two of them had been failing for five months; the line
 * under the counts is what a reader (and Claude) takes away, so it must not
 * claim a pass when nothing ran.
 */

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { summaryLines } = require('../../../scripts/test-summary-format.js') as {
  summaryLines: (json: unknown) => string[];
};

function report(opts: { passed: number; failed?: number; skipped: number; files: Array<{ name: string; statuses: string[] }> }) {
  return {
    numPassedTests: opts.passed,
    numFailedTests: opts.failed ?? 0,
    numFailedTestSuites: 0,
    numPendingTests: opts.skipped,
    numTotalTestSuites: opts.files.length,
    success: true,
    testResults: opts.files.map((f) => ({
      name: `/repo/scribomate-nextjs/${f.name}`,
      status: 'passed',
      assertionResults: f.statuses.map((status, i) => ({
        status,
        title: `t${i}`,
        ancestorTitles: ['suite'],
        failureMessages: [],
      })),
    })),
  };
}

describe('summaryLines', () => {
  it('does not report a pass when every test was skipped', () => {
    const lines = summaryLines(
      report({
        passed: 0,
        skipped: 3,
        files: [{ name: 'tests/integration/db/credit-reservation.test.ts', statuses: ['skipped', 'skipped', 'skipped'] }],
      })
    ).join('\n');

    expect(lines).not.toContain('All tests passed!');
    expect(lines).toContain('No test ran');
    expect(lines).toContain('tests/integration/db/credit-reservation.test.ts');
  });

  it('does not report a pass when no test file matched at all', () => {
    // Seen 2026-10-15 on a docs-only change: "Test Suites: 0 | Tests: 0" and
    // still "All tests passed!".
    const lines = summaryLines(report({ passed: 0, skipped: 0, files: [] })).join('\n');

    expect(lines).not.toContain('All tests passed!');
    expect(lines).toContain('No test ran');
  });

  it('still reports a pass when tests ran, even with some skipped', () => {
    const lines = summaryLines(
      report({
        passed: 2,
        skipped: 1,
        files: [{ name: 'tests/unit/a.test.ts', statuses: ['passed', 'passed', 'skipped'] }],
      })
    ).join('\n');

    expect(lines).toContain('All tests passed!');
    expect(lines).not.toContain('No test ran');
  });
});
