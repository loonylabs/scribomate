import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase env vars not set');
  return createClient(url, key);
}

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.BACKUP_CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceClient();

  const { data: recentLogs, error } = await supabase
    .from('sys_backup_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) {
    return NextResponse.json({ error: 'Failed to fetch backup logs' }, { status: 500 });
  }

  const lastSuccess = recentLogs?.find(l => l.status === 'success');
  const failureCount = recentLogs?.filter(l => l.status === 'failure').length ?? 0;

  return NextResponse.json({
    healthy: failureCount === 0 && lastSuccess != null,
    lastSuccessfulBackup: lastSuccess?.completed_at ?? null,
    recentBackups: recentLogs ?? [],
    stats: {
      totalRecent: recentLogs?.length ?? 0,
      failures: failureCount,
    },
  });
}
