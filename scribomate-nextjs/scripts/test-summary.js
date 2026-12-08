/**
 * Runs vitest with JSON reporter and outputs a clean summary.
 * Designed for CI environments and Claude Code sessions where
 * verbose vitest output causes timeouts/truncation.
 *
 * Usage:
 *   node scripts/test-summary.js [vitest-args...]
 *
 * Examples:
 *   node scripts/test-summary.js                    # full suite
 *   node scripts/test-summary.js tests/unit/agent   # targeted
 *   node scripts/test-summary.js --bail 1           # stop on first failure
 */

const { hasFailure, summaryLines, manifestChangedBeyondVersion } = require('./test-summary-format');

const { execSync, execFileSync } = require('child_process');
let argv = process.argv.slice(2);

// When --changed is passed, bail early if git reports no changes at all.
// Without this guard vitest falls back to running the entire suite.
if (argv.includes('--changed')) {
  try {
    const tracked = execSync('git diff HEAD --name-only', { encoding: 'utf-8' }).trim();
    const untracked = execSync('git ls-files --others --exclude-standard', { encoding: 'utf-8' }).trim();
    if (!tracked && !untracked) {
      console.log('No changed files detected — skipping tests.');
      process.exit(0);
    }
    // A version bump selects nothing; a dependency or script change runs everything
    // (see manifestChangedBeyondVersion for why this is decided here, not in the config).
    const manifestDiff = execFileSync('git', ['diff', 'HEAD', '-U0', '--', 'package.json', 'package-lock.json'], {
      encoding: 'utf-8',
    });
    if (manifestChangedBeyondVersion(manifestDiff)) {
      console.log('package.json / package-lock.json changed beyond the version field — running the full suite.');
      argv = argv.filter((a) => a !== '--changed');
    }
  } catch {
    // git not available or not a repo — fall through and let vitest decide
  }
  // A change no test depends on (docs, a version bump) selects zero files. Vitest
  // calls that exit 1 with an empty report; the summary says "No test ran" instead.
  if (argv.includes('--changed')) argv.push('--passWithNoTests');
}
const args = argv.join(' ');

try {
  const cmd = `npx vitest run --silent --reporter=json ${args}`;
  // stderr is suppressed (inherit would pollute), stdout captured as JSON
  const output = execSync(cmd, {
    encoding: 'utf-8',
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 50 * 1024 * 1024, // 50MB
  });

  const json = JSON.parse(output);
  printSummary(json);
  process.exit(json.numFailedTests > 0 ? 1 : 0);
} catch (err) {
  // vitest exits with code 1 on test failures — stdout still has valid JSON
  if (err.stdout) {
    try {
      const json = JSON.parse(err.stdout);
      printSummary(json);
      process.exit(hasFailure(json) ? 1 : 0);
    } catch {
      // JSON parse failed — show raw error
      console.error('Failed to parse vitest JSON output.');
      if (err.stderr) console.error(err.stderr.slice(-500));
      process.exit(2);
    }
  } else {
    console.error('vitest failed to run:', err.message?.slice(0, 200));
    process.exit(2);
  }
}

function printSummary(json) {
  for (const line of summaryLines(json)) console.log(line);
}
