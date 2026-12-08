#!/usr/bin/env node
/**
 * Cross-platform production build wrapper.
 *
 * Sets the environment that the Webpack-based Serwist plugin needs to run
 * cleanly on Next.js 16, then spawns `next build --webpack`. The flags are
 * here (not in package.json) so the build works the same way on Windows
 * cmd.exe / PowerShell / Bash without needing cross-env.
 *
 * - `--webpack` switches Next 16 off its Turbopack default. Serwist attaches
 *   a Webpack hook, so the bundler must match.
 * - `NODE_OPTIONS=--max-old-space-size=8192` raises the heap from the 4 GB
 *   default; the TypeScript-check pass otherwise OOMs on this codebase.
 * - `SERWIST_SUPPRESS_TURBOPACK_WARNING=1` silences a noisy warning that
 *   Serwist emits even when its Webpack hook is honored.
 */

const { spawn } = require('node:child_process');

const env = {
  ...process.env,
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=8192`.trim(),
  SERWIST_SUPPRESS_TURBOPACK_WARNING: '1',
};

const child = spawn(
  process.platform === 'win32' ? 'next.cmd' : 'next',
  ['build', '--webpack'],
  { stdio: 'inherit', env, shell: process.platform === 'win32' },
);

child.on('exit', (code) => {
  process.exit(code ?? 1);
});
