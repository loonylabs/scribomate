/**
 * Multi-Voice V2 — Dialog TTS service.
 *
 * Converts persisted VoiceAssignmentsV2 into a SynthesizeDialogRequest for
 * the tts-middleware (≥0.12.0), runs preflight validation, calls
 * VertexAITTSProvider.synthesizeDialog(), uploads the MP3 to storage, and
 * returns the file URL + storage ref + billing characters.
 *
 * Job lifecycle (sys_jobs_export) and credit deduction happen in the
 * calling route, not here — same pattern as audioExportAgent.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';
import {
  DIALOG_TTS_MODEL,
  type GeminiVoice,
} from '@/lib/voice/constants';
import { validateAssignments, type PreflightError } from '@/lib/voice/preflightValidator';
import { formatTurnForMiddleware } from '@/lib/voice/ranges';
import type { VoiceAssignmentsV2 } from '@/lib/voice/types';
import type { Locale } from '@/lib/ai/schemas/types';
import { getStorageProvider, withRetry, type StorageReference } from '@/lib/storage';
import { readStorageConfig } from '@/lib/storage/config';

// ---------------------------------------------------------------------------
// Domain errors
// ---------------------------------------------------------------------------

export class PreflightValidationError extends Error {
  public readonly errors: PreflightError[];
  constructor(errors: PreflightError[]) {
    super(`Preflight failed with ${errors.length} errors`);
    this.name = 'PreflightValidationError';
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------
// Service contract
// ---------------------------------------------------------------------------

export interface DialogTTSInput {
  sectionId: string;
  bookId: string;
  userId: string;
  assignments: VoiceAssignmentsV2;
  locale: Locale;
  /**
   * Service-role client. Same pattern as audioExportAgent — all writes after
   * job creation use the service client for consistency. User-auth client is
   * only needed for reading user-owned rows (done in the calling route).
   */
  supabase: SupabaseClient<Database>;
}

export interface DialogTTSResult {
  audioUrl: string;
  storageRef: StorageReference;
  audioBuffer: Buffer;
  audioDurationMs: number;
  charactersBilled: number;
  segmentCount: number;
}

// ---------------------------------------------------------------------------
// Mapping helper — exported for unit testing
// ---------------------------------------------------------------------------

/**
 * Shape passed to `ElevenLabsProvider.synthesizeDialog()` (tts-middleware ≥0.16).
 * ElevenLabs Text-to-Dialogue (eleven_v3) has NO per-segment style prompt —
 * expressiveness comes from inline audio tags embedded in the turn text.
 */
export interface MiddlewareDialogRequest {
  speakers: Array<{ speaker: string; voice: string }>;
  segments: Array<{ turns: Array<{ speaker: string; text: string }> }>;
  voice: { languageCode: string };
  audio: { format: 'mp3' };
  providerOptions: { model_id: string; language_code: string; stability?: number };
}

/** ElevenLabs Text-to-Dialogue model — the only ElevenLabs model with multi-speaker dialog. */
const ELEVENLABS_DIALOG_MODEL_ID = 'eleven_v3';

/**
 * Voice stability for v3. 0.5 = "Natural" (balanced, responsive to audio tags).
 * Lower → "Creative"/expressive but hallucination-prone; higher → "Robust" but
 * less responsive to tags. Set per-dialog at provider-options level.
 */
const DEFAULT_STABILITY = 0.5;

/**
 * Convert persisted V2 assignments into an ElevenLabs Text-to-Dialogue request.
 *
 * ElevenLabs handles multi-speaker natively in ONE call (up to 10 voices, chunked
 * ≤2000 chars internally), so all the Gemini workarounds are gone: no 2-speaker
 * limit, no narrator isolation, no per-turn splitting, no alias sanitizing
 * (speaker names are plain JS map keys here, not Vertex `^[A-Za-z0-9]+$` aliases).
 * Every turn, in order, is flattened into a single segment.
 *
 * Per turn we prefer the parser's enriched `ttsText` (inline v3 tags + emphasis);
 * the fallback prepends `suggestedTags` to the verbatim text via
 * `formatTurnForMiddleware`, which also strips leading/trailing punctuation and
 * quote glyphs — a turn that collapses to "" (phantom quote-only turn) is dropped
 * silently.
 */
export function buildDialogRequest(
  assignments: VoiceAssignmentsV2,
  locale: Locale,
): MiddlewareDialogRequest {
  const voiceBySpeaker = new Map(
    assignments.speakers.map((s) => [s.speaker, s.voice as string]),
  );

  const turns: Array<{ speaker: string; text: string }> = [];
  assignments.segments.forEach((seg, segIdx) => {
    for (const t of seg.turns) {
      const text =
        t.ttsText && t.ttsText.trim().length > 0
          ? t.ttsText.trim()
          : formatTurnForMiddleware({ speaker: t.speaker, text: t.text, tags: t.suggestedTags });
      if (!text) {
        logger.warn('[DialogTTS] phantom turn dropped — unspeakable content', {
          context: 'buildDialogRequest',
          metadata: { segmentIndex: segIdx, speaker: t.speaker, rawText: t.text },
        });
        continue;
      }
      turns.push({ speaker: t.speaker, text });
    }
  });

  // Speakers list = the assignment's speakers. Defensive net: if a turn
  // references a speaker missing from speakers[] (shouldn't happen — the parse
  // pipeline guarantees coverage incl. the implicit Narrator), append it with a
  // fallback voice so the middleware doesn't reject the whole dialog.
  const speakers = assignments.speakers.map((s) => ({
    speaker: s.speaker,
    voice: s.voice as string,
  }));
  const fallbackVoice = speakers[0]?.voice;
  for (const t of turns) {
    if (!voiceBySpeaker.has(t.speaker) && fallbackVoice) {
      voiceBySpeaker.set(t.speaker, fallbackVoice);
      speakers.push({ speaker: t.speaker, voice: fallbackVoice });
      logger.warn('[DialogTTS] turn speaker missing from speakers[] — using fallback voice', {
        context: 'buildDialogRequest',
        metadata: { speaker: t.speaker, fallbackVoice },
      });
    }
  }

  return {
    speakers,
    segments: [{ turns }],
    // ElevenLabs expects ISO-639-1 ('de'/'en'), NOT 'de-DE'. Set both the
    // top-level voice.languageCode and providerOptions.language_code to locale.
    voice: { languageCode: locale },
    audio: { format: 'mp3' },
    providerOptions: {
      model_id: ELEVENLABS_DIALOG_MODEL_ID,
      language_code: locale,
      stability: DEFAULT_STABILITY,
    },
  };
}

// ---------------------------------------------------------------------------
// Storage upload — follows existing gdrive-adapter pattern
// ---------------------------------------------------------------------------

async function uploadAudio(
  supabase: SupabaseClient<Database>,
  userId: string,
  bookId: string,
  sectionId: string,
  locale: Locale,
  buffer: Buffer,
): Promise<{ storageRef: StorageReference; fileUrl: string }> {
  const { provider } = readStorageConfig();

  // Get OAuth token (GDrive only) — may be refreshed on retry
  let authToken: string | null = null;
  if (provider === 'google_drive') {
    const { getValidTokenWithLiveCheck } = await import('@/lib/services/oauth/oauthTokenStorage.service');
    authToken = await getValidTokenWithLiveCheck(supabase, userId, 'google');
    if (!authToken) {
      throw new Error('No valid Google OAuth token for audio upload — reconnect Google in Settings');
    }
  }

  const adapter = getStorageProvider(provider);

  // Retry upload with token-refresh fallback for Google Drive — same pattern
  // as audioExportAgent. Transient network failures and expired-token errors
  // both recover without failing the whole job.
  const storageRef = await withRetry(
    () =>
      adapter.uploadFile(buffer, {
        fileName: `section_${sectionId}_${locale}_dialog.mp3`,
        folder: `${userId}/${bookId}/dialog-audio`,
        mimeType: 'audio/mpeg',
        authToken: authToken || undefined,
      }),
    'DialogTTS Upload',
    {},
    provider === 'google_drive'
      ? async () => {
          const { createExportServiceClient } = await import('@/lib/services/exports/ExportJobOrchestrator');
          const { refreshUserTokens } = await import('@/lib/services/oauth/oauthTokenStorage.service');
          const supabaseRefresh = createExportServiceClient();
          const newToken = await refreshUserTokens(supabaseRefresh, userId, 'google');
          if (newToken) authToken = newToken;
        }
      : undefined,
  );

  // Surface the bare GDrive `fileId` instead of a Railway-proxy URL.
  // Consumers wrap it in `<GDriveAudio>` (or build a MediaRef) for blob-URL
  // playback — no Railway egress.
  const fileUrl = storageRef.provider === 'google_drive' ? storageRef.fileId : '';
  return { storageRef, fileUrl };
}

// ---------------------------------------------------------------------------
// Main service entry point
// ---------------------------------------------------------------------------

export async function generateDialogTTS(input: DialogTTSInput): Promise<DialogTTSResult> {
  // 1. Preflight — fail fast before any API call
  const { valid, errors } = validateAssignments(input.assignments);
  if (!valid) {
    logger.warn('[DialogTTS] preflight failed', {
      context: 'generateDialogTTS',
      metadata: { sectionId: input.sectionId, errorCount: errors.length },
    });
    throw new PreflightValidationError(errors);
  }

  // 2. Build middleware request
  const req = buildDialogRequest(input.assignments, input.locale);

  // 3. Dynamic import — tts-middleware reads env on initialization
  const { ElevenLabsProvider } = await import('@loonylabs/tts-middleware');

  logger.info('[DialogTTS] calling middleware', {
    context: 'generateDialogTTS',
    metadata: {
      sectionId: input.sectionId,
      bookId: input.bookId,
      speakers: input.assignments.speakers.length,
      segments: input.assignments.segments.length,
      locale: input.locale,
      model: DIALOG_TTS_MODEL,
    },
  });

  // Debug: dump the EXACT request body we pass to
  // ElevenLabsProvider.synthesizeDialog() — full speakers + segments +
  // providerOptions — so we can diff it 1:1 against a standalone script.
  // Written to a tmp file (not logger) because large JSON + logger's
  // formatting truncate/wrap the output and make diffing impossible.
  try {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dumpDir = join(tmpdir(), 'scribomate-dialog-tts-debug');
    mkdirSync(dumpDir, { recursive: true });
    const dumpPath = join(dumpDir, `${input.sectionId}-${Date.now()}.json`);
    writeFileSync(dumpPath, JSON.stringify(req, null, 2), 'utf-8');
    logger.info('[DialogTTS] middleware request dumped', {
      context: 'generateDialogTTS',
      metadata: { sectionId: input.sectionId, dumpPath },
    });
  } catch (e) {
    logger.warn('[DialogTTS] failed to dump request', {
      context: 'generateDialogTTS',
      metadata: { error: e instanceof Error ? e.message : String(e) },
    });
  }

  const provider = new ElevenLabsProvider();
  // Retry once on "no audio data" — a transient empty-audio response recovers
  // on a single retry. Any other error (preflight, PayloadTooLargeError,
  // InvalidConfigError, network) passes through.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let result: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    result = await provider.synthesizeDialog(req as any);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/no audio data/i.test(msg)) {
      logger.warn('[DialogTTS] middleware returned empty audio — retrying once', {
        context: 'generateDialogTTS',
        metadata: { sectionId: input.sectionId, error: msg },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      result = await provider.synthesizeDialog(req as any);
    } else {
      throw e;
    }
  }

  const audioBuffer = result.audio as Buffer;
  const charactersBilled = result.billing?.characters ?? 0;
  const audioDurationMs = result.metadata?.audioDuration ?? 0;

  logger.info('[DialogTTS] middleware returned', {
    context: 'generateDialogTTS',
    metadata: {
      sectionId: input.sectionId,
      bufferBytes: audioBuffer?.length ?? 0,
      charactersBilled,
      audioDurationMs,
    },
  });

  if (!audioBuffer || audioBuffer.length === 0) {
    throw new Error('DialogTTS: middleware returned empty audio buffer');
  }

  // 4. Upload to storage — returns both the storage ref (for job metadata)
  // and a proxy URL (for playback). Persistence of audioUrl into translations
  // + voice_assignments is the route's responsibility.
  const { storageRef, fileUrl } = await uploadAudio(
    input.supabase,
    input.userId,
    input.bookId,
    input.sectionId,
    input.locale,
    audioBuffer,
  );

  return {
    audioUrl: fileUrl,
    storageRef,
    audioBuffer,
    audioDurationMs,
    charactersBilled,
    segmentCount: input.assignments.segments.length,
  };
}

// ---------------------------------------------------------------------------
// Re-exports for consumers
// ---------------------------------------------------------------------------

export { validateAssignments } from '@/lib/voice/preflightValidator';
export type { GeminiVoice };

/**
 * Persist the audio URL into `cnt_book_sections.translations[locale].ttsAudio`
 * + `voice_assignments.audioUrl`. Called by the route after the job is marked
 * COMPLETED. Kept here (not in the route) because it's pure persistence with
 * the same read-merge-write pattern as the other TTS flows.
 */
export async function persistDialogAudioRefs(args: {
  supabase: SupabaseClient<Database>;
  sectionId: string;
  locale: Locale;
  audioUrl: string;
  storageRef: StorageReference;
  durationMs: number;
  /**
   * Optional — when provided, enables AM03 cleanup: any pre-existing
   * `masteredStoragePath` for this locale is deleted from GDrive before the
   * new ttsAudio entry is written. Without `userId` we silently skip the
   * cleanup (legacy callers stay unchanged).
   */
  userId?: string;
  /**
   * AM04: when set, the persisted ttsAudio includes the mastered* fields
   * produced by the auto-mastering post-step. The stale-mastered cleanup
   * above still runs against the previous render's mastered file —
   * `mastered.masteredStoragePath` is the freshly uploaded one and is NOT
   * the deletion target.
   */
  mastered?: {
    masteredStoragePath: string;
    masteringVersion: string;
    masteredAt: string;
  };
}): Promise<void> {
  // 1. translations[locale].ttsAudio
  const { data: current, error: readErr } = await args.supabase
    .from('cnt_book_sections')
    .select('translations, voice_assignments')
    .eq('id', args.sectionId)
    .single();

  if (readErr) {
    throw new Error(`Failed to load section for audio ref persistence: ${readErr.message}`);
  }

  const translations = (current?.translations as Record<string, Record<string, unknown>> | null) ?? {};
  const existingLocale = translations[args.locale] ?? {};
  const existingTtsAudio = existingLocale.ttsAudio as
    | { masteredStoragePath?: string }
    | undefined;

  // AM03: cleanup stale mastered file before writing the new ttsAudio. The
  // freshly-rendered dialog invalidates any prior mastered version. Best
  // effort — log and continue on failure (the new entry simply omits the
  // mastered* fields, so the player will fall back to the original).
  if (
    args.userId &&
    args.storageRef.provider === 'google_drive' &&
    existingTtsAudio?.masteredStoragePath
  ) {
    try {
      const { getValidTokenWithLiveCheck } = await import(
        '@/lib/services/oauth/oauthTokenStorage.service'
      );
      const cleanupToken = await getValidTokenWithLiveCheck(args.supabase, args.userId, 'google');
      if (cleanupToken) {
        const adapter = getStorageProvider('google_drive');
        await adapter.deleteFile(
          {
            provider: 'google_drive',
            fileId: existingTtsAudio.masteredStoragePath,
            mimeType: 'audio/mpeg',
            uploadedAt: new Date().toISOString(),
          },
          cleanupToken,
        );
      }
    } catch (delErr) {
      // Non-fatal — the new ttsAudio entry omits the mastered* fields anyway.
      // eslint-disable-next-line no-console
      console.warn(
        '[dialogTTS] failed to delete stale mastered file (non-fatal):',
        delErr instanceof Error ? delErr.message : String(delErr),
      );
    }
  }

  const mergedTranslations = {
    ...translations,
    [args.locale]: {
      ...existingLocale,
      ttsAudio: {
        storagePath:
          args.storageRef.provider === 'google_drive'
            ? args.storageRef.fileId
            : args.storageRef.path,
        audioDurationMs: args.durationMs,
        ttsModel: DIALOG_TTS_MODEL,
        ttsVoice: 'Multi-Voice',
        generatedAt: new Date().toISOString(),
        source: 'dialog-v2',
        // AM04: include mastered* fields when auto-mastering succeeded. When
        // mastering failed (mastered absent), the omission causes the
        // MasterButton to surface as the manual retry path.
        ...(args.mastered
          ? {
              masteredStoragePath: args.mastered.masteredStoragePath,
              masteringVersion: args.mastered.masteringVersion,
              masteredAt: args.mastered.masteredAt,
            }
          : {}),
      },
    },
  };

  // 2. voice_assignments.audioUrl / generatedAt
  const va = current?.voice_assignments as VoiceAssignmentsV2 | null;
  const mergedVA = va
    ? { ...va, audioUrl: args.audioUrl, generatedAt: new Date().toISOString() }
    : null;

  const updates: Record<string, unknown> = {
    translations: JSON.parse(JSON.stringify(mergedTranslations)),
  };
  if (mergedVA) updates.voice_assignments = JSON.parse(JSON.stringify(mergedVA));

  const { error: writeErr } = await args.supabase
    .from('cnt_book_sections')
    .update(updates)
    .eq('id', args.sectionId);

  if (writeErr) {
    throw new Error(`Failed to persist dialog audio refs: ${writeErr.message}`);
  }
}
