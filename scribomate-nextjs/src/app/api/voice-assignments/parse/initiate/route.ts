/**
 * POST /api/voice-assignments/parse/initiate
 *
 * Multi-Voice — Dialog parser entry point (ElevenLabs v3 path).
 *
 * Pre-validation gates (synchronous, no job created):
 *   - 404 Section not found
 *   - 403 Forbidden (user mismatch)
 *   - 400 Section has no content
 *   - 409 CASTING_REQUIRED — book has no cast roster yet
 *
 * Worker:
 *   - executeLLMCall: re-loads section + roster + prior speakers, runs the
 *     dialog parser (speaker attribution + ElevenLabs v3 audio-tag enhancement).
 *     UNKNOWN_SPEAKERS bubbles through job-failed with a prefixed error_message
 *     so the client can detect the code.
 *   - domainPersistence: offset-matches each verbatim turn `text` back into the
 *     section, carries the enriched `ttsText` + `suggestedTags`, normalises via
 *     rangesToAssignments, persists to cnt_book_sections.voice_assignments.
 *
 * No per-segment style-prompt expansion — ElevenLabs has no style prompt;
 * expressiveness lives in the inline audio tags the parser embeds in `ttsText`.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { parseDialogRequestSchema } from '@/lib/api/schemas/voice.schema';
import {
  parseDialogUseCase,
  ParseDialogError,
  type KnownCharacterHint,
} from '@/usecases/ai-usecases/voice/dialog-parser.usecase';
import { resolveSpeakerVoices } from '@/lib/voice/cascadeResolver';
import { rangesToAssignments, findTurnOffsets, ensureNarratorSpeaker } from '@/lib/voice/ranges';
import { computeContentHash } from '@/lib/voice-assignment/voiceAssignment.hash';
import { type UseCase } from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';
import type {
  VoiceAssignmentSpeaker,
  VoiceRange,
  BookVoiceConfig,
  VoiceAssignmentsV2,
} from '@/lib/voice/types';
import type { Json } from '@/lib/supabase/database.types';
import type { z } from 'zod';

const USE_CASE: UseCase = 'parse-dialog';
const LOG_CTX = 'voice-assignments/parse/initiate';

/** Prefix used in error_message when the parser detects unknown speakers. */
const UNKNOWN_SPEAKERS_PREFIX = 'UNKNOWN_SPEAKERS:';

type Input = z.infer<typeof parseDialogRequestSchema>;

interface SectionRow {
  id: string;
  book_id: string;
  section_order: number;
  selected_draft: { content?: string } | null;
  cnt_books: {
    id: string;
    user_id: string;
    world_id: string | null;
    series_id: string | null;
    book_data: { book?: { language?: Locale } } | null;
    voice_config: BookVoiceConfig | null;
  };
}

async function loadSection(
  serviceClient: Awaited<ReturnType<typeof import('@/lib/services/jobs/serviceClient').createJobServiceClient>>,
  sectionId: string,
): Promise<SectionRow | null> {
  const { data, error } = await serviceClient
    .from('cnt_book_sections')
    .select('id, book_id, section_order, selected_draft, cnt_books!inner(id, user_id, world_id, series_id, book_data, voice_config)')
    .eq('id', sectionId)
    .single();
  if (error || !data) return null;
  return data as unknown as SectionRow;
}

interface Result {
  assignments: VoiceAssignmentsV2;
}

export const POST = createLLMJobRoute<Input, Result>({
  useCase: USE_CASE,
  module: 'Export Studio',
  action: 'Dialog Parse',
  endpoint: '/api/voice-assignments/parse/initiate',
  requestSchema: parseDialogRequestSchema,

  // Synchronous gates — no credits reserved if any of these triggers.
  preValidate: async (input, userId, serviceClient) => {
    const section = await loadSection(serviceClient, input.sectionId);
    if (!section) {
      return { kind: 'short-circuit', status: 404, body: { error: 'Section not found' } };
    }
    if (section.cnt_books.user_id !== userId) {
      return { kind: 'short-circuit', status: 403, body: { error: 'Forbidden' } };
    }

    const sectionText = section.selected_draft?.content;
    if (!sectionText || sectionText.trim().length === 0) {
      return {
        kind: 'short-circuit',
        status: 400,
        body: { error: 'Section has no content to parse. Select a draft first.' },
      };
    }

    const allowedSpeakers = section.cnt_books.voice_config?.adhocSpeakers ?? [];
    if (allowedSpeakers.length === 0) {
      logger.info('[parse-dialog] rejected: no casting on book yet', {
        context: LOG_CTX,
        metadata: { sectionId: input.sectionId, bookId: section.book_id, userId },
      });
      return {
        kind: 'short-circuit',
        status: 409,
        body: {
          error: 'Characters must be cast before parsing dialog. Run Cast Characters first.',
          code: 'CASTING_REQUIRED',
        },
      };
    }

    return { kind: 'ok' };
  },

  executeLLMCall: async (input, _jobId, _userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const section = await loadSection(serviceClient, input.sectionId);
    if (!section) throw new Error('Section not found');

    const sectionText = section.selected_draft!.content!;
    const locale: Locale = section.cnt_books.book_data?.book?.language === 'en' ? 'en' : 'de';

    // Protagonist marker for first-person narration attribution. Derived LIVE
    // from the canonical entity data (cnt_entities.data.isProtagonist) so it
    // works for books cast before this flag existed — no re-cast required. The
    // persisted adhocSpeakers.isProtagonist is OR'd in as a fallback.
    const { loadBookCharacterDetails } = await import('@/lib/voice/characterDetailsLoader');
    const charDetails = await loadBookCharacterDetails(section.book_id, serviceClient);
    const protagonistNames = new Set<string>(
      charDetails
        .filter((c) => c.isProtagonist === true)
        .map((c) => c.name.trim().toLowerCase()),
    );

    // Strict roster from casting — names + aliases only (no voice phrase: the
    // parser no longer expands tonal tokens; it embeds inline audio tags).
    const allowedSpeakers: KnownCharacterHint[] = (section.cnt_books.voice_config?.adhocSpeakers ?? []).map(
      (s) => ({
        name: s.name,
        aliases: s.aliases,
        isProtagonist: s.isProtagonist === true || protagonistNames.has(s.name.trim().toLowerCase()),
      }),
    );

    // Legacy hint (entity names) — kept only as soft context for attribution.
    const { data: bookEntities } = await serviceClient
      .from('cnt_book_entities')
      .select('cnt_entities!inner(id, name, entity_type)')
      .eq('book_id', section.book_id);
    type BookEntityRow = { cnt_entities: { id: string; name: string; entity_type: string } };
    const knownCharacters = ((bookEntities as unknown as BookEntityRow[] | null) ?? [])
      .filter((e) => e.cnt_entities.entity_type === 'character')
      .map((e) => ({ name: e.cnt_entities.name }));

    // Prior speakers across other sections of the same book (soft reuse hint).
    const { data: priorSections } = await serviceClient
      .from('cnt_book_sections')
      .select('voice_assignments')
      .eq('book_id', section.book_id)
      .neq('id', input.sectionId);
    type SectionSpeakersRow = { voice_assignments: { speakers?: Array<{ speaker: string }> } | null };
    const priorSpeakerSet = new Set<string>();
    for (const s of (priorSections as unknown as SectionSpeakersRow[] | null) ?? []) {
      const speakers = s.voice_assignments?.speakers;
      if (Array.isArray(speakers)) {
        for (const sp of speakers) priorSpeakerSet.add(sp.speaker);
      }
    }
    const priorSpeakers = Array.from(priorSpeakerSet);

    const model = input.model || (await resolveModelForUseCase(USE_CASE, undefined));
    const temperature = await resolveTemperature(serviceClient, model, undefined);

    let llmResult;
    try {
      llmResult = await parseDialogUseCase.execute({
        prompt: '',
        promptInput: {
          sectionText,
          knownCharacters,
          priorSpeakers,
          allowedSpeakers,
        },
        model,
        temperature,
        bookLanguage: locale,
      });
    } catch (err) {
      // Strict-mode: LLM emitted speakers not in the roster. Surface as a
      // job-failed with a code-prefixed message so the UI can detect it.
      if (err instanceof ParseDialogError && err.code === 'UNKNOWN_SPEAKERS') {
        throw new Error(`${UNKNOWN_SPEAKERS_PREFIX} ${JSON.stringify({ unknown: err.unknown })}`);
      }
      throw err;
    }

    const rAny = llmResult as typeof llmResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        assignments: {
          // Sentinel — replaced in domainPersistence after offset matching.
          version: 2 as const,
          contentHash: '',
          updatedAt: new Date().toISOString(),
          speakers: [],
          segments: [],
          // Stash the LLM result + section text for domainPersistence.
          __parsed: llmResult.parsed,
          __sectionText: sectionText,
          __sectionId: input.sectionId,
          __bookId: section.book_id,
          __worldId: section.cnt_books.world_id,
          __seriesId: section.cnt_books.series_id,
          __locale: locale,
        } as unknown as VoiceAssignmentsV2,
      },
      model: llmResult.model,
      provider: rAny.provider ?? 'unknown',
      inputTokens: llmResult.inputTokens ?? 0,
      outputTokens: llmResult.outputTokens ?? 0,
      reasoningTokens: rAny.reasoningTokens,
      cacheReadTokens: rAny.cacheReadTokens,
      costDollars: rAny.costDollars ?? 0,
    };
  },

  domainPersistence: async (result, input, _userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();

    const stashed = result.data.assignments as unknown as {
      __parsed: {
        speakers: { speaker: string }[];
        segments: {
          turns: { speaker: string; text: string; ttsText?: string; suggestedTags?: string[] }[];
        }[];
      };
      __sectionText: string;
      __sectionId: string;
      __bookId: string;
      __worldId: string | null;
      __seriesId: string | null;
      __locale: Locale;
    };
    const parsed = stashed.__parsed;
    const sectionText = stashed.__sectionText;

    const cascadeCtx = {
      bookId: stashed.__bookId,
      worldId: stashed.__worldId,
      seriesId: stashed.__seriesId,
    };
    const speakerNames = parsed.speakers.map((s) => s.speaker);
    const resolved = await resolveSpeakerVoices(speakerNames, cascadeCtx, serviceClient);

    const speakersV2: VoiceAssignmentSpeaker[] = resolved.map((r) => ({
      speaker: r.speaker,
      voice: r.resolved.voice,
      source: r.resolved.source,
    }));

    // Offset-match every verbatim turn `text` back into the section text and
    // carry the parser's enriched `ttsText` + `suggestedTags`. ElevenLabs has no
    // per-segment style — there is nothing to expand here.
    let matchCursor = 0;
    let matchedCount = 0;
    let totalTurns = 0;
    let droppedWhitespaceTurns = 0;
    const ranges: VoiceRange[] = [];

    for (const seg of parsed.segments) {
      for (const t of seg.turns) {
        totalTurns += 1;
        if (t.text.trim().length === 0) {
          droppedWhitespaceTurns += 1;
          continue;
        }
        // Whitespace-tolerant match: the LLM often collapses "\n\n" → " " when
        // it merges multi-paragraph same-speaker prose into one turn, which
        // breaks a strict indexOf and would drop a large span (→ big
        // "unassigned" gap in the editor). findTurnOffsets falls back to a
        // whitespace-flexible search and returns the real section offsets.
        const match = findTurnOffsets(sectionText, t.text, matchCursor);
        if (!match) {
          logger.warn('[parse-dialog] turn text not found in section — dropping', {
            context: LOG_CTX,
            metadata: { sectionId: input.sectionId, textPreview: t.text.slice(0, 40) },
          });
          continue;
        }
        matchedCount += 1;
        matchCursor = match.end;
        ranges.push({
          id: crypto.randomUUID(),
          startOffset: match.start,
          endOffset: match.end,
          speaker: t.speaker,
          tags: t.suggestedTags && t.suggestedTags.length > 0 ? (t.suggestedTags as never) : undefined,
          ttsText: t.ttsText && t.ttsText.trim().length > 0 ? t.ttsText.trim() : undefined,
        });
      }
    }

    if (droppedWhitespaceTurns > 0 || matchedCount < totalTurns - droppedWhitespaceTurns) {
      logger.info('[parse-dialog] match summary', {
        context: LOG_CTX,
        metadata: {
          sectionId: input.sectionId,
          totalTurns,
          matched: matchedCount,
          droppedWhitespaceTurns,
        },
      });
    }

    const assignments0 = rangesToAssignments({
      ranges,
      text: sectionText,
      speakers: speakersV2,
      // No section-level style prompt in the ElevenLabs path.
      sectionStylePrompt: '',
      contentHash: computeContentHash(sectionText),
    });

    // Add the implicit Narrator to speakers[] only when the materialized segments
    // actually use it (prose gap-fill / narration). Otherwise preflight rejects
    // the Narrator turn as UNKNOWN_SPEAKER; adding it unconditionally surfaces a
    // phantom unused 3rd speaker in dialog-only / first-person sections. The
    // resolver runs lazily — only when the Narrator is used.
    const assignments = await ensureNarratorSpeaker(assignments0, async () => {
      const [narrator] = await resolveSpeakerVoices(['Narrator'], cascadeCtx, serviceClient);
      return { voice: narrator.resolved.voice, source: narrator.resolved.source };
    });

    const assignmentsJson = JSON.parse(JSON.stringify(assignments));
    const { error: updateErr } = await serviceClient
      .from('cnt_book_sections')
      .update({ voice_assignments: assignmentsJson as Json })
      .eq('id', input.sectionId);

    if (updateErr) {
      logger.error('[parse-dialog] failed to persist assignments', {
        context: LOG_CTX,
        metadata: { sectionId: input.sectionId, error: updateErr.message },
      });
      throw new Error(`Failed to save voice assignments: ${updateErr.message}`);
    }

    return { assignments };
  },
});
