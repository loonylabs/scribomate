/**
 * Storage Auth Helper
 *
 * Centralizes OAuth token validation and refresh callback creation
 * for export workers. Replaces duplicated ~30-line blocks in each worker
 * with a single `resolveStorageAuth()` call.
 *
 * Usage in export workers:
 * ```typescript
 * const storageAuth = await resolveStorageAuth(supabase, userId, jobId, 'processSectionImageJob');
 * if (storageAuth.aborted) return;
 * // ... use storageAuth.token and storageAuth.refreshCallback
 * ```
 *
 * @since Storage Auth Dedup v1.0
 */

import { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { getValidTokenWithLiveCheck, refreshUserTokens, type OAuthProvider } from '@/lib/services/oauth/oauthTokenStorage.service';
import { markJobError } from '@/lib/services/exports/ExportJobOrchestrator';
import { readStorageConfig, type WritableStorageProvider } from '@/lib/storage/config';
import { logger } from '@/lib/logging';

export interface StorageAuthResult {
  /** Active storage provider (from `readStorageConfig()`) */
  provider: WritableStorageProvider;
  /** Validated OAuth token (null only when `aborted`) */
  token: string | null;
  /** If true, job was marked as AUTH_EXPIRED — worker must return immediately */
  aborted: boolean;
  /**
   * Token refresh callback for upload retries.
   * Passed to generateImage/uploadToStorage as the onTokenRefresh parameter.
   * undefined when aborted.
   */
  refreshCallback?: () => Promise<string | null>;
}

/**
 * Resolve storage authentication for an export worker.
 *
 * Google Drive is the only storage provider: the token is validated via live
 * check and the job is marked as error if it is missing/expired. A removed or
 * unknown `NEXT_PUBLIC_STORAGE_PROVIDER` throws `StorageConfigError` here —
 * there is no longer a "no auth needed" path that runs the paid generation
 * into a backend that cannot store the result.
 *
 * @param supabase - Service-role Supabase client
 * @param userId - User ID for token lookup
 * @param jobId - Export job ID (for error marking + logging)
 * @param logContext - Logging context string (e.g., 'processSectionImageJob')
 * @returns StorageAuthResult — check `aborted` before continuing
 */
export async function resolveStorageAuth(
  supabase: SupabaseClient<Database>,
  userId: string,
  jobId: string,
  logContext: string
): Promise<StorageAuthResult> {
  const { provider } = readStorageConfig();

  // Google Drive: validate token before expensive operations
  const oauthProvider: OAuthProvider = 'google';
  let token = await getValidTokenWithLiveCheck(supabase, userId, oauthProvider);

  if (!token) {
    logger.error('[Storage Auth] No valid OAuth token (live check failed) - aborting job BEFORE AI generation', {
      context: logContext,
      metadata: { jobId, userId, provider: oauthProvider },
    });

    await markJobError(
      supabase,
      jobId,
      'AUTH_EXPIRED: Google Drive access not configured or token revoked. Please reconnect Google in Settings.'
    );

    return { provider, token: null, aborted: true };
  }

  logger.debug('[Storage Auth] OAuth token validated (live check passed)', {
    context: logContext,
    metadata: { jobId, provider: oauthProvider },
  });

  // Build refresh callback for upload retry scenarios
  const refreshCallback = async (): Promise<string | null> => {
    const newToken = await refreshUserTokens(supabase, userId, oauthProvider);
    if (newToken) token = newToken;
    return newToken;
  };

  return { provider, token, aborted: false, refreshCallback };
}
