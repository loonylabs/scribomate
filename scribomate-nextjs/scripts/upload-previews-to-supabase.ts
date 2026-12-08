import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

/**
 * ============================================================================
 * Upload Voice Previews to Supabase Storage
 * ============================================================================
 *
 * Uploads all preview MP3 files from ./output/previews to the
 * 'tts-voice-previews' public bucket in Supabase.
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   cd scribomate-nextjs
 *   npx ts-node scripts/upload-previews-to-supabase.ts
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   1. Generate previews first:
 *      npx ts-node scripts/generate-voice-previews.ts
 *
 *   2. Environment variables (auto-loaded from .env.local):
 *      - NEXT_PUBLIC_SUPABASE_URL
 *      - SUPABASE_SERVICE_ROLE_KEY
 *
 *   3. Supabase bucket must exist (created by migration):
 *      20260116222209_add_voice_preview_bucket_deactivate_studio.sql
 *
 * ============================================================================
 * WORKFLOW
 * ============================================================================
 *
 *   For LOCAL development:
 *     1. Ensure local Supabase is running: npx supabase start
 *     2. Push migrations: npx supabase db push --local
 *     3. Use .env.local with local credentials (http://127.0.0.1:54321)
 *     4. Run this script
 *
 *   For CLOUD deployment:
 *     1. Push migrations: npx supabase db push
 *     2. Use .env.local with cloud credentials (https://xxx.supabase.co)
 *     3. Run this script
 *
 * ============================================================================
 * OUTPUT
 * ============================================================================
 *
 *   Files uploaded to: {SUPABASE_URL}/storage/v1/object/public/tts-voice-previews/
 *   Example: https://xxx.supabase.co/storage/v1/object/public/tts-voice-previews/de-DE-Neural2-G.mp3
 *
 * ============================================================================
 */

// ES Module compatibility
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

async function main() {
  loadEnv();

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    console.error('   Set these in your .env.local file');
    process.exit(1);
  }

  console.log('='.repeat(60));
  console.log('Upload Voice Previews to Supabase');
  console.log('='.repeat(60));
  console.log(`Supabase URL: ${supabaseUrl}`);

  // Initialize Supabase client with service role (admin access)
  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });

  const BUCKET_NAME = 'tts-voice-previews';

  // Allow overriding the source directory via --source-dir <path> so the
  // Gemini 3.1 generator (output/previews-v2) can reuse this uploader.
  // Relative paths resolve against the scribomate-nextjs root.
  const args = process.argv.slice(2);
  const sourceDirFlag = args.indexOf('--source-dir');
  const sourceDirArg = sourceDirFlag >= 0 ? args[sourceDirFlag + 1] : undefined;
  const previewsDir = sourceDirArg
    ? path.isAbsolute(sourceDirArg)
      ? sourceDirArg
      : path.join(__dirname, '..', sourceDirArg)
    : path.join(__dirname, '../output/previews');
  console.log(`Source dir:   ${previewsDir}`);

  if (!fs.existsSync(previewsDir)) {
    console.error(`❌ Previews directory not found: ${previewsDir}`);
    console.error('   Run generate-voice-previews.ts first');
    process.exit(1);
  }

  // Get all MP3 files
  const files = fs.readdirSync(previewsDir).filter((f) => f.endsWith('.mp3'));
  console.log(`Found ${files.length} preview files to upload\n`);

  let successCount = 0;
  let skipCount = 0;
  let failCount = 0;

  for (const filename of files) {
    const filePath = path.join(previewsDir, filename);
    const fileBuffer = fs.readFileSync(filePath);

    // Check if file already exists
    const { data: existingFile } = await supabase.storage
      .from(BUCKET_NAME)
      .list('', { search: filename });

    if (existingFile && existingFile.length > 0) {
      console.log(`   ⏭️  ${filename} (already exists)`);
      skipCount++;
      continue;
    }

    // Upload file
    const { error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filename, fileBuffer, {
        contentType: 'audio/mpeg',
        cacheControl: '31536000', // 1 year cache (static files)
        upsert: true,
      });

    if (error) {
      console.error(`   ❌ ${filename}: ${error.message}`);
      failCount++;
    } else {
      console.log(`   ✅ ${filename} (${(fileBuffer.length / 1024).toFixed(1)} KB)`);
      successCount++;
    }

    // Small delay to avoid rate limiting
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  console.log('\n' + '='.repeat(60));
  console.log(`✅ Uploaded: ${successCount}`);
  console.log(`⏭️  Skipped: ${skipCount}`);
  console.log(`❌ Failed: ${failCount}`);
  console.log('='.repeat(60));

  // Show public URL format
  console.log('\nPublic URL format:');
  console.log(`${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/{voiceId}.mp3`);
  console.log('\nExample:');
  console.log(`${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/de-DE-Neural2-G.mp3`);
}

main();
