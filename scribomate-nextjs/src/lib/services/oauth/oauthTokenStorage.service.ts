/**
 * OAuth Token Storage Service
 *
 * Provider-agnostic storage for OAuth access/refresh tokens.
 * Tokens are encrypted and stored in user_profiles.oauth_tokens (JSONB).
 *
 * Supported providers: 'google', 'microsoft', etc.
 *
 * @since GDrive Token Persistence Feature
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '@/lib/supabase/database.types';
import { encryptToken, decryptToken, refreshAccessToken } from '@/lib/storage/token-encryption';
import { logger } from '@/lib/logging';

export type OAuthProvider = 'google' | 'microsoft';

/**
 * Custom error for OAuth token refresh failures.
 * Used to signal to the UI that a user-interactive re-auth is needed.
 */
export class OAuthRefreshError extends Error {
  constructor(
    public provider: OAuthProvider,
    public code: string,
    public originalError: string
  ) {
    super(`OAuth refresh failed for ${provider}: ${code}`);
    this.name = 'OAuthRefreshError';
  }

  /** Is this error recoverable without user interaction? */
  isPermanent(): boolean {
    return this.code === 'invalid_grant' || this.code === '400';
  }
}

/**
 * In-memory cache for live token validation results.
 * Key: "provider:last16CharsOfToken", Value: validUntil timestamp
 * @internal Exported for testing only.
 */
export const tokenValidationCache = new Map<string, number>();
const VALIDATION_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/** Clear validation cache (for testing) */
export function clearTokenValidationCache(): void {
  tokenValidationCache.clear();
}

const GOOGLE_DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

// Separate scope cache — keyed by last 16 chars of token.
// @internal Exported for testing only.
export const scopeCheckCache = new Map<string, { hasScope: boolean; validUntil: number }>();

/**
 * Remove expired entries from both OAuth caches. Pure + `now`-injectable for
 * tests. MEMORY FIX (2026-07): the keys are rotating token suffixes (Google
 * tokens rotate ~hourly), and the TTL (`validUntil`) was only enforced lazily
 * on read — `scopeCheckCache` had no eviction at all — so stale keys of rotated
 * tokens accumulated forever. Returns the number of entries evicted.
 */
export function sweepExpiredOAuthCaches(now: number = Date.now()): number {
  let evicted = 0;
  for (const [key, validUntil] of tokenValidationCache) {
    if (validUntil < now) {
      tokenValidationCache.delete(key);
      evicted++;
    }
  }
  for (const [key, entry] of scopeCheckCache) {
    if (entry.validUntil < now) {
      scopeCheckCache.delete(key);
      evicted++;
    }
  }
  return evicted;
}

// Periodic sweep — `unref()`'d (never keeps the process alive) + guarded against
// duplicate registration under HMR / multi-evaluation.
declare global {
  // eslint-disable-next-line no-var
  var __oauthCacheSweeper: ReturnType<typeof setInterval> | undefined;
}
const OAUTH_CACHE_SWEEP_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
if (typeof setInterval !== 'undefined' && !globalThis.__oauthCacheSweeper) {
  const timer = setInterval(() => {
    sweepExpiredOAuthCaches();
  }, OAUTH_CACHE_SWEEP_INTERVAL_MS);
  timer.unref?.();
  globalThis.__oauthCacheSweeper = timer;
}

/**
 * Check whether a Google access token carries the drive.file scope.
 * Calls tokeninfo once per token per 5 minutes (cached).
 *
 * Returns true on network error (fail-open) to avoid blocking unrelated flows.
 */
export async function hasGoogleDriveScope(accessToken: string): Promise<boolean> {
  const cacheKey = accessToken.slice(-16);
  const cached = scopeCheckCache.get(cacheKey);
  if (cached && Date.now() < cached.validUntil) return cached.hasScope;

  try {
    const response = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!response.ok) {
      // Expired or revoked — treat as scope-missing so callers surface reconnect
      scopeCheckCache.set(cacheKey, { hasScope: false, validUntil: Date.now() + VALIDATION_CACHE_TTL_MS });
      return false;
    }
    const data = await response.json();
    const scopes = (data.scope ?? '').split(' ');
    const hasScope = scopes.includes(GOOGLE_DRIVE_FILE_SCOPE);
    scopeCheckCache.set(cacheKey, { hasScope, validUntil: Date.now() + VALIDATION_CACHE_TTL_MS });
    return hasScope;
  } catch {
    // Network error — fail-open, don't block operations
    return true;
  }
}

interface ProviderTokens {
  access_token_encrypted: string;
  refresh_token_encrypted: string;
  expires_at: string; // ISO8601
}

interface DecryptedTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

/**
 * Save OAuth tokens for a user and provider
 *
 * @param supabase - Supabase client (service role or user client)
 * @param userId - User ID
 * @param provider - OAuth provider ('google', 'microsoft', etc.)
 * @param accessToken - OAuth access token (will be encrypted)
 * @param refreshToken - OAuth refresh token (will be encrypted)
 * @param expiresAt - Token expiry date (optional, defaults to 1h from now)
 */
export async function saveUserTokens(
  supabase: SupabaseClient<Database>,
  userId: string,
  provider: OAuthProvider,
  accessToken: string,
  refreshToken: string,
  expiresAt?: Date
): Promise<void> {
  try {
    // Encrypt tokens
    const accessTokenEncrypted = await encryptToken(accessToken);
    const refreshTokenEncrypted = await encryptToken(refreshToken);

    // Default expiry: 1 hour from now
    const expiry = expiresAt || new Date(Date.now() + 3600 * 1000);

    // Build provider tokens object
    const providerTokens: ProviderTokens = {
      access_token_encrypted: accessTokenEncrypted,
      refresh_token_encrypted: refreshTokenEncrypted,
      expires_at: expiry.toISOString(),
    };

    // Get existing oauth_tokens
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('oauth_tokens')
      .eq('id', userId)
      .single();

    // Merge with existing tokens (preserve other providers)
    const existingTokens = (profile?.oauth_tokens as unknown as Record<string, ProviderTokens>) || {};
    const updatedTokens = {
      ...existingTokens,
      [provider]: providerTokens,
    };

    // Update user_profiles
    const { error } = await supabase
      .from('user_profiles')
      .update({
        oauth_tokens: updatedTokens as any,
        oauth_tokens_updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      throw new Error(`Failed to save tokens: ${error.message}`);
    }

    logger.info('[OAuthTokenStorage] Tokens saved', {
      context: 'saveUserTokens',
      metadata: { userId, provider },
    });
  } catch (error) {
    logger.error('[OAuthTokenStorage] Save failed', {
      context: 'saveUserTokens',
      metadata: { userId, provider },
      error: String(error),
    });
    throw error;
  }
}

/**
 * Get OAuth tokens for a user and provider
 *
 * @param supabase - Supabase client
 * @param userId - User ID
 * @param provider - OAuth provider
 * @returns Decrypted tokens or null if not found
 */
export async function getUserTokens(
  supabase: SupabaseClient<Database>,
  userId: string,
  provider: OAuthProvider
): Promise<DecryptedTokens | null> {
  try {
    // Get oauth_tokens from user_profiles
    const { data: profile, error } = await supabase
      .from('user_profiles')
      .select('oauth_tokens')
      .eq('id', userId)
      .single();

    if (error || !profile) {
      logger.debug('[OAuthTokenStorage] No profile found', {
        context: 'getUserTokens',
        metadata: { userId, provider },
      });
      return null;
    }

    const oauthTokens = profile.oauth_tokens as Record<string, ProviderTokens> | null;

    if (!oauthTokens || !oauthTokens[provider]) {
      logger.debug('[OAuthTokenStorage] No tokens for provider', {
        context: 'getUserTokens',
        metadata: { userId, provider },
      });
      return null;
    }

    const providerTokens = oauthTokens[provider];

    // Decrypt tokens
    const accessToken = await decryptToken(providerTokens.access_token_encrypted);
    const refreshToken = await decryptToken(providerTokens.refresh_token_encrypted);

    return {
      accessToken,
      refreshToken,
      expiresAt: new Date(providerTokens.expires_at),
    };
  } catch (error) {
    logger.error('[OAuthTokenStorage] Get tokens failed', {
      context: 'getUserTokens',
      metadata: { userId, provider },
      error: String(error),
    });
    return null;
  }
}

/**
 * Refresh OAuth tokens for a user and provider
 *
 * Calls Google/Microsoft OAuth refresh endpoint, gets new access token,
 * and saves updated tokens to database.
 *
 * @param supabase - Supabase client
 * @param userId - User ID
 * @param provider - OAuth provider
 * @returns New access token or null if refresh failed
 */
export async function refreshUserTokens(
  supabase: SupabaseClient<Database>,
  userId: string,
  provider: OAuthProvider
): Promise<string | null> {
  try {
    // Get existing tokens
    const tokens = await getUserTokens(supabase, userId, provider);

    if (!tokens) {
      logger.warn('[OAuthTokenStorage] No tokens to refresh', {
        context: 'refreshUserTokens',
        metadata: { userId, provider },
      });
      return null;
    }

    // Refresh access token using refresh token
    const newAccessToken = await refreshAccessToken(tokens.refreshToken);

    // Save new access token (keep same refresh token)
    await saveUserTokens(
      supabase,
      userId,
      provider,
      newAccessToken,
      tokens.refreshToken,
      new Date(Date.now() + 3600 * 1000) // 1h expiry
    );

    logger.info('[OAuthTokenStorage] Tokens refreshed', {
      context: 'refreshUserTokens',
      metadata: { userId, provider },
    });

    return newAccessToken;
  } catch (error: any) {
    const errorCode = error?.code || 'unknown';
    
    logger.error('[OAuthTokenStorage] Refresh failed', {
      context: 'refreshUserTokens',
      metadata: { userId, provider, errorCode },
      error: String(error),
    });

    // Re-throw as OAuthRefreshError if it's a known OAuth failure
    if (errorCode === 'invalid_grant' || error?.status === 400 || error?.status === 401) {
      throw new OAuthRefreshError(provider, errorCode, String(error));
    }

    return null;
  }
}

/**
 * Get valid OAuth token (with automatic refresh if expired)
 *
 * Convenience method that checks expiry and refreshes if needed.
 *
 * @param supabase - Supabase client
 * @param userId - User ID
 * @param provider - OAuth provider
 * @returns Valid access token or null
 */
export async function getValidToken(
  supabase: SupabaseClient<Database>,
  userId: string,
  provider: OAuthProvider
): Promise<string | null> {
  try {
    const tokens = await getUserTokens(supabase, userId, provider);

    if (!tokens) {
      return null;
    }

    // Check if token expires in < 5 minutes (refresh proactively)
    const now = Date.now();
    const expiresIn = tokens.expiresAt.getTime() - now;
    const REFRESH_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

    if (expiresIn < REFRESH_THRESHOLD_MS) {
      logger.debug('[OAuthTokenStorage] Token expires soon, refreshing', {
        context: 'getValidToken',
        metadata: { userId, provider, expiresIn },
      });

      return await refreshUserTokens(supabase, userId, provider);
    }

    return tokens.accessToken;
  } catch (error) {
    logger.error('[OAuthTokenStorage] Get valid token failed', {
      context: 'getValidToken',
      metadata: { userId, provider },
      error: String(error),
    });
    return null;
  }
}

/**
 * Validate OAuth token against provider API (live check)
 *
 * Uses Google's tokeninfo endpoint to verify the token is actually valid,
 * not just checking the stored expires_at timestamp. Results are cached
 * for 5 minutes to avoid excessive API calls.
 *
 * @param accessToken - OAuth access token to validate
 * @param provider - OAuth provider
 * @returns true if token is valid, false if revoked/expired
 */
export async function validateTokenLive(
  accessToken: string,
  provider: OAuthProvider
): Promise<boolean> {
  const cacheKey = `${provider}:${accessToken.slice(-16)}`;
  const cachedValidUntil = tokenValidationCache.get(cacheKey);

  if (cachedValidUntil && Date.now() < cachedValidUntil) {
    return true;
  }

  try {
    if (provider === 'google') {
      const response = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
      );

      if (!response.ok) {
        tokenValidationCache.delete(cacheKey);
        logger.debug('[OAuthTokenStorage] Live validation failed', {
          context: 'validateTokenLive',
          metadata: { provider, status: response.status },
        });
        return false;
      }
    }

    // Cache successful validation
    tokenValidationCache.set(cacheKey, Date.now() + VALIDATION_CACHE_TTL_MS);
    return true;
  } catch (error) {
    // Network error - don't block operations, assume valid
    logger.warn('[OAuthTokenStorage] Live validation network error', {
      context: 'validateTokenLive',
      metadata: { provider },
      error: String(error),
    });
    return true;
  }
}

/**
 * Get valid OAuth token with live API validation
 *
 * Enhanced version of getValidToken() that additionally validates the token
 * against the provider's API. This catches tokens that have been revoked by
 * Google before our stored expires_at timestamp.
 *
 * Flow:
 * 1. Get token (with expiry-based refresh if < 5 min remaining)
 * 2. Validate against provider API (cached for 5 min)
 * 3. If invalid → force refresh → validate again
 * 4. If still invalid → return null
 *
 * Use this for expensive operations (image generation) where wasting credits
 * on a revoked token must be avoided.
 *
 * @param supabase - Supabase client
 * @param userId - User ID
 * @param provider - OAuth provider
 * @returns Valid access token or null
 */
export async function getValidTokenWithLiveCheck(
  supabase: SupabaseClient<Database>,
  userId: string,
  provider: OAuthProvider
): Promise<string | null> {
  try {
    // Step 1: Get token (with expiry-based refresh)
    let token = await getValidToken(supabase, userId, provider);
    if (!token) return null;

    // Step 2: Scope check — a refresh cannot add missing scopes, so bail immediately
    if (provider === 'google') {
      const hasDriveScope = await hasGoogleDriveScope(token);
      if (!hasDriveScope) {
        logger.warn('[OAuthTokenStorage] Token missing drive.file scope — reconnect required', {
          context: 'getValidTokenWithLiveCheck',
          metadata: { userId, provider },
        });
        return null;
      }
    }

    // Step 3: Validate against provider API (cached)
    const isValid = await validateTokenLive(token, provider);
    if (isValid) return token;

    // Step 4: Token is invalid (revoked by Google) - force refresh
    logger.info('[OAuthTokenStorage] Live validation failed, forcing token refresh', {
      context: 'getValidTokenWithLiveCheck',
      metadata: { userId, provider },
    });

    token = await refreshUserTokens(supabase, userId, provider);
    if (!token) return null;

    // Step 5: Validate refreshed token
    const isRefreshedValid = await validateTokenLive(token, provider);
    if (!isRefreshedValid) {
      logger.error('[OAuthTokenStorage] Refreshed token also failed live validation', {
        context: 'getValidTokenWithLiveCheck',
        metadata: { userId, provider },
      });
      return null;
    }

    return token;
  } catch (error) {
    logger.error('[OAuthTokenStorage] Get valid token with live check failed', {
      context: 'getValidTokenWithLiveCheck',
      metadata: { userId, provider },
      error: String(error),
    });
    return null;
  }
}

/**
 * Clear OAuth tokens for a user and provider (e.g., on logout)
 *
 * @param supabase - Supabase client
 * @param userId - User ID
 * @param provider - OAuth provider (optional, if not provided clears all providers)
 */
export async function clearUserTokens(
  supabase: SupabaseClient<Database>,
  userId: string,
  provider?: OAuthProvider
): Promise<void> {
  try {
    if (provider) {
      // Clear specific provider
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('oauth_tokens')
        .eq('id', userId)
        .single();

      const existingTokens = (profile?.oauth_tokens as unknown as Record<string, ProviderTokens>) || {};
      delete existingTokens[provider];

      await supabase
        .from('user_profiles')
        .update({
          oauth_tokens: existingTokens as any,
          oauth_tokens_updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      logger.info('[OAuthTokenStorage] Provider tokens cleared', {
        context: 'clearUserTokens',
        metadata: { userId, provider },
      });
    } else {
      // Clear all providers
      await supabase
        .from('user_profiles')
        .update({
          oauth_tokens: {} as any,
          oauth_tokens_updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      logger.info('[OAuthTokenStorage] All tokens cleared', {
        context: 'clearUserTokens',
        metadata: { userId },
      });
    }
  } catch (error) {
    logger.error('[OAuthTokenStorage] Clear tokens failed', {
      context: 'clearUserTokens',
      metadata: { userId, provider },
      error: String(error),
    });
    throw error;
  }
}

/**
 * Revoke Google OAuth token on account deletion
 *
 * Calls Google's token revocation endpoint to invalidate the refresh token.
 * Failure is non-blocking — account deletion proceeds regardless.
 *
 * @param supabase - Supabase client (service role recommended)
 * @param userId - User ID
 * @returns true if revoked (or no token to revoke), false on error
 */
export async function revokeGoogleToken(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<boolean> {
  try {
    const tokens = await getUserTokens(supabase, userId, 'google');
    if (!tokens?.refreshToken) {
      logger.info('[OAuthTokenStorage] No Google token to revoke', {
        context: 'revokeGoogleToken',
        metadata: { userId },
      });
      return true;
    }

    const response = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `token=${tokens.refreshToken}`,
    });

    if (response.ok || response.status === 400) {
      // 400 = token already invalid/revoked — that's fine
      logger.info('[OAuthTokenStorage] Google token revoked', {
        context: 'revokeGoogleToken',
        metadata: { userId, status: response.status },
      });
      return true;
    }

    logger.warn('[OAuthTokenStorage] Google token revocation unexpected status', {
      context: 'revokeGoogleToken',
      metadata: { userId, status: response.status },
    });
    return false;
  } catch (error) {
    logger.error('[OAuthTokenStorage] Google token revocation failed', {
      context: 'revokeGoogleToken',
      metadata: { userId },
      error: String(error),
    });
    return false; // Don't block account deletion
  }
}
