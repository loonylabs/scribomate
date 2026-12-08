/**
 * Health Check Endpoint
 * GET /api/health
 *
 * Used by Railway for health checks and monitoring.
 * Returns status of database connection.
 */

import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const startTime = Date.now();
  let dbHealthy = false;
  let dbError: string | null = null;

  try {
    const supabase = await createClient();

    // Test database connection with a simple query
    const { error } = await supabase
      .from('cnt_books')
      .select('count')
      .limit(1)
      .single();

    // Note: "No rows" error is OK - it means DB is accessible
    if (error && !error.message.includes('No rows')) {
      dbError = error.message;
    } else {
      dbHealthy = true;
    }
  } catch (err) {
    dbError = err instanceof Error ? err.message : 'Unknown database error';
  }

  const responseTime = Date.now() - startTime;
  const healthy = dbHealthy;

  const response = {
    status: healthy ? 'healthy' : 'unhealthy',
    checks: {
      database: dbHealthy,
    },
    errors: dbError ? { database: dbError } : undefined,
    timestamp: new Date().toISOString(),
    responseTimeMs: responseTime,
    version: process.env.npm_package_version || '0.1.0',
    environment: process.env.NODE_ENV || 'development',
  };

  return Response.json(response, {
    status: healthy ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}
