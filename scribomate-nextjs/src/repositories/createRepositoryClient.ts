/**
 * Repository Client Resolution Utility
 *
 * Allows repositories to work with either:
 * - The default SSR client (via createClient() — requires Next.js cookies)
 * - An injected client (e.g., service-role client for agent background jobs)
 *
 * This solves the "agent has no cookie context" problem without changing
 * any existing frontend/API-route callers.
 *
 * @since Shared Persistence Layer
 */

import { createClient } from '@/lib/supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export type RepositoryClient = SupabaseClient<Database>;

/**
 * Resolve the Supabase client to use.
 * If an injected client is provided, use it directly.
 * Otherwise, fall back to the default SSR client (requires cookie context).
 */
export async function resolveClient(injected?: RepositoryClient): Promise<RepositoryClient> {
  if (injected) return injected;
  return createClient();
}
