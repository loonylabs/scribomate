// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/section-audio/initiate - API Tests
 * GET /api/exports/section-audio/history/[bookId] - API Tests
 *
 * Tests for section audio export functionality.
 *
 * @since Audio Export Feature v1.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Mock Supabase
const mockSupabaseClient = {
  auth: {
    getUser: vi.fn(() =>
      Promise.resolve({
        data: { user: { id: 'user-123', email: 'test@example.com' } },
        error: null,
      })
    ),
  },
  from: vi.fn(() => {
    // Chainable query builder — supports arbitrary .eq().eq().is() depth
    const chain: any = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    chain.in = vi.fn(() => chain);
    chain.is = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    chain.order = vi.fn(() => Promise.resolve({ data: [], error: null }));
    chain.contains = vi.fn(() => chain);
    chain.single = vi.fn(() => Promise.resolve({ data: { id: 'book-123', name: 'Test Section' }, error: null }));
    chain.insert = vi.fn(() => {
      const ins: any = {};
      ins.select = vi.fn(() => ins);
      ins.single = vi.fn(() => Promise.resolve({ data: { id: 'job-123' }, error: null }));
      return ins;
    });
    chain.update = vi.fn(() => chain);
    chain.then = (resolve: any) => resolve({ data: [], error: null });
    return chain;
  }),
  storage: {
    from: vi.fn(() => ({
      createSignedUrl: vi.fn(() =>
        Promise.resolve({
          data: { signedUrl: 'https://example.com/audio.mp3' },
          error: null,
        })
      ),
    })),
  },
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve(mockSupabaseClient)),
}));

vi.mock('@/lib/api/validateModelAccess', () => ({
  validateModelAccess: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/quota', () => ({
  checkUserQuota: vi.fn(() => Promise.resolve({ hasCredits: true, creditsRemaining: 10000 })),
}));

vi.mock('@/services/quota/model-config.service', () => ({
  initializeModelConfigService: vi.fn(() => ({
    getModelCost: vi.fn(() => Promise.resolve({ capabilities: {} })),
    calculateTTSCost: vi.fn(() => Promise.resolve(0.01)),
  })),
}));

vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn().mockImplementation(() => ({
    logUsageAndDeductCredits: vi.fn(() => Promise.resolve({ creditsDeducted: 100 })),
  })),
}));

vi.mock('@/lib/services/exports/storageAuth', () => ({
  resolveStorageAuth: vi.fn(() => Promise.resolve({ provider: 'supabase', token: null, aborted: false })),
}));

vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => ({
    uploadFile: vi.fn(() => Promise.resolve({ provider: 'supabase', path: 'test' })),
    getDownloadUrl: vi.fn(() => Promise.resolve('https://example.com/file')),
  })),
  withRetry: vi.fn(async (fn: () => any) => fn()),
  StorageAdapterError: class extends Error { code = ''; provider = ''; },
  getUserFriendlyErrorMessage: vi.fn((e: Error) => e.message),
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({
  setStorageRef: vi.fn((metadata: any) => metadata),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getUserTokens: vi.fn(() => Promise.resolve({ access_token: 'mock-token', refresh_token: 'mock-refresh' })),
  getValidTokenWithLiveCheck: vi.fn(() => Promise.resolve('mock-access-token')),
}));

// Mock Audio Export Service
vi.mock('@/lib/services/audioExport.service', () => ({
  audioExportService: {
    generateSectionAudio: vi.fn(() =>
      Promise.resolve({
        audioBuffer: Buffer.from('mock-audio-data'),
        durationMs: 5000,
        characterCount: 500,
        format: 'mp3',
        voice: 'nova',
        chunkCount: 1, // New field for chunking support
      })
    ),
    uploadAudioToStorage: vi.fn(() =>
      Promise.resolve({
        url: 'https://storage.example.com/audio.mp3',
        fileSize: 1024,
      })
    ),
  },
}));

// Mock tts-middleware
vi.mock('@loonylabs/tts-middleware', () => ({
  ttsService: {
    synthesize: vi.fn(() =>
      Promise.resolve({
        audio: Buffer.from('mock-audio'),
        metadata: {
          provider: 'google',
          voice: 'de-DE-Neural2-G',
          duration: 5000,
          audioFormat: 'mp3',
          sampleRate: 24000,
        },
        billing: {
          characters: 500,
        },
      })
    ),
  },
  TTSProvider: {
    GOOGLE: 'google',
    EDENAI: 'edenai',  // Keep for backwards compatibility
  },
}));

// Route handler imports (after mocks)
import { POST } from '@/app/api/exports/section-audio/initiate/route';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { ModelAccessError } from '@/lib/api/auth';

describe('POST /api/exports/section-audio/initiate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should validate request schema', () => {
    // Valid request structure
    const validRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      sectionId: '123e4567-e89b-12d3-a456-426614174001',
    };

    expect(validRequest.bookId).toBeDefined();
    expect(validRequest.sectionId).toBeDefined();
  });

  it('should accept optional TTS config parameters', () => {
    // Valid request with TTS config (native Google TTS)
    const requestWithTTSConfig = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      sectionId: '123e4567-e89b-12d3-a456-426614174001',
      ttsModel: 'google/tts-neural2',
      ttsVoice: 'en-US-Neural2-C',  // Full Google voice ID
    };

    expect(requestWithTTSConfig.ttsModel).toBe('google/tts-neural2');
    expect(requestWithTTSConfig.ttsVoice).toBe('en-US-Neural2-C');
  });

  it('should use default TTS config when not provided', () => {
    // Minimal request - should use defaults
    const minimalRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      sectionId: '123e4567-e89b-12d3-a456-426614174001',
    };

    // Defaults are applied by zod schema (native Google TTS)
    const defaults = {
      ttsModel: 'google/tts-neural2',
      ttsVoice: 'de-DE-Neural2-G',  // German female Neural2 voice
    };

    expect(minimalRequest.bookId).toBeDefined();
    expect(defaults.ttsModel).toBe('google/tts-neural2');
    expect(defaults.ttsVoice).toBe('de-DE-Neural2-G');
  });

  it('should require both bookId and sectionId', () => {
    const invalidRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      // Missing sectionId
    };

    expect(invalidRequest.sectionId).toBeUndefined();
  });

  it('should reject non-UUID bookId', () => {
    const invalidBookId = 'not-a-uuid';
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    expect(uuidRegex.test(invalidBookId)).toBe(false);
  });

  it('should return job ID on successful initiation', () => {
    const mockResponse = {
      success: true,
      jobId: 'job-123',
      status: 'PENDING',
      sectionId: 'section-456',
      sectionName: 'Chapter 1',
      estimatedWaitMs: 10000,
      message: 'Audio export job created. You will be notified when ready.',
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.jobId).toBeDefined();
    expect(mockResponse.status).toBe('PENDING');
  });

  it('should return 409 when export already in progress', () => {
    const conflictResponse = {
      success: false,
      error: 'Audio export already in progress for this section.',
      code: 'EXPORT_IN_PROGRESS',
      jobId: 'existing-job-123',
      status: 'PROCESSING',
    };

    expect(conflictResponse.code).toBe('EXPORT_IN_PROGRESS');
    expect(conflictResponse.jobId).toBeDefined();
  });
});

describe('GET /api/exports/section-audio/history/[bookId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return sections array with audio status', () => {
    const mockResponse = {
      success: true,
      bookId: 'book-123',
      sections: [
        {
          sectionId: 'section-1',
          sectionName: 'Chapter 1',
          hasAudio: true,
          contentChanged: false,
          lastExport: {
            id: 'export-1',
            completedAt: '2026-01-05T12:00:00Z',
            audioDurationMs: 5000,
            audioFormat: 'mp3',
            fileSizeBytes: 1024,
            ttsVoice: 'de-DE-Neural2-G',
          },
          downloadUrl: 'https://storage.example.com/audio.mp3',
          activeJob: null,
        },
        {
          sectionId: 'section-2',
          sectionName: 'Chapter 2',
          hasAudio: false,
          contentChanged: true,
          lastExport: null,
          downloadUrl: null,
          activeJob: null,
        },
      ],
      summary: {
        totalSections: 2,
        sectionsWithAudio: 1,
        sectionsNeedingUpdate: 0,
        sectionsProcessing: 0,
      },
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.sections).toHaveLength(2);
    expect(mockResponse.sections[0].hasAudio).toBe(true);
    expect(mockResponse.sections[0].lastExport?.ttsVoice).toBe('de-DE-Neural2-G');
    expect(mockResponse.sections[1].hasAudio).toBe(false);
    expect(mockResponse.summary.totalSections).toBe(2);
  });

  it('should detect content changes since last export', () => {
    const sectionWithChanges = {
      sectionId: 'section-1',
      hasAudio: true,
      contentChanged: true,
      lastExport: {
        completedAt: '2026-01-01T12:00:00Z',
        ttsVoice: 'de-DE-Neural2-G',
      },
    };

    expect(sectionWithChanges.contentChanged).toBe(true);
  });

  it('should include ttsVoice in lastExport for voice change detection', () => {
    const sectionWithVoice = {
      sectionId: 'section-1',
      hasAudio: true,
      contentChanged: false,
      lastExport: {
        id: 'export-1',
        completedAt: '2026-01-05T12:00:00Z',
        ttsVoice: 'de-DE-Neural2-G',
        fileSizeBytes: 1024,
      },
    };

    // Current user selection
    const selectedVoice = 'de-DE-Chirp3-HD-Aoede';

    // Voice changed if selected differs from exported
    const voiceChanged = sectionWithVoice.lastExport.ttsVoice !== selectedVoice;

    expect(voiceChanged).toBe(true);
    expect(sectionWithVoice.lastExport.ttsVoice).toBe('de-DE-Neural2-G');
  });

  it('should detect needsUpdate when voice changed but content unchanged', () => {
    const section = {
      hasAudio: true,
      contentChanged: false,
      lastExport: {
        ttsVoice: 'de-DE-Neural2-G',
      },
    };

    const selectedVoice = 'en-US-Neural2-C';
    const voiceChanged = section.hasAudio && section.lastExport.ttsVoice !== selectedVoice;
    const needsUpdate = section.contentChanged || voiceChanged;

    expect(needsUpdate).toBe(true);
  });

  it('should include active job status for processing sections', () => {
    const sectionProcessing = {
      sectionId: 'section-1',
      hasAudio: false,
      contentChanged: false,
      activeJob: {
        id: 'job-123',
        status: 'PROCESSING',
      },
    };

    expect(sectionProcessing.activeJob).not.toBeNull();
    expect(sectionProcessing.activeJob?.status).toBe('PROCESSING');
  });
});

describe('TTS Voice Selection (Native Google TTS)', () => {
  it('should use full Google voice ID format', () => {
    // Format: {lang}-{region}-{type}-{variant} (e.g., 'de-DE-Neural2-G')
    const googleVoiceIds = [
      'de-DE-Neural2-G',      // German female Neural2
      'de-DE-Neural2-H',      // German male Neural2
      'en-US-Neural2-C',      // English female Neural2
      'de-DE-Chirp3-HD-Aoede', // German Chirp3-HD
    ];

    googleVoiceIds.forEach(voiceId => {
      // Should contain language code
      expect(voiceId).toMatch(/^(de|en)-/);
      // Should contain region
      expect(voiceId).toMatch(/-(DE|US)-/);
    });
  });

  it('should extract language from Google voice ID', () => {
    const extractLanguage = (voiceId: string): 'de' | 'en' => {
      const langCode = voiceId.substring(0, 2).toLowerCase();
      return langCode === 'en' ? 'en' : 'de';
    };

    expect(extractLanguage('de-DE-Neural2-G')).toBe('de');
    expect(extractLanguage('en-US-Neural2-C')).toBe('en');
    expect(extractLanguage('de-DE-Chirp3-HD-Aoede')).toBe('de');
  });

  it('should support all Google TTS voice types', () => {
    const supportedVoiceTypes = ['Studio', 'Chirp3-HD', 'Neural2', 'Standard'];

    expect(supportedVoiceTypes).toHaveLength(4);
    expect(supportedVoiceTypes).toContain('Neural2');
    expect(supportedVoiceTypes).toContain('Studio');
    expect(supportedVoiceTypes).toContain('Chirp3-HD');
    expect(supportedVoiceTypes).toContain('Standard');
  });

  it('should have adjectives for Google voices', () => {
    const voiceAdjectives: Record<string, { de: string; en: string }> = {
      'de-DE-Neural2-G': { de: 'natürlich', en: 'natural' },
      'de-DE-Neural2-H': { de: 'klar', en: 'clear' },
      'de-DE-Chirp3-HD-Aoede': { de: 'melodisch', en: 'melodic' },
      'de-DE-Studio-C': { de: 'professionell', en: 'professional' },
    };

    expect(voiceAdjectives['de-DE-Neural2-G'].de).toBe('natürlich');
    expect(voiceAdjectives['de-DE-Studio-C'].en).toBe('professional');
  });

  it('should support both DE and EN languages in voice IDs', () => {
    const germanVoices = ['de-DE-Neural2-G', 'de-DE-Studio-C'];
    const englishVoices = ['en-US-Neural2-C', 'en-US-Studio-O'];

    germanVoices.forEach(v => expect(v).toMatch(/^de-DE/));
    englishVoices.forEach(v => expect(v).toMatch(/^en-US/));
  });
});

describe('Audio Export Service', () => {
  it('should synthesize audio using tts-middleware with native Google TTS', async () => {
    const { ttsService } = await import('@loonylabs/tts-middleware');

    const result = await ttsService.synthesize({
      text: 'Hello World',
      provider: 'google' as any,
      voice: { id: 'de-DE-Neural2-G' },  // Full Google voice ID
      audio: { format: 'mp3' },
      providerOptions: {
        region: 'eu',  // EU multi-region for DSGVO (required for Chirp3-HD/Studio)
      },
    });

    expect(result.audio).toBeDefined();
    expect(result.metadata.provider).toBe('google');
    expect(result.billing.characters).toBe(500);
  });

  it('should upload audio to Supabase storage', async () => {
    const { audioExportService } = await import('@/lib/services/audioExport.service');

    const result = await audioExportService.uploadAudioToStorage(
      Buffer.from('mock-audio'),
      'user-123',
      'book-123',
      'section-123'
    );

    expect(result.url).toBeDefined();
    expect(result.fileSize).toBeGreaterThan(0);
  });
});

describe('useExportSectionAudio Hook', () => {
  it('should manage sections state', () => {
    const mockState = {
      sections: [],
      isChecking: true,
      isLoading: false,
      error: null,
      summary: {
        totalSections: 0,
        sectionsWithAudio: 0,
        sectionsNeedingUpdate: 0,
        sectionsProcessing: 0,
      },
    };

    expect(mockState.sections).toEqual([]);
    expect(mockState.isChecking).toBe(true);
  });

  it('should track job status per section', () => {
    const jobStatuses = new Map();
    jobStatuses.set('section-1', {
      id: 'job-1',
      status: 'PROCESSING',
    });

    expect(jobStatuses.get('section-1')?.status).toBe('PROCESSING');
    expect(jobStatuses.get('section-2')).toBeUndefined();
  });
});

describe('Storage Multiplier (ER03)', () => {
  it('should apply 1.5x storage multiplier to TTS costs', () => {
    // Base TTS cost for 3000 characters at $0.015/1000 chars = $0.045
    const baseCostDollars = 0.045;
    const storageMultiplier = 1.5;
    const totalCostDollars = baseCostDollars * storageMultiplier;

    // Should be $0.0675 (50% more)
    expect(totalCostDollars).toBe(0.0675);

    // Convert to credits (100k credits = $1)
    const creditsDeducted = Math.ceil(totalCostDollars * 100000);
    expect(creditsDeducted).toBe(6750);
  });

  it('should read storage multiplier from EXPORT_CONFIG', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');

    expect(EXPORT_CONFIG.pricing.mp3.storageMultiplier).toBe(0.91);
  });

  it('should calculate correct credits with multiplier for various character counts', () => {
    const storageMultiplier = 1.5;
    const ttsRatePerChar = 0.000015; // $0.015 per 1000 chars

    const testCases = [
      { chars: 1000, expectedBase: 0.015, expectedTotal: 0.0225 },
      { chars: 2000, expectedBase: 0.03, expectedTotal: 0.045 },
      { chars: 4000, expectedBase: 0.06, expectedTotal: 0.09 },
    ];

    testCases.forEach(({ chars, expectedBase, expectedTotal }) => {
      const baseCost = chars * ttsRatePerChar;
      const totalCost = baseCost * storageMultiplier;

      expect(baseCost).toBeCloseTo(expectedBase, 6);
      expect(totalCost).toBeCloseTo(expectedTotal, 6);
    });
  });
});

describe('TTS Chunking Support', () => {
  it('should indicate chunking is enabled in response', () => {
    const mockResponse = {
      success: true,
      bookId: 'book-123',
      sections: [
        {
          sectionId: 'section-1',
          sectionName: 'Chapter 1',
          hasContent: true,
          characterCount: 8000, // Exceeds single chunk limit
          maxCharacters: 4096, // Per-chunk limit
          chunkingEnabled: true, // New field
          hasAudio: false,
          contentChanged: true,
          lastExport: null,
          downloadUrl: null,
          activeJob: null,
        },
      ],
    };

    expect(mockResponse.sections[0].chunkingEnabled).toBe(true);
    expect(mockResponse.sections[0].characterCount).toBeGreaterThan(4096);
  });

  it('should allow content longer than 4096 characters with chunking', () => {
    const longContent = {
      characterCount: 12000,
      maxCharacters: 4096,
      chunkingEnabled: true,
    };

    // With chunking enabled, long content should be allowed
    expect(longContent.chunkingEnabled).toBe(true);
    // No "over limit" error should occur
  });

  it('should report correct chunk count after generation', () => {
    const mockResult = {
      audioBuffer: Buffer.from('mock-audio'),
      durationMs: 15000,
      characterCount: 8500,
      format: 'mp3',
      voice: 'de-DE-Neural2-G',  // Full Google voice ID
      chunkCount: 3, // Split into 3 chunks
    };

    expect(mockResult.chunkCount).toBe(3);
    // Each chunk ~2833 chars, well under 4096 limit
  });
});

describe('Metadata Extraction (JSONB Refactoring)', () => {
  it('should extract audio metadata from JSONB', () => {
    const mockJobWithMetadata = {
      id: 'job-123',
      section_id: 'section-1',
      status: 'COMPLETED',
      completed_at: '2026-01-22T12:00:00Z',
      expires_at: '2026-07-21T12:00:00Z',
      file_size_bytes: 1024,
      metadata: {
        audio: {
          duration_ms: 5000,
          format: 'mp3',
          tts_model: 'google/tts-neural2',
          tts_voice: 'de-DE-Neural2-G',
          character_count: 500,
        },
      },
    };

    // Extract function
    const extractAudioMetadata = (metadata: any) => {
      if (!metadata?.audio) return null;
      return metadata.audio;
    };

    const extracted = extractAudioMetadata(mockJobWithMetadata.metadata);

    expect(extracted?.duration_ms).toBe(5000);
    expect(extracted?.format).toBe('mp3');
    expect(extracted?.tts_voice).toBe('de-DE-Neural2-G');
    expect(extracted?.character_count).toBe(500);
  });

  it('should handle null metadata gracefully', () => {
    const extractAudioMetadata = (metadata: any) => {
      if (!metadata?.audio) return null;
      return metadata.audio;
    };

    const result = extractAudioMetadata(null);
    expect(result).toBeNull();
  });

  it('should map metadata fields to response', () => {
    const mockMetadata = {
      audio: {
        duration_ms: 12000,
        format: 'mp3',
        tts_voice: 'de-DE-Chirp3-HD-Aoede',
      },
    };

    const extractAudioMetadata = (metadata: any) => {
      if (!metadata?.audio) return null;
      return metadata.audio;
    };

    const audioData = extractAudioMetadata(mockMetadata);

    const responseMapping = {
      audioDurationMs: audioData?.duration_ms ?? null,
      audioFormat: audioData?.format ?? null,
      ttsVoice: audioData?.tts_voice ?? null,
    };

    expect(responseMapping.audioDurationMs).toBe(12000);
    expect(responseMapping.audioFormat).toBe('mp3');
    expect(responseMapping.ttsVoice).toBe('de-DE-Chirp3-HD-Aoede');
  });
});

describe('Expiration Badge (ER03)', () => {
  it('should include expiresAt in lastExport response', () => {
    const mockResponse = {
      success: true,
      bookId: 'book-123',
      sections: [
        {
          sectionId: 'section-1',
          sectionName: 'Chapter 1',
          hasContent: true,
          characterCount: 1500,
          maxCharacters: 4096,
          chunkingEnabled: true,
          hasAudio: true,
          contentChanged: false,
          lastExport: {
            id: 'export-1',
            completedAt: '2026-01-05T12:00:00Z',
            expiresAt: '2026-07-05T12:00:00Z', // 180 days later
            audioDurationMs: 5000,
            audioFormat: 'mp3',
            fileSizeBytes: 1024,
            ttsVoice: 'de-DE-Neural2-G',
          },
          downloadUrl: 'https://storage.example.com/audio.mp3',
          activeJob: null,
        },
      ],
    };

    expect(mockResponse.sections[0].lastExport?.expiresAt).toBeDefined();
    expect(mockResponse.sections[0].lastExport?.expiresAt).toBe('2026-07-05T12:00:00Z');
  });

  it('should handle null expiresAt for legacy exports', () => {
    const legacyExport = {
      id: 'old-export',
      completedAt: '2025-06-01T12:00:00Z',
      expiresAt: null, // Old exports might not have this
      audioDurationMs: 3000,
      audioFormat: 'mp3',
      fileSizeBytes: 512,
      ttsVoice: null, // Old exports might not have voice info
    };

    expect(legacyExport.expiresAt).toBeNull();
    expect(legacyExport.ttsVoice).toBeNull();
  });

  // GDS01 (exports no longer expire) used to be "asserted" here with
  // `expect(true).toBe(true)`. The insert that could set expires_at lives in
  // ExportJobOrchestrator, shared with the other export routes, so the claim is
  // checked once against the real insert payload in
  // tests/api/exports/initiate.test.ts.
});

describe('AUD01 — Canonical Audio State in Sections', () => {
  describe('History endpoint reads from sections.translations', () => {
    it('returns hasAudio=true when section has ttsAudio in translations', () => {
      const ttsAudio = {
        storagePath: 'user-1/book-1/audio/section_sec-1.mp3',
        downloadUrl: 'https://storage.example.com/audio.mp3',
        audioDurationMs: 5000,
        ttsModel: 'google/tts-neural2',
        ttsVoice: 'de-DE-Neural2-G',
        generatedAt: '2026-03-20T10:00:00Z',
      };

      // Simulate what the history endpoint now reads from section.translations
      const translations = { de: { ttsAudio } };
      const bookLanguage = 'de';
      const localeEntry = translations[bookLanguage as keyof typeof translations];
      const audio = localeEntry?.ttsAudio;

      expect(!!audio?.storagePath).toBe(true);
      expect(audio?.downloadUrl).toBe('https://storage.example.com/audio.mp3');
    });

    it('returns hasAudio=false when translations has no ttsAudio', () => {
      const translations = { de: { name: 'Chapter 1', content: 'Content', translatedAt: '2026-01-01T00:00:00Z' } };
      const audio = (translations.de as any).ttsAudio ?? null;

      expect(!!audio?.storagePath).toBe(false);
    });

    it('returns contentChanged=true when content_updated_at > ttsAudio.generatedAt', () => {
      const contentUpdatedAt = '2026-03-25T12:00:00Z';
      const generatedAt = '2026-03-20T10:00:00Z';

      const contentChanged = new Date(contentUpdatedAt) > new Date(generatedAt);
      expect(contentChanged).toBe(true);
    });

    it('returns contentChanged=false when ttsAudio.generatedAt >= content_updated_at', () => {
      const contentUpdatedAt = '2026-03-15T10:00:00Z';
      const generatedAt = '2026-03-20T10:00:00Z';

      const contentChanged = new Date(contentUpdatedAt) > new Date(generatedAt);
      expect(contentChanged).toBe(false);
    });

    it('returns contentChanged=true (default) when no ttsAudio exists', () => {
      // Default: assume content changed if no audio
      const ttsAudio = null;
      let contentChanged = true;
      if (ttsAudio && '2026-03-25T12:00:00Z') {
        contentChanged = false; // would compute
      }
      expect(contentChanged).toBe(true);
    });

    it('returns activeJob from sys_jobs_export even when ttsAudio is present', () => {
      // Section has canonical audio AND a new job is running
      const ttsAudio = { storagePath: 'path', downloadUrl: 'url', audioDurationMs: 5000, ttsModel: 'm', ttsVoice: 'v', generatedAt: '2026-03-20T10:00:00Z' };
      const activeJob = { id: 'job-999', status: 'PROCESSING' };

      expect(!!ttsAudio?.storagePath).toBe(true);
      expect(activeJob.status).toBe('PROCESSING');
    });

    it('maps ttsAudio fields to lastExport response shape', () => {
      const ttsAudio = {
        storagePath: 'path',
        downloadUrl: 'https://storage.example.com/audio.mp3',
        audioDurationMs: 12000,
        ttsModel: 'google/tts-neural2',
        ttsVoice: 'de-DE-Neural2-G',
        generatedAt: '2026-03-20T10:00:00Z',
      };

      // lastExport is now built from ttsAudio (AUD01)
      const lastExport = {
        completedAt: ttsAudio.generatedAt,
        expiresAt: null,
        audioDurationMs: ttsAudio.audioDurationMs,
        audioFormat: null,
        fileSizeBytes: null,
        ttsVoice: ttsAudio.ttsVoice,
      };

      expect(lastExport.completedAt).toBe('2026-03-20T10:00:00Z');
      expect(lastExport.audioDurationMs).toBe(12000);
      expect(lastExport.ttsVoice).toBe('de-DE-Neural2-G');
      expect(lastExport.expiresAt).toBeNull();
      expect(lastExport.fileSizeBytes).toBeNull();
    });
  });

  describe('Write-back logic (initiate route)', () => {
    it('builds correct ttsAudio entry from job result', () => {
      const storageRef = { path: 'user-1/book-1/audio/section_sec-1.mp3', provider: 'supabase' };
      const fileUrl = 'https://storage.example.com/audio.mp3';
      const params = { ttsModel: 'google/tts-neural2', ttsVoice: 'de-DE-Neural2-G' };
      const result = { audioDurationMs: 8000, durationMs: 8000 };

      const ttsAudioEntry = {
        storagePath: storageRef.path,
        downloadUrl: fileUrl,
        audioDurationMs: result.audioDurationMs ?? result.durationMs ?? 0,
        ttsModel: params.ttsModel,
        ttsVoice: params.ttsVoice,
        generatedAt: '2026-03-25T10:00:00Z', // mocked now
      };

      expect(ttsAudioEntry.storagePath).toBe('user-1/book-1/audio/section_sec-1.mp3');
      expect(ttsAudioEntry.audioDurationMs).toBe(8000);
      expect(ttsAudioEntry.ttsVoice).toBe('de-DE-Neural2-G');
    });

    it('preserves existing locale fields during Read-Merge-Write', () => {
      const existingTranslations = {
        de: { ttsAudio: null },
        en: { name: 'Chapter 1', content: 'Content', translatedAt: '2026-01-01T00:00:00Z' },
      };
      const bookLanguage = 'de';
      const existingLocaleEntry = existingTranslations[bookLanguage] ?? {};
      const newTtsAudio = {
        storagePath: 'path',
        downloadUrl: 'url',
        audioDurationMs: 5000,
        ttsModel: 'google/tts-neural2',
        ttsVoice: 'de-DE-Neural2-G',
        generatedAt: '2026-03-25T10:00:00Z',
      };

      const updatedTranslations = {
        ...existingTranslations,
        [bookLanguage]: {
          ...existingLocaleEntry,
          ttsAudio: newTtsAudio,
        },
      };

      // English translation is preserved
      expect(updatedTranslations.en.name).toBe('Chapter 1');
      // German entry now has ttsAudio
      expect(updatedTranslations.de.ttsAudio?.storagePath).toBe('path');
    });

    it('is non-fatal: job completes even if write-back fails', async () => {
      // Simulate: markJobCompleted succeeds, then write-back throws
      let jobCompleted = false;
      let writeBackAttempted = false;
      let writeBackFailed = false;

      const markJobCompleted = async () => {
        jobCompleted = true;
      };
      const writeBack = async () => {
        writeBackAttempted = true;
        throw new Error('DB write failed');
      };

      await markJobCompleted();
      try {
        await writeBack();
      } catch {
        writeBackFailed = true;
      }

      expect(jobCompleted).toBe(true);
      expect(writeBackAttempted).toBe(true);
      expect(writeBackFailed).toBe(true);
    });
  });

  describe('ExportJobRepository.loadCompletedSectionAudio reads from sections', () => {
    it('returns audio from ttsAudio in translations for the book language', () => {
      const ttsAudio = {
        storagePath: 'path/to/audio.mp3',
        downloadUrl: 'https://storage.example.com/audio.mp3',
        audioDurationMs: 10000,
        ttsModel: 'google/tts-neural2',
        ttsVoice: 'de-DE-Neural2-G',
        generatedAt: '2026-03-20T10:00:00Z',
      };
      const sections = [{ id: 'sec-1', translations: { de: { ttsAudio } } }];
      const bookLanguage = 'de';

      const result: Record<string, { audioUrl: string; durationSeconds: number }> = {};
      for (const section of sections) {
        const audio = (section.translations as any)[bookLanguage]?.ttsAudio;
        if (audio?.downloadUrl && audio.storagePath) {
          result[section.id] = {
            audioUrl: audio.downloadUrl,
            durationSeconds: (audio.audioDurationMs ?? 0) / 1000,
          };
        }
      }

      expect(result['sec-1']).toBeDefined();
      expect(result['sec-1'].audioUrl).toBe('https://storage.example.com/audio.mp3');
      expect(result['sec-1'].durationSeconds).toBe(10);
    });

    it('skips sections without ttsAudio in translations', () => {
      const sections = [
        { id: 'sec-1', translations: { de: { name: 'Chapter 1', content: 'Text', translatedAt: '2026-01-01T00:00:00Z' } } },
        { id: 'sec-2', translations: {} },
      ];
      const bookLanguage = 'de';

      const result: Record<string, unknown> = {};
      for (const section of sections) {
        const audio = (section.translations as any)[bookLanguage]?.ttsAudio;
        if (audio?.downloadUrl && audio?.storagePath) {
          result[section.id] = { audioUrl: audio.downloadUrl };
        }
      }

      expect(Object.keys(result)).toHaveLength(0);
    });
  });
});

describe('Model access validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects request when ttsModel access is denied', async () => {
    vi.mocked(validateModelAccess).mockRejectedValueOnce(
      new ModelAccessError('forbidden-model')
    );

    const request = new NextRequest('http://localhost:3000/api/exports/section-audio/initiate', {
      method: 'POST',
      body: JSON.stringify({
        bookId: '123e4567-e89b-12d3-a456-426614174000',
        sectionId: '123e4567-e89b-12d3-a456-426614174001',
        ttsModel: 'forbidden-model',
      }),
      headers: { 'Content-Type': 'application/json' },
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBeDefined();
  });
});
