#!/usr/bin/env tsx
/**
 * Backup Helper — Supabase Storage access for restore script.
 *
 * Usage:
 *   npx tsx scripts/backup-helper.ts list
 *   npx tsx scripts/backup-helper.ts download <fileName>
 *   npx tsx scripts/backup-helper.ts download-latest
 *
 * Requires .env.local with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 */

import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { resolve } from 'path';

// Load .env.local from project root
config({ path: resolve(__dirname, '../.env.local') });
// Also try .env.local.production as fallback
config({ path: resolve(__dirname, '../.env.local.production') });

const BUCKET = 'system-backups';

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Error: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
    console.error('Make sure .env.local or .env.local.production exists with these values.');
    process.exit(1);
  }
  return createClient(url, key);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function listBackups() {
  const supabase = getSupabaseClient();
  const { data: files, error } = await supabase.storage.from(BUCKET).list(undefined, {
    sortBy: { column: 'created_at', order: 'desc' },
  });

  if (error) {
    console.error(`Error listing backups: ${error.message}`);
    process.exit(1);
  }

  if (!files || files.length === 0) {
    console.log('No backups found in Supabase Storage.');
    return;
  }

  // Filter out .emptyFolderPlaceholder
  const backups = files.filter(f => f.name.endsWith('.dump.gpg'));

  if (backups.length === 0) {
    console.log('No backup files found.');
    return;
  }

  console.log(`\nAvailable backups (${backups.length}):\n`);
  console.log('  Name                                     Size        Created');
  console.log('  ' + '-'.repeat(75));

  for (const file of backups) {
    const size = formatBytes(file.metadata?.size ?? 0);
    const created = new Date(file.created_at).toLocaleString();
    console.log(`  ${file.name.padEnd(42)} ${size.padEnd(11)} ${created}`);
  }
  console.log('');
}

async function downloadBackup(fileName: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage.from(BUCKET).download(fileName);

  if (error) {
    console.error(`Error downloading backup: ${error.message}`);
    process.exit(1);
  }

  // Write binary to stdout
  const buffer = Buffer.from(await data.arrayBuffer());
  process.stdout.write(buffer);
}

async function downloadLatest() {
  const supabase = getSupabaseClient();
  const { data: files, error } = await supabase.storage.from(BUCKET).list(undefined, {
    sortBy: { column: 'created_at', order: 'desc' },
  });

  if (error) {
    console.error(`Error listing backups: ${error.message}`);
    process.exit(1);
  }

  const backups = files?.filter(f => f.name.endsWith('.dump.gpg'));
  if (!backups || backups.length === 0) {
    console.error('No backups found in Supabase Storage.');
    process.exit(1);
  }

  const latest = backups[0];
  // Print filename to stderr so stdout stays clean for binary data
  console.error(`Downloading: ${latest.name}`);
  await downloadBackup(latest.name);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case 'list':
      await listBackups();
      break;
    case 'download':
      if (!args[0]) {
        console.error('Usage: backup-helper.ts download <fileName>');
        process.exit(1);
      }
      await downloadBackup(args[0]);
      break;
    case 'download-latest':
      await downloadLatest();
      break;
    default:
      console.error('Backup Helper — Supabase Storage access for restore operations.\n');
      console.error('Commands:');
      console.error('  list               List all backups with sizes and dates');
      console.error('  download <file>    Download a specific backup (binary to stdout)');
      console.error('  download-latest    Download the most recent backup (binary to stdout)');
      process.exit(1);
  }
}

main().catch(err => {
  console.error(`Fatal error: ${err.message}`);
  process.exit(1);
});
