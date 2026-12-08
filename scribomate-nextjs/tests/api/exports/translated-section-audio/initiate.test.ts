// @ts-nocheck - Supabase mock types not matching database.types.ts
/**
 * POST /api/exports/translated-section-audio/initiate - Minimal API Tests
 *
 * Tests: Authentication, Schema validation, Model access rejection.
 * Follows EUM05 API test hardening pattern.
 *
 * @since EUM05 API Test Hardening
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── Constants ───────────────────────────────────────────────────────────

const USER_ID = 'user-11111111-1111-4111-a111-111111111111';
const BOOK_ID = '22222222-2222-4222-a222-222222222222';
const SECTION_ID = '33333333-3333-4333-a333-333333333333';

// ── Table-Aware Supabase Mock ───────────────────────────────────────────

const mockSupabaseClient = {
  auth: { getUser: vi.fn(() => Promise.resolve({ data: { user: { id: USER_ID } }, error: null })) },
  from: vi.fn((table: string) => {
    if (table === 'cnt_book_sections') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve({
                data: {
                  id: SECTION_ID,
                  name: 'Test Section',
                  translations: {
                    en: { name: 'Test Section EN', content: 'Translated content for TTS.' },
                  },
                },
                error: null,
              })),
            })),
          })),
        })),
      };
    }
    // Default: chainable for cnt_books (ownership), sys_jobs_export (duplicate check), etc.
    const chain: any = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    chain.in = vi.fn(() => chain);
    chain.is = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    chain.order = vi.fn(() => Promise.resolve({ data: [], error: null }));
    chain.contains = vi.fn(() => chain);
    chain.single = vi.fn(() => Promise.resolve({ data: { id: BOOK_ID, title: 'Test Book' }, error: null }));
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
  initializeModelConfigService: vi.fn(() => ({ getModelCost: vi.fn(() => Promise.resolve({ capabilities: {} })), calculateTTSCost: vi.fn(() => Promise.resolve(0.01)) })),
}));
vi.mock('@/services/quota/usage-logger.service', () => ({
  UsageLoggerService: vi.fn().mockImplementation(() => ({ logUsageAndDeductCredits: vi.fn(() => Promise.resolve({ creditsDeducted: 100 })) })),
}));
vi.mock('@/lib/services/exports/storageAuth', () => ({ resolveStorageAuth: vi.fn(() => Promise.resolve({ provider: 'supabase', token: null, aborted: false })) }));
vi.mock('@/lib/storage', () => ({
  getStorageProvider: vi.fn(() => ({ uploadFile: vi.fn(() => Promise.resolve({ provider: 'supabase', path: 'test' })), getDownloadUrl: vi.fn(() => Promise.resolve('https://example.com/audio.mp3')) })),
  withRetry: vi.fn(async (fn: () => any) => fn()),
  StorageAdapterError: class extends Error { code = ''; provider = ''; },
  getUserFriendlyErrorMessage: vi.fn((e: Error) => e.message),
}));
vi.mock('@/lib/services/exports/storageMetadataHelpers', () => ({ setStorageRef: vi.fn((metadata: any) => metadata) }));
vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({ getUserTokens: vi.fn(() => Promise.resolve({ access_token: 'mock', refresh_token: 'mock' })), getValidTokenWithLiveCheck: vi.fn(() => Promise.resolve('mock-access-token')) }));
vi.mock('@/lib/services/audioExport.service', () => ({
  audioExportService: {
    generateSectionAudio: vi.fn(() => Promise.resolve({ audioBuffer: Buffer.from('mock'), audioDurationMs: 5000, characterCount: 100 })),
  },
}));

// ── Imports (AFTER mocks) ───────────────────────────────────────────────

import { POST } from '@/app/api/exports/translated-section-audio/initiate/route';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
import { ModelAccessError } from '@/lib/api/auth';

// ── Helpers ─────────────────────────────────────────────────────────────

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/exports/translated-section-audio/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  bookId: BOOK_ID,
  targetLocale: 'en',
  ttsModel: 'google/tts-chirp3',
  ttsVoice: 'en-US-Chirp3-HD-Aoede',
  sectionId: SECTION_ID,
};

// ── Tests ───────────────────────────────────────────────────────────────

describe('POST /api/exports/translated-section-audio/initiate', () => {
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
    it('rejects request when ttsModel access is denied', async () => {
      vi.mocked(validateModelAccess).mockRejectedValueOnce(
        new ModelAccessError('forbidden-model')
      );

      const response = await POST(makeRequest(VALID_BODY));
      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.error).toBeDefined();
    });
  });
});
