// src/lib/storage/gdrive-folder-manager.ts

import { google, drive_v3 } from 'googleapis';
import { logger } from '@/lib/logging';

/**
 * In-memory folder ID cache. Key: `${userId}:${path}` → Google Drive folder ID.
 *
 * MEMORY FIX (2026-07): the key was previously scoped by `authToken.slice(-20)`.
 * Google tokens rotate ~hourly, so every rotation minted new keys for the same
 * folders and nothing was ever evicted (unbounded growth). Now scoped by the
 * stable `userId`, with a hard 1h TTL + FIFO max-size backstop.
 */
interface FolderCacheEntry { folderId: string; timestamp: number; }
const folderCache = new Map<string, FolderCacheEntry>();
const FOLDER_CACHE_TTL_MS = 60 * 60 * 1000; // 1h
const FOLDER_CACHE_MAX_SIZE = 500;

/** @internal Exported for testing only. */
export function folderCacheGet(key: string): string | null {
  const entry = folderCache.get(key);
  if (!entry) return null;
  // Hard TTL — deliberately NOT refreshed on use. A cached folderId still
  // expires after 1h and gets re-resolved; if the user deleted the Drive folder
  // in the meantime, the stale ID is flushed. The old token-suffix scoping
  // flushed stale IDs accidentally on rotation (~1h) — we keep that safety
  // property explicitly now that the key is stable.
  if (Date.now() - entry.timestamp >= FOLDER_CACHE_TTL_MS) {
    folderCache.delete(key);
    return null;
  }
  return entry.folderId;
}

/** @internal Exported for testing only. */
export function folderCacheSet(key: string, folderId: string): void {
  // FIFO backstop against unbounded growth inside a TTL window.
  if (!folderCache.has(key) && folderCache.size >= FOLDER_CACHE_MAX_SIZE) {
    const oldestKey = folderCache.keys().next().value;
    if (oldestKey !== undefined) folderCache.delete(oldestKey);
  }
  folderCache.set(key, { folderId, timestamp: Date.now() });
}

/**
 * Clear folder cache (for testing)
 */
export function clearFolderCache(): void {
  folderCache.clear();
}

/** Current entry count — for the debug-memory endpoint. Never exposes contents. */
export function getFolderCacheSize(): number {
  return folderCache.size;
}

/**
 * Get or create folder in Google Drive
 *
 * Caches folder IDs in memory to avoid repeated API calls.
 *
 * @param drive - Google Drive API client
 * @param folderName - Folder name
 * @param parentId - Parent folder ID (optional, root if not provided)
 * @returns Folder ID
 */
async function getOrCreateFolder(
  drive: drive_v3.Drive,
  folderName: string,
  parentId?: string,
  userScope?: string
): Promise<string> {
  const baseKey = parentId ? `${parentId}/${folderName}` : folderName;
  const cacheKey = userScope ? `${userScope}:${baseKey}` : baseKey;

  // Check cache first
  const cached = folderCacheGet(cacheKey);
  if (cached !== null) return cached;

  try {
    // Search for existing folder
    const query = parentId
      ? `name='${folderName}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`
      : `name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;

    const { data } = await drive.files.list({
      q: query,
      fields: 'files(id, name)',
      pageSize: 1,
    });

    if (data.files && data.files.length > 0) {
      const folderId = data.files[0].id!;
      folderCacheSet(cacheKey, folderId);
      return folderId;
    }

    // Folder doesn't exist, create it
    const { data: folder } = await drive.files.create({
      requestBody: {
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId && { parents: [parentId] }),
      },
      fields: 'id',
    });

    const folderId = folder.id!;
    folderCacheSet(cacheKey, folderId);

    logger.info('[GDriveFolderManager] Folder created', {
      context: 'GDriveFolderManager',
      metadata: { folderName, folderId, parentId },
    });

    return folderId;
  } catch (error) {
    logger.error('[GDriveFolderManager] Folder creation failed', {
      context: 'GDriveFolderManager',
      metadata: { folderName, parentId },
      error: String(error),
    });
    throw error;
  }
}

/**
 * Ensure folder structure exists in Google Drive
 *
 * Creates: {GDRIVE_ROOT_FOLDER}/Books/{bookId}/{subfolder}/
 *
 * @param authToken - Google OAuth access token
 * @param bookId - Book UUID
 * @param subfolder - Subfolder name (e.g., "pdf", "audio", "images/sections")
 * @returns Folder ID for the target subfolder
 *
 * @example
 * const folderId = await ensureFolderStructure(token, 'book-123', 'pdf', 'user-abc');
 * // Creates: Scribomate/Books/book-123/pdf/ (or Scribomate_Dev/ in dev)
 */
export async function ensureFolderStructure(
  authToken: string,
  bookId: string,
  subfolder: string,
  userId: string
): Promise<string> {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: authToken });

  const drive = google.drive({ version: 'v3', auth });

  // Scope cache keys by the stable user id (NOT the rotating token suffix —
  // see the folderCache comment above for why token-scoping leaked).
  const userScope = userId;

  try {
    // Level 1: Root folder (configurable via env for dev/prod separation)
    const rootFolderName = process.env.GDRIVE_ROOT_FOLDER || 'Scribomate';
    const scribomateFolderId = await getOrCreateFolder(drive, rootFolderName, undefined, userScope);

    // Level 2: Scribomate/Books/
    const booksFolderId = await getOrCreateFolder(drive, 'Books', scribomateFolderId, userScope);

    // Level 3: Scribomate/Books/{bookId}/
    const bookFolderId = await getOrCreateFolder(drive, bookId, booksFolderId, userScope);

    // Level 4+: Handle nested subfolders (e.g., "images/sections")
    const subfolderParts = subfolder.split('/');
    let currentParentId = bookFolderId;

    for (const part of subfolderParts) {
      currentParentId = await getOrCreateFolder(drive, part, currentParentId, userScope);
    }

    logger.debug('[GDriveFolderManager] Folder structure ensured', {
      context: 'GDriveFolderManager',
      metadata: { bookId, subfolder, finalFolderId: currentParentId },
    });

    return currentParentId;
  } catch (error) {
    logger.error('[GDriveFolderManager] Folder structure creation failed', {
      context: 'GDriveFolderManager',
      metadata: { bookId, subfolder },
      error: String(error),
    });
    throw error;
  }
}

/**
 * Ensure library folder structure exists in Google Drive
 *
 * Creates: {GDRIVE_ROOT_FOLDER}/Library/{subfolder}/
 *
 * Used for global user assets (not tied to a specific book).
 *
 * @param authToken - Google OAuth access token
 * @param subfolder - Subfolder path (e.g., "uploads/videos")
 * @returns Folder ID for the target subfolder
 *
 * @example
 * const folderId = await ensureLibraryFolderStructure(token, 'uploads/videos', 'user-abc');
 * // Creates: Scribomate/Library/uploads/videos/
 */
export async function ensureLibraryFolderStructure(
  authToken: string,
  subfolder: string,
  userId: string
): Promise<string> {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: authToken });

  const drive = google.drive({ version: 'v3', auth });

  const userScope = userId;

  try {
    // Level 1: Root folder (configurable via env for dev/prod separation)
    const rootFolderName = process.env.GDRIVE_ROOT_FOLDER || 'Scribomate';
    const scribomateFolderId = await getOrCreateFolder(drive, rootFolderName, undefined, userScope);

    // Level 2: Scribomate/Library/
    const libraryFolderId = await getOrCreateFolder(drive, 'Library', scribomateFolderId, userScope);

    // Level 3+: Handle nested subfolders (e.g., "uploads/videos")
    const subfolderParts = subfolder.split('/');
    let currentParentId = libraryFolderId;

    for (const part of subfolderParts) {
      currentParentId = await getOrCreateFolder(drive, part, currentParentId, userScope);
    }

    logger.debug('[GDriveFolderManager] Library folder structure ensured', {
      context: 'GDriveFolderManager',
      metadata: { subfolder, finalFolderId: currentParentId },
    });

    return currentParentId;
  } catch (error) {
    logger.error('[GDriveFolderManager] Library folder structure creation failed', {
      context: 'GDriveFolderManager',
      metadata: { subfolder },
      error: String(error),
    });
    throw error;
  }
}
