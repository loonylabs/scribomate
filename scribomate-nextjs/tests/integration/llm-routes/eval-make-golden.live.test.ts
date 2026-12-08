/**
 * Golden input generator for the eval harness (opt-in via EVAL_LLM=true).
 *
 * Produces ONE frozen brainstorm transcript + concept per segment via the
 * REAL use cases with Gemini 3.0 Flash (native Vertex → no Requesty/Azure 500).
 * Writes eval/golden/<segment>.json = { brainstormTranscript, concept, characters }.
 * These golden inputs are then the FIXED starting point for the concept/section comparison
 * of all candidates (fair comparison = same input).
 *
 * Run (Google creds needed — native Vertex):
 *   EVAL_LLM=true GOOGLE_CLOUD_PROJECT=<your-gcp-project> \
 *   GOOGLE_APPLICATION_CREDENTIALS=./vertex-ai-service-account.json \
 *   GOLDEN_SEGMENTS=kids-young \
 *   npx vitest run --config vitest.integration-llm.config.ts \
 *     tests/integration/llm-routes/eval-make-golden.live.test.ts
 *
 * GOLDEN_SEGMENTS (CSV) limits the segments; empty = all.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { promises as fs } from 'fs';
import path from 'path';

// Local Docker DB — set ONLY in beforeAll (not at module level → otherwise suite pollution).
const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

import { adaptiveIdeationUseCase } from '@/usecases/ai-usecases/whiteboard/adaptive-ideation.usecase';
import { generateWhiteboardStoryConceptUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-concept.usecase';
import { BookType } from '@/shared/config/book-types.config';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';
import { SEGMENTS } from '../../../eval/config';

const GOLDEN_MODEL = 'gemini-3-flash-preview'; // Gemini 3.0 Flash, native Vertex
const RUN = process.env.EVAL_LLM === 'true';
const only = (process.env.GOLDEN_SEGMENTS || '').split(',').map((s) => s.trim()).filter(Boolean);
const targets = only.length ? SEGMENTS.filter((s) => only.includes(s.id)) : SEGMENTS;

async function loadSeed(segId: string): Promise<{ prompt: string; theme: string }> {
  const file = path.join(process.cwd(), 'eval', 'seeds', `${segId}.json`);
  const data = JSON.parse(await fs.readFile(file, 'utf8')) as { seeds: { prompt: string; theme: string }[] };
  return data.seeds[0];
}

describe.skipIf(!RUN)('Golden-Input-Generator (Gemini 3.0 Flash, nativ Vertex)', () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = LOCAL_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = LOCAL_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = LOCAL_KEY;
  });
  for (const seg of targets) {
    it(`erzeugt golden/${seg.id}.json`, async () => {
      const seed = await loadSeed(seg.id);

      // 1) Brainstorm loop (3 turns, one model plays both roles)
      const history: ConversationMessage[] = [];
      let userMessage = seed.prompt;
      for (let t = 0; t < 3; t++) {
        const res = await adaptiveIdeationUseCase.execute({
          userMessage,
          context: { collectedIdeas: [], currentFocus: seed.theme, exploredTopics: [] },
          conversationHistory: history,
          model: GOLDEN_MODEL,
          bookLanguage: 'de',
          bookType: seg.bookType as BookType,
          targetAgeGroup: seg.ageTarget,
          mode: 'light',
        });
        const ts = new Date().toISOString();
        history.push({ role: 'user', content: userMessage, timestamp: ts });
        history.push({ role: 'assistant', content: res.generatedContent ?? '', timestamp: ts });
        userMessage = 'Spinn die Idee weiter — bring eine neue Wendung, Figur oder einen Konflikt ein.';
      }

      // 2) Concept from the transcript
      const conceptRes = await generateWhiteboardStoryConceptUseCase.execute({
        prompt: { conversationHistory: history, sectionCount: 4, bookType: seg.bookType, targetAgeGroup: seg.ageTarget },
        bookLanguage: 'de',
        model: GOLDEN_MODEL,
      });
      expect(conceptRes.concept, `Concept für ${seg.id} leer`).toBeTruthy();

      // 3) Write the golden file. characters: [] (v1 — the section use case already has
      //    character info in the concept; voice details optional). Enrich later if needed.
      const golden = { brainstormTranscript: history, concept: conceptRes.concept, characters: [] };
      const out = path.join(process.cwd(), 'eval', 'golden', `${seg.id}.json`);
      await fs.mkdir(path.dirname(out), { recursive: true });
      await fs.writeFile(out, JSON.stringify(golden, null, 2), 'utf8');
      console.log(`✅ golden/${seg.id}.json: Concept "${conceptRes.concept.title}", ${history.length} Transcript-Messages`);
    }, 180_000);
  }
});
