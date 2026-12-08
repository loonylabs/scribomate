import { describe, test, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockSelect = vi.fn();
const mockOrder = vi.fn();
const mockLimit = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: mockSelect,
    })),
  })),
}));

vi.stubEnv('BACKUP_CRON_SECRET', 'test-secret');
vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://test.supabase.co');
vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-key');

import { GET } from '@/app/api/system/backup/status/route';

function createRequest(authHeader?: string): NextRequest {
  const headers = new Headers();
  if (authHeader) headers.set('authorization', authHeader);
  return new NextRequest('http://localhost:3000/api/system/backup/status', {
    method: 'GET',
    headers,
  });
}

function setupMockChain(data: unknown[] | null, error: unknown = null) {
  mockLimit.mockResolvedValue({ data, error });
  mockOrder.mockReturnValue({ limit: mockLimit });
  mockSelect.mockReturnValue({ order: mockOrder });
}

describe('GET /api/system/backup/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('rejects unauthorized requests', async () => {
    const response = await GET(createRequest('Bearer wrong'));
    expect(response.status).toBe(401);
  });

  test('rejects requests without auth header', async () => {
    const response = await GET(createRequest());
    expect(response.status).toBe(401);
  });

  test('returns healthy when recent backups succeed', async () => {
    setupMockChain([
      { id: '1', status: 'success', completed_at: '2026-03-07T12:00:00Z', storage_target: 'both' },
      { id: '2', status: 'success', completed_at: '2026-03-07T06:00:00Z', storage_target: 'railway' },
    ]);

    const response = await GET(createRequest('Bearer test-secret'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.healthy).toBe(true);
    expect(body.lastSuccessfulBackup).toBe('2026-03-07T12:00:00Z');
    expect(body.stats.failures).toBe(0);
    expect(body.stats.totalRecent).toBe(2);
  });

  test('returns unhealthy when failures exist', async () => {
    setupMockChain([
      { id: '1', status: 'failure', completed_at: '2026-03-07T12:00:00Z', error_message: 'pg_dump failed' },
      { id: '2', status: 'success', completed_at: '2026-03-07T06:00:00Z', storage_target: 'railway' },
    ]);

    const response = await GET(createRequest('Bearer test-secret'));
    const body = await response.json();

    expect(body.healthy).toBe(false);
    expect(body.stats.failures).toBe(1);
  });

  test('returns unhealthy when no successful backups', async () => {
    setupMockChain([]);

    const response = await GET(createRequest('Bearer test-secret'));
    const body = await response.json();

    expect(body.healthy).toBe(false);
    expect(body.lastSuccessfulBackup).toBeNull();
  });

  test('returns 500 on database error', async () => {
    setupMockChain(null, { message: 'DB error' });

    const response = await GET(createRequest('Bearer test-secret'));
    expect(response.status).toBe(500);
  });
});
