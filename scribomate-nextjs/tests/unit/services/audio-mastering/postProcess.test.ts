// @ts-nocheck — Supabase + adapter mocks intentionally loose
/**
 * runMasteringPostStep — server-only helper unit tests.
 *
 * Covers the download → master → upload chain that the section-audio TTS
 * workers (single-voice + dialog) chain after a successful TTS render.
 *
 * @since AM04 (TTS Auto-Mastering)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────
// Mocks — must come before the import-under-test
// ─────────────────────────────────────────────────────────────────────────

const masterAudioMock = vi.fn();
vi.mock('@/lib/services/audio-mastering/pipeline', () => ({
  masterAudio: masterAudioMock,
  MASTERING_VERSION: 'v1.0',
}));

const downloadFromStorageRefMock = vi.fn();
vi.mock('@/lib/storage/downloadFromStorageRef', () => ({
  downloadFromStorageRef: downloadFromStorageRefMock,
}));

const uploadFileMock = vi.fn();
vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>();
  return {
    ...actual,
    getStorageProvider: vi.fn(() => ({ uploadFile: uploadFileMock })),
    withRetry: async (
      fn: () => any,
      _ctx: string,
      _cfg: Record<string, unknown>,
      beforeRetry?: (err: Error, attempt: number) => Promise<void>,
    ) => {
      // Mirror the real retry shape: try once, if AUTH_EXPIRED call the
      // hook, then try once more. Anything else propagates.
      try {
        return await fn();
      } catch (err) {
        if (
          err instanceof actual.StorageAdapterError &&
          err.code === 'AUTH_EXPIRED' &&
          beforeRetry
        ) {
          await beforeRetry(err as Error, 0);
          return await fn();
        }
        throw err;
      }
    },
  };
});

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// ─────────────────────────────────────────────────────────────────────────
// Imports under test
// ─────────────────────────────────────────────────────────────────────────

const { runMasteringPostStep } = await import(
  '@/lib/services/audio-mastering/postProcess'
);
const { StorageAdapterError } = await import('@/lib/storage');

// ─────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────

const happyMasterResult = {
  buffer: Buffer.alloc(4096, 0xaa),
  measurement: {
    inputLufs: -22,
    outputLufs: -16,
    inputPeak: -3,
    outputPeak: -1.5,
    inputLra: 9,
    outputLra: 6,
    durationSec: 18,
  },
  version: 'v1.0',
  profileUsed: 'tts-narration' as const,
};

const happyDownload = {
  buffer: Buffer.alloc(2048, 0xff),
  mimeType: 'audio/mpeg',
  byteLength: 2048,
};

const adminClientStub: any = { from: vi.fn() };

const baseInput = (overrides: Record<string, unknown> = {}) => ({
  originalRef: {
    provider: 'google_drive' as const,
    fileId: 'orig-file-id',
    mimeType: 'audio/mpeg',
    uploadedAt: '2026-04-27T10:00:00Z',
  },
  destFolder: 'user-1/book-1/audio',
  destFileName: 'section_sec-1_mastered.mp3',
  profile: 'tts-narration' as const,
  adminClient: adminClientStub,
  userId: 'user-1',
  authToken: 'tok-initial',
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  masterAudioMock.mockResolvedValue(happyMasterResult);
  downloadFromStorageRefMock.mockResolvedValue(happyDownload);
  uploadFileMock.mockResolvedValue({
    provider: 'google_drive',
    fileId: 'mastered-file-id',
    mimeType: 'audio/mpeg',
    uploadedAt: '2026-04-27T10:01:00Z',
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Happy-path
// ─────────────────────────────────────────────────────────────────────────

describe('runMasteringPostStep — happy path', () => {
  it('returns the mastered ref + version + measurement on GDrive', async () => {
    const result = await runMasteringPostStep(baseInput());

    expect(result.masteredStoragePath).toBe('mastered-file-id');
    expect(result.masteringVersion).toBe('v1.0');
    expect(result.masteredRef.provider).toBe('google_drive');
    expect(result.measurement.inputLufs).toBe(-22);
    expect(result.measurement.outputLufs).toBe(-16);
    expect(result.fileSizeBytes).toBe(happyMasterResult.buffer.length);
    expect(result.masteredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('returns bucket path (not fileId) when provider is supabase', async () => {
    uploadFileMock.mockResolvedValueOnce({
      provider: 'supabase',
      bucket: 'audio',
      path: 'user-1/book-1/audio/section_sec-1_mastered.mp3',
      mimeType: 'audio/mpeg',
      uploadedAt: '2026-04-27T10:01:00Z',
    });

    const result = await runMasteringPostStep(
      baseInput({
        originalRef: {
          provider: 'supabase',
          bucket: 'audio',
          path: 'user-1/book-1/audio/section_sec-1.mp3',
          mimeType: 'audio/mpeg',
          uploadedAt: '2026-04-27T10:00:00Z',
        },
      }),
    );

    expect(result.masteredStoragePath).toBe(
      'user-1/book-1/audio/section_sec-1_mastered.mp3',
    );
    expect(result.masteredRef.provider).toBe('supabase');
  });

  it('passes the downloaded buffer + profile to masterAudio', async () => {
    await runMasteringPostStep(baseInput({ profile: 'tts-dialog' }));

    expect(masterAudioMock).toHaveBeenCalledTimes(1);
    const [bufferArg, profileArg] = masterAudioMock.mock.calls[0];
    expect(Buffer.isBuffer(bufferArg)).toBe(true);
    expect(bufferArg.length).toBe(happyDownload.buffer.length);
    expect(profileArg).toBe('tts-dialog');
  });

  it('uploads with the configured destFolder + destFileName', async () => {
    await runMasteringPostStep(
      baseInput({
        destFolder: 'user-1/book-1/dialog-audio',
        destFileName: 'section_sec-1_de_dialog_mastered.mp3',
      }),
    );

    expect(uploadFileMock).toHaveBeenCalledTimes(1);
    const opts = uploadFileMock.mock.calls[0][1];
    expect(opts.folder).toBe('user-1/book-1/dialog-audio');
    expect(opts.fileName).toBe('section_sec-1_de_dialog_mastered.mp3');
    expect(opts.mimeType).toBe('audio/mpeg');
  });

  it('forwards the initial authToken to the first upload attempt', async () => {
    await runMasteringPostStep(baseInput({ authToken: 'tok-initial' }));

    expect(uploadFileMock).toHaveBeenCalledTimes(1);
    expect(uploadFileMock.mock.calls[0][1].authToken).toBe('tok-initial');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Failure propagation
// ─────────────────────────────────────────────────────────────────────────

describe('runMasteringPostStep — failure propagation', () => {
  it('propagates download failures (no master, no upload)', async () => {
    downloadFromStorageRefMock.mockRejectedValueOnce(new Error('GDrive 404'));

    await expect(runMasteringPostStep(baseInput())).rejects.toThrow('GDrive 404');
    expect(masterAudioMock).not.toHaveBeenCalled();
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  it('propagates masterAudio failures (no upload)', async () => {
    masterAudioMock.mockRejectedValueOnce(new Error('ffmpeg crashed'));

    await expect(runMasteringPostStep(baseInput())).rejects.toThrow('ffmpeg crashed');
    expect(uploadFileMock).not.toHaveBeenCalled();
  });

  it('propagates non-retryable upload errors', async () => {
    uploadFileMock.mockRejectedValueOnce(
      new StorageAdapterError('UPLOAD_FAILED', 'disk full', 'google_drive'),
    );

    await expect(runMasteringPostStep(baseInput())).rejects.toMatchObject({
      code: 'UPLOAD_FAILED',
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Auth-refresh recovery
// ─────────────────────────────────────────────────────────────────────────

describe('runMasteringPostStep — auth refresh', () => {
  it('calls refreshAuthToken on AUTH_EXPIRED and retries the upload with the new token', async () => {
    uploadFileMock
      .mockRejectedValueOnce(
        new StorageAdapterError('AUTH_EXPIRED', 'token expired', 'google_drive'),
      )
      .mockResolvedValueOnce({
        provider: 'google_drive',
        fileId: 'mastered-after-refresh',
        mimeType: 'audio/mpeg',
        uploadedAt: '2026-04-27T10:02:00Z',
      });

    const refreshAuthToken = vi.fn(() => Promise.resolve('tok-refreshed'));

    const result = await runMasteringPostStep(baseInput({ refreshAuthToken }));

    expect(refreshAuthToken).toHaveBeenCalledTimes(1);
    expect(uploadFileMock).toHaveBeenCalledTimes(2);
    // Second call uses the refreshed token
    expect(uploadFileMock.mock.calls[1][1].authToken).toBe('tok-refreshed');
    expect(result.masteredStoragePath).toBe('mastered-after-refresh');
  });

  it('does not update the token when refreshAuthToken returns null', async () => {
    uploadFileMock
      .mockRejectedValueOnce(
        new StorageAdapterError('AUTH_EXPIRED', 'token expired', 'google_drive'),
      )
      .mockResolvedValueOnce({
        provider: 'google_drive',
        fileId: 'mastered-fallback',
        mimeType: 'audio/mpeg',
        uploadedAt: '2026-04-27T10:02:00Z',
      });

    const refreshAuthToken = vi.fn(() => Promise.resolve(null));

    await runMasteringPostStep(baseInput({ refreshAuthToken }));

    expect(refreshAuthToken).toHaveBeenCalledTimes(1);
    // Retry still happens (controlled by withRetry mock), token stays original
    expect(uploadFileMock.mock.calls[1][1].authToken).toBe('tok-initial');
  });
});
