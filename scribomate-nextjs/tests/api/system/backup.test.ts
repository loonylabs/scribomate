import { describe, test, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/services/backup/backupService', () => ({
  runBackup: vi.fn(),
}));

vi.stubEnv('BACKUP_CRON_SECRET', 'test-secret');

import { POST } from '@/app/api/system/backup/route';
import { runBackup } from '@/lib/services/backup/backupService';

function createRequest(authHeader?: string): NextRequest {
  const headers = new Headers();
  if (authHeader) headers.set('authorization', authHeader);
  return new NextRequest('http://localhost:3000/api/system/backup', {
    method: 'POST',
    headers,
  });
}

describe('POST /api/system/backup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('rejects requests without valid cron secret', async () => {
    const response = await POST(createRequest('Bearer wrong-secret'));
    expect(response.status).toBe(401);
  });

  test('rejects requests without authorization header', async () => {
    const response = await POST(createRequest());
    expect(response.status).toBe(401);
  });

  test('returns 200 on successful backup', async () => {
    vi.mocked(runBackup).mockResolvedValue({
      success: true,
      fileName: 'backup_2026-03-07_12-00.dump.gpg',
      fileSizeBytes: 1024,
      durationSeconds: 5.5,
      storageTarget: 'railway',
    });

    const response = await POST(createRequest('Bearer test-secret'));
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.fileName).toBe('backup_2026-03-07_12-00.dump.gpg');
  });

  test('returns 500 on failed backup', async () => {
    vi.mocked(runBackup).mockResolvedValue({
      success: false,
      fileName: '',
      fileSizeBytes: 0,
      durationSeconds: 1.0,
      storageTarget: null,
      error: 'pg_dump failed',
    });

    const response = await POST(createRequest('Bearer test-secret'));
    expect(response.status).toBe(500);

    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe('pg_dump failed');
  });
});
