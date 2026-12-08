// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * ExportJobOrchestrator — Google Drive pre-flight gate
 *
 * The orchestrator must block an export with a coded 403 (+ X-GDrive-Reconnect
 * header) when Google Drive is the storage backend but the user's token is not
 * usable (missing/expired/scope-less). This runs BEFORE request parsing and the
 * quota gate, so blocking costs zero credits.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { z } from 'zod';

const mockGetUser = vi.fn();
const mockSingle = vi.fn();
const mockGetValidToken = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({ single: mockSingle })),
        })),
      })),
    })),
  })),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidTokenWithLiveCheck: (...args: unknown[]) => mockGetValidToken(...args),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const VALID_BOOK_ID = '123e4567-e89b-12d3-a456-426614174000';

function makeRequest() {
  return new NextRequest('http://localhost/api/exports/pdf/initiate', {
    method: 'POST',
    body: JSON.stringify({ bookId: VALID_BOOK_ID }),
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeConfig() {
  return {
    exportType: 'pdf',
    requestSchema: z.object({ bookId: z.string().uuid() }),
    jobPayload: vi.fn(() => ({})),
    duplicateFilters: vi.fn(() => ({})),
    processJob: vi.fn().mockResolvedValue(undefined),
    buildResponse: vi.fn(() => ({ success: true, jobId: 'x', status: 'PENDING', message: '' })),
    logPrefix: 'TEST',
  };
}

describe('ExportJobOrchestrator — GDrive pre-flight gate', () => {
  const ORIGINAL_PROVIDER = process.env.NEXT_PUBLIC_STORAGE_PROVIDER;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  });

  afterEach(() => {
    if (ORIGINAL_PROVIDER === undefined) delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    else process.env.NEXT_PUBLIC_STORAGE_PROVIDER = ORIGINAL_PROVIDER;
  });

  it('returns 403 GDRIVE_RECONNECT_REQUIRED + header when token is unusable', async () => {
    process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'google_drive';
    mockGetValidToken.mockResolvedValue(null); // expired / revoked / scope-less

    const { ExportJobOrchestrator } = await import('@/lib/services/exports/ExportJobOrchestrator');
    const orchestrator = new ExportJobOrchestrator(makeConfig());

    const response = await orchestrator.handle(makeRequest());

    expect(response.status).toBe(403);
    expect(response.headers.get('X-GDrive-Reconnect')).toBe('required');

    const body = await response.json();
    expect(body.error.code).toBe('GDRIVE_RECONNECT_REQUIRED');

    // Blocked before book ownership / quota — no DB read for the book.
    expect(mockSingle).not.toHaveBeenCalled();
  });

  it('passes the gate when the token is valid', async () => {
    process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'google_drive';
    mockGetValidToken.mockResolvedValue('valid-access-token');
    // Book lookup fails afterwards → 404, proving we moved PAST the GDrive gate.
    mockSingle.mockResolvedValue({ data: null, error: { message: 'not found' } });

    const { ExportJobOrchestrator } = await import('@/lib/services/exports/ExportJobOrchestrator');
    const orchestrator = new ExportJobOrchestrator(makeConfig());

    const response = await orchestrator.handle(makeRequest());

    expect(mockGetValidToken).toHaveBeenCalledWith(expect.anything(), 'user-1', 'google');
    expect(response.status).not.toBe(403);
  });

  it('gates a fresh clone without NEXT_PUBLIC_STORAGE_PROVIDER (default is google_drive)', async () => {
    // Regression: the orchestrator used to fall back to 'supabase' here, skip the
    // gate, reserve credits and run the paid worker into the removed adapter.
    delete process.env.NEXT_PUBLIC_STORAGE_PROVIDER;
    mockGetValidToken.mockResolvedValue(null);

    const { ExportJobOrchestrator } = await import('@/lib/services/exports/ExportJobOrchestrator');
    const orchestrator = new ExportJobOrchestrator(makeConfig());

    const response = await orchestrator.handle(makeRequest());

    expect(mockGetValidToken).toHaveBeenCalledWith(expect.anything(), 'user-1', 'google');
    expect(response.status).toBe(403);
    expect(response.headers.get('X-GDrive-Reconnect')).toBe('required');
    expect(mockSingle).not.toHaveBeenCalled();
  });

  it('refuses the removed supabase provider before any work', async () => {
    process.env.NEXT_PUBLIC_STORAGE_PROVIDER = 'supabase';
    const config = makeConfig();

    const { ExportJobOrchestrator } = await import('@/lib/services/exports/ExportJobOrchestrator');
    const { logger } = await import('@/lib/logging');
    const orchestrator = new ExportJobOrchestrator(config);

    const response = await orchestrator.handle(makeRequest());

    expect(response.status).toBe(500);
    expect(mockGetValidToken).not.toHaveBeenCalled();
    expect(mockSingle).not.toHaveBeenCalled();
    expect(config.processJob).not.toHaveBeenCalled();
    // The operator sees why in the server log, not a generic adapter failure.
    expect(logger.error).toHaveBeenCalledWith(
      'Initiate error',
      expect.objectContaining({ error: expect.stringMatching(/NEXT_PUBLIC_STORAGE_PROVIDER.*supabase.*removed/i) }),
    );
  });
});
