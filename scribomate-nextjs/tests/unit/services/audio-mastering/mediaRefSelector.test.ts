/**
 * Unit tests for the MediaRef + version helpers used by the AM03 UI.
 */

import { describe, it, expect } from 'vitest';
import {
  pickPlayableMediaRef,
  pickComparePair,
  isReMasterAvailable,
  compareVersions,
} from '@/lib/services/audio-mastering/mediaRefSelector';
import { MASTERING_VERSION } from '@/lib/services/audio-mastering';
import type { SectionTranslationTTS } from '@/shared/types/translation.types';

const baseTts = (): SectionTranslationTTS => ({
  storagePath: 'orig-id',
  audioDurationMs: 5000,
  ttsModel: 'gemini-3.1-flash-tts-preview',
  generatedAt: '2026-04-27T10:00:00Z',
});

describe('pickPlayableMediaRef', () => {
  it('returns null when no audio at all', () => {
    expect(pickPlayableMediaRef(null)).toBeNull();
    expect(pickPlayableMediaRef(undefined)).toBeNull();
    expect(pickPlayableMediaRef({} as SectionTranslationTTS)).toBeNull();
  });

  it('falls back to original when no mastered exists', () => {
    expect(pickPlayableMediaRef(baseTts())).toEqual({
      kind: 'gdrive',
      fileId: 'orig-id',
      cachePolicy: 'mutable-short',
    });
  });

  it('prefers mastered over original', () => {
    expect(
      pickPlayableMediaRef({ ...baseTts(), masteredStoragePath: 'mast-id', masteringVersion: 'v1.0' }),
    ).toEqual({
      kind: 'gdrive',
      fileId: 'mast-id',
      cachePolicy: 'mutable-short',
    });
  });

  it('strips legacy proxy-url storagePaths down to the bare fileId', () => {
    const ref = pickPlayableMediaRef({
      ...baseTts(),
      storagePath: '/api/storage/proxy?id=abc123&export=download',
    });
    expect(ref?.fileId).toBe('abc123');
  });
});

describe('pickComparePair', () => {
  it('returns both null when no audio at all', () => {
    expect(pickComparePair(null)).toEqual({ original: null, mastered: null });
  });

  it('returns original-only when no mastered', () => {
    expect(pickComparePair(baseTts())).toEqual({
      original: { kind: 'gdrive', fileId: 'orig-id', cachePolicy: 'mutable-short' },
      mastered: null,
    });
  });

  it('returns both refs when both exist with appropriate cachePolicies', () => {
    const result = pickComparePair({
      ...baseTts(),
      masteredStoragePath: 'mast-id',
      masteringVersion: 'v1.0',
    });
    expect(result.original).toEqual({
      kind: 'gdrive',
      fileId: 'orig-id',
      cachePolicy: 'mutable-short',
    });
    expect(result.mastered).toEqual({
      kind: 'gdrive',
      fileId: 'mast-id',
      cachePolicy: 'mutable-short',
    });
  });
});

describe('isReMasterAvailable', () => {
  it('false when no mastered file exists', () => {
    expect(isReMasterAvailable(baseTts())).toBe(false);
  });

  it('false when masteredStoragePath set but masteringVersion missing (defensive)', () => {
    expect(
      isReMasterAvailable({ ...baseTts(), masteredStoragePath: 'mast-id' }),
    ).toBe(false);
  });

  it(`false when mastering version equals current (${MASTERING_VERSION})`, () => {
    expect(
      isReMasterAvailable({
        ...baseTts(),
        masteredStoragePath: 'mast-id',
        masteringVersion: MASTERING_VERSION,
      }),
    ).toBe(false);
  });

  it('true when mastered version is older than current', () => {
    // Force an older synthetic version regardless of what MASTERING_VERSION is.
    expect(
      isReMasterAvailable({
        ...baseTts(),
        masteredStoragePath: 'mast-id',
        masteringVersion: 'v0.1', // strictly less than any vX.Y with X≥1
      }),
    ).toBe(true);
  });

  it('false when mastered version is newer (forward compat — never auto-prompt downgrade)', () => {
    expect(
      isReMasterAvailable({
        ...baseTts(),
        masteredStoragePath: 'mast-id',
        masteringVersion: 'v9.9',
      }),
    ).toBe(false);
  });
});

describe('compareVersions', () => {
  it('handles minor versions', () => {
    expect(compareVersions('v1.0', 'v1.1')).toBe(-1);
    expect(compareVersions('v1.1', 'v1.0')).toBe(1);
    expect(compareVersions('v1.0', 'v1.0')).toBe(0);
  });

  it('handles major versions', () => {
    expect(compareVersions('v1.5', 'v2.0')).toBe(-1);
    expect(compareVersions('v2.0', 'v1.5')).toBe(1);
  });

  it('returns 0 (no-op) for unparseable inputs (forward-compat with future schemas)', () => {
    expect(compareVersions('garbage', 'v1.0')).toBe(0);
    expect(compareVersions('v1.0', 'garbage')).toBe(0);
    expect(compareVersions('1.0', 'v1.0')).toBe(0); // missing 'v' prefix
  });
});
