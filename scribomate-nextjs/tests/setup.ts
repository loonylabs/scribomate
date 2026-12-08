/**
 * Vitest Test Setup
 * Global mocks and configuration for all tests
 */

import { vi } from 'vitest';
import '@testing-library/jest-dom';
import { config } from 'dotenv';
import { resolve } from 'path';
import { register } from 'tsconfig-paths';

// Load .env.local for tests (contains API keys for integration tests)
config({ path: resolve(process.cwd(), '.env.local') });
config({ path: resolve(process.cwd(), '.env') });

// Enable LLM debug logging for integration tests
// This creates log files in logs/llm/vertex/requests/
process.env.DEBUG_LLM_REQUESTS = 'true';

// Register tsconfig paths for dynamic require() calls in UseCases
// This allows require('@/...') to work in test environment
try {
  // baseUrl is the directory where tsconfig.json is located (project root)
  const baseUrl = process.cwd();

  register({
    baseUrl,
    paths: { '@/*': ['./src/*'] },
  });
} catch (error) {
  console.warn('Could not register tsconfig-paths:', error);
}

// Mock next/headers (cookies, headers)
vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({
    getAll: vi.fn(() => []),
    get: vi.fn(() => undefined),
    set: vi.fn(),
  })),
  headers: vi.fn(() => ({
    get: vi.fn(() => null),
  })),
}));

// jsdom does not implement matchMedia. Provide a no-op default that returns
// "no match" so hooks like useIsMobile work in unit tests. Tests that need
// to simulate breakpoint changes can still override window.matchMedia in
// their own beforeEach (see useTwoColumnCollapse.test.ts).
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

// Mock environment variables
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

// Create a shared mock for the admin client
const mockAdminQueryBuilder = {
  select: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  upsert: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  neq: vi.fn().mockReturnThis(),
  not: vi.fn().mockReturnThis(),
  single: vi.fn(() => Promise.resolve({ data: { credits_remaining: 100000, tier: 'registered' }, error: null })),
  maybeSingle: vi.fn(() => Promise.resolve({ data: { credits_remaining: 100000 }, error: null })),
};

const mockAdminClient = {
  from: vi.fn(() => mockAdminQueryBuilder),
  // RPC mock for get_current_quota - returns array with one quota record
  rpc: vi.fn(() => Promise.resolve({
    data: [{
      tier: 'registered',
      credits_remaining: 100000,
      credits_total: 100000,
      credits_used: 0,
      display_name: 'Registered User',
      period_start_date: '2024-01-01T00:00:00Z',
      period_end_date: '2024-02-01T00:00:00Z',
      allowed_providers: ['openai', 'anthropic', 'google'],
    }],
    error: null
  })),
};

// Mock the admin client module
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => mockAdminClient),
}));

// NOTE: createClient is NOT mocked globally because individual test files
// override it with vi.mock('@/lib/supabase/server', ...). Tests should use
// createUnauthenticatedMockClient() or createMockSupabaseClient() from mocks/supabase.ts

// Mock react-i18next for all tests
// Returns the key with interpolations replaced, simulating English fallback behavior
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValueOrOptions?: string | Record<string, any>, options?: Record<string, any>) => {
      // If second arg is a string, it's the default value
      if (typeof defaultValueOrOptions === 'string') {
        // Replace {{interpolations}} with actual values from options
        let result = defaultValueOrOptions;
        if (options) {
          Object.entries(options).forEach(([k, v]) => {
            result = result.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
          });
        }
        return result;
      }
      // If second arg is an object with interpolations, use key as fallback
      if (typeof defaultValueOrOptions === 'object' && defaultValueOrOptions !== null) {
        let result = key;
        Object.entries(defaultValueOrOptions).forEach(([k, v]) => {
          result = result.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v));
        });
        return result;
      }
      return key;
    },
    i18n: {
      language: 'en',
      changeLanguage: vi.fn(),
    },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
  initReactI18next: { type: '3rdParty', init: () => {} },
}))
