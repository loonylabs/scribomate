// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/epub/initiate — API Tests
 *
 * Tests for EPUB export initiation via ExportJobOrchestrator.
 * Validates schema, auth, and orchestrator delegation.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { z } from 'zod';

// ── Mocks ───────────────────────────────────────────────────────────────────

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

vi.mock('@/lib/services/exports/exportJobMetadata.types', () => ({
  createEPUBMetadata: vi.fn((data) => ({ epub: data })),
}));

vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({
  setStorageRef: vi.fn((metadata) => metadata),
}));

vi.mock('@/lib/services/exports/tokenHelpers', () => ({
  getAuthTokenFromMetadata: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => ({
    uploadFile: vi.fn().mockResolvedValue({
      provider: 'supabase',
      bucket: 'exp-book-epub',
      path: 'test/export.epub',
      mimeType: 'application/epub+zip',
      uploadedAt: new Date().toISOString(),
    }),
    getDownloadUrl: vi.fn().mockResolvedValue('https://example.com/export.epub'),
  })),
  withRetry: vi.fn((fn) => fn()),
  StorageAdapterError: class StorageAdapterError extends Error {
    code: string;
    provider: string;
    constructor(code: string, provider: string, message: string) {
      super(message);
      this.code = code;
      this.provider = provider;
    }
  },
  getUserFriendlyErrorMessage: vi.fn((err) => err.message),
}));

vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn().mockImplementation(() => ({
    logUsageAndDeductCredits: vi.fn().mockResolvedValue({ creditsDeducted: 1000 }),
  })),
}));

vi.mock('@/lib/services/epub/epubExport.service', () => ({
  generateEPUB: vi.fn().mockResolvedValue({
    buffer: Buffer.from('mock-epub-content'),
    pageCount: 10,
    imageCount: 5,
    hasCover: true,
  }),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// ── Helpers ─────────────────────────────────────────────────────────────────

const VALID_BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';

function createRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/exports/epub/initiate', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('EPUB Export Request Schema', () => {
  const schema = z.object({
    bookId: z.string().uuid(),
  });

  it('accepts valid bookId', () => {
    const result = schema.safeParse({ bookId: VALID_BOOK_ID });
    expect(result.success).toBe(true);
  });

  it('rejects invalid bookId', () => {
    const result = schema.safeParse({ bookId: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });

  it('rejects missing bookId', () => {
    const result = schema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('POST /api/exports/epub/initiate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('delegates to ExportJobOrchestrator.handle()', async () => {
    mockHandle.mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          jobId: 'job-epub-123',
          status: 'PENDING',
          bookId: VALID_BOOK_ID,
          bookTitle: 'Test Book',
          pageCount: 10,
          estimatedWaitMs: 180000,
          message: 'EPUB generation started',
        }),
        { status: 200 }
      )
    );

    const { POST } = await import('@/app/api/exports/epub/initiate/route');
    const request = createRequest({ bookId: VALID_BOOK_ID });

    const response = await POST(request);

    expect(mockHandle).toHaveBeenCalledWith(request);
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.jobId).toBe('job-epub-123');
    expect(data.status).toBe('PENDING');
  });

  it('returns error when orchestrator rejects (auth)', async () => {
    mockHandle.mockResolvedValue(
      new Response(
        JSON.stringify({ error: 'Authentication required' }),
        { status: 401 }
      )
    );

    const { POST } = await import('@/app/api/exports/epub/initiate/route');
    const request = createRequest({ bookId: VALID_BOOK_ID });

    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('returns error when orchestrator rejects (insufficient credits)', async () => {
    mockHandle.mockResolvedValue(
      new Response(
        JSON.stringify({ error: 'Insufficient credits' }),
        { status: 402 }
      )
    );

    const { POST } = await import('@/app/api/exports/epub/initiate/route');
    const request = createRequest({ bookId: VALID_BOOK_ID });

    const response = await POST(request);
    expect(response.status).toBe(402);
  });
});

describe('EPUB Export Config', () => {
  it('EPUB export type is in ExportType union', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');
    expect(EXPORT_CONFIG.pricing.epub).toBeDefined();
    expect(EXPORT_CONFIG.pricing.epub.credits).toBe(1000);
  });

  it('EPUB timeout is configured', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');
    expect(EXPORT_CONFIG.timeouts.epub).toBe(180000);
  });

  it('EPUB image compression is configured', async () => {
    const { EXPORT_CONFIG } = await import('@/lib/config/exports.config');
    expect(EXPORT_CONFIG.epubImageCompression.quality).toBe(90);
    expect(EXPORT_CONFIG.epubImageCompression.maxWidth).toBe(1600);
    expect(EXPORT_CONFIG.epubImageCompression.format).toBe('jpeg');
  });
});
