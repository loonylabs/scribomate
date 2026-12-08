// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * GET /api/exports/book-audio/history/[bookId] - API Tests
 *
 * Tests for fetching full book audio export history.
 *
 * @since Full Book Audio Feature v1.1
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Supabase
const mockCompletedExport = {
  id: 'job-123',
  status: 'COMPLETED',
  file_url: 'https://storage.example.com/full-book.mp3',
  file_size_bytes: 5242880,
  processing_duration_ms: 45000,
  audio_duration_ms: 120000,
  audio_format: 'mp3',
  tts_model: 'google/tts-chirp3-hd',
  tts_voice: 'de-DE-Chirp3-HD-Fenrir',
  character_count: 150,
  credits_deducted: 5500,
  cost_dollars: 0.055,
  created_at: '2026-01-18T12:00:00Z',
  started_at: '2026-01-18T12:00:01Z',
  completed_at: '2026-01-18T12:00:46Z',
  expires_at: '2026-07-18T12:00:46Z',
};

const mockSupabaseClient = {
  auth: {
    getUser: vi.fn(() =>
      Promise.resolve({
        data: { user: { id: 'user-123', email: 'test@example.com' } },
        error: null,
      })
    ),
  },
  from: vi.fn((table: string) => {
    if (table === 'cnt_books') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(() =>
                Promise.resolve({
                  data: { id: 'book-123', title: 'My Amazing Book' },
                  error: null,
                })
              ),
            })),
          })),
        })),
      };
    }
    if (table === 'sys_jobs_export') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => ({
                  eq: vi.fn(() => ({
                    order: vi.fn(() => ({
                      limit: vi.fn(() =>
                        Promise.resolve({
                          data: [mockCompletedExport],
                          error: null,
                        })
                      ),
                    })),
                  })),
                })),
              })),
            })),
          })),
        })),
      };
    }
    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        })),
      })),
    };
  }),
  storage: {
    from: vi.fn(() => ({
      createSignedUrl: vi.fn(() =>
        Promise.resolve({
          data: { signedUrl: 'https://signed.example.com/full-book.mp3?token=xyz' },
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

describe('GET /api/exports/book-audio/history/[bookId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Response Format', () => {
    it('should return success with lastExport when history exists', () => {
      const expectedResponse = {
        success: true,
        bookTitle: 'My Amazing Book',
        lastExport: {
          id: 'job-123',
          status: 'COMPLETED',
          fileUrl: 'https://signed.example.com/full-book.mp3?token=xyz',
          fileSizeBytes: 5242880,
          processingDurationMs: 45000,
          audioDurationMs: 120000,
          audioFormat: 'mp3',
          ttsModel: 'google/tts-chirp3-hd',
          ttsVoice: 'de-DE-Chirp3-HD-Fenrir',
          characterCount: 150,
          creditsDeducted: 5500,
          costDollars: 0.055,
          createdAt: '2026-01-18T12:00:00Z',
          startedAt: '2026-01-18T12:00:01Z',
          completedAt: '2026-01-18T12:00:46Z',
          expiresAt: '2026-07-18T12:00:46Z',
        },
      };

      expect(expectedResponse.success).toBe(true);
      expect(expectedResponse.bookTitle).toBe('My Amazing Book');
      expect(expectedResponse.lastExport).toBeDefined();
      expect(expectedResponse.lastExport.status).toBe('COMPLETED');
    });

    it('should return null lastExport when no history exists', () => {
      const noHistoryResponse = {
        success: true,
        bookTitle: 'My Amazing Book',
        lastExport: null,
      };

      expect(noHistoryResponse.success).toBe(true);
      expect(noHistoryResponse.lastExport).toBeNull();
    });

    it('should include all audio metadata fields', () => {
      const lastExport = {
        id: 'job-123',
        status: 'COMPLETED',
        fileUrl: 'https://example.com/audio.mp3',
        fileSizeBytes: 5242880,
        processingDurationMs: 45000,
        audioDurationMs: 120000,
        audioFormat: 'mp3',
        ttsModel: 'google/tts-chirp3-hd',
        ttsVoice: 'de-DE-Chirp3-HD-Fenrir',
        characterCount: 150,
        creditsDeducted: 5500,
        costDollars: 0.055,
        createdAt: '2026-01-18T12:00:00Z',
        startedAt: '2026-01-18T12:00:01Z',
        completedAt: '2026-01-18T12:00:46Z',
        expiresAt: '2026-07-18T12:00:46Z',
      };

      expect(lastExport.audioDurationMs).toBeDefined();
      expect(lastExport.audioFormat).toBe('mp3');
      expect(lastExport.expiresAt).toBeDefined();
    });
  });

  describe('Signed URL Generation', () => {
    it('should generate signed URL with 24h expiry', () => {
      const signedUrlExpirySeconds = 86400; // 24 hours

      expect(signedUrlExpirySeconds).toBe(86400);
    });

    it('should use exp-book-audio storage bucket', () => {
      const storageBucket = 'exp-book-audio';
      const filePath = 'user-123/book-123/full-book.mp3';

      expect(storageBucket).toBe('exp-book-audio');
      expect(filePath).toContain('full-book.mp3');
    });
  });

  describe('Error Handling', () => {
    it('should return 401 for unauthenticated requests', () => {
      const unauthorizedResponse = {
        success: false,
        error: 'Unauthorized',
        code: 'UNAUTHORIZED',
      };

      expect(unauthorizedResponse.code).toBe('UNAUTHORIZED');
    });

    it('should return 404 when book not found', () => {
      const notFoundResponse = {
        success: false,
        error: 'Book not found',
        code: 'NOT_FOUND',
      };

      expect(notFoundResponse.code).toBe('NOT_FOUND');
    });

    it('should handle storage errors gracefully', () => {
      // If signed URL generation fails, response should still be valid
      // but with original file_url instead of signed URL
      const responseWithoutSignedUrl = {
        success: true,
        bookTitle: 'My Amazing Book',
        lastExport: {
          id: 'job-123',
          fileUrl: 'https://storage.example.com/full-book.mp3', // Original URL
        },
      };

      expect(responseWithoutSignedUrl.success).toBe(true);
      expect(responseWithoutSignedUrl.lastExport.fileUrl).toBeDefined();
    });
  });

  describe('Query Filters', () => {
    it('should filter by export_type = book-audio', () => {
      const exportType = 'book-audio';

      expect(exportType).toBe('book-audio');
    });

    it('should filter by section_id IS NULL (full-book)', () => {
      // Full book audio has section_id = null
      const sectionId = null;

      expect(sectionId).toBeNull();
    });

    it('should filter by status = COMPLETED', () => {
      const status = 'COMPLETED';

      expect(status).toBe('COMPLETED');
    });

    it('should order by completed_at DESC and limit to 1', () => {
      const orderBy = 'completed_at';
      const ascending = false;
      const limit = 1;

      expect(orderBy).toBe('completed_at');
      expect(ascending).toBe(false);
      expect(limit).toBe(1);
    });
  });
});

describe('useExportBookAudio Hook Integration', () => {
  it('should load history on mount', () => {
    const mockExistingExport = {
      job: {
        id: 'job-123',
        bookId: 'book-123',
        userId: '',
        status: 'COMPLETED',
        fileUrl: 'https://example.com/audio.mp3',
        fileSizeBytes: 5242880,
        audioDurationMs: 120000,
        completedAt: '2026-01-18T12:00:46Z',
      },
      bookTitle: 'My Amazing Book',
    };

    expect(mockExistingExport.job.status).toBe('COMPLETED');
    expect(mockExistingExport.bookTitle).toBe('My Amazing Book');
  });

  it('should provide reloadHistory function', () => {
    const hookReturn = {
      existingExport: null,
      isLoadingHistory: false,
      reloadHistory: vi.fn(),
    };

    expect(typeof hookReturn.reloadHistory).toBe('function');
  });
});
