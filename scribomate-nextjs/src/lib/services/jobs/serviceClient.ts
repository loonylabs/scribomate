/**
 * Service-Role Supabase Client for Job Workers (R42 / lj02)
 *
 * Background workers (LLMJobOrchestrator + PipelineJobOrchestrator) run with
 * service-role privileges so they can:
 * - Bypass RLS to write to sys_jobs_llm / sys_jobs_pipeline (RLS only allows
 *   SELECT for end users; INSERT/UPDATE is service-role only)
 * - Call credit-reservation RPCs (reserve_credits / commit_credits / refund_credits)
 *
 * This is intentionally a thin wrapper — the same pattern as
 * `createExportServiceClient` in src/lib/services/exports/ExportJobOrchestrator.ts
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { SupabaseServiceClient } from './types';

/**
 * Create a service-role Supabase client.
 * Throws if the required env vars are missing.
 *
 * ## When to use
 *
 * - Worker code (background pipeline runners, cron jobs) — service-role
 *   is needed to write to system tables (sys_jobs_llm, sys_jobs_pipeline)
 *   whose RLS-policies allow user SELECT but not user INSERT/UPDATE, and
 *   to call credit-reservation RPCs.
 *
 * ## When NOT to use
 *
 * Route handlers (`src/app/api/**`) that operate on user-owned data. RLS
 * is the primary defense; using service-role here bypasses RLS and creates
 * IDOR risk. Two safe patterns for route handlers:
 *
 * 1. **User-scoped client + helper** (preferred):
 *    ```typescript
 *    const { user, supabase } = await requireAuthWithClient();
 *    const access = await requireBookAccess(supabase, user.id, bookId);
 *    if (!access.ok) return access.response;
 *    ```
 *    See `src/lib/api/book-access.ts`.
 *
 * 2. **Service-role with explicit user_id filter** (worker-style):
 *    ```typescript
 *    const sc = createJobServiceClient();
 *    const { data } = await sc.from('cnt_books')
 *      .select('...')
 *      .eq('id', bookId)
 *      .eq('user_id', userId)  // ← mandatory
 *      .single();
 *    ```
 *    See `src/app/api/ai/seo/book/generate/initiate/route.ts:53-62`.
 *
 * The audit script `npm run audit:auth:strict` enforces this convention
 * for all `createJobServiceClient()` call sites in route handlers.
 *
 * Note: `PipelineJobOrchestrator` and `LLMJobOrchestrator` apply the gate
 * automatically via `requireBookAccess` when `extractBookId(input) !== null`,
 * so routes that delegate to those orchestrators inherit the check.
 */
export function createJobServiceClient(): SupabaseServiceClient {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error(
      'Missing Supabase credentials (NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY)'
    );
  }

  return createClient<Database>(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export type { SupabaseServiceClient } from './types';
export type { SupabaseClient };
