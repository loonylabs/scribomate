/**
 * Audio Export Service
 *
 * Handles audio generation from book sections using tts-middleware.
 * Supports async export via job queue with Supabase Storage upload.
 * Automatically handles long content by chunking and merging audio.
 *
 * @since Audio Export Feature v1.0
 * @updated TTS Chunking Feature v1.0 - Added support for content > 4096 chars
 * @updated Audio/Export Refactoring v1.0 - Uses ttsWrapper for TTS synthesis
 */

import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { ttsWrapperService } from './tts/ttsWrapper.service';
import { textChunkerService } from './tts/textChunker.service';
import { audioMergerService } from './tts/audioMerger.service';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';

/**
 * Audio generation result
 */
export interface AudioGenerationResult {
  audioBuffer: Buffer;
  durationMs: number;
  /** Audio playback duration in milliseconds */
  audioDurationMs: number;
  characterCount: number;
  format: string;
  voice: string;
  /** Number of TTS requests made (1 if no chunking needed) */
  chunkCount: number;
}

/**
 * Audio upload result
 */
export interface AudioUploadResult {
  url: string;
  fileSize: number;
}

/**
 * Section content for audio generation
 */
interface SectionContent {
  id: string;
  name: string;
  content: string;
  bookId: string;
}

/**
 * TTS options for audio generation
 *
 * For native Google TTS:
 * - voice: Full Google voice ID (e.g., 'de-DE-Neural2-G', 'en-US-Chirp3-HD-Aoede')
 * - Language is extracted from the voice ID (first two parts: 'de-DE', 'en-US')
 *
 * For EdenAI providers (OpenAI, ElevenLabs, etc.):
 * - voice: Provider-specific voice ID (e.g., 'nova' for OpenAI, 'Aria' for ElevenLabs)
 * - modelName: Full model identifier from cfg_models (e.g., 'edenai/openai-tts')
 * - edenaiProvider: Sub-provider name (e.g., 'openai', 'elevenlabs')
 * - edenaiSettings: Provider-specific settings (e.g., { "openai": "de_nova" })
 */
export interface TTSGenerationOptions {
  voice: string;
  /** Model name from cfg_models (e.g., 'google/tts-chirp3', 'edenai/openai-tts', 'gemini/tts-flash-kinderbuch') */
  modelName?: string;
  /** EdenAI sub-provider (e.g., 'openai', 'elevenlabs') */
  edenaiProvider?: string;
  /** EdenAI voice settings */
  edenaiSettings?: Record<string, string>;
  /** EdenAI voice_id for specific voice selection (e.g., 'Aria' for ElevenLabs) */
  edenaiVoiceId?: string;
  /** Fish Audio model (e.g., 's1') */
  fishAudioModel?: string;
  /** Gemini style prompt for styled narration - extracted from DB capabilities.geminiStylePrompt */
  geminiStylePrompt?: string;
  /** Gemini model ID (e.g., 'gemini-2.5-flash-preview-tts') - extracted from DB capabilities.geminiModel */
  geminiModel?: string;
  /** BCP-47 language of the text (e.g. 'de-DE'), sent explicitly on the Gemini single-voice path */
  languageCode?: string;
  /** Verbatim middleware providerOptions for Azure/Cartesia/ElevenLabs — from cfg_models.capabilities.providerOptions */
  providerOptions?: Record<string, unknown>;
}

/**
 * Content overrides for translated audio generation.
 * When provided, the service uses the given content instead of fetching from DB.
 */
export interface AudioContentOverrides {
  /** Text content to synthesize (skips DB fetch) */
  contentOverride?: string;
  /** Name/title for audio metadata tags */
  nameOverride?: string;
  /** Storage subfolder (e.g. 'en' for translated audio) — path becomes {userId}/{bookId}/audio/{subfolder}/{sectionId}.mp3 */
  storageSubfolder?: string;
}

/**
 * Default TTS configuration
 * Uses German Neural2 female voice as default
 */
const DEFAULT_TTS_CONFIG: TTSGenerationOptions = {
  voice: 'de-DE-Neural2-G',
};

/**
 * Audio Export Service Class
 * Encapsulates all audio generation logic
 */
export class AudioExportService {
  /**
   * Generate audio from section content
   *
   * Automatically handles long content by:
   * 1. Splitting text into chunks (3000-3900 chars) at sentence boundaries
   * 2. Generating audio for each chunk via TTS provider
   * 3. Merging all audio chunks into a single MP3 file
   *
   * @param sectionId - UUID of the section
   * @param userId - UUID of the user (for audit)
   * @param bookId - UUID of the book
   * @param options - TTS options (voice, language)
   * @returns Promise<AudioGenerationResult> - Audio buffer and metadata
   * @throws Error if section not found or TTS fails
   */
  async generateSectionAudio(
    sectionId: string,
    userId: string,
    bookId: string,
    options?: Partial<TTSGenerationOptions>,
    overrides?: AudioContentOverrides
  ): Promise<AudioGenerationResult> {
    // Merge with defaults
    const ttsConfig = { ...DEFAULT_TTS_CONFIG, ...options };

    // 1. Fetch section content (or use override for translated content)
    let section: SectionContent;
    if (overrides?.contentOverride) {
      section = {
        id: sectionId,
        name: overrides.nameOverride || 'Translated Section',
        content: overrides.contentOverride,
        bookId,
      };
    } else {
      section = await this.fetchSectionContent(sectionId, userId, bookId);
    }

    if (!section.content || section.content.trim().length === 0) {
      throw new Error('Section has no content to convert to audio');
    }

    // 2. Split content into duration-based chunks (quality gate: max 65s per chunk)
    const chunkResult = textChunkerService.splitIntoDurationChunks(section.content);

    // Validate chunks
    const validation = textChunkerService.validateChunks(chunkResult.chunks);
    if (!validation.valid) {
      throw new Error(
        `Failed to chunk content: ${validation.errors.join(', ')}`
      );
    }

    // 3. Use native Google TTS provider
    // Voice ID format: {lang}-{region}-{type}-{variant} (e.g., 'de-DE-Neural2-G')
    // Region is set to 'eu' to keep processing in the EU (Chirp3-HD/Studio require EU multi-region)

    // 4. Generate audio for each chunk with per-chunk retry, up to chunkConcurrency
    // requests in parallel. retry:true in tts-middleware handles HTTP errors;
    // "no audio data" is an application-level error (HTTP 200, empty body) that
    // the middleware does not retry — so we add our own backoff from EXPORT_CONFIG.
    const retryDelays = EXPORT_CONFIG.tts.chunkRetryDelaysMs;
    const CONCURRENCY = EXPORT_CONFIG.tts.chunkConcurrency;

    const commonArgs = {
      voice: ttsConfig.voice,
      format: 'mp3' as const,
      speed: 1.0,
      region: 'eu' as const,
      modelName: ttsConfig.modelName,
      edenaiProvider: ttsConfig.edenaiProvider,
      edenaiSettings: ttsConfig.edenaiSettings,
      edenaiVoiceId: ttsConfig.edenaiVoiceId,
      fishAudioModel: ttsConfig.fishAudioModel,
      geminiStylePrompt: ttsConfig.geminiStylePrompt,
      geminiModel: ttsConfig.geminiModel,
      languageCode: ttsConfig.languageCode,
      providerOptions: ttsConfig.providerOptions,
    };

    const synthesizeWithRetry = async (chunk: string) => {
      let lastError: unknown;
      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        try {
          return await ttsWrapperService.synthesize({ text: chunk, ...commonArgs });
        } catch (err) {
          lastError = err;
          if (attempt < retryDelays.length) {
            await new Promise(res => setTimeout(res, retryDelays[attempt]));
          }
        }
      }
      throw lastError;
    };

    const audioBuffers: Buffer[] = [];
    let totalDurationMs = 0;
    let totalAudioDurationMs = 0;
    let totalCharacters = 0;

    for (let i = 0; i < chunkResult.chunks.length; i += CONCURRENCY) {
      const batch = chunkResult.chunks.slice(i, i + CONCURRENCY);
      const results = await Promise.all(batch.map(synthesizeWithRetry));
      for (const result of results) {
        audioBuffers.push(result.buffer);
        totalDurationMs += result.durationMs;
        totalAudioDurationMs += result.audioDurationMs;
        totalCharacters += result.characterCount;
      }
    }

    // 5. Merge audio chunks into single MP3
    const mergeResult = audioMergerService.mergeBuffers(audioBuffers, {
      stripId3Tags: true,
      outputTags: {
        title: section.name,
        // Keep metadata neutral to avoid platform brand liability / copyright attribution
      },
    });

    return {
      audioBuffer: mergeResult.buffer,
      durationMs: totalDurationMs,
      audioDurationMs: totalAudioDurationMs,
      characterCount: totalCharacters,
      format: 'mp3',
      voice: ttsConfig.voice,
      chunkCount: chunkResult.chunkCount,
    };
  }

  // REMOVED: uploadAudioToStorage() — dead code. Upload is handled by the route
  // via StorageAdapter pattern (section-audio/initiate/route.ts line 202-224).

  /**
   * Fetch section content from database
   *
   * @param sectionId - UUID of section
   * @param userId - UUID of user
   * @param bookId - UUID of book
   * @returns SectionContent with prioritized content
   * @throws Error if section not found
   */
  private async fetchSectionContent(
    sectionId: string,
    userId: string,
    bookId: string
  ): Promise<SectionContent> {
    const supabase = this.createServiceClient();

    // Fetch section with book ownership check
    const { data: section, error: sectionError } = await (
      supabase.from('cnt_book_sections')
    )
      .select(
        `
        id,
        name,
        selected_draft,
        rewrite,
        book_id,
        cnt_books!inner(user_id)
      `
      )
      .eq('id', sectionId)
      .eq('book_id', bookId)
      .single();

    if (sectionError || !section) {
      throw new Error(
        `Section not found: ${sectionError?.message || 'Unknown error'}`
      );
    }

    // Verify ownership
    if ((section as any).cnt_books?.user_id !== userId) {
      throw new Error('Unauthorized: Section does not belong to user');
    }

    // Get prioritized content using shared utility
    const content = getPrioritizedSectionContent(section as any);

    return {
      id: section.id,
      name: section.name || 'Untitled Section',
      content,
      bookId: section.book_id,
    };
  }

  /**
   * Check if section content has changed since last audio export
   *
   * @param sectionId - UUID of section
   * @param bookId - UUID of book
   * @param lastExportedAt - Timestamp of last audio export
   * @returns boolean - true if content changed
   */
  async hasContentChanged(
    sectionId: string,
    bookId: string,
    lastExportedAt: string
  ): Promise<boolean> {
    const supabase = this.createServiceClient();

    // Check if section was updated after last export
    const { data: changedSection } = await (
      supabase.from('cnt_book_sections')
    )
      .select('id')
      .eq('id', sectionId)
      .eq('book_id', bookId)
      .gt('updated_at', lastExportedAt)
      .limit(1);

    return (changedSection && changedSection.length > 0) ?? false;
  }

  /**
   * Create Supabase client with service role key
   * Used for backend operations that bypass RLS
   *
   * @returns Supabase client with service role key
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
export const audioExportService = new AudioExportService();
