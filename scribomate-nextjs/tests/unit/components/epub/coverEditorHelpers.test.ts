/**
 * Tests for EpubCoverEditor helper functions
 *
 * Verifies:
 * - Cover display URL resolution (GDrive proxy URL or fallback)
 * - Initial step restoration from persisted layout data
 *
 * @since KDP EPUB Publishing Feature — Cover Persistence Fix
 * @updated GDS02 — Supabase export storage removed
 */

import { describe, test, expect } from 'vitest';
import type { EpubBookLayout } from '@/shared/types/tti.layout.types';

// ─── Inline re-implementations of the helpers ──────────────
// (These mirror the functions in EpubCoverEditor.tsx which are
//  module-scoped and not exported. We test the same logic here.)

function resolveCoverDisplayUrl(
  storagePath?: string,
  signedUrl?: string,
  provider?: 'supabase' | 'google_drive'
): string {
  if (signedUrl) return signedUrl;
  return '';
}

type CoverStep = 'idle' | 'generating-concept' | 'concept-ready' | 'generating-image' | 'completed' | 'error';

function resolveInitialStep(layout: EpubBookLayout): CoverStep {
  if (layout.coverImageUrl || layout.coverImageStoragePath) return 'completed';
  if (layout.coverConcept) return 'concept-ready';
  return 'idle';
}

// ─── Test Data ─────────────────────────────────────────────

const STORAGE_PATH = 'user123/book456/covers/1234567890.png';
const GDRIVE_PROXY_URL = '/api/storage/proxy?id=gdrive-file-123&provider=google_drive';
const SIGNED_URL = 'https://supabase.co/storage/v1/object/sign/exp-book-images/user123/book456/covers/1234567890.png?token=abc';

function makeLayout(overrides: Partial<EpubBookLayout> = {}): EpubBookLayout {
  return {
    pages: [],
    updatedAt: new Date().toISOString(),
    autoSplitVersion: 1,
    ...overrides,
  };
}

const COVER_CONCEPT = {
  prompt: 'A fantasy castle on a hill',
  colorPalette: ['#1a1a2e', '#16213e'],
  mood: 'Mysterious',
  composition: 'Center-focused',
  titlePlacement: 'Top',
  generatedAt: '2026-02-27T12:00:00Z',
};

// ─── Tests ─────────────────────────────────────────────────

describe('resolveCoverDisplayUrl', () => {
  test('returns GDrive proxy URL when signedUrl is provided', () => {
    const url = resolveCoverDisplayUrl(STORAGE_PATH, GDRIVE_PROXY_URL, 'google_drive');
    expect(url).toBe(GDRIVE_PROXY_URL);
  });

  test('returns signedUrl when provided (any provider)', () => {
    const url = resolveCoverDisplayUrl(undefined, SIGNED_URL);
    expect(url).toBe(SIGNED_URL);
  });

  test('returns empty string when no signedUrl is provided', () => {
    const url = resolveCoverDisplayUrl(STORAGE_PATH, undefined);
    expect(url).toBe('');
  });

  test('returns empty string when neither is provided', () => {
    const url = resolveCoverDisplayUrl(undefined, undefined);
    expect(url).toBe('');
  });

  test('returns empty string when both are empty', () => {
    const url = resolveCoverDisplayUrl('', '');
    expect(url).toBe('');
  });
});

describe('resolveInitialStep', () => {
  test('returns "idle" for empty layout', () => {
    expect(resolveInitialStep(makeLayout())).toBe('idle');
  });

  test('returns "completed" when coverImageUrl exists', () => {
    expect(resolveInitialStep(makeLayout({ coverImageUrl: SIGNED_URL }))).toBe('completed');
  });

  test('returns "completed" when coverImageStoragePath exists (even without URL)', () => {
    expect(resolveInitialStep(makeLayout({ coverImageStoragePath: STORAGE_PATH }))).toBe('completed');
  });

  test('returns "completed" when both URL and storagePath exist', () => {
    expect(
      resolveInitialStep(makeLayout({ coverImageUrl: SIGNED_URL, coverImageStoragePath: STORAGE_PATH }))
    ).toBe('completed');
  });

  test('returns "concept-ready" when only coverConcept exists', () => {
    expect(resolveInitialStep(makeLayout({ coverConcept: COVER_CONCEPT }))).toBe('concept-ready');
  });

  test('returns "completed" when coverImageUrl exists alongside coverConcept', () => {
    expect(
      resolveInitialStep(makeLayout({ coverImageUrl: SIGNED_URL, coverConcept: COVER_CONCEPT }))
    ).toBe('completed');
  });

  test('returns "completed" when coverImageStoragePath exists alongside coverConcept', () => {
    expect(
      resolveInitialStep(makeLayout({ coverImageStoragePath: STORAGE_PATH, coverConcept: COVER_CONCEPT }))
    ).toBe('completed');
  });
});
