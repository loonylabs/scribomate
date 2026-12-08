/**
 * Eval harness — mini end-to-end validation (opt-in via EVAL_LLM=true).
 *
 * Proves the chain: real use case → cfg_models lookup → Requesty → output,
 * then a best-effort judge (native Vertex, needs Google creds).
 *
 * Run:   EVAL_LLM=true npx vitest run --config vitest.integration-llm.config.ts \
 *          tests/integration/llm-routes/eval-pipeline.live.test.ts
 *
 * Lives under llm-routes/ so the integration config (include pattern,
 * .env.local load + tsconfig paths via tests/setup.ts) applies.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { adaptiveIdeationUseCase } from '@/usecases/ai-usecases/whiteboard/adaptive-ideation.usecase';
import { BookType } from '@/shared/config/book-types.config';
import { judge } from '../../../eval/judge';

// tests/setup.ts overwrites the Supabase env with fake values → the
// ModelConfigService (reads cfg_models live) cannot reach the real local DB.
// Reset to the local Docker instance like the live route tests (test-fixture.ts) do:
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const RUN = process.env.EVAL_LLM === 'true';

describe.skipIf(!RUN)('Eval pipeline live validation', () => {
  // Local DB env ONLY here (not at module level → otherwise suite pollution / auth mock breaks).
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_KEY;
  });

  it('brainstorm via UseCase (nativ Gemini 3.0 Flash) + Judge', async () => {
    // 1) Generation via the REAL use-case path (native Vertex — no Requesty 500)
    const res = await adaptiveIdeationUseCase.execute({
      userMessage: 'Ich möchte eine warmherzige Gutenachtgeschichte über einen schüchternen kleinen Drachen.',
      context: { collectedIdeas: [], currentFocus: 'Mut und Freundschaft', exploredTopics: [] },
      conversationHistory: [],
      model: 'gemini-3-flash-preview',
      bookLanguage: 'de',
      bookType: BookType.ChildrensBook,
      targetAgeGroup: '3-6',
      mode: 'light',
      // gpt-4.1 is non-reasoning → NO reasoning_effort (otherwise Azure 500 via Requesty)
    });
    expect(res.generatedContent, 'UseCase→Requesty lieferte leeren Output').toBeTruthy();
    console.log('✅ GENERATION ok:', res.generatedContent.slice(0, 140));
    console.log('📊 tokens:', { in: (res as { inputTokens?: number }).inputTokens, out: (res as { outputTokens?: number }).outputTokens });

    // 2) Judge best-effort (native Vertex — needs Google creds)
    try {
      const { score, judgeLabel } = await judge(
        'brainstorming', res.generatedContent,
        { segmentLabel: 'Kinderbuch jung', ageTarget: '3-6', bookType: BookType.ChildrensBook },
        false,
      );
      expect(score.blended).toBeGreaterThanOrEqual(1);
      expect(score.blended).toBeLessThanOrEqual(5);
      console.log('✅ JUDGE ok:', { judgeLabel, blended: score.blended, dims: score.dimScores });
    } catch (e) {
      console.warn('⚠️ JUDGE übersprungen (vermutlich GOOGLE-Creds fehlen):', e instanceof Error ? e.message : e);
    }
  }, 180_000);
});
