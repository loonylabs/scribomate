// @vitest-environment node
/**
 * POST /api/exports/initiate — API tests
 *
 * Rewritten 2026-08-26. What stood here before did not test the route: one case
 * fetched a real dev server on port 3000 and asserted only `toBeDefined()`, and
 * nine others built an object literal and asserted against its own fields —
 * `expect(402).toBe(402)`, `expect(5000 >= 1000).toBe(true)`. Eleven of twelve
 * tests could not fail for any change to the code they claimed to cover, on a
 * route that deducts 1000 credits per export.
 *
 * These call the real handler with mocked dependencies and assert what the
 * gates actually return: the schema, ownership, the credit gate and the
 * duplicate guard.
 *
 * @updated ER02 - credit check and deduction
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';

// A real v4 UUID: zod checks the version nibble (3rd group) and the variant
// nibble (4th group must be 8/9/a/b), not just the 8-4-4-4-12 shape.
const VALID_BOOK_ID = '11111111-2222-4333-8444-555555555555';

/** Rows the mocked Supabase client hands back, per test. */
let bookRow: { data: unknown; error: unknown };
let duplicateRows: { data: unknown[]; error: unknown };
let insertedJob: Record<string, unknown> | null;
let quota: { creditsRemaining: number };
let gdriveToken: string | null;

/**
 * Chainable query stub. The orchestrator keeps calling `.eq()` on the duplicate
 * query *after* `.limit(1)` (the filters come from a config object, so their
 * column names are only known at runtime) and then awaits the builder itself —
 * so every link has to return something that is both chainable and thenable.
 */
function queryStub(result: { data: unknown; error: unknown }) {
  const q: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'in', 'is', 'limit', 'contains', 'order', 'update']) {
    q[method] = vi.fn(() => q);
  }
  q.single = vi.fn(() => Promise.resolve(result));
  q.maybeSingle = vi.fn(() => Promise.resolve(result));
  q.then = (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
    Promise.resolve(result).then(onOk, onErr);
  return q;
}

const mockSupabaseClient = {
  auth: {
    getUser: vi.fn(() =>
      Promise.resolve({ data: { user: { id: 'user-123' } }, error: null }),
    ),
  },
  from: vi.fn((table: string) => {
    if (table === 'cnt_books') return queryStub(bookRow);

    // sys_jobs_export serves two purposes: the duplicate lookup and the insert.
    const stub = queryStub(duplicateRows) as Record<string, unknown>;
    stub.insert = vi.fn((payload: Record<string, unknown>) => {
      insertedJob = payload;
      return queryStub({ data: { id: 'job-123' }, error: null });
    });
    return stub;
  }),
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve(mockSupabaseClient)),
}));

// The service-role client is only reached by stale-job recovery and the worker.
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockSupabaseClient),
}));

vi.mock('@/lib/quota', () => ({
  checkUserQuota: vi.fn(() => Promise.resolve(quota)),
}));

vi.mock('@/lib/services/pdfExport.service', () => ({
  pdfExportService: {
    estimateBookPDFSize: vi.fn(() => Promise.resolve(1024 * 1024)),
    generateBookPDF: vi.fn(() => Promise.resolve(Buffer.from('pdf'))),
  },
}));

vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn(() => ({
    logUsageAndDeductCredits: vi.fn(() => Promise.resolve({ success: true })),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Storage runs on Google Drive here, so the orchestrator live-checks the OAuth
// token before anything else — without this every case below answers 403.
vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidTokenWithLiveCheck: vi.fn(() => Promise.resolve(gdriveToken)),
}));

import { POST } from '@/app/api/exports/initiate/route';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/exports/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/exports/initiate', () => {
  beforeEach(() => {
    // Pin the storage provider so a value in .env.local (loaded by tests/setup.ts) cannot
    // change the outcome. Unset now means google_drive too (readStorageConfig); before that
    // the orchestrator fell back to 'supabase' and skipped the Drive-token gate below.
    vi.stubEnv('NEXT_PUBLIC_STORAGE_PROVIDER', 'google_drive');
    vi.clearAllMocks();
    bookRow = { data: { id: VALID_BOOK_ID, title: 'Test Book' }, error: null };
    duplicateRows = { data: [], error: null };
    insertedJob = null;
    quota = { creditsRemaining: 5000 };
    gdriveToken = 'valid-token';
    vi.mocked(getValidTokenWithLiveCheck).mockImplementation(() =>
      Promise.resolve(gdriveToken as never),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('blocks with 403 before the quota gate when the Drive token is unusable', async () => {
    // Blocking here costs zero credits — the point of doing it before the gate.
    gdriveToken = null;

    const response = await POST(post({ bookId: VALID_BOOK_ID, exportType: 'pdf' }));

    expect(response.status).toBe(403);
    expect(insertedJob).toBeNull();
  });

  it('rejects a bookId that is not a UUID with 400', async () => {
    // The schema demands a uuid. 'book-123' — what the previous version of this
    // file posted — never reaches the book lookup.
    const response = await POST(post({ bookId: 'book-123', exportType: 'pdf' }));

    expect(response.status).toBe(400);
    expect(mockSupabaseClient.from).not.toHaveBeenCalledWith('cnt_books');
  });

  it('returns 404 when the book is not the caller’s', async () => {
    bookRow = { data: null, error: { message: 'No rows' } };

    const response = await POST(post({ bookId: VALID_BOOK_ID, exportType: 'pdf' }));

    expect(response.status).toBe(404);
  });

  it('returns 402 with both credit numbers when the balance is short', async () => {
    quota = { creditsRemaining: 500 }; // PDF costs 1000

    const response = await POST(post({ bookId: VALID_BOOK_ID, exportType: 'pdf' }));
    const body = await response.json();

    expect(response.status).toBe(402);
    expect(body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(body.error.details.creditsRequired).toBe(EXPORT_CONFIG.pricing.pdf.credits);
    expect(body.error.details.creditsRemaining).toBe(500);
    expect(insertedJob, 'no job may be created when credits are short').toBeNull();
  });

  it('returns 409 while another export for the same book is running', async () => {
    duplicateRows = {
      data: [{ id: 'existing-job', status: 'PROCESSING', started_at: new Date().toISOString() }],
      error: null,
    };

    const response = await POST(post({ bookId: VALID_BOOK_ID, exportType: 'pdf' }));

    expect(response.status).toBe(409);
    expect(insertedJob, 'the duplicate guard must run before the insert').toBeNull();
  });

  it('creates a PENDING job and never sets expires_at (GDS01)', async () => {
    const response = await POST(post({ bookId: VALID_BOOK_ID, exportType: 'pdf' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.jobId).toBe('job-123');
    expect(body.creditsRequired).toBe(EXPORT_CONFIG.pricing.pdf.credits);

    expect(insertedJob).toMatchObject({
      user_id: 'user-123',
      book_id: VALID_BOOK_ID,
      export_type: 'pdf',
      status: 'PENDING',
    });
    // Exports stopped expiring with GDS01. Two suites asserted this with
    // `expect(true).toBe(true)`; here it is read off the actual insert payload.
    expect(insertedJob).not.toHaveProperty('expires_at');
  });

  describe('Credit configuration (ER02)', () => {
    it('prices a PDF export at 1000 credits', () => {
      expect(EXPORT_CONFIG.pricing.pdf.credits).toBe(1000);
    });

    it('carries no retention window any more (GDS01)', () => {
      expect(EXPORT_CONFIG).not.toHaveProperty('retentionDays');
    });
  });
});
