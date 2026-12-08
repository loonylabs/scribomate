/**
 * Export Job Lookup Service
 *
 * Provides helpers to find sys_jobs_export records by storagePath,
 * and to resolve GDrive proxy URLs for stored media files.
 *
 * @since GDS03 — Fix GDrive-Broken Code Paths
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { ExportJobMetadata } from './exportJobMetadata.types';
import { getStorageRef } from './storageMetadataHelpers';
import { logger } from '@/lib/logging';

/**
 * Minimal export job row for lookups
 */
export interface ExportJobLookupRow {
  id: string;
  export_type: string;
  metadata: ExportJobMetadata;
}

/**
 * Find a single export job by storagePath in metadata.
 *
 * Searches `metadata->image->>storage_path` for image/video export jobs.
 * Returns the most recently created matching job.
 *
 * @param supabase - Supabase client (service-role or user-scoped)
 * @param storagePath - The storage path to search for
 * @param userId - User ID to scope the search
 * @returns Matching job or null
 */
export async function findJobByStoragePath(
  supabase: SupabaseClient<Database>,
  storagePath: string,
  userId: string
): Promise<ExportJobLookupRow | null> {
  // storagePath is stored in metadata.image.storage_path
  const { data, error } = await supabase
    .from('sys_jobs_export')
    .select('id, export_type, metadata')
    .eq('user_id', userId)
    .eq('status', 'COMPLETED')
    .filter('metadata->image->>storage_path', 'eq', storagePath)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.warn('[exportJobLookup] Query failed', {
      context: 'findJobByStoragePath',
      metadata: { storagePath, userId, error: error.message },
    });
    return null;
  }

  return data as ExportJobLookupRow | null;
}

/**
 * Batch-load all export jobs for a book and build a lookup map.
 *
 * Avoids N+1 queries when processing multiple images (e.g., PDF generation).
 *
 * @param supabase - Supabase client
 * @param bookId - Book ID to scope the search
 * @param userId - User ID to scope the search
 * @param exportTypes - Export types to filter (e.g., ['section-image', 'character-image'])
 * @returns Map of storagePath → ExportJobLookupRow
 */
export async function buildJobLookupMap(
  supabase: SupabaseClient<Database>,
  bookId: string,
  userId: string,
  exportTypes: string[]
): Promise<Map<string, ExportJobLookupRow>> {
  const { data: jobs, error } = await supabase
    .from('sys_jobs_export')
    .select('id, export_type, metadata')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .eq('status', 'COMPLETED')
    .in('export_type', exportTypes)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error || !jobs) {
    logger.warn('[exportJobLookup] Batch query failed', {
      context: 'buildJobLookupMap',
      metadata: { bookId, userId, error: error?.message },
    });
    return new Map();
  }

  const map = new Map<string, ExportJobLookupRow>();
  for (const job of jobs) {
    const meta = job.metadata as any;
    const path = meta?.image?.storage_path;
    if (path && !map.has(path)) {
      map.set(path, job as ExportJobLookupRow);
    }
  }

  return map;
}

/**
 * Resolve a job to a client-renderable image identifier.
 *
 * Returns the bare GDrive `fileId`. Consumers feed the result into
 * `<GDriveImage src={…}>` (or `mediaRefFromProxyUrl`) — the component
 * resolves it to a blob URL via the shared cache, with zero Railway
 * egress.
 *
 * Returns `null` when the job has no Google-Drive storage reference (e.g.
 * legacy Supabase rows or orphaned jobs).
 */
export function resolveJobImageFileId(
  job: ExportJobLookupRow,
): string | null {
  const ref = getStorageRef(job.metadata);
  if (!ref || ref.provider !== 'google_drive') return null;
  return ref.fileId;
}
