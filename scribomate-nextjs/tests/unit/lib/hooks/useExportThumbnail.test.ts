// @vitest-environment jsdom
/**
 * useExportThumbnail — Unit Tests (Variante D)
 *
 * Verifies the post-COMPLETED branch: helper-first / metadata-fallback /
 * unmount-guard / ERROR-passthrough.
 *
 * NOTE: We don't go through the full polling-loop here (the loop itself is
 * unchanged by Variante D). Instead we exercise the exported `pollStatus`
 * indirectly via `initiate()` which kicks off polling — but to avoid having
 * to fake intervals reliably, we drive the COMPLETED-branch by stubbing the
 * fetch sequence so the very first poll-tick already returns COMPLETED.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// ── Mocks ─────────────────────────────────────────────────────────────
// `vi.hoisted` puts these at the top of the file alongside `vi.mock`, so the
// factories below can reference them safely. (Plain `const` triggers
// "Cannot access X before initialization" because vi.mock is hoisted.)

const { mockSuccess, mockError, mockWarn, mockLoadJobThumbnail, stableToast } = vi.hoisted(() => {
  const success = vi.fn();
  const error = vi.fn();
  // Stable object — must NOT be re-created per render; otherwise the hook's
  // useCallback `pollStatus` (deps include `toast`) gets a new identity on
  // every render, the polling-useEffect re-fires, and we hit an infinite
  // setState/render loop. (This already cost an hour once. Don't inline.)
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

import { useExportThumbnail } from '@/lib/hooks/exports/useExportThumbnail';

// ── Fixtures ──────────────────────────────────────────────────────────

const BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';
const JOB_ID = '99999999-aaaa-bbbb-cccc-dddddddddddd';

const COMPLETED_JOB = {
  id: JOB_ID,
  bookId: BOOK_ID,
  status: 'COMPLETED',
  fileUrl: 'gdrive-fallback',
  mediaRef: { kind: 'gdrive', fileId: 'fid-from-job' },
  startedAt: '2026-04-26T12:00:00.000Z',
  createdAt: '2026-04-26T11:59:00.000Z',
  completedAt: '2026-04-26T12:00:30.000Z',
  metadata: {
    thumbnail: {
      prompt: 'a prompt',
      thumbnail_concept: 'concept',
      aspect_ratio: '16:9',
      llm_model: 'gemini-3.1',
      tti_model: 'imagen',
      preset_id: 'youtube',
      title_text: 'fallback title',
      subtitle_text: 'fallback subtitle',
    },
  },
};

const DB_THUMBNAIL = {
  imageUrl: 'fid-from-job',
  prompt: 'a prompt',
  thumbnailConcept: 'concept',
  aspectRatio: '16:9' as const,
  llmModel: 'gemini-3.1',
  ttiModel: 'imagen',
  generatedAt: '2026-04-26T12:00:30.000Z',
  presetId: 'youtube',
  titleText: 'db title',
  subtitleText: 'db subtitle',
  titleSuggestions: ['db sugg 1', 'db sugg 2'],
  subtitleSuggestions: ['db sub sugg'],
  storageRef: { provider: 'google_drive' as const, fileId: 'fid-from-job', mimeType: 'image/png' },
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

describe('useExportThumbnail — Variante D', () => {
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

  it('happy path: COMPLETED → helper called, thumbnailData comes from DB (incl. titleSuggestions)', async () => {
    mockLoadJobThumbnail.mockResolvedValue(DB_THUMBNAIL);
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      { ok: true, json: async () => ({ success: true, job: COMPLETED_JOB }) },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnail(BOOK_ID));

    await act(async () => {
      await result.current.initiate({ bookId: BOOK_ID, aspectRatio: '16:9' });
    });

    await waitFor(() => expect(result.current.thumbnailData).not.toBeNull(), { timeout: 4000 });
    expect(result.current.status).toBe('completed');
    expect(mockLoadJobThumbnail).toHaveBeenCalledWith(BOOK_ID, {
      fileId: 'fid-from-job',
      generatedAtFloor: COMPLETED_JOB.startedAt,
    });
    expect(result.current.thumbnailData?.titleSuggestions).toEqual(['db sugg 1', 'db sugg 2']);
    expect(result.current.thumbnailData?.titleText).toBe('db title');
    expect(mockSuccess).toHaveBeenCalledWith('Thumbnail generated');
    expect(mockWarn).not.toHaveBeenCalled();
    unmount();
  });

  it('helper-null fallback: thumbnailData rebuilt from job.metadata, warning logged', async () => {
    mockLoadJobThumbnail.mockResolvedValue(null);
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      { ok: true, json: async () => ({ success: true, job: COMPLETED_JOB }) },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnail(BOOK_ID));

    await act(async () => {
      await result.current.initiate({ bookId: BOOK_ID, aspectRatio: '16:9' });
    });

    await waitFor(() => expect(result.current.thumbnailData).not.toBeNull(), { timeout: 4000 });
    expect(result.current.status).toBe('completed');
    expect(result.current.thumbnailData?.titleText).toBe('fallback title');
    expect(result.current.thumbnailData?.titleSuggestions).toBeUndefined();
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
          job: { id: JOB_ID, status: 'ERROR', errorMessage: 'TTI failed' },
        }),
      },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnail(BOOK_ID));

    await act(async () => {
      await result.current.initiate({ bookId: BOOK_ID, aspectRatio: '16:9' });
    });

    await waitFor(() => expect(result.current.errorMessage).toBe('TTI failed'), { timeout: 4000 });
    expect(result.current.status).toBe('error');
    expect(mockLoadJobThumbnail).not.toHaveBeenCalled();
    expect(mockError).toHaveBeenCalledWith('TTI failed');
    unmount();
  });

  it('helper-skipped when job has no mediaRef.fileId — fallback path used (no warn — no DB read attempted)', async () => {
    stubFetchSequence([
      { ok: true, json: async () => ({ jobId: JOB_ID }) },
      {
        ok: true,
        json: async () => ({
          success: true,
          job: { ...COMPLETED_JOB, mediaRef: null },
        }),
      },
    ]);

    const { result, unmount } = renderHook(() => useExportThumbnail(BOOK_ID));

    await act(async () => {
      await result.current.initiate({ bookId: BOOK_ID, aspectRatio: '16:9' });
    });

    await waitFor(() => expect(result.current.thumbnailData).not.toBeNull(), { timeout: 4000 });
    expect(result.current.status).toBe('completed');
    expect(mockLoadJobThumbnail).not.toHaveBeenCalled();
    // imageUrl falls back to job.fileUrl when mediaRef is missing.
    expect(result.current.thumbnailData?.imageUrl).toBe('gdrive-fallback');
    unmount();
  });
});
