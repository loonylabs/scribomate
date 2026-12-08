/**
 * Pre-flight Quota Check (no operation execution).
 *
 * Used for fast "do you have credits at all?"-checks outside the LLM-Job
 * pipeline (e.g. before spawning a sys_jobs_export worker that internally
 * runs a `runStandaloneLLMJob`). Inside the LLM-Job pipeline itself the
 * atomic `create_llm_job_with_reservation` RPC handles the same check
 * transactionally.
 *
 * Originally lived in `with-quota.ts`; moved to its own file in the
 * R42-Closure-Sweep when the legacy quota wrapper was deleted.
 */

import { getAdminClient } from '@/lib/supabase/admin';

interface QuotaRpcResult {
  tier: string;
  credits_remaining: number;
  credits_total: number;
  credits_used: number;
}

export interface UserQuota {
  hasCredits: boolean;
  creditsRemaining: number;
  tier: string;
}

/**
 * Check whether the user has credits and return the current state.
 * Bypasses RLS via the admin client (matches the Express backend's
 * QuotaAwareController pre-flight pattern).
 */
export async function checkUserQuota(userId: string): Promise<UserQuota> {
  const supabase = getAdminClient();
  const { data, error } = await supabase.rpc('get_current_quota', { p_user_id: userId });

  const quotaRow = Array.isArray(data) && data.length > 0
    ? (data[0] as QuotaRpcResult)
    : null;

  if (error || !quotaRow) {
    return {
      hasCredits: false,
      creditsRemaining: 0,
      tier: 'unknown',
    };
  }

  return {
    hasCredits: quotaRow.credits_remaining > 0,
    creditsRemaining: quotaRow.credits_remaining,
    tier: quotaRow.tier || 'registered',
  };
}
