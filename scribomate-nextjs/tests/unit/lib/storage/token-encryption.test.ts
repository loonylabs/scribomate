// tests/unit/lib/storage/token-encryption.test.ts

import { describe, it, expect, beforeAll } from 'vitest';
import { encryptToken, decryptToken } from '@/lib/storage/token-encryption';

describe('Token Encryption', () => {
  beforeAll(() => {
    // Set test encryption key
    process.env.STORAGE_TOKEN_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  describe('encrypt → decrypt roundtrip', () => {
    it('should encrypt and decrypt token correctly', async () => {
      const originalToken = 'ya29.a0AfH6SMBx_test_token_12345';

      const encrypted = await encryptToken(originalToken);
      expect(encrypted).toContain(':'); // Format: iv:authTag:data

      const decrypted = await decryptToken(encrypted);
      expect(decrypted).toBe(originalToken);
    });

    it('should produce different ciphertexts for same input', async () => {
      const token = 'test-token';

      const encrypted1 = await encryptToken(token);
      const encrypted2 = await encryptToken(token);

      expect(encrypted1).not.toBe(encrypted2); // Different IVs
    });

    it('should handle long tokens', async () => {
      const longToken = 'a'.repeat(1000);

      const encrypted = await encryptToken(longToken);
      const decrypted = await decryptToken(encrypted);

      expect(decrypted).toBe(longToken);
    });
  });

  describe('error handling', () => {
    it('should throw on invalid encrypted format', async () => {
      await expect(decryptToken('invalid-format')).rejects.toThrow();
    });

    it('should throw on tampered ciphertext', async () => {
      const originalToken = 'test-token';
      const encrypted = await encryptToken(originalToken);

      // Tamper with encrypted data
      const parts = encrypted.split(':');
      const tamperedEncrypted = `${parts[0]}:${parts[1]}:0000${parts[2]}`;

      await expect(decryptToken(tamperedEncrypted)).rejects.toThrow();
    });

    it('should throw if encryption key is missing', async () => {
      const originalKey = process.env.STORAGE_TOKEN_ENCRYPTION_KEY;
      delete process.env.STORAGE_TOKEN_ENCRYPTION_KEY;

      await expect(encryptToken('test')).rejects.toThrow();

      // Restore key
      process.env.STORAGE_TOKEN_ENCRYPTION_KEY = originalKey;
    });

    it('should throw if encryption key has wrong length', async () => {
      const originalKey = process.env.STORAGE_TOKEN_ENCRYPTION_KEY;
      process.env.STORAGE_TOKEN_ENCRYPTION_KEY = '0123456789abcdef'; // Too short (16 bytes)

      await expect(encryptToken('test')).rejects.toThrow();

      // Restore key
      process.env.STORAGE_TOKEN_ENCRYPTION_KEY = originalKey;
    });
  });
});
