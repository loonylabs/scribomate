'use client';

/**
 * offlineBookManifest.service — per-book manifest of what is downloaded.
 * Used by the Player (gate offline-mode), Dashboard (offline indicator),
 * and Settings (offline-books list).
 *
 * Stored in the same IndexedDB as offlinePersistence — separate object
 * store. We DO NOT cross-link the schemas: the manifest is the canonical
 * "this book is offline" source of truth; the blob-meta is the canonical
 * "this blob is on disk" source of truth. The two come together at
 * download/delete time but can be queried independently.
 */

const DB_NAME = 'scribomate-offline';
// v3 adds the `read-manifests` store (auto-tracked offline-readable books,
// parallel to the explicit-download `book-manifests` for audio). All three
// services that open this DB (offlinePersistence, offlineBookManifest,
// offlineReadManifest) must use the same version — IndexedDB only allows
// ONE active version per DB.
const DB_VERSION = 3;
const STORE_MANIFESTS = 'book-manifests';
const STORE_READ_MANIFESTS = 'read-manifests';
const SCHEMA_VERSION = 1 as const;

export interface BookManifest {
  bookId: string;
  /** Book title at download time (display for Settings/Dashboard offline). */
  title: string;
  /** Section IDs that were part of the download (= keys of audioFiles below). */
  sectionIds: string[];
  /**
   * Per-section: which GDrive fileId is persisted on disk for this section's
   * current audio. The object form (was a flat array pre-C7) is what allows
   * the offline-auto-replace logic to identify which on-disk file belongs to
   * which section when re-vertonization happens.
   */
  audioFiles: Record<string, string>;
  /**
   * Per-section content fingerprint at download time (= ttsAudio.generatedAt).
   * Used to detect "this section was re-vertonized" and trigger silent
   * auto-replace in the player.
   */
  audioContentHashes: Record<string, string>;
  /** Total bytes (sum of audio blobs at download time). */
  totalBytes: number;
  /** Timestamp of download initiation. */
  addedAt: string;
  /** Last successful sync (initial download or auto-replace). */
  lastSyncedAt: string;
  /** Schema version for future migrations. */
  schemaVersion: typeof SCHEMA_VERSION;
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

      // Pre-v2 (brief window between PWA commits ee8e0de69 and 0d3b3347e)
      // wrote `BookManifest.audioFiles` as an array; v2 uses
      // Record<sectionId, fileId>. Mixed-shape reads would silently break
      // auto-replace. Wipe → user re-downloads with current shape.
      // Identical logic also lives in offlinePersistence.service to cover
      // whichever module opens the DB first.
      if (oldVersion > 0 && oldVersion < 2) {
        if (db.objectStoreNames.contains(STORE_MANIFESTS)) {
          db.deleteObjectStore(STORE_MANIFESTS);
        }
        if (db.objectStoreNames.contains('blob-meta')) {
          db.deleteObjectStore('blob-meta');
        }
      }

      if (!db.objectStoreNames.contains(STORE_MANIFESTS)) {
        db.createObjectStore(STORE_MANIFESTS, { keyPath: 'bookId' });
      }
      // The blob-meta store is created by offlinePersistence — we let
      // whichever module triggers the upgrade first create both. Idempotent.
      if (!db.objectStoreNames.contains('blob-meta')) {
        db.createObjectStore('blob-meta', { keyPath: 'fileId' });
      }
      // v3: auto-tracked offline-readable books (offlineReadManifest service).
      if (!db.objectStoreNames.contains(STORE_READ_MANIFESTS)) {
        db.createObjectStore(STORE_READ_MANIFESTS, { keyPath: 'bookId' });
      }
    };
  });
}

export async function getManifest(bookId: string): Promise<BookManifest | null> {
  if (!isClient()) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MANIFESTS, 'readonly');
    const req = tx.objectStore(STORE_MANIFESTS).get(bookId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as BookManifest | undefined) ?? null);
    tx.oncomplete = () => db.close();
  });
}

export async function saveManifest(manifest: BookManifest): Promise<void> {
  if (!isClient()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MANIFESTS, 'readwrite');
    const req = tx.objectStore(STORE_MANIFESTS).put(manifest);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
    tx.oncomplete = () => db.close();
  });
}

export async function removeManifest(bookId: string): Promise<void> {
  if (!isClient()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MANIFESTS, 'readwrite');
    const req = tx.objectStore(STORE_MANIFESTS).delete(bookId);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
    tx.oncomplete = () => db.close();
  });
}

export async function listManifests(): Promise<BookManifest[]> {
  if (!isClient()) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MANIFESTS, 'readonly');
    const req = tx.objectStore(STORE_MANIFESTS).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve((req.result as BookManifest[]) ?? []);
    tx.oncomplete = () => db.close();
  });
}

export { SCHEMA_VERSION };
