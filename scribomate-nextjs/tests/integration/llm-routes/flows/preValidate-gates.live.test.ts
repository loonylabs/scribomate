/**
 * Live-LLM Flow Tests — preValidate Gates
 *
 * Test J from the matrix: voice/parse + voice/cast use the orchestrator's
 * preValidate hook to short-circuit with HTTP 409 / 422 before any
 * reservation or LLM call when business-logic prerequisites are missing.
 *
 *   voice/cast  → 422 NO_CHARACTERS when the book has no characters.
 *   voice/parse → 409 CASTING_REQUIRED when the book has no voice cast yet.
 *
 * No LLM calls fire here — preValidate runs synchronously and returns the
 * short-circuit response. No sys_jobs_llm row is created, no credits move.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';

import {
  adminClient,
  fetchBalance,
} from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  createSimpleLlmTestBook,
  deleteTestBook,
} from '../_shared/test-fixture';

setupLiveLLMSuite('preValidate-gates');

// Self-contained fixture (R105). The fixture seeds the book with
// voice_config=null and zero character entities, which is exactly the
// preconditions both J1 (CASTING_REQUIRED) and J2 (NO_CHARACTERS) need.
let TEST_BOOK_ID: string;
let TEST_SECTION_ID: string;

beforeAll(async () => {
  if (ctx.skipReason) return;
  const fixture = await createSimpleLlmTestBook();
  TEST_BOOK_ID = fixture.bookId;
  TEST_SECTION_ID = fixture.sectionWithDraftId;
});

afterAll(async () => {
  if (ctx.skipReason || !TEST_BOOK_ID) return;
  await deleteTestBook(TEST_BOOK_ID);
});

async function clearVoiceConfig(): Promise<void> {
  const supabase = adminClient();
  await supabase.from('cnt_books').update({ voice_config: null }).eq('id', TEST_BOOK_ID);
}

describe('preValidate Gates — synchronous 409/422 before reservation', () => {
  it('J1 — voice/parse returns 409 CASTING_REQUIRED when book.voice_config is empty', async () => {
    if (!shouldRun('preValidate J1')) return;

    await clearVoiceConfig();
    const balanceBefore = await fetchBalance(ctx.testUserId);
    const supabase = adminClient();
    const { count: jobsBefore } = await supabase
      .from('sys_jobs_llm')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.testUserId);

    const { POST } = await import('@/app/api/voice-assignments/parse/initiate/route');
    const res = await POST(
      new NextRequest('http://localhost/api/voice-assignments/parse/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sectionId: TEST_SECTION_ID }),
      }),
    );
    expect(res.status, 'voice/parse without cast must return 409').toBe(409);
    const body = (await res.json()) as { code?: string; error?: string };
    expect(body.code, 'response code must be CASTING_REQUIRED').toBe('CASTING_REQUIRED');

    // No job, no balance change.
    const { count: jobsAfter } = await supabase
      .from('sys_jobs_llm')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.testUserId);
    expect(jobsAfter).toBe(jobsBefore);
    const balanceAfter = await fetchBalance(ctx.testUserId);
    expect(balanceAfter.credits).toBe(balanceBefore.credits);
    expect(balanceAfter.reserved_credits).toBe(0);
  });

  it('J2 — voice/cast returns 422 NO_CHARACTERS when book has no character entities', async () => {
    if (!shouldRun('preValidate J2')) return;

    // The dev book might have characters from earlier tests. We skip
    // gracefully if it does — the preValidate test for NO_CHARACTERS only
    // works on a book without any character entities, which is rare in dev.
    const supabase = adminClient();
    const { data: bookEntities } = await supabase
      .from('cnt_book_entities')
      .select('cnt_entities!inner(entity_type)')
      .eq('book_id', TEST_BOOK_ID);
    type Row = { cnt_entities: { entity_type: string } };
    const hasCharacters = ((bookEntities as unknown as Row[] | null) ?? []).some(
      (e) => e.cnt_entities.entity_type === 'character',
    );
    if (hasCharacters) {
      console.log('[preValidate J2] SKIP: dev book has characters — NO_CHARACTERS gate cannot fire');
      return;
    }

    const balanceBefore = await fetchBalance(ctx.testUserId);
    const { count: jobsBefore } = await supabase
      .from('sys_jobs_llm')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.testUserId);

    const { POST } = await import('@/app/api/voice-assignments/cast/initiate/route');
    const res = await POST(
      new NextRequest('http://localhost/api/voice-assignments/cast/initiate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bookId: TEST_BOOK_ID }),
      }),
    );
    expect(res.status, 'voice/cast on book with no characters must return 422').toBe(422);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe('NO_CHARACTERS');

    const { count: jobsAfter } = await supabase
      .from('sys_jobs_llm')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.testUserId);
    expect(jobsAfter).toBe(jobsBefore);
    const balanceAfter = await fetchBalance(ctx.testUserId);
    expect(balanceAfter.credits).toBe(balanceBefore.credits);
  });
});
