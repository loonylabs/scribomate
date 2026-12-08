import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    // 'node' by default; a file that needs a DOM opts in with a first-line
    // `// @vitest-environment jsdom` docblock. Building a jsdom window per file
    // was the bulk of the suite's time (measured 2026-12-07, tests/unit: the
    // "environment" phase summed to 1370 s of 344 s wall on 8 cores), and most
    // files are server code that runs under node in production anyway.
    environment: 'node',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: [
      'tests/unit/**/*.test.ts',
      'tests/unit/**/*.test.tsx',
      'tests/api/**/*.test.ts',
      'tests/hooks/**/*.test.tsx',
      'tests/integration/db/**/*.test.ts',
      'tests/integration/security/**/*.test.ts',
      'tests/build-inspection/**/*.test.ts',
    ],
    exclude: ['tests/e2e/**/*', 'node_modules/**/*'],
    // Files whose change makes `--changed` (npm run test:changed) select every
    // test. Vitest adds the setupFiles itself. Replaces the default
    // ['**/package.json/**', '**/{vitest,vite}.config.*/**'], which misfired both
    // ways (measured 2026-12-07, Vitest 4.0.16): the package.json glob fired on
    // every APP_VERSION bump, but only in the main checkout - `**` does not cross
    // the dot folder `.claude/` that worktrees live in - and the config glob
    // never matched vitest.config.ts at all. Absolute paths match from any
    // checkout. Whether a package.json / package-lock.json change is more than a
    // version bump is decided from the diff in scripts/test-summary.js.
    forceRerunTriggers: [path.resolve(__dirname, 'vitest.config.ts').replace(/\\/g, '/')],
    // Default vitest testTimeout = 5000 ms is too tight for our heavier API
    // smoke-tests (e.g. PipelineJobOrchestrator.handle measures ~3.5 s in
    // isolation). Under parallel-worker contention they easily exceed 5 s
    // and start failing flakily as STACK_TRACE_ERROR / mock-state corruption,
    // even though the same suite is 100 % green when run with
    // `--no-file-parallelism`. 15 s gives realistic API tests a safe buffer
    // without masking real slowness — fast tests are unaffected because the
    // timeout only fires when a test actually exceeds it.
    testTimeout: 15_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [
        'src/app/api/**',
        'src/app/actions/**',
        'src/lib/quota/**',
        'src/services/quota/**',
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
