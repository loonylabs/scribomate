#!/usr/bin/env tsx
/**
 * Upload a backup file to Supabase Storage.
 * Usage: npx tsx scripts/backup-upload.ts <file-path>
 */

import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { readFileSync } from 'fs';
import { basename, resolve } from 'path';

config({ path: resolve(__dirname, '../.env.local') });
config({ path: resolve(__dirname, '../.env.local.production') });

const BUCKET = 'system-backups';

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: backup-upload.ts <file-path>');
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required.');
    process.exit(1);
  }

  const supabase = createClient(url, key);
  const fileName = basename(filePath);
  const fileBuffer = readFileSync(filePath);

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(fileName, fileBuffer, {
      contentType: 'application/octet-stream',
      upsert: false,
    });

  if (error) {
    console.error(`Upload failed: ${error.message}`);
    process.exit(1);
  }

  console.log(`Uploaded: ${fileName}`);
}

main().catch(err => {
  console.error(`Fatal: ${err.message}`);
  process.exit(1);
});
