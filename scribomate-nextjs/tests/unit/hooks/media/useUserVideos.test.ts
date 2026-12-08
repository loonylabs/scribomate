// @vitest-environment jsdom
/**
 * useUserVideos Hook Unit Tests
 *
 * @since User Video Library v1.0 (Story 2)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useUserVideos, getVideoDuration } from '@/lib/hooks/media/useUserVideos';

// =============================================================================
// Mocks
// =============================================================================

const mockFetch = vi.fn();
global.fetch = mockFetch;

// =============================================================================
// Helpers
// =============================================================================

function createMockVideosResponse(videos: any[] = []) {
  return {
    ok: true,
    json: async () => ({ success: true, data: { videos } }),
  };
}

function createMockUploadResponse(data = { jobId: 'job-1', fileUrl: '/api/storage/proxy?id=file-1', name: 'test', scope: 'global' }) {
  return {
    ok: true,
    json: async () => ({ success: true, data }),
  };
}

function createMockErrorResponse(status: number, error: string) {
  return {
    ok: false,
    status,
    json: async () => ({ error }),
  };
}

const sampleVideo = {
  id: 'video-1',
  name: 'My Outro',
  durationSeconds: 15,
  fileSizeBytes: 5000000,
  scope: 'global' as const,
  fileUrl: '/api/storage/proxy?id=file-1&provider=google_drive',
  createdAt: '2026-02-25T12:00:00Z',
};

// =============================================================================
// Tests
// =============================================================================

describe('useUserVideos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches videos on mount', async () => {
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([sampleVideo]));

    const { result } = renderHook(() => useUserVideos('book-1'));

    // Initially loading
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.videos).toHaveLength(1);
    expect(result.current.videos[0].name).toBe('My Outro');
    expect(mockFetch).toHaveBeenCalledWith('/api/media/video?bookId=book-1');
  });

  it('fetches without bookId for global-only listing', async () => {
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([]));

    const { result } = renderHook(() => useUserVideos());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockFetch).toHaveBeenCalledWith('/api/media/video?');
    expect(result.current.videos).toHaveLength(0);
  });

  it('sets error on fetch failure', async () => {
    mockFetch.mockResolvedValueOnce(createMockErrorResponse(500, 'Server error'));

    const { result } = renderHook(() => useUserVideos());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.error).toBe('Server error');
    expect(result.current.videos).toHaveLength(0);
  });

  it('uploadVideo sends FormData to upload endpoint', async () => {
    // First call: initial fetch
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([]));

    const { result } = renderHook(() => useUserVideos('book-1'));

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Mock the upload and subsequent refresh
    mockFetch.mockResolvedValueOnce(createMockUploadResponse());
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([sampleVideo]));

    // Create a mock file with video duration extraction mocked
    const file = new File(['video-data'], 'test.mp4', { type: 'video/mp4' });

    // Mock getVideoDuration by mocking document.createElement for the video element
    const mockVideoElement = {
      preload: '',
      src: '',
      onloadedmetadata: null as any,
      onerror: null as any,
      duration: 15.5,
    };
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'video') return mockVideoElement as any;
      return originalCreateElement(tag);
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    // Start upload
    const uploadPromise = act(async () => {
      const promise = result.current.uploadVideo(file, 'global', 'My Video');
      // Trigger the loadedmetadata callback
      setTimeout(() => {
        if (mockVideoElement.onloadedmetadata) {
          mockVideoElement.onloadedmetadata();
        }
      }, 0);
      await promise;
    });

    await uploadPromise;

    // Verify the upload call
    const uploadCall = mockFetch.mock.calls.find(
      (call) => call[0] === '/api/media/video/upload'
    );
    expect(uploadCall).toBeDefined();
    expect(uploadCall![1].method).toBe('POST');
    expect(uploadCall![1].body).toBeInstanceOf(FormData);

    const formData = uploadCall![1].body as FormData;
    expect(formData.get('scope')).toBe('global');
    expect(formData.get('name')).toBe('My Video');
  });

  it('sets uploadError on upload failure', async () => {
    // Initial fetch
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([]));

    const { result } = renderHook(() => useUserVideos());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Client-side validation: non-MP4 file
    const file = new File(['data'], 'test.avi', { type: 'video/avi' });

    await act(async () => {
      try {
        await result.current.uploadVideo(file, 'global');
      } catch {
        // Expected error
      }
    });

    expect(result.current.uploadError).toBe('invalidFormat');
  });

  it('rejects files larger than 50MB', async () => {
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([]));

    const { result } = renderHook(() => useUserVideos());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Create a mock file > 50MB
    const largeFile = new File(['x'], 'big.mp4', { type: 'video/mp4' });
    Object.defineProperty(largeFile, 'size', { value: 51 * 1024 * 1024 });

    await act(async () => {
      try {
        await result.current.uploadVideo(largeFile, 'global');
      } catch {
        // Expected
      }
    });

    expect(result.current.uploadError).toBe('fileTooLarge');
  });

  it('refreshes list when refresh() is called', async () => {
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([]));

    const { result } = renderHook(() => useUserVideos());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Call refresh
    mockFetch.mockResolvedValueOnce(createMockVideosResponse([sampleVideo]));

    await act(async () => {
      result.current.refresh();
    });

    await waitFor(() => {
      expect(result.current.videos).toHaveLength(1);
    });
  });
});

describe('getVideoDuration', () => {
  it('extracts duration from a video file', async () => {
    const mockVideoElement = {
      preload: '',
      src: '',
      onloadedmetadata: null as any,
      onerror: null as any,
      duration: 25.3,
    };

    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'video') return mockVideoElement as any;
      return originalCreateElement(tag);
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const file = new File(['data'], 'test.mp4', { type: 'video/mp4' });

    const durationPromise = getVideoDuration(file);

    // Trigger the callback
    mockVideoElement.onloadedmetadata!();

    const duration = await durationPromise;
    expect(duration).toBe(25.3);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
  });

  it('rejects on error', async () => {
    const mockVideoElement = {
      preload: '',
      src: '',
      onloadedmetadata: null as any,
      onerror: null as any,
      duration: 0,
    };

    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'video') return mockVideoElement as any;
      return originalCreateElement(tag);
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const file = new File(['data'], 'test.mp4', { type: 'video/mp4' });

    const durationPromise = getVideoDuration(file);

    // Trigger error
    mockVideoElement.onerror!();

    await expect(durationPromise).rejects.toThrow('Failed to read video metadata');
  });
});
