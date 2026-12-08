/**
 * Tests for the KeywordRefreshService (Story kwi04).
 *
 * We mock all three adapters + the admin Supabase client so the
 * service can be exercised without any network or DB.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock adapters BEFORE importing the service. vi.hoisted keeps these
// references valid inside vi.mock factories (hoisting limitation).
const { mockYt, mockSpotify, mockItunes } = vi.hoisted(() => ({
  mockYt: vi.fn(),
  mockSpotify: vi.fn(),
  mockItunes: vi.fn(),
}));

vi.mock('@/lib/keyword-intelligence/adapters/YouTubeAutocompleteAdapter', () => ({
  YouTubeAutocompleteAdapter: class {
    readonly platform = 'youtube' as const;
    fetchSuggestions = mockYt;
  },
}));

vi.mock('@/lib/keyword-intelligence/adapters/SpotifyAdapter', () => ({
  SpotifyAdapter: class {
    readonly platform = 'spotify' as const;
    fetchSuggestions = mockSpotify;
  },
}));

vi.mock('@/lib/keyword-intelligence/adapters/iTunesAdapter', () => ({
  ITunesAdapter: class {
    readonly platform = 'itunes' as const;
    fetchSuggestions = mockItunes;
  },
}));

const { mockAdminClient } = vi.hoisted(() => ({
  mockAdminClient: { from: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => mockAdminClient),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { runRefresh, ConcurrentRunError } from '@/lib/keyword-intelligence/refreshService';

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

/**
 * Build a mock query-builder that supports the chains used by the
 * refresh service. `mode` controls which branch the mock simulates:
 *
 *   - 'running-runs'   → concurrency-guard sees a running row
 *   - 'no-running'     → concurrency-guard returns empty
 *   - 'insert-run'     → create-run-row returns a fresh row
 *   - 'stale-keywords' → loadStaleKeywords returns a list
 *   - 'update-run'     → finish-run update succeeds
 *   - 'upsert-kw'      → per-keyword upsert succeeds
 */
function buildSupabaseMock(config: {
  runningRuns?: Array<{ id: string; started_at: string }>;
  staleKeywords?: Array<{ keyword: string; language: string }>;
  keywordUpsertError?: string | null;
}) {
  const runRow = {
    id: 'run-xyz',
    started_at: new Date().toISOString(),
    finished_at: null,
    total_processed: 0,
    total_failed: 0,
    trigger: 'cron',
    status: 'running',
    error_summary: null,
  };

  const from = vi.fn((table: string) => {
    if (table === 'seo_refresh_runs') {
      return {
        // Concurrency guard chain: .select().eq().gte().limit()
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        gte: vi.fn(() => ({
          limit: vi.fn().mockResolvedValue({
            data: config.runningRuns ?? [],
            error: null,
          }),
        })),
        // Create run chain: .insert().select().single()
        insert: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: runRow, error: null }),
          })),
        })),
        // Finish run chain: .update().eq()
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      };
    }
    if (table === 'seo_keyword_signals') {
      return {
        // Load stale: .select().lt().order().limit()
        select: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: config.staleKeywords ?? [],
          error: null,
        }),
        // Per-keyword upsert: .upsert()
        upsert: vi.fn().mockResolvedValue({
          data: null,
          error: config.keywordUpsertError ? { message: config.keywordUpsertError } : null,
        }),
      };
    }
    return {};
  });

  mockAdminClient.from = from as typeof mockAdminClient.from;
  return { from, runRow };
}

// Shorter adapter-response helpers.
function emptyResult(platform: 'youtube' | 'spotify' | 'itunes') {
  return { platform, suggestions: [] };
}

function ytResult(keyword: string, rank: number) {
  return {
    platform: 'youtube' as const,
    suggestions: [{ keyword, rank }],
  };
}

// ----------------------------------------------------------------------------
// Suite
// ----------------------------------------------------------------------------

describe('runRefresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Zero-delay sleeps in tests — otherwise each keyword adds 1s wall time.
    vi.stubGlobal('setTimeout', (fn: () => void) => {
      fn();
      return 0 as unknown as NodeJS.Timeout;
    });
    // Default adapter responses: empty (overridden per test as needed).
    mockYt.mockResolvedValue(emptyResult('youtube'));
    mockSpotify.mockResolvedValue(emptyResult('spotify'));
    mockItunes.mockResolvedValue(emptyResult('itunes'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('throws ConcurrentRunError when another run is in progress', async () => {
    buildSupabaseMock({
      runningRuns: [{ id: 'already-running', started_at: new Date().toISOString() }],
    });

    await expect(runRefresh({ trigger: 'cron' })).rejects.toThrow(ConcurrentRunError);
  });

  it('returns success summary when no stale keywords found', async () => {
    buildSupabaseMock({ staleKeywords: [] });

    const summary = await runRefresh({ trigger: 'cron' });
    expect(summary.runId).toBe('run-xyz');
    expect(summary.processed).toBe(0);
    expect(summary.failed).toBe(0);
    expect(summary.status).toBe('success');
    expect(summary.timedOut).toBe(false);
  });

  it('processes stale keywords and returns processed count', async () => {
    buildSupabaseMock({
      staleKeywords: [
        { keyword: 'drache', language: 'de' },
        { keyword: 'einhorn', language: 'de' },
      ],
    });

    mockYt.mockImplementation((kw: string) =>
      Promise.resolve(ytResult(kw, 1))
    );

    const summary = await runRefresh({ trigger: 'cron' });
    expect(summary.processed).toBe(2);
    expect(summary.failed).toBe(0);
    expect(summary.status).toBe('success');
  });

  it('counts failures separately when the upsert errors for one keyword', async () => {
    buildSupabaseMock({
      staleKeywords: [
        { keyword: 'drache', language: 'de' },
        { keyword: 'einhorn', language: 'de' },
      ],
      keywordUpsertError: 'boom',
    });

    const summary = await runRefresh({ trigger: 'cron' });
    expect(summary.processed).toBe(0);
    expect(summary.failed).toBe(2);
    expect(summary.status).toBe('failed');
  });

  it('partial status when some keywords processed and some failed', async () => {
    // Use two separate upsert-mocks: success then failure.
    const upsertSpy = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } });

    const from = vi.fn((table: string) => {
      if (table === 'seo_refresh_runs') {
        const runRow = {
          id: 'run-xyz',
          trigger: 'cron',
          status: 'running',
          started_at: new Date().toISOString(),
        };
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          gte: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({ data: runRow, error: null }),
            })),
          })),
          update: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: null, error: null }),
          })),
        };
      }
      return {
        select: vi.fn().mockReturnThis(),
        lt: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: [
            { keyword: 'a', language: 'de' },
            { keyword: 'b', language: 'de' },
          ],
          error: null,
        }),
        upsert: upsertSpy,
      };
    });
    mockAdminClient.from = from as typeof mockAdminClient.from;

    const summary = await runRefresh({ trigger: 'cron' });
    expect(summary.processed).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.status).toBe('partial');
  });

  it('does not crash when one adapter rejects (other platforms still write)', async () => {
    buildSupabaseMock({
      staleKeywords: [{ keyword: 'fee', language: 'de' }],
    });

    mockYt.mockResolvedValue(ytResult('fee', 1));
    mockSpotify.mockRejectedValue(new Error('spotify 503'));
    // iTunes stays on default (empty result).

    const summary = await runRefresh({ trigger: 'cron' });
    expect(summary.processed).toBe(1);
    expect(summary.failed).toBe(0);
  });
});
