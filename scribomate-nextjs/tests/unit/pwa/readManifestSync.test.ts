// @vitest-environment jsdom
/**
 * readManifestSync.service — active sync logic. We mock the manifest-store
 * + apiClient + cache-warm path and verify the orchestration:
 *   - skip when offline
 *   - throttle per-book
 *   - update on version-advance, no-op on equal
 *   - failed fetch → 'failed' bucket
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const listReadManifestsMock = vi.fn();
const upsertReadManifestIfChangedMock = vi.fn();
const cacheApiForBookMock = vi.fn();
const apiClientGetMock = vi.fn();
const emitReadStatusChangedMock = vi.fn();

vi.mock('@/lib/storage/offlineReadManifest.service', () => ({
  listReadManifests: (...args: unknown[]) => listReadManifestsMock(...args),
  upsertReadManifestIfChanged: (...args: unknown[]) =>
    upsertReadManifestIfChangedMock(...args),
}));
vi.mock('@/lib/storage/apiCache.service', () => ({
  cacheApiForBook: (...args: unknown[]) => cacheApiForBookMock(...args),
}));
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: (...args: unknown[]) => apiClientGetMock(...args),
  },
}));
vi.mock('@/lib/hooks/pwa/useOfflineReadStatus', () => ({
  emitReadStatusChanged: (...args: unknown[]) => emitReadStatusChangedMock(...args),
}));
vi.mock('@/config/api.endpoints', () => ({
  API_ENDPOINTS: {
    BOOK_BY_ID: (id: string) => `/api/books/${id}`,
  },
}));
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import {
  syncAllReadManifests,
  __resetThrottleForTests,
} from '@/lib/storage/readManifestSync.service';

describe('readManifestSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetThrottleForTests();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('returns no-op when offline (navigator.onLine=false)', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const result = await syncAllReadManifests();
    expect(result.attempted).toBe(0);
    expect(listReadManifestsMock).not.toHaveBeenCalled();
  });

  it('skips work when no manifests tracked', async () => {
    listReadManifestsMock.mockResolvedValue([]);
    const result = await syncAllReadManifests();
    expect(result.attempted).toBe(0);
    expect(apiClientGetMock).not.toHaveBeenCalled();
  });

  it('updates manifest + warms cache on version advance', async () => {
    listReadManifestsMock.mockResolvedValue([
      { bookId: 'book-1', title: 'Old Title', lastKnownVersion: 3 },
    ]);
    apiClientGetMock.mockResolvedValue({
      success: true,
      data: { book: { title: 'New Title', version: 4, last_modified_at: '2026-01-01T00:00:00Z' } },
    });
    upsertReadManifestIfChangedMock.mockResolvedValue(true);

    const result = await syncAllReadManifests();
    expect(result.updated).toEqual(['book-1']);
    expect(cacheApiForBookMock).toHaveBeenCalledWith('book-1');
    expect(emitReadStatusChangedMock).toHaveBeenCalledWith('book-1');
  });

  it('marks unchanged when upsert reports no write', async () => {
    listReadManifestsMock.mockResolvedValue([
      { bookId: 'book-2', title: 'Same Title', lastKnownVersion: 5 },
    ]);
    apiClientGetMock.mockResolvedValue({
      success: true,
      data: { book: { title: 'Same Title', version: 5, last_modified_at: '2026-01-01T00:00:00Z' } },
    });
    upsertReadManifestIfChangedMock.mockResolvedValue(false);

    const result = await syncAllReadManifests();
    expect(result.unchanged).toEqual(['book-2']);
    expect(result.updated).toEqual([]);
    expect(cacheApiForBookMock).not.toHaveBeenCalled();
  });

  it('marks failed when apiClient rejects', async () => {
    listReadManifestsMock.mockResolvedValue([
      { bookId: 'book-3', title: 'Whatever', lastKnownVersion: 1 },
    ]);
    apiClientGetMock.mockRejectedValue(new Error('network'));

    const result = await syncAllReadManifests();
    expect(result.failed).toEqual(['book-3']);
    expect(upsertReadManifestIfChangedMock).not.toHaveBeenCalled();
  });

  it('throttles a second sync within 5 min', async () => {
    listReadManifestsMock.mockResolvedValue([
      { bookId: 'book-4', title: 'X', lastKnownVersion: 1 },
    ]);
    apiClientGetMock.mockResolvedValue({
      success: true,
      data: { book: { title: 'X', version: 1, last_modified_at: '2026-01-01T00:00:00Z' } },
    });
    upsertReadManifestIfChangedMock.mockResolvedValue(false);

    await syncAllReadManifests();
    const second = await syncAllReadManifests();
    expect(second.throttled).toEqual(['book-4']);
    // apiClient was called once on first run, not on second
    expect(apiClientGetMock).toHaveBeenCalledTimes(1);
  });

  it('force=true bypasses throttle', async () => {
    listReadManifestsMock.mockResolvedValue([
      { bookId: 'book-5', title: 'X', lastKnownVersion: 1 },
    ]);
    apiClientGetMock.mockResolvedValue({
      success: true,
      data: { book: { title: 'X', version: 1, last_modified_at: '2026-01-01T00:00:00Z' } },
    });
    upsertReadManifestIfChangedMock.mockResolvedValue(false);

    await syncAllReadManifests();
    await syncAllReadManifests(true);
    expect(apiClientGetMock).toHaveBeenCalledTimes(2);
  });
});
