// @vitest-environment jsdom
/**
 * useOfflineReadStatus — reads the offline-read-manifest store and exposes
 * a reactive {isReadable, manifest, refresh} state. Custom-event refresh
 * mirrors the pattern of useOfflineBookStatus.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  useOfflineReadStatus,
  emitReadStatusChanged,
} from '@/lib/hooks/pwa/useOfflineReadStatus';

const getReadManifestMock = vi.fn();
vi.mock('@/lib/storage/offlineReadManifest.service', () => ({
  getReadManifest: (...args: unknown[]) => getReadManifestMock(...args),
}));

describe('useOfflineReadStatus', () => {
  beforeEach(() => {
    getReadManifestMock.mockReset();
  });

  it('returns isReadable=false when no manifest exists', async () => {
    getReadManifestMock.mockResolvedValue(null);
    const { result } = renderHook(() => useOfflineReadStatus('book-1'));
    await waitFor(() => {
      expect(getReadManifestMock).toHaveBeenCalledWith('book-1');
    });
    expect(result.current.isReadable).toBe(false);
    expect(result.current.manifest).toBeNull();
  });

  it('returns isReadable=true when manifest exists', async () => {
    const mockManifest = {
      bookId: 'book-2',
      title: 'Test Book',
      lastKnownVersion: 5,
      lastKnownModifiedAt: '2026-01-01T00:00:00Z',
      sectionCount: 3,
      totalBytes: 0,
      syncedAt: '2026-01-02T00:00:00Z',
      schemaVersion: 1 as const,
    };
    getReadManifestMock.mockResolvedValue(mockManifest);
    const { result } = renderHook(() => useOfflineReadStatus('book-2'));
    await waitFor(() => {
      expect(result.current.isReadable).toBe(true);
    });
    expect(result.current.manifest).toEqual(mockManifest);
  });

  it('null bookId leaves manifest null + does not fetch', () => {
    const { result } = renderHook(() => useOfflineReadStatus(null));
    expect(getReadManifestMock).not.toHaveBeenCalled();
    expect(result.current.isReadable).toBe(false);
  });

  it('refresh() re-fetches manifest', async () => {
    getReadManifestMock.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useOfflineReadStatus('book-3'));
    await waitFor(() => {
      expect(getReadManifestMock).toHaveBeenCalledTimes(1);
    });

    getReadManifestMock.mockResolvedValueOnce({
      bookId: 'book-3',
      title: 'Loaded Later',
      lastKnownVersion: 1,
      lastKnownModifiedAt: '2026-01-01T00:00:00Z',
      sectionCount: 1,
      totalBytes: 0,
      syncedAt: '2026-01-01T00:00:00Z',
      schemaVersion: 1,
    });
    act(() => {
      result.current.refresh();
    });
    await waitFor(() => {
      expect(getReadManifestMock).toHaveBeenCalledTimes(2);
      expect(result.current.isReadable).toBe(true);
    });
  });

  it('emitReadStatusChanged event triggers re-fetch when bookId matches', async () => {
    getReadManifestMock.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useOfflineReadStatus('book-4'));
    await waitFor(() => {
      expect(getReadManifestMock).toHaveBeenCalledTimes(1);
    });

    getReadManifestMock.mockResolvedValueOnce({
      bookId: 'book-4',
      title: 'Now Available',
      lastKnownVersion: 1,
      lastKnownModifiedAt: '2026-01-01T00:00:00Z',
      sectionCount: 2,
      totalBytes: 0,
      syncedAt: '2026-01-01T00:00:00Z',
      schemaVersion: 1,
    });
    act(() => {
      emitReadStatusChanged('book-4');
    });
    await waitFor(() => {
      expect(getReadManifestMock).toHaveBeenCalledTimes(2);
      expect(result.current.isReadable).toBe(true);
    });
  });
});
