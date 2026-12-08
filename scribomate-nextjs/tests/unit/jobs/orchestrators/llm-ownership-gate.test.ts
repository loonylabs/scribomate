/**
 * Anti-regression: ensure `LLMJobOrchestrator.handle()` carries the
 * ownership gate — `requireBookAccess` MUST be invoked between body
 * validation (`requestSchema.safeParse`) and the user-supplied
 * `preValidate` hook, gating every LLM-job kickoff whose input declares
 * a bookId.
 *
 * Blast radius: ~79 routes use `createLLMJobRoute` which instantiates
 * this orchestrator. Of those, ~40 carry a bookId in their schema.
 * This single gate covers all of them transparently — Routes without
 * bookId remain unaffected because `extractBookId` returns null.
 *
 * Behavior coverage: per-route 403 paths are not unit-tested here
 * because the gate is centralized. Instead this file is a structural
 * guard so future refactors cannot silently remove the gate, and the
 * `/api/adventure/{prep,build}/initiate` integration tests prove the
 * end-to-end 403 path.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ORCHESTRATOR_PATH = join(
  process.cwd(),
  'src/lib/services/jobs/LLMJobOrchestrator.ts',
);

describe('LLMJobOrchestrator — ownership gate', () => {
  const content = readFileSync(ORCHESTRATOR_PATH, 'utf-8');

  it('imports requireBookAccess from the canonical helper', () => {
    expect(content).toMatch(
      /import\s+\{[^}]*\brequireBookAccess\b[^}]*\}\s+from\s+['"]@\/lib\/api\/book-access['"]/,
    );
  });

  it('invokes requireBookAccess inside handle()', () => {
    expect(content).toMatch(/\brequireBookAccess\s*\(/);
  });

  it('gates the requireBookAccess call on `bookId !== null` (skip for bookId-less routes)', () => {
    // The gate must be conditional — routes without bookId (e.g. genre
    // suggestions, transient operations) must still work unchanged.
    expect(content).toMatch(/!==\s*null/);
  });

  it('runs ownership gate BEFORE the user-supplied preValidate hook', () => {
    const gateIdx = content.indexOf('requireBookAccess(');
    const preValidateIdx = content.indexOf('this.config.preValidate');
    expect(gateIdx).toBeGreaterThan(0);
    expect(preValidateIdx).toBeGreaterThan(0);
    expect(gateIdx).toBeLessThan(preValidateIdx);
  });

  it('returns the helper response on failure (short-circuit pattern)', () => {
    expect(content).toMatch(
      /if\s*\(\s*!\s*access\.ok\s*\)\s*return\s+access\.response/,
    );
  });

  it('uses the user-scoped client (userClient), not the service-role client', () => {
    const gateStart = content.indexOf('requireBookAccess(');
    const gateRegion = content.slice(gateStart, gateStart + 200);
    expect(gateRegion).toMatch(/userClient/);
  });

  it('places ownership gate BEFORE the create_llm_job_with_reservation RPC call', () => {
    const gateIdx = content.indexOf('requireBookAccess(');
    // Match the quoted RPC name (call site or logger), not the JSDoc bare reference.
    const rpcIdx = content.indexOf("'create_llm_job_with_reservation'");
    expect(gateIdx).toBeGreaterThan(0);
    expect(rpcIdx).toBeGreaterThan(0);
    expect(gateIdx).toBeLessThan(rpcIdx);
  });
});
