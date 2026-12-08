import { createClient } from '@supabase/supabase-js';
import type { BackupCompleteParams, StorageTarget } from './backup.types';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase env vars not set');
  return createClient(url, key);
}

export async function start(storageTarget: StorageTarget): Promise<string> {
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from('sys_backup_logs')
    .insert({
      status: 'running',
      storage_target: storageTarget,
    })
    .select('id')
    .single();

  if (error || !data) throw new Error(`Failed to create backup log: ${error?.message}`);
  return data.id;
}

export async function complete(logId: string, params: BackupCompleteParams): Promise<void> {
  const supabase = getServiceClient();
  const { error } = await supabase
    .from('sys_backup_logs')
    .update({
      completed_at: new Date().toISOString(),
      status: params.status,
      storage_target: params.storageTarget,
      file_name: params.fileName ?? null,
      file_size_bytes: params.fileSizeBytes ?? null,
      duration_seconds: params.durationSeconds,
      error_message: params.errorMessage ?? null,
    })
    .eq('id', logId);

  if (error) {
    console.error('Failed to update backup log:', error.message);
  }
}
