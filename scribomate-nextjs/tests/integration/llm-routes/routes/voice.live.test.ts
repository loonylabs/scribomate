/**
 * Live-LLM Integration Tests — Voice Assignments
 *
 * Active:
 *   - voice-assignments/parse/initiate    — happy path (book has voice cast).
 *   - voice-assignments/cast/initiate     — short-circuit + force=true paths.
 *
 * Removed 2026-05-01: voice-assignments/suggest-style was the single-prompt
 * suggest UseCase — replaced by suggest-style-variants (3 stances). New live
 * test pending in Step 3.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';
import { runInitiateLiveTest } from '../_shared/initiate-route-helper';
import {
  setupLiveLLMSuite,
  ctx,
  shouldRun,
  createSimpleLlmTestBook,
  deleteSimpleLlmTestBook,
  type SimpleLlmFixture,
} from '../_shared/test-fixture';

setupLiveLLMSuite('voice');

// Self-contained fixture (R105) — full setup for the voice routes:
//   - voice_config.adhocSpeakers seeded → voice/parse + voice/cast can pass
//     the CASTING_REQUIRED gate
//   - 2 character entities seeded → voice/cast happy-path has characters to
//     cast against
let fixture: SimpleLlmFixture;
let TEST_BOOK_ID: string;
let TEST_SECTION_DRAFT_ID: string;

beforeAll(async () => {
  if (ctx.skipReason) return;
  fixture = await createSimpleLlmTestBook({
    withVoiceConfig: true,
    withCharacterEntities: true,
  });
  TEST_BOOK_ID = fixture.bookId;
  TEST_SECTION_DRAFT_ID = fixture.sectionWithDraftId;
});

afterAll(async () => {
  if (ctx.skipReason || !fixture) return;
  await deleteSimpleLlmTestBook(fixture);
});

describe('voice /initiate (live)', () => {
  it('parse — happy path (book has voice cast, section has draft content)', async () => {
    if (!shouldRun('voice/parse')) return;

    const mod = await import('@/app/api/voice-assignments/parse/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/voice-assignments/parse/initiate',
      body: {
        sectionId: TEST_SECTION_DRAFT_ID,
        bookLanguage: 'de',
      },
      resultSchema: z.object({ assignments: z.object({ version: z.literal(2) }).passthrough() }),
    });
    console.log(`[voice/parse] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });

  it('cast — short-circuits with existing config when characters already cast', async () => {
    if (!shouldRun('voice/cast')) return;

    // The fixture seeded 2 character entities + a voice_config that already
    // contains adhocSpeakers for both. With force=false the route's "nothing
    // to cast" branch fires (status 200, no LLM call, no credits).
    const { POST } = await import('@/app/api/voice-assignments/cast/initiate/route');
    const { NextRequest } = await import('next/server');
    const req = new NextRequest('http://localhost/api/voice-assignments/cast/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookId: TEST_BOOK_ID, force: false }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; nothingToCast?: boolean };
    expect(body.success).toBe(true);
    console.log(`[voice/cast short-circuit] OK (nothingToCast=${body.nothingToCast ?? 'n/a'})`);
  });

  it('cast — force=true triggers real LLM call (re-casts existing characters)', async () => {
    if (!shouldRun('voice/cast force')) return;

    // With force=true the route re-casts even when characters already exist
    // in the voice_config. This is the actual LLM-driven happy path — the
    // gate-check uses runInitiateLiveTest which asserts a completed sys_jobs_llm
    // row + credits committed.
    const mod = await import('@/app/api/voice-assignments/cast/initiate/route');
    const report = await runInitiateLiveTest(ctx.testUserId, {
      handler: mod.POST,
      endpoint: '/api/voice-assignments/cast/initiate',
      body: { bookId: TEST_BOOK_ID, force: true },
      resultSchema: z.object({}).passthrough(),
    });
    console.log(`[voice/cast force] reserved=${report.reserved}, actual=${report.actual}`);
    expect(report.actual).toBeGreaterThan(0);
  });
});
