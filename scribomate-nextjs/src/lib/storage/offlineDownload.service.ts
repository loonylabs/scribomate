'use client';

/**
 * offlineDownload.service — orchestrates the download of all assets for a
 * single book, then writes the BookManifest. Symmetric remove() too.
 *
 * Used by the DownloadButton in the player and (later) the Settings list.
 */

import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { fetchGDriveFileAsBlob } from '@/lib/storage/gdriveClient';
import {
  persistBlob,
  unclaimBlob,
  estimateQuota,
  requestPersistentStorage,
} from './offlinePersistence.service';
import {
  saveManifest,
  getManifest,
  removeManifest,
  type BookManifest,
  SCHEMA_VERSION,
} from './offlineBookManifest.service';
import { cacheApiForBook, uncacheApiForBook } from './apiCache.service';

export interface DownloadSection {
  sectionId: string;
  mediaRef: MediaRef;
  /** Hash to detect content drift (typically ttsAudio.generatedAt). */
  contentHash: string;
}

export interface DownloadInput {
  bookId: string;
  title: string;
  sections: DownloadSection[];
  token: string;
  /** Fired after each section's blob is persisted. */
  onProgress?: (current: number, total: number) => void;
  /** Aborts in-flight fetches. */
  signal?: AbortSignal;
}

export interface DownloadResult {
  success: boolean;
  bytesDownloaded: number;
  error?: Error;
}

const QUOTA_SAFETY_PCT = 0.95;
const QUOTA_WARN_PCT = 0.8;
const PER_SECTION_ESTIMATE_BYTES = 8 * 1024 * 1024; // ~8 MB rough estimate per section

export async function downloadBook(input: DownloadInput): Promise<DownloadResult> {
  const { bookId, title, sections, token, onProgress, signal } = input;
  if (sections.length === 0) {
    return { success: false, bytesDownloaded: 0, error: new Error('No sections to download.') };
  }

  // Storage estimate guard — refuse if download would push us over 95% quota.
  const quota = await estimateQuota();
  if (quota && quota.quota > 0) {
    const estimateNeed = sections.length * PER_SECTION_ESTIMATE_BYTES;
    const afterUsage = quota.usage + estimateNeed;
    if (afterUsage > quota.quota * QUOTA_SAFETY_PCT) {
      return {
        success: false,
        bytesDownloaded: 0,
        error: new Error('QUOTA_EXCEEDED'),
      };
    }
  }

  // Request persistent storage on first download (idempotent, browser remembers).
  await requestPersistentStorage();

  const audioFiles: Record<string, string> = {};
  let bytesDownloaded = 0;

  try {
    for (let i = 0; i < sections.length; i++) {
      if (signal?.aborted) {
        throw new DOMException('Download aborted', 'AbortError');
      }
      const section = sections[i];
      if (section.mediaRef.kind !== 'gdrive') {
        // Unknown provider — skip. Manifest still records the sectionId for
        // status purposes; player will fall back to network when offline.
        continue;
      }
      const blob = await fetchGDriveFileAsBlob(section.mediaRef.fileId, token);
      if (signal?.aborted) {
        throw new DOMException('Download aborted', 'AbortError');
      }
      await persistBlob(section.mediaRef.fileId, blob, bookId);
      audioFiles[section.sectionId] = section.mediaRef.fileId;
      bytesDownloaded += blob.size;
      onProgress?.(i + 1, sections.length);
    }

    const audioContentHashes: Record<string, string> = {};
    for (const s of sections) audioContentHashes[s.sectionId] = s.contentHash;

    const manifest: BookManifest = {
      bookId,
      title,
      sectionIds: sections.map((s) => s.sectionId),
      audioFiles,
      audioContentHashes,
      totalBytes: bytesDownloaded,
      addedAt: new Date().toISOString(),
      lastSyncedAt: new Date().toISOString(),
      schemaVersion: SCHEMA_VERSION,
    };
    await saveManifest(manifest);

    // Warm the API-Cache so the book's metadata + section list + audio
    // history are available offline. Errors are tolerated — the manifest +
    // blobs are already on disk, and the SW falls back to network when
    // these endpoints are uncached.
    await cacheApiForBook(bookId).catch(() => undefined);

    return { success: true, bytesDownloaded };
  } catch (err) {
    // Roll back partial persistence so we don't leak orphaned blobs.
    for (const fileId of Object.values(audioFiles)) {
      await unclaimBlob(fileId, bookId).catch(() => undefined);
    }
    return {
      success: false,
      bytesDownloaded: 0,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

/**
 * Remove a book from offline storage: drop the manifest + unclaim all
 * blobs. Returns the bytes freed.
 */
export async function removeBook(bookId: string): Promise<number> {
  const manifest = await getManifest(bookId);
  if (!manifest) return 0;
  let bytesFreed = 0;
  for (const fileId of Object.values(manifest.audioFiles)) {
    bytesFreed += await unclaimBlob(fileId, bookId);
  }
  await removeManifest(bookId);
  await uncacheApiForBook(bookId).catch(() => undefined);
  return bytesFreed;
}

/**
 * Replace a single section's audio in-place. Used by the silent
 * auto-replace flow when content drift is detected. Old blob is
 * unclaimed (may be physically deleted if no other book owns it),
 * new blob is persisted, manifest is updated.
 */
export async function replaceSectionAudio(input: {
  bookId: string;
  sectionId: string;
  mediaRef: MediaRef;
  contentHash: string;
  token: string;
}): Promise<{ success: boolean; deltaBytes: number; error?: Error }> {
  const { bookId, sectionId, mediaRef, contentHash, token } = input;
  if (mediaRef.kind !== 'gdrive') {
    return { success: false, deltaBytes: 0, error: new Error('UNSUPPORTED_MEDIA_PROVIDER') };
  }
  const manifest = await getManifest(bookId);
  if (!manifest) {
    return { success: false, deltaBytes: 0, error: new Error('BOOK_NOT_OFFLINE') };
  }
  const oldFileId = manifest.audioFiles[sectionId];
  const newFileId = mediaRef.fileId;

  try {
    const blob = await fetchGDriveFileAsBlob(newFileId, token);
    await persistBlob(newFileId, blob, bookId);
    let freedBytes = 0;
    if (oldFileId && oldFileId !== newFileId) {
      freedBytes = await unclaimBlob(oldFileId, bookId);
    }
    const newManifest: BookManifest = {
      ...manifest,
      audioFiles: { ...manifest.audioFiles, [sectionId]: newFileId },
      audioContentHashes: { ...manifest.audioContentHashes, [sectionId]: contentHash },
      totalBytes: manifest.totalBytes - freedBytes + blob.size,
      lastSyncedAt: new Date().toISOString(),
    };
    await saveManifest(newManifest);
    return { success: true, deltaBytes: blob.size - freedBytes };
  } catch (err) {
    return {
      success: false,
      deltaBytes: 0,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

/** Quota status hint for UI banners. */
export async function getQuotaStatus(): Promise<
  | { state: 'unknown' }
  | { state: 'ok'; usage: number; quota: number }
  | { state: 'warn'; usage: number; quota: number }
  | { state: 'critical'; usage: number; quota: number }
> {
  const q = await estimateQuota();
  if (!q || q.quota === 0) return { state: 'unknown' };
  const pct = q.usage / q.quota;
  if (pct >= QUOTA_SAFETY_PCT) return { state: 'critical', usage: q.usage, quota: q.quota };
  if (pct >= QUOTA_WARN_PCT) return { state: 'warn', usage: q.usage, quota: q.quota };
  return { state: 'ok', usage: q.usage, quota: q.quota };
}
