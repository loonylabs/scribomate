/**
 * `npm run test:changed` runs the full suite for a dependency or script change
 * in package.json / package-lock.json, but not for an APP_VERSION bump.
 *
 * Before 2026-12-07 Vitest's default forceRerunTriggers treated every
 * package.json change as "everything changed"; a version bump edits it (45 of
 * the last 300 master commits), so test:changed ran all ~590 files for a
 * one-line version change. The diffs below are the real -U0 shapes of
 * 4a59f7674 (bump to 1.6.2) and dd193d294 (tts-middleware upgrade).
 */

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { manifestChangedBeyondVersion } = require('../../../scripts/test-summary-format.js') as {
  manifestChangedBeyondVersion: (diff: string) => boolean;
};

const VERSION_BUMP = [
  'diff --git a/scribomate-nextjs/package-lock.json b/scribomate-nextjs/package-lock.json',
  '--- a/scribomate-nextjs/package-lock.json',
  '+++ b/scribomate-nextjs/package-lock.json',
  '@@ -3 +3 @@',
  '-  "version": "1.6.1",',
  '+  "version": "1.6.2",',
  '@@ -9 +9 @@',
  '-      "version": "1.6.1",',
  '+      "version": "1.6.2",',
  'diff --git a/scribomate-nextjs/package.json b/scribomate-nextjs/package.json',
  '--- a/scribomate-nextjs/package.json',
  '+++ b/scribomate-nextjs/package.json',
  '@@ -3 +3 @@',
  '-  "version": "1.6.1",',
  '+  "version": "1.6.2",',
].join('\n');

const DEPENDENCY_UPGRADE = [
  '--- a/scribomate-nextjs/package-lock.json',
  '+++ b/scribomate-nextjs/package-lock.json',
  '@@ -21 +21 @@',
  '-        "@loonylabs/tts-middleware": "^0.16.1",',
  '+        "@loonylabs/tts-middleware": "^0.17.1",',
  '@@ -2299,3 +2299,3 @@',
  '-      "version": "0.16.1",',
  '-      "resolved": "https://registry.npmjs.org/@loonylabs/tts-middleware/-/tts-middleware-0.16.1.tgz",',
  '-      "integrity": "sha512-old",',
  '+      "version": "0.17.1",',
  '+      "resolved": "https://registry.npmjs.org/@loonylabs/tts-middleware/-/tts-middleware-0.17.1.tgz",',
  '+      "integrity": "sha512-new",',
  '--- a/scribomate-nextjs/package.json',
  '+++ b/scribomate-nextjs/package.json',
  '@@ -82 +82 @@',
  '-    "@loonylabs/tts-middleware": "^0.16.1",',
  '+    "@loonylabs/tts-middleware": "^0.17.1",',
].join('\n');

describe('test:changed — manifest diff', () => {
  it('a version bump alone does not force the full suite', () => {
    expect(manifestChangedBeyondVersion(VERSION_BUMP)).toBe(false);
  });

  it('a dependency upgrade forces the full suite', () => {
    expect(manifestChangedBeyondVersion(DEPENDENCY_UPGRADE)).toBe(true);
  });

  it('a script change forces the full suite', () => {
    const diff = ['@@ -27 +27 @@', '-    "test:changed": "a",', '+    "test:changed": "b",'].join('\r\n');
    expect(manifestChangedBeyondVersion(diff)).toBe(true);
  });

  it('no manifest change does not force the full suite', () => {
    expect(manifestChangedBeyondVersion('')).toBe(false);
  });
});
