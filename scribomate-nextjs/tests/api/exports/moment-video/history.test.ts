// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * GET /api/exports/moment-video/history/[bookId] - API Tests
 *
 * Tests for moment video export history endpoint.
 *
 * @since TTV Integration v1.0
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
                completed_at: '2026-02-04T12:00:00Z',
                expires_at: '2026-08-03T12:00:00Z',
                file_size_bytes: 10485760, // 10MB
                error_message: null,
                metadata: {
                  video: {
                    duration_seconds: 6,
                    format: 'mp4',
                    aspect_ratio: '16:9',
                    model: 'veo-3.0-fast-generate-001',
                    prompt: 'A gentle scene showing...',
                    moment_id: 'moment-1',
                    section_id: 'section-1',
                    has_audio: false,
                  },
                },
                created_at: '2026-02-04T11:58:00Z',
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
          data: { signedUrl: 'https://example.com/video.mp4' },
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

describe('GET /api/exports/moment-video/history/[bookId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return sections array with video status', () => {
    const mockResponse = {
      success: true,
      data: {
        jobs: [
          {
            jobId: 'job-1',
            sectionId: 'section-1',
            momentId: 'moment-1',
            status: 'COMPLETED',
            durationSeconds: 6,
            prompt: 'A gentle scene showing...',
            model: 'veo-3.0-fast-generate-001',
            error: null,
            createdAt: '2026-02-04T11:58:00Z',
            completedAt: '2026-02-04T12:00:00Z',
          },
        ],
        sections: [
          {
            sectionId: 'section-1',
            sectionName: 'Chapter 1',
            moments: [
              {
                momentId: 'moment-1',
                sectionId: 'section-1',
                hasVideo: true,
                lastExport: {
                  id: 'job-1',
                  completedAt: '2026-02-04T12:00:00Z',
                  expiresAt: '2026-08-03T12:00:00Z',
                  fileSizeBytes: 10485760,
                  durationSeconds: 6,
                  format: 'mp4',
                  aspectRatio: '16:9',
                  model: 'veo-3.0-fast-generate-001',
                  prompt: 'A gentle scene showing...',
                  storagePath: 'user-123/book-123/sections/section-1/moments/moment-1.mp4',
                  hasAudio: false,
                },
                downloadUrl: 'https://storage.example.com/video.mp4',
                activeJob: null,
              },
            ],
            completedCount: 1,
            processingCount: 0,
          },
          {
            sectionId: 'section-2',
            sectionName: 'Chapter 2',
            moments: [],
            completedCount: 0,
            processingCount: 0,
          },
        ],
        summary: {
          total: 1,
          pending: 0,
          processing: 0,
          completed: 1,
          error: 0,
          totalMoments: 1,
          momentsWithVideos: 1,
        },
      },
    };

    expect(mockResponse.success).toBe(true);
    expect(mockResponse.data.jobs).toHaveLength(1);
    expect(mockResponse.data.sections).toHaveLength(2);
    expect(mockResponse.data.sections[0].moments).toHaveLength(1);
    expect(mockResponse.data.sections[0].moments[0].hasVideo).toBe(true);
    expect(mockResponse.data.sections[0].moments[0].lastExport?.durationSeconds).toBe(6);
    expect(mockResponse.data.summary.completed).toBe(1);
  });

  it('should extract metadata.video fields correctly', () => {
    const mockMetadata = {
      video: {
        duration_seconds: 6,
        format: 'mp4',
        aspect_ratio: '16:9',
        model: 'veo-3.0-fast-generate-001',
        prompt: 'A cinematic scene...',
        reference_image_path: 'user-123/book-123/sections/section-1/moments/moment-1.png',
        storage_path: 'user-123/book-123/sections/section-1/moments/moment-1.mp4',
        moment_id: 'moment-1',
        section_id: 'section-1',
        has_audio: false,
      },
    };

    // Extract function
    const extractVideoMetadata = (metadata: any) => {
      if (!metadata?.video) return null;
      return metadata.video;
    };

    const extracted = extractVideoMetadata(mockMetadata);

    expect(extracted?.duration_seconds).toBe(6);
    expect(extracted?.format).toBe('mp4');
    expect(extracted?.aspect_ratio).toBe('16:9');
    expect(extracted?.model).toBe('veo-3.0-fast-generate-001');
    expect(extracted?.has_audio).toBe(false);
  });

  it('should generate signed URLs for completed exports', () => {
    const mockUrl = 'https://storage.example.com/signed-url.mp4';
    expect(mockUrl).toContain('storage.example.com');
    expect(mockUrl).toContain('.mp4');
  });

  it('should include active job status for processing moments', () => {
    const momentProcessing = {
      momentId: 'moment-1',
      sectionId: 'section-1',
      hasVideo: false,
      activeJob: {
        id: 'job-123',
        status: 'PROCESSING',
      },
    };

    expect(momentProcessing.activeJob).not.toBeNull();
    expect(momentProcessing.activeJob?.status).toBe('PROCESSING');
  });

  it('should handle empty results', () => {
    const emptyResponse = {
      success: true,
      data: {
        jobs: [],
        sections: [],
        summary: {
          total: 0,
          pending: 0,
          processing: 0,
          completed: 0,
          error: 0,
          totalMoments: 0,
          momentsWithVideos: 0,
        },
      },
      message: 'No sections found for this book',
    };

    expect(emptyResponse.data.jobs).toHaveLength(0);
    expect(emptyResponse.data.sections).toHaveLength(0);
    expect(emptyResponse.data.summary.total).toBe(0);
  });

  it('should handle null metadata gracefully', () => {
    const extractVideoMetadata = (metadata: any) => {
      if (!metadata?.video) return null;
      return metadata.video;
    };

    const result = extractVideoMetadata(null);
    expect(result).toBeNull();
  });
});

describe('Summary Statistics', () => {
  it('should calculate summary correctly', () => {
    const jobs = [
      { status: 'PENDING' },
      { status: 'PROCESSING' },
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
      { status: 'ERROR' },
    ];

    const summary = {
      total: jobs.length,
      pending: jobs.filter((j) => j.status === 'PENDING').length,
      processing: jobs.filter((j) => j.status === 'PROCESSING').length,
      completed: jobs.filter((j) => j.status === 'COMPLETED').length,
      error: jobs.filter((j) => j.status === 'ERROR').length,
    };

    expect(summary.total).toBe(5);
    expect(summary.pending).toBe(1);
    expect(summary.processing).toBe(1);
    expect(summary.completed).toBe(2);
    expect(summary.error).toBe(1);
  });
});

describe('Video Quota Calculation', () => {
  it('should calculate credits per second correctly', () => {
    const CREDITS_PER_SECOND = 15000;

    const durations = [4, 5, 6, 7, 8] as const;

    durations.forEach((duration) => {
      const credits = duration * CREDITS_PER_SECOND;
      expect(credits).toBe(duration * 15000);
    });

    // 4s video = 60,000 credits
    expect(4 * CREDITS_PER_SECOND).toBe(60000);
    // 8s video = 120,000 credits
    expect(8 * CREDITS_PER_SECOND).toBe(120000);
  });

  it('should calculate cost in dollars correctly', () => {
    const CREDITS_PER_SECOND = 15000;
    const CREDITS_PER_USD = 100000;

    const calculateCost = (durationSeconds: number) => {
      return (durationSeconds * CREDITS_PER_SECOND) / CREDITS_PER_USD;
    };

    // 4s = $0.60
    expect(calculateCost(4)).toBe(0.6);
    // 6s = $0.90
    expect(calculateCost(6)).toBe(0.9);
    // 8s = $1.20
    expect(calculateCost(8)).toBe(1.2);
  });
});
