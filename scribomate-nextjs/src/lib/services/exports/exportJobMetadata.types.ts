/**
 * Export Job Metadata Types
 *
 * Type-safe definitions for the metadata JSONB column in sys_jobs_export.
 * Each export type has its own metadata structure stored in the metadata field.
 *
 * @since Export Refactoring v2.0 - JSONB metadata
 * @since GDSA02 - Added StorageMetadata support for hybrid storage
 */

import type { StorageMetadata } from '@/lib/storage';

/**
 * Audio export metadata (section-audio, book-audio)
 */
export interface AudioExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  /**
   * Bare GDrive fileId of the mastered MP3 (AM04 auto-mastering).
   * Present when auto-mastering succeeded in the same job. Used by the
   * internal proxy and bookAudioMerge to prefer the mastered file without
   * relying on the (non-fatal) translations write-back.
   *
   * Always a GDrive fileId — mastering is only performed when the storage
   * provider is Google Drive; Supabase-backed jobs never set this field.
   */
  masteredFileId?: string;
  audio: {
    /** API response time in milliseconds (legacy, not actual audio length) */
    duration_ms?: number;
    /** Audio playback duration in milliseconds */
    audio_duration_ms?: number;
    /** Audio format (e.g., 'mp3', 'wav') */
    format?: string;
    /** TTS model used (e.g., 'google/tts-neural2') */
    tts_model?: string;
    /** Voice ID used (e.g., 'de-DE-Neural2-G') */
    tts_voice?: string;
    /** Number of characters processed */
    character_count?: number;
    /**
     * Header mode for book-audio exports.
     * - `with-section-headers`: book title intro + per-section "Section X – …" header
     * - `title-only`: book title intro only, sections concatenated without spoken headers
     * Absent on legacy/section-audio jobs.
     */
    header_mode?: 'with-section-headers' | 'title-only';
  };
}

/**
 * Image export metadata (section-image, character-image)
 */
export interface ImageExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  image: {
    /** Image width in pixels */
    width?: number;
    /** Image height in pixels */
    height?: number;
    /** Image format (e.g., 'png', 'jpeg') */
    format?: string;
    /** Generation prompt used */
    prompt?: string;
    /** Image generation model (e.g., 'imagen-3.0') */
    model?: string;
    /** Reference image used (for single-character consistency) */
    reference_image_path?: string;
    /** Reference images used (for multi-character consistency) */
    reference_image_paths?: string[];
    /** Storage path in Supabase bucket (userId/bookId/filename.ext) */
    storage_path?: string;
    /**
     * Moment ID for multi-image sections.
     * References a specific moment in book_data.illustration.sections[sectionId].moments[].id
     */
    moment_id?: string;
    /**
     * Section ID for the image.
     * References a specific section in cnt_book_sections.
     */
    section_id?: string;
    /**
     * Character ID for single-character illustration.
     * References character in book_data.illustration.characters[].id
     */
    character_id?: string;
    /**
     * Character IDs for multi-character illustration.
     * References characters in book_data.illustration.characters[].id
     */
    character_ids?: string[];
    /**
     * Character name for display purposes.
     */
    character_name?: string;
    /**
     * Optimized prompt from LLM preprocessing (without style reference headers).
     * Used for prompt reuse on regeneration to save LLM credits.
     */
    optimized_prompt?: string;
    /**
     * Aspect ratio used for image generation (e.g., '1:1', '16:9', '9:16').
     */
    aspect_ratio?: string;
    /**
     * World ID for shared entity-level storage (series characters).
     * Only present for character-image export type with entity-backed characters.
     */
    world_id?: string;
    /**
     * Entity ID in cnt_entities (series characters).
     * Only present for character-image export type with entity-backed characters.
     */
    entity_id?: string;
    /**
     * Storage path of the source image this variant was created from.
     * Only present for image variants (section-image-variant export type).
     */
    variant_of?: string;
    /**
     * User-provided edit prompt describing the desired variation.
     * Only present for image variants (section-image-variant export type).
     */
    variant_prompt?: string;
    /**
     * Outfit ID this image was generated for (multi-outfit support).
     */
    outfit_id?: string;
    /**
     * Origin of the image — distinguishes user uploads from AI-generated images.
     * Records without this field are treated as 'generated' (legacy default).
     * @since R20 (2026-04-15)
     */
    source?: 'upload' | 'generated';
  };
}

/**
 * PDF export metadata
 */
export interface PDFExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  pdf: {
    /** Number of pages in PDF */
    page_count?: number;
    /** PDF format version (e.g., '1.7') */
    format_version?: string;
  };
}

/**
 * Video export metadata (moment-video)
 */
export interface VideoExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  video: {
    /** Video duration in seconds */
    duration_seconds?: number;
    /** Video format (e.g., 'mp4') */
    format?: string;
    /** Video aspect ratio (e.g., '16:9') */
    aspect_ratio?: string;
    /** TTV model used (e.g., 'veo-3.0-fast-generate-001') */
    model?: string;
    /** Generation prompt used */
    prompt?: string;
    /** Reference image storage path (moment image used as first frame) */
    reference_image_path?: string;
    /** Storage path in Supabase bucket */
    storage_path?: string;
    /**
     * Moment ID for the video.
     * References a specific moment in book_data.illustration.sections[sectionId].moments[].id
     */
    moment_id?: string;
    /** Section ID containing the moment */
    section_id?: string;
    /** Whether audio was generated */
    has_audio?: boolean;
  };
}

/**
 * Story video teaser export metadata (story-video-teaser — sub-range Remotion render + ffmpeg fades)
 */
export interface StoryVideoTeaserExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  storyVideoTeaser: {
    /** Teaser duration in seconds */
    duration_seconds?: number;
    /** Number of scenes in the full video (not just the teaser range) */
    scene_count?: number;
    /** Aspect ratio (e.g., '16:9') */
    aspect_ratio?: string;
    /** Start time of the teaser in the original video (seconds) */
    teaser_start_seconds?: number;
    /** End time of the teaser in the original video (seconds) */
    teaser_end_seconds?: number;
    /** Export language locale code (e.g. 'de', 'en'). Omitted = native language. */
    language?: string;
  };
}

/**
 * Story video export metadata (story-video — full Remotion server render)
 */
export interface StoryVideoExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  storyVideo: {
    /** Video duration in seconds */
    duration_seconds?: number;
    /** Number of scenes rendered */
    scene_count?: number;
    /** Aspect ratio (e.g., '16:9') */
    aspect_ratio?: string;
    /** Storage path in Supabase bucket */
    storage_path?: string;
    /** Export language locale code (e.g. 'de', 'en'). Omitted = native language. */
    language?: string;
  };
}

/**
 * Thumbnail export metadata
 */
export interface ThumbnailExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  thumbnail: {
    /** TTI prompt used for image generation */
    prompt?: string;
    /** Concept description from LLM */
    thumbnail_concept?: string;
    /** Aspect ratio (e.g., '16:9', '1:1') */
    aspect_ratio?: string;
    /** Thumbnail style reference IDs */
    thumbnail_reference_ids?: string[];
    /** Character reference IDs used */
    character_reference_ids?: string[];
    /** LLM model used for prompt generation */
    llm_model?: string;
    /** TTI model used for image generation */
    tti_model?: string;
    /** Optional user hint */
    user_hint?: string;
    /** Preset ID used (e.g., 'youtube-thumbnail', 'book-cover') */
    preset_id?: string;
    /** Title text for text overlay space reservation */
    title_text?: string;
    /** Subtitle text for text overlay space reservation */
    subtitle_text?: string;
    /** Explicit text styling config (position, colors, size, background) */
    text_config?: Record<string, unknown>;
  };
}

/**
 * Thumbnail compose export metadata (thumbnail-compose)
 * Stores metadata for client-rendered compose thumbnails (no AI cost).
 */
export interface ThumbnailComposeExportMetadata {
  /** Storage metadata */
  storage?: StorageMetadata;
  thumbnailCompose: {
    /** Aspect ratio (e.g., '16:9', '1:1') */
    aspect_ratio?: string;
    /** Platform preset ID used (e.g., 'youtube-thumbnail') */
    preset_id?: string;
    /** Overlay preset ID (e.g., 'banner-bottom') */
    overlay_preset_id?: string;
    /** Overlay color hex */
    overlay_color?: string;
    /** Overlay opacity 0..1 */
    overlay_opacity?: number;
    /** Title text */
    title_text?: string;
    /** Subtitle text */
    subtitle_text?: string;
    /** Text styling config */
    text_config?: Record<string, unknown>;
    /** Storage path of the source image */
    source_image_path?: string;
  };
}

/**
 * Karaoke timestamps export metadata (karaoke-timestamps)
 * Stores word-level timestamps extracted via Whisper STT.
 */
export interface KaraokeTimestampsExportMetadata {
  /** Storage metadata (not used — timestamps in cnt_book_sections JSONB) */
  storage?: StorageMetadata;
  karaoke: {
    /** Whisper model used for extraction */
    model: string;
    /** Total number of word timestamps extracted across all sections */
    totalWords: number;
    /** Number of sections processed */
    sectionCount: number;
  };
}

/**
 * Translation export metadata (section-translation — batch AI translation)
 */
export interface TranslationExportMetadata {
  /** Storage metadata (not used — translations stored in section JSONB) */
  storage?: StorageMetadata;
  translation: {
    /** Source language (e.g. 'de') */
    sourceLocale: string;
    /** Target language (e.g. 'en') */
    targetLocale: string;
    /** Number of sections translated in this job */
    sectionsTranslated: number;
    /** Total characters processed */
    totalCharacters: number;
    /** AI model used for translation */
    model: string;
  };
}

/**
 * Translated section audio export metadata (translated-section-audio — batch TTS for translations)
 */
export interface TranslatedSectionAudioExportMetadata {
  /** Storage metadata */
  storage?: StorageMetadata;
  translatedAudio: {
    /** Target language (e.g. 'en') */
    targetLocale: string;
    /** TTS model used */
    ttsModel: string;
    /** TTS voice used */
    ttsVoice: string;
    /** Number of sections processed */
    sectionsProcessed: number;
    /** Total characters processed */
    totalCharacters: number;
    /** Total audio duration in milliseconds */
    totalAudioDurationMs: number;
  };
}

/**
 * EPUB export metadata
 */
export interface EPUBExportMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  epub: {
    /** Number of pages in EPUB */
    page_count?: number;
    /** EPUB format version (e.g., '3.0') */
    format_version?: string;
    /** Layout type (always 'fixed-layout' for KDP) */
    layout_type?: 'fixed-layout';
    /** Whether cover image is included */
    cover_included?: boolean;
  };
}

/**
 * User video upload metadata (user-video — user-provided video files)
 */
export interface UserVideoUploadMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  userVideo: {
    /** Display name (user-provided or derived from filename) */
    name: string;
    /** Video duration in seconds (from client-side extraction) */
    duration_seconds: number;
    /** Video format (always 'mp4' for v1) */
    format: string;
    /** Scope: 'global' = across all books, 'book' = specific book only */
    scope: 'global' | 'book';
    /** Original filename as uploaded */
    original_filename: string;
  };
}

/**
 * User-uploaded audio metadata (user-audio)
 * Represents audio files uploaded by the user (SFX, recordings, etc.)
 */
export interface UserAudioUploadMetadata {
  /** Storage metadata (Story GDSA02) */
  storage?: StorageMetadata;
  userAudio: {
    /** Display name (user-provided or derived from filename) */
    name: string;
    /** Audio duration in seconds (from client-side extraction) */
    duration_seconds: number;
    /** Audio format (mp3, wav, etc.) */
    format: string;
    /** Scope: 'global' = across all books, 'book' = specific book only */
    scope: 'global' | 'book';
    /** Original filename as uploaded */
    original_filename: string;
  };
}

/**
 * Voice timeline export metadata (voice-timeline — pre-step TTS + Whisper)
 */
export interface VoiceTimelineExportMetadata {
  /** Storage metadata */
  storage?: StorageMetadata;
  voiceTimeline: {
    /** Section ID */
    sectionId: string;
    /** Number of unique voices processed */
    voiceCount: number;
    /** Total characters processed per voice */
    totalCharacters: number;
    /** Total TTS API calls made */
    totalTTSCalls: number;
  };
}

/**
 * Audio mastering export metadata (audio-master).
 *
 * Stores the mastering result alongside `metadata.storage` (which points to
 * the mastered MP3 in GDrive). The full LUFS measurement is preserved for
 * debugging / re-master comparisons.
 *
 * @since AM02 (Audio Mastering Job Integration)
 */
export interface AudioMasterExportMetadata {
  /** Storage metadata — points to the MASTERED file (next to the original in the same folder). */
  storage?: StorageMetadata;
  audioMaster: {
    /** Profile used (e.g. 'tts-narration', 'tts-dialog', 'user-upload'). */
    profile: 'tts-narration' | 'tts-dialog' | 'user-upload';
    /** Locale of the section translation that was mastered. */
    locale: string;
    /** Pipeline version that produced this result (e.g. 'v1.0'). */
    masteringVersion: string;
    /** Source storage path of the original audio at mastering time (for atomic concurrency check + audit). */
    sourceStoragePath: string;
    /** Previous mastering version (if this was a re-master), for audit. */
    previousVersion?: string | null;
    /** Loudness measurement input → output. */
    measurement?: {
      inputLufs: number;
      outputLufs: number;
      inputPeak: number;
      outputPeak: number;
      inputLra: number;
      outputLra: number;
      durationSec: number;
    };
  };
}

/**
 * Audio asset export metadata (audio-asset-sfx, audio-asset-music)
 * Represents admin-managed audio assets available to all authenticated users.
 */
export interface AudioAssetExportMetadata {
  /** Storage metadata */
  storage?: StorageMetadata;
  audioAsset: {
    /** Display name shown in picker (e.g., "Dramatic Thunder") */
    displayName: string;
    /** Category for filtering (e.g., "impacts", "cinematic") */
    category: string;
    /** Audio duration in seconds */
    durationSeconds?: number;
    /** How this asset was created */
    source: 'generated' | 'uploaded';
    /** AI generation prompt (only for source='generated') */
    prompt?: string;
    /** TTA provider used (only for source='generated') */
    provider?: string;
    /** TTA model used (only for source='generated') */
    model?: string;
    /** Audio format (e.g., 'mp3', 'wav') */
    format?: string;
    /** Optional tags for search/filter */
    tags?: string[];
    /** Storage path within bucket (e.g., "impacts/dramatic-thunder.mp3") */
    storagePath: string;
  };
}

/**
 * Storage-only metadata (for jobs that only have storage info)
 */
export interface StorageOnlyMetadata {
  /** Storage metadata (Story GDSA02) */
  storage: StorageMetadata;
}

/**
 * Union type for all export metadata
 */
export type ExportJobMetadata =
  | AudioExportMetadata
  | ImageExportMetadata
  | PDFExportMetadata
  | EPUBExportMetadata
  | VideoExportMetadata
  | StoryVideoExportMetadata
  | StoryVideoTeaserExportMetadata
  | ThumbnailExportMetadata
  | ThumbnailComposeExportMetadata
  | KaraokeTimestampsExportMetadata
  | TranslationExportMetadata
  | TranslatedSectionAudioExportMetadata
  | UserVideoUploadMetadata
  | UserAudioUploadMetadata
  | VoiceTimelineExportMetadata
  | AudioAssetExportMetadata
  | AudioMasterExportMetadata
  | StorageOnlyMetadata
  | Record<string, never>; // Empty object for types without metadata

/**
 * Type guard: Check if metadata is audio
 */
export function isAudioMetadata(metadata: ExportJobMetadata): metadata is AudioExportMetadata {
  return 'audio' in metadata && typeof metadata.audio === 'object';
}

/**
 * Type guard: Check if metadata is image
 */
export function isImageMetadata(metadata: ExportJobMetadata): metadata is ImageExportMetadata {
  return 'image' in metadata && typeof metadata.image === 'object';
}

/**
 * Type guard: Check if metadata is PDF
 */
export function isPDFMetadata(metadata: ExportJobMetadata): metadata is PDFExportMetadata {
  return 'pdf' in metadata && typeof metadata.pdf === 'object';
}

/**
 * Type guard: Check if metadata is video
 */
export function isVideoMetadata(metadata: ExportJobMetadata): metadata is VideoExportMetadata {
  return 'video' in metadata && typeof metadata.video === 'object';
}

/**
 * Helper: Create audio metadata object
 */
export function createAudioMetadata(data: {
  duration_ms?: number;
  audio_duration_ms?: number;
  format?: string;
  tts_model?: string;
  tts_voice?: string;
  character_count?: number;
  header_mode?: 'with-section-headers' | 'title-only';
}): AudioExportMetadata {
  return {
    audio: {
      duration_ms: data.duration_ms,
      audio_duration_ms: data.audio_duration_ms,
      format: data.format,
      tts_model: data.tts_model,
      tts_voice: data.tts_voice,
      character_count: data.character_count,
      header_mode: data.header_mode,
    },
  };
}

/**
 * Helper: Create image metadata object
 */
export function createImageMetadata(data: {
  width?: number;
  height?: number;
  format?: string;
  prompt?: string;
  model?: string;
  reference_image_path?: string;
  reference_image_paths?: string[];
  storage_path?: string;
  moment_id?: string;
  section_id?: string;
  character_id?: string;
  character_ids?: string[];
  character_name?: string;
  optimized_prompt?: string;
  aspect_ratio?: string;
  world_id?: string;
  entity_id?: string;
  variant_of?: string;
  variant_prompt?: string;
  outfit_id?: string;
  source?: 'upload' | 'generated';
}): ImageExportMetadata {
  return {
    image: {
      width: data.width,
      height: data.height,
      format: data.format,
      prompt: data.prompt,
      model: data.model,
      reference_image_path: data.reference_image_path,
      reference_image_paths: data.reference_image_paths,
      storage_path: data.storage_path,
      moment_id: data.moment_id,
      section_id: data.section_id,
      character_id: data.character_id,
      character_ids: data.character_ids,
      character_name: data.character_name,
      optimized_prompt: data.optimized_prompt,
      aspect_ratio: data.aspect_ratio,
      world_id: data.world_id,
      entity_id: data.entity_id,
      variant_of: data.variant_of,
      variant_prompt: data.variant_prompt,
      outfit_id: data.outfit_id,
      source: data.source,
    },
  };
}

/**
 * Helper: Create PDF metadata object
 */
export function createPDFMetadata(data: {
  page_count?: number;
  format_version?: string;
}): PDFExportMetadata {
  return {
    pdf: {
      page_count: data.page_count,
      format_version: data.format_version,
    },
  };
}

/**
 * Helper: Extract audio metadata from generic metadata
 */
export function extractAudioMetadata(
  metadata: ExportJobMetadata | null | undefined
): AudioExportMetadata['audio'] | null {
  if (!metadata || !isAudioMetadata(metadata)) return null;
  return metadata.audio;
}

/**
 * Helper: Extract image metadata from generic metadata
 */
export function extractImageMetadata(
  metadata: ExportJobMetadata | null | undefined
): ImageExportMetadata['image'] | null {
  if (!metadata || !isImageMetadata(metadata)) return null;
  return metadata.image;
}

/**
 * Helper: Extract PDF metadata from generic metadata
 */
export function extractPDFMetadata(
  metadata: ExportJobMetadata | null | undefined
): PDFExportMetadata['pdf'] | null {
  if (!metadata || !isPDFMetadata(metadata)) return null;
  return metadata.pdf;
}

/**
 * Type guard: Check if metadata is EPUB
 */
export function isEPUBMetadata(metadata: ExportJobMetadata): metadata is EPUBExportMetadata {
  return 'epub' in metadata && typeof metadata.epub === 'object';
}

/**
 * Helper: Create EPUB metadata object
 */
export function createEPUBMetadata(data: {
  page_count?: number;
  format_version?: string;
  layout_type?: 'fixed-layout';
  cover_included?: boolean;
}): EPUBExportMetadata {
  return {
    epub: {
      page_count: data.page_count,
      format_version: data.format_version,
      layout_type: data.layout_type,
      cover_included: data.cover_included,
    },
  };
}

/**
 * Helper: Extract EPUB metadata from generic metadata
 */
export function extractEPUBMetadata(
  metadata: ExportJobMetadata | null | undefined
): EPUBExportMetadata['epub'] | null {
  if (!metadata || !isEPUBMetadata(metadata)) return null;
  return metadata.epub;
}

/**
 * Helper: Create video metadata object
 */
export function createVideoMetadata(data: {
  duration_seconds?: number;
  format?: string;
  aspect_ratio?: string;
  model?: string;
  prompt?: string;
  reference_image_path?: string;
  storage_path?: string;
  moment_id?: string;
  section_id?: string;
  has_audio?: boolean;
}): VideoExportMetadata {
  return {
    video: {
      duration_seconds: data.duration_seconds,
      format: data.format,
      aspect_ratio: data.aspect_ratio,
      model: data.model,
      prompt: data.prompt,
      reference_image_path: data.reference_image_path,
      storage_path: data.storage_path,
      moment_id: data.moment_id,
      section_id: data.section_id,
      has_audio: data.has_audio,
    },
  };
}

/**
 * Helper: Extract video metadata from generic metadata
 */
export function extractVideoMetadata(
  metadata: ExportJobMetadata | null | undefined
): VideoExportMetadata['video'] | null {
  if (!metadata || !isVideoMetadata(metadata)) return null;
  return metadata.video;
}

/**
 * Type guard: Check if metadata is story video
 */
export function isStoryVideoMetadata(metadata: ExportJobMetadata): metadata is StoryVideoExportMetadata {
  return 'storyVideo' in metadata && typeof metadata.storyVideo === 'object';
}

/**
 * Helper: Create story video metadata object
 */
export function createStoryVideoMetadata(data: {
  duration_seconds?: number;
  scene_count?: number;
  aspect_ratio?: string;
  storage_path?: string;
  language?: string;
}): StoryVideoExportMetadata {
  return {
    storyVideo: {
      duration_seconds: data.duration_seconds,
      scene_count: data.scene_count,
      aspect_ratio: data.aspect_ratio,
      storage_path: data.storage_path,
      language: data.language,
    },
  };
}

/**
 * Type guard: Check if metadata is story video teaser
 */
export function isStoryVideoTeaserMetadata(metadata: ExportJobMetadata): metadata is StoryVideoTeaserExportMetadata {
  return 'storyVideoTeaser' in metadata && typeof metadata.storyVideoTeaser === 'object';
}

/**
 * Helper: Create story video teaser metadata object
 */
export function createStoryVideoTeaserMetadata(data: {
  duration_seconds?: number;
  scene_count?: number;
  aspect_ratio?: string;
  teaser_start_seconds?: number;
  teaser_end_seconds?: number;
  language?: string;
}): StoryVideoTeaserExportMetadata {
  return {
    storyVideoTeaser: {
      duration_seconds: data.duration_seconds,
      scene_count: data.scene_count,
      aspect_ratio: data.aspect_ratio,
      teaser_start_seconds: data.teaser_start_seconds,
      teaser_end_seconds: data.teaser_end_seconds,
      language: data.language,
    },
  };
}

/**
 * Type guard: Check if metadata is thumbnail
 */
export function isThumbnailMetadata(metadata: ExportJobMetadata): metadata is ThumbnailExportMetadata {
  return 'thumbnail' in metadata && typeof metadata.thumbnail === 'object';
}

/**
 * Helper: Create thumbnail metadata object
 */
export function createThumbnailMetadata(data: {
  prompt?: string;
  thumbnail_concept?: string;
  aspect_ratio?: string;
  thumbnail_reference_ids?: string[];
  character_reference_ids?: string[];
  llm_model?: string;
  tti_model?: string;
  user_hint?: string;
  preset_id?: string;
  title_text?: string;
  subtitle_text?: string;
  text_config?: Record<string, unknown>;
}): ThumbnailExportMetadata {
  return {
    thumbnail: {
      prompt: data.prompt,
      thumbnail_concept: data.thumbnail_concept,
      aspect_ratio: data.aspect_ratio,
      thumbnail_reference_ids: data.thumbnail_reference_ids,
      character_reference_ids: data.character_reference_ids,
      llm_model: data.llm_model,
      tti_model: data.tti_model,
      user_hint: data.user_hint,
      preset_id: data.preset_id,
      title_text: data.title_text,
      subtitle_text: data.subtitle_text,
      text_config: data.text_config,
    },
  };
}

/**
 * Helper: Extract thumbnail metadata from generic metadata
 */
export function extractThumbnailMetadata(
  metadata: ExportJobMetadata | null | undefined
): ThumbnailExportMetadata['thumbnail'] | null {
  if (!metadata || !isThumbnailMetadata(metadata)) return null;
  return metadata.thumbnail;
}

/**
 * Type guard: Check if metadata is thumbnail compose
 */
export function isThumbnailComposeMetadata(metadata: ExportJobMetadata): metadata is ThumbnailComposeExportMetadata {
  return 'thumbnailCompose' in metadata && typeof metadata.thumbnailCompose === 'object';
}

/**
 * Helper: Create thumbnail compose metadata object
 */
export function createThumbnailComposeMetadata(data: {
  aspect_ratio?: string;
  preset_id?: string;
  overlay_preset_id?: string;
  overlay_color?: string;
  overlay_opacity?: number;
  title_text?: string;
  subtitle_text?: string;
  text_config?: Record<string, unknown>;
  source_image_path?: string;
}): ThumbnailComposeExportMetadata {
  return {
    thumbnailCompose: {
      aspect_ratio: data.aspect_ratio,
      preset_id: data.preset_id,
      overlay_preset_id: data.overlay_preset_id,
      overlay_color: data.overlay_color,
      overlay_opacity: data.overlay_opacity,
      title_text: data.title_text,
      subtitle_text: data.subtitle_text,
      text_config: data.text_config,
      source_image_path: data.source_image_path,
    },
  };
}

/**
 * Helper: Extract thumbnail compose metadata from generic metadata
 */
export function extractThumbnailComposeMetadata(
  metadata: ExportJobMetadata | null | undefined
): ThumbnailComposeExportMetadata['thumbnailCompose'] | null {
  if (!metadata || !isThumbnailComposeMetadata(metadata)) return null;
  return metadata.thumbnailCompose;
}

/**
 * Type guard: Check if metadata is karaoke timestamps
 */
export function isKaraokeTimestampsMetadata(metadata: ExportJobMetadata): metadata is KaraokeTimestampsExportMetadata {
  return 'karaoke' in metadata && typeof metadata.karaoke === 'object';
}

/**
 * Helper: Create karaoke timestamps metadata object
 */
export function createKaraokeTimestampsMetadata(data: {
  model: string;
  totalWords: number;
  sectionCount: number;
}): KaraokeTimestampsExportMetadata {
  return {
    karaoke: {
      model: data.model,
      totalWords: data.totalWords,
      sectionCount: data.sectionCount,
    },
  };
}

/**
 * Helper: Extract karaoke timestamps metadata from generic metadata
 */
export function extractKaraokeTimestampsMetadata(
  metadata: ExportJobMetadata | null | undefined
): KaraokeTimestampsExportMetadata['karaoke'] | null {
  if (!metadata || !isKaraokeTimestampsMetadata(metadata)) return null;
  return metadata.karaoke;
}

/**
 * Type guard: Check if metadata is translation
 */
export function isTranslationMetadata(metadata: ExportJobMetadata): metadata is TranslationExportMetadata {
  return 'translation' in metadata && typeof metadata.translation === 'object';
}

/**
 * Helper: Create translation metadata object
 */
export function createTranslationMetadata(data: {
  sourceLocale: string;
  targetLocale: string;
  sectionsTranslated: number;
  totalCharacters: number;
  model: string;
}): TranslationExportMetadata {
  return {
    translation: {
      sourceLocale: data.sourceLocale,
      targetLocale: data.targetLocale,
      sectionsTranslated: data.sectionsTranslated,
      totalCharacters: data.totalCharacters,
      model: data.model,
    },
  };
}

/**
 * Helper: Extract translation metadata from generic metadata
 */
export function extractTranslationMetadata(
  metadata: ExportJobMetadata | null | undefined
): TranslationExportMetadata['translation'] | null {
  if (!metadata || !isTranslationMetadata(metadata)) return null;
  return metadata.translation;
}

/**
 * Type guard: Check if metadata is translated section audio
 */
export function isTranslatedSectionAudioMetadata(metadata: ExportJobMetadata): metadata is TranslatedSectionAudioExportMetadata {
  return 'translatedAudio' in metadata && typeof metadata.translatedAudio === 'object';
}

/**
 * Helper: Create translated section audio metadata object
 */
export function createTranslatedSectionAudioMetadata(data: {
  targetLocale: string;
  ttsModel: string;
  ttsVoice: string;
  sectionsProcessed: number;
  totalCharacters: number;
  totalAudioDurationMs: number;
}): TranslatedSectionAudioExportMetadata {
  return {
    translatedAudio: {
      targetLocale: data.targetLocale,
      ttsModel: data.ttsModel,
      ttsVoice: data.ttsVoice,
      sectionsProcessed: data.sectionsProcessed,
      totalCharacters: data.totalCharacters,
      totalAudioDurationMs: data.totalAudioDurationMs,
    },
  };
}

/**
 * Type guard: Check if metadata is user video upload
 */
export function isUserVideoMetadata(metadata: ExportJobMetadata): metadata is UserVideoUploadMetadata {
  return 'userVideo' in metadata && typeof metadata.userVideo === 'object';
}

/**
 * Helper: Create user video upload metadata object
 */
export function createUserVideoMetadata(data: {
  name: string;
  duration_seconds: number;
  format: string;
  scope: 'global' | 'book';
  original_filename: string;
}): UserVideoUploadMetadata {
  return {
    userVideo: {
      name: data.name,
      duration_seconds: data.duration_seconds,
      format: data.format,
      scope: data.scope,
      original_filename: data.original_filename,
    },
  };
}

/**
 * Helper: Extract user video metadata from generic metadata
 */
export function extractUserVideoMetadata(
  metadata: ExportJobMetadata | null | undefined
): UserVideoUploadMetadata['userVideo'] | null {
  if (!metadata || !isUserVideoMetadata(metadata)) return null;
  return metadata.userVideo;
}

/**
 * Type guard: Check if metadata is user audio upload
 */
export function isUserAudioMetadata(metadata: ExportJobMetadata): metadata is UserAudioUploadMetadata {
  return 'userAudio' in metadata && typeof metadata.userAudio === 'object';
}

/**
 * Helper: Create user audio upload metadata object
 */
export function createUserAudioMetadata(data: {
  name: string;
  duration_seconds: number;
  format: string;
  scope: 'global' | 'book';
  original_filename: string;
}): UserAudioUploadMetadata {
  return {
    userAudio: {
      name: data.name,
      duration_seconds: data.duration_seconds,
      format: data.format,
      scope: data.scope,
      original_filename: data.original_filename,
    },
  };
}

/**
 * Helper: Extract user audio metadata from generic metadata
 */
export function extractUserAudioMetadata(
  metadata: ExportJobMetadata | null | undefined
): UserAudioUploadMetadata['userAudio'] | null {
  if (!metadata || !isUserAudioMetadata(metadata)) return null;
  return metadata.userAudio;
}

/**
 * Type guard: Check if metadata is audio asset
 */
export function isAudioAssetMetadata(metadata: ExportJobMetadata): metadata is AudioAssetExportMetadata {
  return 'audioAsset' in metadata && typeof metadata.audioAsset === 'object';
}

/**
 * Helper: Create audio asset metadata object
 */
export function createAudioAssetMetadata(data: {
  displayName: string;
  category: string;
  durationSeconds?: number;
  source: 'generated' | 'uploaded';
  prompt?: string;
  provider?: string;
  model?: string;
  format?: string;
  tags?: string[];
  storagePath: string;
}): AudioAssetExportMetadata {
  return {
    audioAsset: {
      displayName: data.displayName,
      category: data.category,
      durationSeconds: data.durationSeconds,
      source: data.source,
      prompt: data.prompt,
      provider: data.provider,
      model: data.model,
      format: data.format,
      tags: data.tags,
      storagePath: data.storagePath,
    },
  };
}

/**
 * Helper: Extract audio asset metadata from generic metadata
 */
export function extractAudioAssetMetadata(
  metadata: ExportJobMetadata | null | undefined
): AudioAssetExportMetadata['audioAsset'] | null {
  if (!metadata || !isAudioAssetMetadata(metadata)) return null;
  return metadata.audioAsset;
}

/**
 * Type guard: Check if metadata is audio-master.
 */
export function isAudioMasterMetadata(metadata: ExportJobMetadata): metadata is AudioMasterExportMetadata {
  return 'audioMaster' in metadata && typeof (metadata as AudioMasterExportMetadata).audioMaster === 'object';
}

/**
 * Helper: Create audio-master metadata object.
 *
 * The full `MasteringMeasurement` type from `@/lib/services/audio-mastering`
 * is structurally compatible with `data.measurement`.
 */
export function createAudioMasterMetadata(data: {
  profile: 'tts-narration' | 'tts-dialog' | 'user-upload';
  locale: string;
  masteringVersion: string;
  sourceStoragePath: string;
  previousVersion?: string | null;
  measurement?: {
    inputLufs: number;
    outputLufs: number;
    inputPeak: number;
    outputPeak: number;
    inputLra: number;
    outputLra: number;
    durationSec: number;
  };
}): AudioMasterExportMetadata {
  return {
    audioMaster: {
      profile: data.profile,
      locale: data.locale,
      masteringVersion: data.masteringVersion,
      sourceStoragePath: data.sourceStoragePath,
      previousVersion: data.previousVersion ?? null,
      measurement: data.measurement,
    },
  };
}

/**
 * Helper: Extract audio-master metadata from generic metadata.
 */
export function extractAudioMasterMetadata(
  metadata: ExportJobMetadata | null | undefined
): AudioMasterExportMetadata['audioMaster'] | null {
  if (!metadata || !isAudioMasterMetadata(metadata)) return null;
  return metadata.audioMaster;
}

// Note: isAgentJobMetadata + AgentJobMetadata union member were removed in
// the R42-Closure-Sweep along with the legacy sys_jobs_export-backed
// agent-book-creation jobs. The Whiteboard-AP runs on sys_jobs_pipeline now.

// ============================================
// STORAGE METADATA TYPE GUARDS (GDSA02)
// ============================================

/**
 * Check if metadata has storage information
 */
export function hasStorageMetadata(
  metadata: ExportJobMetadata | null | undefined
): metadata is ExportJobMetadata & { storage: StorageMetadata } {
  return metadata !== null && metadata !== undefined && 'storage' in metadata && metadata.storage !== undefined;
}

/**
 * Check if metadata uses Google Drive storage
 */
export function isGoogleDriveStorage(
  metadata: ExportJobMetadata | null | undefined
): boolean {
  return hasStorageMetadata(metadata) && metadata.storage.provider === 'google_drive';
}

/**
 * Check if metadata uses Supabase storage
 */
export function isSupabaseStorage(
  metadata: ExportJobMetadata | null | undefined
): boolean {
  return hasStorageMetadata(metadata) && metadata.storage.provider === 'supabase';
}
