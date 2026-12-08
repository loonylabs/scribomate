/**
 * Worker + filename helpers for the audio-master job. Extracted from
 * route.ts because Next.js 16 rejects non-handler exports from route files.
 * Both the route (for execution) and the unit test (for behavior assertions)
 * import from here.
 */

import { logger } from '@/lib/logging';
import {
  createExportServiceClient,
  markJobProcessing,
  markJobCompleted,
  markJobError,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { type AudioMasterInitiateRequest } from '@/lib/api/schemas/audio-master.schemas';
import { masterAudio } from '@/lib/services/audio-mastering/pipeline';
import {
  MasteringError,
  type MasteringProfile,
} from '@/lib/services/audio-mastering';
import { downloadFromStorageRef } from '@/lib/storage/downloadFromStorageRef';
import {
  getStorageProvider,
  withRetry,
  StorageAdapterError,
  getUserFriendlyErrorMessage,
} from '@/lib/storage';
import type { StorageReference } from '@/lib/storage/types';
import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { setStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import {
  createAudioMasterMetadata,
  type AudioMasterExportMetadata,
} from '@/lib/services/exports/exportJobMetadata.types';
import type { Json } from '@/lib/supabase/database.types';
import type {
  SectionTranslationTTS,
  SectionTranslations,
} from '@/shared/types/translation.types';

export interface AudioMasterContext {
  book: { id: string; title: string };
  section: { id: string; name: string };
  /** Captured ttsAudio at validation time — used by the worker as the source of truth. */
  ttsAudio: SectionTranslationTTS;
  /** Resolved profile (from request override or `defaultProfileForSource`). */
  profile: MasteringProfile;
}

const MAX_ORIGINAL_BYTES = 50 * 1024 * 1024;

export async function processAudioMasterJob(
  jobId: string,
  userId: string,
  params: AudioMasterInitiateRequest,
  context: AudioMasterContext,
): Promise<void> {
  const supabase = createExportServiceClient();
  const startTime = Date.now();
  let uploadedMasteredRef: StorageReference | null = null;

  try {
    await markJobProcessing(supabase, jobId);
    logger.info('Audio mastering job started', {
      context: 'Audio Mastering',
      metadata: { jobId, profile: context.profile, locale: params.locale },
    });

    // Validate storage auth before any heavy work.
    const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processAudioMasterJob');
    if (storageAuth.aborted) return;

    const { data: sectionRow, error: secErr } = await supabase
      .from('cnt_book_sections')
      .select('translations')
      .eq('id', params.sectionId)
      .single();

    if (secErr || !sectionRow) {
      throw new Error(`Section not found at worker start: ${secErr?.message ?? 'unknown'}`);
    }

    const initialTranslations = (sectionRow.translations as unknown as SectionTranslations) ?? {};
    const initialLocaleEntry = initialTranslations[params.locale];
    const initialTtsAudio = initialLocaleEntry?.ttsAudio;

    if (!initialTtsAudio?.storagePath) {
      throw new Error(`Original audio missing for section/locale '${params.locale}' at worker start`);
    }

    const sourceStoragePath = initialTtsAudio.storagePath;

    const refStamp = new Date().toISOString();
    const originalRef: StorageReference =
      storageAuth.provider === 'google_drive'
        ? { provider: 'google_drive', fileId: sourceStoragePath, mimeType: 'audio/mpeg', uploadedAt: refStamp }
        : { provider: 'supabase', bucket: 'audio', path: sourceStoragePath, mimeType: 'audio/mpeg', uploadedAt: refStamp };

    const downloaded = await downloadFromStorageRef(originalRef, {
      adminClient: supabase,
      ownerUserId: userId,
      maxBytes: MAX_ORIGINAL_BYTES,
    });

    logger.info('Original audio downloaded', {
      context: 'Audio Mastering',
      metadata: { jobId, bytes: downloaded.byteLength },
    });

    const result = await masterAudio(downloaded.buffer, context.profile);

    logger.info('Mastering pipeline completed', {
      context: 'Audio Mastering',
      metadata: {
        jobId,
        inputLufs: result.measurement.inputLufs,
        outputLufs: result.measurement.outputLufs,
        durationSec: result.measurement.durationSec,
      },
    });

    let currentAuthToken = storageAuth.token;
    const adapter = getStorageProvider(storageAuth.provider);
    const masteredFileName = deriveMasteredFileName(params, initialTtsAudio);
    const masteredFolder = deriveMasteredFolder(userId, params.bookId, initialTtsAudio);

    uploadedMasteredRef = await withRetry(
      () =>
        adapter.uploadFile(result.buffer, {
          fileName: masteredFileName,
          folder: masteredFolder,
          mimeType: 'audio/mpeg',
          authToken: currentAuthToken || undefined,
        }),
      'Audio Master Upload',
      {},
      storageAuth.refreshCallback
        ? async (error) => {
            if (error instanceof StorageAdapterError && error.code === 'AUTH_EXPIRED') {
              const newToken = await storageAuth.refreshCallback!();
              if (newToken) currentAuthToken = newToken;
            }
          }
        : undefined,
    );

    const masteredStoragePath =
      uploadedMasteredRef.provider === 'google_drive'
        ? uploadedMasteredRef.fileId
        : uploadedMasteredRef.path;

    logger.info('Mastered file uploaded', {
      context: 'Audio Mastering',
      metadata: { jobId, provider: uploadedMasteredRef.provider, fileName: masteredFileName },
    });

    const { data: freshSection, error: refetchErr } = await supabase
      .from('cnt_book_sections')
      .select('translations')
      .eq('id', params.sectionId)
      .single();

    if (refetchErr || !freshSection) {
      throw new Error(`Section disappeared during mastering: ${refetchErr?.message ?? 'unknown'}`);
    }

    const freshTranslations = (freshSection.translations as unknown as SectionTranslations) ?? {};
    const freshLocaleEntry = freshTranslations[params.locale];
    const freshTtsAudio = freshLocaleEntry?.ttsAudio;

    if (!freshTtsAudio || freshTtsAudio.storagePath !== sourceStoragePath) {
      await adapter
        .deleteFile(uploadedMasteredRef, currentAuthToken || undefined)
        .catch((delErr) => {
          logger.warn('Failed to clean up orphaned mastered file after concurrency abort', {
            context: 'Audio Mastering',
            metadata: { jobId, masteredStoragePath },
            error: String(delErr),
          });
        });
      uploadedMasteredRef = null;
      throw new Error('Source audio changed during mastering — please retry');
    }

    const updatedTranslations: SectionTranslations = {
      ...freshTranslations,
      [params.locale]: {
        ...freshLocaleEntry,
        ttsAudio: {
          ...freshTtsAudio,
          masteredStoragePath,
          masteringVersion: result.version,
          masteredAt: new Date().toISOString(),
        },
      },
    };

    const { error: updErr } = await supabase
      .from('cnt_book_sections')
      .update({ translations: updatedTranslations as unknown as Json })
      .eq('id', params.sectionId);

    if (updErr) {
      throw new Error(`Failed to update section translations: ${updErr.message}`);
    }

    const baseMetadata: AudioMasterExportMetadata = createAudioMasterMetadata({
      profile: context.profile,
      locale: params.locale,
      masteringVersion: result.version,
      sourceStoragePath,
      previousVersion: initialTtsAudio.masteringVersion ?? null,
      measurement: result.measurement,
    });
    const metadata = setStorageRef(baseMetadata, uploadedMasteredRef);

    const processingDurationMs = Date.now() - startTime;
    await markJobCompleted(supabase, jobId, {
      file_size_bytes: result.buffer.length,
      processing_duration_ms: processingDurationMs,
      credits_deducted: 0,
      cost_dollars: 0,
      metadata,
    });

    logger.info('Audio mastering job completed', {
      context: 'Audio Mastering',
      metadata: { jobId, processingDurationMs },
    });
  } catch (error) {
    if (uploadedMasteredRef) {
      try {
        const adapter = getStorageProvider(uploadedMasteredRef.provider);
        await adapter.deleteFile(uploadedMasteredRef);
      } catch {
        /* non-critical — file is orphaned but won't block */
      }
    }

    let errorMessage: string;
    if (error instanceof StorageAdapterError) {
      errorMessage = getUserFriendlyErrorMessage(error);
    } else if (error instanceof MasteringError) {
      errorMessage = `Mastering pipeline failed: ${error.message}`;
    } else {
      errorMessage = error instanceof Error ? error.message : 'Unknown mastering error';
    }

    logger.error('Audio mastering job failed', {
      context: 'Audio Mastering',
      metadata: { jobId },
      error: errorMessage,
    });
    await markJobError(supabase, jobId, errorMessage);
  }
}

/**
 *   single voice: `section_<id>.mp3`              → `section_<id>_mastered.mp3`
 *   dialog v2:    `section_<id>_<loc>_dialog.mp3` → `section_<id>_<loc>_dialog_mastered.mp3`
 */
export function deriveMasteredFileName(
  params: AudioMasterInitiateRequest,
  ttsAudio: SectionTranslationTTS,
): string {
  if (ttsAudio.source === 'dialog-v2') {
    return `section_${params.sectionId}_${params.locale}_dialog_mastered.mp3`;
  }
  return `section_${params.sectionId}_mastered.mp3`;
}

/**
 *   single voice: `<userId>/<bookId>/audio`
 *   dialog v2:    `<userId>/<bookId>/dialog-audio`
 */
export function deriveMasteredFolder(
  userId: string,
  bookId: string,
  ttsAudio: SectionTranslationTTS,
): string {
  if (ttsAudio.source === 'dialog-v2') {
    return `${userId}/${bookId}/dialog-audio`;
  }
  return `${userId}/${bookId}/audio`;
}
