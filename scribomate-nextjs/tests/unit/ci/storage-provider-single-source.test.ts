// @vitest-environment node
/**
 * CI guard — the storage provider has exactly one source: `readStorageConfig()`.
 *
 * Generated files (illustrations, audio, PDF/EPUB, video) live in the user's Google
 * Drive; the Supabase storage backend was removed and `getStorageProvider('supabase')`
 * throws. Code paths used to read `process.env.NEXT_PUBLIC_STORAGE_PROVIDER` themselves
 * and fall back to `'supabase'` when it was unset. In a fresh clone without that
 * variable those paths skipped the Google-Drive token gate, reserved credits, ran the
 * paid generation and only then died inside the adapter.
 *
 * Rules enforced here:
 *   1. `NEXT_PUBLIC_STORAGE_PROVIDER` is read only in `src/lib/storage/config.ts`.
 *      Everyone else asks `readStorageConfig().provider` (default `'google_drive'`,
 *      removed/unknown values throw `StorageConfigError` with a clear message).
 *   2. No `|| 'supabase'` / `?? 'supabase'` fallback anywhere — neither for the env
 *      value nor for a stored ref's provider (use the ref's own `provider` field).
 */

import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { matchesIn, readSrcTree, resolveSrcRoot, type ScanMatch, type SrcFile } from './_scanSrc';

const SRC_ROOT = resolveSrcRoot(__dirname);
const SCRIPTS_ROOT = path.resolve(SRC_ROOT, '..', 'scripts');
const SCAN_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);

/** The one module allowed to read the env variable (path relative to src/). */
const CONFIG_MODULE = 'lib/storage/config.ts';

const SUPABASE_FALLBACK = /(\|\||\?\?)\s*['"`]supabase['"`]/;

/** Whole-line comments may name the variable (docs); code lines may not. */
function isCommentLine(content: string): boolean {
  const t = content.trim();
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
}

/** src/ + scripts/, read once per file in `beforeAll`; `rel` carries the root prefix. */
let tree: SrcFile[] = [];

/** Code lines (not comments) in src/ + scripts/ containing `needle`. */
function scanRoots(needle: string): ScanMatch[] {
  return matchesIn(tree, needle).filter((m) => !isCommentLine(m.content));
}

describe('CI Sanity: storage provider is single-sourced', () => {
  beforeAll(() => {
    tree = [
      ...readSrcTree(SRC_ROOT, SCAN_EXTENSIONS).map((f) => ({ ...f, rel: `src/${f.rel}` })),
      ...readSrcTree(SCRIPTS_ROOT, SCAN_EXTENSIONS).map((f) => ({ ...f, rel: `scripts/${f.rel}` })),
    ];
  });

  it('reads NEXT_PUBLIC_STORAGE_PROVIDER only in src/lib/storage/config.ts', () => {
    const offenders = scanRoots('NEXT_PUBLIC_STORAGE_PROVIDER')
      .filter((m) => m.rel !== `src/${CONFIG_MODULE}`)
      .map((m) => `${m.rel}:${m.line}  ${m.content.trim()}`)
      .sort();

    expect(
      offenders,
      'Found a direct read of NEXT_PUBLIC_STORAGE_PROVIDER outside the storage config. ' +
        'Use `readStorageConfig().provider` from `@/lib/storage/config` instead — it owns ' +
        'the default (google_drive) and rejects removed providers loudly.\nOffenders:\n' +
        offenders.map((o) => `  - ${o}`).join('\n'),
    ).toEqual([]);
  });

  it("has no `|| 'supabase'` / `?? 'supabase'` storage fallback anywhere", () => {
    const offenders = scanRoots('supabase')
      .filter((m) => SUPABASE_FALLBACK.test(m.content))
      .map((m) => `${m.rel}:${m.line}  ${m.content.trim()}`)
      .sort();

    expect(
      offenders,
      "Found a fallback to the removed 'supabase' storage provider. Supabase storage " +
        'was removed — a missing provider means google_drive (see readStorageConfig), and ' +
        "a stored ref's provider comes from the ref itself.\nOffenders:\n" +
        offenders.map((o) => `  - ${o}`).join('\n'),
    ).toEqual([]);
  });

  it('the config module itself is the one reader (guards against a vacuous pass)', () => {
    const hits = scanRoots('NEXT_PUBLIC_STORAGE_PROVIDER').filter(
      (m) => m.rel === `src/${CONFIG_MODULE}`,
    );
    expect(hits.length).toBeGreaterThan(0);
  });
});
