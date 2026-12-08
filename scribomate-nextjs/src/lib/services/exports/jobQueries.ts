/**
 * Shared helpers for querying sys_jobs_export rows.
 * Extracted from delete-image route to be reused across routes (preview, delete).
 */

import type { getAdminClient } from '@/lib/supabase/admin';

/**
 * Find the most recent non-deleted sys_jobs_export row whose metadata.image.storage_path
 * matches the given path. Returns { id, metadata } or null.
 */
export async function findJobByStoragePath(
  adminClient: ReturnType<typeof getAdminClient>,
  userId: string,
  bookId: string,
  storagePath: string,
  exportTypes: string[]
): Promise<{ id: string; metadata: Record<string, unknown> | null } | null> {
  // Note: file_url-based filtering was replaced — soft-delete is now signalled
  // via metadata.deleted exclusively. The JS-side filter below double-checks
  // metadata.deleted; the DB-side filter could push that down, but doing it in
  // JS keeps the SQL simple and predicate-pushdown isn't a hot path here.
  const { data: jobs, error } = await adminClient
    .from('sys_jobs_export')
    .select('id, metadata')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .in('export_type', exportTypes)
    .eq('status', 'COMPLETED');

  if (error || !jobs) return null;

  const found = jobs.find((job) => {
    const meta = job.metadata as { image?: { storage_path?: string }; deleted?: boolean } | null;
    return meta?.image?.storage_path === storagePath && !meta?.deleted;
  });

  return (found as { id: string; metadata: Record<string, unknown> | null } | undefined) ?? null;
}
