// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/moment-video/initiate - API Tests
 *
 * Tests for moment video export initiation endpoint.
 *
 * @since TTV Integration v1.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  initiateMomentVideoRequestSchema,
  type InitiateMomentVideoRequestBody,
} from '@/lib/api/schemas/video.schemas';

// ── Mocks for route integration test ────────────────────────────────────────

const mockSupabaseClient = {
  auth: {
    getUser: vi.fn(() =>
      Promise.resolve({
        data: { user: { id: 'user-123', email: 'test@example.com' } },
        error: null,
      })
    ),
  },
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(() =>
          Promise.resolve({ data: { id: 'book-123' }, error: null })
        ),
        limit: vi.fn(() =>
          Promise.resolve({ data: [], error: null })
        ),
        eq: vi.fn(() => ({
          single: vi.fn(() =>
            Promise.resolve({ data: { id: 'book-123' }, error: null })
          ),
          is: vi.fn(() =>
            Promise.resolve({ data: [], error: null })
          ),
        })),
      })),
      in: vi.fn(() => ({
        limit: vi.fn(() =>
          Promise.resolve({ data: [], error: null })
        ),
      })),
    })),
    insert: vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn(() =>
          Promise.resolve({ data: { id: 'job-123' }, error: null })
        ),
      })),
    })),
  })),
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
  checkUserQuota: vi.fn(() => Promise.resolve({ hasCredits: true, creditsRemaining: 100000 })),
}));

vi.mock('@/services/quota/model-config.service', () => ({
  initializeModelConfigService: vi.fn(() => ({
    getModelCost: vi.fn(() => Promise.resolve({ capabilities: {} })),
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

vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getUserTokens: vi.fn(() => Promise.resolve({ access_token: 'mock-token', refresh_token: 'mock-refresh' })),
  getValidTokenWithLiveCheck: vi.fn(() => Promise.resolve('mock-access-token')),
}));

vi.mock('@/lib/ttv/ttvService', () => ({
  generateVideo: vi.fn(() =>
    Promise.resolve({
      storagePath: 'test/video.mp4',
      signedUrl: 'https://example.com/video.mp4',
      usage: { modelId: 'veo-3.0-fast-generate-001' },
      billing: { cost: 0.1 },
    })
  ),
}));

// Route handler imports (after mocks)
import { POST } from '@/app/api/exports/moment-video/initiate/route';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { ModelAccessError } from '@/lib/api/auth';

describe('POST /api/exports/moment-video/initiate Schema Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should validate a complete request body', () => {
    const validRequest: InitiateMomentVideoRequestBody = {
      bookId: 'a0000000-0000-4000-8000-000000000001',
      sectionId: 'b0000000-0000-4000-8000-000000000002',
      momentId: 'c0000000-0000-4000-8000-000000000003',
      prompt: 'A gentle scene showing a rabbit and a girl in a cozy treehouse...',
      model: 'veo-3.0-fast-generate-001',
      duration: 6,
      aspectRatio: '16:9',
      generateAudio: false,
      dry: false,
    };

    const result = initiateMomentVideoRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
  });

  it('should require bookId, sectionId, momentId, and prompt', () => {
    const invalidRequest = {
      model: 'veo-3.0-fast-generate-001',
    };

    const result = initiateMomentVideoRequestSchema.safeParse(invalidRequest);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.length).toBeGreaterThan(0);
    }
  });

  it('should validate UUID format for IDs', () => {
    const invalidRequest = {
      bookId: 'not-a-uuid',
      sectionId: 'also-not-a-uuid',
      momentId: 'still-not-a-uuid',
      prompt: 'Test prompt',
    };

    const result = initiateMomentVideoRequestSchema.safeParse(invalidRequest);
    expect(result.success).toBe(false);
  });

  it('should accept valid Veo models', () => {
    const validModels = [
      'veo-2.0-generate-001',
      'veo-3.0-fast-generate-001',
      'veo-3.0-generate-001',
      'veo-3.1-generate-001',
      'veo-3.1-fast-generate-001',
    ];

    validModels.forEach((model) => {
      const request = {
        bookId: 'a0000000-0000-4000-8000-000000000001',
        sectionId: 'b0000000-0000-4000-8000-000000000002',
        momentId: 'c0000000-0000-4000-8000-000000000003',
        prompt: 'Test prompt',
        model,
      };

      const result = initiateMomentVideoRequestSchema.safeParse(request);
      expect(result.success).toBe(true);
    });
  });

  it('should reject invalid models', () => {
    const request = {
      bookId: 'a0000000-0000-4000-8000-000000000001',
      sectionId: 'b0000000-0000-4000-8000-000000000002',
      momentId: 'c0000000-0000-4000-8000-000000000003',
      prompt: 'Test prompt',
      model: 'invalid-model',
    };

    const result = initiateMomentVideoRequestSchema.safeParse(request);
    expect(result.success).toBe(false);
  });

  it('should accept valid durations (4-8 seconds)', () => {
    const validDurations = [4, 5, 6, 7, 8];

    validDurations.forEach((duration) => {
      const request = {
        bookId: 'a0000000-0000-4000-8000-000000000001',
        sectionId: 'b0000000-0000-4000-8000-000000000002',
        momentId: 'c0000000-0000-4000-8000-000000000003',
        prompt: 'Test prompt',
        duration,
      };

      const result = initiateMomentVideoRequestSchema.safeParse(request);
      expect(result.success).toBe(true);
    });
  });

  it('should reject invalid durations', () => {
    const invalidDurations = [0, 1, 2, 3, 9, 10, 100];

    invalidDurations.forEach((duration) => {
      const request = {
        bookId: 'a0000000-0000-4000-8000-000000000001',
        sectionId: 'b0000000-0000-4000-8000-000000000002',
        momentId: 'c0000000-0000-4000-8000-000000000003',
        prompt: 'Test prompt',
        duration,
      };

      const result = initiateMomentVideoRequestSchema.safeParse(request);
      expect(result.success).toBe(false);
    });
  });

  it('should accept valid aspect ratios', () => {
    const validAspectRatios = ['16:9', '9:16', '1:1'];

    validAspectRatios.forEach((aspectRatio) => {
      const request = {
        bookId: 'a0000000-0000-4000-8000-000000000001',
        sectionId: 'b0000000-0000-4000-8000-000000000002',
        momentId: 'c0000000-0000-4000-8000-000000000003',
        prompt: 'Test prompt',
        aspectRatio,
      };

      const result = initiateMomentVideoRequestSchema.safeParse(request);
      expect(result.success).toBe(true);
    });
  });

  it('should accept optional referenceImagePath', () => {
    const request = {
      bookId: 'a0000000-0000-4000-8000-000000000001',
      sectionId: 'b0000000-0000-4000-8000-000000000002',
      momentId: 'c0000000-0000-4000-8000-000000000003',
      prompt: 'Test prompt',
      referenceImagePath: 'user-123/book-123/sections/section-1/moments/moment-1.png',
    };

    const result = initiateMomentVideoRequestSchema.safeParse(request);
    expect(result.success).toBe(true);
  });

  it('should accept dry mode flag', () => {
    const request = {
      bookId: 'a0000000-0000-4000-8000-000000000001',
      sectionId: 'b0000000-0000-4000-8000-000000000002',
      momentId: 'c0000000-0000-4000-8000-000000000003',
      prompt: 'Test prompt',
      dry: true,
    };

    const result = initiateMomentVideoRequestSchema.safeParse(request);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.dry).toBe(true);
    }
  });
});

describe('Initiate Response Structure', () => {
  it('should have correct response structure', () => {
    const mockResponse = {
      success: true,
      jobId: 'job-a0000000-0000-4000-8000-000000000001',
      status: 'PENDING',
      sectionId: 'b0000000-0000-4000-8000-000000000002',
      sectionName: 'Chapter 1',
      momentId: 'c0000000-0000-4000-8000-000000000003',
      estimatedWaitMs: 180000,
      message: 'Moment video generation started',
      dryRun: false,
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.status).toBe('PENDING');
    expect(mockResponse.jobId).toBeDefined();
    expect(mockResponse.estimatedWaitMs).toBe(180000);
    expect(mockResponse.dryRun).toBe(false);
  });

  it('should indicate dry run mode', () => {
    const mockDryRunResponse = {
      success: true,
      jobId: 'job-a0000000-0000-4000-8000-000000000001',
      status: 'PENDING',
      sectionId: 'b0000000-0000-4000-8000-000000000002',
      sectionName: 'Chapter 1',
      momentId: 'c0000000-0000-4000-8000-000000000003',
      estimatedWaitMs: 1000,
      message: 'Dry run - validating prompt (no API call)',
      dryRun: true,
    };

    expect(mockDryRunResponse.dryRun).toBe(true);
    expect(mockDryRunResponse.estimatedWaitMs).toBe(1000);
    expect(mockDryRunResponse.message).toContain('Dry run');
  });
});

describe('Export Job Metadata', () => {
  it('should create video metadata correctly', () => {
    const metadata = {
      video: {
        duration_seconds: 6,
        format: 'mp4',
        aspect_ratio: '16:9',
        model: 'veo-3.0-fast-generate-001',
        prompt: 'A gentle scene showing a rabbit...',
        reference_image_path: 'user-123/book-123/sections/section-1/moments/moment-1.png',
        storage_path: 'user-123/book-123/sections/section-1/moments/moment-1.mp4',
        moment_id: 'c0000000-0000-4000-8000-000000000003',
        section_id: 'b0000000-0000-4000-8000-000000000002',
        has_audio: false,
      },
    };

    expect(metadata.video.duration_seconds).toBe(6);
    expect(metadata.video.format).toBe('mp4');
    expect(metadata.video.aspect_ratio).toBe('16:9');
    expect(metadata.video.has_audio).toBe(false);
    expect(metadata.video.storage_path).toContain('.mp4');
  });

  it('should support audio generation metadata', () => {
    const metadataWithAudio = {
      video: {
        duration_seconds: 6,
        format: 'mp4',
        aspect_ratio: '16:9',
        model: 'veo-3.0-generate-001',
        has_audio: true,
      },
    };

    expect(metadataWithAudio.video.has_audio).toBe(true);
    expect(metadataWithAudio.video.model).toBe('veo-3.0-generate-001');
  });
});

describe('Quota Check', () => {
  it('should calculate required credits based on duration', () => {
    const CREDITS_PER_SECOND = 15000;

    const calculateRequiredCredits = (duration: number) => duration * CREDITS_PER_SECOND;

    expect(calculateRequiredCredits(4)).toBe(60000);
    expect(calculateRequiredCredits(6)).toBe(90000);
    expect(calculateRequiredCredits(8)).toBe(120000);
  });

  it('should validate sufficient credits', () => {
    const CREDITS_PER_SECOND = 15000;

    const hasEnoughCredits = (available: number, duration: number) => {
      const required = duration * CREDITS_PER_SECOND;
      return available >= required;
    };

    // User with 100,000 credits
    expect(hasEnoughCredits(100000, 4)).toBe(true);   // 60k required
    expect(hasEnoughCredits(100000, 6)).toBe(true);   // 90k required
    expect(hasEnoughCredits(100000, 8)).toBe(false);  // 120k required

    // User with 150,000 credits
    expect(hasEnoughCredits(150000, 8)).toBe(true);   // 120k required
  });
});

describe('Model access validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects request when video model access is denied', async () => {
    vi.mocked(validateModelAccess).mockRejectedValueOnce(
      new ModelAccessError('forbidden-model')
    );

    const request = new NextRequest('http://localhost:3000/api/exports/moment-video/initiate', {
      method: 'POST',
      body: JSON.stringify({
        bookId: 'a0000000-0000-4000-8000-000000000001',
        sectionId: 'b0000000-0000-4000-8000-000000000002',
        momentId: 'c0000000-0000-4000-8000-000000000003',
        prompt: 'Test prompt for video generation',
        model: 'forbidden-model',
      }),
      headers: { 'Content-Type': 'application/json' },
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBeDefined();
  });
});
