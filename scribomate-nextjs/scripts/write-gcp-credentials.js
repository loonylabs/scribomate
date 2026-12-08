/**
 * Writes Google Cloud credentials from environment variable to a file,
 * then spawns the command passed after `--` (default: `next start`).
 *
 * Required for Railway deployment where the service account JSON file
 * cannot be committed to the repository.
 *
 * Usage in package.json:
 *   "start": "exec node scripts/write-gcp-credentials.js -- next start"
 *
 * The `exec` is load-bearing: npm runs the script via `sh -c`, and dash does not
 * replace itself with the command. npm forwards SIGTERM to that shell, the shell
 * dies, and this process never sees the signal — the deploy is reported as a
 * crash. Measured 2026-10-04 in node:22-bookworm-slim with `docker stop`: exit 1
 * without `exec`, exit 0 with it (and only together with the handler below).
 * POSIX only — `npm start` no longer runs under cmd.exe; production is Linux.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const credentialsJson = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON;

if (!credentialsJson) {
  console.log('[write-gcp-credentials] GOOGLE_APPLICATION_CREDENTIALS_JSON not set, skipping.');
} else {
  const filePath = path.join(__dirname, '..', 'vertex-ai-service-account.json');

  try {
    JSON.parse(credentialsJson);
    fs.writeFileSync(filePath, credentialsJson, 'utf8');
    process.env.GOOGLE_APPLICATION_CREDENTIALS = filePath;
    console.log(`[write-gcp-credentials] Credentials written to ${filePath}`);
  } catch (err) {
    console.error('[write-gcp-credentials] Failed:', err.message);
    process.exit(1);
  }
}

// Parse args after `--`
const dashIndex = process.argv.indexOf('--');
const args = dashIndex >= 0 ? process.argv.slice(dashIndex + 1) : ['next', 'start'];
const [cmd, ...cmdArgs] = args;

console.log(`[write-gcp-credentials] Spawning: ${cmd} ${cmdArgs.join(' ')}`);
const child = spawn(cmd, cmdArgs, {
  stdio: 'inherit',
  env: process.env,
  // No intermediate shell on POSIX, so forwarded signals reach the server itself.
  // Windows still needs one: npm installs `next` as a .cmd wrapper there.
  shell: process.platform === 'win32',
});

// Railway stops the old container with SIGTERM on every deploy. Without a handler
// this process died from the signal before the server could shut down, and the
// non-zero exit was reported as a crash. Forward it and let the server finish.
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    stopping = true;
    child.kill(signal);
  });
}

child.on('exit', (code, signal) => {
  // Killed by the signal we forwarded = requested stop, not a failure.
  if (stopping && signal) process.exit(0);
  process.exit(code ?? 1);
});
