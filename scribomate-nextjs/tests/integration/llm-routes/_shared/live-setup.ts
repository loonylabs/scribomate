/**
 * Extra setup for the live-LLM config, runs after tests/setup.ts.
 *
 * tests/setup.ts mocks `@/lib/supabase/admin` for unit tests. Live tests talk
 * to the real local Supabase, and `requireAdmin` (adventure prep/build,
 * story-video) reads the caller's role through `getAdminClient()`. Under the
 * mock that lookup returns no role, so the gate falls back to 'user' and the
 * route 403s before any LLM call, whatever `ensureTestUserIsAdmin` wrote to the
 * DB. Drop the mock so the real client and the real DB decide.
 * Guard: tests/integration/llm-routes/flows/admin-gate-wiring.test.ts
 */
import { vi } from 'vitest';

vi.unmock('@/lib/supabase/admin');
