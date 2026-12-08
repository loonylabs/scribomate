// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/section-audio/dialog — access gate.
 *
 * The dialog render runs on ElevenLabs v3 (cfg_models.required_role = 'admin', non-EU,
 * meant for admins only). The UI hides it from
 * normal users, but a UI gate is no gate: the route itself must refuse a non-admin
 * BEFORE any section text is loaded or sent to the provider.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ModelAccessError } from '@/lib/api/auth';
import { DIALOG_TTS_MODEL } from '@/lib/voice/constants';

const mockFrom = vi.fn();
const mockSupabaseClient = {
  auth: { getUser: vi.fn(() => Promise.resolve({ data: { user: { id: 'user-123' } }, error: null })) },
  from: mockFrom,
};
const mockCreateExportServiceClient = vi.fn();
const mockValidateModelAccess = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(() => Promise.resolve(mockSupabaseClient)) }));
vi.mock('@/lib/api/validateModelAccess', () => ({ validateModelAccess: (...a) => mockValidateModelAccess(...a) }));
vi.mock('@/lib/logging', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/services/exports/ExportJobOrchestrator', async (orig) => ({
  ...(await orig()),
  createExportServiceClient: (...a) => mockCreateExportServiceClient(...a),
}));

import { POST } from '@/app/api/exports/section-audio/dialog/route';

const request = (body: unknown) =>
  new NextRequest('http://localhost/api/exports/section-audio/dialog', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });

describe('section-audio/dialog access gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
  });

  it('refuses a user without the role for the dialog model — before loading or sending anything', async () => {
    mockValidateModelAccess.mockRejectedValue(new ModelAccessError(DIALOG_TTS_MODEL));

    const res = await POST(request({ sectionId: '11111111-1111-4111-8111-111111111111' }));

    expect(res.status).toBe(403);
    expect(mockValidateModelAccess).toHaveBeenCalledWith(DIALOG_TTS_MODEL, 'user-123');
    expect(mockFrom).not.toHaveBeenCalled(); // no section text read
    expect(mockCreateExportServiceClient).not.toHaveBeenCalled(); // no job created, nothing synthesised
  });

  it('still answers 401 for an anonymous caller (no role lookup needed)', async () => {
    mockSupabaseClient.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await POST(request({ sectionId: '11111111-1111-4111-8111-111111111111' }));
    expect(res.status).toBe(401);
    expect(mockValidateModelAccess).not.toHaveBeenCalled();
  });

  it('lets an authorised user through the gate (an invalid body then fails validation, not access)', async () => {
    mockValidateModelAccess.mockResolvedValue(undefined);
    const res = await POST(request({ notASection: true }));
    expect(res.status).toBe(400);
    expect(mockValidateModelAccess).toHaveBeenCalledWith(DIALOG_TTS_MODEL, 'user-123');
  });
});
