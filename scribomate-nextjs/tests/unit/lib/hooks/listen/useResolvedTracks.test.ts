// @vitest-environment jsdom
/**
 * useResolvedTracks — Unit Tests
 *
 * Verifies the combining logic: section metadata + batch-resolved blob URLs
 * → ResolvedTrack[]. Mocks both upstream hooks so we control inputs precisely.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

import { useResolvedTracks } from '@/lib/hooks/listen/useResolvedTracks';

const mockUseExportSectionAudio = vi.hoisted(() => vi.fn());
const mockUseGDriveMediaBatch = vi.hoisted(() => vi.fn());

vi.mock('@/lib/hooks/useExportSectionAudio', () => ({
  useExportSectionAudio: (...args: unknown[]) => mockUseExportSectionAudio(...args),
}));

vi.mock('@/lib/hooks/media/useGDriveMediaBatch', () => ({
  useGDriveMediaBatch: (...args: unknown[]) => mockUseGDriveMediaBatch(...args),
}));

function makeSection(overrides: Record<string, unknown> = {}) {
  return {
    sectionId: 's1',
    sectionName: 'Chapter 1',
    hasContent: true,
    characterCount: 100,
    maxCharacters: 10_000,
    hasAudio: true,
    contentChanged: false,
    lastExport: null,
    downloadUrl: null,
    mediaRef: { kind: 'gdrive', fileId: 'file-s1', mimeType: 'audio/mpeg' },
    activeJob: null,
    ttsAudio: { audioDurationMs: 60_000 },
    ...overrides,
  };
}

describe('useResolvedTracks', () => {
  beforeEach(() => {
    mockUseExportSectionAudio.mockReset();
    mockUseGDriveMediaBatch.mockReset();
  });

  it('combines section metadata + blob URLs into ResolvedTrack[]', () => {
    mockUseExportSectionAudio.mockReturnValue({
      sections: [
        makeSection({ sectionId: 's1', sectionName: 'One', mediaRef: { kind: 'gdrive', fileId: 'f1', mimeType: 'audio/mpeg' } }),
        makeSection({ sectionId: 's2', sectionName: 'Two', mediaRef: { kind: 'gdrive', fileId: 'f2', mimeType: 'audio/mpeg' } }),
      ],
      isChecking: false,
      exportAudio: vi.fn(),
    });
    mockUseGDriveMediaBatch.mockReturnValue({
      urlMap: new Map([
        ['f1', 'blob:url-1'],
        ['f2', 'blob:url-2'],
      ]),
      allReady: true,
      errors: new Map(),
      anyNeedsAuth: false,
      progress: { loaded: 2, total: 2 },
    });

    const { result } = renderHook(() => useResolvedTracks('book-1'));

    expect(result.current.tracks).toEqual([
      expect.objectContaining({ id: 's1', name: 'One', blobUrl: 'blob:url-1', hasAudio: true, duration: 60 }),
      expect.objectContaining({ id: 's2', name: 'Two', blobUrl: 'blob:url-2', hasAudio: true, duration: 60 }),
    ]);
    expect(result.current.playableTracks).toHaveLength(2);
    expect(result.current.isLoading).toBe(false);
  });

  it('leaves not-yet-vertonized sections with blobUrl=null and excludes them from playableTracks', () => {
    mockUseExportSectionAudio.mockReturnValue({
      sections: [
        makeSection({ sectionId: 's1', sectionName: 'One', mediaRef: { kind: 'gdrive', fileId: 'f1', mimeType: 'audio/mpeg' } }),
        makeSection({
          sectionId: 's2',
          sectionName: 'Two-no-audio',
          hasAudio: false,
          mediaRef: null,
          ttsAudio: null,
        }),
      ],
      isChecking: false,
      exportAudio: vi.fn(),
    });
    mockUseGDriveMediaBatch.mockReturnValue({
      urlMap: new Map([['f1', 'blob:url-1']]),
      allReady: true,
      errors: new Map(),
      anyNeedsAuth: false,
      progress: { loaded: 1, total: 1 },
    });

    const { result } = renderHook(() => useResolvedTracks('book-1'));

    expect(result.current.tracks).toHaveLength(2);
    expect(result.current.tracks[1]).toMatchObject({ id: 's2', hasAudio: false, blobUrl: null });
    expect(result.current.playableTracks).toHaveLength(1);
    expect(result.current.playableTracks[0].id).toBe('s1');
  });

  it('propagates anyNeedsAuth from the batch hook', () => {
    mockUseExportSectionAudio.mockReturnValue({
      sections: [makeSection({ mediaRef: { kind: 'gdrive', fileId: 'f1', mimeType: 'audio/mpeg' } })],
      isChecking: false,
      exportAudio: vi.fn(),
    });
    mockUseGDriveMediaBatch.mockReturnValue({
      urlMap: new Map(),
      allReady: false,
      errors: new Map(),
      anyNeedsAuth: true,
      progress: { loaded: 0, total: 1 },
    });

    const { result } = renderHook(() => useResolvedTracks('book-1'));
    expect(result.current.anyNeedsAuth).toBe(true);
  });

  it('isLoading=true while history is checking', () => {
    mockUseExportSectionAudio.mockReturnValue({
      sections: [],
      isChecking: true,
      exportAudio: vi.fn(),
    });
    mockUseGDriveMediaBatch.mockReturnValue({
      urlMap: new Map(),
      allReady: false,
      errors: new Map(),
      anyNeedsAuth: false,
      progress: { loaded: 0, total: 0 },
    });

    const { result } = renderHook(() => useResolvedTracks('book-1'));
    expect(result.current.isLoading).toBe(true);
  });

  it('passes exportAudio through verbatim', async () => {
    const exportAudio = vi.fn().mockResolvedValue('job-123');
    mockUseExportSectionAudio.mockReturnValue({
      sections: [],
      isChecking: false,
      exportAudio,
    });
    mockUseGDriveMediaBatch.mockReturnValue({
      urlMap: new Map(),
      allReady: false,
      errors: new Map(),
      anyNeedsAuth: false,
      progress: { loaded: 0, total: 0 },
    });

    const { result } = renderHook(() => useResolvedTracks('book-1'));
    const jobId = await result.current.exportAudio('s1');
    expect(jobId).toBe('job-123');
    expect(exportAudio).toHaveBeenCalledWith('s1');
  });

  it('flags isProcessing when section has an activeJob', () => {
    mockUseExportSectionAudio.mockReturnValue({
      sections: [
        makeSection({
          sectionId: 's1',
          hasAudio: false,
          mediaRef: null,
          activeJob: { id: 'j1', status: 'PROCESSING' },
        }),
      ],
      isChecking: false,
      exportAudio: vi.fn(),
    });
    mockUseGDriveMediaBatch.mockReturnValue({
      urlMap: new Map(),
      allReady: false,
      errors: new Map(),
      anyNeedsAuth: false,
      progress: { loaded: 0, total: 0 },
    });

    const { result } = renderHook(() => useResolvedTracks('book-1'));
    expect(result.current.tracks[0].isProcessing).toBe(true);
  });
});
