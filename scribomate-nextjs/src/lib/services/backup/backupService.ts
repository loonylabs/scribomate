import fs from 'fs/promises';
import type { BackupResult, StorageTarget } from './backup.types';
import * as backupLogger from './backupLogger';
import * as dumpService from './dumpService';
import * as encryptionService from './encryptionService';
import * as storageService from './storageService';

function resolveStorageTarget(railwayOk: boolean, supabaseOk: boolean): StorageTarget | null {
  if (railwayOk && supabaseOk) return 'both';
  if (railwayOk) return 'railway';
  if (supabaseOk) return 'supabase';
  return null;
}

export async function runBackup(): Promise<BackupResult> {
  const logId = await backupLogger.start('both');
  const startTime = Date.now();

  try {
    // 1. pg_dump to temp file
    const dumpPath = await dumpService.createDump();

    // 2. Encrypt with GPG
    const encryptedPath = await encryptionService.encrypt(dumpPath);

    // 3. Remove unencrypted dump immediately
    await fs.unlink(dumpPath);

    // 4. Save to both storage targets with graceful degradation
    const fileName = storageService.generateFileName();
    let railwayOk = false;
    let supabaseOk = false;

    try {
      await storageService.saveToVolume(encryptedPath, fileName);
      railwayOk = true;
    } catch (err) {
      console.error('Railway Volume save failed:', err);
    }

    try {
      await storageService.saveToSupabaseStorage(encryptedPath, fileName);
      supabaseOk = true;
    } catch (err) {
      console.error('Supabase Storage save failed:', err);
    }

    // 5. Cleanup temp encrypted file
    await fs.unlink(encryptedPath);

    const storageTarget = resolveStorageTarget(railwayOk, supabaseOk);
    if (!storageTarget) {
      throw new Error('Both storage targets failed');
    }

    // 6. Retention cleanup (non-throwing)
    await storageService.cleanupOldBackups(7).catch(err =>
      console.error('Railway cleanup failed:', err),
    );
    await storageService.cleanupSupabaseStorage(7).catch(err =>
      console.error('Supabase cleanup failed:', err),
    );

    // 7. Get file size from whichever target succeeded
    let fileSizeBytes = 0;
    if (railwayOk) {
      const volumePath = storageService.getVolumeFilePath(fileName);
      fileSizeBytes = await storageService.getFileSize(volumePath);
    }

    const durationSeconds = (Date.now() - startTime) / 1000;

    await backupLogger.complete(logId, {
      status: 'success',
      fileName,
      fileSizeBytes,
      durationSeconds,
      storageTarget,
    });

    return { success: true, fileName, fileSizeBytes, durationSeconds, storageTarget };
  } catch (error) {
    const durationSeconds = (Date.now() - startTime) / 1000;
    const errorMessage = error instanceof Error ? error.message : String(error);

    await backupLogger.complete(logId, {
      status: 'failure',
      durationSeconds,
      errorMessage,
    });

    return {
      success: false,
      fileName: '',
      fileSizeBytes: 0,
      durationSeconds,
      storageTarget: null,
      error: errorMessage,
    };
  }
}
