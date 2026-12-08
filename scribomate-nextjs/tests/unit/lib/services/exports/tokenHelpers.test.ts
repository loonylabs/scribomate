// tests/unit/lib/services/exports/tokenHelpers.test.ts

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateAndRefreshToken, isTokenExpired, getAuthTokenFromMetadata } from '@/lib/services/exports/tokenHelpers';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import * as tokenEncryption from '@/lib/storage/token-encryption';

// Mock dependencies
vi.mock('@/lib/storage/token-encryption', () => ({
  decryptToken: vi.fn(),
  refreshAccessToken: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

function createMockStorage(encryptedToken: string, encryptedRefreshToken: string) {
  return {
    provider: 'google_drive' as const,
    id: 'mock-file-id',
    mimeType: 'audio/mpeg',
    uploadedAt: new Date().toISOString(),
    _encryptedToken: encryptedToken,
    _encryptedRefreshToken: encryptedRefreshToken,
  };
}

describe('tokenHelpers', () => {
  // Helper to create a simple JWT payload with custom expiry
  function createMockJWT(expiresInSeconds: number): string {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + expiresInSeconds;

    // Simple base64-encoded JWT (header.payload.signature)
    // We only need the payload to be decodable for testing
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: 'test-user', exp, iat: now }));
    const signature = 'mock-signature';

    return `${header}.${payload}.${signature}`;
  }

  function createMockJWTWithoutExp(): string {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: 'test-user' })); // No exp claim
    const signature = 'mock-signature';

    return `${header}.${payload}.${signature}`;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('isTokenExpired', () => {
    it('should return false for valid token with > 60s until expiry', () => {
      const token = createMockJWT(120); // Expires in 2 minutes
      expect(isTokenExpired(token)).toBe(false);
    });

    it('should return true for token expiring in < 60s', () => {
      const token = createMockJWT(30); // Expires in 30 seconds
      expect(isTokenExpired(token)).toBe(true);
    });

    it('should return true for expired token', () => {
      const token = createMockJWT(-10); // Expired 10 seconds ago
      expect(isTokenExpired(token)).toBe(true);
    });

    it('should use custom threshold', () => {
      const token = createMockJWT(250); // Expires in 250 seconds
      expect(isTokenExpired(token, 300)).toBe(true); // < 300s threshold
      expect(isTokenExpired(token, 200)).toBe(false); // > 200s threshold
    });

    it('should return true for invalid token', () => {
      expect(isTokenExpired('invalid-jwt')).toBe(true);
    });

    it('should return false for token without expiry claim', () => {
      const token = createMockJWTWithoutExp();
      expect(isTokenExpired(token)).toBe(false);
    });
  });

  describe('validateAndRefreshToken', () => {
    it('should return valid token if not expiring soon', async () => {
      const validToken = createMockJWT(600); // Expires in 10 minutes
      const encryptedToken = 'encrypted-access-token';
      const encryptedRefreshToken = 'encrypted-refresh-token';

      const metadata: ExportJobMetadata = {
        storage: createMockStorage(encryptedToken, encryptedRefreshToken),
      };

      vi.mocked(tokenEncryption.decryptToken).mockResolvedValue(validToken);

      const result = await validateAndRefreshToken(metadata);

      expect(result).toBe(validToken);
      expect(tokenEncryption.decryptToken).toHaveBeenCalledWith(encryptedToken);
      expect(tokenEncryption.refreshAccessToken).not.toHaveBeenCalled();
    });

    it('should refresh token if expiring in < 5 minutes', async () => {
      const expiringToken = createMockJWT(200); // Expires in 3m20s
      const newToken = createMockJWT(3600); // New token valid for 1h
      const encryptedToken = 'encrypted-access-token';
      const encryptedRefreshToken = 'encrypted-refresh-token';

      const metadata: ExportJobMetadata = {
        storage: createMockStorage(encryptedToken, encryptedRefreshToken),
      };

      vi.mocked(tokenEncryption.decryptToken)
        .mockResolvedValueOnce(expiringToken) // First call: access token
        .mockResolvedValueOnce('decrypted-refresh-token'); // Second call: refresh token

      vi.mocked(tokenEncryption.refreshAccessToken).mockResolvedValue(newToken);

      const result = await validateAndRefreshToken(metadata);

      expect(result).toBe(newToken);
      expect(tokenEncryption.decryptToken).toHaveBeenCalledTimes(2);
      expect(tokenEncryption.refreshAccessToken).toHaveBeenCalledWith('decrypted-refresh-token');
    });

    it('should return null if no tokens in metadata', async () => {
      const metadata: ExportJobMetadata = {};

      const result = await validateAndRefreshToken(metadata);

      expect(result).toBeNull();
      expect(tokenEncryption.decryptToken).not.toHaveBeenCalled();
    });

    it('should return null if decryption fails', async () => {
      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken).mockRejectedValue(
        new Error('Decryption failed')
      );

      const result = await validateAndRefreshToken(metadata);

      expect(result).toBeNull();
    });

    it('should return null if refresh fails', async () => {
      const expiringToken = createMockJWT(100); // Expires soon
      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken)
        .mockResolvedValueOnce(expiringToken)
        .mockResolvedValueOnce('decrypted-refresh-token');

      vi.mocked(tokenEncryption.refreshAccessToken).mockRejectedValue(
        new Error('Refresh failed')
      );

      const result = await validateAndRefreshToken(metadata);

      expect(result).toBeNull();
    });

    it('should refresh when access token is opaque (decode failure)', async () => {
      const opaqueToken = 'opaque-token';
      const newToken = createMockJWT(3600);

      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken)
        .mockResolvedValueOnce(opaqueToken)
        .mockResolvedValueOnce('decrypted-refresh-token');

      vi.mocked(tokenEncryption.refreshAccessToken).mockResolvedValue(newToken);

      const result = await validateAndRefreshToken(metadata);

      expect(result).toBe(newToken);
      expect(tokenEncryption.refreshAccessToken).toHaveBeenCalledWith('decrypted-refresh-token');
    });

    it('should handle token without expiry claim', async () => {
      const tokenWithoutExp = createMockJWTWithoutExp();

      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken).mockResolvedValue(tokenWithoutExp);

      const result = await validateAndRefreshToken(metadata);

      // Should return token as-is (no expiry → assume valid)
      expect(result).toBe(tokenWithoutExp);
      expect(tokenEncryption.refreshAccessToken).not.toHaveBeenCalled();
    });
  });

  describe('getAuthTokenFromMetadata', () => {
    it('should return decrypted token when not expired', async () => {
      const validToken = createMockJWT(600);
      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken).mockResolvedValue(validToken);

      const result = await getAuthTokenFromMetadata(metadata);

      expect(result).toBe(validToken);
      expect(tokenEncryption.refreshAccessToken).not.toHaveBeenCalled();
    });

    it('should refresh and return new token when expired', async () => {
      const expiredToken = createMockJWT(-10);
      const refreshedToken = createMockJWT(3600);

      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken)
        .mockResolvedValueOnce(expiredToken)
        .mockResolvedValueOnce('decrypted-refresh-token');

      vi.mocked(tokenEncryption.refreshAccessToken).mockResolvedValue(refreshedToken);

      const result = await getAuthTokenFromMetadata(metadata);

      expect(result).toBe(refreshedToken);
      expect(tokenEncryption.refreshAccessToken).toHaveBeenCalledWith('decrypted-refresh-token');
    });

    it('should throw when refresh fails after decryption error', async () => {
      const metadata: ExportJobMetadata = {
        storage: createMockStorage('encrypted-token', 'encrypted-refresh'),
      };

      vi.mocked(tokenEncryption.decryptToken).mockRejectedValueOnce(
        new Error('Decryption failed')
      );

      vi.mocked(tokenEncryption.refreshAccessToken).mockRejectedValue(
        new Error('Refresh failed')
      );

      await expect(getAuthTokenFromMetadata(metadata)).rejects.toThrow(
        'Failed to get valid auth token from metadata'
      );
    });
  });
});
