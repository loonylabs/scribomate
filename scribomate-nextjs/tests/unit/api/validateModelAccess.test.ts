/**
 * Unit tests for validateModelAccess
 *
 * Tests the backend model permission validation helper
 * that checks cfg_models.required_role against user_profiles.role.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ModelAccessError } from '@/lib/api/auth';

// Mock the logger
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Track query results per table
let queryResults: Record<string, { data: any; error: any }> = {};

/**
 * Creates a chainable Supabase query mock that resolves based on table name.
 */
function createChainableMock(tableName: string) {
  const chain: any = {};
  chain.select = vi.fn().mockReturnValue(chain);
  chain.eq = vi.fn().mockReturnValue(chain);
  chain.single = vi.fn().mockImplementation(() => {
    return Promise.resolve(queryResults[tableName] || { data: null, error: null });
  });
  return chain;
}

const mockFrom = vi.fn().mockImplementation((table: string) => createChainableMock(table));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: mockFrom,
  }),
}));

// Import after mocks
const { validateModelAccess } = await import('@/lib/api/validateModelAccess');

describe('validateModelAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryResults = {};
    // Reset the from mock to recreate chains
    mockFrom.mockImplementation((table: string) => createChainableMock(table));
  });

  describe('model not in database (deny-by-default)', () => {
    it('rejects unknown model not found in cfg_models', async () => {
      queryResults['cfg_models'] = { data: null, error: { message: 'not found' } };

      await expect(validateModelAccess('unknown-model', 'user-123'))
        .rejects.toThrow(ModelAccessError);
    });

    it('rejects when cfg_models query returns error', async () => {
      queryResults['cfg_models'] = { data: null, error: { code: 'PGRST116' } };

      await expect(validateModelAccess('some-model', 'user-123'))
        .rejects.toThrow(ModelAccessError);
    });

    it('rejects inactive model (filtered out by active=true query)', async () => {
      // The query filters by active=true, so inactive models appear as "not found"
      queryResults['cfg_models'] = { data: null, error: { message: 'not found' } };

      await expect(validateModelAccess('claude-haiku-4-5-20251001', 'user-123'))
        .rejects.toThrow(ModelAccessError);
    });
  });

  describe('user-level models (no restriction)', () => {
    it('allows access for user-level model without fetching user role', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'user' }, error: null };

      await expect(validateModelAccess('gemini-2.5-flash', 'user-123')).resolves.toBeUndefined();

      // Should only query cfg_models, not user_profiles
      const calledTables = mockFrom.mock.calls.map((c: any) => c[0]);
      expect(calledTables).toEqual(['cfg_models']);
      expect(calledTables).not.toContain('user_profiles');
    });

    it('allows access when required_role is null (defaults to user)', async () => {
      queryResults['cfg_models'] = { data: { required_role: null }, error: null };

      await expect(validateModelAccess('some-model', 'user-123')).resolves.toBeUndefined();
    });
  });

  describe('admin-only models', () => {
    it('throws ModelAccessError when regular user requests admin-only model', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'user' }, error: null };

      await expect(validateModelAccess('gemini-3-flash-preview', 'user-123'))
        .rejects.toThrow(ModelAccessError);
    });

    it('allows access when admin requests admin-only model', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'admin' }, error: null };

      await expect(validateModelAccess('gemini-3-flash-preview', 'admin-123'))
        .resolves.toBeUndefined();
    });

    it('throws ModelAccessError when moderator requests admin-only model', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'moderator' }, error: null };

      await expect(validateModelAccess('gemini-3-flash-preview', 'mod-123'))
        .rejects.toThrow(ModelAccessError);
    });
  });

  describe('moderator-level models', () => {
    it('throws ModelAccessError when regular user requests moderator model', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'moderator' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'user' }, error: null };

      await expect(validateModelAccess('mod-model', 'user-123'))
        .rejects.toThrow(ModelAccessError);
    });

    it('allows access when moderator requests moderator model', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'moderator' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'moderator' }, error: null };

      await expect(validateModelAccess('mod-model', 'mod-123'))
        .resolves.toBeUndefined();
    });

    it('allows access when admin requests moderator model', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'moderator' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'admin' }, error: null };

      await expect(validateModelAccess('mod-model', 'admin-123'))
        .resolves.toBeUndefined();
    });
  });

  // ==========================================================================
  // Image models by required_role (current state: migrations 20261015220000 +
  // 20261015230000). Gemini 3 Pro Image is global-only and admin-only so
  // regular users cannot trigger a request to the `global` endpoint. Gemini 3.1
  // Flash Image runs on the EU multi-region and is the user-level standard
  // tier. cfg_models rows carry Google's model IDs.
  // ==========================================================================
  describe('TTI models by role', () => {
    it('denies regular user access to gemini-3-pro-image (global-only)', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'user' }, error: null };

      await expect(validateModelAccess('gemini-3-pro-image', 'user-123'))
        .rejects.toThrow(ModelAccessError);
    });

    it('allows admin access to gemini-3-pro-image', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'admin' }, error: null };

      await expect(validateModelAccess('gemini-3-pro-image', 'admin-123'))
        .resolves.toBeUndefined();
    });

    it('allows regular user access to gemini-3.1-flash-image (EU standard tier)', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'user' }, error: null };

      await expect(validateModelAccess('gemini-3.1-flash-image', 'user-123'))
        .resolves.toBeUndefined();
    });
  });

  describe('edge cases', () => {
    it('defaults user role to "user" when profile not found', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: null, error: { message: 'not found' } };

      await expect(validateModelAccess('admin-model', 'nonexistent-user'))
        .rejects.toThrow(ModelAccessError);
    });

    it('ModelAccessError contains the model name', async () => {
      queryResults['cfg_models'] = { data: { required_role: 'admin' }, error: null };
      queryResults['user_profiles'] = { data: { role: 'user' }, error: null };

      try {
        await validateModelAccess('gemini-3-pro-preview', 'user-123');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(ModelAccessError);
        expect((error as ModelAccessError).modelName).toBe('gemini-3-pro-preview');
        expect((error as ModelAccessError).message).toContain('gemini-3-pro-preview');
      }
    });
  });
});

describe('handleAPIError integration with ModelAccessError', () => {
  it('handleAPIError returns 403 for ModelAccessError', async () => {
    const { handleAPIError } = await import('@/lib/api/responses');

    const error = new ModelAccessError('gemini-3-flash-preview');
    const response = handleAPIError(error, {
      routeName: 'test',
      apiPath: 'POST /api/test',
    });

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
    expect(body.error.message).toContain('gemini-3-flash-preview');
  });
});
