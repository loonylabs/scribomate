// src/lib/services/exports/tokenHelpers.ts

import { decryptToken, refreshAccessToken } from '@/lib/storage/token-encryption';
import { getStorageTokens } from './storageMetadataHelpers';
import type { ExportJobMetadata } from './exportJobMetadata.types';
import { logger } from '@/lib/logging';
import { decodeJwt } from 'jose';

/**
 * Check if a token is expired or expires soon (Phase 2 validation)
 *
 * Used as a sanity check before storage upload operations.
 * Does NOT refresh - just validates.
 *
 * @param token - Access token to check
 * @param thresholdSeconds - Consider expired if expires within this many seconds (default: 60)
 * @returns true if token is expired or expires soon
 */
export function isTokenExpired(token: string, thresholdSeconds = 60): boolean {
  try {
    const decoded = decodeJwt(token);

    if (!decoded.exp) {
      logger.warn('[TokenHelper] Token has no expiry claim', {
        context: 'isTokenExpired',
      });
      return false; // No expiry → assume valid
    }

    const expiresAt = decoded.exp; // Unix timestamp (seconds)
    const now = Math.floor(Date.now() / 1000);
    const timeUntilExpiry = expiresAt - now;

    return timeUntilExpiry < thresholdSeconds;
  } catch (error) {
    logger.error('[TokenHelper] Failed to decode token', {
      context: 'isTokenExpired',
      error: String(error),
    });
    return true; // Assume expired on decode error
  }
}

/**
 * Validate token expiry and refresh if needed (proactive, 2-phase security)
 *
 * Phase 1: Called BEFORE expensive AI operations (prevents wasted costs)
 * Phase 2: Called BEFORE storage upload (prevents data loss)
 *
 * @param metadata - Export job metadata with encrypted tokens
 * @returns Fresh access token or null if refresh fails
 */
export async function validateAndRefreshToken(
  metadata: ExportJobMetadata | null | undefined
): Promise<string | null> {
  const tokens = getStorageTokens(metadata);

  if (!tokens) {
    logger.debug('[TokenHelper] No tokens in metadata', {
      context: 'validateAndRefreshToken',
    });
    return null;
  }

  try {
    // Decrypt access token
    const accessToken = await decryptToken(tokens.token);

    // Decode JWT to check expiry (Google OAuth tokens can be opaque)
    let decoded: ReturnType<typeof decodeJwt> | null = null;
    try {
      decoded = decodeJwt(accessToken);
    } catch (decodeError) {
      logger.warn('[TokenHelper] Token decode failed, attempting refresh', {
        context: 'validateAndRefreshToken',
        error: String(decodeError),
      });
    }

    if (!decoded) {
      const refreshToken = await decryptToken(tokens.refreshToken);
      const newAccessToken = await refreshAccessToken(refreshToken);

      logger.info('[TokenHelper] Token refreshed successfully after decode failure', {
        context: 'validateAndRefreshToken',
      });

      return newAccessToken;
    }

    if (!decoded.exp) {
      logger.warn('[TokenHelper] Token has no expiry claim', {
        context: 'validateAndRefreshToken',
      });
      // No expiry ? assume valid
      return accessToken;
    }

    const expiresAt = decoded.exp; // Unix timestamp (seconds)
    const now = Math.floor(Date.now() / 1000); // Current time in seconds
    const timeUntilExpiry = expiresAt - now;

    // Refresh if token expires in < 5 minutes (300 seconds)
    const REFRESH_THRESHOLD_SECONDS = 300;

    if (timeUntilExpiry < REFRESH_THRESHOLD_SECONDS) {
      logger.info('[TokenHelper] Token expires soon, refreshing proactively', {
        context: 'validateAndRefreshToken',
        metadata: {
          expiresIn: timeUntilExpiry,
          threshold: REFRESH_THRESHOLD_SECONDS,
        },
      });

      // Decrypt refresh token and get new access token
      const refreshToken = await decryptToken(tokens.refreshToken);
      const newAccessToken = await refreshAccessToken(refreshToken);

      logger.info('[TokenHelper] Token refreshed successfully', {
        context: 'validateAndRefreshToken',
      });

      return newAccessToken;
    }

    logger.debug('[TokenHelper] Token is valid', {
      context: 'validateAndRefreshToken',
      metadata: { expiresIn: timeUntilExpiry },
    });

    return accessToken;
  } catch (error) {
    logger.error('[TokenHelper] Token validation/refresh failed', {
      context: 'validateAndRefreshToken',
      error: String(error),
    });

    return null; // Caller should handle AUTH_EXPIRED
  }
}

/**
 * Get auth token from export job metadata
 *
 * Decrypts token and refreshes if expired.
 *
 * @deprecated Use validateAndRefreshToken() for proactive token validation
 * @param metadata - Export job metadata
 * @returns Decrypted access token or null
 * @throws Error if token decryption/refresh fails
 */
export async function getAuthTokenFromMetadata(
  metadata: ExportJobMetadata | null | undefined
): Promise<string | null> {
  const tokens = getStorageTokens(metadata);

  if (!tokens) {
    logger.debug('[TokenHelper] No tokens in metadata', {
      context: 'TokenHelper',
    });
    return null;
  }

  try {
    // Decrypt access token
    const accessToken = await decryptToken(tokens.token);

    // Refresh token if expired or expiring soon
    if (isTokenExpired(accessToken, 300)) {
      logger.info('[TokenHelper] Token expired or expiring, refreshing', {
        context: 'TokenHelper',
      });

      const refreshToken = await decryptToken(tokens.refreshToken);
      const newAccessToken = await refreshAccessToken(refreshToken);

      logger.info('[TokenHelper] Token refreshed successfully', {
        context: 'TokenHelper',
      });

      return newAccessToken;
    }

    logger.debug('[TokenHelper] Token decrypted successfully', {
      context: 'TokenHelper',
    });

    return accessToken;
  } catch (error) {
    logger.error('[TokenHelper] Token decryption failed', {
      context: 'TokenHelper',
      error: String(error),
    });

    // Try to refresh token
    try {
      const refreshToken = await decryptToken(tokens.refreshToken);
      const newAccessToken = await refreshAccessToken(refreshToken);

      logger.info('[TokenHelper] Token refreshed successfully', {
        context: 'TokenHelper',
      });

      return newAccessToken;
    } catch (refreshError) {
      logger.error('[TokenHelper] Token refresh failed', {
        context: 'TokenHelper',
        error: String(refreshError),
      });

      throw new Error('Failed to get valid auth token from metadata');
    }
  }
}
