/**
 * Shutdown contract of the production start wrapper.
 *
 * Railway stops the outgoing container with SIGTERM on every deploy. A non-zero
 * exit there is reported as a crash (one "deploy crashed" email per deploy), so
 * the wrapper must forward the signal to the server and exit 0 once the server
 * has shut down cleanly — while still propagating a genuine failure.
 *
 * POSIX signals only: on Windows `process.kill(pid, 'SIGTERM')` terminates the
 * process outright, so the contract cannot be observed there and the suite skips.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawn } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

const WRAPPER = path.resolve(__dirname, '../../../scripts/write-gcp-credentials.js');
const dir = mkdtempSync(path.join(tmpdir(), 'gcp-wrapper-'));

// Stands in for `next start`: announces readiness, exits 0 on SIGTERM like
// Next's start-server cleanup does.
const graceful = path.join(dir, 'graceful.js');
writeFileSync(
  graceful,
  `process.on('SIGTERM', () => { console.log('GOT_SIGTERM'); setTimeout(() => process.exit(0), 50); });
console.log('READY');
setInterval(() => {}, 1000);`,
);
const failing = path.join(dir, 'failing.js');
writeFileSync(failing, `process.exit(3);`);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

function runWrapper(child: string, { terminateWhenReady }: { terminateWhenReady: boolean }) {
  const env = { ...process.env };
  delete env.GOOGLE_APPLICATION_CREDENTIALS_JSON;
  const proc = spawn(process.execPath, [WRAPPER, '--', process.execPath, child], { env });
  let stdout = '';
  proc.stdout.on('data', (chunk: Buffer) => {
    stdout += chunk.toString();
    if (terminateWhenReady && stdout.includes('READY')) proc.kill('SIGTERM');
  });
  return new Promise<{ code: number | null; signal: NodeJS.Signals | null; stdout: string }>(
    (resolve) => proc.on('exit', (code, signal) => resolve({ code, signal, stdout })),
  );
}

// The tests below start the wrapper directly and never see the `npm start` layer.
// Without `exec` npm's `sh -c` swallows the forwarded SIGTERM (see wrapper header).
it('starts the wrapper via exec so npm forwards SIGTERM to it, not to a shell', () => {
  const pkg = JSON.parse(readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf8'));
  expect(pkg.scripts.start).toMatch(/^exec node scripts\/write-gcp-credentials\.js /);
});

describe.skipIf(process.platform === 'win32')('write-gcp-credentials wrapper', () => {
  it('forwards SIGTERM to the server and exits 0 when it shuts down cleanly', async () => {
    const result = await runWrapper(graceful, { terminateWhenReady: true });
    expect(result.stdout).toContain('GOT_SIGTERM');
    expect(result).toMatchObject({ code: 0, signal: null });
  });

  it('still propagates a failing server exit code', async () => {
    const result = await runWrapper(failing, { terminateWhenReady: false });
    expect(result).toMatchObject({ code: 3, signal: null });
  });
});
