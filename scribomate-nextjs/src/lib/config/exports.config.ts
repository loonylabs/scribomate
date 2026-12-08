/**
 * Export Configuration
 * Centralized config for export retention, pricing, storage, and TTS settings
 *
 * @since PDF Export Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Added TTS and timeout configs
 */

/**
 * Export types supported by the system
 */
export type ExportType = 'pdf' | 'epub' | 'section-audio' | 'book-audio' | 'section-image' | 'section-image-variant' | 'section-image-masking' | 'character-image' | 'character-image-variant' | 'moment-video' | 'story-video' | 'story-video-teaser' | 'thumbnail' | 'thumbnail-compose' | 'karaoke-timestamps' | 'section-translation' | 'translated-section-audio' | 'user-video' | 'agent-book-creation' | 'agent-book-pipeline' | 'agent-export-studio-pipeline' | 'agent-timeline-pipeline' | 'voice-timeline' | 'audio-asset-sfx' | 'audio-asset-music' | 'audio-master';

/**
 * Main export configuration
 */
export const EXPORT_CONFIG = {
  /** Pricing configuration */
  pricing: {
    pdf: {
      /** Credits per PDF export */
      credits: 1000,
    },
    mp3: {
      /**
       * Multiplier applied to TTS cost for storage/egress (all single-voice audio routes + estimator).
       * 0.91 = 0.00002 / 0.000022: offsets the Flash-Lite per-character price (0.000022) against
       * the old 3.1 value (0.00002), so the credit price of narration stays where it was
       * (decision 2026-11-02, operator: margin takes the +10 %). Rounded, not derived from a
       * measured export. Also scales the admin-only Flash model (0.000032 -> effectively 0.0000291).
       */
      storageMultiplier: 0.91,
    },
    bookAudio: {
      /** Fixed credits for full book audio merge (storage + egress) */
      fixedCredits: 1000,
    },
    image: {
      /** Offset credits for storage/egress overhead (added to model-specific cost) */
      offsetCredits: 500,
    },
    imageVariant: {
      /** Offset credits for storage/egress overhead (same as image) */
      offsetCredits: 500,
    },
    characterImageVariant: {
      /** Offset credits for storage/egress overhead (same as image) */
      offsetCredits: 500,
    },
    momentVideo: {
      /** Credits per second of video (~$0.15/s at 100k credits/$1) */
      creditsPerSecond: 15000,
    },
    storyVideo: {
      /** Fixed credits per story video export (server-side Remotion render) */
      credits: 2000,
    },
    storyVideoTeaser: {
      /** Fixed credits per teaser export (sub-range Remotion render + ffmpeg fade) */
      credits: 500,
    },
    epub: {
      /** Fixed credits per EPUB export (same as PDF) */
      credits: 1000,
    },
    thumbnail: {
      /** Offset credits for thumbnail image generation (TTI only, LLM tracked separately) */
      offsetCredits: 500,
    },
    thumbnailCompose: {
      /** No credits — client-side rendering, server only stores the image */
      credits: 0,
    },
    karaokeTimestamps: {
      /** Fixed credits per karaoke timestamp extraction (local Whisper STT) */
      credits: 200,
    },
    sectionTranslation: {
      /** Fixed credits per section translation (LLM cost) */
      credits: 500,
    },
    translatedSectionAudio: {
      /** Uses same TTS pricing as section-audio (per-character via storageMultiplier) */
      storageMultiplier: 1.0,
    },
    agentBookCreation: {
      /** Credits deducted per-step (not upfront) — this is the overhead budget */
      credits: 0,
    },
    agentBookPipeline: {
      /** Credits deducted per-step (not upfront) */
      credits: 0,
    },
    agentExportStudioPipeline: {
      /** Credits deducted per-step (not upfront) */
      credits: 0,
    },
    agentTimelinePipeline: {
      /** Credits deducted per-step (not upfront) */
      credits: 0,
    },
    userVideo: {
      /** No credits — user-provided content */
      credits: 0,
    },
    voiceTimeline: {
      /** Credits for voice timeline pre-step (TTS + Whisper per voice — charged per TTS call) */
      credits: 0,
    },
    voiceTimelineFinalize: {
      /** Credits for voice timeline finalization (cutting + merging — minimal compute) */
      credits: 200,
    },
    audioAssetSfx: {
      /** Credits per AI-generated SFX (ElevenLabs API cost) */
      credits: 500,
    },
    audioAssetMusic: {
      /** Credits per AI-generated music track (ElevenLabs API cost) */
      credits: 1000,
    },
    // AM04: audio mastering is FREE. Auto-mastering runs as a post-processing
    // step after TTS (no separate user-facing operation), and the manual
    // fallback endpoint at /api/exports/audio-master/initiate is also free.
    // The mastering route hardcodes `export const maxDuration = 300` — there
    // is no separate timeout config entry for it.
  },

  /** TTS text chunking configuration */
  tts: {
    /** Minimum chunk size in characters (target lower bound) */
    minChunkSize: 3000,
    /** Target maximum chunk size in characters */
    maxChunkSize: 3600,
    /** Absolute maximum - Google TTS provider limit */
    hardLimit: 4096,
    /** Default bitrate in kbps for duration estimation */
    defaultBitrate: 128,
    /** Max chunk duration in seconds for quality-based splitting — N = ceil(total / this) */
    targetMaxChunkSeconds: 80,
    /** Max parallel TTS chunk requests (rate-limit guard for Vertex AI) */
    chunkConcurrency: 3,
    /** Delays in ms between per-chunk retries on application-level errors ("no audio data").
     *  Length determines max retry count (2 delays = 3 total attempts). */
    chunkRetryDelaysMs: [2000, 4000] as number[],
  },

  /** API route timeouts in milliseconds */
  timeouts: {
    /** Section audio export timeout (5 minutes) */
    sectionAudio: 300000,
    /** Book audio export timeout (10 minutes) */
    bookAudio: 600000,
    /** PDF export timeout (2 minutes for Puppeteer) */
    pdf: 120000,
    /** Section image generation timeout (2 minutes) */
    sectionImage: 120000,
    /** Character image generation timeout (2 minutes) */
    characterImage: 120000,
    /** Section image variant generation timeout (2 minutes) */
    sectionImageVariant: 120000,
    /** Section image masking/inpainting timeout (2 minutes) */
    sectionImageMasking: 120000,
    /** Character image variant generation timeout (2 minutes) */
    characterImageVariant: 120000,
    /** Moment video generation timeout (3 minutes - video gen is slower) */
    momentVideo: 180000,
    /** Story video Remotion render timeout (5 minutes - full video render) */
    storyVideo: 300000,
    /** Story video teaser render timeout (2 minutes - sub-range render + ffmpeg) */
    storyVideoTeaser: 120000,
    /** EPUB export timeout (3 minutes — image download + JSZip packaging) */
    epub: 180000,
    /** Thumbnail image generation timeout (2 minutes) */
    thumbnail: 120000,
    /** Thumbnail compose upload timeout (30 seconds — just upload, no AI) */
    thumbnailCompose: 30000,
    /** Karaoke timestamp extraction timeout (3 minutes — whisper.cpp processing) */
    karaokeTimestamps: 180000,
    /** Section translation timeout (2 minutes per section) */
    sectionTranslation: 120000,
    /** Translated section audio batch TTS timeout (5 minutes) */
    translatedSectionAudio: 300000,
    /** Agent book creation timeout (30 minutes — full pipeline) */
    agentBookCreation: 30 * 60 * 1000,
    /** Agent book pipeline timeout (15 minutes — concept → sections) */
    agentBookPipeline: 15 * 60 * 1000,
    /** Agent export studio pipeline timeout (20 minutes — illustration + TTS) */
    agentExportStudioPipeline: 20 * 60 * 1000,
    /** Agent timeline pipeline timeout (10 minutes — video director + timeline) */
    agentTimelinePipeline: 10 * 60 * 1000,
    /** Voice timeline pre-step timeout (5 minutes — N TTS calls + N Whisper runs) */
    voiceTimeline: 300000,
    /** Audio asset SFX generation timeout (2 minutes — ElevenLabs API) */
    audioAssetSfx: 120000,
    /** Audio asset music generation timeout (5 minutes — ElevenLabs music can be slow) */
    audioAssetMusic: 300000,
    // AM04: `audioMaster` removed — the mastering route hardcodes
    // `export const maxDuration = 300` and the field was unread.
  },

  /** Full book audio configuration */
  bookAudio: {
    /**
     * Default voice when the user has not yet picked one.
     * Matches the Section-Audio default (`src/app/api/exports/section-audio/initiate/route.ts`).
     * The actual voice used is the user's per-book selection from `book_data.bookAudio.voice`.
     */
    defaultHeaderVoice: 'Aoede',
    /**
     * TTS model for book-title + section-header synthesis.
     * Single-voice Gemini path — same engine as Section-Audio export.
     * Matches `GEMINI_TTS_MODEL` in `@/lib/voice/constants`.
     */
    headerTtsModel: 'gemini-3.8-flash-lite-tts',
    /** Pause after book title in milliseconds (effective ~2s due to MP3 frame overhead) */
    pauseAfterTitleMs: 500,
    /** Pause after each section header in milliseconds (effective ~2s due to MP3 frame overhead) */
    pauseAfterSectionHeaderMs: 500,
    /** Max parallel GDrive section audio downloads during full-book merge.
     *  Higher than TTS concurrency — GDrive downloads have no per-account API quota. */
    sectionDownloadConcurrency: 5,
  },

  // REMOVED: buckets config — Supabase export buckets removed (GDS02). All storage via Google Drive.

  /** EPUB Puppeteer rendering settings (page → JPEG screenshot) */
  epubRendering: {
    /** JPEG screenshot quality (0-100) */
    screenshotQuality: 90,
    /** Viewport width in pixels (matches fixed-layout target) */
    viewportWidth: 1024,
    /** Viewport height in pixels (matches fixed-layout target) */
    viewportHeight: 1366,
    /** Device scale factor (1 = standard, 2 = retina but doubles file size) */
    deviceScaleFactor: 1,
  },

  /** EPUB image compression settings (higher quality for Kindle screens) */
  epubImageCompression: {
    /** JPEG quality (0-100). 90 for Kindle retina screens. */
    quality: 90,
    /** Maximum width in pixels. Kindle Fire Max resolution. */
    maxWidth: 1600,
    /** Output format for compressed images */
    format: 'jpeg' as const,
  },

  /** PDF image compression settings (on-demand during export) */
  pdfImageCompression: {
    /** JPEG quality (0-100). 85 provides good balance of quality and size. */
    quality: 85,
    /** Maximum width in pixels. Images wider than this are scaled down. */
    maxWidth: 1024,
    /** Output format for compressed images */
    format: 'jpeg' as const,
  },
} as const;

// REMOVED: getBucketForExportType() — Supabase export buckets removed (GDS02). All storage via Google Drive.
// REMOVED: ExpirationStatus, getExpirationStatus(), getDaysUntilExpiration() — no expiration system (GDS01)
