/**
 * The wording of scripts/test-summary.js, kept apart from running vitest so it
 * can be tested on a hand-built JSON report — plus the one decision the script
 * takes from git (`manifestChangedBeyondVersion`), testable on a hand-written diff.
 */

/**
 * A suite that fails to load (unresolved import, syntax error, hoisting bug)
 * registers ZERO tests, so numFailedTests stays 0. Reporting that as success
 * turns a broken suite into a green run — the worst possible outcome for a
 * gate. Anything vitest itself considers a failure has to fail here too.
 */
function hasFailure(json) {
  return json.numFailedTests > 0 || json.numFailedTestSuites > 0 || json.success === false;
}

/** The summary as lines, one console.log each. */
function summaryLines(json) {
  const lines = [];
  const passed = json.numPassedTests;
  const failed = json.numFailedTests;
  const failedSuites = json.numFailedTestSuites || 0;
  const skipped = json.numPendingTests || 0;
  const suites = json.numTotalTestSuites;

  lines.push(`\nTest Suites: ${suites} | Tests: ${passed + failed} | Passed: ${passed} | Failed: ${failed}${skipped ? ` | Skipped: ${skipped}` : ''}`);

  // Suites that never produced a test — the case the old summary called green.
  if (failedSuites > 0 && failed === 0) {
    lines.push(`\n${failedSuites} suite(s) failed to load — no tests ran:`);
    for (const suite of json.testResults || []) {
      if (suite.status !== 'failed' || suite.assertionResults?.length) continue;
      const shortPath = suite.name.replace(/.*[/\\](tests[/\\])/, '$1');
      const msg = (suite.message || '').split('\n').find((l) => l.trim()) || 'unknown error';
      lines.push(`  LOAD FAIL ${shortPath}`);
      lines.push(`       ${msg.trim().slice(0, 160)}`);
    }
  }

  if (failed > 0) {
    lines.push('\nFailed tests:');
    for (const suite of json.testResults) {
      if (suite.status !== 'failed') continue;
      const shortPath = suite.name.replace(/.*[/\\](tests[/\\])/, '$1');
      for (const test of suite.assertionResults) {
        if (test.status === 'failed') {
          lines.push(`  FAIL ${shortPath} > ${test.ancestorTitles.join(' > ')} > ${test.title}`);
          // Show first line of failure message
          const msg = (test.failureMessages?.[0] || '').split('\n')[0];
          if (msg) lines.push(`       ${msg.slice(0, 120)}`);
        }
      }
    }
  } else if (!hasFailure(json)) {
    if (passed === 0 && skipped > 0) {
      lines.push(...nothingRanLines(json, skipped));
    } else if (passed === 0) {
      // No test file matched (a docs-only change under --changed, a typo in a
      // path). Not a failure — but not a pass either.
      lines.push('No test ran — no test file matched.');
    } else {
      lines.push('All tests passed!');
    }
  }

  return lines;
}

/**
 * Every test skipped: say so instead of "All tests passed!", and name the files.
 * The old wording hid two suites that had been failing for five months behind
 * an unset RUN_LOCAL_DB_TESTS (found 2026-10-15).
 *
 * The exit code stays 0 on purpose: `test:changed` is the commit gate, and a
 * change that only touches an env-gated suite is not a failure — the reader of
 * this line has to decide whether the skip was meant.
 */
function nothingRanLines(json, skipped) {
  const lines = [
    `No test ran — all ${skipped} skipped. Check the skip condition (local-DB suites need RUN_LOCAL_DB_TESTS=1):`,
  ];
  const skippedFiles = (json.testResults || [])
    .filter((suite) => {
      const results = suite.assertionResults || [];
      return results.length > 0 && results.every((t) => t.status !== 'passed' && t.status !== 'failed');
    })
    .map((suite) => suite.name.replace(/.*[/\\](tests[/\\])/, '$1'));
  for (const file of skippedFiles.slice(0, 10)) lines.push(`  SKIPPED ${file}`);
  if (skippedFiles.length > 10) lines.push(`  … and ${skippedFiles.length - 10} more`);
  return lines;
}

const VERSION_LINE = /^[+-]\s*"version":\s*"[^"]*",?\s*$/;

/**
 * Does a package.json / package-lock.json change need the full suite under
 * `test:changed`? vitest.config.ts no longer lists the manifests as
 * forceRerunTriggers: every APP_VERSION bump edits both, and that alone ran the
 * whole suite. A dependency or script change still reaches every test.
 *
 * @param {string} diff output of `git diff -U0 -- package.json package-lock.json`
 * @returns {boolean} true when any added or removed line is not a `"version": "…"` line
 */
function manifestChangedBeyondVersion(diff) {
  return diff
    .split(/\r?\n/)
    .filter((line) => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line))
    .some((line) => !VERSION_LINE.test(line));
}

module.exports = { hasFailure, summaryLines, manifestChangedBeyondVersion };
