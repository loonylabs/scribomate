/**
 * Supabase Mock Helpers
 *
 * Provides mock factories for testing routes that use Supabase directly.
 * Includes automatic table name mapping from test aliases to real DB names.
 */

import { vi } from 'vitest';

/**
 * Table name mapping: Test aliases → Real DB table names
 *
 * This allows tests to use simpler names while the mock correctly
 * routes queries to the proper table configuration.
 */
const TABLE_ALIASES: Record<string, string> = {
  // Content tables
  'books': 'cnt_books',
  'worlds': 'cnt_worlds',
  'entities': 'cnt_entities',
  'book_sections': 'cnt_book_sections',
  'book_entities': 'cnt_book_entities',

  // Configuration tables
  'model_costs': 'cfg_models',
  'models': 'cfg_models',
  'tiers': 'bill_tier_configs',
  'tier_configs': 'bill_tier_configs',

  // Billing tables
  'subscription_history': 'bill_subscription_history',
  'user_quotas': 'bill_quota_balances',
  'quotas': 'bill_quota_balances',
  'usage_logs': 'bill_usage_logs',
  'credit_purchases': 'bill_credit_purchases',
  'credit_ledger': 'bill_credit_ledger',

  // Auth tables
  'user_profiles': 'user_profiles',
  'profiles': 'user_profiles',
  'user_preferences': 'user_preferences',
  'preferences': 'user_preferences',

  // Session tables
  'whiteboard_sessions': 'sess_whiteboard',
  'ai_assistant_sessions': 'sess_ai_assistant',

  // Series tables
  'series': 'cnt_series',
  'series_episodes': 'cnt_series_episodes',

  // Audit tables
  'tos_acceptances': 'aud_tos_acceptances',

  // Referral tables
  'referral_partners': 'bill_partner_accounts',
  'partners': 'bill_partner_accounts',
  'commissions': 'bill_partner_commissions',
  'payouts': 'bill_partner_payouts',
  'coupons': 'bill_coupon_codes',
};

/**
 * Resolves a table name to its real DB name
 */
function resolveTableName(name: string): string {
  return TABLE_ALIASES[name] || name;
}

/**
 * Chainable mock for Supabase query builder
 * The chain itself is a thenable that resolves to the data
 */
export function createMockQueryBuilder(returnData: unknown = {}, returnError: unknown = null) {
  const result = { data: returnData, error: returnError };

  const chain: Record<string, unknown> = {
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    like: vi.fn().mockReturnThis(),
    ilike: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    contains: vi.fn().mockReturnThis(),
    containedBy: vi.fn().mockReturnThis(),
    filter: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    // Make the chain itself a thenable for array results
    then: vi.fn((resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)),
  };

  // Return this for all chainable methods
  Object.keys(chain).forEach((key) => {
    if (key !== 'then' && key !== 'single' && key !== 'maybeSingle') {
      (chain[key] as ReturnType<typeof vi.fn>).mockReturnValue(chain);
    }
  });

  return chain;
}

/**
 * Create a mock Supabase client
 *
 * @param options.user - Mock user (null for unauthenticated)
 * @param options.tables - Table configurations (supports aliases like 'books' → 'cnt_books')
 * @param options.rpc - RPC function configurations
 *
 * @example
 * // Using aliases (recommended)
 * createMockSupabaseClient({
 *   user: { id: 'user-123' },
 *   tables: {
 *     books: { data: mockBooks, error: null },  // → cnt_books
 *     model_costs: { data: mockModels },        // → cfg_models
 *   }
 * });
 *
 * @example
 * // Using real table names (also works)
 * createMockSupabaseClient({
 *   tables: {
 *     cnt_books: { data: mockBooks },
 *     cfg_models: { data: mockModels },
 *   }
 * });
 */
export function createMockSupabaseClient(options: {
  user?: { id: string; email?: string } | null;
  tables?: Record<string, { data: unknown; error?: unknown }>;
  rpc?: Record<string, { data: unknown; error?: unknown }>;
} = {}) {
  const { user = { id: 'test-user-id' }, tables = {}, rpc = {} } = options;

  // Build normalized table map with both aliases and real names
  const normalizedTables: Record<string, { data: unknown; error?: unknown }> = {};

  for (const [key, value] of Object.entries(tables)) {
    // Store under the original key
    normalizedTables[key] = value;

    // Also store under the resolved real name
    const realName = resolveTableName(key);
    if (realName !== key) {
      normalizedTables[realName] = value;
    }

    // And store under any alias that maps to this real name
    for (const [alias, target] of Object.entries(TABLE_ALIASES)) {
      if (target === key || target === realName) {
        normalizedTables[alias] = value;
      }
    }
  }

  return {
    auth: {
      getUser: vi.fn(() =>
        Promise.resolve({
          data: { user },
          error: null,
        })
      ),
      getSession: vi.fn(() =>
        Promise.resolve({
          data: { session: user ? { user } : null },
          error: null,
        })
      ),
    },
    from: vi.fn((tableName: string) => {
      // Try both the exact name and the resolved name
      const config =
        normalizedTables[tableName] ||
        normalizedTables[resolveTableName(tableName)] ||
        { data: null, error: null };
      return createMockQueryBuilder(config.data, config.error);
    }),
    rpc: vi.fn((fnName: string) => {
      const rpcConfig = rpc[fnName] || { data: [], error: null };
      return Promise.resolve({ data: rpcConfig.data, error: rpcConfig.error });
    }),
  };
}

/**
 * Mock user quota data
 */
export function createMockQuotaData(creditsRemaining = 100000, tier = 'registered') {
  return {
    credits_remaining: creditsRemaining,
    tier,
    credits_used: 0,
    period_start_date: new Date().toISOString(),
    period_end_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

/**
 * Create a default unauthenticated mock client
 * Use this as the default return for createClient mocks
 */
export function createUnauthenticatedMockClient() {
  return createMockSupabaseClient({ user: null });
}

/**
 * Factory function for vi.mock('@/lib/supabase/server')
 * Returns a mock that defaults to unauthenticated user
 * Tests can override with mockResolvedValue for authenticated scenarios
 */
export function createServerMockFactory() {
  const defaultClient = createUnauthenticatedMockClient();
  return {
    createClient: vi.fn(() => Promise.resolve(defaultClient)),
  };
}

/**
 * Export table aliases for tests that need to verify table names
 */
export { TABLE_ALIASES };
