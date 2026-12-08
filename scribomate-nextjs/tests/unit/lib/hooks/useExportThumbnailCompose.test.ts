// @vitest-environment jsdom
/**
 * useExportThumbnailCompose — Unit Tests (Variante D)
 *
 * Mirrors `useExportThumbnail.test.ts`, with one difference: the compose hook
 * has no `bookId` constructor param — it pulls `bookId` out of the polled job
 * row instead.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// ── Mocks ─────────────────────────────────────────────────────────────
// `vi.hoisted` so the mock factories below can reference these. The toast
// object MUST be stable across renders — otherwise pollStatus's useCallback
// gets a new identity each render and the polling-useEffect re-fires
// indefinitely (infinite loop, not a transient flake).

const { mockSuccess, mockError, mockWarn, mockLoadJobThumbnail, stableToast } = vi.hoisted(() => {
  const success = vi.fn();
  const error = vi.fn();
  const toast = {
    success,
    error,
    warning: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
    showWithTitle: vi.fn(),
    successWithQuota: vi.fn(),
  };
  return {
    mockSuccess: success,
    mockError: error,
    mockWarn: vi.fn(),
    mockLoadJobThumbnail: vi.fn(),
    stableToast: toast,
  };
});

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => stableToast,
}));

vi.mock('@/lib/logging', () => ({
  logger: { warn: mockWarn, info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/exports/loadActiveThumbnail', () => ({
  loadJobThumbnail: (...args: unknown[]) => mockLoadJobThumbnail(...args),
}));

import { useExportThumbnailCompose } from '@/lib/hooks/exports/useExportThumbnailCompose';

// ── Fixtures ──────────────────────────────────────────────────────────

const BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';
const JOB_ID = '99999999-aaaa-bbbb-cccc-dddddddddddd';

const COMPLETED_COMPOSE_JOB = {
  id: JOB_ID,
  bookId: BOOK_ID,
  status: 'COMPLETED',
  fileUrl: 'gdrive-fallback',
  mediaRef: { kind: 'gdrive', fileId: 'compose-fid' },
  startedAt: '2026-04-26T12:00:00.000Z',
  createdAt: '2026-04-26T11:59:00.000Z',
  completedAt: '2026-04-26T12:00:30.000Z',
  metadata: {
    thumbnailCompose: {
      aspect_ratio: '16:9',
      preset_id: 'youtube',
      title_text: 'compose fallback title',
      subtitle_text: 'compose fallback subtitle',
      source_image_path: 'src/img.png',
    },
  },
};

const DB_THUMBNAIL_COMPOSE = {
  imageUrl: 'compose-fid',
  prompt: 'Composed from existing image',
  thumbnailConcept: 'User-composed thumbnail',
  aspectRatio: '16:9' as const,
  llmModel: 'none',
  ttiModel: 'none',
  generatedAt: '2026-04-26T12:00:30.000Z',
  presetId: 'youtube',
  titleText: 'compose db title',
  subtitleText: 'compose db subtitle',
  titleSuggestions: ['c1', 'c2'],
  subtitleSuggestions: ['cs1'],
  source: 'compose' as const,
  storageRef: { provider: 'google_drive' as const, fileId: 'compose-fid', mimeType: 'image/png' },
};

function stubFetchSequence(responses: Array<unknown>) {
  let i = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      const r = responses[Math.min(i, responses.length - 1)];
      i++;
      return r;
    }),
  );
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('useExportThumbnailCompose — Variante D', () => {
  beforeEach(() => {
    mockSuccess.mockReset();
    mockError.mockReset();
    mockWarn.mockReset();
    mockLoadJobThumbnail.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('happy path: COMPLETED → helper called with job.bookId, thumbnailData from DB (incl. titleSuggestions)', async () => {
    mockLoadJobThumbnail.mockResolvedValue(DB_THUMBNAIL_COMPOSE);
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      { ok: true, json: async () => ({ success: true, job: COMPLETED_COMPOSE_JOB }) },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnailCompose());

    await act(async () => {
      await result.current.initiate({
        bookId: BOOK_ID,
        imageBase64: 'b64-data-stub-long-enough-to-pass-validation' + 'x'.repeat(120),
        aspectRatio: '16:9',
      });
    });

    await waitFor(() => expect(result.current.thumbnailData).not.toBeNull(), { timeout: 4000 });
    expect(result.current.status).toBe('completed');
    // bookId comes from job.bookId, NOT from a hook constructor param.
    expect(mockLoadJobThumbnail).toHaveBeenCalledWith(BOOK_ID, {
      fileId: 'compose-fid',
      generatedAtFloor: COMPLETED_COMPOSE_JOB.startedAt,
    });
    expect(result.current.thumbnailData?.titleSuggestions).toEqual(['c1', 'c2']);
    expect(result.current.thumbnailData?.titleText).toBe('compose db title');
    expect(mockSuccess).toHaveBeenCalledWith('Thumbnail created');
    expect(mockWarn).not.toHaveBeenCalled();
    unmount();
  });

  it('helper-null fallback: thumbnailData rebuilt from job.metadata.thumbnailCompose', async () => {
    mockLoadJobThumbnail.mockResolvedValue(null);
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      { ok: true, json: async () => ({ success: true, job: COMPLETED_COMPOSE_JOB }) },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnailCompose());

    await act(async () => {
      await result.current.initiate({
        bookId: BOOK_ID,
        imageBase64: 'x'.repeat(200),
        aspectRatio: '16:9',
      });
    });

    await waitFor(() => expect(result.current.thumbnailData).not.toBeNull(), { timeout: 4000 });
    expect(result.current.status).toBe('completed');
    expect(result.current.thumbnailData?.titleText).toBe('compose fallback title');
    expect(result.current.thumbnailData?.source).toBe('compose');
    expect(mockWarn).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('ERROR status: helper NOT called, errorMessage set, error toast fired', async () => {
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      {
        ok: true,
        json: async () => ({
          success: true,
          job: { id: JOB_ID, status: 'ERROR', errorMessage: 'Compose upload failed' },
        }),
      },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnailCompose());

    await act(async () => {
      await result.current.initiate({
        bookId: BOOK_ID,
        imageBase64: 'x'.repeat(200),
        aspectRatio: '16:9',
      });
    });

    await waitFor(() => expect(result.current.errorMessage).toBe('Compose upload failed'), { timeout: 4000 });
    expect(result.current.status).toBe('error');
    expect(mockLoadJobThumbnail).not.toHaveBeenCalled();
    expect(mockError).toHaveBeenCalledWith('Compose upload failed');
    unmount();
  });

  it('helper-skipped when job has no mediaRef.fileId — fallback path used', async () => {
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      {
        ok: true,
        json: async () => ({
          success: true,
          job: { ...COMPLETED_COMPOSE_JOB, mediaRef: null },
        }),
      },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnailCompose());

    await act(async () => {
      await result.current.initiate({
        bookId: BOOK_ID,
        imageBase64: 'x'.repeat(200),
        aspectRatio: '16:9',
      });
    });

    await waitFor(() => expect(result.current.thumbnailData).not.toBeNull(), { timeout: 4000 });
    expect(result.current.status).toBe('completed');
    expect(mockLoadJobThumbnail).not.toHaveBeenCalled();
    expect(result.current.thumbnailData?.imageUrl).toBe('gdrive-fallback');
    unmount();
  });
});
