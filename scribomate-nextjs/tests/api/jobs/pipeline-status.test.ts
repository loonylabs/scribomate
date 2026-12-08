/**
 * R42 / lj02 — API tests for GET /api/jobs/pipeline/[id]/status
 *
 * Same shape as llm-status.test, plus coverage for the
 * `?include_children=true` query param.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/auth', async () => {
  const actual = await vi.importActual<object>('@/lib/api/auth');
  return {
    ...actual,
    requireAuthWithClient: vi.fn(),
  };
});

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { requireAuthWithClient, AuthenticationError } from '@/lib/api/auth';
import { GET } from '@/app/api/jobs/pipeline/[id]/status/route';

const mockRequireAuth = vi.mocked(requireAuthWithClient);

function makePipelineChain(finalResult: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq']) {
    (chain as Record<string, unknown>)[method] = vi.fn().mockReturnValue(chain);
  }
  (chain as Record<string, unknown>).maybeSingle = vi.fn().mockResolvedValue(finalResult);
  return chain;
}

function makeChildrenChain(finalResult: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order']) {
    (chain as Record<string, unknown>)[method] = vi.fn().mockReturnValue(chain);
  }
  // The route awaits the chain directly via `.then` (PromiseLike)
  (chain as { then: (cb: (v: unknown) => unknown) => Promise<unknown> }).then = (cb) =>
    Promise.resolve(finalResult).then(cb);
  return chain;
}

function makeRequest(includeChildren = false): NextRequest {
  const url = `http://localhost/api/jobs/pipeline/abc/status${includeChildren ? '?include_children=true' : ''}`;
  return new NextRequest(url, { method: 'GET' });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/jobs/pipeline/[id]/status', () => {
  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValueOnce(new AuthenticationError());

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(401);
  });

  it('returns 400 for invalid UUID', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: {} as never,
    });

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: 'not-uuid' }),
    });

    expect(response.status).toBe(400);
  });

  it('returns 404 when pipeline is not found', async () => {
    const chainMock = makePipelineChain({ data: null, error: null });
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: { from: vi.fn().mockReturnValue(chainMock) } as never,
    });

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(404);
  });

  it('returns the pipeline without children by default', async () => {
    const pipelineRow = {
      id: '11111111-1111-1111-1111-111111111111',
      user_id: 'user-1',
      status: 'running',
      kind: 'whiteboard-full',
      progress_percent: 50,
    };
    const chainMock = makePipelineChain({ data: pipelineRow, error: null });
    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: { from: vi.fn().mockReturnValue(chainMock) } as never,
    });

    const response = await GET(makeRequest(false), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data).toEqual(pipelineRow);
    expect(json.data.children).toBeUndefined();
  });

  it('returns the pipeline with children when ?include_children=true', async () => {
    const pipelineRow = {
      id: '11111111-1111-1111-1111-111111111111',
      user_id: 'user-1',
      status: 'completed',
      kind: 'whiteboard-full',
    };
    const childRows = [
      { id: 'child-1', use_case: 'generate-whiteboard-story-section', status: 'completed' },
      { id: 'child-2', use_case: 'generate-whiteboard-story-section', status: 'completed' },
    ];
    const exportChildRows: unknown[] = [];

    const pipelineChain = makePipelineChain({ data: pipelineRow, error: null });
    const childrenChain = makeChildrenChain({ data: childRows, error: null });
    const exportChildrenChain = makeChildrenChain({ data: exportChildRows, error: null });

    const fromMock = vi.fn().mockImplementation((table: string) => {
      if (table === 'sys_jobs_pipeline') return pipelineChain;
      if (table === 'sys_jobs_llm') return childrenChain;
      if (table === 'sys_jobs_export') return exportChildrenChain;
      throw new Error('Unexpected table: ' + table);
    });

    mockRequireAuth.mockResolvedValueOnce({
      user: { id: 'user-1' },
      supabase: { from: fromMock } as never,
    });

    const response = await GET(makeRequest(true), {
      params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }),
    });

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data.id).toBe(pipelineRow.id);
    expect(json.data.children).toEqual(childRows);
    expect(json.data.exportChildren).toEqual(exportChildRows);
  });
});
