// src/lib/storage/__tests__/factory.test.ts

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getStorageProvider, resetStorageProviders } from '@/lib/storage';
import { GoogleDriveStorageAdapter } from '@/lib/storage/gdrive-adapter';
import { StorageConfigError } from '@/lib/storage/config';

// Mock googleapis for GDrive adapter
vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: vi.fn(() => ({
        setCredentials: vi.fn(),
      })),
    },
    drive: vi.fn(() => ({
      files: {
        create: vi.fn(),
        delete: vi.fn(),
        get: vi.fn(),
      },
    })),
  },
}));

// Mock folder manager
vi.mock('@/lib/storage/gdrive-folder-manager', () => ({
  ensureFolderStructure: vi.fn(),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('Storage Provider Factory', () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    resetStorageProviders();
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    resetStorageProviders();
  });

  describe('getStorageProvider', () => {
    it('should return GoogleDrive adapter by default', () => {
      const adapter = getStorageProvider();

      expect(adapter).toBeInstanceOf(GoogleDriveStorageAdapter);
    });

    it('should return GoogleDrive adapter when explicitly requested', () => {
      const adapter = getStorageProvider('google_drive');

      expect(adapter).toBeInstanceOf(GoogleDriveStorageAdapter);
    });

    it('should use env var for provider selection', () => {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'google_drive';

      const adapter = getStorageProvider();

      expect(adapter).toBeInstanceOf(GoogleDriveStorageAdapter);
    });

    it('should return same instance on multiple calls (singleton)', () => {
      const adapter1 = getStorageProvider('google_drive');
      const adapter2 = getStorageProvider('google_drive');

      expect(adapter1).toBe(adapter2);
    });

    it('should throw a config error when the env names the removed supabase provider', () => {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'supabase';

      expect(() => getStorageProvider()).toThrow(StorageConfigError);
      expect(() => getStorageProvider()).toThrow(/NEXT_PUBLIC_STORAGE_PROVIDER/);
    });

    it('should throw for "supabase" provider (removed)', () => {
      expect(() => getStorageProvider('supabase')).toThrow(
        'not supported'
      );
    });

    it('should throw for unknown provider', () => {
      // @ts-expect-error - Testing invalid provider
      expect(() => getStorageProvider('unknown')).toThrow(
        'not supported'
      );
    });
  });

  describe('resetStorageProviders', () => {
    it('should reset singleton instances', () => {
      const adapter1 = getStorageProvider('google_drive');

      resetStorageProviders();

      const adapter2 = getStorageProvider('google_drive');

      expect(adapter1).not.toBe(adapter2);
    });
  });
});
