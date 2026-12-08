/**
 * Vitest config for live-LLM integration tests (R42)
 *
 * These tests:
 *   - drive each /initiate route through the LLMJobOrchestrator
 *   - hit the local Supabase Docker (real DB)
 *   - make real LLM calls (default: SimpleTier `superBudget` → cheapest, see tests/helpers/test-models.ts)
 *   - validate result_data against schemas + credit lifecycle invariants
 *
 * Gated by INTEGRATION_TEST_LLM=true. The tests skip themselves silently
 * when env vars / local DB / credentials are missing.
 *
 * Run:
 *   npm run test:integration:llm
 */

import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    // 'node' (NOT jsdom): these are server-side LLM-route tests with no DOM usage.
    // Under jsdom, XMLHttpRequest is defined, so axios auto-selects its XHR adapter
    // (xhr,http,fetch) — which fails real external HTTPS calls with ERR_NETWORK
    // ("Network Error"). This silently broke every axios-based provider (Inceptron,
    // Requesty); Vertex/Bedrock use their own SDKs and were unaffected. node makes
    // axios use the native http adapter. tests/setup.ts is node-safe (matchMedia
    // block is `typeof window`-guarded; jest-dom only registers matchers).
    environment: 'node',
    globals: true,
    // live-setup.ts drops the admin-client mock from setup.ts (see its header).
    setupFiles: ['./tests/setup.ts', './tests/integration/llm-routes/_shared/live-setup.ts'],
    include: [
      'tests/integration/llm-routes/**/*.live.test.ts',
      'tests/integration/llm-routes/**/*.test.ts',
    ],
    // Live LLM calls take 5-90s. Pro/Reasoning models can take longer.
    testTimeout: 180_000,
    hookTimeout: 60_000,
    // Sequential — pre-deduction tests share the same test user balance.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
