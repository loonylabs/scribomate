/**
 * Tests for `reconcileActualSectionCount` — the read-merge-write helper that
 * patches `sys_jobs_pipeline.input_config.options.sectionCount` to the actual
 * section count produced by concept-extraction.
 *
 * Bug class this guards against: the whiteboard mapper reads `sectionCount`
 * from `input_config.options.sectionCount` to render the section-writing
 * progress counter ("Kapitel schreiben · x/N"). The value originally written
 * is the caller's *hint*, not what the concept-LLM actually produced. When
 * the LLM returns a different number of sections, the counter shows the
 * stale hint and caps at it (`Math.min(seen, expected)`), freezing the UI
 * at e.g. `5/5` while the 6th section is being written.
 *
 * Fix: after concept-extraction, the story phase calls this helper with
 * `concept.sections.length` to bring `input_config` in sync with reality.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { reconcileActualSectionCount } from '@/lib/services/jobs/jobHelpers';

const PIPELINE_ID = 'pipe-aaaa-bbbb-cccc';

function createMockSupabase(existingInputConfig: unknown) {
  let capturedUpdate: unknown = null;
  let capturedEqId: string | null = null;

  const mockClient = {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { input_config: existingInputConfig },
            error: null,
          }),
        }),
      }),
      update: vi.fn().mockImplementation((data: unknown) => {
        capturedUpdate = data;
        return {
          eq: vi.fn().mockImplementation((_col: string, id: string) => {
            capturedEqId = id;
            return Promise.resolve({ error: null });
          }),
        };
      }),
    }),
    getCapturedUpdate: () => capturedUpdate,
    getCapturedEqId: () => capturedEqId,
  };

  return mockClient;
}

describe('reconcileActualSectionCount', () => {
  let mockSupabase: ReturnType<typeof createMockSupabase>;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('patches sectionCount inside options and preserves all sibling option fields', async () => {
    mockSupabase = createMockSupabase({
      bookId: 'book-1',
      concept: 'some concept',
      options: {
        pipelineMode: 'full',
        conversationRounds: 4,
        sectionCount: 5,
        sectionDensity: 'compact',
        dialogDensity: 40,
        profile: 'spark-lite',
        useCaseOverrides: { 'whiteboard-chat': { model: 'gemini-3.1-flash-lite' } },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await reconcileActualSectionCount(mockSupabase as any, PIPELINE_ID, 6);

    const update = mockSupabase.getCapturedUpdate() as { input_config: Record<string, unknown> };
    expect(update).toBeTruthy();
    expect(mockSupabase.getCapturedEqId()).toBe(PIPELINE_ID);

    const opts = (update.input_config as { options: Record<string, unknown> }).options;
    expect(opts.sectionCount).toBe(6);
    // Sibling option fields stay intact.
    expect(opts.pipelineMode).toBe('full');
    expect(opts.conversationRounds).toBe(4);
    expect(opts.sectionDensity).toBe('compact');
    expect(opts.dialogDensity).toBe(40);
    expect(opts.profile).toBe('spark-lite');
    expect(opts.useCaseOverrides).toEqual({
      'whiteboard-chat': { model: 'gemini-3.1-flash-lite' },
    });
    // Top-level siblings (concept, bookId) stay intact.
    expect(update.input_config.concept).toBe('some concept');
    expect(update.input_config.bookId).toBe('book-1');
  });

  test('creates options object when input_config has no options yet', async () => {
    mockSupabase = createMockSupabase({ bookId: 'book-2', concept: 'minimal' });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await reconcileActualSectionCount(mockSupabase as any, PIPELINE_ID, 4);

    const update = mockSupabase.getCapturedUpdate() as { input_config: Record<string, unknown> };
    const opts = (update.input_config as { options: Record<string, unknown> }).options;
    expect(opts.sectionCount).toBe(4);
    expect(update.input_config.bookId).toBe('book-2');
  });

  test('handles missing input_config gracefully (defensive)', async () => {
    mockSupabase = createMockSupabase(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await reconcileActualSectionCount(mockSupabase as any, PIPELINE_ID, 3);

    const update = mockSupabase.getCapturedUpdate() as { input_config: Record<string, unknown> };
    const opts = (update.input_config as { options: Record<string, unknown> }).options;
    expect(opts.sectionCount).toBe(3);
  });

  test('is a no-op when actualCount equals the existing sectionCount', async () => {
    mockSupabase = createMockSupabase({
      options: { sectionCount: 5, pipelineMode: 'full' },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await reconcileActualSectionCount(mockSupabase as any, PIPELINE_ID, 5);

    // Avoid a redundant UPDATE round-trip when nothing changed.
    expect(mockSupabase.getCapturedUpdate()).toBeNull();
  });

  test('does not throw when supabase read fails — logs and exits silently', async () => {
    // Simulate a transient SELECT error. Reconciliation is a UI-only nicety
    // (progress counter accuracy) — it must never bubble an error that
    // would mark the pipeline as failed.
    const failingClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'transient connection error' },
            }),
          }),
        }),
        update: vi.fn(),
      }),
    };

    await expect(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      reconcileActualSectionCount(failingClient as any, PIPELINE_ID, 6),
    ).resolves.toBeUndefined();
    expect(failingClient.from().update).not.toHaveBeenCalled();
  });
});
