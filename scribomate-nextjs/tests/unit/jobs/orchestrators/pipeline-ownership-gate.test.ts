/**
 * Anti-regression: ensure `PipelineJobOrchestrator.handle()` carries the
 * ownership gate added in commit (current) — `requireBookAccess` MUST be
 * invoked between `extractBookId(input)` and the
 * `create_pipeline_with_reservation` RPC, gating every pipeline kickoff
 * whose input declares a bookId.
 *
 * Behavior-level coverage of the actual 403 response is provided by the
 * `/api/adventure/{prep,build}/initiate` route tests (which delegate to
 * the orchestrator post-gate). This file is a structural guard against
 * future refactors silently removing the gate.
 *
 * History: pre-fix the orchestrator only checked the caller's identity
 * for charging credits — book ownership was never validated, allowing
 * cross-user pipelines to run against foreign book content.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ORCHESTRATOR_PATH = join(
  process.cwd(),
  'src/lib/services/jobs/PipelineJobOrchestrator.ts',
);

describe('PipelineJobOrchestrator — ownership gate', () => {
  const content = readFileSync(ORCHESTRATOR_PATH, 'utf-8');

  it('imports requireBookAccess from the canonical helper', () => {
    expect(content).toMatch(
      /import\s+\{[^}]*\brequireBookAccess\b[^}]*\}\s+from\s+['"]@\/lib\/api\/book-access['"]/,
    );
  });

  it('invokes requireBookAccess inside handle()', () => {
    // Match the call site — must be present at least once.
    expect(content).toMatch(/\brequireBookAccess\s*\(/);
  });

  it('gates the requireBookAccess call on `bookId !== null`', () => {
    // The gate must be conditional so routes without bookId still work
    // (e.g. WhiteboardAutoPilot scenarios where bookId is created later).
    expect(content).toMatch(/if\s*\(\s*bookId\s*!==\s*null\s*\)/);
  });

  it('places ownership gate BEFORE the create_pipeline_with_reservation RPC', () => {
    const gateIdx = content.indexOf('requireBookAccess(');
    const rpcIdx = content.indexOf('create_pipeline_with_reservation');
    expect(gateIdx).toBeGreaterThan(0);
    expect(rpcIdx).toBeGreaterThan(0);
    expect(gateIdx).toBeLessThan(rpcIdx);
  });

  it('returns the helper response on failure (short-circuit pattern)', () => {
    // The short-circuit `if (!access.ok) return access.response;` pattern
    // is the only safe way to surface the 403/404 helper-built response.
    expect(content).toMatch(
      /if\s*\(\s*!\s*access\.ok\s*\)\s*return\s+access\.response/,
    );
  });

  it('uses the user-scoped client (userClient), not service-role', () => {
    // The gate MUST use the user-scoped Supabase client. Using
    // createJobServiceClient (service-role) here would bypass RLS but
    // since requireBookAccess does an explicit user_id check, both would
    // technically be safe — however the convention is user-scoped for
    // route-handler reads. Verify the call site references userClient.
    const gateRegion = content.slice(
      content.indexOf('requireBookAccess('),
      content.indexOf('requireBookAccess(') + 200,
    );
    expect(gateRegion).toMatch(/userClient/);
  });
});
