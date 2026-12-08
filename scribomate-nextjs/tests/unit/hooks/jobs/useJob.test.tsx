// @vitest-environment jsdom
/**
 * useJob Hook — Unit Tests (R42 / lj03)
 *
 * Verifies the subscribe-first / initial-fetch / reconnect / cleanup
 * lifecycle without touching the real Supabase Realtime API.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { createMockRealtimeChannel, type MockRealtimeChannel } from '../../../helpers/realtimeMock';

// --- vi.mock hoists, so any state used inside its factory must come from
//     vi.hoisted() to survive the hoisting reorder. ---
const { toastSuccess, toastError, channelFactory, createClientMock } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  channelFactory: vi.fn(),
  createClientMock: vi.fn(),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({
    success: toastSuccess,
    error: toastError,
    warning: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
    showWithTitle: vi.fn(),
    successWithQuota: vi.fn(),
  }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: createClientMock,
}));

let currentMockChannel: MockRealtimeChannel;

import { useJob } from '@/lib/hooks/jobs/useJob';

// --- fetch mock — controls initial-fetch + visibilitychange-refetch ---
const mockFetch = vi.fn();
// Valid RFC4122 v4 UUIDs (Zod 4 enforces strict format incl. version+variant bits)
const baseRow = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  status: 'pending' as const,
  result_data: null,
  error_message: null,
  created_at: '2026-04-29T00:00:00Z',
  updated_at: '2026-04-29T00:00:00Z',
};

function buildResponse(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: { ...baseRow, ...overrides } }),
  } as unknown as Response;
}

beforeEach(() => {
  toastSuccess.mockReset();
  toastError.mockReset();
  mockFetch.mockReset();
  channelFactory.mockReset();
  createClientMock.mockReset();
  currentMockChannel = createMockRealtimeChannel();
  // Re-bind the factory so each test gets a fresh channel reference
  channelFactory.mockImplementation(() => currentMockChannel);
  createClientMock.mockImplementation(() => ({ channel: channelFactory }));
  global.fetch = mockFetch as unknown as typeof fetch;
  // Default: tab is visible
  Object.defineProperty(document, 'visibilityState', {
    value: 'visible',
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useJob', () => {
  it('subscribes first, then performs initial fetch when SUBSCRIBED fires', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    const { result } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));

    // Channel was created
    await waitFor(() => expect(channelFactory).toHaveBeenCalled());
    // Initial fetch happened (after auto-SUBSCRIBED)
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));

    expect(mockFetch.mock.calls[0][0]).toContain(`/api/jobs/llm/${baseRow.id}/status`);
    await waitFor(() => expect(result.current.status).toBe('pending'));
    expect(result.current.isLoading).toBe(true);
  });

  it('updates state when a Realtime UPDATE event arrives', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    const { result } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));
    await waitFor(() => expect(result.current.status).toBe('pending'));

    act(() => {
      currentMockChannel.simulateUpdate({
        new: { ...baseRow, status: 'completed', result_data: { foo: 'bar' } },
      });
    });

    await waitFor(() => expect(result.current.status).toBe('completed'));
    expect(result.current.data).toEqual({ foo: 'bar' });
    expect(result.current.isTerminal).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });

  it('handles race-condition: job already completed before subscribe', async () => {
    // Initial fetch returns terminal state — no realtime event needed
    mockFetch.mockResolvedValueOnce(
      buildResponse({ status: 'completed', result_data: { final: 'result' } })
    );
    const { result } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));

    await waitFor(() => expect(result.current.status).toBe('completed'));
    expect(result.current.data).toEqual({ final: 'result' });
    expect(result.current.isTerminal).toBe(true);
  });

  it('refetches when tab becomes visible during pending/running', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    const { result } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));
    await waitFor(() => expect(result.current.status).toBe('pending'));

    // Hide tab → no refetch
    mockFetch.mockClear();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mockFetch).not.toHaveBeenCalled();

    // Show tab → refetch fires
    mockFetch.mockResolvedValueOnce(buildResponse({ status: 'running' }));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.status).toBe('running'));
  });

  it('cleans up channel on unmount', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    const { result, unmount } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));
    await waitFor(() => expect(result.current.status).toBe('pending'));

    unmount();
    expect(currentMockChannel.unsubscribe).toHaveBeenCalled();
  });

  it('fires success toast on completed when toastOnComplete=true', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    renderHook(() => useJob(baseRow.id, 'sys_jobs_llm', { toastOnComplete: true }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());

    act(() => {
      currentMockChannel.simulateUpdate({
        new: { ...baseRow, status: 'completed', result_data: { foo: 'bar' } },
      });
    });

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    expect(toastError).not.toHaveBeenCalled();
  });

  it('fires error toast on failed when toastOnComplete=true (with custom message from row.error_message)', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    renderHook(() => useJob(baseRow.id, 'sys_jobs_llm', { toastOnComplete: true }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());

    act(() => {
      currentMockChannel.simulateUpdate({
        new: { ...baseRow, status: 'failed', error_message: 'LLM provider quota exceeded' },
      });
    });

    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastError).toHaveBeenCalledWith('LLM provider quota exceeded');
  });

  it('does not fire toast twice for the same terminal state (initial-fetch + realtime collision)', async () => {
    // Initial fetch returns completed
    mockFetch.mockResolvedValueOnce(
      buildResponse({ status: 'completed', result_data: { ok: true } })
    );
    renderHook(() => useJob(baseRow.id, 'sys_jobs_llm', { toastOnComplete: true }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));

    // A delayed realtime event re-applies the same row — must not double-toast
    act(() => {
      currentMockChannel.simulateUpdate({
        new: { ...baseRow, status: 'completed', result_data: { ok: true } },
      });
    });
    await waitFor(() => {
      expect(toastSuccess).toHaveBeenCalledTimes(1);
    });
  });

  it('auto-unsubscribes after reaching terminal status', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());

    // Not terminal yet → no unsubscribe
    expect(currentMockChannel.unsubscribe).not.toHaveBeenCalled();

    act(() => {
      currentMockChannel.simulateUpdate({
        new: { ...baseRow, status: 'completed', result_data: {} },
      });
    });

    await waitFor(() => expect(currentMockChannel.unsubscribe).toHaveBeenCalled());
  });

  it('handles 404 by surfacing failed state with networkError message', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as unknown as Response);

    const { result } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));
    await waitFor(() => expect(result.current.status).toBe('failed'));
    // i18n mock returns the key when translated → "jobs.error.networkError"
    expect(result.current.error).toContain('networkError');
  });

  it('returns null state when jobId is null', async () => {
    const { result } = renderHook(() => useJob(null, 'sys_jobs_llm'));
    expect(result.current.status).toBeNull();
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(channelFactory).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('refetch() can be called manually to refresh state', async () => {
    mockFetch.mockResolvedValueOnce(buildResponse());
    const { result } = renderHook(() => useJob(baseRow.id, 'sys_jobs_llm'));
    await waitFor(() => expect(result.current.status).toBe('pending'));

    mockFetch.mockResolvedValueOnce(buildResponse({ status: 'running' }));
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.status).toBe('running');
  });
});
