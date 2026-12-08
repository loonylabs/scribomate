// @vitest-environment jsdom
/**
 * useExportPDF Hook Unit Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useExportPDF } from '@/lib/hooks/useExportPDF';

// Mock fetch
global.fetch = vi.fn();

// Mock Supabase client
const mockChannel = {
  on: vi.fn().mockReturnThis(),
  subscribe: vi.fn().mockReturnThis(),
  unsubscribe: vi.fn(),
};

const mockSupabase = {
  channel: vi.fn(() => mockChannel),
};

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mockSupabase,
}));

// Mock logging to suppress console noise
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useToast hook (added to useExportPDF for quota toasts)
vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
    showWithTitle: vi.fn(),
    successWithQuota: vi.fn(),
  }),
}));

// Mock useInsufficientCreditsToast — production version uses next/navigation
// `useRouter` which requires an AppRouterContext provider this test setup
// doesn't mount. Returning a no-op preserves call-site behaviour for non-402
// paths and is sufficient because we don't exercise the 402 branch here.
vi.mock('@/lib/hooks/useInsufficientCreditsToast', () => ({
  useInsufficientCreditsToast: () => () => false,
}));

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};

  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

Object.defineProperty(global, 'localStorage', {
  value: localStorageMock,
});

// Helper to mock history API response
const mockHistoryResponse = (options: {
  exists?: boolean;
  contentChanged?: boolean;
  downloadUrl?: string | null;
  lastExportedAt?: string | null;
} = {}) => {
  const {
    exists = false,
    contentChanged = false,
    downloadUrl = null,
    lastExportedAt = null,
  } = options;

  (global.fetch as any).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      lastExport: exists ? { id: 'export-123', completed_at: lastExportedAt } : null,
      contentChanged,
      downloadUrl,
    }),
  });
};

// Counter to generate unique bookIds per test to avoid module-level debounce Maps
let testCounter = 0;
function uniqueBookId() {
  return `book-${++testCounter}`;
}

describe('useExportPDF', () => {
  let bookId: string;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
    (global.fetch as any).mockClear();
    bookId = uniqueBookId();
  });

  it('should initialize with null state', async () => {
    mockHistoryResponse();

    const { result } = renderHook(() => useExportPDF(bookId));

    expect(result.current.jobStatus).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.downloadUrl).toBeNull();
    expect(result.current.isChecking).toBe(true); // Initially checking

    // Wait for history check to complete
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    expect(result.current.exists).toBe(false);
    expect(result.current.contentChanged).toBe(false);
    expect(result.current.lastExportedAt).toBeNull();
  });

  it('should call API and return jobId on exportPDF', async () => {
    // Mock history check first, then export initiate
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          jobId: 'job-123',
          status: 'PENDING',
        }),
      });

    const { result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    let jobId: string;
    await act(async () => {
      jobId = await result.current.exportPDF();
    });

    expect(jobId!).toBe('job-123');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/exports/initiate',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ bookId, exportType: 'pdf' }),
      })
    );
  });

  it('should subscribe to Realtime on exportPDF', async () => {
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          jobId: 'job-123',
          status: 'PENDING',
        }),
      });

    const { result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    await act(async () => {
      await result.current.exportPDF();
    });

    await waitFor(() => {
      expect(mockSupabase.channel).toHaveBeenCalled();
      expect(mockChannel.on).toHaveBeenCalled();
      expect(mockChannel.subscribe).toHaveBeenCalled();
    });
  });

  it('should persist jobId in localStorage', async () => {
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          jobId: 'job-123',
          status: 'PENDING',
        }),
      });

    const { result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    await act(async () => {
      await result.current.exportPDF();
    });

    const stored = localStorage.getItem(`export_job_${bookId}`);
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored!);
    expect(parsed.jobId).toBe('job-123');
  });

  it('should handle 409 conflict gracefully', async () => {
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          success: false,
          jobId: 'existing-job-123',
          code: 'EXPORT_IN_PROGRESS',
        }),
      });

    const { result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    let jobId: string;
    await act(async () => {
      jobId = await result.current.exportPDF();
    });

    expect(jobId!).toBe('existing-job-123');
    expect(result.current.error).toBeNull();
  });

  it('should set error on API failure', async () => {
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: 'Book too large',
        }),
      });

    const { result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    await act(async () => {
      try {
        await result.current.exportPDF();
      } catch (err) {
        // Expected to throw
      }
    });

    await waitFor(() => {
      expect(result.current.error).toBeTruthy();
    });
  });

  it('should clear error on retryExport', async () => {
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ success: false, error: 'Server error' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, jobId: 'job-456', status: 'PENDING' }),
      });

    const { result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    // First export fails
    await act(async () => {
      try {
        await result.current.exportPDF();
      } catch (err) {
        // Expected
      }
    });

    // Wait for error to be set
    await waitFor(() => {
      expect(result.current.error).toBeTruthy();
    });

    // Retry should clear error
    await act(async () => {
      await result.current.retryExport();
    });

    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
  });

  it('should unsubscribe on unmount', async () => {
    (global.fetch as any)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: null,
          contentChanged: false,
          downloadUrl: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          jobId: 'job-123',
          status: 'PENDING',
        }),
      });

    const { unmount, result } = renderHook(() => useExportPDF(bookId));

    // Wait for initial history check
    await waitFor(() => {
      expect(result.current.isChecking).toBe(false);
    });

    // Trigger export to establish Realtime subscription
    await act(async () => {
      await result.current.exportPDF();
    });

    // Wait for subscription to be established
    await waitFor(() => {
      expect(mockSupabase.channel).toHaveBeenCalled();
    });

    unmount();

    expect(mockChannel.unsubscribe).toHaveBeenCalled();
  });

  // New tests for history functionality
  describe('Export History', () => {
    it('should fetch export history on mount', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: {
            id: 'export-123',
            completed_at: '2024-01-01T12:00:00Z',
          },
          contentChanged: false,
          downloadUrl: 'https://example.com/export.pdf',
        }),
      });

      const { result } = renderHook(() => useExportPDF(bookId));

      // Wait for history check
      await waitFor(() => {
        expect(result.current.isChecking).toBe(false);
      });

      expect(result.current.exists).toBe(true);
      expect(result.current.contentChanged).toBe(false);
      expect(result.current.lastExportedAt).toBe('2024-01-01T12:00:00Z');
      expect(result.current.downloadUrl).toBe('https://example.com/export.pdf');
      expect(global.fetch).toHaveBeenCalledWith(`/api/exports/history/${bookId}`);
    });

    it('should detect content changes', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          lastExport: {
            id: 'export-123',
            completed_at: '2024-01-01T12:00:00Z',
          },
          contentChanged: true,
          downloadUrl: 'https://example.com/export.pdf',
        }),
      });

      const { result } = renderHook(() => useExportPDF(bookId));

      await waitFor(() => {
        expect(result.current.isChecking).toBe(false);
      });

      expect(result.current.exists).toBe(true);
      expect(result.current.contentChanged).toBe(true);
    });

    it('should handle history API errors gracefully', async () => {
      (global.fetch as any).mockRejectedValueOnce(new Error('Network error'));

      const { result } = renderHook(() => useExportPDF(bookId));

      await waitFor(() => {
        expect(result.current.isChecking).toBe(false);
      });

      // On error, should default to allow export
      expect(result.current.exists).toBe(false);
      expect(result.current.contentChanged).toBe(true);
    });

    it('should refresh history manually', async () => {
      (global.fetch as any)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            lastExport: null,
            contentChanged: false,
            downloadUrl: null,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            lastExport: {
              id: 'export-456',
              completed_at: '2024-01-02T12:00:00Z',
            },
            contentChanged: false,
            downloadUrl: 'https://example.com/new-export.pdf',
          }),
        });

      const { result } = renderHook(() => useExportPDF(bookId));

      // Wait for initial check
      await waitFor(() => {
        expect(result.current.isChecking).toBe(false);
      });

      expect(result.current.exists).toBe(false);

      // Manually refresh (force to bypass debounce)
      await act(async () => {
        await result.current.refreshHistory(true);
      });

      await waitFor(() => {
        expect(result.current.exists).toBe(true);
        expect(result.current.downloadUrl).toBe('https://example.com/new-export.pdf');
      });
    });
  });
});
