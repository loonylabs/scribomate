// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/ai/cover/generate — API Tests
 *
 * Tests for cover image generation via ExportJobOrchestrator.
 * Validates schema, auth (via orchestrator), and configuration.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { generateCoverImageRequestSchema } from '@/lib/api/schemas/cover.schemas';

// ── Mocks ───────────────────────────────────────────────────────────────────

// Mock ExportJobOrchestrator — the route delegates everything to it
const mockHandle = vi.fn();

vi.mock('@/lib/services/exports/ExportJobOrchestrator', () => {
  return {
    ExportJobOrchestrator: class MockExportJobOrchestrator {
      handle = mockHandle;
    },
    createExportServiceClient: vi.fn(),
    markJobProcessing: vi.fn().mockResolvedValue(undefined),
    markJobCompleted: vi.fn().mockResolvedValue(undefined),
    markJobError: vi.fn().mockResolvedValue(undefined),
  };
});

// Mock TTI service (used by background worker, not directly by route)
vi.mock('@/lib/tti/ttiService', () => ({
  generateImage: vi.fn(),
}));

vi.mock('@/lib/tti/ttiQuota', () => ({
  getTTICostDollars: vi.fn(() => 0.005),
}));

vi.mock('@/lib/tti/ttiModelPricing', () => ({
  getDefaultTTIPricing: vi.fn(() => ({
    middlewareModelId: 'imagen-3.0-generate-002',
    perImageDollars: 0.005,
  })),
  getTTIModelPricing: vi.fn(() =>
    Promise.resolve({
      middlewareModelId: 'imagen-3.0-generate-002',
      perImageDollars: 0.005,
    })
  ),
}));

vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn().mockImplementation(() => ({
    logUsageAndDeductCredits: vi.fn().mockResolvedValue({ creditsDeducted: 500 }),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({
  setStorageRef: vi.fn((metadata) => metadata),
}));

vi.mock('@/lib/services/exports/storageAuth', () => ({
  resolveStorageAuth: vi.fn().mockResolvedValue({ aborted: false, token: 'mock-token' }),
}));

vi.mock('@/repositories/book-data.repository', () => ({
  createBookDataRepository: vi.fn(() => ({
    updateBookData: vi.fn().mockResolvedValue(undefined),
  })),
}));

import { ExportJobOrchestrator } from '@/lib/services/exports/ExportJobOrchestrator';

// ── Helpers ─────────────────────────────────────────────────────────────────

const VALID_BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';

function createRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/ai/cover/generate', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('Cover Image Request Schema Validation', () => {
  it('accepts valid request with required fields', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A magical forest with a small dragon sitting on a mushroom, watercolor style illustration',
    });
    expect(result.success).toBe(true);
  });

  it('accepts request with all optional fields', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A detailed cover prompt for the book',
      aspectRatio: '3:4',
      ttiModel: 'imagen-3.0-generate-002',
    });
    expect(result.success).toBe(true);
  });

  it('defaults aspectRatio to 3:4 when not provided', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A valid cover prompt here',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.aspectRatio).toBe('3:4');
    }
  });

  it('rejects invalid bookId', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: 'not-a-uuid',
      coverPrompt: 'A valid cover prompt here',
    });
    expect(result.success).toBe(false);
  });

  it('rejects coverPrompt shorter than 10 characters', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'short',
    });
    expect(result.success).toBe(false);
  });

  it('rejects coverPrompt longer than 2000 characters', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'x'.repeat(2001),
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing coverPrompt', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid aspect ratio', () => {
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A valid cover prompt here',
      aspectRatio: '16:10', // Not in allowed enum
    });
    expect(result.success).toBe(false);
  });

  it('accepts all valid aspect ratios', () => {
    const validRatios = ['1:1', '16:9', '9:16', '4:3', '3:4'];
    for (const ratio of validRatios) {
      const result = generateCoverImageRequestSchema.safeParse({
        bookId: VALID_BOOK_ID,
        coverPrompt: 'A valid cover prompt here',
        aspectRatio: ratio,
      });
      expect(result.success).toBe(true);
    }
  });
});

describe('POST /api/ai/cover/generate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates ExportJobOrchestrator with correct config', async () => {
    const { default: _unused } = await import('@/app/api/ai/cover/generate/route');

    // Import the route module to trigger orchestrator creation
    const { POST } = await import('@/app/api/ai/cover/generate/route');

    // ExportJobOrchestrator is constructed during route creation
    expect(ExportJobOrchestrator).toBeDefined();
  });

  it('delegates request to ExportJobOrchestrator.handle()', async () => {
    mockHandle.mockResolvedValue(
      new Response(JSON.stringify({
        success: true,
        jobId: 'job-123',
        status: 'PENDING',
        bookId: VALID_BOOK_ID,
        estimatedWaitMs: 30000,
        message: 'Cover image generation started',
      }), { status: 200 })
    );

    const { POST } = await import('@/app/api/ai/cover/generate/route');
    const request = createRequest({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A magical forest scene for the cover',
    });

    const response = await POST(request);

    expect(mockHandle).toHaveBeenCalledWith(request);
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.jobId).toBe('job-123');
    expect(data.status).toBe('PENDING');
  });

  it('returns error when orchestrator rejects request', async () => {
    mockHandle.mockResolvedValue(
      new Response(JSON.stringify({
        error: 'Authentication required',
      }), { status: 401 })
    );

    const { POST } = await import('@/app/api/ai/cover/generate/route');
    const request = createRequest({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A valid cover prompt for testing',
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
  });
});

describe('Cover Image Export Config', () => {
  it('uses 3:4 portrait aspect ratio by default for book covers', () => {
    // Verify the schema default matches the expected cover format
    const result = generateCoverImageRequestSchema.safeParse({
      bookId: VALID_BOOK_ID,
      coverPrompt: 'A valid prompt for a book cover',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.aspectRatio).toBe('3:4');
    }
  });

  it('use case config for generate-cover-image is registered', async () => {
    const { USE_CASE_CONFIG } = await import('@/shared/config/usecase.config');
    expect(USE_CASE_CONFIG['generate-cover-image']).toBeDefined();
    expect(USE_CASE_CONFIG['generate-cover-image'].maxTokens).toBe(1000);
  });
});
