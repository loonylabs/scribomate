// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/section-image-variant/initiate - Minimal API Tests
 *
 * Tests: Authentication, Schema validation, Model access rejection.
 * Follows EUM05 API test hardening pattern.
 *
 * @since EUM05 API Test Hardening
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── Chainable Supabase Mock ─────────────────────────────────────────────

const mockSupabaseClient = {
  auth: { getUser: vi.fn(() => Promise.resolve({ data: { user: { id: 'user-123' } }, error: null })) },
  from: vi.fn(() => {
    const chain: any = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    chain.in = vi.fn(() => chain);
    chain.is = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    chain.order = vi.fn(() => Promise.resolve({ data: [], error: null }));
    chain.contains = vi.fn(() => chain);
    chain.single = vi.fn(() => Promise.resolve({ data: { id: 'section-123', title: 'Test Book', name: 'Test Section' }, error: null }));
    chain.insert = vi.fn(() => { const ins: any = {}; ins.select = vi.fn(() => ins); ins.single = vi.fn(() => Promise.resolve({ data: { id: 'job-123' }, error: null })); return ins; });
    chain.update = vi.fn(() => chain);
    chain.then = (resolve: any) => resolve({ data: [], error: null });
    return chain;
  }),
};

// ── Mocks (BEFORE imports) ──────────────────────────────────────────────

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(() => Promise.resolve(mockSupabaseClient)) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => mockSupabaseClient) }));
vi.mock('@/lib/api/validateModelAccess', () => ({ validateModelAccess: vi.fn(() => Promise.resolve()) }));
vi.mock('@/lib/logging', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/quota', () => ({ checkUserQuota: vi.fn(() => Promise.resolve({ hasCredits: true, creditsRemaining: 10000 })) }));
vi.mock('@/services/quota/model-config.service', () => ({
  initializeModelConfigService: vi.fn(() => ({ getModelCost: vi.fn(() => Promise.resolve({ capabilities: {} })) })),
}));
vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn().mockImplementation(() => ({ logUsageAndDeductCredits: vi.fn(() => Promise.resolve({ creditsDeducted: 100 })) })),
}));
vi.mock('@/lib/services/exports/storageAuth', () => ({ resolveStorageAuth: vi.fn(() => Promise.resolve({ provider: 'supabase', token: null, aborted: false })) }));
vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => ({ uploadFile: vi.fn(() => Promise.resolve({ provider: 'supabase', path: 'test' })), getDownloadUrl: vi.fn(() => Promise.resolve('https://example.com/file')) })),
  withRetry: vi.fn(async (fn: () => any) => fn()),
  StorageAdapterError: class extends Error { code = ''; provider = ''; },
  getUserFriendlyErrorMessage: vi.fn((e: Error) => e.message),
}));
vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({ setStorageRef: vi.fn((metadata: any) => metadata) }));
vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({ getUserTokens: vi.fn(() => Promise.resolve({ access_token: 'mock', refresh_token: 'mock' })), getValidTokenWithLiveCheck: vi.fn(() => Promise.resolve('mock-access-token')) }));
vi.mock('@/lib/tti/ttiService', () => ({ generateImage: vi.fn(() => Promise.resolve({ signedUrl: 'https://example.com/img.png', storagePath: 'path.png', usage: { modelId: 'imagen-3.0' }, imageBase64: '' })) }));

// ── Imports (AFTER mocks) ───────────────────────────────────────────────

import { POST } from '@/app/api/exports/section-image-variant/initiate/route';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { ModelAccessError } from '@/lib/api/auth';

// ── Helpers ─────────────────────────────────────────────────────────────

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/exports/section-image-variant/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  bookId: '123e4567-e89b-12d3-a456-426614174000',
  sectionId: '123e4567-e89b-12d3-a456-426614174001',
  momentId: '123e4567-e89b-12d3-a456-426614174002',
  variationPrompt: 'Make the scene darker and more dramatic',
  sourceImageStoragePath: 'user-123/book-123/moments/moment-001/image.png',
};

// ── Tests ───────────────────────────────────────────────────────────────

describe('POST /api/exports/section-image-variant/initiate', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  describe('Authentication', () => {
    it('returns 401 without auth', async () => {
      mockSupabaseClient.auth.getUser.mockResolvedValueOnce({
        data: { user: null }, error: { message: 'No session' },
      });
      const response = await POST(makeRequest(VALID_BODY));
      expect(response.status).toBe(401);
    });
  });

  describe('Schema validation', () => {
    it('returns 400 for invalid body', async () => {
      const response = await POST(makeRequest({ bookId: 'not-a-uuid' }));
      expect(response.status).toBe(400);
    });
  });

  describe('Model access validation', () => {
    it('rejects request when ttiModel access is denied', async () => {
      vi.mocked(validateModelAccess).mockRejectedValueOnce(
        new ModelAccessError('forbidden-model')
      );

      const response = await POST(makeRequest({
        ...VALID_BODY,
        ttiModel: 'forbidden-model',
      }));
      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.error).toBeDefined();
    });
  });
});
