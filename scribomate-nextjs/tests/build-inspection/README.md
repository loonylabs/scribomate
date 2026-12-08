# tests/build-inspection/

Vitest tests that inspect the **production build output** in `.next/static/`.
Unlike unit tests (mocked) or E2E tests (live app), these read the actual
shipped JavaScript chunks to verify build invariants.

## Why a separate folder?

Two reasons:

1. **Build dependency.** These tests require `npm run build` to have run
   first. `tests/build-inspection/bundle.test.ts` uses `describe.skipIf`
   to gracefully skip when `.next/` is absent (e.g. on `test:changed`
   before a build).

2. **Naming.** A more obvious name (`tests/build/`) collides with the
   repo-root `.gitignore` pattern `build/` (intended for production
   build artifacts of legacy projects). Using `tests/build-inspection/`
   sidesteps the gitignore and makes the intent explicit: we INSPECT
   the build, we don't produce one.

## Current invariants

`bundle.test.ts` verifies:

- **BUILD-1** No legacy-JS polyfills (`Array.prototype.at`,
  `Object.hasOwn`) — `browserslist` in `package.json` should keep these
  out of the shipped bundle.
- **BUILD-2** Used Lucide icons appear in some chunk; UNUSED icons
  (`AlarmClockMinus`, `BluetoothSearching`, ...) should NOT appear —
  this verifies tree-shaking works. Currently FAILING (KNOWN ISSUE
  with Next.js 16 Turbopack's `optimizePackageImports`); see
  `docs/performance/results.md`.

## How to run

```bash
npm run build              # generate .next/
npm test -- tests/build-inspection/
```

Or as part of `npm run test:changed` once the build cache exists.
