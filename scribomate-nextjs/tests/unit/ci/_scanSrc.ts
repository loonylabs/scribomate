/**
 * Pure-Node helper for CI-sanity grep tests.
 *
 * Earlier these tests spawned grep via child_process over ~2000 files in
 * src/. Under parallel-worker contention on Windows this transiently died
 * with non-1 exit codes (Resource-Exhaust, ENOMEM, EBUSY) and the unhandled
 * throw surfaced as Vitest `STACK_TRACE_ERROR` — failing the worker, not
 * the assertion. Same suite isolated → green.
 *
 * Reading files directly via fs avoids process-spawn entirely, is
 * deterministic, faster, and removes the Windows grep dependency.
 */

import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import path from 'node:path';

const EXTENSIONS = new Set(['.ts', '.tsx']);
const IGNORED_DIRS = new Set(['node_modules', '.next', '.git', 'dist', 'build', 'coverage']);

export interface ScanMatch {
  /** Absolute file path. */
  file: string;
  /** Path relative to `root`, forward-slash normalised. */
  rel: string;
  /** 1-based line number. */
  line: number;
  /** Full line content (without trailing newline). */
  content: string;
}

function walk(dir: string, out: string[], extensions: ReadonlySet<string>): void {
  let entries: Dirent<string>[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(full, out, extensions);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!extensions.has(path.extname(entry.name))) continue;
    out.push(full);
  }
}

/** One source file read into memory. */
export interface SrcFile {
  /** Absolute file path. */
  file: string;
  /** Path relative to the scanned root, forward-slash normalised. */
  rel: string;
  content: string;
}

/**
 * Walk `root` and read every matching file once. A test file that checks
 * several needles reads the tree in `beforeAll` and searches the result with
 * `matchesIn` / `relFilesWithLiteralIn`, instead of walking ~2000 files per needle.
 */
export function readSrcTree(root: string, extensions: ReadonlySet<string> = EXTENSIONS): SrcFile[] {
  const files: string[] = [];
  walk(root, files, extensions);
  const out: SrcFile[] = [];
  for (const file of files) {
    let content: string;
    try {
      content = readFileSync(file, 'utf-8');
    } catch {
      continue;
    }
    out.push({ file, rel: path.relative(root, file).replace(/\\/g, '/'), content });
  }
  return out;
}

/** Every line in an already-read tree that contains `needle` (literal substring match). */
export function matchesIn(tree: ReadonlyArray<SrcFile>, needle: string): ScanMatch[] {
  const matches: ScanMatch[] = [];
  for (const { file, rel, content } of tree) {
    if (!content.includes(needle)) continue;
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(needle)) {
        matches.push({ file, rel, line: i + 1, content: lines[i] });
      }
    }
  }
  return matches;
}

/** Distinct files (relative paths) in an already-read tree containing the literal. */
export function relFilesWithLiteralIn(tree: ReadonlyArray<SrcFile>, needle: string): string[] {
  const seen = new Set<string>();
  for (const m of matchesIn(tree, needle)) {
    seen.add(m.rel);
  }
  return Array.from(seen).sort();
}

/**
 * Find every line in src/ that contains `needle` (literal substring match).
 * Matches GNU grep -rn semantics for the way the CI tests used it.
 *
 * `extensions` widens the scan beyond `.ts`/`.tsx` (e.g. `scripts/` holds `.js`/`.mjs`).
 */
export function scanSrcForLiteral(
  root: string,
  needle: string,
  extensions: ReadonlySet<string> = EXTENSIONS,
): ScanMatch[] {
  return matchesIn(readSrcTree(root, extensions), needle);
}

/** Convenience — distinct files (relative paths) containing the literal. */
export function relFilesWithLiteral(root: string, needle: string): string[] {
  return relFilesWithLiteralIn(readSrcTree(root), needle);
}

/** Re-export for tests that need src-root resolution alongside the scan. */
export function resolveSrcRoot(testFileDir: string): string {
  return path.resolve(testFileDir, '..', '..', '..', 'src');
}
