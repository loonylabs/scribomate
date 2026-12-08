export interface BackupLogEntry {
  id: string;
  started_at: string;
  completed_at: string | null;
  status: 'running' | 'success' | 'failure';
  storage_target: StorageTarget;
  file_name: string | null;
  file_size_bytes: number | null;
  duration_seconds: number | null;
  error_message: string | null;
  metadata: BackupMetadata;
}

export type StorageTarget = 'railway' | 'supabase' | 'both';

export interface BackupMetadata {
  pg_dump_version?: string;
  database_size_bytes?: number;
  tables_count?: number;
  railway_volume_path?: string;
}

export interface BackupResult {
  success: boolean;
  fileName: string;
  fileSizeBytes: number;
  durationSeconds: number;
  storageTarget: StorageTarget | null;
  error?: string;
}

export interface BackupCompleteParams {
  status: 'success' | 'failure';
  fileName?: string;
  fileSizeBytes?: number;
  durationSeconds: number;
  storageTarget?: StorageTarget;
  errorMessage?: string;
}
