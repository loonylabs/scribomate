#!/usr/bin/env node
/**
 * One-shot: downloads the 9 Mira cards for the landing band directly from the
 * Supabase bucket `mira-cards-images` and stores them as WebP (q=82) in
 * public/landing/mira-cards/.
 *
 * Authoritative source = `mira-cards-images` bucket (see loadCards.ts +
 * `image_path` in cards.json). Hero IDs carry persona suffixes; we use
 * the real DB IDs so the landing page stays visually consistent with the live
 * deck.
 *
 * ENV: reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from
 * .env.local (local or cloud, depending on the active env file).
 *
 * Idempotent: overwrites existing files.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createClient } from '@supabase/supabase-js';
import { config as loadDotenv } from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

loadDotenv({ path: path.join(PROJECT_ROOT, '.env.local') });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_ROLE) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'landing', 'mira-cards');
const BUCKET = 'mira-cards-images';

// Real IDs from cards.json — same as the band component's PICKS + HAND.
const CARDS = [
  // Picks
  'hero-unicorn-senna',
  'setting-echo-wood',
  'conflict-cold-winter-day',
  // Hand
  'hero-astronaut-mara',
  'setting-frost-river',
  'setting-lantern-workshop',
  'hero-snow-leopard-nuru',
  'object-compass-sirius',
  'hero-dragon-borian',
];

// Old mockup files no longer used — clean them up to avoid stale assets.
const STALE = [
  'conflict-quarrel.webp',
  'conflict-runaway-shadow.webp',
  'hero-astronaut.webp',
  'hero-dragon.webp',
  'hero-snow-leopard.webp',
];

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  for (const stale of STALE) {
    const p = path.join(OUT_DIR, stale);
    try {
      await fs.unlink(p);
      console.log(`  ✗ deleted stale ${stale}`);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  for (const id of CARDS) {
    const bucketPath = `cards/${id}.webp`;
    const { data, error } = await supabase.storage.from(BUCKET).download(bucketPath);
    if (error || !data) {
      console.error(`  ✗ ${id}: download failed`, error?.message);
      process.exit(1);
    }
    const inputBuf = Buffer.from(await data.arrayBuffer());
    const out = path.join(OUT_DIR, `${id}.webp`);
    await sharp(inputBuf).webp({ quality: 82, effort: 6 }).toFile(out);
    const stat = await fs.stat(out);
    console.log(
      `  ✓ ${id.padEnd(28)} ${(inputBuf.length / 1024).toFixed(0).padStart(4)} KB → ${(stat.size / 1024)
        .toFixed(0)
        .padStart(4)} KB`,
    );
  }

  const all = await fs.readdir(OUT_DIR);
  let totalKb = 0;
  for (const f of all) {
    const s = await fs.stat(path.join(OUT_DIR, f));
    totalKb += s.size / 1024;
  }
  console.log(`\n  Total: ${all.length} files, ${totalKb.toFixed(0)} KB`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
