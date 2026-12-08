// @vitest-environment jsdom
/**
 * useGDriveMediaBatch hook — unit tests.
 *
 * Covers batch resolution, dedup across refs, error aggregation, and
 * the `allReady` / `anyNeedsAuth` gates that drive the Remotion Player.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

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

import {
  clear as clearCache,
  getStats,
  __resetMaxBytesForTests,
} from '@/lib/storage/blobCache';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';

let urlCounter = 0;

beforeEach(() => {
  urlCounter = 0;
  globalThis.URL.createObjectURL = vi.fn(() => `blob:batch-${++urlCounter}`);
  globalThis.URL.revokeObjectURL = vi.fn();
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

describe('useGDriveMediaBatch', () => {
  it('returns allReady=false for an empty refs list', () => {
    const { result } = renderHook(() => useGDriveMediaBatch([]));
    expect(result.current.allReady).toBe(false);
    expect(result.current.urlMap.size).toBe(0);
    expect(result.current.progress).toEqual({ loaded: 0, total: 0 });
  });

  it('resolves all refs to blob URLs and sets allReady=true', async () => {
    mockFetchBlob.mockImplementation(async () => new Blob([new Uint8Array(10)]));

    const refs = [ref('a'), ref('b'), ref('c')];
    const { result } = renderHook(() => useGDriveMediaBatch(refs));

    await waitFor(() => expect(result.current.allReady).toBe(true));

    expect(result.current.urlMap.size).toBe(3);
    expect(result.current.urlMap.get('a')).toMatch(/^blob:batch-/);
    expect(result.current.urlMap.get('b')).toMatch(/^blob:batch-/);
    expect(result.current.urlMap.get('c')).toMatch(/^blob:batch-/);
    expect(mockFetchBlob).toHaveBeenCalledTimes(3);
  });

  it('deduplicates refs with identical fileId (shared blob across scenes)', async () => {
    mockFetchBlob.mockImplementation(async () => new Blob([new Uint8Array(5)]));

    const refs = [ref('shared'), ref('shared'), ref('shared'), ref('unique')];
    const { result } = renderHook(() => useGDriveMediaBatch(refs));

    await waitFor(() => expect(result.current.allReady).toBe(true));

    expect(mockFetchBlob).toHaveBeenCalledTimes(2);
    expect(result.current.urlMap.size).toBe(2);
    expect(result.current.progress.total).toBe(2);
  });

  it('aggregates fetch errors without blocking successful refs', async () => {
    mockFetchBlob.mockImplementation(async (fileId: string) => {
      if (fileId === 'fail') throw new Error('nope');
      return new Blob([new Uint8Array(3)]);
    });

    const refs = [ref('ok-1'), ref('fail'), ref('ok-2')];
    const { result } = renderHook(() => useGDriveMediaBatch(refs));

    await waitFor(() => expect(result.current.progress.loaded).toBe(3));

    expect(result.current.urlMap.size).toBe(2);
    expect(result.current.urlMap.has('ok-1')).toBe(true);
    expect(result.current.urlMap.has('ok-2')).toBe(true);
    expect(result.current.errors.get('fail')?.message).toBe('nope');
    expect(result.current.allReady).toBe(false);
  });

  it('signals anyNeedsAuth when token is null and refs are non-empty', async () => {
    mockTokenState.token = null;

    const { result } = renderHook(() => useGDriveMediaBatch([ref('a')]));

    await waitFor(() => expect(result.current.anyNeedsAuth).toBe(true));
    expect(mockFetchBlob).not.toHaveBeenCalled();
  });

  it('releases all refs on unmount', async () => {
    mockFetchBlob.mockImplementation(async () => new Blob([new Uint8Array(7)]));

    const refs = [ref('u-1'), ref('u-2')];
    const { result, unmount } = renderHook(() => useGDriveMediaBatch(refs));

    await waitFor(() => expect(result.current.allReady).toBe(true));
    expect(getStats().activeRefs).toBe(2);

    unmount();
    expect(getStats().activeRefs).toBe(0);
  });
});
