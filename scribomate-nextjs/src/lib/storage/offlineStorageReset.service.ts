'use client';

/**
 * offlineStorageReset.service — single entry point to wipe every piece of
 * PWA persistent state for the current device. Used on:
 *   1. signOut (`AuthContext.signOut`) — keeps user A's downloads off user B's
 *      session on a shared device.
 *   2. user-mismatch detection in `AuthContext` — defense-in-depth in case
 *      signOut was skipped (browser crash, cookie cleared manually, etc.).
 *
 * Everything is best-effort: storage layers may be unavailable (Safari private
 * mode, opaque-origin iframes, …). All errors are swallowed — a wipe failure
 * must never prevent sign-out from completing.
 */

import { logger } from '@/lib/logging';

const BLOB_CACHE_NAME = 'scribomate-blobs-v1';
const API_CACHE_NAME = 'scribomate-api-v1';
const IDB_NAME = 'scribomate-offline';
const LISTENING_POSITION_BUFFER_PREFIX = 'scribomate:listening-position-pending:';
const LAST_USER_KEY = 'scribomate:last-auth-user-id';

function isClient(): boolean {
  return typeof window !== 'undefined';
}

async function deleteCache(name: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(name);
  } catch {
    /* best-effort */
  }
}

async function deleteIdb(name: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    // Resolve on any terminal event — even `blocked` (another tab holds the
    // DB open). The next page-load will pick up the fresh, empty DB once the
    // blocking connection closes.
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

function clearListeningPositionBuffers(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(LISTENING_POSITION_BUFFER_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) localStorage.removeItem(key);
  } catch {
    /* localStorage unavailable — silent */
  }
}

/**
 * Wipe every PWA-persistent layer. Idempotent. Safe to call multiple times.
 */
export async function clearAllOfflineStorage(): Promise<void> {
  if (!isClient()) return;
  await Promise.all([
    deleteCache(BLOB_CACHE_NAME),
    deleteCache(API_CACHE_NAME),
    deleteIdb(IDB_NAME),
  ]);
  clearListeningPositionBuffers();
  logger.info('PWA offline storage wiped', {
    context: 'offlineStorageReset',
  });
}

/**
 * Returns the previously-seen authenticated userId for this device, or null
 * when no user has been recorded yet (fresh install, post-wipe).
 */
export function readLastAuthUserId(): string | null {
  if (!isClient() || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(LAST_USER_KEY);
  } catch {
    return null;
  }
}

/**
 * Record the userId of the current authenticated session. Future logins as a
 * different user trigger `clearAllOfflineStorage` via the AuthContext watcher.
 */
export function writeLastAuthUserId(userId: string | null): void {
  if (!isClient() || typeof localStorage === 'undefined') return;
  try {
    if (userId) {
      localStorage.setItem(LAST_USER_KEY, userId);
    } else {
      localStorage.removeItem(LAST_USER_KEY);
    }
  } catch {
    /* silent */
  }
}
