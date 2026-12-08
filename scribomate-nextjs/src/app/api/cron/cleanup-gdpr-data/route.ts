/**
 * GDPR Data Cleanup Cron Job
 *
 * Cleans up personal data according to GDPR retention policies:
 * - Usage Logs: 6 months (Art. 6 Abs. 1 lit. f DSGVO)
 * - ToS IP Addresses: 6 months (Art. 6 Abs. 4 DSGVO)
 * - Purchase IP Addresses: 6 months (Art. 6 Abs. 4 DSGVO)
 * - Deletion Audit Logs: 3 years (Rechenschaftspflicht)
 *
 * Schedule: Daily at 3:00 AM UTC (triggered by an external scheduler, e.g. cron-job.org)
 * Auth: Bearer token via CRON_SECRET environment variable
 *
 * @since GDPR Cleanup Centralization v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { errors } from '@/lib/api';
import { verifyCronSecret } from '@/lib/api/cron-auth';
import { logger } from '@/lib/logging';

// Retention periods in months
const RETENTION = {
  usageLogs: 6,        // 6 months
  ipAddresses: 6,      // 6 months
  auditLogs: 36,       // 3 years
} as const;

/**
 * Create Supabase client with service role key (bypasses RLS)
 */
function createServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing Supabase environment variables');
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

/**
 * Calculate date X months ago
 */
function getDateMonthsAgo(months: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return date.toISOString();
}

export async function POST(request: NextRequest) {
  // Verify cron secret (accepts Authorization: Bearer OR x-cron-secret)
  if (!verifyCronSecret(request)) {
    logger.warn('Unauthorized access attempt', { context: 'GDPRCleanup' });
    return errors.unauthorized();
  }

  const startTime = Date.now();
  const supabase = createServiceClient();

  const results = {
    success: true,
    timestamp: new Date().toISOString(),
    job: 'cleanup-gdpr-data',
    cleaned: {
      usageLogs: 0,
      tosIpAddresses: 0,
      purchaseIpAddresses: 0,
      auditLogs: 0,
    },
    errors: [] as string[],
    durationMs: 0,
  };

  // 1. Clean old usage logs (6 months)
  try {
    const cutoffDate = getDateMonthsAgo(RETENTION.usageLogs);

    // Delete and return deleted IDs to count them
    const { data, error } = await supabase
      .from('bill_usage_logs')
      .delete()
      .lt('created_at', cutoffDate)
      .select('id');

    if (error) {
      // Table might not exist or other error
      if (!error.message.includes('does not exist')) {
        throw error;
      }
      logger.debug('Usage logs table not found, skipping', { context: 'GDPRCleanup' });
    } else {
      results.cleaned.usageLogs = data?.length || 0;
      logger.info('Deleted usage logs', { context: 'GDPRCleanup', metadata: { count: data?.length || 0, retentionMonths: RETENTION.usageLogs } });
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    results.errors.push(`Usage logs cleanup failed: ${errorMessage}`);
    logger.error('Usage logs error', { context: 'GDPRCleanup', error: errorMessage });
  }

  // 2. Clean ToS IP addresses (6 months) - SET NULL, not DELETE
  try {
    const cutoffDate = getDateMonthsAgo(RETENTION.ipAddresses);

    const { data, error } = await supabase
      .from('aud_tos_acceptances')
      .update({
        ip_address: null,
        ip_deleted_at: new Date().toISOString(),
      })
      .lt('accepted_at', cutoffDate)
      .not('ip_address', 'is', null)
      .select('id');

    if (error) {
      // Table might not exist
      if (!error.message.includes('does not exist')) {
        throw error;
      }
      logger.debug('ToS acceptances table not found, skipping', { context: 'GDPRCleanup' });
    } else {
      results.cleaned.tosIpAddresses = data?.length || 0;
      logger.info('Anonymized ToS IP addresses', { context: 'GDPRCleanup', metadata: { count: data?.length || 0, retentionMonths: RETENTION.ipAddresses } });
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    results.errors.push(`ToS IP cleanup failed: ${errorMessage}`);
    logger.error('ToS IP error', { context: 'GDPRCleanup', error: errorMessage });
  }

  // 3. Clean Purchase IP addresses (6 months) - SET NULL, not DELETE
  // Respects ip_retention_extended flag for legal disputes
  try {
    const cutoffDate = getDateMonthsAgo(RETENTION.ipAddresses);

    const { data, error } = await supabase
      .from('bill_credit_purchases')
      .update({
        ip_address: null,
        ip_deleted_at: new Date().toISOString(),
      })
      .lt('created_at', cutoffDate)
      .not('ip_address', 'is', null)
      .eq('ip_retention_extended', false)
      .select('id');

    if (error) {
      // Table might not exist or column doesn't exist
      if (!error.message.includes('does not exist')) {
        throw error;
      }
      logger.debug('Credit purchases table not found, skipping', { context: 'GDPRCleanup' });
    } else {
      results.cleaned.purchaseIpAddresses = data?.length || 0;
      logger.info('Anonymized purchase IP addresses', { context: 'GDPRCleanup', metadata: { count: data?.length || 0, retentionMonths: RETENTION.ipAddresses } });
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    results.errors.push(`Purchase IP cleanup failed: ${errorMessage}`);
    logger.error('Purchase IP error', { context: 'GDPRCleanup', error: errorMessage });
  }

  // 4. Clean old deletion audit logs (3 years)
  try {
    const cutoffDate = getDateMonthsAgo(RETENTION.auditLogs);

    const { error } = await supabase
      .from('aud_deletion_log')
      .delete()
      .lt('executed_at', cutoffDate);

    if (error) {
      // Table might not exist
      if (!error.message.includes('does not exist')) {
        throw error;
      }
      logger.debug('Audit deletion log table not found, skipping', { context: 'GDPRCleanup' });
    } else {
      logger.info('Cleaned audit deletion logs', { context: 'GDPRCleanup', metadata: { retentionMonths: RETENTION.auditLogs } });
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    results.errors.push(`Audit logs cleanup failed: ${errorMessage}`);
    logger.error('Audit logs error', { context: 'GDPRCleanup', error: errorMessage });
  }

  // Set overall success based on errors
  results.success = results.errors.length === 0;
  results.durationMs = Date.now() - startTime;

  logger.info('Completed', { context: 'GDPRCleanup', metadata: { durationMs: results.durationMs, cleaned: results.cleaned } });

  return NextResponse.json(results);
}

// Health check endpoint
export async function GET() {
  return NextResponse.json({
    status: 'ok',
    job: 'cleanup-gdpr-data',
    description: 'Cleans personal data according to GDPR retention policies',
    retention: {
      usageLogs: `${RETENTION.usageLogs} months`,
      ipAddresses: `${RETENTION.ipAddresses} months`,
      auditLogs: `${RETENTION.auditLogs} months (3 years)`,
    },
    schedule: 'Daily at 3:00 AM UTC',
    legalBasis: [
      'Art. 6 Abs. 1 lit. f DSGVO (Usage Logs)',
      'Art. 6 Abs. 4 DSGVO (IP Addresses)',
      'Art. 5 Abs. 2 DSGVO (Audit Logs)',
    ],
  });
}
