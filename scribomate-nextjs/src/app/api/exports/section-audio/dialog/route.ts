/**
 * POST /api/exports/section-audio/dialog
 *
 * Multi-Voice V2 — Dialog TTS generation entry point.
 *
 * Mirrors the `audioExportAgent.generateAudioWithJob()` lifecycle so the
 * proxy (which looks up files via sys_jobs_export) can serve the result,
 * and so billing uses the TTS pricing path (`calculateTTSCost` →
 * `UsageLoggerService.logUsageAndDeductCredits`), not the LLM path.
 *
 * Lifecycle:
 *   1. Auth + validation
 *   2. Load section + assignments
 *   3. INSERT sys_jobs_export (PENDING) with export_type='section-audio'
 *   4. markJobProcessing
 *   5. dialogTTS.service.generateDialogTTS → synthesize + upload
 *   6. calculateTTSCost + logUsageAndDeductCredits (actual character-based billing)
 *   7. markJobCompleted with file_url + storage ref in metadata
 *   8. persistDialogAudioRefs → write translations[locale].ttsAudio
 *      + voice_assignments.audioUrl
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { handleAPIError } from '@/lib/api';
import { dialogGenerateRequestSchema } from '@/lib/api/schemas/voice.schema';
import {
  generateDialogTTS,
  persistDialogAudioRefs,
  PreflightValidationError,
} from '@/lib/services/tts/dialogTTS.service';
import { DIALOG_TTS_MODEL, DIALOG_TTS_ACTION_NAME } from '@/lib/voice/constants';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import type { VoiceAssignmentsV2 } from '@/lib/voice/types';
import type { Locale } from '@/lib/ai/schemas/types';
import {
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { createAudioMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { initializeModelConfigService } from '@/services/quota/model-config.service';
import { UsageLoggerService } from '@/services/quota/usage-logger.service';
import type { Json } from '@/lib/supabase/database.types';
import { defaultProfileForSource } from '@/lib/services/audio-mastering';
import {
  runMasteringPostStep,
  type MasteringPostStepResult,
} from '@/lib/services/audio-mastering/postProcess';
import {
  getValidTokenWithLiveCheck,
  refreshUserTokens,
} from '@/lib/services/oauth/oauthTokenStorage.service';

export async function POST(request: NextRequest) {
  const startTime = Date.now();

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    // Role gate on the server, not only in the UI: the dialog render runs on ElevenLabs v3
    // (cfg_models.required_role = 'admin', non-EU) and is meant for admins only; without
    // this check any signed-in user could call the
    // route directly and send book text to that provider. Throws ModelAccessError → 403.
    await validateModelAccess(DIALOG_TTS_MODEL, user.id);

    const rawBody = await request.json();
    const parsed = dialogGenerateRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', issues: parsed.error.issues },
        { status: 400 },
      );
    }
    const { sectionId } = parsed.data;

    // 1. Load section + book context
    const { data: section, error: sectionErr } = await supabase
      .from('cnt_book_sections')
      .select('id, book_id, voice_assignments, cnt_books!inner(id, user_id, book_data)')
      .eq('id', sectionId)
      .single();

    if (sectionErr || !section) {
      return NextResponse.json({ error: 'Section not found' }, { status: 404 });
    }

    type SectionRow = {
      id: string;
      book_id: string;
      voice_assignments: VoiceAssignmentsV2 | null;
      cnt_books: { id: string; user_id: string; book_data: { book?: { language?: Locale } } | null };
    };
    const row = section as unknown as SectionRow;

    if (row.cnt_books.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const assignments = row.voice_assignments;
    if (!assignments || assignments.version !== 2) {
      return NextResponse.json(
        { error: 'No V2 voice assignments found for this section. Run parse first.' },
        { status: 400 },
      );
    }

    const locale: Locale = row.cnt_books.book_data?.book?.language === 'en' ? 'en' : 'de';

    logger.info('[dialog-tts] generating', {
      context: 'POST /api/exports/section-audio/dialog',
      metadata: {
        sectionId, bookId: row.book_id, userId: user.id,
        locale,
        speakers: assignments.speakers.length,
        segments: assignments.segments.length,
      },
    });

    // 2. Create export job (PENDING). Uses the service client so the
    // insert-during-RLS works (same pattern as audioExportAgent).
    const serviceSupabase = createExportServiceClient();
    const { data: newJob, error: jobError } = await serviceSupabase
      .from('sys_jobs_export')
      .insert({
        user_id: user.id,
        book_id: row.book_id,
        section_id: sectionId,
        export_type: 'section-audio' as const,
        status: 'PENDING' as const,
        metadata: createAudioMetadata({}) as unknown as Json,
      })
      .select('id')
      .single();

    if (jobError || !newJob) {
      logger.error('[dialog-tts] failed to create export job', {
        context: 'POST /api/exports/section-audio/dialog',
        metadata: { sectionId, error: jobError?.message },
      });
      return NextResponse.json({ error: 'Failed to create export job' }, { status: 500 });
    }

    const jobId = newJob.id;

    try {
      // 3. Mark PROCESSING
      await markJobProcessing(serviceSupabase, jobId);

      // 4. Synthesize + upload. Use the service client so the OAuth token
      // lookup + token-refresh fallback run with consistent permissions —
      // matches audioExportAgent's pattern where all post-job writes use
      // service-role.
      const svcResult = await generateDialogTTS({
        sectionId, bookId: row.book_id, userId: user.id,
        assignments, locale,
        supabase: serviceSupabase,
      });

      // 5. TTS-specific cost calculation + credit deduction
      const modelConfigService = initializeModelConfigService(serviceSupabase);
      const costDollars = await modelConfigService.calculateTTSCost(
        DIALOG_TTS_MODEL,
        svcResult.charactersBilled,
      );

      const usageLogger = new UsageLoggerService(serviceSupabase);
      const usageResult = await usageLogger.logUsageAndDeductCredits({
        userId: user.id,
        bookId: row.book_id,
        operationType: 'tts',
        modelName: DIALOG_TTS_MODEL,
        provider: 'elevenlabs',
        costDollars,
        endpoint: 'exports/section-audio/dialog',
        module: 'Export Studio',
        action: 'Dialog TTS Generate',
      });

      // 5b. Auto-mastering as post-processing step. Runs synchronously
      // inside the same job — keeps the UX as a single unified progress.
      // Mastering is FREE (no quota deduction). On failure we swallow the
      // error: TTS audio is already uploaded + paid for; the MasterButton
      // becomes the manual retry path because masteredStoragePath stays
      // unset on the persisted ttsAudio.
      let masteringResult: MasteringPostStepResult | null = null;
      try {
        const masteringToken =
          svcResult.storageRef.provider === 'google_drive'
            ? await getValidTokenWithLiveCheck(serviceSupabase, user.id, 'google')
            : null;
        masteringResult = await runMasteringPostStep({
          originalRef: svcResult.storageRef,
          destFolder: `${user.id}/${row.book_id}/dialog-audio`,
          destFileName: `section_${sectionId}_${locale}_dialog_mastered.mp3`,
          profile: defaultProfileForSource('dialog-v2'),
          adminClient: serviceSupabase,
          userId: user.id,
          authToken: masteringToken ?? undefined,
          refreshAuthToken:
            svcResult.storageRef.provider === 'google_drive'
              ? () => refreshUserTokens(serviceSupabase, user.id, 'google')
              : undefined,
        });
        logger.info('[dialog-tts] auto-mastering completed', {
          context: 'POST /api/exports/section-audio/dialog',
          metadata: {
            jobId,
            sectionId,
            masteredStoragePath: masteringResult.masteredStoragePath,
            masteringVersion: masteringResult.masteringVersion,
            inputLufs: masteringResult.measurement.inputLufs,
            outputLufs: masteringResult.measurement.outputLufs,
          },
        });
      } catch (masteringError) {
        logger.warn('[dialog-tts] auto-mastering failed (non-fatal — TTS preserved)', {
          context: 'POST /api/exports/section-audio/dialog',
          metadata: { jobId, sectionId },
          error:
            masteringError instanceof Error ? masteringError.message : String(masteringError),
        });
      }

      // 6. Mark COMPLETED — metadata carries the storage ref (for proxy
      // lookup) + audio properties (for UI display).
      const baseMetadata = createAudioMetadata({
        audio_duration_ms: svcResult.audioDurationMs,
        format: 'mp3',
        tts_model: DIALOG_TTS_MODEL,
        tts_voice: 'multi-speaker',
        character_count: svcResult.charactersBilled,
      });
      const jobMetadata = setStorageRef(baseMetadata, svcResult.storageRef);
      // Include masteredFileId so the internal proxy can resolve userId for
      // mastered files without falling back to the section-translations table.
      const completedMetadata = masteringResult
        ? { ...jobMetadata, masteredFileId: masteringResult.masteredStoragePath }
        : jobMetadata;

      const processingDurationMs = Date.now() - startTime;
      await markJobCompleted(serviceSupabase, jobId, {
        file_size_bytes: svcResult.audioBuffer.length,
        processing_duration_ms: processingDurationMs,
        credits_deducted: usageResult.creditsDeducted,
        cost_dollars: costDollars,
        metadata: completedMetadata,
      });

      // 7. Persist audio refs into section translations + voice_assignments.
      // Uses service client (same as job writes) for consistency. Wrapped in
      // try/catch so a transient DB hiccup here doesn't undo the job —
      // MP3 is already uploaded and job is COMPLETED with correct metadata;
      // the audio is fully playable via the proxy even if this write fails.
      try {
        await persistDialogAudioRefs({
          supabase: serviceSupabase,
          sectionId,
          locale,
          userId: user.id,
          audioUrl: svcResult.audioUrl,
          storageRef: svcResult.storageRef,
          durationMs: svcResult.audioDurationMs,
          mastered: masteringResult
            ? {
                masteredStoragePath: masteringResult.masteredStoragePath,
                masteringVersion: masteringResult.masteringVersion,
                masteredAt: masteringResult.masteredAt,
              }
            : undefined,
        });
      } catch (persistErr) {
        logger.error('[dialog-tts] audio refs persistence failed (job still COMPLETED)', {
          context: 'POST /api/exports/section-audio/dialog',
          metadata: {
            jobId, sectionId,
            error: persistErr instanceof Error ? persistErr.message : String(persistErr),
          },
        });
        // Non-fatal: audio is accessible via the job's file_url; the translations
        // field is just a convenience copy. User can re-generate if needed.
      }

      logger.info('[dialog-tts] complete', {
        context: 'POST /api/exports/section-audio/dialog',
        metadata: {
          jobId, sectionId,
          responseTimeMs: processingDurationMs,
          audioUrl: svcResult.audioUrl,
          charactersBilled: svcResult.charactersBilled,
          costDollars,
          creditsDeducted: usageResult.creditsDeducted,
          creditsRemaining: usageResult.creditsRemaining,
        },
      });

      return NextResponse.json({
        success: true,
        data: {
          jobId,
          audioUrl: svcResult.audioUrl,
          masteredFileId: masteringResult?.masteredStoragePath ?? null,
          durationMs: svcResult.audioDurationMs,
          charactersBilled: svcResult.charactersBilled,
          segmentCount: svcResult.segmentCount,
        },
        quotaInfo: {
          creditsUsed: usageResult.creditsDeducted,
          creditsRemaining: usageResult.creditsRemaining,
          costDollars,
          action: DIALOG_TTS_ACTION_NAME,
        },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      await markJobError(serviceSupabase, jobId, errorMessage).catch((markErr) => {
        logger.error('[dialog-tts] failed to mark job as ERROR', {
          context: 'POST /api/exports/section-audio/dialog',
          metadata: { jobId, markError: String(markErr) },
        });
      });
      throw error;
    }
  } catch (error) {
    if (error instanceof PreflightValidationError) {
      logger.warn('[dialog-tts] preflight failed', {
        context: 'POST /api/exports/section-audio/dialog',
        metadata: { errorCount: error.errors.length, errors: error.errors },
      });
      return NextResponse.json(
        {
          // Stable top-level code (not user-text) so the UI can localize.
          // Per-error codes + context live in `errors[]`.
          error: 'PREFLIGHT_FAILED',
          errors: error.errors,
        },
        { status: 400 },
      );
    }
    return handleAPIError(error, {
      routeName: 'exports/section-audio/dialog',
      apiPath: 'POST /api/exports/section-audio/dialog',
      responseTimeMs: Date.now() - startTime,
    });
  }
}
