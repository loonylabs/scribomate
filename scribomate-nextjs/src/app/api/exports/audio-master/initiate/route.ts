/**
 * POST /api/exports/audio-master/initiate
 *
 * Initiates an audio mastering job for a single section translation's TTS audio.
 *
 * Flow:
 * 1. Validate request + verify ttsAudio.storagePath exists for the locale
 * 2. Check quota (flat 1000 credits per job — analogous to PDF)
 * 3. Create PENDING job with audio-master metadata
 * 4. Spawn worker (non-blocking) that:
 *    - Downloads original from GDrive via `downloadFromStorageRef`
 *    - Runs `masterAudio()` from the audio-mastering service
 *    - Uploads mastered MP3 next to the original (filename `+= _mastered`)
 *    - **Atomic concurrency check**: re-reads `translations` and aborts if
 *      `storagePath` changed during mastering (parallel TTS-Re-Gen) — orphaned
 *      mastered file is deleted, job marked ERROR
 *    - Read-merge-write update on `cnt_book_sections.translations[locale].ttsAudio`
 *      adding `masteredStoragePath` / `masteringVersion` / `masteredAt`
 *    - Deducts credits
 *
 * Cleanup: mastered files follow the same GDS01 ownership model as originals —
 * they live in the user's GDrive and are NOT deleted on Section/Book/User
 * delete. The mastered job record itself is removed via FK CASCADE.
 *
 * @since AM02 (Audio Mastering Job Integration)
 */

import { NextRequest } from 'next/server';
import {
  ExportJobOrchestrator,
  type ExportConfig,
  type ValidationResult,
} from '@/lib/services/exports/ExportJobOrchestrator';
import {
  audioMasterInitiateRequestSchema,
  type AudioMasterInitiateRequest,
} from '@/lib/api/schemas/audio-master.schemas';
import {
  MASTERING_VERSION,
  defaultProfileForSource,
  type MasteringProfile,
} from '@/lib/services/audio-mastering';
import { createAudioMasterMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import type {
  SectionTranslation,
  SectionTranslationTTS,
  SectionTranslations,
} from '@/shared/types/translation.types';
// Worker + filename helpers live in a sibling file because Next.js 16
// rejects non-handler exports from route.ts files.
import {
  processAudioMasterJob,
  type AudioMasterContext,
} from './processAudioMasterJob';

// 5 minutes — matches section-audio. Mastering itself is fast (~10–30s for a
// 5-minute section); headroom covers GDrive download + upload latency.
export const maxDuration = 300;

// ─────────────────────────────────────────────────────────────────────────
// Orchestrator config
// ─────────────────────────────────────────────────────────────────────────

const audioMasterConfig: ExportConfig<AudioMasterInitiateRequest, AudioMasterContext> = {
  exportType: 'audio-master',
  requestSchema: audioMasterInitiateRequestSchema,
  logPrefix: 'Audio Mastering',

  // AM04: mastering is FREE. Auto-mastering after TTS is the default path
  // (kicks in inside the section-audio worker as a post-processing step);
  // this endpoint stays as a manual fallback / re-master trigger and stays
  // free as well. estimateCost returns 0 → orchestrator skips quota gate.
  estimateCost: () => 0,

  // Fetch section + ttsAudio[locale]; resolve profile.
  fetchContext: async (params, userId, supabase) => {
    const { data: section, error: secErr } = await supabase
      .from('cnt_book_sections')
      .select('id, name, translations')
      .eq('id', params.sectionId)
      .eq('book_id', params.bookId)
      .single();

    if (secErr || !section) {
      throw new Error('Section not found');
    }

    const { data: book } = await supabase
      .from('cnt_books')
      .select('id, title')
      .eq('id', params.bookId)
      .eq('user_id', userId)
      .single();

    const translations = (section.translations as unknown as SectionTranslations) ?? {};
    const localeEntry: SectionTranslation | undefined = translations[params.locale];
    const ttsAudio = localeEntry?.ttsAudio ?? null;

    if (!ttsAudio?.storagePath) {
      // Caught by preValidation below — keep the throw shape consistent.
      // We do not throw here because preValidation surfaces a 400 with details.
      // Instead, return a context with an empty ttsAudio sentinel.
      return {
        book: book as { id: string; title: string },
        section: section as { id: string; name: string },
        ttsAudio: { storagePath: '', audioDurationMs: 0, ttsModel: '', generatedAt: '' },
        profile: 'tts-narration' as MasteringProfile,
      };
    }

    const profile: MasteringProfile = params.profile ?? defaultProfileForSource(ttsAudio.source);

    return {
      book: book as { id: string; title: string },
      section: section as { id: string; name: string },
      ttsAudio,
      profile,
    };
  },

  // Block job creation if the section has no original audio for this locale.
  preValidation: async (params, _userId, _supabase, context): Promise<ValidationResult> => {
    if (!context.ttsAudio.storagePath) {
      return {
        valid: false,
        error: `No original audio to master for section/locale '${params.locale}'`,
        details: { sectionId: params.sectionId, locale: params.locale },
      };
    }
    return { valid: true };
  },

  jobPayload: (_userId, params) => ({
    book_id: params.bookId,
    section_id: params.sectionId,
  }),

  // Persist initial mastering metadata so the duplicate-detection JSONB
  // filter can target { audioMaster: { locale } }.
  initialMetadata: (params) =>
    createAudioMasterMetadata({
      profile: params.profile ?? 'tts-narration',
      locale: params.locale,
      masteringVersion: MASTERING_VERSION,
      sourceStoragePath: '', // Filled in by the worker once the section is re-read
    }),

  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
  }),

  // Allow concurrent jobs for different locales of the same section.
  duplicateMetadataContains: (_userId, params) => ({
    audioMaster: { locale: params.locale },
  }),

  processJob: async (jobId, userId, params, context) => {
    await processAudioMasterJob(jobId, userId, params, context);
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING',
    sectionId: params.sectionId,
    sectionName: context.section.name,
    locale: params.locale,
    profile: context.profile,
    // AM04: `creditsRequired` removed — mastering is free. Toast logic in
    // Toast.tsx checks `creditsRequired !== undefined` and would otherwise
    // show "Credits required: 0" which is semantically wrong.
    estimatedWaitMs: 30000,
    message: 'Audio mastering job created. You will be notified when ready.',
  }),
};

const orchestrator = new ExportJobOrchestrator(audioMasterConfig);

export async function POST(request: NextRequest) {
  return orchestrator.handle(request);
}
