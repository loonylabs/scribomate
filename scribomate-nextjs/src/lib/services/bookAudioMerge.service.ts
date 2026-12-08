/**
 * Book Audio Merge Service
 *
 * Orchestrates merging of all section audios into a single full-book audio file.
 * Adds spoken book title and section headers with a different voice for immersion.
 *
 * Structure: [Book Title] → [Header 1] → [Audio 1] → [Header 2] → [Audio 2] → ...
 * Header format: "Abschnitt 1 - [Title]" (DE) / "Section 1 - [Title]" (EN)
 *
 * All audio segments (headers, sections, silence) are normalised to 44.1 kHz / 192 kbps
 * via the mastering pipeline before concatenation so Buffer.concat produces a valid
 * single-sample-rate MP3 stream that every player accepts.
 *
 * @since Full Book Audio Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Uses ttsWrapper for TTS synthesis
 * @updated AM06 - Mastered-first merge: all segments at 44.1 kHz before concat
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFile, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import { getStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { buildInternalProxyUrl, fetchInternalProxy } from '@/lib/storage/internalProxyUrl';
import { pickPlayableMediaRef } from '@/lib/services/audio-mastering';
import { masterAudio } from '@/lib/services/audio-mastering/pipeline';
import type { SectionTranslationTTS } from '@/shared/types/translation.types';
import { ttsWrapperService } from './tts/ttsWrapper.service';
import { audioMergerService } from './tts/audioMerger.service';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import { LANGUAGE_MAP } from '@/lib/voice/constants';
import type { Locale } from '@/lib/ai/schemas/types';
import ffmpegStatic from 'ffmpeg-static';
import { MASTERING_PROFILES } from '@/lib/services/audio-mastering/profiles.config';

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = ffmpegStatic ?? 'ffmpeg';

/**
 * Section info for audio merge
 */
interface SectionInfo {
  id: string;
  name: string;
  sectionOrder: number;
  audioPath: string;
  /** True when audioPath already points to a mastered (44.1 kHz) file. */
  isAlreadyMastered: boolean;
}

/**
 * Result of full book audio generation
 */
export interface BookAudioMergeResult {
  audioBuffer: Buffer;
  totalDurationMs: number;
  /** Estimated audio playback duration in milliseconds (from merged file size) */
  totalAudioDurationMs: number;
  sectionCount: number;
  totalSizeBytes: number;
  /** TTS characters for headers (for billing) */
  headerCharacterCount: number;
}

/**
 * Header mode controls whether per-section "Section X – …" intros are spoken.
 * - `with-section-headers`: book title + per-section header before each section.
 * - `title-only`: book title only, sections concatenated without spoken headers.
 */
export type BookAudioHeaderMode = 'with-section-headers' | 'title-only';

/**
 * Language for section headers.
 * Supports all translation locales (de, en, fr, es, it, pt).
 */
export type BookLanguage = string;

/**
 * Section header prefix per locale.
 * Used in formatHeaderText() for localized "Section X - Title" headers.
 */
const SECTION_HEADER_PREFIX: Record<string, string> = {
  de: 'Abschnitt',
  en: 'Section',
  fr: 'Chapitre',
  es: 'Sección',
  it: 'Sezione',
  pt: 'Secção',
};

/**
 * Book Audio Merge Service Class
 */
export class BookAudioMergeService {
  /** Cached 50 ms silence segment at 44.1 kHz / 192 kbps (generated once via ffmpeg). */
  private silence50msBuffer: Buffer | null = null;

  /**
   * Merge all section audios into a single full-book audio file.
   *
   * Prerequisites:
   * - All sections must have completed audio exports
   *
   * Process:
   * 1. Load book title and all sections with audio (sorted by section_order)
   * 2. Generate TTS for book title (first element), master to 44.1 kHz
   * 3. For each section:
   *    a. Generate TTS for header ("Abschnitt X - Title"), master to 44.1 kHz
   *    b. Download existing section audio from storage
   *       - prefer masteredFileId (already 44.1 kHz)
   *       - fall back to original + on-the-fly mastering
   * 4. Merge all audio buffers in order: [BookTitle][Header1][Audio1][Header2][Audio2]...
   * 5. Upload merged audio to storage
   *
   * @param bookId - UUID of the book
   * @param userId - UUID of the user
   * @param language - Language for headers ('de' or 'en')
   * @returns BookAudioMergeResult with merged audio buffer
   * @throws Error if any section is missing audio or process fails
   */
  async mergeBookAudio(
    bookId: string,
    userId: string,
    language: BookLanguage,
    voice: string,
    headerMode: BookAudioHeaderMode
  ): Promise<BookAudioMergeResult> {
    const supabase = this.createServiceClient();

    // 1. Get book title and native language
    const bookTitle = await this.getBookTitle(bookId, userId, supabase, language);
    const nativeLocale = await this.getBookLanguage(bookId, userId, supabase);

    // 2. Get all sections with audio — use translated TTS if language differs from native
    const isTranslated = language !== nativeLocale;
    const sections = isTranslated
      ? await this.getSectionsWithTranslatedAudio(bookId, userId, supabase, language)
      : await this.getSectionsWithAudio(bookId, userId, supabase);

    if (sections.length === 0) {
      throw new Error('No sections with audio found for this book');
    }

    // Buffer layout:
    //   `with-section-headers`: [bookTitle, pause, header1, pause, audio1, header2, pause, audio2, ...]
    //   `title-only`:           [bookTitle, pause, audio1, audio2, ...]
    let totalDurationMs = 0;
    let headerCharacterCount = 0;

    // Pre-generate silence buffers (generateMasteredSilence is cached — fast)
    const [pauseAfterTitle, pauseAfterHeader] = await Promise.all([
      this.generateMasteredSilence(EXPORT_CONFIG.bookAudio.pauseAfterTitleMs),
      headerMode === 'with-section-headers'
        ? this.generateMasteredSilence(EXPORT_CONFIG.bookAudio.pauseAfterSectionHeaderMs)
        : Promise.resolve(null as Buffer | null),
    ]);
    totalDurationMs += EXPORT_CONFIG.bookAudio.pauseAfterTitleMs;

    // Build header text list: [bookTitle, sectionHeader1, ..., sectionHeaderN]
    const headerTexts = [
      bookTitle,
      ...(headerMode === 'with-section-headers'
        ? sections.map((s, i) => this.formatHeaderText(i + 1, s.name, language))
        : []),
    ];

    const CONCURRENCY_TTS = EXPORT_CONFIG.tts.chunkConcurrency;
    const CONCURRENCY_DOWNLOADS = EXPORT_CONFIG.bookAudio.sectionDownloadConcurrency;

    // Phase A: all header TTS calls in parallel batches (Vertex AI concurrency limit)
    const generateHeadersParallel = async () => {
      const results: Array<{ buffer: Buffer; durationMs: number; characterCount: number }> = [];
      for (let i = 0; i < headerTexts.length; i += CONCURRENCY_TTS) {
        const batch = headerTexts.slice(i, i + CONCURRENCY_TTS);
        const batchResults = await Promise.all(
          batch.map(text => this.generateHeaderAudio(text, voice, language))
        );
        results.push(...batchResults);
      }
      return results;
    };

    // Phase B: all section audio downloads in parallel batches (GDrive — independent of TTS quota)
    const downloadSectionsParallel = async () => {
      const rawBuffers: Buffer[] = [];
      for (let i = 0; i < sections.length; i += CONCURRENCY_DOWNLOADS) {
        const batch = sections.slice(i, i + CONCURRENCY_DOWNLOADS);
        const batchResults = await Promise.all(
          batch.map((s, j) => this.downloadSectionAudio(s.audioPath, supabase, i + j + 1, s.name))
        );
        rawBuffers.push(...batchResults);
      }
      return rawBuffers;
    };

    // Run Phase A and Phase B concurrently — header TTS and GDrive downloads are independent
    const [headerResults, rawSectionBuffers] = await Promise.all([
      generateHeadersParallel(),
      downloadSectionsParallel(),
    ]);

    // Accumulate header billing metrics (title + all section headers)
    for (const h of headerResults) {
      headerCharacterCount += h.characterCount;
      totalDurationMs += h.durationMs;
    }

    // Phase C (sequential): master section audios that need it (CPU-intensive via ffmpeg)
    const sectionAudios: Buffer[] = [];
    for (let i = 0; i < sections.length; i++) {
      const rawBuffer = rawSectionBuffers[i];
      const sectionAudio = sections[i].isAlreadyMastered
        ? rawBuffer
        : await this.masterBufferNonFatal(rawBuffer, sections[i].name, i + 1);
      sectionAudios.push(sectionAudio);
    }

    // Assemble buffers in correct playback order
    const audioBuffers: Buffer[] = [headerResults[0].buffer, pauseAfterTitle];

    for (let i = 0; i < sections.length; i++) {
      if (headerMode === 'with-section-headers' && pauseAfterHeader) {
        audioBuffers.push(headerResults[i + 1].buffer, pauseAfterHeader);
        totalDurationMs += EXPORT_CONFIG.bookAudio.pauseAfterSectionHeaderMs;
      }
      audioBuffers.push(sectionAudios[i]);
    }

    // 4. Merge all audio buffers (all are 44.1 kHz — safe for Buffer.concat)
    const mergeResult = audioMergerService.mergeBuffers(audioBuffers, {
      stripId3Tags: true,
      outputTags: {
        title: bookTitle,
        // Keep metadata neutral to avoid platform brand liability / copyright attribution
      },
    });

    // All segments are mastered — use the profile's output bitrate for the
    // duration estimate instead of the 128 kbps default.
    const estimatedAudioDuration = audioMergerService.estimateDuration(
      mergeResult.totalSize,
      MASTERING_PROFILES['tts-narration'].outputBitrateKbps
    );

    return {
      audioBuffer: mergeResult.buffer,
      totalDurationMs: estimatedAudioDuration,
      totalAudioDurationMs: estimatedAudioDuration,
      sectionCount: sections.length,
      totalSizeBytes: mergeResult.totalSize,
      headerCharacterCount,
    };
  }

  /**
   * Get book title from database
   */
  private async getBookTitle(
    bookId: string,
    userId: string,
    supabase: ReturnType<typeof this.createServiceClient>,
    language?: BookLanguage
  ): Promise<string> {
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('title, translations')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single();

    if (bookError || !book) {
      throw new Error(`Failed to fetch book: ${bookError?.message || 'Not found'}`);
    }

    const nativeTitle = (book as any).title || 'Untitled Book';
    const bookTranslations = (book as any).translations as Record<string, any> | null;

    // Use translated title when exporting in a non-native language
    if (language && bookTranslations?.[language]?.title) {
      return bookTranslations[language].title;
    }

    return nativeTitle;
  }

  // REMOVED: uploadBookAudio() — dead code. Upload is handled by the route
  // via StorageAdapter pattern (book-audio/initiate/route.ts line 198-216).

  /**
   * Check if all sections have audio
   *
   * @param bookId - UUID of the book
   * @param userId - UUID of the user
   * @returns Object with availability status and section counts
   */
  async checkAllSectionsHaveAudio(
    bookId: string,
    userId: string
  ): Promise<{
    allHaveAudio: boolean;
    totalSections: number;
    sectionsWithAudio: number;
    missingSections: string[];
  }> {
    const supabase = this.createServiceClient();

    // Get all sections for the book
    const { data: allSections, error: sectionsError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, section_order')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    if (sectionsError || !allSections) {
      throw new Error(`Failed to fetch sections: ${sectionsError?.message}`);
    }

    // Get completed audio exports
    const { data: audioJobs } = await supabase
      .from('sys_jobs_export')
      .select('section_id')
      .eq('book_id', bookId)
      .eq('user_id', userId)
      .eq('export_type', 'section-audio')
      .eq('status', 'COMPLETED');

    const sectionsWithAudioIds = new Set(
      (audioJobs || []).map((job: any) => job.section_id)
    );

    const missingSections = allSections
      .filter((s: any) => !sectionsWithAudioIds.has(s.id))
      .map((s: any) => s.name || `Section ${s.section_order}`);

    return {
      allHaveAudio: missingSections.length === 0,
      totalSections: allSections.length,
      sectionsWithAudio: sectionsWithAudioIds.size,
      missingSections,
    };
  }

  /**
   * Get all sections with completed audio exports, sorted by section_order.
   *
   * AM05: prefers masteredFileId from the job's own metadata (written atomically
   * by markJobCompleted). Falls back to the original storage ref for old jobs
   * that predate AM05 or where mastering failed.
   *
   * isAlreadyMastered reflects whether the resolved file is already at 44.1 kHz
   * so the merge loop can skip the on-the-fly mastering step.
   */
  private async getSectionsWithAudio(
    bookId: string,
    userId: string,
    supabase: ReturnType<typeof this.createServiceClient>
  ): Promise<SectionInfo[]> {
    const { data: sections, error: sectionsError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, section_order')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    if (sectionsError || !sections) {
      throw new Error(`Failed to fetch sections: ${sectionsError?.message}`);
    }

    // Get completed audio exports (most recent first) — used as fallback source.
    const { data: audioJobs, error: jobsError } = await supabase
      .from('sys_jobs_export')
      .select('section_id, metadata')
      .eq('book_id', bookId)
      .eq('user_id', userId)
      .eq('export_type', 'section-audio')
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false });

    if (jobsError) {
      throw new Error(`Failed to fetch audio jobs: ${jobsError.message}`);
    }

    // Index jobs by section_id for O(1) fallback lookup (most recent wins).
    const jobMap = new Map<string, (typeof audioJobs)[number]>();
    for (const job of audioJobs || []) {
      if (job.section_id && !jobMap.has(job.section_id)) {
        jobMap.set(job.section_id, job);
      }
    }

    // Build audioMap: prefer masteredFileId (44.1 kHz) when present.
    const audioMap = new Map<string, { url: string; mastered: boolean }>();
    for (const section of sections as any[]) {
      const job = jobMap.get(section.id);
      if (!job) continue;

      const rawMeta = job.metadata as Record<string, any> | null;
      const masteredFileId = typeof rawMeta?.masteredFileId === 'string' ? rawMeta.masteredFileId : null;

      if (masteredFileId) {
        logger.debug('[bookAudioMerge] native section using mastered audio', {
          context: 'bookAudioMerge',
          metadata: { sectionId: section.id, source: 'mastered', fileId: masteredFileId },
        });
        audioMap.set(section.id, { url: buildInternalProxyUrl(masteredFileId), mastered: true });
      } else {
        const ref = getStorageRef(job.metadata as ExportJobMetadata | null);
        const jobFileId = ref?.provider === 'google_drive' ? ref.fileId : null;
        if (!jobFileId) continue;

        logger.debug('[bookAudioMerge] native section using original audio from job (will master on-the-fly)', {
          context: 'bookAudioMerge',
          metadata: { sectionId: section.id, source: 'original-from-job', fileId: jobFileId },
        });
        audioMap.set(section.id, { url: buildInternalProxyUrl(jobFileId), mastered: false });
      }
    }

    // Filter sections that have audio and build result
    const sectionsWithAudio: SectionInfo[] = [];

    for (const section of sections as any[]) {
      const audioInfo = audioMap.get(section.id);
      if (audioInfo) {
        sectionsWithAudio.push({
          id: section.id,
          name: section.name || `Section ${section.section_order}`,
          sectionOrder: section.section_order,
          audioPath: audioInfo.url,
          isAlreadyMastered: audioInfo.mastered,
        });
      }
    }

    // Verify all sections have audio
    if (sectionsWithAudio.length !== sections.length) {
      const missing = sections.length - sectionsWithAudio.length;
      throw new Error(
        `Cannot merge: ${missing} section(s) are missing audio. Please generate audio for all sections first.`
      );
    }

    return sectionsWithAudio;
  }

  /**
   * Format the header text for TTS
   *
   * @param sectionNumber - 1-based section number
   * @param title - Section title
   * @param language - 'de' or 'en'
   * @returns Formatted header text
   */
  private formatHeaderText(
    sectionNumber: number,
    title: string,
    language: BookLanguage
  ): string {
    const prefix = SECTION_HEADER_PREFIX[language] ?? SECTION_HEADER_PREFIX['en'];
    return `${prefix} ${sectionNumber} - ${title}`;
  }

  /**
   * Generate TTS audio for book title or section header, then master to 44.1 kHz.
   *
   * Routes through the Gemini single-voice path. The language is passed
   * explicitly: headers are very short ("Kapitel 3 - …"), where auto-detection is
   * least reliable. Locales without a Gemini language code stay auto-detected.
   * Mastering is non-fatal: on failure the raw 24 kHz TTS buffer is returned,
   * which may cause a sample-rate mismatch if the section audios are mastered.
   * The user can retry by regenerating the full-book audio.
   */
  private async generateHeaderAudio(
    text: string,
    voice: string,
    language: BookLanguage
  ): Promise<{ buffer: Buffer; durationMs: number; characterCount: number }> {
    const result = await ttsWrapperService.synthesize({
      text,
      voice,
      modelName: EXPORT_CONFIG.bookAudio.headerTtsModel,
      format: 'mp3',
      speed: 1.0,
      region: 'eu', // EU processing
      languageCode: LANGUAGE_MAP[language as Locale],
    });

    let masteredBuffer = result.buffer;
    try {
      const masterResult = await masterAudio(result.buffer, 'tts-narration');
      masteredBuffer = masterResult.buffer;
    } catch (err) {
      logger.warn('[bookAudioMerge] header mastering failed — using raw TTS buffer', {
        context: 'bookAudioMerge',
        error: err instanceof Error ? err.message : String(err),
      });
    }

    return {
      buffer: masteredBuffer,
      durationMs: result.durationMs,
      characterCount: result.characterCount,
    };
  }

  /**
   * Download section audio via GDrive proxy URL.
   *
   * @param audioUrl - GDrive proxy URL (from getSectionsWithAudio)
   */
  private async downloadSectionAudio(
    audioUrl: string,
    supabase: ReturnType<typeof this.createServiceClient>,
    sectionNumber: number,
    sectionName: string
  ): Promise<Buffer> {
    // Internal-proxy route requires `X-Internal-Proxy-Secret` header —
    // `fetchInternalProxy` injects it transparently.
    const response = await fetchInternalProxy(audioUrl);

    if (!response.ok) {
      throw new Error(
        `Failed to download audio for Section ${sectionNumber} "${sectionName}": HTTP ${response.status}`
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  /**
   * Get book language from database
   */
  private async getBookLanguage(
    bookId: string,
    userId: string,
    supabase: ReturnType<typeof this.createServiceClient>
  ): Promise<string> {
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single();

    if (bookError || !book) {
      return 'de'; // Fallback
    }

    const bookData = (book as any).book_data as { book?: { language?: string } } | null;
    return bookData?.book?.language || 'de';
  }

  /**
   * Get sections with translated TTS audio from translations JSONB column.
   * Used when exporting book audio in a non-native language.
   */
  private async getSectionsWithTranslatedAudio(
    bookId: string,
    userId: string,
    supabase: ReturnType<typeof this.createServiceClient>,
    locale: string
  ): Promise<SectionInfo[]> {
    // Get sections with translations column
    const { data: sections, error: sectionsError } = await supabase
      .from('cnt_book_sections')
      .select('id, name, section_order, translations')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    if (sectionsError || !sections) {
      throw new Error(`Failed to fetch sections: ${sectionsError?.message}`);
    }

    const sectionsWithAudio: SectionInfo[] = [];

    for (const section of sections as any[]) {
      const translations = section.translations as Record<string, any> | null;
      const localeData = translations?.[locale];

      if (!localeData?.ttsAudio?.storagePath) {
        throw new Error(
          `Cannot merge: Section "${section.name || section.section_order}" is missing translated TTS audio for locale "${locale}". Please generate TTS for all sections first.`
        );
      }

      // Use translated section name if available
      const sectionName = localeData.name || section.name || `Section ${section.section_order}`;

      // AM05: prefer mastered over original via the canonical helper.
      const ttsAudio = localeData.ttsAudio as SectionTranslationTTS;
      const playable = pickPlayableMediaRef(ttsAudio);
      if (!playable || playable.kind !== 'gdrive') {
        throw new Error(
          `Cannot merge: Section "${sectionName}" — could not resolve a playable media reference for locale "${locale}".`
        );
      }
      const isMastered = !!ttsAudio.masteredStoragePath;
      const audioUrl = buildInternalProxyUrl(playable.fileId);

      if (!audioUrl) {
        throw new Error(
          `Cannot merge: Could not resolve audio URL for Section "${sectionName}" in locale "${locale}".`
        );
      }

      logger.debug('[bookAudioMerge] translated section source resolved', {
        context: 'bookAudioMerge',
        metadata: {
          sectionId: section.id,
          source: isMastered ? 'mastered' : 'original',
          fileId: playable.fileId,
        },
      });

      sectionsWithAudio.push({
        id: section.id,
        name: sectionName,
        sectionOrder: section.section_order,
        audioPath: audioUrl,
        isAlreadyMastered: isMastered,
      });
    }

    return sectionsWithAudio;
  }

  /**
   * Generate a silence buffer at 44.1 kHz / 192 kbps via ffmpeg.
   *
   * The 50 ms base segment is generated once and cached for the lifetime of
   * this service instance. Longer durations are produced by repeating the
   * segment. This keeps all silence frames at the same sample rate as the
   * mastered audio segments so Buffer.concat yields a valid single-rate stream.
   */
  private async generateMasteredSilence(durationMs: number): Promise<Buffer> {
    if (!this.silence50msBuffer) {
      const id = randomUUID();
      const outPath = join(tmpdir(), `scribomate_sil_${id}.mp3`);
      try {
        await execFileAsync(
          FFMPEG_BIN,
          [
            '-y',
            '-f', 'lavfi',
            '-i', 'anullsrc=r=44100:cl=mono',
            '-t', '0.05',
            '-b:a', '192k',
            '-write_xing', '0',
            '-f', 'mp3',
            outPath,
          ],
          { timeout: 10_000 }
        );
        this.silence50msBuffer = await readFile(outPath);
      } finally {
        await unlink(outPath).catch(() => {});
      }
    }

    const segmentMs = 50;
    const count = Math.max(1, Math.ceil(durationMs / segmentMs));
    return Buffer.concat(Array.from({ length: count }, () => this.silence50msBuffer!));
  }

  /**
   * Master an audio buffer to 44.1 kHz / −16 LUFS. Non-fatal: on failure the
   * original buffer is returned so the merge is not blocked.
   */
  private async masterBufferNonFatal(
    buffer: Buffer,
    sectionName: string,
    sectionNumber: number
  ): Promise<Buffer> {
    try {
      const result = await masterAudio(buffer, 'tts-narration');
      logger.debug('[bookAudioMerge] on-the-fly mastering for unmastered section', {
        context: 'bookAudioMerge',
        metadata: {
          sectionNumber,
          sectionName,
          inputLufs: result.measurement.inputLufs,
          outputLufs: result.measurement.outputLufs,
        },
      });
      return result.buffer;
    } catch (err) {
      logger.warn('[bookAudioMerge] on-the-fly mastering failed — using original buffer', {
        context: 'bookAudioMerge',
        metadata: { sectionNumber, sectionName },
        error: err instanceof Error ? err.message : String(err),
      });
      return buffer;
    }
  }

  /**
   * Create Supabase client with service role key
   */
  private createServiceClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase credentials');
    }

    return createClient<Database>(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
}

// Export singleton instance
export const bookAudioMergeService = new BookAudioMergeService();
