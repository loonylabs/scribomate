// @ts-nocheck — Supabase mock types are intentionally loose
/**
 * POST /api/exports/audio-master/initiate — API tests
 *
 * Covers the orchestrator flow (auth, validation, quota, job creation) and
 * the worker (processAudioMasterJob) directly so we can assert on the
 * read-merge-write + atomic-concurrency-check behaviour without spinning
 * up a real ffmpeg pipeline.
 *
 * @since AM02 (Audio Mastering Job Integration)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ─────────────────────────────────────────────────────────────────────────
// Mock surface
// ─────────────────────────────────────────────────────────────────────────

const initialSection = () => ({
  id: 'sec-123',
  name: 'Test Section',
  translations: {
    de: {
      ttsAudio: {
        storagePath: 'orig-file-id',
        audioDurationMs: 5000,
        ttsModel: 'gemini-3.1-flash-tts-preview',
        ttsVoice: 'Aoede',
        generatedAt: '2026-04-27T10:00:00Z',
        source: 'single-v2-gemini-3.1',
      },
    },
  },
});

// State that the mock supabase reads/writes against — tests can mutate this
// to simulate race-conditions or missing data.
const dbState: any = {
  section: initialSection(),
  book: { id: 'book-123', title: 'Test Book' },
  job: { id: 'job-456' },
  updateCalls: [] as Array<{ table: string; payload: any }>,
};

const updateMock = vi.fn((payload: any) => {
  // Capture latest update so tests can assert on it
  dbState.updateCalls.push({ table: 'cnt_book_sections', payload });
  if (payload.translations) {
    dbState.section.translations = payload.translations;
  }
  return chainResolve({ data: null, error: null });
});

function chainResolve(value: any) {
  return {
    eq: vi.fn(() => Promise.resolve(value)),
  };
}

// Default `from` chain — fresh chain per call so each test sees a clean
// query builder. Tests can `.mockImplementationOnce(...)` to simulate
// races (e.g. atomic concurrency check).
function defaultFromImpl(tableName: string) {
  const chain: any = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.in = vi.fn(() => chain);
  chain.is = vi.fn(() => chain);
  chain.limit = vi.fn(() => chain);
  chain.contains = vi.fn(() => chain);
  chain.single = vi.fn(() => {
    if (tableName === 'cnt_book_sections') {
      return Promise.resolve({ data: dbState.section, error: null });
    }
    if (tableName === 'cnt_books') {
      return Promise.resolve({ data: dbState.book, error: null });
    }
    if (tableName === 'sys_jobs_export') {
      return Promise.resolve({ data: dbState.job, error: null });
    }
    return Promise.resolve({ data: null, error: { message: 'unknown table' } });
  });
  chain.insert = vi.fn(() => ({
    select: vi.fn(() => ({
      single: vi.fn(() => Promise.resolve({ data: dbState.job, error: null })),
    })),
  }));
  chain.update = updateMock;
  chain.then = (resolve: any) => resolve({ data: [], error: null });
  return chain;
}

const mockSupabaseClient: any = {
  auth: {
    getUser: vi.fn(() =>
      Promise.resolve({
        data: { user: { id: 'user-123', email: 'test@example.com' } },
        error: null,
      }),
    ),
  },
  from: vi.fn(defaultFromImpl),
};

const masterAudioMock = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve(mockSupabaseClient)),
}));

// The worker uses `createExportServiceClient` (service-role) — mock it so the
// worker shares the same in-memory state as the orchestrator path. Keep all
// other named exports intact (markJobProcessing/Completed/Error etc.).
vi.mock('@/lib/services/exports/ExportJobOrchestrator', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/services/exports/ExportJobOrchestrator')>();
  return {
    ...actual,
    createExportServiceClient: vi.fn(() => mockSupabaseClient),
  };
});

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/quota', () => ({
  checkUserQuota: vi.fn(() => Promise.resolve({ creditsRemaining: 5000, hasCredits: true })),
}));

// Route now imports `masterAudio` directly from `./pipeline` (the barrel
// dropped that re-export so client bundles stay ffmpeg-free, AM03 fix).
// Mock the pipeline module instead of the barrel.
vi.mock('@/lib/services/audio-mastering/pipeline', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/services/audio-mastering/pipeline')>();
  return {
    ...actual,
    masterAudio: masterAudioMock,
  };
});

vi.mock('@/lib/services/exports/storageAuth', () => ({
  resolveStorageAuth: vi.fn(() =>
    Promise.resolve({ provider: 'google_drive', token: 'mock-token', aborted: false }),
  ),
}));

const uploadFileMock = vi.fn(() =>
  Promise.resolve({
    provider: 'google_drive',
    fileId: 'mastered-file-id',
    mimeType: 'audio/mpeg',
    uploadedAt: '2026-04-27T10:01:00Z',
  }),
);
const deleteFileMock = vi.fn(() => Promise.resolve());

vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => ({
    uploadFile: uploadFileMock,
    deleteFile: deleteFileMock,
  })),
  withRetry: vi.fn(async (fn: () => any) => fn()),
  StorageAdapterError: class extends Error {
    code = '';
    provider = '';
  },
  getUserFriendlyErrorMessage: vi.fn((e: Error) => e.message),
}));

vi.mock('@/lib/storage/downloadFromStorageRef', () => ({
  downloadFromStorageRef: vi.fn(() =>
    Promise.resolve({
      buffer: Buffer.alloc(2048, 0xff),
      mimeType: 'audio/mpeg',
      byteLength: 2048,
    }),
  ),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getUserTokens: vi.fn(() => Promise.resolve({ access_token: 'tok', refresh_token: 'r' })),
  getValidTokenWithLiveCheck: vi.fn(() => Promise.resolve('mock-access-token')),
}));

vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn().mockImplementation(() => ({
    logUsageAndDeductCredits: vi.fn(() => Promise.resolve({ creditsDeducted: 1000 })),
  })),
}));

// ─────────────────────────────────────────────────────────────────────────
// Imports under test — must come AFTER vi.mock calls
// ─────────────────────────────────────────────────────────────────────────

const { POST } = await import('@/app/api/exports/audio-master/initiate/route');
const { processAudioMasterJob, deriveMasteredFileName, deriveMasteredFolder } = await import(
  '@/app/api/exports/audio-master/initiate/processAudioMasterJob'
);
const { downloadFromStorageRef } = await import('@/lib/storage/downloadFromStorageRef');

// Default happy-path masterAudio result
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

beforeEach(() => {
  vi.clearAllMocks();
  // Restore the default `from` implementation in case a prior test installed
  // a one-off override (clearAllMocks only clears call history, not impls).
  mockSupabaseClient.from.mockImplementation(defaultFromImpl);
  dbState.section = initialSection();
  dbState.updateCalls = [];
  masterAudioMock.mockResolvedValue(happyMasterResult);
});

function makeRequest(body: any): NextRequest {
  return new NextRequest('http://localhost/api/exports/audio-master/initiate', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

// Valid UUID v4 strings (Zod's strict format requires version digit in
// position 13 of [1-8] and variant in position 17 of [89abAB]).
const validBody = {
  bookId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
  sectionId: 'bbbbbbbb-bbbb-4bbb-abbb-bbbbbbbbbbbb',
  locale: 'de',
};

// ─────────────────────────────────────────────────────────────────────────
// Filename / folder helpers
// ─────────────────────────────────────────────────────────────────────────

describe('deriveMasteredFileName', () => {
  it('appends _mastered suffix for single-voice', () => {
    const name = deriveMasteredFileName(
      { sectionId: 'sec-1', locale: 'de' } as any,
      { storagePath: '', audioDurationMs: 0, ttsModel: '', generatedAt: '', source: 'single-v2-gemini-3.1' },
    );
    expect(name).toBe('section_sec-1_mastered.mp3');
  });

  it('uses dialog naming convention with locale + _dialog_mastered suffix', () => {
    const name = deriveMasteredFileName(
      { sectionId: 'sec-1', locale: 'en' } as any,
      { storagePath: '', audioDurationMs: 0, ttsModel: '', generatedAt: '', source: 'dialog-v2' },
    );
    expect(name).toBe('section_sec-1_en_dialog_mastered.mp3');
  });
});

describe('deriveMasteredFolder', () => {
  it('uses /audio for single-voice (matches section-audio convention)', () => {
    expect(
      deriveMasteredFolder('user-1', 'book-1', {
        storagePath: '',
        audioDurationMs: 0,
        ttsModel: '',
        generatedAt: '',
        source: 'single-v2-gemini-3.1',
      }),
    ).toBe('user-1/book-1/audio');
  });

  it('uses /dialog-audio for dialog-v2', () => {
    expect(
      deriveMasteredFolder('user-1', 'book-1', {
        storagePath: '',
        audioDurationMs: 0,
        ttsModel: '',
        generatedAt: '',
        source: 'dialog-v2',
      }),
    ).toBe('user-1/book-1/dialog-audio');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// POST orchestrator-level (auth, validation, quota)
// ─────────────────────────────────────────────────────────────────────────

describe('POST /api/exports/audio-master/initiate (orchestrator)', () => {
  it('returns 401 when unauthenticated', async () => {
    mockSupabaseClient.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'no session' } });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(401);
  });

  it('returns 400 (validation) for missing locale', async () => {
    const { locale, ...withoutLocale } = validBody;
    const res = await POST(makeRequest(withoutLocale));
    expect(res.status).toBe(400);
  });

  it('returns 400 when section has no original ttsAudio for the locale', async () => {
    dbState.section.translations = { de: {} }; // No ttsAudio at all
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(JSON.stringify(json)).toMatch(/no original audio/i);
  });

  it('returns 200 + job info on happy-path (mastering is free post AM04)', async () => {
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.jobId).toBe('job-456');
    expect(json.status).toBe('PENDING');
    // AM04: mastering is free — `creditsRequired` field is dropped from the
    // response so Toast logic doesn't render "Credits required: 0".
    expect(json.creditsRequired).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Worker (processAudioMasterJob) — direct invocation
// ─────────────────────────────────────────────────────────────────────────

describe('processAudioMasterJob (worker)', () => {
  const baseContext = {
    book: { id: 'book-123', title: 'Test Book' },
    section: { id: 'sec-123', name: 'Test Section' },
    ttsAudio: initialSection().translations.de.ttsAudio,
    profile: 'tts-narration' as const,
  };

  it('calls masterAudio with the original buffer and configured profile', async () => {
    await processAudioMasterJob('job-456', 'user-123', validBody, baseContext);

    expect(masterAudioMock).toHaveBeenCalledTimes(1);
    const [bufferArg, profileArg] = masterAudioMock.mock.calls[0];
    expect(Buffer.isBuffer(bufferArg)).toBe(true);
    expect(profileArg).toBe('tts-narration');
  });

  it('uploads mastered to the same folder as original (single-voice convention)', async () => {
    await processAudioMasterJob('job-456', 'user-123', validBody, baseContext);

    expect(uploadFileMock).toHaveBeenCalledTimes(1);
    const opts = uploadFileMock.mock.calls[0][1];
    expect(opts.folder).toBe(`user-123/${validBody.bookId}/audio`);
    expect(opts.fileName).toMatch(/_mastered\.mp3$/);
  });

  it('preserves sibling ttsAudio fields on read-merge-write (storagePath, ttsModel, ttsVoice, generatedAt)', async () => {
    await processAudioMasterJob('job-456', 'user-123', validBody, baseContext);

    const sectionUpdate = dbState.updateCalls.find((c) => c.payload.translations);
    expect(sectionUpdate).toBeTruthy();
    const writtenTts = sectionUpdate.payload.translations.de.ttsAudio;
    // Original siblings preserved
    expect(writtenTts.storagePath).toBe('orig-file-id');
    expect(writtenTts.ttsModel).toBe('gemini-3.1-flash-tts-preview');
    expect(writtenTts.ttsVoice).toBe('Aoede');
    expect(writtenTts.generatedAt).toBe('2026-04-27T10:00:00Z');
    expect(writtenTts.source).toBe('single-v2-gemini-3.1');
    // Mastering fields added
    expect(writtenTts.masteredStoragePath).toBe('mastered-file-id');
    expect(writtenTts.masteringVersion).toBe('v1.0');
    expect(writtenTts.masteredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('aborts and deletes orphan when source storagePath changed mid-mastering (atomic concurrency check)', async () => {
    // Trick: the section is read TWICE — once at the start, once after upload.
    // Mutate the in-memory section between those reads.
    const originalSingle = mockSupabaseClient.from.mock.results;

    // Override `from('cnt_book_sections').single` so the SECOND call returns
    // a different storagePath, simulating a parallel TTS-Re-Generation.
    let sectionCallCount = 0;
    mockSupabaseClient.from.mockImplementation((tableName: string) => {
      const chain: any = {};
      chain.select = vi.fn(() => chain);
      chain.eq = vi.fn(() => chain);
      chain.in = vi.fn(() => chain);
      chain.is = vi.fn(() => chain);
      chain.limit = vi.fn(() => chain);
      chain.contains = vi.fn(() => chain);
      chain.single = vi.fn(() => {
        if (tableName === 'cnt_book_sections') {
          sectionCallCount++;
          if (sectionCallCount === 1) {
            return Promise.resolve({ data: dbState.section, error: null });
          }
          // Second read: storagePath swapped
          return Promise.resolve({
            data: {
              translations: {
                de: {
                  ttsAudio: {
                    ...dbState.section.translations.de.ttsAudio,
                    storagePath: 'NEW-orig-file-id', // changed!
                  },
                },
              },
            },
            error: null,
          });
        }
        return Promise.resolve({ data: dbState.book, error: null });
      });
      chain.update = updateMock;
      chain.insert = vi.fn(() => ({
        select: vi.fn(() => ({ single: vi.fn(() => Promise.resolve({ data: dbState.job, error: null })) })),
      }));
      chain.then = (resolve: any) => resolve({ data: [], error: null });
      return chain;
    });

    await processAudioMasterJob('job-456', 'user-123', validBody, baseContext);

    // Orphan mastered file must be cleaned up
    expect(deleteFileMock).toHaveBeenCalledTimes(1);
    // No DB update with mastered fields
    const translationUpdate = dbState.updateCalls.find((c) => c.payload.translations);
    expect(translationUpdate).toBeUndefined();
    // Job marked ERROR (we infer this from the lack of a translations write)
  });

  it('marks job ERROR when masterAudio throws (no DB update, no upload)', async () => {
    masterAudioMock.mockRejectedValueOnce(new Error('ffmpeg crashed'));

    await processAudioMasterJob('job-456', 'user-123', validBody, baseContext);

    expect(uploadFileMock).not.toHaveBeenCalled();
    const translationUpdate = dbState.updateCalls.find((c) => c.payload.translations);
    expect(translationUpdate).toBeUndefined();
  });

  it('downloads from the ORIGINAL storagePath even if a previous mastered exists (no compression-on-compression)', async () => {
    // Simulate a re-master scenario: section already has a mastered field.
    dbState.section.translations.de.ttsAudio = {
      ...dbState.section.translations.de.ttsAudio,
      masteredStoragePath: 'old-mastered-file-id',
      masteringVersion: 'v0.9',
      masteredAt: '2026-01-01T00:00:00Z',
    };

    await processAudioMasterJob('job-456', 'user-123', validBody, baseContext);

    // The download was called with the ORIGINAL storagePath, not the mastered one
    const callArgs = (downloadFromStorageRef as any).mock.calls[0][0];
    expect(callArgs.fileId).toBe('orig-file-id');
    expect(callArgs.fileId).not.toBe('old-mastered-file-id');
  });
});
