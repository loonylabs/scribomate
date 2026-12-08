import { createClient } from '@supabase/supabase-js';
import fs from 'fs/promises';
import path from 'path';

const SUPABASE_BUCKET = 'system-backups';

function getVolumePath(): string {
  const volumePath = process.env.BACKUP_VOLUME_PATH;
  if (!volumePath) throw new Error('BACKUP_VOLUME_PATH not set');
  return volumePath;
}

export function generateFileName(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}-${pad(now.getMinutes())}`;
  return `backup_${date}_${time}.dump.gpg`;
}

export function getVolumeFilePath(fileName: string): string {
  return path.join(getVolumePath(), fileName);
}

export async function saveToVolume(sourcePath: string, fileName: string): Promise<string> {
  const volumePath = getVolumePath();
  await fs.mkdir(volumePath, { recursive: true });
  const destPath = path.join(volumePath, fileName);
  await fs.copyFile(sourcePath, destPath);
  return destPath;
}

export async function getFileSize(filePath: string): Promise<number> {
  const stats = await fs.stat(filePath);
  return stats.size;
}

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase env vars not set');
  return createClient(url, key);
}

export async function saveToSupabaseStorage(filePath: string, fileName: string): Promise<void> {
  const supabase = getSupabaseClient();
  const fileBuffer = await fs.readFile(filePath);

  const { error } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .upload(fileName, fileBuffer, {
      contentType: 'application/octet-stream',
      upsert: false,
    });

  if (error) throw new Error(`Supabase Storage upload failed: ${error.message}`);
}

export async function cleanupSupabaseStorage(retentionDays: number): Promise<void> {
  const supabase = getSupabaseClient();
  const { data: files, error } = await supabase.storage.from(SUPABASE_BUCKET).list();
  if (error || !files) return;

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - retentionDays);

  const oldFiles = files.filter(f => new Date(f.created_at) < cutoff);
  if (oldFiles.length === 0) return;

  const { error: deleteError } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .remove(oldFiles.map(f => f.name));

  if (deleteError) {
    console.error('Supabase Storage cleanup failed:', deleteError.message);
  }
}

export async function cleanupOldBackups(retentionDays: number): Promise<void> {
  const volumePath = getVolumePath();
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  let entries: string[];
  try {
    entries = await fs.readdir(volumePath);
  } catch {
    return; // directory doesn't exist yet
  }

  for (const entry of entries) {
    if (!entry.endsWith('.dump.gpg')) continue;
    const filePath = path.join(volumePath, entry);
    try {
      const stats = await fs.stat(filePath);
      if (stats.mtimeMs < cutoff) {
        await fs.unlink(filePath);
      }
    } catch {
      // skip files we can't stat/delete
    }
  }
}
