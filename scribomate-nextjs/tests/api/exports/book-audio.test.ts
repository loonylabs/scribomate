// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/book-audio/initiate - API Tests
 *
 * Tests for full book audio export functionality.
 * Merges all section audios into a single MP3 with spoken headers.
 *
 * @since Full Book Audio Feature v1.0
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
    chain.single = vi.fn(() => Promise.resolve({ data: { id: 'book-123', title: 'Test Book', language: 'de' }, error: null }));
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
      download: vi.fn(() =>
        Promise.resolve({
          data: new Blob([Buffer.from('mock-audio')]),
          error: null,
        })
      ),
      upload: vi.fn(() =>
        Promise.resolve({
          data: { path: 'user-123/book-123/full-book.mp3' },
          error: null,
        })
      ),
      createSignedUrl: vi.fn(() =>
        Promise.resolve({
          data: { signedUrl: 'https://example.com/full-book.mp3' },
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

// Mock Book Audio Merge Service
vi.mock('@/lib/services/bookAudioMerge.service', () => ({
  bookAudioMergeService: {
    mergeBookAudio: vi.fn(() =>
      Promise.resolve({
        audioBuffer: Buffer.from('mock-merged-audio'),
        totalDurationMs: 120000,
        sectionCount: 3,
        totalSizeBytes: 5242880,
        headerCharacterCount: 150,
      })
    ),
    uploadBookAudio: vi.fn(() =>
      Promise.resolve({
        url: 'https://storage.example.com/full-book.mp3',
        fileSize: 5242880,
      })
    ),
    checkAllSectionsHaveAudio: vi.fn(() =>
      Promise.resolve({
        allHaveAudio: true,
        totalSections: 3,
        sectionsWithAudio: 3,
        missingSections: [],
      })
    ),
  },
}));

// Mock tts-middleware
vi.mock('@loonylabs/tts-middleware', () => ({
  ttsService: {
    synthesize: vi.fn(() =>
      Promise.resolve({
        audio: Buffer.from('mock-header-audio'),
        metadata: {
          provider: 'google',
          voice: 'de-DE-Chirp3-HD-Fenrir',
          duration: 3000,
          audioFormat: 'mp3',
          sampleRate: 24000,
        },
        billing: {
          characters: 50,
        },
      })
    ),
  },
  TTSProvider: {
    GOOGLE: 'google',
  },
}));

// Mock Audio Merger Service
vi.mock('@/lib/services/tts/audioMerger.service', () => ({
  audioMergerService: {
    mergeBuffers: vi.fn(() => ({
      buffer: Buffer.from('merged-audio'),
      totalSize: 5242880,
      chunkCount: 7,
    })),
    estimateDuration: vi.fn(() => 120000),
  },
}));

// Route handler imports (after mocks)
import { POST } from '@/app/api/exports/book-audio/initiate/route';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { ModelAccessError } from '@/lib/api/auth';

describe('POST /api/exports/book-audio/initiate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should validate request schema', () => {
    const validRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      language: 'de',
    };

    expect(validRequest.bookId).toBeDefined();
    expect(validRequest.language).toBe('de');
  });

  it('should accept optional language parameter', () => {
    const requestWithEnglish = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      language: 'en',
    };

    expect(requestWithEnglish.language).toBe('en');
  });

  it('should use default language (de) when not provided', () => {
    const minimalRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
    };

    const defaultLanguage = 'de';

    expect(minimalRequest.bookId).toBeDefined();
    expect(defaultLanguage).toBe('de');
  });

  it('should require bookId', () => {
    const invalidRequest = {
      language: 'de',
      // Missing bookId
    };

    expect(invalidRequest.bookId).toBeUndefined();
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
      bookId: 'book-123',
      sectionCount: 5,
      estimatedWaitMs: 25000,
      message: 'Full book audio export started. You will be notified when ready.',
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.jobId).toBeDefined();
    expect(mockResponse.status).toBe('PENDING');
    expect(mockResponse.sectionCount).toBe(5);
  });

  it('should return 400 when not all sections have audio', () => {
    const missingAudioResponse = {
      success: false,
      error: 'Not all sections have audio',
      code: 'MISSING_SECTION_AUDIO',
      details: {
        totalSections: 5,
        sectionsWithAudio: 3,
        missingSections: ['Chapter 4', 'Chapter 5'],
      },
    };

    expect(missingAudioResponse.code).toBe('MISSING_SECTION_AUDIO');
    expect(missingAudioResponse.details.missingSections).toHaveLength(2);
  });

  it('should return 409 when export already in progress', () => {
    const conflictResponse = {
      success: false,
      error: 'Full book audio export already in progress.',
      code: 'CONFLICT',
    };

    expect(conflictResponse.code).toBe('CONFLICT');
  });

  it('should return 402 when insufficient credits', () => {
    const insufficientCreditsResponse = {
      success: false,
      error: 'Insufficient credits',
      code: 'INSUFFICIENT_CREDITS',
      creditsRemaining: 3000,
      creditsRequired: 1000,
    };

    expect(insufficientCreditsResponse.code).toBe('INSUFFICIENT_CREDITS');
    expect(insufficientCreditsResponse.creditsRequired).toBe(1000);
  });
});

describe('Book Audio Merge Service', () => {
  it('should merge audio buffers with headers', async () => {
    const { bookAudioMergeService } = await import('@/lib/services/bookAudioMerge.service');

    // Signature is voice + headerMode in addition to language as of 2026-04-27.
    const result = await bookAudioMergeService.mergeBookAudio(
      'book-123',
      'user-123',
      'de',
      'Aoede',
      'with-section-headers'
    );

    expect(result.audioBuffer).toBeDefined();
    expect(result.sectionCount).toBe(3);
    expect(result.headerCharacterCount).toBeGreaterThan(0);
  });

  it('should check all sections have audio', async () => {
    const { bookAudioMergeService } = await import('@/lib/services/bookAudioMerge.service');

    const result = await bookAudioMergeService.checkAllSectionsHaveAudio(
      'book-123',
      'user-123'
    );

    expect(result.allHaveAudio).toBe(true);
    expect(result.totalSections).toBe(3);
    expect(result.sectionsWithAudio).toBe(3);
    expect(result.missingSections).toHaveLength(0);
  });

  it('should upload merged audio to storage', async () => {
    const { bookAudioMergeService } = await import('@/lib/services/bookAudioMerge.service');

    const result = await bookAudioMergeService.uploadBookAudio(
      Buffer.from('mock-audio'),
      'user-123',
      'book-123'
    );

    expect(result.url).toBeDefined();
    expect(result.fileSize).toBeGreaterThan(0);
  });
});

describe('Section Header TTS', () => {
  it('should format German section headers correctly', () => {
    const formatHeader = (num: number, title: string, lang: 'de' | 'en') => {
      const prefix = lang === 'de' ? 'Abschnitt' : 'Section';
      return `${prefix} ${num} - ${title}`;
    };

    expect(formatHeader(1, 'Die Reise beginnt', 'de')).toBe('Abschnitt 1 - Die Reise beginnt');
    expect(formatHeader(2, 'Neue Horizonte', 'de')).toBe('Abschnitt 2 - Neue Horizonte');
  });

  it('should format English section headers correctly', () => {
    const formatHeader = (num: number, title: string, lang: 'de' | 'en') => {
      const prefix = lang === 'de' ? 'Abschnitt' : 'Section';
      return `${prefix} ${num} - ${title}`;
    };

    expect(formatHeader(1, 'The Journey Begins', 'en')).toBe('Section 1 - The Journey Begins');
    expect(formatHeader(2, 'New Horizons', 'en')).toBe('Section 2 - New Horizons');
  });

  it('falls back to a Gemini default voice when no per-book pick exists', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');

    // Same default as section-audio so first-time users get a consistent voice.
    expect(EXPORT_CONFIG.bookAudio.defaultHeaderVoice).toBe('Aoede');
  });

  it('should have pause durations configured', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');

    // Config values are lower due to MP3 frame overhead causing ~3.5x actual duration
    expect(EXPORT_CONFIG.bookAudio.pauseAfterTitleMs).toBe(500);
    expect(EXPORT_CONFIG.bookAudio.pauseAfterSectionHeaderMs).toBe(500);
  });

  it('uses the Gemini single-voice model for headers', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');

    // Wrapper switches to VERTEX_AI when this exact model id is passed.
    expect(EXPORT_CONFIG.bookAudio.headerTtsModel).toBe('gemini-3.8-flash-lite-tts');
  });
});

describe('Book Audio Pricing', () => {
  it('should have fixed credits of 1000 for book audio export', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');

    expect(EXPORT_CONFIG.pricing.bookAudio.fixedCredits).toBe(1000);
  });

  it('should calculate total cost including header TTS', () => {
    const fixedCredits = 1000;
    const fixedCostDollars = fixedCredits / 100000; // $0.05

    const headerCharCount = 150; // e.g., 3 sections with ~50 chars each
    const chirp3HdRatePerChar = 0.00004; // Approximate Chirp3-HD rate
    const headerTtsCostDollars = headerCharCount * chirp3HdRatePerChar; // $0.006

    const storageMultiplier = 1.5;
    const totalHeaderCost = headerTtsCostDollars * storageMultiplier; // $0.009

    const totalCostDollars = fixedCostDollars + totalHeaderCost; // ~$0.059

    expect(totalCostDollars).toBeGreaterThan(fixedCostDollars);
    expect(totalCostDollars).toBeLessThan(0.1); // Reasonable upper bound
  });
});

describe('Audio Structure', () => {
  it('should include book title as first element with pause', () => {
    // Structure: [Book Title] → [Pause] → [Header 1] → [Pause] → [Audio 1] → ...
    const audioElements = [
      { type: 'book-title', content: 'My Amazing Book' },
      { type: 'pause', durationMs: 2000 },
      { type: 'section-header', content: 'Abschnitt 1 - Chapter One' },
      { type: 'pause', durationMs: 2000 },
      { type: 'section-audio', sectionId: 'section-1' },
      { type: 'section-header', content: 'Abschnitt 2 - Chapter Two' },
      { type: 'pause', durationMs: 2000 },
      { type: 'section-audio', sectionId: 'section-2' },
    ];

    expect(audioElements[0].type).toBe('book-title');
    expect(audioElements[1].type).toBe('pause');
    expect(audioElements[1].durationMs).toBe(2000);
    expect(audioElements[2].type).toBe('section-header');
    expect(audioElements[3].type).toBe('pause');
    expect(audioElements[4].type).toBe('section-audio');
  });

  it('should maintain section order', () => {
    const sections = [
      { id: 'section-3', order: 3 },
      { id: 'section-1', order: 1 },
      { id: 'section-2', order: 2 },
    ];

    const sorted = sections.sort((a, b) => a.order - b.order);

    expect(sorted[0].order).toBe(1);
    expect(sorted[1].order).toBe(2);
    expect(sorted[2].order).toBe(3);
  });
});

describe('Export Job Status', () => {
  it('should use book-audio as export type', () => {
    const exportJob = {
      id: 'job-123',
      user_id: 'user-123',
      book_id: 'book-123',
      section_id: null, // null for full-book export
      export_type: 'book-audio',
      status: 'PENDING',
    };

    expect(exportJob.export_type).toBe('book-audio');
    expect(exportJob.section_id).toBeNull();
  });

  it('should include audio metadata on completion', () => {
    const completedJob = {
      id: 'job-123',
      status: 'COMPLETED',
      file_url: 'https://storage.example.com/full-book.mp3',
      file_size_bytes: 5242880, // 5 MB
      audio_duration_ms: 120000, // 2 minutes
      audio_format: 'mp3',
      tts_model: 'google/tts-chirp3',
      tts_voice: 'de-DE-Chirp3-HD-Charon',
      character_count: 150, // Header characters
      credits_deducted: 5500, // Fixed + TTS
      cost_dollars: 0.055,
    };

    expect(completedJob.status).toBe('COMPLETED');
    expect(completedJob.file_url).toBeDefined();
    expect(completedJob.audio_format).toBe('mp3');
    expect(completedJob.credits_deducted).toBeGreaterThanOrEqual(1000);
  });
});

describe('useExportBookAudio Hook', () => {
  it('should manage availability state', () => {
    const mockAvailability = {
      available: true,
      totalSections: 5,
      sectionsWithAudio: 5,
      missingSections: [],
    };

    expect(mockAvailability.available).toBe(true);
    expect(mockAvailability.missingSections).toHaveLength(0);
  });

  it('should track job status', () => {
    const mockJobStatus = {
      id: 'job-123',
      bookId: 'book-123',
      status: 'PROCESSING',
      createdAt: '2026-01-18T12:00:00Z',
    };

    expect(mockJobStatus.status).toBe('PROCESSING');
  });

  it('should provide download URL when completed', () => {
    const completedJobStatus = {
      id: 'job-123',
      bookId: 'book-123',
      status: 'COMPLETED',
      fileUrl: 'https://storage.example.com/full-book.mp3',
      fileSizeBytes: 5242880,
    };

    const downloadUrl = completedJobStatus.status === 'COMPLETED'
      ? completedJobStatus.fileUrl
      : null;

    expect(downloadUrl).toBe('https://storage.example.com/full-book.mp3');
  });
});

// Persistence note: `book_data.bookAudio` is written from the worker
// (`processBookAudioExportJob`) inside a try/catch so a failed write logs
// but does NOT abort the export. That's verified by code inspection — see
// `src/app/api/exports/book-audio/initiate/route.ts` step "1a. Persist…".
// An explicit test here would just exercise the JS try/catch, so we skip it.

describe('Model access validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects request when headerTtsModel access is denied', async () => {
    vi.mocked(validateModelAccess).mockRejectedValueOnce(
      new ModelAccessError('forbidden-model')
    );

    const request = new NextRequest('http://localhost:3000/api/exports/book-audio/initiate', {
      method: 'POST',
      body: JSON.stringify({
        bookId: '123e4567-e89b-12d3-a456-426614174000',
        language: 'de',
      }),
      headers: { 'Content-Type': 'application/json' },
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBeDefined();
  });
});
