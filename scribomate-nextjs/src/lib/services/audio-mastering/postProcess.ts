/**
 * Audio Mastering — TTS Post-Processing helper (server-only).
 *
 * Wraps the download → master → upload chain so the section-audio TTS
 * workers (single-voice + multi-voice dialog) can run mastering as a
 * post-processing step in their own pipeline without each worker
 * re-implementing the logic.
 *
 * Usage:
 * ```ts
 * try {
 *   const mastered = await runMasteringPostStep({
 *     originalRef,
 *     destFolder: `${userId}/${bookId}/audio`,
 *     destFileName: `section_${sectionId}_mastered.mp3`,
 *     profile: 'tts-narration',
 *     adminClient: serviceClient,
 *     userId,
 *     authToken,
 *     refreshAuthToken,
 *   });
 *   // merge mastered.{ masteredStoragePath, masteringVersion, masteredAt } into ttsAudio
 * } catch (err) {
 *   // TTS already persisted — log + continue. MasterButton becomes the
 *   // user-visible fallback to retry mastering manually.
 * }
 * ```
 *
 * Failure model: throws on any pipeline / storage / download error so the
 * caller decides whether to fail the surrounding job or swallow and log.
 *
 * The standalone `audio-master/initiate` endpoint keeps its dedicated
 * worker for the manual re-master scenario (atomic concurrency check,
 * job tracking) — this helper is intentionally narrower.
 *
 * @since AM04 (TTS Auto-Mastering)
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { masterAudio } from './pipeline';
import type { MasteringMeasurement, MasteringProfile } from './types';
import { downloadFromStorageRef } from '@/lib/storage/downloadFromStorageRef';
import {
  StorageAdapterError,
  getStorageProvider,
  withRetry,
  type StorageReference,
} from '@/lib/storage';
import type { Database } from '@/lib/supabase/database.types';

const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;

export interface MasteringPostStepInput {
  /** Reference to the freshly uploaded original audio (source for mastering). */
  originalRef: StorageReference;
  /** Destination folder for the mastered MP3 — typically the same folder as the original. */
  destFolder: string;
  /** Destination filename for the mastered MP3 (e.g. `section_<id>_mastered.mp3`). */
  destFileName: string;
  /** Mastering profile to apply (e.g. `'tts-narration'`). */
  profile: MasteringProfile;
  /**
   * Service-role Supabase client — used by `downloadFromStorageRef` for
   * Supabase-backed refs and OAuth-token lookup for GDrive refs.
   */
  adminClient: SupabaseClient<Database>;
  /** Owner user id — needed by `downloadFromStorageRef` for GDrive refs. */
  userId: string;
  /** OAuth token for storage upload (GDrive). May be undefined for Supabase. */
  authToken: string | undefined;
  /**
   * Optional refresh callback for `AUTH_EXPIRED` errors during upload —
   * called when the storage adapter reports an expired token. The returned
   * string (if any) replaces the auth token used for the retry. Mirrors the
   * `storageAuth.refreshCallback` semantics from `resolveStorageAuth`.
   */
  refreshAuthToken?: () => Promise<string | null | undefined>;
  /** Maximum bytes to download (memory bound). Defaults to 50 MB. */
  maxBytes?: number;
}

export interface MasteringPostStepResult {
  /** Storage reference of the uploaded mastered MP3. */
  masteredRef: StorageReference;
  /**
   * Stable storage path for `translations[locale].ttsAudio.masteredStoragePath`:
   * GDrive `fileId` for `google_drive`, bucket `path` for `supabase`.
   */
  masteredStoragePath: string;
  /** Pipeline version that produced the mastered file. */
  masteringVersion: string;
  /** ISO 8601 timestamp captured when mastering completed. */
  masteredAt: string;
  /** Loudnorm measurement details (input/output LUFS, peak, LRA, duration). */
  measurement: MasteringMeasurement;
  /** Mastered file size in bytes. */
  fileSizeBytes: number;
}

/**
 * Runs the mastering pipeline as a post-processing step.
 *
 * Flow:
 *   1. Download `originalRef` (memory-bounded by `maxBytes`).
 *   2. Run `masterAudio()` with the requested profile (CPU-heavy ffmpeg).
 *   3. Upload mastered MP3 to `destFolder/destFileName` with retry +
 *      optional auth-refresh fallback.
 *
 * @throws `MasteringError` from the pipeline, `StorageAdapterError` from
 *         download / upload, or any underlying error wrapped by `withRetry`.
 */
export async function runMasteringPostStep(
  input: MasteringPostStepInput,
): Promise<MasteringPostStepResult> {
  const downloaded = await downloadFromStorageRef(input.originalRef, {
    adminClient: input.adminClient,
    ownerUserId: input.userId,
    maxBytes: input.maxBytes ?? DEFAULT_MAX_BYTES,
  });

  const masterResult = await masterAudio(downloaded.buffer, input.profile);

  let currentToken = input.authToken;
  const adapter = getStorageProvider(input.originalRef.provider);

  const masteredRef = await withRetry(
    () =>
      adapter.uploadFile(masterResult.buffer, {
        fileName: input.destFileName,
        folder: input.destFolder,
        mimeType: 'audio/mpeg',
        authToken: currentToken || undefined,
      }),
    'Mastering Post-Step Upload',
    {},
    input.refreshAuthToken
      ? async (error) => {
          if (error instanceof StorageAdapterError && error.code === 'AUTH_EXPIRED') {
            const newToken = await input.refreshAuthToken!();
            if (newToken) currentToken = newToken;
          }
        }
      : undefined,
  );

  const masteredStoragePath =
    masteredRef.provider === 'google_drive' ? masteredRef.fileId : masteredRef.path;

  return {
    masteredRef,
    masteredStoragePath,
    masteringVersion: masterResult.version,
    masteredAt: new Date().toISOString(),
    measurement: masterResult.measurement,
    fileSizeBytes: masterResult.buffer.length,
  };
}
