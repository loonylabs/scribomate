// @vitest-environment jsdom
/**
 * useGDriveMedia hook — unit tests.
 *
 * Covers state transitions across token availability, fetch success/failure,
 * ref cleanup, and retry-on-demand.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

// ---------------- mocks ----------------

const mockTokenState = { token: 'tok-valid' as string | null, isLoading: false };
const mockFetchBlob = vi.fn<(fileId: string, token: string) => Promise<Blob>>();

vi.mock('@/lib/hooks/useGDriveToken', () => ({
  useGDriveToken: () => mockTokenState,
}));

vi.mock('@/lib/storage/gdriveClient', () => ({
  fetchGDriveFileAsBlob: (fileId: string, token: string) => mockFetchBlob(fileId, token),
  GDriveAuthError: class GDriveAuthError extends Error {
    constructor(message = 'GDrive authentication required') {
      super(message);
      this.name = 'GDriveAuthError';
    }
  },
}));

// Use the real blobCache — it's part of the system-under-test.
import {
  clear as clearCache,
  getStats,
  __resetMaxBytesForTests,
} from '@/lib/storage/blobCache';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';

// ---------------- helpers ----------------

let urlCounter = 0;
const revoked: string[] = [];

beforeEach(() => {
  urlCounter = 0;
  revoked.length = 0;
  globalThis.URL.createObjectURL = vi.fn(() => `blob:hook-${++urlCounter}`);
  globalThis.URL.revokeObjectURL = vi.fn((u: string) => {
    revoked.push(u);
  });
  clearCache();
  __resetMaxBytesForTests();
  mockFetchBlob.mockReset();
  mockTokenState.token = 'tok-valid';
  mockTokenState.isLoading = false;
});

afterEach(() => {
  clearCache();
  vi.restoreAllMocks();
});

const ref = (fileId: string): MediaRef => ({
  kind: 'gdrive',
  fileId,
  cachePolicy: 'mutable-short',
});

// ---------------- tests ----------------

describe('useGDriveMedia — idle / loading / ready', () => {
  it('is idle when ref is null', () => {
    const { result } = renderHook(() => useGDriveMedia(null));
    expect(result.current.state).toBe('idle');
    expect(result.current.blobUrl).toBeNull();
  });

  it('transitions loading → ready on successful fetch', async () => {
    mockFetchBlob.mockResolvedValue(new Blob([new Uint8Array(10)]));

    const { result } = renderHook(() => useGDriveMedia(ref('f-1')));

    expect(result.current.state).toBe('loading');

    await waitFor(() => {
      expect(result.current.state).toBe('ready');
    });

    expect(result.current.blobUrl).toMatch(/^blob:hook-/);
    expect(mockFetchBlob).toHaveBeenCalledWith('f-1', 'tok-valid');
  });

  it('enters needsAuth state when token is absent', async () => {
    mockTokenState.token = null;

    const { result } = renderHook(() => useGDriveMedia(ref('f-2')));

    await waitFor(() => {
      expect(result.current.state).toBe('needsAuth');
    });
    expect(mockFetchBlob).not.toHaveBeenCalled();
  });

  it('enters loading state while token is loading', async () => {
    mockTokenState.isLoading = true;

    const { result } = renderHook(() => useGDriveMedia(ref('f-3')));

    expect(result.current.state).toBe('loading');
    expect(mockFetchBlob).not.toHaveBeenCalled();
  });

  it('transitions to error state on fetch failure', async () => {
    mockFetchBlob.mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useGDriveMedia(ref('f-4')));

    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.error?.message).toBe('boom');
  });
});

describe('useGDriveMedia — retry', () => {
  it('re-fetches after retry() call', async () => {
    mockFetchBlob
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce(new Blob([new Uint8Array(5)]));

    const { result } = renderHook(() => useGDriveMedia(ref('f-retry')));

    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.state).toBe('ready');
    });
    expect(mockFetchBlob).toHaveBeenCalledTimes(2);
  });
});

describe('useGDriveMedia — cleanup', () => {
  it('releases blob cache reference on unmount', async () => {
    mockFetchBlob.mockResolvedValue(new Blob([new Uint8Array(20)]));

    const { result, unmount } = renderHook(() => useGDriveMedia(ref('f-unmount')));

    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(getStats().activeRefs).toBe(1);

    unmount();
    expect(getStats().activeRefs).toBe(0);
  });
});

describe('useGDriveMedia — cache-dedup with sibling hooks', () => {
  it('shares one blob across two hooks with the same fileId', async () => {
    mockFetchBlob.mockResolvedValue(new Blob([new Uint8Array(30)]));

    const { result: a } = renderHook(() => useGDriveMedia(ref('shared')));
    const { result: b } = renderHook(() => useGDriveMedia(ref('shared')));

    await waitFor(() => {
      expect(a.current.state).toBe('ready');
      expect(b.current.state).toBe('ready');
    });

    expect(a.current.blobUrl).toBe(b.current.blobUrl);
    expect(mockFetchBlob).toHaveBeenCalledTimes(1);
    expect(getStats().activeRefs).toBe(2);
  });
});
