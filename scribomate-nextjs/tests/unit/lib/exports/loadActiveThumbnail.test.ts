// @vitest-environment jsdom
/**
 * loadJobThumbnail — Unit Tests (Variante D)
 *
 * Verifies the match-order: fileId → activeThumbnailIndex → last entry → null,
 * plus the defensive `generatedAtFloor` lower bound and the all-failures-to-null
 * contract.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadJobThumbnail } from '@/lib/exports/loadActiveThumbnail';
import type { ThumbnailData } from '@/types/series.types';

const warn = vi.fn();
vi.mock('@/lib/logging', () => ({
  logger: { warn: (...args: unknown[]) => warn(...args), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';

function thumb(overrides: Partial<ThumbnailData> = {}): ThumbnailData {
  return {
    imageUrl: 'file-default',
    prompt: '',
    thumbnailConcept: '',
    aspectRatio: '16:9',
    llmModel: 'none',
    ttiModel: 'none',
    generatedAt: '2026-04-26T12:00:00.000Z',
    ...overrides,
  };
}

function mockBookResponse(thumbnails: ThumbnailData[], activeThumbnailIndex?: number) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          book: {
            book_data: {
              book: {
                thumbnails,
                ...(activeThumbnailIndex !== undefined && { activeThumbnailIndex }),
              },
            },
          },
        },
      }),
    })),
  );
}

describe('loadJobThumbnail', () => {
  beforeEach(() => {
    warn.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the thumbnail whose storageRef.fileId matches (preferred path)', async () => {
    const target = thumb({
      imageUrl: 'file-target',
      storageRef: { provider: 'google_drive', fileId: 'abc-target', mimeType: 'image/png' } as ThumbnailData['storageRef'],
      titleSuggestions: ['picked'],
    });
    mockBookResponse([thumb({ imageUrl: 'file-other' }), target], 0);

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'abc-target' });
    expect(result?.imageUrl).toBe('file-target');
    expect(result?.titleSuggestions).toEqual(['picked']);
  });

  it('matches via imageUrl when storageRef is absent (legacy/GDrive bare-fileId path)', async () => {
    const target = thumb({ imageUrl: 'gdrive-bare-id-xyz' });
    mockBookResponse([thumb({ imageUrl: 'file-other' }), target]);

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'gdrive-bare-id-xyz' });
    expect(result?.imageUrl).toBe('gdrive-bare-id-xyz');
  });

  it('falls back to activeThumbnailIndex when fileId is unknown', async () => {
    const idxTarget = thumb({ imageUrl: 'at-active-index' });
    mockBookResponse([thumb(), idxTarget, thumb()], 1);

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'no-such-id' });
    expect(result?.imageUrl).toBe('at-active-index');
  });

  it('falls back to last entry when activeThumbnailIndex is out-of-range', async () => {
    const last = thumb({ imageUrl: 'the-last' });
    mockBookResponse([thumb(), last], 99);

    const result = await loadJobThumbnail(BOOK_ID, {});
    expect(result?.imageUrl).toBe('the-last');
  });

  it('returns null when every candidate is older than generatedAtFloor (defensive)', async () => {
    const stale = thumb({ generatedAt: '2020-01-01T00:00:00.000Z' });
    mockBookResponse([stale, stale]);

    const result = await loadJobThumbnail(BOOK_ID, { generatedAtFloor: '2026-01-01T00:00:00.000Z' });
    expect(result).toBeNull();
  });

  it('returns null when thumbnails array is empty', async () => {
    mockBookResponse([]);

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'whatever' });
    expect(result).toBeNull();
  });

  it('returns null when fetch fails (network error) and logs a warning', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('Network down');
      }),
    );

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'x' });
    expect(result).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('returns null on non-ok response (e.g. 404, 500) and logs a warning', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })),
    );

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'x' });
    expect(result).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('returns null when bookId is missing (defensive guard)', async () => {
    const result = await loadJobThumbnail('', { fileId: 'x' });
    expect(result).toBeNull();
  });

  it('tolerates the un-wrapped response shape `{ book: ... }` (legacy)', async () => {
    const target = thumb({ imageUrl: 'legacy-shape' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ book: { book_data: { book: { thumbnails: [target] } } } }),
      })),
    );

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'legacy-shape' });
    expect(result?.imageUrl).toBe('legacy-shape');
  });

  it('returns null when book_data.book is missing entirely', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { book: { book_data: null } } }),
      })),
    );

    const result = await loadJobThumbnail(BOOK_ID, { fileId: 'x' });
    expect(result).toBeNull();
  });
});
