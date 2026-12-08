/**
 * MediaRef builders — unit tests.
 *
 * Covers `buildMediaRef` and `buildDownloadUrl` for the canonical shapes:
 * - GDrive-backed job → typed MediaRef / direct download URL
 * - Legacy orphan job (no metadata.storage) → null
 * - Supabase-backed job → null (user-generated assets live on GDrive only)
 */

import { describe, it, expect } from 'vitest';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import { buildDownloadUrl } from '@/lib/services/exports/buildDownloadUrl';
import { isGDriveMediaRef } from '@/lib/storage/mediaRef.types';

function gdriveJob(fileId: string, mimeType = 'audio/mpeg') {
  return {
    metadata: {
      storage: {
        provider: 'google_drive' as const,
        id: fileId,
        mimeType,
        uploadedAt: '2026-04-01T00:00:00Z',
      },
    },
  };
}

function supabaseJob() {
  return {
    metadata: {
      storage: {
        provider: 'supabase' as const,
        id: 'exports/user-id/file.mp3',
        mimeType: 'audio/mpeg',
        uploadedAt: '2026-04-01T00:00:00Z',
      },
    },
  };
}

function orphanJob() {
  return { metadata: null };
}

describe('buildMediaRef', () => {
  it('returns a typed gdrive MediaRef for a GDrive-backed job', () => {
    const ref = buildMediaRef(gdriveJob('file-abc'), 'section-audio');
    expect(ref).not.toBeNull();
    expect(isGDriveMediaRef(ref)).toBe(true);
    expect(ref).toEqual({
      kind: 'gdrive',
      fileId: 'file-abc',
      mimeType: 'audio/mpeg',
      cachePolicy: 'mutable-short',
    });
  });

  it('picks the correct cachePolicy for immutable export types', () => {
    const ref = buildMediaRef(gdriveJob('file-xyz', 'image/png'), 'section-image');
    expect(ref?.cachePolicy).toBe('immutable-long');
  });

  it('returns null for legacy orphan jobs (no metadata.storage)', () => {
    expect(buildMediaRef(orphanJob(), 'section-audio')).toBeNull();
  });

  it('returns null for Supabase-backed jobs (user assets are GDrive only)', () => {
    expect(buildMediaRef(supabaseJob(), 'section-audio')).toBeNull();
  });

  it('returns null when metadata is undefined', () => {
    expect(buildMediaRef({ metadata: undefined }, 'section-audio')).toBeNull();
  });
});

describe('buildDownloadUrl', () => {
  it('returns a direct Google Drive download URL for GDrive jobs', () => {
    expect(buildDownloadUrl(gdriveJob('file-123'))).toBe(
      'https://drive.google.com/uc?id=file-123&export=download',
    );
  });

  it('returns null for legacy orphan jobs', () => {
    expect(buildDownloadUrl(orphanJob())).toBeNull();
  });

  it('returns null for Supabase-backed jobs', () => {
    expect(buildDownloadUrl(supabaseJob())).toBeNull();
  });
});

describe('isGDriveMediaRef', () => {
  it('narrows null/undefined refs correctly', () => {
    expect(isGDriveMediaRef(null)).toBe(false);
    expect(isGDriveMediaRef(undefined)).toBe(false);
  });

  it('narrows a gdrive ref correctly', () => {
    const ref = { kind: 'gdrive' as const, fileId: 'x', cachePolicy: 'mutable-short' as const };
    expect(isGDriveMediaRef(ref)).toBe(true);
  });
});
