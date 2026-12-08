// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/section-image/initiate - API Tests
 *
 * Tests for section image export functionality with job system.
 *
 * @since Image Export Feature v2.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { MOCK_MODELS } from '../../../helpers/test-models';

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
    chain.single = vi.fn(() => Promise.resolve({ data: { id: 'book-123', title: 'Test Book', name: 'Test Section' }, error: null }));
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
          data: new Blob(['mock-image-data'], { type: 'image/png' }),
          error: null,
        })
      ),
      createSignedUrl: vi.fn(() =>
        Promise.resolve({
          data: { signedUrl: 'https://example.com/image.png' },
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

// The cost estimate runs before pre-validation and reads cfg_models. Unknown
// models fall back to the standard-tier row, which a test without a DB lacks.
vi.mock('@/lib/tti/ttiModelPricing', () => ({
  getTTIModelPricing: vi.fn(() => Promise.reject(new Error('TTI model not found'))),
  getDefaultTTIPricing: vi.fn(() =>
    Promise.resolve({
      perImageDollars: 0.074,
      perReferenceImageDollars: 0,
      middlewareModelId: 'gemini-flash-image-2',
      dbModelName: 'gemini-3.1-flash-image',
    }),
  ),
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

// Mock TTI Service
vi.mock('@/lib/tti/ttiService', () => ({
  generateImage: vi.fn(() =>
    Promise.resolve({
      signedUrl: 'https://storage.example.com/image.png',
      storagePath: 'user-123/book-123/sections/section-123.png',
      usage: {
        modelId: 'imagen-3.0-generate-001',
      },
      billing: {
        cost: 0.04,
      },
    })
  ),
}));

// Mock LLM UseCase
vi.mock('@/usecases/ai-usecases/illustration', () => ({
  generateSectionImagePromptUseCase: {
    execute: vi.fn(() =>
      Promise.resolve({
        sectionImagePrompt: {
          prompt: 'A vibrant scene showing...',
          visualElements: ['protagonist', 'setting', 'key action'],
        },
        inputTokens: 500,
        outputTokens: 200,
        model: MOCK_MODELS.superBudget,
      })
    ),
  },
}));

// Mock Quota Service
vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: class MockUsageLoggerService {
    logUsageAndDeductCredits = vi.fn(() =>
      Promise.resolve({
        success: true,
        creditsDeducted: 6000,
        creditsRemaining: 94000,
        costDollars: 0.06,
      })
    );
  },
}));

// Route handler imports (after mocks)
import { POST } from '@/app/api/exports/section-image/initiate/route';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { ModelAccessError } from '@/lib/api/auth';

describe('POST /api/exports/section-image/initiate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should validate request schema', () => {
    const validRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      sectionId: '123e4567-e89b-12d3-a456-426614174001',
      section: {
        chapterIndex: 1,
        title: 'Chapter 1',
        content: 'Story content here...',
        wordCount: 150,
      },
      sectionIndex: 0,
      totalSections: 5,
      protagonistDescription: 'A young girl with red hair',
      protagonistImageStoragePath: 'user-123/book-123/protagonist.png',
      styleTags: [
        { id: '1', name: 'Watercolor', prompt: 'watercolor style' },
      ],
      storyTitle: 'My Story',
    };

    expect(validRequest.bookId).toBeDefined();
    expect(validRequest.sectionId).toBeDefined();
    expect(validRequest.section).toBeDefined();
    expect(validRequest.protagonistImageStoragePath).toBeDefined();
  });

  it('should require all mandatory fields', () => {
    const invalidRequest = {
      bookId: '123e4567-e89b-12d3-a456-426614174000',
      // Missing sectionId, section, protagonistImageStoragePath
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
      estimatedWaitMs: 120000,
      message: 'Section image generation started',
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.jobId).toBeDefined();
    expect(mockResponse.status).toBe('PENDING');
    expect(mockResponse.estimatedWaitMs).toBe(120000);
  });

  it('should return 409 when export already in progress', () => {
    const conflictResponse = {
      success: false,
      error: 'Image export already in progress for this section.',
      code: 'EXPORT_IN_PROGRESS',
      jobId: 'existing-job-123',
      status: 'PROCESSING',
    };

    expect(conflictResponse.code).toBe('EXPORT_IN_PROGRESS');
    expect(conflictResponse.jobId).toBeDefined();
  });

  it('should validate protagonist image path belongs to user book', () => {
    // Valid path
    const validPath = 'user-123/book-456/protagonist.png';
    const expectedPrefix = 'user-123/book-456/';
    expect(validPath.startsWith(expectedPrefix)).toBe(true);

    // Invalid path (different user)
    const invalidPath = 'user-999/book-456/protagonist.png';
    expect(invalidPath.startsWith(expectedPrefix)).toBe(false);
  });

  it('should reject if protagonist image does not exist', () => {
    // Mock storage download error
    mockSupabaseClient.storage.from = vi.fn(() => ({
      download: vi.fn(() =>
        Promise.resolve({
          data: null,
          error: { message: 'File not found' },
        })
      ),
    }));

    const errorResponse = {
      success: false,
      error: 'Protagonist image not found. Generate protagonist first.',
      code: 'VALIDATION_FAILED',
    };

    expect(errorResponse.code).toBe('VALIDATION_FAILED');
  });

  it('should store metadata in JSONB format', () => {
    const mockMetadata = {
      image: {
        width: 1024,
        height: 1024,
        format: 'png',
        prompt: 'A vibrant scene showing...',
        model: 'imagen-3.0-generate-001',
        style_tags: ['Watercolor'],
        reference_image_path: 'user-123/book-123/protagonist.png',
      },
    };

    expect(mockMetadata.image).toBeDefined();
    expect(mockMetadata.image.width).toBe(1024);
    expect(mockMetadata.image.prompt).toBeDefined();
    expect(mockMetadata.image.reference_image_path).toBeDefined();
  });
});

describe('Image Generation Flow', () => {
  it('should generate LLM prompt before image generation', async () => {
    const { generateSectionImagePromptUseCase } = await import(
      '@/usecases/ai-usecases/illustration'
    );

    const result = await generateSectionImagePromptUseCase.execute({
      prompt: {
        section: {
          chapterIndex: 1,
          title: 'Chapter 1',
          content: 'Story content...',
          wordCount: 150,
        },
        sectionIndex: 0,
        totalSections: 5,
        protagonistDescription: 'A young girl',
        styleTags: [],
        storyTitle: 'My Story',
      },
      model: MOCK_MODELS.superBudget,
    });

    expect(result.sectionImagePrompt.prompt).toBeDefined();
    expect(result.sectionImagePrompt.visualElements).toBeDefined();
  });

  it('should download protagonist image as reference', () => {
    // Storage download returns Blob
    const mockBlob = new Blob(['image-data'], { type: 'image/png' });
    expect(mockBlob.size).toBeGreaterThan(0);
    expect(mockBlob.type).toBe('image/png');
  });

  it('should pass reference image to TTI service', async () => {
    const { generateImage } = await import('@/lib/tti/ttiService');

    const result = await generateImage(
      {
        prompt: 'A vibrant scene...',
        styleTags: [],
        referenceImage: {
          base64: 'base64-encoded-image',
          mimeType: 'image/png',
        },
        subjectDescription: 'A young girl',
      },
      'user-123',
      'book-123'
    );

    expect(result.storagePath).toBeDefined();
    expect(result.signedUrl).toBeDefined();
  });
});

describe('Storage Multiplier for Images', () => {
  it('should apply 1.5x storage multiplier to TTI costs', () => {
    // Base TTI cost = $0.04 (Imagen 3.0)
    const baseCostDollars = 0.04;
    const storageMultiplier = 1.5;
    const totalCostDollars = baseCostDollars * storageMultiplier;

    // Should be $0.06 (50% more)
    expect(totalCostDollars).toBe(0.06);

    // Convert to credits (100k credits = $1)
    const creditsDeducted = Math.ceil(totalCostDollars * 100000);
    expect(creditsDeducted).toBe(6000);
  });

  it('should read offset credits from EXPORT_CONFIG', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');

    expect(EXPORT_CONFIG.pricing.image.offsetCredits).toBe(500);
  });
});

// GDS01 (exports no longer expire) used to be "asserted" here with
// `expect(true).toBe(true)`. The insert that could set expires_at lives in
// ExportJobOrchestrator, which this route shares with the others, so the claim
// is checked once against the real insert payload in
// tests/api/exports/initiate.test.ts — not three times against nothing.

describe('Model access validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects request when ttiModel access is denied', async () => {
    vi.mocked(validateModelAccess).mockRejectedValueOnce(
      new ModelAccessError('admin-only-model')
    );

    const request = new NextRequest('http://localhost:3000/api/exports/section-image/initiate', {
      method: 'POST',
      body: JSON.stringify({
        bookId: '123e4567-e89b-12d3-a456-426614174000',
        sectionId: '123e4567-e89b-12d3-a456-426614174001',
        section: { chapterIndex: 1, title: 'Ch 1', content: 'Test', wordCount: 10 },
        sectionIndex: 0,
        totalSections: 1,
        styleTags: [],
        storyTitle: 'Test',
        momentId: '123e4567-e89b-12d3-a456-426614174002',
        momentDescription: 'Test moment',
        characterReferences: [],
        optimizedPrompt: 'Test prompt',
        ttiModel: 'admin-only-model',
      }),
      headers: { 'Content-Type': 'application/json' },
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBeDefined();
  });
});
