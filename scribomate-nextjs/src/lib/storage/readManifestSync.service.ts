'use client';

/**
 * readManifestSync.service — active foreground sync for offline-readable
 * books. Compares each tracked read-manifest against the server-side book
 * version/last_modified_at; if newer, re-warms the SW API cache and updates
 * the manifest.
 *
 * Called by `useReadManifestAutoSync` on app-focus + reconnect (Phase 2),
 * and by the SW background-sync handler on Online-reconnect (Phase 3).
 *
 * Throttling: per-bookId 5-minute window. Bypassable via `force: true`.
 */

import { apiClient } from '@/lib/services/api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { logger } from '@/lib/logging';
import {
  listReadManifests,
  upsertReadManifestIfChanged,
} from '@/lib/storage/offlineReadManifest.service';
import { cacheApiForBook } from '@/lib/storage/apiCache.service';
import { evictLeastRecentlyReadIfQuotaTight } from '@/lib/storage/offlinePersistence.service';
import { emitReadStatusChanged } from '@/lib/hooks/pwa/useOfflineReadStatus';

const PER_BOOK_THROTTLE_MS = 5 * 60 * 1_000;
const PARALLEL_CONCURRENCY = 4;

const lastSyncedAt = new Map<string, number>();

interface BookServerMeta {
  title?: string;
  version?: number;
  last_modified_at?: string;
}

async function fetchBookMeta(bookId: string): Promise<BookServerMeta | null> {
  try {
    const response = await apiClient.get<{
      success: boolean;
      data: { book: BookServerMeta };
    }>(API_ENDPOINTS.BOOK_BY_ID(bookId));
    return response.data?.book ?? null;
  } catch (err) {
    logger.debug('readManifestSync fetch failed', {
      context: 'readManifestSync',
      error: String(err),
      metadata: { bookId },
    });
    return null;
  }
}

async function syncOne(bookId: string, force: boolean): Promise<'updated' | 'unchanged' | 'failed' | 'throttled'> {
  if (!force) {
    const last = lastSyncedAt.get(bookId);
    if (last && Date.now() - last < PER_BOOK_THROTTLE_MS) {
      return 'throttled';
    }
  }
  lastSyncedAt.set(bookId, Date.now());

  const server = await fetchBookMeta(bookId);
  if (!server) return 'failed';

  const didWrite = await upsertReadManifestIfChanged({
    bookId,
    title: server.title ?? bookId,
    lastKnownVersion: server.version ?? 0,
    lastKnownModifiedAt: server.last_modified_at ?? new Date().toISOString(),
    sectionCount: 0,
    totalBytes: 0,
  });

  if (didWrite) {
    // Re-warm the SW cache so a subsequent offline visit serves fresh data.
    await cacheApiForBook(bookId);
    emitReadStatusChanged(bookId);
    return 'updated';
  }
  return 'unchanged';
}

export interface SyncReadManifestsResult {
  attempted: number;
  updated: string[];
  unchanged: string[];
  throttled: string[];
  failed: string[];
}

/**
 * Sync every tracked read-manifest. Parallelized with a small concurrency
 * cap so a user with many tracked books doesn't fire 50 requests at once.
 */
export async function syncAllReadManifests(force = false): Promise<SyncReadManifestsResult> {
  const result: SyncReadManifestsResult = {
    attempted: 0,
    updated: [],
    unchanged: [],
    throttled: [],
    failed: [],
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  const manifests = await listReadManifests();
  result.attempted = manifests.length;
  if (manifests.length === 0) return result;

  const queue = [...manifests];

  async function worker() {
    while (queue.length > 0) {
      const m = queue.shift();
      if (!m) return;
      const outcome = await syncOne(m.bookId, force);
      if (outcome === 'updated') result.updated.push(m.bookId);
      else if (outcome === 'unchanged') result.unchanged.push(m.bookId);
      else if (outcome === 'throttled') result.throttled.push(m.bookId);
      else result.failed.push(m.bookId);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(PARALLEL_CONCURRENCY, manifests.length) }, () =>
      worker(),
    ),
  );

  if (result.updated.length > 0 || result.failed.length > 0) {
    logger.info('Read-manifest sync completed', {
      context: 'readManifestSync',
      metadata: {
        attempted: result.attempted,
        updated: result.updated.length,
        unchanged: result.unchanged.length,
        throttled: result.throttled.length,
        failed: result.failed.length,
      },
    });
  }

  // After a sync that wrote new data, check if we need to evict cold books
  // to stay under the storage quota. Best-effort, swallow errors.
  if (result.updated.length > 0) {
    void evictLeastRecentlyReadIfQuotaTight()
      .then((evicted) => {
        if (evicted > 0) {
          logger.info('Evicted cold read-manifests', {
            context: 'readManifestSync',
            metadata: { evicted },
          });
        }
      })
      .catch(() => undefined);
  }

  return result;
}

/** Test seam — reset throttle state. */
export function __resetThrottleForTests(): void {
  lastSyncedAt.clear();
}
