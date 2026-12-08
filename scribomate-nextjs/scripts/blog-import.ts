/**
 * Blog Post Import Script
 *
 * Reads a JSON draft from blog-posts/drafts/ and upserts it into
 * cms_blog_posts via the Supabase service role. Idempotent: safe to
 * run multiple times — uses (slug, locale) as the conflict key.
 *
 * ─── USAGE ─────────────────────────────────────────────────────────────────
 *
 *   cd scribomate-nextjs
 *
 *   # Import a single draft to local dev DB (default)
 *   npx tsx scripts/blog-import.ts blog-posts/drafts/<file>.json
 *
 *   # Or via npm script
 *   npm run blog:import -- blog-posts/drafts/<file>.json
 *
 *   # Import all drafts in the folder
 *   npm run blog:import -- --all
 *
 *   # Import to PRODUCTION (uses .env.local.production)
 *   npm run blog:import -- --env=prod blog-posts/drafts/<file>.json
 *
 *   # Dry run — validate JSON + show diff, no DB writes
 *   npm run blog:import -- --dry-run blog-posts/drafts/<file>.json
 *
 * ─── ENV ───────────────────────────────────────────────────────────────────
 *
 * Reads from .env.local.development (--env=dev, default) or
 * .env.local.production (--env=prod). Required variables:
 *
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

import fs from 'fs';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Minimal .env parser — avoids dotenv dependency.
function loadEnvFile(filePath: string): void {
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    // Strip surrounding quotes
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

// ─── Argument parsing ──────────────────────────────────────────────────────

const args = process.argv.slice(2);
const envFlag = args.find((a) => a.startsWith('--env='))?.split('=')[1] ?? 'dev';
const dryRun = args.includes('--dry-run');
const importAll = args.includes('--all');
const fileArgs = args.filter(
  (a) => !a.startsWith('--') && a.endsWith('.json'),
);

if (!importAll && fileArgs.length === 0) {
  console.error('❌ Error: Pass a draft file path or --all\n');
  console.error('Examples:');
  console.error('  npm run blog:import -- blog-posts/drafts/my-post.json');
  console.error('  npm run blog:import -- --all');
  console.error('  npm run blog:import -- --env=prod blog-posts/drafts/my-post.json');
  console.error('  npm run blog:import -- --dry-run blog-posts/drafts/my-post.json');
  process.exit(1);
}

// ─── Env loading ───────────────────────────────────────────────────────────

const envFile = envFlag === 'prod' ? '.env.local.production' : '.env.local.development';
const envPath = path.resolve(process.cwd(), envFile);
if (!fs.existsSync(envPath)) {
  console.error(`❌ Env file not found: ${envFile}`);
  process.exit(1);
}
loadEnvFile(envPath);

const supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey: string | undefined = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
// After process.exit, TS still doesn't narrow → assign to local consts
const SB_URL: string = supabaseUrl;
const SB_KEY: string = serviceRoleKey;

const ENV_LABEL = envFlag === 'prod' ? '🌐 PRODUCTION' : '💻 DEV (local)';
console.log(`\n📦 Blog Import — Target: ${ENV_LABEL}`);
console.log(`   URL: ${SB_URL}`);
if (dryRun) console.log('   🔍 DRY RUN — no DB writes\n');

// ─── Validation ────────────────────────────────────────────────────────────

const VALID_CATEGORIES = [
  'personalisierte-geschichten',
  'magie-des-erzaehlens',
  'selbst-schreiben',
  'wenn-die-zeit-fehlt',
  'ideen-und-inspiration',
] as const;
type Category = (typeof VALID_CATEGORIES)[number];

const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DraftPost {
  locale: 'de' | 'en';
  translationGroupId?: string | null;
  category: Category;
  slug: string;
  title: string;
  excerpt?: string | null;
  tags?: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string[] | null;
  isPublished?: boolean;
  showCta?: boolean;
  content: { type: 'doc'; content: unknown[] };
}

function validateDraft(draft: unknown, file: string): DraftPost {
  if (!draft || typeof draft !== 'object') {
    throw new Error(`${file}: not a JSON object`);
  }
  const d = draft as Record<string, unknown>;

  if (d.locale !== 'de' && d.locale !== 'en') {
    throw new Error(`${file}: locale must be 'de' or 'en' (got ${JSON.stringify(d.locale)})`);
  }
  if (typeof d.category !== 'string' || !(VALID_CATEGORIES as readonly string[]).includes(d.category)) {
    throw new Error(
      `${file}: category must be one of ${VALID_CATEGORIES.join(', ')} (got ${JSON.stringify(d.category)})`,
    );
  }
  if (typeof d.slug !== 'string' || !SLUG_REGEX.test(d.slug)) {
    throw new Error(`${file}: slug must be lowercase alphanumeric with hyphens (got ${JSON.stringify(d.slug)})`);
  }
  if (
    d.translationGroupId !== undefined &&
    d.translationGroupId !== null &&
    (typeof d.translationGroupId !== 'string' || !UUID_REGEX.test(d.translationGroupId))
  ) {
    throw new Error(`${file}: translationGroupId must be a UUID (got ${JSON.stringify(d.translationGroupId)})`);
  }
  if (typeof d.title !== 'string' || d.title.length < 1 || d.title.length > 500) {
    throw new Error(`${file}: title must be 1-500 chars`);
  }
  if (!d.content || typeof d.content !== 'object') {
    throw new Error(`${file}: content missing or not an object`);
  }
  const c = d.content as Record<string, unknown>;
  if (c.type !== 'doc') {
    throw new Error(`${file}: content.type must be 'doc'`);
  }
  if (d.tags !== undefined && (!Array.isArray(d.tags) || d.tags.some((t) => typeof t !== 'string'))) {
    throw new Error(`${file}: tags must be string[]`);
  }
  return d as unknown as DraftPost;
}

// ─── Reading time calculation ──────────────────────────────────────────────

function countWordsInTiptap(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  const n = node as Record<string, unknown>;
  let count = 0;
  if (n.type === 'text' && typeof n.text === 'string') {
    count += n.text.trim().split(/\s+/).filter(Boolean).length;
  }
  if (Array.isArray(n.content)) {
    for (const child of n.content) count += countWordsInTiptap(child);
  }
  return count;
}

function calculateReadingTimeMinutes(content: unknown): number {
  const words = countWordsInTiptap(content);
  return Math.max(1, Math.round(words / 200));
}

// ─── DB upsert ─────────────────────────────────────────────────────────────

async function upsertDraft(
  client: SupabaseClient,
  draft: DraftPost,
  fileName: string,
): Promise<void> {
  const readingTime = calculateReadingTimeMinutes(draft.content);
  const wordCount = countWordsInTiptap(draft.content);

  console.log(`\n  📄 ${fileName}`);
  console.log(`     ${draft.locale.toUpperCase()} | ${draft.category} | ${draft.title}`);
  console.log(`     Slug:        /blog/${draft.category}/${draft.slug}`);
  console.log(`     Words:       ${wordCount} (~${readingTime} min)`);
  console.log(`     Published:   ${draft.isPublished ? '✅ live' : '📝 draft'}`);
  console.log(`     Show CTA:    ${draft.showCta ?? true ? 'yes' : 'no'}`);
  console.log(`     Tags:        ${(draft.tags ?? []).join(', ') || '—'}`);
  if (draft.translationGroupId) {
    console.log(`     Trans-Group: ${draft.translationGroupId}`);
  }

  if (dryRun) {
    console.log('     🔍 dry-run — skipping DB write');
    return;
  }

  // Look up existing post by (slug, locale) — both fields form the unique key.
  const { data: existing } = await client
    .from('cms_blog_posts')
    .select('id')
    .eq('slug', draft.slug)
    .eq('locale', draft.locale)
    .maybeSingle();

  // translation_group_id only included when explicitly set in the draft.
  // Omitting it on UPDATE preserves the existing DB value; on INSERT the
  // DB DEFAULT (gen_random_uuid()) takes over. Setting it on UPDATE
  // re-pairs the post with its sibling locale.
  const payload = {
    locale: draft.locale,
    category: draft.category,
    slug: draft.slug,
    title: draft.title,
    excerpt: draft.excerpt ?? null,
    content: draft.content,
    tags: draft.tags ?? [],
    reading_time_minutes: readingTime,
    seo_title: draft.seoTitle ?? null,
    seo_description: draft.seoDescription ?? null,
    seo_keywords: draft.seoKeywords ?? null,
    is_published: draft.isPublished ?? false,
    show_cta: draft.showCta ?? true,
    ...(draft.translationGroupId
      ? { translation_group_id: draft.translationGroupId }
      : {}),
  };

  if (existing) {
    const { error } = await client
      .from('cms_blog_posts')
      .update(payload)
      .eq('id', existing.id);
    if (error) throw new Error(`Update failed: ${error.message}`);
    console.log(`     ✅ Updated (id: ${existing.id})`);
  } else {
    const { data, error } = await client
      .from('cms_blog_posts')
      .insert(payload)
      .select('id')
      .single();
    if (error) throw new Error(`Insert failed: ${error.message}`);
    console.log(`     ✅ Inserted (id: ${data.id})`);
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const draftsDir = path.resolve(process.cwd(), 'blog-posts/drafts');
  let files: string[];

  if (importAll) {
    if (!fs.existsSync(draftsDir)) {
      console.error(`❌ Drafts folder not found: ${draftsDir}`);
      process.exit(1);
    }
    files = fs
      .readdirSync(draftsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join('blog-posts/drafts', f));
    if (files.length === 0) {
      console.log('   ℹ️  No JSON drafts found.');
      return;
    }
    console.log(`   Found ${files.length} draft(s) in blog-posts/drafts/`);
  } else {
    files = fileArgs;
  }

  // Confirm prod imports
  if (envFlag === 'prod' && !dryRun) {
    console.log('\n⚠️  PRODUCTION import requested.');
    console.log('   Set CONFIRM_PROD=yes to proceed.');
    if (process.env.CONFIRM_PROD !== 'yes') {
      console.log('   Aborted (set CONFIRM_PROD=yes to override).');
      process.exit(1);
    }
  }

  const client = createClient(SB_URL, SB_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let success = 0;
  let failed = 0;

  for (const file of files) {
    const fullPath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(fullPath)) {
      console.error(`\n  ❌ ${file}: file not found`);
      failed++;
      continue;
    }
    try {
      const raw = fs.readFileSync(fullPath, 'utf8');
      const draft = validateDraft(JSON.parse(raw), file);
      await upsertDraft(client, draft, path.basename(file));
      success++;
    } catch (err) {
      console.error(`\n  ❌ ${file}:`);
      console.error(`     ${err instanceof Error ? err.message : String(err)}`);
      failed++;
    }
  }

  console.log(`\n📊 Summary: ${success} succeeded, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n💥 Fatal:', err);
  process.exit(1);
});
