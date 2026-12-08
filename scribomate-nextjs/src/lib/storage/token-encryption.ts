// src/lib/storage/token-encryption.ts

import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { logger } from '@/lib/logging';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

/**
 * Get encryption key from environment
 * @throws Error if key is missing or invalid length
 */
function getEncryptionKey(): Buffer {
  const key = process.env.STORAGE_TOKEN_ENCRYPTION_KEY;

  if (!key) {
    throw new Error('STORAGE_TOKEN_ENCRYPTION_KEY not set in environment');
  }

  const keyBuffer = Buffer.from(key, 'hex');

  if (keyBuffer.length !== 32) {
    throw new Error('STORAGE_TOKEN_ENCRYPTION_KEY must be 32 bytes (64 hex chars)');
  }

  return keyBuffer;
}

/**
 * Encrypt a token using AES-256-GCM
 *
 * Format: {iv}:{authTag}:{encryptedData} (all hex-encoded)
 *
 * @param token - Plain text token
 * @returns Encrypted token string
 * @throws Error if encryption fails
 */
export async function encryptToken(token: string): Promise<string> {
  try {
    const key = getEncryptionKey();
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(token, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    const result = `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;

    logger.debug('[TokenEncryption] Token encrypted', {
      context: 'TokenEncryption',
      metadata: { tokenLength: token.length, encryptedLength: result.length },
    });

    return result;
  } catch (error) {
    logger.error('[TokenEncryption] Encryption failed', {
      context: 'TokenEncryption',
      error: String(error),
    });
    throw new Error('Token encryption failed');
  }
}

/**
 * Decrypt a token using AES-256-GCM
 *
 * @param encryptedToken - Encrypted token string (format: {iv}:{authTag}:{data})
 * @returns Plain text token
 * @throws Error if decryption fails or format is invalid
 */
export async function decryptToken(encryptedToken: string): Promise<string> {
  try {
    const parts = encryptedToken.split(':');

    if (parts.length !== 3) {
      throw new Error('Invalid encrypted token format');
    }

    const [ivHex, authTagHex, encryptedData] = parts;

    const key = getEncryptionKey();
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    logger.debug('[TokenEncryption] Token decrypted', {
      context: 'TokenEncryption',
      metadata: { decryptedLength: decrypted.length },
    });

    return decrypted;
  } catch (error) {
    logger.error('[TokenEncryption] Decryption failed', {
      context: 'TokenEncryption',
      error: String(error),
    });
    throw new Error('Token decryption failed');
  }
}

/**
 * Refresh Google OAuth access token using refresh token
 *
 * @param refreshToken - Google refresh token
 * @returns New access token
 * @throws Error if refresh fails
 */
export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const { google } = await import('googleapis');

  try {
    // Create OAuth2 client with refresh token
    const oauth2Client = new google.auth.OAuth2(
      process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_CLIENT_ID,
      process.env.SUPABASE_GOOGLE_CLIENT_SECRET
    );

    oauth2Client.setCredentials({
      refresh_token: refreshToken,
    });

    // Refresh access token
    const { credentials } = await oauth2Client.refreshAccessToken();

    if (!credentials.access_token) {
      throw new Error('No access token in refresh response');
    }

    logger.info('[TokenEncryption] Access token refreshed', {
      context: 'TokenEncryption',
      metadata: { expiresIn: credentials.expiry_date },
    });

    return credentials.access_token;
  } catch (error) {
    const err = error as any;
    const errorCode = err?.response?.data?.error || err?.code || 'unknown';
    const errorMessage = err?.response?.data?.error_description || err?.message || 'Failed to refresh access token';

    logger.error('[TokenEncryption] Token refresh failed', {
      context: 'TokenEncryption',
      error: String(err),
      errorCode,
      errorMessage,
      responseData: err?.response?.data,
      responseStatus: err?.response?.status,
    });

    // Throw a descriptive error that can be parsed by the service
    const refreshError = new Error(errorMessage) as any;
    refreshError.code = errorCode;
    refreshError.status = err?.response?.status;
    throw refreshError;
  }
}
