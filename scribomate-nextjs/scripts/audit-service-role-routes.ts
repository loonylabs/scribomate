#!/usr/bin/env tsx
/**
 * Audit Service-Role Route-Reads — Regression Prevention
 *
 * Walks all `src/app/api/**\/route.ts` files and reports every
 * `createJobServiceClient()` call site that lacks any of the three
 * compensating ownership patterns:
 *
 *   (a) a `.eq('user_id', ...)` filter within `WINDOW_AFTER` (20) lines
 *       AFTER the call (worker-style explicit filter), OR
 *   (b) a `requireBookAccess(...)` call within `WINDOW_BEFORE` (100)
 *       lines BEFORE the call (canonical route-handler helper), OR
 *   (c) a `<row>.user_id !== user.id` inline check within
 *       `WINDOW_BEFORE` (100) lines BEFORE the call (session/world
 *       ownership pattern used by /adventure/sessions/[id]/* routes).
 *
 * Window sizes are heuristic: WINDOW_AFTER=20 covers a typical query
 * chain (`.from().select().eq().eq().single()`), WINDOW_BEFORE=100
 * covers realistic route handler sizes where the auth gate at the top
 * is followed by ~80 lines of business logic before the service-role
 * call (e.g. adventure/sessions/[id]/move/route.ts:72 → 141).
 *
 * Such call sites bypass RLS without compensating ownership checks and
 * are potential IDOR risks: every service-role read in an API route must
 * filter by `user_id` or be preceded by `requireBookAccess(...)`
 * (src/lib/api/book-access.ts).
 *
 * Exit codes:
 *   0 — no unverified call sites (or --strict not set; see below)
 *   1 — unverified call sites present AND --strict
 *
 * Usage:
 *   npm run audit:auth            # informational, never fails
 *   npm run audit:auth:strict     # CI-mode, fails on any unverified
 *
 * Output:
 *   stdout: JSON report `{ verified, unverified, total }`
 *   stderr: human-readable summary
 *
 * Filters: pass `--scope=<glob-substring>` to restrict to specific routes.
 *   Example: `npm run audit:auth -- --scope=adventure` only checks
 *   `src/app/api/adventure/**\/route.ts`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { globSync } from 'glob';

interface CallSite {
  path: string;
  line: number;
  snippet: string;
}

interface Report {
  verified: CallSite[];
  unverified: CallSite[];
  total: number;
  scope?: string;
}

const STRICT = process.argv.includes('--strict');
const SCOPE_ARG = process.argv.find((a) => a.startsWith('--scope='));
const SCOPE = SCOPE_ARG ? SCOPE_ARG.split('=')[1] : null;

const WINDOW_AFTER = 20; // lines to look forward for .eq('user_id', ...)
const WINDOW_BEFORE = 100; // lines to look backward for requireBookAccess( or session.user_id check

/**
 * Pure analyzer — exported so unit tests can call it without spawning a
 * process or touching the filesystem.
 *
 * Three "verified" patterns are recognized BEFORE every
 * createJobServiceClient() call site (within WINDOW_BEFORE lines) or AFTER it
 * (within WINDOW_AFTER lines):
 *
 *   (1) `requireBookAccess(` — the canonical helper (before)
 *   (2) `.eq('user_id', ...)` — worker-style explicit filter (after)
 *   (3) `<owner>.user_id !== user.id` — session/world ownership check before
 *       service-role use (before). Common in /adventure/sessions/[id]/* routes
 *       where the session check transitively verifies book ownership via
 *       user_adventure_sessions's FK + RLS.
 */
export function analyzeFile(
  path: string,
  content: string,
): { verified: CallSite[]; unverified: CallSite[] } {
  const lines = content.split(/\r?\n/);
  const verified: CallSite[] = [];
  const unverified: CallSite[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (!/\bcreateJobServiceClient\s*\(/.test(lines[i])) continue;

    const before = lines.slice(Math.max(0, i - WINDOW_BEFORE), i).join('\n');
    const after = lines.slice(i, Math.min(lines.length, i + WINDOW_AFTER + 1)).join('\n');

    const hasOwnershipHelper = /\brequireBookAccess\s*\(/.test(before);
    const hasUserIdFilter = /\.eq\s*\(\s*['"]user_id['"]\s*,/.test(after);
    // Session/world ownership pattern: `<row>.user_id !== user.id` or
    // `<row>.user_id !==\s*user\.id` before the service-role call.
    const hasInlineOwnershipCheck = /\.user_id\s*!==\s*user\.id/.test(before);

    const site: CallSite = {
      path,
      line: i + 1,
      snippet: lines[i].trim(),
    };

    if (hasOwnershipHelper || hasUserIdFilter || hasInlineOwnershipCheck) {
      verified.push(site);
    } else {
      unverified.push(site);
    }
  }

  return { verified, unverified };
}

async function main(): Promise<void> {
  const pattern = 'src/app/api/**/route.ts';
  const files = globSync(pattern, { cwd: process.cwd() });

  const filtered = SCOPE
    ? files.filter((f) => f.replace(/\\/g, '/').includes(SCOPE))
    : files;

  const report: Report = {
    verified: [],
    unverified: [],
    total: 0,
    scope: SCOPE ?? undefined,
  };

  for (const relPath of filtered) {
    const abs = join(process.cwd(), relPath);
    const content = readFileSync(abs, 'utf-8');
    const { verified, unverified } = analyzeFile(
      relPath.replace(/\\/g, '/'),
      content,
    );
    report.verified.push(...verified);
    report.unverified.push(...unverified);
  }
  report.total = report.verified.length + report.unverified.length;

  // stdout = JSON (for tooling)
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');

  // stderr = human summary
  process.stderr.write('\n=== Service-Role Routes Audit ===\n');
  if (SCOPE) process.stderr.write(`Scope: ${SCOPE}\n`);
  process.stderr.write(`Files scanned: ${filtered.length}\n`);
  process.stderr.write(`Call sites: ${report.total}\n`);
  process.stderr.write(`Verified:   ${report.verified.length}\n`);
  process.stderr.write(`Unverified: ${report.unverified.length}\n`);

  if (report.unverified.length > 0) {
    process.stderr.write('\nUnverified call sites (no .eq("user_id") within ' +
      `${WINDOW_AFTER} lines after AND no requireBookAccess() within ${WINDOW_BEFORE} lines before):\n`);
    for (const site of report.unverified) {
      process.stderr.write(`  ${site.path}:${site.line}\n    ${site.snippet}\n`);
    }
    if (STRICT) {
      process.stderr.write('\nFailing because --strict and unverified > 0.\n');
      process.exit(1);
    }
  } else {
    process.stderr.write('\nAll call sites verified ✓\n');
  }
}

// Run only when invoked as a script (not when imported by tests)
const isMain = process.argv[1] && /audit-service-role-routes\.ts$/.test(process.argv[1].replace(/\\/g, '/'));
if (isMain) {
  void main();
}
