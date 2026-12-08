import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

/**
 * ============================================================================
 * Upload Thumbnail Reference Images to Supabase Storage
 * ============================================================================
 *
 * Uploads all thumbnail reference PNG files from ./output/thumbnail-references/ to the
 * 'thumbnail-style-references' public bucket in Supabase.
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx ts-node scripts/upload-thumbnail-references-to-supabase.ts
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   1. Generate images first:
 *      npx ts-node scripts/generate-thumbnail-references.ts
 *
 *   2. Environment variables (auto-loaded from .env.local):
 *      - NEXT_PUBLIC_SUPABASE_URL
 *      - SUPABASE_SERVICE_ROLE_KEY
 *
 *   3. Supabase bucket must exist (created by migration):
 *      20260208130000_add_thumbnail_reference_bucket.sql
 *
 * ============================================================================
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnv() {
  const envFiles = [
    path.join(__dirname, '../.env'),
    path.join(__dirname, '../.env.local'),
  ];

  for (const envPath of envFiles) {
    if (fs.existsSync(envPath)) {
      const envConfig = fs.readFileSync(envPath, 'utf8');
      envConfig.split('\n').forEach((line) => {
        const match = line.match(/^([^=]+)=(.*)$/);
        if (match) {
          const key = match[1].trim();
          const value = match[2].trim().replace(/^['"](.*)['"]$/, '$1');
          if (!process.env[key]) {
            process.env[key] = value;
          }
        }
      });
      console.log(`.env file loaded: ${path.basename(envPath)}`);
    }
  }
}

function getMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    default: return 'image/png';
  }
}

async function main() {
  loadEnv();

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    console.error('Set these in your .env.local file');
    process.exit(1);
  }

  console.log('='.repeat(60));
  console.log('Upload Thumbnail References to Supabase');
  console.log('='.repeat(60));
  console.log(`Supabase URL: ${supabaseUrl}`);

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });

  const BUCKET_NAME = 'thumbnail-style-references';
  const inputDir = path.join(__dirname, '../output/thumbnail-references');

  if (!fs.existsSync(inputDir)) {
    console.error(`Directory not found: ${inputDir}`);
    console.error('Run generate-thumbnail-references.ts first');
    process.exit(1);
  }

  const files = fs.readdirSync(inputDir).filter((f) =>
    /\.(png|jpg|jpeg|webp)$/i.test(f)
  );
  console.log(`Found ${files.length} image files to upload\n`);

  let successCount = 0;
  let skipCount = 0;
  let failCount = 0;

  for (const filename of files) {
    const filePath = path.join(inputDir, filename);
    const fileBuffer = fs.readFileSync(filePath);

    // Check if file already exists
    const { data: existingFile } = await supabase.storage
      .from(BUCKET_NAME)
      .list('', { search: filename });

    if (existingFile && existingFile.length > 0) {
      console.log(`   Skip ${filename} (already exists)`);
      skipCount++;
      continue;
    }

    const { error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filename, fileBuffer, {
        contentType: getMimeType(filename),
        cacheControl: '31536000', // 1 year cache
        upsert: true,
      });

    if (error) {
      console.error(`   FAIL ${filename}: ${error.message}`);
      failCount++;
    } else {
      console.log(`   OK ${filename} (${(fileBuffer.length / 1024).toFixed(1)} KB)`);
      successCount++;
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  console.log('\n' + '='.repeat(60));
  console.log(`Uploaded: ${successCount} | Skipped: ${skipCount} | Failed: ${failCount}`);
  console.log('='.repeat(60));

  if (successCount > 0 || skipCount > 0) {
    console.log(`\nPublic URL format:`);
    console.log(`${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/{filename}.png`);
  }
}

main();
