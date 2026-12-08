/**
 * Lite-Pipeline-Orchestrator Regression Test
 *
 * Catches the four highest-impact regressions we hit during initial dev:
 *   1. Pass-1 result_data must use field name `characters`, not
 *      `extractedCharacters` — `useIllustrationExport`'s auto-resume reads
 *      `result_data?.characters` and that's how `isStarted` becomes true.
 *      Without this, Studio Advanced fires its auto-init extraction and
 *      OVERWRITES the Lite-extracted characters.
 *   2. `book_data.illustration.characters[]` overlay must be populated by
 *      Pass 1's domainPersistence — same root cause: Studio's loadAuxData
 *      uses this array to set `isStarted=true` immediately on mount,
 *      sidestepping the resume-lookup path.
 *   3. Discover-Section-Moment must run on Flash, not the central registry's
 *      Pro default (cost regression — Pro is ~4× more expensive per call).
 *   4. `reasoningEffort: 'none'` must be passed to the three small-output
 *      UseCases (char-prompt, moment, moment-prompt) — reasoning tokens are
 *      pure cost on these structured-output prompts.
 *
 * Strategy: mock every dependency at module level + simulate the
 * spawnLLMJob/spawnExportJob lifecycle inline. Run the exported
 * executeIllustratedBookLitePipeline directly and assert on what the mock
 * supabase received and what the Pass-1 domainPersistence returned.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — everything the orchestrator pulls from outside its own file.
// All mocks declared at module-level so vi.mock() hoisting works.
// ---------------------------------------------------------------------------

const mockExtractCharactersUnified = vi.fn();
const mockExtractCharacterPersonaPass2 = vi.fn();
const mockGenerateCharacterImagePrompt = vi.fn();
const mockGenerateMomentImagePrompt = vi.fn();
const mockDiscoverSectionMoment = vi.fn();

vi.mock('@/usecases/ai-usecases/illustration', () => ({
  extractCharactersUnifiedUseCase: { execute: (...args: unknown[]) => mockExtractCharactersUnified(...args) },
}));
vi.mock('@/usecases/ai-usecases/character/extract-character-persona-pass2.usecase', () => ({
  extractCharacterPersonaPass2UseCase: { execute: (...args: unknown[]) => mockExtractCharacterPersonaPass2(...args) },
}));
vi.mock('@/usecases/ai-usecases/illustration/GenerateCharacterImagePromptUseCase', () => ({
  generateCharacterImagePromptUseCase: { execute: (...args: unknown[]) => mockGenerateCharacterImagePrompt(...args) },
}));
vi.mock('@/usecases/ai-usecases/illustration/GenerateMomentImagePromptUseCase', () => ({
  generateMomentImagePromptUseCase: { execute: (...args: unknown[]) => mockGenerateMomentImagePrompt(...args) },
}));
vi.mock('@/usecases/ai-usecases/illustration/DiscoverSectionMomentUseCase', () => ({
  discoverSectionMomentUseCase: { execute: (...args: unknown[]) => mockDiscoverSectionMoment(...args) },
}));

const mockPersistVisualExtraction = vi.fn();
vi.mock('@/lib/services/jobs/orchestrators/helpers/extractCharactersVisualPersistence', () => ({
  persistVisualExtraction: (...args: unknown[]) => mockPersistVisualExtraction(...args),
}));

const mockUpsertCharacterPersonaData = vi.fn();
vi.mock('@/lib/services/entities/upsertCharacterDomain', () => ({
  upsertCharacterPersonaData: (...args: unknown[]) => mockUpsertCharacterPersonaData(...args),
}));

const mockEnsureBookHasWorld = vi.fn();
vi.mock('@/lib/services/entities/ensureBookHasWorld', () => ({
  ensureBookHasWorld: (...args: unknown[]) => mockEnsureBookHasWorld(...args),
}));

const mockLoadBookCharacterDetails = vi.fn();
vi.mock('@/lib/voice/characterDetailsLoader', () => ({
  loadBookCharacterDetails: (...args: unknown[]) => mockLoadBookCharacterDetails(...args),
}));

vi.mock('@/lib/api/schemas/entity.schemas', async () => {
  const actual = await vi.importActual<object>('@/lib/api/schemas/entity.schemas');
  return { ...actual, coerceGender: (g: unknown) => (typeof g === 'string' ? g : undefined) };
});

const mockProcessCharacterImageJob = vi.fn();
vi.mock('@/app/api/exports/character-image/initiate/processCharacterImageJob', () => ({
  processCharacterImageJob: (...args: unknown[]) => mockProcessCharacterImageJob(...args),
}));
const mockProcessSectionImageJob = vi.fn();
vi.mock('@/app/api/exports/section-image/initiate/processSectionImageJob', () => ({
  processSectionImageJob: (...args: unknown[]) => mockProcessSectionImageJob(...args),
}));

// EntityRepository — only used in Pass 2's persona-upsert preload.
vi.mock('@/repositories/entity.repository', () => ({
  EntityRepository: class {
    async loadByType() { return []; }
  },
}));

// Service-side supabase client. The orchestrator calls this to read book
// state + write planned-counts + write the illustration overlay. We provide
// a stateful mock so writes accumulate and assertions can inspect them.
const supabaseWrites: Array<{ table: string; type: 'update'; data: Record<string, unknown>; whereId?: string }> = [];
let bookData: Record<string, unknown> = {};
let createdSupabaseClient: ReturnType<typeof createMockSupabase>;

function createMockSupabase() {
  const builder = (table: string) => {
    let _filter: { col: string; val: string } | null = null;
    const api = {
      select: () => api,
      eq: (col: string, val: string) => { _filter = { col, val }; return api; },
      in: () => api,
      order: () => api,
      limit: () => api,
      maybeSingle: async () => ({
        data: table === 'cnt_books'
          ? { id: 'book-1', title: 'Test Story', book_data: bookData }
          : null,
        error: null,
      }),
      single: async () => ({
        data: table === 'cnt_books'
          ? { book_data: bookData }
          : null,
        error: null,
      }),
      update: (data: Record<string, unknown>) => {
        const eqRet = {
          eq: (_col: string, val: string) => {
            supabaseWrites.push({ table, type: 'update', data, whereId: val });
            // Reflect book_data updates so subsequent reads see them.
            if (table === 'cnt_books' && data.book_data) {
              bookData = data.book_data as Record<string, unknown>;
            }
            return Promise.resolve({ data: null, error: null });
          },
        };
        return eqRet;
      },
    };
    return api;
  };
  // cnt_book_sections returns the seeded sections for the load step.
  const builderWithSections = (table: string) => {
    if (table === 'cnt_book_sections') {
      return {
        select: () => ({
          eq: () => ({
            order: () => Promise.resolve({
              data: [
                { id: 'section-1', name: 'Opening', section_order: 0, selected_draft: { content: 'Once upon a time, Alice met Bob in the forest.' }, rewrite: null },
                { id: 'section-2', name: 'Middle', section_order: 1, selected_draft: { content: 'They walked together past a small stream.' }, rewrite: null },
              ],
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === 'cnt_entities') {
      return {
        select: () => ({
          in: () => Promise.resolve({
            data: [
              { id: 'entity-alice', name: 'Alice', image_data: { images: [{ storagePath: 'path/alice.png' }], activeImageIndex: 0 }, data: { appearance: 'Tall' } },
              { id: 'entity-bob', name: 'Bob', image_data: { images: [{ storagePath: 'path/bob.png' }], activeImageIndex: 0 }, data: { appearance: 'Short' } },
            ],
            error: null,
          }),
        }),
      };
    }
    return builder(table);
  };
  return { from: builderWithSections };
}

vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: () => createdSupabaseClient,
}));

// Schema/config helpers — pull through real implementations except for the
// model resolver (we want deterministic model strings).
// Mock the (async) tier-based model resolver. Returns the same shape the
// orchestrator's caller chain expects post 20260509 tier+display refactor.
vi.mock('@/shared/config/usecase-model-resolver', () => ({
  resolveModelForUseCase: vi.fn(async (uc: string, _ctx: unknown, tierOverride?: string) => {
    if (uc === 'illustration-discover-section-moment') {
      // 'allround' resolves to Kimi K2.5 on AWS Bedrock (EU model mix). Lite must
      // NOT force it (no BEDROCK_API_KEY in the Lite flow) — it uses the default.
      return tierOverride === 'allround' ? 'moonshotai.kimi-k2.5' : 'gemini-3.1-pro-preview';
    }
    return 'gemini-3-flash-preview';
  }),
}));

// model-availability-config + creditReservation — real, but with cached mock.
vi.mock('@/lib/services/jobs/creditReservation', () => ({
  calculateWorstCaseCredits: vi.fn(async () => 100),
}));

// Logger — quiet mode for tests.
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// ---------------------------------------------------------------------------
// Now import the system under test (after all mocks are in place).
// ---------------------------------------------------------------------------

import {
  executeIllustratedBookLitePipeline,
  type IllustratedBookLiteInput,
} from '@/lib/services/jobs/orchestrators/IllustratedBookLitePipelineOrchestrator';
import type { LLMCallResult, PipelineExecutionHelpers } from '@/lib/services/jobs/types';

// ---------------------------------------------------------------------------
// Spawn-helper simulator — runs the configured executeLLMCall +
// domainPersistence inline so the test can observe what each phase produces.
// ---------------------------------------------------------------------------

function buildHelpers(userId: string) {
  const llmCalls: Array<{ useCase: string; persisted: unknown; modelUsed?: string; reasoningPassed?: string }> = [];
  const exportCalls: Array<{ exportType: string; metadata: Record<string, unknown> | undefined }> = [];

  const helpers: PipelineExecutionHelpers = {
    spawnLLMJob: async (config, input) => {
      // Capture the model + reasoningEffort the UseCase will receive by
      // intercepting the execute mocks (they record their args via vi.fn).
      // We don't snoop directly here — the per-mock assertion does.
      const callResult = await config.executeLLMCall(input, 'fake-job-id', userId);
      const persisted = await config.domainPersistence(callResult as LLMCallResult<never>, input, userId, createdSupabaseClient as never);
      llmCalls.push({ useCase: config.useCase, persisted });
      return persisted;
    },
    spawnExportJob: async (config, worker) => {
      exportCalls.push({ exportType: config.exportType, metadata: config.initialMetadata as Record<string, unknown> | undefined });
      await worker('fake-export-id', userId);
      return { jobId: 'fake-export-id', finalMetadata: {}, status: 'COMPLETED' };
    },
    updatePhase: vi.fn(async () => {}),
  };

  return { helpers, llmCalls, exportCalls };
}

// ---------------------------------------------------------------------------
// Per-test setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  supabaseWrites.length = 0;
  bookData = { book: { language: 'de', plot: { description: 'A test premise' } } };
  createdSupabaseClient = createMockSupabase();

  // Default UseCase responses — return a tiny realistic shape.
  mockExtractCharactersUnified.mockResolvedValue({
    characters: [
      { name: 'Alice', appearance: 'Tall', gender: 'female' },
      { name: 'Bob', appearance: 'Short', gender: 'male' },
    ],
    model: 'gemini-3-flash-preview',
    inputTokens: 100,
    outputTokens: 50,
    costDollars: 0.001,
  });

  mockExtractCharacterPersonaPass2.mockResolvedValue({
    parsed: {
      characters: [
        { name: 'Alice', traits: ['curious'], description: 'A tall character' },
        { name: 'Bob', traits: ['brave'], description: 'A short character' },
      ],
    },
    model: 'gemini-3-flash-preview',
    inputTokens: 100,
    outputTokens: 50,
    costDollars: 0.001,
  });

  mockGenerateCharacterImagePrompt.mockResolvedValue({
    prompt: 'A character portrait',
    model: 'gemini-3-flash-preview',
    inputTokens: 50,
    outputTokens: 30,
    costDollars: 0.0005,
  });

  mockDiscoverSectionMoment.mockResolvedValue({
    moment: {
      title: 'Meeting in the forest',
      description: 'Alice meets Bob',
      visualElements: ['forest', 'meeting'],
      mood: 'curious',
      characterIds: ['Alice', 'Bob'],
      sceneLocation: { id: 'forest-1', name: 'Forest' },
    },
    model: 'gemini-3-flash-preview',
    inputTokens: 80,
    outputTokens: 40,
    costDollars: 0.0008,
  });

  mockGenerateMomentImagePrompt.mockResolvedValue({
    prompt: 'A scene of two characters in a forest',
    model: 'gemini-3-flash-preview',
    inputTokens: 60,
    outputTokens: 30,
    costDollars: 0.0006,
  });

  mockPersistVisualExtraction.mockImplementation(async (data: { characters: unknown[] }) => ({
    result: {
      characters: data.characters.map((c, i) => ({
        id: `slim-char-${i + 1}`,
        name: (c as { name: string }).name,
      })),
    },
    extracted: data.characters,
    entityIdByExtractedId: new Map(),
    worldId: 'world-1',
  }));

  mockEnsureBookHasWorld.mockResolvedValue({ worldId: 'world-1' });

  mockLoadBookCharacterDetails.mockResolvedValue([
    { entityId: 'entity-alice', worldId: 'world-1', name: 'Alice', appearance: 'Tall', description: 'A tall character', gender: 'female' },
    { entityId: 'entity-bob', worldId: 'world-1', name: 'Bob', appearance: 'Short', description: 'A short character', gender: 'male' },
  ]);

  mockProcessCharacterImageJob.mockResolvedValue(undefined);
  mockProcessSectionImageJob.mockResolvedValue(undefined);
});

// ---------------------------------------------------------------------------
// Test
// ---------------------------------------------------------------------------

describe('IllustratedBookLitePipelineOrchestrator — executePipeline', () => {
  const input: IllustratedBookLiteInput = { bookId: 'book-1', styleId: 'cozy-watercolor' };
  const userId = 'user-1';

  it('Pass 1 result_data uses `characters` field (NOT `extractedCharacters`) — required for Studio auto-resume', async () => {
    const { helpers, llmCalls } = buildHelpers(userId);

    await executeIllustratedBookLitePipeline('pipe-1', input, userId, helpers);

    const pass1 = llmCalls.find((c) => c.useCase === 'illustration-extract-characters');
    expect(pass1).toBeDefined();
    expect(pass1!.persisted).toHaveProperty('characters');
    expect(pass1!.persisted).not.toHaveProperty('extractedCharacters');
    expect(Array.isArray((pass1!.persisted as { characters: unknown[] }).characters)).toBe(true);
  });

  it('writes book_data.illustration.characters[] overlay (so Studio Advanced does not re-extract)', async () => {
    const { helpers } = buildHelpers(userId);

    await executeIllustratedBookLitePipeline('pipe-1', input, userId, helpers);

    // Find the cnt_books update that wrote the illustration block with characters.
    const overlayWrite = supabaseWrites.find(
      (w) =>
        w.table === 'cnt_books' &&
        !!(w.data as { book_data?: { illustration?: { characters?: unknown[] } } }).book_data?.illustration?.characters?.length,
    );
    expect(overlayWrite).toBeDefined();
    const characters = (overlayWrite!.data as { book_data: { illustration: { characters: unknown[] } } }).book_data.illustration.characters;
    expect(characters).toHaveLength(2);
  });

  it('does NOT force the allround/Bedrock tier on DiscoverSectionMoment (uses UseCase default)', async () => {
    // Regression guard: 'allround' resolves to Kimi K2.5 on AWS Bedrock since the
    // EU model mix (2026-05-29). Forcing it here broke the Lite flow with
    // "BEDROCK_API_KEY is required". Moment discovery must use the UseCase default
    // tier (Vertex) so the flow stays on a provider the Lite pipeline can reach.
    const { helpers } = buildHelpers(userId);

    await executeIllustratedBookLitePipeline('pipe-1', input, userId, helpers);

    expect(mockDiscoverSectionMoment).toHaveBeenCalled();
    const firstCallArgs = mockDiscoverSectionMoment.mock.calls[0]![0] as { model: string };
    expect(firstCallArgs.model).toBe('gemini-3.1-pro-preview');
    expect(firstCallArgs.model).not.toBe('moonshotai.kimi-k2.5');
  });

  it('passes reasoningEffort=none to char-prompt, moment, and moment-prompt UseCases (cost regression guard)', async () => {
    const { helpers } = buildHelpers(userId);

    await executeIllustratedBookLitePipeline('pipe-1', input, userId, helpers);

    expect(mockGenerateCharacterImagePrompt).toHaveBeenCalled();
    expect(mockDiscoverSectionMoment).toHaveBeenCalled();
    expect(mockGenerateMomentImagePrompt).toHaveBeenCalled();

    expect((mockGenerateCharacterImagePrompt.mock.calls[0]![0] as { reasoningEffort: string }).reasoningEffort).toBe('none');
    expect((mockDiscoverSectionMoment.mock.calls[0]![0] as { reasoningEffort: string }).reasoningEffort).toBe('none');
    expect((mockGenerateMomentImagePrompt.mock.calls[0]![0] as { reasoningEffort: string }).reasoningEffort).toBe('none');
  });

  it('persists planned counts (sections + characters) to result_summary for the mapper', async () => {
    const { helpers } = buildHelpers(userId);

    await executeIllustratedBookLitePipeline('pipe-1', input, userId, helpers);

    const summaryWrites = supabaseWrites.filter(
      (w) => w.table === 'sys_jobs_pipeline' && (w.data as { result_summary?: unknown }).result_summary,
    );
    expect(summaryWrites.length).toBeGreaterThanOrEqual(2);

    const lastSummary = (summaryWrites[summaryWrites.length - 1]!.data as { result_summary: { plannedSections: number; plannedCharacters: number } }).result_summary;
    expect(lastSummary.plannedSections).toBe(2);
    expect(lastSummary.plannedCharacters).toBe(2);
  });

  it('passes character references with storagePath to section-image worker (visual consistency)', async () => {
    const { helpers } = buildHelpers(userId);

    await executeIllustratedBookLitePipeline('pipe-1', input, userId, helpers);

    expect(mockProcessSectionImageJob).toHaveBeenCalled();
    const firstSectionCall = mockProcessSectionImageJob.mock.calls[0]!;
    const params = firstSectionCall[2] as { characterReferences: Array<{ id: string; name: string; storagePath: string }> };
    expect(params.characterReferences.length).toBeGreaterThan(0);
    for (const ref of params.characterReferences) {
      expect(ref.storagePath).toBeTruthy();
      expect(ref.name).toBeTruthy();
    }
  });
});
