/**
 * POST /api/whiteboard/analyze-story/initiate (R42 / lj07)
 *
 * R42 migration of `analyze-story`. Worker loads session + book + characters,
 * runs the LLM, and persists the StoryIntelligenceData into
 * sess_whiteboard.session_data.storyIntelligence.
 */

import { z } from 'zod';
import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { aiBaseRequestSchema } from '@/lib/api/schemas/ai.schema';
import { analyzeStoryIntelligenceUseCase } from '@/usecases/ai-usecases/whiteboard/analyze-story-intelligence.usecase';
import { loadBookCharacterDetails, type CharacterDetail } from '@/lib/voice/characterDetailsLoader';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import type { Json } from '@/lib/supabase/database.types';
import type { StoryIntelligenceData, StoryIntelligenceStage } from '@/shared/types/whiteboard.types';

const analyzeStorySchema = aiBaseRequestSchema.partial({ model: true }).extend({
  sessionId: z.string().min(1),
});

type Input = z.infer<typeof analyzeStorySchema>;
type Result = { intelligence: StoryIntelligenceData };

interface SessionRow {
  session_data: Record<string, unknown> | null;
  book_id: string | null;
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: 'whiteboard-story-intelligence',
  module: 'Whiteboard',
  action: 'Story Intelligence Analyze',
  endpoint: '/api/whiteboard/analyze-story/initiate',
  requestSchema: analyzeStorySchema,

  executeLLMCall: async (input, _jobId, userId) => {
    const serviceClient = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();

    const { data: session } = await (serviceClient
      .from('sess_whiteboard')
      .select('session_data, book_id')
      .eq('session_id', input.sessionId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{ data: SessionRow | null; error: unknown }>);

    if (!session) {
      throw new Error('Session not found');
    }

    const sd = session.session_data || {};
    const conversationHistory =
      (sd.conversationHistory as Array<{ role: string; content: string; timestamp: string }>) || [];

    if (conversationHistory.length < 2) {
      throw new Error('Not enough conversation to analyze');
    }

    let storyConfig: Record<string, unknown> | undefined;
    let storySections: Array<{ name: string; selectedDraft?: { content?: string } | null }> = [];
    if (session.book_id) {
      const { data: book } = await serviceClient
        .from('cnt_books')
        .select('book_data')
        .eq('id', session.book_id)
        .single();
      const bookData = (book?.book_data as Record<string, unknown> | null) || {};
      const bookBlock = (bookData.book as Record<string, unknown> | undefined) || {};
      storyConfig = bookBlock.whiteboardStoryConfig as Record<string, unknown> | undefined;
      if (storyConfig) {
        const { data: sectionRows } = await serviceClient
          .from('cnt_book_sections')
          .select('name, selected_draft, section_order')
          .eq('book_id', session.book_id)
          .order('section_order', { ascending: true });
        storySections = (sectionRows || []).map((r) => ({
          name: r.name as string,
          selectedDraft: r.selected_draft as { content?: string } | null,
        }));
      }
    }

    let entityCharacters: CharacterDetail[] = [];
    if (session.book_id) {
      try {
        entityCharacters = await loadBookCharacterDetails(session.book_id, serviceClient);
      } catch (err) {
        logger.warn('[analyze-story/initiate] loadBookCharacterDetails failed', {
          context: 'analyze-story/initiate',
          error: err instanceof Error ? err.message : String(err),
          metadata: { bookId: session.book_id },
        });
      }
    }

    const evaluatedAtStage = detectStage(sd, storyConfig, storySections.length);
    const concept = extractConcept(storyConfig, entityCharacters);
    const sectionSummaries = extractSectionSummaries(storySections);

    const bookLanguage: Locale = input.bookLanguage || ((sd.bookLanguage as Locale) || 'de');
    const model = input.model || (await resolveModelForUseCase('whiteboard-story-intelligence', undefined));

    const aiResult = await analyzeStoryIntelligenceUseCase.execute({
      input: {
        conversationHistory: conversationHistory as Array<{
          role: 'user' | 'assistant';
          content: string;
          timestamp: string;
        }>,
        concept,
        sectionSummaries,
        evaluatedAtStage,
      },
      bookLanguage,
      model,
      prompt: 'analyze-story-intelligence',
    });

    const intelligenceBase = aiResult.intelligence as Omit<
      StoryIntelligenceData,
      'generatedAt' | 'evaluatedAtStage'
    >;
    const intelligenceData: StoryIntelligenceData = {
      genre: intelligenceBase.genre,
      ageGroup: intelligenceBase.ageGroup,
      overallRating: intelligenceBase.overallRating,
      dimensions: intelligenceBase.dimensions,
      critique: intelligenceBase.critique ?? '',
      improvementSuggestion: intelligenceBase.improvementSuggestion ?? '',
      generatedAt: new Date().toISOString(),
      evaluatedAtStage,
    };

    const r = aiResult as typeof aiResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: { intelligence: intelligenceData },
      model: aiResult.model,
      provider: r.provider ?? 'unknown',
      inputTokens: aiResult.inputTokens ?? 0,
      outputTokens: aiResult.outputTokens ?? 0,
      reasoningTokens: r.reasoningTokens,
      cacheReadTokens: r.cacheReadTokens,
      costDollars: r.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, userId, supabase) => {
    const { data: session } = await (supabase
      .from('sess_whiteboard')
      .select('session_data')
      .eq('session_id', input.sessionId)
      .eq('user_id', userId)
      .single() as unknown as Promise<{ data: { session_data: Record<string, unknown> | null } | null; error: unknown }>);
    const sd = session?.session_data || {};
    const updatedSessionData = { ...sd, storyIntelligence: result.data.intelligence };
    await supabase
      .from('sess_whiteboard')
      .update({ session_data: updatedSessionData as unknown as Json })
      .eq('session_id', input.sessionId)
      .eq('user_id', userId);
    return result.data;
  },
});

function detectStage(
  sd: Record<string, unknown>,
  storyConfig: Record<string, unknown> | undefined,
  writtenSectionCount: number,
): StoryIntelligenceStage {
  if (storyConfig && writtenSectionCount > 0) return 'full-story';
  if (storyConfig?.concept) return 'concept';
  const extractedPrompts = sd.extractedPrompts as Record<string, unknown> | undefined;
  if (extractedPrompts && Object.values(extractedPrompts).some((v) => v !== undefined && v !== null && v !== '')) {
    return 'concept';
  }
  return 'brainstorming';
}

function extractConcept(
  storyConfig: Record<string, unknown> | undefined,
  entityCharacters: CharacterDetail[] = [],
): string | undefined {
  const concept = storyConfig?.concept as Record<string, unknown> | undefined;
  if (!concept && entityCharacters.length === 0) return undefined;

  const parts: string[] = [];
  if (concept?.title) parts.push(`Titel: ${concept.title}`);
  if (concept?.premise) parts.push(`Prämisse: ${concept.premise}`);
  if (concept?.tone) parts.push(`Ton: ${concept.tone}`);

  if (entityCharacters.length > 0) {
    const protagonist = entityCharacters.find((c) => c.isProtagonist) ?? entityCharacters[0];
    if (protagonist) {
      const traits = protagonist.traits && protagonist.traits.length > 0
        ? ` (${protagonist.traits.join(', ')})`
        : '';
      parts.push(`Hauptfigur: ${protagonist.name}${traits} — ${protagonist.description ?? ''}`);
    }
    const supporting = entityCharacters.filter((c) => c !== protagonist);
    if (supporting.length > 0) {
      const names = supporting
        .map((c) => `${c.name}${c.role ? ` (${c.role})` : ''}`)
        .join(', ');
      parts.push(`Nebenfiguren: ${names}`);
    }
  } else {
    const mainChar = concept?.mainCharacter as Record<string, unknown> | undefined;
    if (mainChar?.name) {
      const traits = Array.isArray(mainChar.traits) ? ` (${(mainChar.traits as string[]).join(', ')})` : '';
      parts.push(`Hauptfigur: ${mainChar.name}${traits} — ${mainChar.description || ''}`);
    }
    const supportingChars = concept?.supportingCharacters as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(supportingChars) && supportingChars.length > 0) {
      const names = supportingChars.map((c) => `${c.name} (${c.role})`).join(', ');
      parts.push(`Nebenfiguren: ${names}`);
    }
  }

  const setting = concept?.setting as Record<string, unknown> | undefined;
  if (setting?.name) {
    parts.push(
      `Setting: ${setting.name} — ${setting.description || ''}${setting.atmosphere ? ` | Atmosphäre: ${setting.atmosphere}` : ''}`,
    );
  }

  const sectionOutlines = concept?.sections as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(sectionOutlines) && sectionOutlines.length > 0) {
    parts.push('Abschnitts-Outlines:');
    sectionOutlines.forEach((s) => {
      parts.push(`  ${((s.index as number) ?? 0) + 1}. ${s.title}: ${s.outline}`);
    });
  }

  return parts.length > 0 ? parts.join('\n') : undefined;
}

function extractSectionSummaries(
  sections: Array<{ name: string; selectedDraft?: { content?: string } | null }>,
): string[] {
  if (!sections || sections.length === 0) return [];
  return sections
    .slice(0, 5)
    .map((s) => {
      const content = String(s.selectedDraft?.content || '');
      const truncated = content.length > 600 ? `${content.substring(0, 600)}…` : content;
      return String(s.name || '') + (truncated ? ` — ${truncated}` : '');
    })
    .filter(Boolean);
}
