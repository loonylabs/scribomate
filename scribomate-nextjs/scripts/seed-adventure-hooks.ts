/**
 * Dev-only: Seed Adventure Hooks
 *
 * Injects test `book_data.adventures.hooks[]` into a book so the
 * AdventureBuildPipeline can be exercised end-to-end without first
 * running the EXTRACT phase (which only ships in Phase 6).
 *
 * ─── USAGE ─────────────────────────────────────────────────────────────────
 *
 *   cd scribomate-nextjs
 *   npx tsx scripts/seed-adventure-hooks.ts <bookId>
 *
 * The book MUST have `targetAgeGroup` set to 7-8 / 9-11 / 12-13.
 *
 * ─── ENV ───────────────────────────────────────────────────────────────────
 *
 * Reads from .env.local.development. Required:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

import fs from 'fs';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ─── env loader (no dotenv dependency) ────────────────────────────────────
function loadEnv(filename: string): Record<string, string> {
  const envPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, 'utf-8');
  const env: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

const envFile = '.env.local.development';
const env = { ...process.env, ...loadEnv(envFile) };

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[seed-adventure-hooks] Missing env vars from', envFile);
  process.exit(1);
}

const bookId = process.argv[2];
if (!bookId) {
  console.error('[seed-adventure-hooks] Usage: npx tsx scripts/seed-adventure-hooks.ts <bookId>');
  process.exit(1);
}

const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

(async () => {
  const { data: bookRow, error: readErr } = await supabase
    .from('cnt_books')
    .select('id, title, book_data')
    .eq('id', bookId)
    .maybeSingle();

  if (readErr || !bookRow) {
    console.error('[seed-adventure-hooks] Book not found:', bookId, readErr?.message);
    process.exit(1);
  }

  const bookData = (bookRow.book_data ?? {}) as Record<string, unknown>;
  const bookSection = (bookData.book ?? {}) as Record<string, unknown>;
  const ageGroup = bookSection.targetAgeGroup as string | undefined;

  if (!ageGroup || !['7-8', '9-11', '12-13'].includes(ageGroup)) {
    console.error(
      `[seed-adventure-hooks] Book targetAgeGroup="${ageGroup}" is not Adventure-eligible (need 7-8 / 9-11 / 12-13)`,
    );
    process.exit(1);
  }

  // Load a few section IDs for sourceSectionIds
  const { data: sections } = await supabase
    .from('cnt_book_sections')
    .select('id')
    .eq('book_id', bookId)
    .order('section_order', { ascending: true })
    .limit(3);

  const sectionIds = (sections ?? []).map((s) => s.id);

  // Generic test hooks — pick the protagonist by name from the book if possible,
  // otherwise use a placeholder. The seed-script is for DEV only.
  const { data: entities } = await supabase
    .from('cnt_book_entities')
    .select('id, entity_id')
    .eq('book_id', bookId)
    .limit(5);

  const firstEntityId = entities?.[0]?.entity_id ?? 'protagonist';
  const otherEntityIds = (entities ?? []).slice(1).map((e) => e.entity_id);

  const testHooks = [
    {
      id: 'hook_seed_quest_1',
      title: { de: 'Das verlorene Geheimnis', en: 'The Lost Secret' },
      pitch: {
        de: 'Etwas Wichtiges aus der Welt des Buches ist verschwunden. Du musst es zurückbringen.',
        en: 'Something important from the book\'s world has disappeared. You must bring it back.',
      },
      summary: {
        de: 'Der Protagonist entdeckt, dass ein wertvoller Gegenstand fehlt, folgt Spuren durch vertraute Orte und überlistet schließlich denjenigen, der ihn genommen hat.',
        en: 'The protagonist discovers a precious item is missing, follows clues through familiar places, and finally outwits whoever took it.',
      },
      protagonistEntityId: firstEntityId,
      mainCharacterEntityIds: otherEntityIds,
      keyLocationHints: ['Zuhause', 'Verstecker Ort', 'Begegnungsort'],
      winConditionDraft: 'Den verlorenen Gegenstand zurückbringen',
      centralConflict: 'Wer hat den Gegenstand genommen und warum?',
      tone: 'adventurous' as const,
      themes: ['Freundschaft', 'Mut', 'Detektivarbeit'],
      estimatedDifficulty: 2,
      estimatedBeatCount: 5,
      sourceSectionIds: sectionIds,
    },
    {
      id: 'hook_seed_quest_2',
      title: { de: 'Die unbekannte Begegnung', en: 'The Unknown Encounter' },
      pitch: {
        de: 'Eine seltsame Figur erscheint und bittet um Hilfe. Aber kann man ihr vertrauen?',
        en: 'A strange figure appears asking for help. But can you trust them?',
      },
      summary: {
        de: 'Der Protagonist trifft einen Fremden mit einer Bitte. Im Verlauf der Quest entdeckt der Spieler die wahre Identität und Absicht des Fremden.',
        en: 'The protagonist meets a stranger with a request. Through the quest, the player discovers their true identity and intentions.',
      },
      protagonistEntityId: firstEntityId,
      mainCharacterEntityIds: otherEntityIds.slice(0, 2),
      keyLocationHints: ['Markt', 'Geheimer Ort'],
      winConditionDraft: 'Die wahre Identität des Fremden enthüllen',
      centralConflict: 'Vertrauen oder Misstrauen?',
      tone: 'mysterious' as const,
      themes: ['Vertrauen', 'Geheimnis', 'Identität'],
      estimatedDifficulty: 3,
      estimatedBeatCount: 6,
      sourceSectionIds: sectionIds,
    },
  ];

  const newBookData = {
    ...bookData,
    adventures: {
      isPlayable: true,
      hooks: testHooks,
      extractedAt: new Date().toISOString(),
    },
  };

  const { error: writeErr } = await supabase
    .from('cnt_books')
    .update({ book_data: newBookData })
    .eq('id', bookId);

  if (writeErr) {
    console.error('[seed-adventure-hooks] Write failed:', writeErr.message);
    process.exit(1);
  }

  console.log(`[seed-adventure-hooks] Seeded 2 test hooks into book "${bookRow.title}" (${bookId})`);
  console.log(`  - ${testHooks[0].id}: ${testHooks[0].title.de}`);
  console.log(`  - ${testHooks[1].id}: ${testHooks[1].title.de}`);
})();
