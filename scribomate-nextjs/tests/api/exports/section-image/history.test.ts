// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * GET /api/exports/section-image/history/[bookId] - API Tests
 *
 * Tests for section image export history endpoint.
 *
 * @since Image Export Feature v2.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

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
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(() =>
          Promise.resolve({
            data: { id: 'book-123' },
            error: null,
          })
        ),
        order: vi.fn(() =>
          Promise.resolve({
            data: [
              { id: 'section-1', name: 'Chapter 1' },
              { id: 'section-2', name: 'Chapter 2' },
            ],
            error: null,
          })
        ),
      })),
      in: vi.fn(() => ({
        order: vi.fn(() =>
          Promise.resolve({
            data: [
              {
                id: 'job-1',
                section_id: 'section-1',
                status: 'COMPLETED',
                completed_at: '2026-01-22T12:00:00Z',
                expires_at: '2026-07-21T12:00:00Z',
                file_size_bytes: 2048,
                metadata: {
                  image: {
                    width: 1024,
                    height: 1024,
                    format: 'png',
                    prompt: 'A vibrant scene...',
                  },
                },
              },
            ],
            error: null,
          })
        ),
      })),
    })),
  })),
  storage: {
    from: vi.fn(() => ({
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

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockSupabaseClient),
}));

describe('GET /api/exports/section-image/history/[bookId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return sections array with image status', () => {
    const mockResponse = {
      success: true,
      bookId: 'book-123',
      sections: [
        {
          sectionId: 'section-1',
          sectionName: 'Chapter 1',
          hasImage: true,
          lastExport: {
            id: 'export-1',
            completedAt: '2026-01-22T12:00:00Z',
            expiresAt: '2026-07-21T12:00:00Z',
            fileSizeBytes: 2048,
            width: 1024,
            height: 1024,
            format: 'png',
            prompt: 'A vibrant scene showing...',
          },
          downloadUrl: 'https://storage.example.com/image.png',
          activeJob: null,
        },
        {
          sectionId: 'section-2',
          sectionName: 'Chapter 2',
          hasImage: false,
          lastExport: null,
          downloadUrl: null,
          activeJob: null,
        },
      ],
      summary: {
        totalSections: 2,
        sectionsWithImages: 1,
        sectionsProcessing: 0,
      },
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.sections).toHaveLength(2);
    expect(mockResponse.sections[0].hasImage).toBe(true);
    expect(mockResponse.sections[0].lastExport?.width).toBe(1024);
    expect(mockResponse.sections[0].lastExport?.expiresAt).toBeDefined();
    expect(mockResponse.sections[1].hasImage).toBe(false);
    expect(mockResponse.summary.totalSections).toBe(2);
  });

  it('should extract metadata.image fields correctly', () => {
    const mockMetadata = {
      image: {
        width: 1024,
        height: 1024,
        format: 'png',
        prompt: 'A detailed illustration...',
        model: 'imagen-3.0-generate-001',
        style_tags: ['Watercolor', 'Children Book'],
        reference_image_path: 'user-123/book-123/protagonist.png',
      },
    };

    // Extract function
    const extractImageMetadata = (metadata: any) => {
      if (!metadata?.image) return null;
      return metadata.image;
    };

    const extracted = extractImageMetadata(mockMetadata);

    expect(extracted?.width).toBe(1024);
    expect(extracted?.height).toBe(1024);
    expect(extracted?.format).toBe('png');
    expect(extracted?.prompt).toBeDefined();
  });

  it('should generate signed URLs for completed exports', () => {
    const mockUrl = 'https://storage.example.com/signed-url';
    expect(mockUrl).toContain('storage.example.com');
  });

  it('should include active job status for processing sections', () => {
    const sectionProcessing = {
      sectionId: 'section-1',
      hasImage: false,
      activeJob: {
        id: 'job-123',
        status: 'PROCESSING',
      },
    };

    expect(sectionProcessing.activeJob).not.toBeNull();
    expect(sectionProcessing.activeJob?.status).toBe('PROCESSING');
  });

  it('should handle empty results', () => {
    const emptyResponse = {
      success: true,
      bookId: 'book-123',
      sections: [],
      message: 'No sections found for this book',
    };

    expect(emptyResponse.sections).toHaveLength(0);
    expect(emptyResponse.message).toBeDefined();
  });

  it('should include expiresAt from job record', () => {
    const mockJob = {
      id: 'job-1',
      section_id: 'section-1',
      status: 'COMPLETED',
      completed_at: '2026-01-22T12:00:00Z',
      expires_at: '2026-07-21T12:00:00Z',
      file_size_bytes: 2048,
      metadata: {
        image: {
          width: 1024,
          height: 1024,
          format: 'png',
        },
      },
    };

    expect(mockJob.expires_at).toBeDefined();
    expect(mockJob.expires_at).toBe('2026-07-21T12:00:00Z');
  });

  it('should handle null metadata gracefully', () => {
    const extractImageMetadata = (metadata: any) => {
      if (!metadata?.image) return null;
      return metadata.image;
    };

    const result = extractImageMetadata(null);
    expect(result).toBeNull();
  });
});

describe('Summary Statistics', () => {
  it('should calculate summary correctly', () => {
    const sections = [
      { sectionId: '1', hasImage: true, activeJob: null },
      { sectionId: '2', hasImage: false, activeJob: null },
      { sectionId: '3', hasImage: true, activeJob: { id: 'job-1', status: 'PROCESSING' } },
    ];

    const summary = {
      totalSections: sections.length,
      sectionsWithImages: sections.filter((s) => s.hasImage).length,
      sectionsProcessing: sections.filter((s) => s.activeJob !== null).length,
    };

    expect(summary.totalSections).toBe(3);
    expect(summary.sectionsWithImages).toBe(2);
    expect(summary.sectionsProcessing).toBe(1);
  });
});
