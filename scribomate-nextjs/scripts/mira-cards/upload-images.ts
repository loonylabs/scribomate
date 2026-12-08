import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

/**
 * ============================================================================
 * Mira Cards — Card Image Upload to Supabase Storage
 * ============================================================================
 *
 * Reads PNG files from `output/cards-production/`, converts each to WebP via
 * sharp, uploads to bucket `mira-cards-images/cards/<stem>.webp`. Tonight
 * pitches no longer have their own images (the UI renders pitches as a
 * triptych of the three required cards instead), so only cards are uploaded.
 *
 * Whitelist enforcement: only uploads files whose stem matches an
 * `image_path` in cards.json. Prevents accidentally uploading stale or
 * removed cards (e.g. `wildcard`, `family`).
 *
 * Resume-safe: skips files that already exist in the bucket (unless --force).
 * Idempotent: re-runs without --force are a no-op for already-uploaded files.
 *
 * ============================================================================
 * USAGE
 * ============================================================================
 *
 *   npx tsx scripts/mira-cards/upload-images.ts                           # all cards
 *   npx tsx scripts/mira-cards/upload-images.ts --dry                     # plan, no upload
 *   npx tsx scripts/mira-cards/upload-images.ts --limit 10                # cap at 10
 *   npx tsx scripts/mira-cards/upload-images.ts --id hero-dragon          # one specific
 *   npx tsx scripts/mira-cards/upload-images.ts --id hero-dragon --force  # force overwrite
 *
 * ============================================================================
 * PREREQUISITES
 * ============================================================================
 *
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  (bypasses RLS; only service_role can write)
 *
 *   Auto-loaded from .env / .env.local / .env.local.development in
 *   scribomate-nextjs/.
 *
 * Migration applied: bucket 'mira-cards-images' must exist
 * (supabase/migrations/20260526120000_mira_cards_foundation.sql).
 * ============================================================================
 */

const BUCKET = 'mira-cards-images';
const REMOTE_FOLDER = 'cards';
const SOURCE_DIR_REL = 'scripts/mira-cards/output/cards-production';
const WEBP_QUALITY = 85;

interface CliArgs {
  source?: string;
  id?: string;
  limit?: number;
  force: boolean;
  dry: boolean;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  const result: CliArgs = {
    force: false,
    dry: false,
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source' && args[i + 1]) {
      result.source = args[i + 1];
      i++;
    } else if (args[i] === '--id' && args[i + 1]) {
      result.id = args[i + 1];
      i++;
    } else if (args[i] === '--limit' && args[i + 1]) {
      const n = parseInt(args[i + 1]!, 10);
      if (!Number.isFinite(n) || n < 1) {
        console.error(`Invalid --limit: ${args[i + 1]}`);
        process.exit(1);
      }
      result.limit = n;
      i++;
    } else if (args[i] === '--force') {
      result.force = true;
    } else if (args[i] === '--dry') {
      result.dry = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      printHelp();
      process.exit(0);
    }
  }
  return result;
}

function printHelp() {
  console.log(`
Mira Cards — Card Image Upload (PNG → WebP → Supabase Storage)

USAGE:
  npx tsx scripts/mira-cards/upload-images.ts [OPTIONS]

OPTIONS:
  --source <dir>     Override source PNG directory
                     (default: ${SOURCE_DIR_REL})
  --id <cardId>      Upload only one specific card by id
  --limit <N>        Max new uploads per run
  --force            Overwrite existing remote files
  --dry              Plan only, no uploads
  --help, -h         Show this help

EXAMPLES:
  # Upload all 64+ cards
  npx tsx scripts/mira-cards/upload-images.ts

  # Plan first
  npx tsx scripts/mira-cards/upload-images.ts --dry
`);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnv() {
  const envFiles = [
    path.join(__dirname, '../../.env'),
    path.join(__dirname, '../../.env.local'),
    path.join(__dirname, '../../.env.local.development'),
  ];
  for (const envPath of envFiles) {
    if (!fs.existsSync(envPath)) continue;
    const envConfig = fs.readFileSync(envPath, 'utf8');
    envConfig.split('\n').forEach((rawLine) => {
      const line = rawLine.replace(/\r$/, '');
      const match = line.match(/^([^=]+)=(.*)$/);
      if (match) {
        const key = match[1]!.trim();
        const value = match[2]!.trim().replace(/^['"](.*)['"]$/, '$1');
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    });
    console.log(`[env] loaded ${path.basename(envPath)}`);
  }
}

function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.');
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Build a `localStem → remoteBucketPath` map from cards.json.
 *
 * Single source of truth is each card's `image_path` (e.g.
 * "cards/hero-unicorn-senna.webp"). Local PNG filenames are derived as
 * `path.basename(image_path, '.webp') + '.png'`, the bucket key is the
 * full `image_path` verbatim. This lets card IDs stay stable (DB-references)
 * while the persona name rides along in the filename (e.g. id `hero-unicorn`
 * → file `hero-unicorn-senna.png` → bucket key `cards/hero-unicorn-senna.webp`).
 */
function loadCardFileMap(): Map<string, string> {
  const cardsPath = path.join(__dirname, '../../src/lib/data/mira-cards/cards.json');
  const cardsJson = JSON.parse(fs.readFileSync(cardsPath, 'utf8'));
  const map = new Map<string, string>();
  for (const c of cardsJson.cards as Array<{ image_path: string }>) {
    map.set(path.basename(c.image_path, '.webp'), c.image_path);
  }
  return map;
}

async function listRemoteFiles(
  supabase: ReturnType<typeof createServiceClient>,
): Promise<Set<string>> {
  const { data, error } = await supabase.storage.from(BUCKET).list(REMOTE_FOLDER, { limit: 1000 });
  if (error) {
    console.error(`Failed to list remote files in '${REMOTE_FOLDER}/': ${error.message}`);
    process.exit(1);
  }
  return new Set((data ?? []).map((entry) => entry.name));
}

function bytesToKb(n: number): string {
  return `${(n / 1024).toFixed(1)} KB`;
}

async function convertToWebp(pngPath: string): Promise<Buffer> {
  return sharp(pngPath).webp({ quality: WEBP_QUALITY }).toBuffer();
}

interface UploadResult {
  id: string;
  status: 'ok' | 'skip' | 'fail';
  pngBytes?: number;
  webpBytes?: number;
  durationMs?: number;
  error?: string;
}

async function uploadOne(
  supabase: ReturnType<typeof createServiceClient>,
  remotePath: string,
  pngPath: string,
): Promise<UploadResult> {
  const id = path.basename(remotePath, '.webp');
  const startMs = Date.now();
  try {
    const pngBytes = fs.statSync(pngPath).size;
    const webpBuf = await convertToWebp(pngPath);
    const webpBytes = webpBuf.length;

    const { error } = await supabase.storage.from(BUCKET).upload(remotePath, webpBuf, {
      contentType: 'image/webp',
      upsert: true,
    });
    if (error) {
      return { id, status: 'fail', error: error.message };
    }
    return { id, status: 'ok', pngBytes, webpBytes, durationMs: Date.now() - startMs };
  } catch (e) {
    return { id, status: 'fail', error: e instanceof Error ? e.message : String(e) };
  }
}

async function main() {
  loadEnv();
  const cli = parseArgs();

  const sourceRel = cli.source ?? SOURCE_DIR_REL;
  const sourceDir = path.isAbsolute(sourceRel)
    ? sourceRel
    : path.join(__dirname, '../..', sourceRel);

  if (!fs.existsSync(sourceDir)) {
    console.error(`Source directory does not exist: ${sourceDir}`);
    process.exit(1);
  }

  const fileMap = loadCardFileMap();

  const allPngs = fs
    .readdirSync(sourceDir)
    .filter((f) => f.toLowerCase().endsWith('.png'))
    .sort();

  const validPngs = allPngs.filter((f) => fileMap.has(path.basename(f, '.png')));
  const droppedPngs = allPngs.filter((f) => !fileMap.has(path.basename(f, '.png')));

  const candidates = cli.id
    ? validPngs.filter((f) => path.basename(f, '.png') === cli.id)
    : validPngs;

  if (cli.id && candidates.length === 0) {
    console.error(`No valid PNG found for --id ${cli.id} in ${sourceDir} (or id is not in whitelist).`);
    process.exit(1);
  }

  const supabase = createServiceClient();
  const remoteExisting = await listRemoteFiles(supabase);

  interface PlanItem {
    id: string;
    remotePath: string;
    pngPath: string;
    skip: boolean;
    skipReason?: string;
  }
  const plan: PlanItem[] = candidates.map((f) => {
    const id = path.basename(f, '.png');
    const remotePath = fileMap.get(id)!;
    const remoteName = path.basename(remotePath);
    const pngPath = path.join(sourceDir, f);
    if (!cli.force && remoteExisting.has(remoteName)) {
      return { id, remotePath, pngPath, skip: true, skipReason: 'already exists in bucket' };
    }
    return { id, remotePath, pngPath, skip: false };
  });

  const toUpload = plan.filter((p) => !p.skip);
  const willSkip = plan.filter((p) => p.skip);
  const limited = cli.limit ? toUpload.slice(0, cli.limit) : toUpload;
  const cappedOut = cli.limit ? toUpload.slice(cli.limit) : [];

  console.log('='.repeat(70));
  console.log('Mira Cards — Card Image Upload (PNG → WebP → Supabase)');
  console.log('='.repeat(70));
  console.log(`Bucket:      ${BUCKET}`);
  console.log(`Folder:      ${REMOTE_FOLDER}/`);
  console.log(`Source:      ${path.relative(process.cwd(), sourceDir)}`);
  console.log(`Whitelist:   ${fileMap.size} valid IDs (image_path-based)`);
  console.log(`Pool:        ${validPngs.length} matching PNG(s)`);
  if (droppedPngs.length > 0) {
    console.log(`Dropped:     ${droppedPngs.length} non-whitelisted PNG(s)`);
  }
  console.log(`Will skip:   ${willSkip.length}`);
  console.log(`Will upload: ${limited.length}${cli.limit ? `  (capped from ${toUpload.length} by --limit ${cli.limit})` : ''}`);
  if (cappedOut.length > 0) {
    console.log(`Capped out:  ${cappedOut.length}  (re-run to continue)`);
  }
  console.log('='.repeat(70));

  if (cli.dry) {
    console.log('\nDRY RUN — would upload:');
    for (const p of limited) console.log(`  + ${p.id}`);
    if (willSkip.length > 0) {
      console.log('\nDRY RUN — would skip:');
      for (const p of willSkip) console.log(`  - ${p.id}  (${p.skipReason})`);
    }
    if (droppedPngs.length > 0) {
      console.log('\nDRY RUN — dropped (not in whitelist):');
      for (const f of droppedPngs) console.log(`  ! ${path.basename(f, '.png')}`);
    }
    console.log('\nNo changes made.');
    process.exit(0);
  }

  if (limited.length === 0) {
    console.log('\nNothing to do.');
    if (willSkip.length > 0) {
      console.log('All requested files already exist (use --force to overwrite).');
    }
    process.exit(0);
  }

  const results: UploadResult[] = [];
  for (let i = 0; i < limited.length; i++) {
    const item = limited[i]!;
    const progress = `[${i + 1}/${limited.length}]`;
    process.stdout.write(`\n${progress} ${item.id} … `);
    const res = await uploadOne(supabase, item.remotePath, item.pngPath);
    results.push(res);
    if (res.status === 'ok') {
      console.log(`OK — ${bytesToKb(res.pngBytes!)} → ${bytesToKb(res.webpBytes!)}  (${res.durationMs}ms)`);
    } else {
      console.error(`FAIL — ${res.error}`);
    }
  }

  const okCount = results.filter((r) => r.status === 'ok').length;
  const failCount = results.filter((r) => r.status === 'fail').length;

  console.log('\n' + '='.repeat(70));
  console.log(`DONE — uploaded: ${okCount}, skipped: ${willSkip.length}, failed: ${failCount}`);
  if (failCount > 0) {
    console.log('\nFailures (re-run to retry):');
    for (const r of results.filter((r) => r.status === 'fail')) {
      console.log(`  - ${r.id}: ${r.error}`);
    }
  }
  if (cappedOut.length > 0) {
    console.log(`\n${cappedOut.length} file(s) capped out by --limit. Re-run to continue.`);
  }
  console.log('='.repeat(70));

  process.exit(failCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
