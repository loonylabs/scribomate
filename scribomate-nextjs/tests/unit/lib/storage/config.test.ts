// tests/unit/lib/storage/config.test.ts

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readStorageConfig, StorageConfigError } from '@/lib/storage/config';

describe('readStorageConfig', () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  const originalRoot = process.env.GDRIVE_ROOT_FOLDER;
  const originalProvider = process.env.NEXT_PUBLIC_STORAGE_PROVIDER;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.GDRIVE_ROOT_FOLDER;
    delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
  });

  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    if (originalRoot === undefined) delete process.env.GDRIVE_ROOT_FOLDER;
    else process.env.GDRIVE_ROOT_FOLDER = originalRoot;
    if (originalProvider === undefined) delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    else process.env.NEXT_PUBLIC_STORAGE_PROVIDER = originalProvider;
  });

  it('falls back to localhost when NEXT_PUBLIC_APP_URL is unset', () => {
    expect(readStorageConfig().appBaseUrl).toBe('http://127.0.0.1:3000');
  });

  it('falls back to "Scribomate" when GDRIVE_ROOT_FOLDER is unset', () => {
    expect(readStorageConfig().gdriveRootFolder).toBe('Scribomate');
  });

  it('uses NEXT_PUBLIC_APP_URL when set', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://scribomate.ai';
    expect(readStorageConfig().appBaseUrl).toBe('https://scribomate.ai');
  });

  it('uses GDRIVE_ROOT_FOLDER when set', () => {
    process.env.GDRIVE_ROOT_FOLDER = 'scribomate_dev';
    expect(readStorageConfig().gdriveRootFolder).toBe('scribomate_dev');
  });

  it('returns a fresh object on each call (no caching)', () => {
    const a = readStorageConfig();
    process.env.NEXT_PUBLIC_APP_URL = 'https://changed.example';
    const b = readStorageConfig();
    expect(a.appBaseUrl).toBe('http://127.0.0.1:3000');
    expect(b.appBaseUrl).toBe('https://changed.example');
  });

  describe('provider', () => {
    it('defaults to google_drive when NEXT_PUBLIC_STORAGE_PROVIDER is unset (fresh clone)', () => {
      expect(readStorageConfig().provider).toBe('google_drive');
    });

    it('defaults to google_drive when NEXT_PUBLIC_STORAGE_PROVIDER is empty or blank', () => {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = '';
      expect(readStorageConfig().provider).toBe('google_drive');
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = '   ';
      expect(readStorageConfig().provider).toBe('google_drive');
    });

    it('accepts an explicit google_drive', () => {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'google_drive';
      expect(readStorageConfig().provider).toBe('google_drive');
    });

    it('rejects the removed supabase provider with a message that names the fix', () => {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'supabase';
      expect(() => readStorageConfig()).toThrow(StorageConfigError);
      expect(() => readStorageConfig()).toThrow(/supabase.*removed/i);
      expect(() => readStorageConfig()).toThrow(/google_drive/);
    });

    it('rejects an unknown provider instead of guessing', () => {
      process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 's3';
      expect(() => readStorageConfig()).toThrow(StorageConfigError);
      expect(() => readStorageConfig()).toThrow(/"s3"/);
    });
  });
});
