'use client';

/**
 * offlineReadManifest.service — per-book manifest of automatically tracked
 * offline-readable books. Sibling to offlineBookManifest.service (which
 * tracks explicit audio downloads). The read-manifest is written on the
 * first successful online open of a book — purely tracking, no blob copy
 * (the actual data lives in the SW cache for `/api/books/[id]` +
 * `/api/books/[id]/sections`).
 *
 * Distinction:
 *   - `book-manifests` store: explicit user opt-in for offline audio.
 *     Lifecycle is user-driven (download / remove).
 *   - `read-manifests` store: automatic — written on every successful
 *     syncFromServer() so reading-offline "just works" after a single
 *     online visit. Lifecycle is LRU-evicted under quota pressure.
 *
 * Shares the same IndexedDB (`scribomate-offline`, v3) and migration
 * pattern as offlineBookManifest + offlinePersistence; every service's
 * upgrade handler defensively creates every store, so whichever module
 * opens the DB first sets up the full schema.
 */

const DB_NAME = 'scribomate-offline';
const DB_VERSION = 3;
const STORE_READ_MANIFESTS = 'read-manifests';
const STORE_MANIFESTS = 'book-manifests';
const STORE_META = 'blob-meta';
const READ_SCHEMA_VERSION = 1 as const;

export interface BookReadManifest {
  bookId: string;
  /** Book title at last sync (display for Settings page). */
  title: string;
  /** Server-side `book.version` at last sync — incremented per book mutation. */
  lastKnownVersion: number;
  /** Server-side `book.last_modified_at` (ISO) at last sync. */
  lastKnownModifiedAt: string;
  /** Number of sections at last sync. */
  sectionCount: number;
  /** Rough byte estimate (cached API response size). 0 if unknown. */
  totalBytes: number;
  /** Wall-clock timestamp of the last successful sync attempt. */
  syncedAt: string;
  /** Schema version for future migrations. */
  schemaVersion: typeof READ_SCHEMA_VERSION;
}

function isClient(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

async function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = (event as IDBVersionChangeEvent).oldVersion;

      // Same legacy-wipe logic as siblings — if we ever bump back through
      // v1 the audio-manifests get nuked.
      if (oldVersion > 0 && oldVersion < 2) {
        if (db.objectStoreNames.contains(STORE_MANIFESTS)) {
          db.deleteObjectStore(STORE_MANIFESTS);
        }
        if (db.objectStoreNames.contains(STORE_META)) {
          db.deleteObjectStore(STORE_META);
        }
      }

      // Defensive store creation — all three services' upgrade handlers
      // produce the same final schema regardless of who triggers first.
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains(STORE_MANIFESTS)) {
        db.createObjectStore(STORE_MANIFESTS, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(STORE_READ_MANIFESTS)) {
        db.createObjectStore(STORE_READ_MANIFESTS, { keyPath: 'bookId' });
      }
    };
  });
}

export async function getReadManifest(bookId: string): Promise<BookReadManifest | null> {
  if (!isClient()) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_READ_MANIFESTS, 'readonly');
    const req = tx.objectStore(STORE_READ_MANIFESTS).get(bookId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as BookReadManifest | undefined) ?? null);
    tx.oncomplete = () => db.close();
  });
}

export async function saveReadManifest(manifest: BookReadManifest): Promise<void> {
  if (!isClient()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_READ_MANIFESTS, 'readwrite');
    const req = tx.objectStore(STORE_READ_MANIFESTS).put(manifest);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
    tx.oncomplete = () => db.close();
  });
}

export async function removeReadManifest(bookId: string): Promise<void> {
  if (!isClient()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_READ_MANIFESTS, 'readwrite');
    const req = tx.objectStore(STORE_READ_MANIFESTS).delete(bookId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
    tx.oncomplete = () => db.close();
  });
}

export async function listReadManifests(): Promise<BookReadManifest[]> {
  if (!isClient()) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_READ_MANIFESTS, 'readonly');
    const req = tx.objectStore(STORE_READ_MANIFESTS).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as BookReadManifest[]) ?? []);
    tx.oncomplete = () => db.close();
  });
}

/**
 * Idempotent upsert: only writes if the manifest is new OR the
 * lastKnownVersion has actually advanced. Avoids spurious writes during
 * passive page-revisits that already match the cached state.
 *
 * Returns true when a write actually happened (caller can fire the
 * read-status-changed event in that case).
 */
export async function upsertReadManifestIfChanged(
  candidate: Omit<BookReadManifest, 'schemaVersion' | 'syncedAt'> & {
    syncedAt?: string;
  },
): Promise<boolean> {
  const existing = await getReadManifest(candidate.bookId);
  const now = candidate.syncedAt ?? new Date().toISOString();
  if (
    existing &&
    existing.lastKnownVersion === candidate.lastKnownVersion &&
    existing.lastKnownModifiedAt === candidate.lastKnownModifiedAt &&
    existing.sectionCount === candidate.sectionCount &&
    existing.title === candidate.title
  ) {
    // No content change — still refresh syncedAt so LRU eviction has fresh data.
    if (Date.parse(now) - Date.parse(existing.syncedAt) > 60_000) {
      await saveReadManifest({ ...existing, syncedAt: now });
    }
    return false;
  }
  await saveReadManifest({
    ...candidate,
    syncedAt: now,
    schemaVersion: READ_SCHEMA_VERSION,
  });
  return true;
}

export { READ_SCHEMA_VERSION };
