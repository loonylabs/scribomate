/**
 * Supabase Admin Client
 * Uses Service Role key to bypass RLS
 *
 * IMPORTANT: Only use server-side for operations that need elevated permissions:
 * - Quota checks/updates
 * - Usage logging
 * - Admin operations
 */

import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

// Singleton admin client (Service Role bypasses RLS)
let adminClient: ReturnType<typeof createClient<Database>> | null = null;

/**
 * Get Supabase Admin Client (singleton)
 * Uses Service Role key - bypasses RLS
 */
export function getAdminClient() {
  if (!adminClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceKey) {
      throw new Error(
        'Missing Supabase admin credentials. ' +
          'Ensure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.'
      );
    }

    adminClient = createClient<Database>(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return adminClient;
}
