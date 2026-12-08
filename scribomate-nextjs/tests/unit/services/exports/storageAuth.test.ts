/**
 * Storage Auth Helper - Unit Tests
 *
 * Tests for resolveStorageAuth() which centralizes OAuth token validation
 * and refresh callback creation for export workers.
 *
 * @since Storage Auth Dedup v1.0
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock dependencies BEFORE importing the module under test
vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidTokenWithLiveCheck: vi.fn(),
  refreshUserTokens: vi.fn(),
}));

vi.mock('@/lib/services/exports/ExportJobOrchestrator', () => ({
  markJobError: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    error: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

import { resolveStorageAuth } from '@/lib/services/exports/storageAuth';
import { getValidTokenWithLiveCheck, refreshUserTokens } from '@/lib/services/oauth/oauthTokenStorage.service';
import { markJobError } from '@/lib/services/exports/ExportJobOrchestrator';
import { StorageConfigError } from '@/lib/storage/config';

// Minimal Supabase mock
const mockSupabase = {} as any;
const TEST_USER_ID = 'user-123';
const TEST_JOB_ID = 'job-456';
const LOG_CONTEXT = 'testWorker';

describe('resolveStorageAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('removed Supabase provider', () => {
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', 'supabase');
    });

    it('throws a config error instead of skipping auth (the old silent path)', async () => {
      await expect(
        resolveStorageAuth(mockSupabase, TEST_USER_ID, TEST_JOB_ID, LOG_CONTEXT),
      ).rejects.toThrow(StorageConfigError);
      expect(getValidTokenWithLiveCheck).not.toHaveBeenCalled();
    });
  });

  describe('Google Drive provider - valid token', () => {
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', 'google_drive');
    });

    it('should return token and refreshCallback when token is valid', async () => {
      vi.mocked(getValidTokenWithLiveCheck).mockResolvedValue('valid-token-abc');

      const result = await resolveStorageAuth(mockSupabase, TEST_USER_ID, TEST_JOB_ID, LOG_CONTEXT);

      expect(result.provider).toBe('google_drive');
      expect(result.token).toBe('valid-token-abc');
      expect(result.aborted).toBe(false);
      expect(result.refreshCallback).toBeTypeOf('function');
      expect(getValidTokenWithLiveCheck).toHaveBeenCalledWith(mockSupabase, TEST_USER_ID, 'google');
      expect(markJobError).not.toHaveBeenCalled();
    });
  });

  describe('Google Drive provider - expired token', () => {
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', 'google_drive');
    });

    it('should mark job as error and return aborted when token is invalid', async () => {
      vi.mocked(getValidTokenWithLiveCheck).mockResolvedValue(null);

      const result = await resolveStorageAuth(mockSupabase, TEST_USER_ID, TEST_JOB_ID, LOG_CONTEXT);

      expect(result.provider).toBe('google_drive');
      expect(result.token).toBeNull();
      expect(result.aborted).toBe(true);
      expect(result.refreshCallback).toBeUndefined();
      expect(markJobError).toHaveBeenCalledWith(
        mockSupabase,
        TEST_JOB_ID,
        expect.stringContaining('AUTH_EXPIRED')
      );
    });
  });

  describe('refreshCallback', () => {
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', 'google_drive');
    });

    it('should call refreshUserTokens and return new token', async () => {
      vi.mocked(getValidTokenWithLiveCheck).mockResolvedValue('initial-token');
      vi.mocked(refreshUserTokens).mockResolvedValue('refreshed-token');

      const result = await resolveStorageAuth(mockSupabase, TEST_USER_ID, TEST_JOB_ID, LOG_CONTEXT);
      const newToken = await result.refreshCallback!();

      expect(newToken).toBe('refreshed-token');
      expect(refreshUserTokens).toHaveBeenCalledWith(mockSupabase, TEST_USER_ID, 'google');
    });

    it('should return null when refresh fails', async () => {
      vi.mocked(getValidTokenWithLiveCheck).mockResolvedValue('initial-token');
      vi.mocked(refreshUserTokens).mockResolvedValue(null);

      const result = await resolveStorageAuth(mockSupabase, TEST_USER_ID, TEST_JOB_ID, LOG_CONTEXT);
      const newToken = await result.refreshCallback!();

      expect(newToken).toBeNull();
    });
  });

  describe('default provider', () => {
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', '');
    });

    it('defaults to google_drive when the env var is empty and checks the token', async () => {
      vi.mocked(getValidTokenWithLiveCheck).mockResolvedValue(null);

      const result = await resolveStorageAuth(mockSupabase, TEST_USER_ID, TEST_JOB_ID, LOG_CONTEXT);

      expect(result.provider).toBe('google_drive');
      expect(result.aborted).toBe(true);
      expect(getValidTokenWithLiveCheck).toHaveBeenCalledWith(mockSupabase, TEST_USER_ID, 'google');
      expect(markJobError).toHaveBeenCalledWith(
        mockSupabase,
        TEST_JOB_ID,
        expect.stringContaining('AUTH_EXPIRED'),
      );
    });
  });
});
