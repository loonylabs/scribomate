/**
 * Storage Proxy Token
 *
 * Signed tokens for server-side rendering (Remotion) to access storage proxy
 * without session cookies. Tokens are HMAC-signed with expiry.
 *
 * Security:
 * - HMAC-SHA256 prevents tampering — can't be forged without the server-role key
 * - Tied to a specific fileId — a leaked token grants access to one file only
 * - Bounded expiry so a leaked token eventually becomes useless
 *
 * Expiry sizing: an MP4 render can take a long time to finish — bundling,
 * 8 parallel render tabs, ffmpeg encoding of minutes-long compositions. The
 * token is minted once when the job starts and referenced for every asset
 * fetch until the render completes. 24h is comfortable headroom for even
 * a long audiobook-video; we rely on the fileId-binding (not the clock)
 * as the primary protection.
 */

import { createHmac } from 'crypto';

const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000;

/**
 * Get the secret for signing tokens.
 * Uses SUPABASE_SERVICE_ROLE_KEY as it's already a secure secret.
 */
function getSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for storage proxy tokens');
  }
  return secret;
}

/**
 * Generate a signed token for a specific fileId.
 * Format: {expiry}.{signature}
 */
export function generateStorageProxyToken(fileId: string): string {
  const expiry = Date.now() + TOKEN_EXPIRY_MS;
  const payload = `${fileId}:${expiry}`;
  const signature = createHmac('sha256', getSecret())
    .update(payload)
    .digest('hex');

  return `${expiry}.${signature}`;
}

/**
 * Verify a storage proxy token.
 * Returns true if valid and not expired.
 */
export function verifyStorageProxyToken(fileId: string, token: string): boolean {
  try {
    const [expiryStr, signature] = token.split('.');
    if (!expiryStr || !signature) return false;

    const expiry = parseInt(expiryStr, 10);
    if (isNaN(expiry)) return false;

    // Check expiry
    if (Date.now() > expiry) return false;

    // Verify signature
    const payload = `${fileId}:${expiry}`;
    const expectedSignature = createHmac('sha256', getSecret())
      .update(payload)
      .digest('hex');

    // Timing-safe comparison
    if (signature.length !== expectedSignature.length) return false;

    let result = 0;
    for (let i = 0; i < signature.length; i++) {
      result |= signature.charCodeAt(i) ^ expectedSignature.charCodeAt(i);
    }

    return result === 0;
  } catch {
    return false;
  }
}
