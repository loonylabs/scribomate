'use client';

/**
 * offlinePersistence.service — persistent Cache-API + IndexedDB-backed
 * blob store for the PWA offline-audio feature. Survives tab close + page
 * reload + service-worker updates.
 *
 * Cache API holds the actual blob bytes (keyed by a synthetic blob:// URL),
 * IndexedDB holds the metadata (size, lastTouched, owning bookIds) so the
 * Settings page can list per-book sizes without round-tripping the blobs.
 *
 * Pattern is symmetric with the in-memory blobCache: callers acquire
 * blob-URLs from useGDriveMedia, which checks this persistent layer
 * before falling back to a Google-Drive fetch (see blobCache integration).
 */

const CACHE_NAME = 'scribomate-blobs-v1';
const DB_NAME = 'scribomate-offline';
// Must match the version used by offlineBookManifest.service.ts and
// offlineReadManifest.service.ts. All three modules share this database,
// and IndexedDB only allows ONE active version per DB — opening with a
// lower number than the existing schema throws a VersionError and silently
// breaks downloads. Bump in lock-step.
const DB_VERSION = 3;
const STORE_META = 'blob-meta';
const STORE_MANIFESTS = 'book-manifests';
const STORE_READ_MANIFESTS = 'read-manifests';

interface BlobMeta {
  fileId: string;
  sizeBytes: number;
  storedAt: number;
  bookIds: string[];
}

function cacheKey(fileId: string): string {
  // Synthetic same-origin URL so Cache API accepts it. The actual URL
  // never gets fetched — Cache API just uses it as a key.
  return `/__scribomate-offline-blob__/${encodeURIComponent(fileId)}`;
}

function isClient(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof indexedDB !== 'undefined' &&
    typeof caches !== 'undefined'
  );
}

async function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = (event as IDBVersionChangeEvent).oldVersion;

      // Pre-v2 (the brief window between PWA commits ee8e0de69 and
      // 0d3b3347e) wrote `BookManifest.audioFiles` as an array; v2 changed
      // the shape to Record<sectionId, fileId>. Mixed-shape reads would
      // silently break auto-replace. Wipe the legacy stores so the user
      // re-downloads with the current shape on next click.
      if (oldVersion > 0 && oldVersion < 2) {
        if (db.objectStoreNames.contains(STORE_MANIFESTS)) {
          db.deleteObjectStore(STORE_MANIFESTS);
        }
        if (db.objectStoreNames.contains(STORE_META)) {
          db.deleteObjectStore(STORE_META);
        }
      }

      // All three stores are created defensively in EVERY service's upgrade
      // handler — whichever module triggers the upgrade first creates
      // everything needed.
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains(STORE_MANIFESTS)) {
        db.createObjectStore(STORE_MANIFESTS, { keyPath: 'bookId' });
      }
      // v3: read-manifests for auto-tracked offline-readable books.
      if (!db.objectStoreNames.contains(STORE_READ_MANIFESTS)) {
        db.createObjectStore(STORE_READ_MANIFESTS, { keyPath: 'bookId' });
      }
    };
  });
}

async function metaGet(fileId: string): Promise<BlobMeta | null> {
  if (!isClient()) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(fileId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as BlobMeta | undefined) ?? null);
    tx.oncomplete = () => db.close();
  });
}

async function metaPut(meta: BlobMeta): Promise<void> {
  if (!isClient()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    const req = tx.objectStore(STORE_META).put(meta);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
    tx.oncomplete = () => db.close();
  });
}

async function metaDelete(fileId: string): Promise<void> {
  if (!isClient()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    const req = tx.objectStore(STORE_META).delete(fileId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
    tx.oncomplete = () => db.close();
  });
}

async function metaList(): Promise<BlobMeta[]> {
  if (!isClient()) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as BlobMeta[]) ?? []);
    tx.oncomplete = () => db.close();
  });
}

/**
 * Persist a blob, associating it with a book. If the blob is already
 * persisted by another book, just adds the bookId to its owners list
 * (reference counting at book-level).
 */
export async function persistBlob(fileId: string, blob: Blob, bookId: string): Promise<void> {
  if (!isClient()) return;
  // Write meta BEFORE the blob: if the tab closes between the two writes,
  // we end up with meta pointing at a missing blob — getPersistedBlob
  // returns null in that case and useGDriveMedia falls back to network
  // fetch + re-persistence (self-healing). The opposite order would leave
  // an unreferenced blob in the cache forever (no meta = no way to free it).
  const existing = await metaGet(fileId);
  const bookIds = existing ? Array.from(new Set([...existing.bookIds, bookId])) : [bookId];
  await metaPut({ fileId, sizeBytes: blob.size, storedAt: Date.now(), bookIds });
  const cache = await caches.open(CACHE_NAME);
  await cache.put(cacheKey(fileId), new Response(blob, { headers: { 'Content-Type': blob.type } }));
}

/**
 * Fetch a previously-persisted blob from the persistent cache. Returns
 * null if not present. Returns the actual Blob (not a URL) so callers
 * can wrap it via URL.createObjectURL.
 */
export async function getPersistedBlob(fileId: string): Promise<Blob | null> {
  if (!isClient()) return null;
  const cache = await caches.open(CACHE_NAME);
  const response = await cache.match(cacheKey(fileId));
  if (!response) return null;
  return response.blob();
}

/**
 * Remove the bookId's claim to a blob. If no other book owns it, deletes
 * the blob from cache. Returns the bytes freed (0 if the blob is still
 * owned by another book).
 */
export async function unclaimBlob(fileId: string, bookId: string): Promise<number> {
  if (!isClient()) return 0;
  const meta = await metaGet(fileId);
  if (!meta) return 0;
  const remaining = meta.bookIds.filter((id) => id !== bookId);
  if (remaining.length > 0) {
    await metaPut({ ...meta, bookIds: remaining });
    return 0;
  }
  // Last owner — physically delete.
  const cache = await caches.open(CACHE_NAME);
  await cache.delete(cacheKey(fileId));
  await metaDelete(fileId);
  return meta.sizeBytes;
}

/**
 * Total size of all persisted blobs in bytes. O(N) over the meta store —
 * fine for our scale (typically <100 blobs per user).
 */
export async function getTotalPersistedBytes(): Promise<number> {
  if (!isClient()) return 0;
  const all = await metaList();
  return all.reduce((sum, m) => sum + m.sizeBytes, 0);
}

/**
 * Per-book size lookup — sum of all blobs owned by this bookId. If a blob
 * is owned by multiple books, it counts the same bytes for each (caller
 * displays "logical" book size, not real allocation cost).
 */
export async function getBookPersistedBytes(bookId: string): Promise<number> {
  if (!isClient()) return 0;
  const all = await metaList();
  return all
    .filter((m) => m.bookIds.includes(bookId))
    .reduce((sum, m) => sum + m.sizeBytes, 0);
}

/**
 * Storage-API estimate wrapper. Returns null on unsupported environments
 * (e.g. iOS Safari in some modes).
 */
export async function estimateQuota(): Promise<{ usage: number; quota: number } | null> {
  if (!isClient() || !navigator.storage?.estimate) return null;
  const est = await navigator.storage.estimate();
  return {
    usage: est.usage ?? 0,
    quota: est.quota ?? 0,
  };
}

/**
 * LRU eviction for offline-read-manifests when storage usage > 80% of
 * quota. Audio downloads (book-manifests) are explicit and protected — we
 * only ever evict read-manifests, sorted by oldest syncedAt first, until
 * usage drops below 70%.
 *
 * Imported lazily to avoid a circular dependency with offlineReadManifest
 * and apiCache (both live in storage/).
 *
 * Returns the count of evicted read-manifests.
 */
export async function evictLeastRecentlyReadIfQuotaTight(): Promise<number> {
  if (!isClient()) return 0;
  const est = await estimateQuota();
  if (!est || est.quota === 0) return 0;
  const HIGH_WATERMARK = 0.8;
  const LOW_WATERMARK = 0.7;
  if (est.usage / est.quota < HIGH_WATERMARK) return 0;

  const [{ listReadManifests, removeReadManifest }, { uncacheApiForBook }] =
    await Promise.all([
      import('@/lib/storage/offlineReadManifest.service'),
      import('@/lib/storage/apiCache.service'),
    ]);

  const manifests = await listReadManifests();
  // Oldest syncedAt first → these books haven't been touched in a while, so
  // we sacrifice them first. Bytes per manifest are tiny in IndexedDB but
  // the matched /api/books/[id] + /sections cached responses add up.
  manifests.sort((a, b) => a.syncedAt.localeCompare(b.syncedAt));

  let evicted = 0;
  for (const m of manifests) {
    const cur = await estimateQuota();
    if (!cur || cur.quota === 0) break;
    if (cur.usage / cur.quota < LOW_WATERMARK) break;
    await removeReadManifest(m.bookId);
    await uncacheApiForBook(m.bookId);
    evicted++;
  }
  return evicted;
}

/**
 * Request the browser to mark our storage as "persistent" — meaning it
 * won't be auto-evicted under storage pressure. Idempotent. Returns the
 * resulting persistence state (granted or denied). Many browsers grant
 * automatically when the PWA is installed; some require explicit user
 * permission.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!isClient() || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Helper for blobCache integration — try persistent first, otherwise call
 * the network fetcher. Used by useGDriveMedia / useGDriveMediaBatch to
 * transparently serve cached blobs offline.
 */
export async function tryPersistThenFetch(
  fileId: string,
  networkFetcher: () => Promise<Blob>,
): Promise<Blob> {
  const persisted = await getPersistedBlob(fileId);
  if (persisted) return persisted;
  return networkFetcher();
}
