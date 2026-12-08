/**
 * ElevenLabs Voice Design — Design-First generator for the TTS voice-persona library.
 *
 * Workflow (slot-aware): `design()` is FREE (no voice slot, returns several
 * previews); only `create()` consumes one of the 30 Creator slots. So we split
 * the two:
 *
 *   1. --design <key>   → design() returns several previews, saves EVERY one as
 *                         previews/<key>-pN.mp3 + records generatedVoiceIds in
 *                         pending.json. NO slot burned. Listen, pick the best.
 *   2. --pick <key> <n> → create() from the chosen preview → 1 slot → results.json.
 *                         Replaces any prior voice for that key (frees its slot).
 *
 * Source of truth for the personas is `personas.data.ts` / `docs/TTS-VOICE-PERSONAS.md`.
 *
 * Usage (from scribomate-nextjs/):
 *   npx tsx scripts/voice-design/design-voices.ts --design ju1-lebhaft-w
 *   npx tsx scripts/voice-design/design-voices.ts --design            # next undone persona
 *   npx tsx scripts/voice-design/design-voices.ts --pick ju1-lebhaft-w 2
 *   npx tsx scripts/voice-design/design-voices.ts --status
 *   npx tsx scripts/voice-design/design-voices.ts --purge             # authoritative cleanup
 *
 * Tuning levers (eleven_ttv_v3): best-of-N previews is the primary one — listen
 * to all previews and --pick the best. The API ignores `quality` for v3 (400);
 * optional re-roll knobs: --guidance <n> (lower = freer/more natural), --enhance
 * (AI expands the description; for "Jung" personas it may add age terms, which the
 * provider restricts).
 *
 * Requires ELEVENLABS_API_KEY (loaded from .env.local).
 * IMPORTANT: run in the FOREGROUND — a backgrounded tsx child survives when its
 * parent shell is stopped and races results.json.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync, renameSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { PERSONAS, type PersonaVoice } from './personas.data';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RESULTS_PATH = join(__dirname, 'results.json');
const PENDING_PATH = join(__dirname, 'pending.json');
const PREVIEW_DIR = join(__dirname, 'previews');

const TTV_MODEL = 'eleven_ttv_v3';
const OUTPUT_FORMAT = 'mp3_44100_128';

// Central preview archive (gitignored), shared with the Gemini generator. Naming
// matches the existing convention `{lang}-{Model}-{Voice}.mp3` (previews-v2), so
// upload-previews-to-supabase.ts --source-dir output/previews-v2 can reuse it.
const OUTPUT_PREVIEWS_DIR = join(__dirname, '../../output/previews-v2');
const OUTPUT_LANG = 'de-DE';
const OUTPUT_MODEL_TOKEN = 'ElevenLabsV3';

// German sample text (100–1000 chars) so the voice is DESIGNED + previewed in
// German. NOT autoGenerateText — that produces an English sample → "German voice
// reading English" previews. (Synthesis still passes language_code per call.)
const GERMAN_SAMPLE =
  'Komm, setz dich zu mir und hör gut zu. Heute erzähle ich dir eine Geschichte ' +
  'von fernen Wäldern, von mutigen Freunden und von einem großen Abenteuer, das ' +
  'niemand je vergessen wird. Bist du bereit? Dann lass uns gemeinsam beginnen.';

type Results = Record<string, { voiceId: string; name: string; gender: string }>;
type PreviewMeta = { n: number; generatedVoiceId: string; durationSecs?: number; language?: string };
type Pending = Record<string, { previews: PreviewMeta[] }>;
type DesignKnobs = { guidanceScale?: number; shouldEnhance?: boolean };

function loadEnvLocal(): void {
  for (const file of ['.env.local', '.env']) {
    const p = join(process.cwd(), file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim().replace(/^['"](.*)['"]$/, '$1');
      }
    }
  }
}

function loadJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}
const loadResults = (): Results => loadJson<Results>(RESULTS_PATH, {});
const loadPending = (): Pending => loadJson<Pending>(PENDING_PATH, {});
const saveResults = (r: Results): void => writeFileSync(RESULTS_PATH, JSON.stringify(r, null, 2));
const savePending = (p: Pending): void => writeFileSync(PENDING_PATH, JSON.stringify(p, null, 2));

function findPersona(key: string): PersonaVoice {
  const p = PERSONAS.find((x) => x.key === key);
  if (!p) throw new Error(`unknown persona key "${key}" (see personas.data.ts)`);
  return p;
}

/** design() one persona → save all previews to mp3 + pending.json. No slot. */
async function design(client: ElevenLabsClient, persona: PersonaVoice, knobs: DesignKnobs): Promise<void> {
  const knobInfo = [
    knobs.guidanceScale !== undefined ? `guidance=${knobs.guidanceScale}` : '',
    knobs.shouldEnhance ? 'enhance' : '',
  ].filter(Boolean).join(', ');
  console.log(`🎨 design ${persona.key}  (${TTV_MODEL}${knobInfo ? `, ${knobInfo}` : ''})`);
  const t0 = Date.now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const req: any = {
    voiceDescription: persona.designPrompt,
    modelId: TTV_MODEL,
    outputFormat: OUTPUT_FORMAT,
    text: GERMAN_SAMPLE,
  };
  if (knobs.guidanceScale !== undefined) req.guidanceScale = knobs.guidanceScale;
  if (knobs.shouldEnhance) req.shouldEnhance = true;
  const res = await client.textToVoice.design(req);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const previews: any[] = (res as any)?.previews ?? [];
  if (previews.length === 0) throw new Error('design() returned no previews');

  mkdirSync(PREVIEW_DIR, { recursive: true });
  const metas: PreviewMeta[] = [];
  previews.forEach((pv, i) => {
    const n = i + 1;
    const gid: string = pv.generatedVoiceId ?? pv.generated_voice_id;
    const b64: string | undefined = pv.audioBase64 ?? pv.audio_base_64;
    const lang: string | undefined = pv.language;
    const dur: number | undefined = pv.durationSecs ?? pv.duration_secs;
    if (b64) writeFileSync(join(PREVIEW_DIR, `${persona.key}-p${n}.mp3`), Buffer.from(b64, 'base64'));
    metas.push({ n, generatedVoiceId: gid, durationSecs: dur, language: lang });
    const langFlag = lang && lang !== 'de' ? `  ⚠️ language=${lang}` : '';
    console.log(`   p${n}: ${gid}  (${dur ?? '?'}s)${langFlag}`);
  });

  const pending = loadPending();
  pending[persona.key] = { previews: metas };
  savePending(pending);

  console.log(`✅ ${previews.length} previews → previews/${persona.key}-p*.mp3  (${Date.now() - t0}ms, NO slot)`);
  console.log(`   listen, then: --pick ${persona.key} <n>`);
}

/**
 * create() the chosen preview → 1 slot → results.json. Replaces a prior voice.
 *
 * `alias`: materialise the preview under a DIFFERENT key (e.g. a narrator voice
 * pulled from a persona's roll). The source persona's other previews stay
 * pending + on disk, so further --pick calls (incl. the persona's own) still work.
 * Run the alias pick(s) BEFORE the source persona's own pick (that one clears
 * the pending entry).
 */
async function pick(client: ElevenLabsClient, sourceKey: string, n: number, alias?: string): Promise<void> {
  const persona = findPersona(sourceKey);
  const pending = loadPending();
  const entry = pending[sourceKey];
  if (!entry) throw new Error(`no pending previews for "${sourceKey}" — run --design ${sourceKey} first`);
  const pv = entry.previews.find((p) => p.n === n);
  if (!pv) throw new Error(`preview p${n} not found for "${sourceKey}" (have ${entry.previews.map((p) => p.n).join(',')})`);

  const targetKey = alias ?? sourceKey;
  const isAlias = targetKey !== sourceKey;
  const displayName = isAlias ? targetKey : persona.name;

  const results = loadResults();
  const oldId = results[targetKey]?.voiceId;

  console.log(`🎯 create ${targetKey}${isAlias ? ` (alias of ${sourceKey})` : ''} from preview p${n} (${pv.generatedVoiceId})…`);
  const created = await client.textToVoice.create({
    voiceName: displayName,
    voiceDescription: persona.designPrompt,
    generatedVoiceId: pv.generatedVoiceId,
    labels: { app: 'scribomate', persona: targetKey, gender: persona.gender },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const voiceId: string = (created as any)?.voiceId ?? (created as any)?.voice_id;
  if (!voiceId) throw new Error('create() returned no voiceId');

  results[targetKey] = { voiceId, name: displayName, gender: persona.gender };
  saveResults(results);
  console.log(`✅ ${targetKey} → ${voiceId}  (1 slot used, saved to results.json)`);

  if (oldId && oldId !== voiceId) {
    try {
      await client.voices.delete(oldId);
      console.log(`🗑️  freed prior slot ${oldId}`);
    } catch (e) {
      console.error(`⚠️ could not delete prior voice ${oldId}: ${(e instanceof Error ? e.message : String(e)).slice(0, 120)}`);
    }
  }

  // Keep the chosen preview as <targetKey>.mp3 (reference for the live voice).
  const src = join(PREVIEW_DIR, `${sourceKey}-p${n}.mp3`);
  const dst = join(PREVIEW_DIR, `${targetKey}.mp3`);
  if (existsSync(src)) {
    try {
      if (existsSync(dst)) unlinkSync(dst);
      renameSync(src, dst);
    } catch {
      /* ignore */
    }
  }
  console.log(`📁 kept previews/${targetKey}.mp3 as reference`);

  if (isAlias) {
    // Alias pick: keep the source persona's remaining previews pickable.
    entry.previews = entry.previews.filter((p) => p.n !== n);
    pending[sourceKey] = entry;
    savePending(pending);
  } else {
    // Own pick: drop the source persona's leftover previews + pending entry.
    for (const p of entry.previews) {
      if (p.n === n) continue;
      const f = join(PREVIEW_DIR, `${sourceKey}-p${p.n}.mp3`);
      if (existsSync(f)) {
        try {
          unlinkSync(f);
        } catch {
          /* ignore */
        }
      }
    }
    delete pending[sourceKey];
    savePending(pending);
  }
}

/** Print where each persona stands: done (results) / pending (designed) / open. */
function status(): void {
  const results = loadResults();
  const pending = loadPending();
  let done = 0;
  let pend = 0;
  let open = 0;
  for (const p of PERSONAS) {
    if (results[p.key]?.voiceId) {
      console.log(`✅ ${p.key.padEnd(16)} ${results[p.key].voiceId}`);
      done++;
    } else if (pending[p.key]) {
      console.log(`🎨 ${p.key.padEnd(16)} ${pending[p.key].previews.length} previews pending → --pick ${p.key} <n>`);
      pend++;
    } else {
      console.log(`⬜ ${p.key.padEnd(16)} open`);
      open++;
    }
  }
  // Extras: voices in results that aren't one of the 15 profiles (e.g. narrator aliases).
  const personaKeys = new Set(PERSONAS.map((p) => p.key));
  const extras = Object.keys(results).filter((k) => !personaKeys.has(k));
  for (const k of extras) {
    console.log(`➕ ${k.padEnd(20)} ${results[k].voiceId}  (extra)`);
  }
  const slots = done + extras.length;
  console.log(`\n${done} done · ${pend} pending · ${open} open  (of ${PERSONAS.length} profiles)` +
    (extras.length ? ` + ${extras.length} extra` : '') +
    `  →  ${slots} slots used / 30`);
}

/**
 * Tidy previews/: keep exactly one <key>.mp3 per used voice (results.json) plus
 * the -pN previews of still-pending personas (needed for --pick); delete all the
 * rest (old single-previews, cmp-*, stray keys). Safe to run anytime.
 */
function tidy(): void {
  if (!existsSync(PREVIEW_DIR)) {
    console.log('No previews/ dir — nothing to tidy.');
    return;
  }
  const results = loadResults();
  const pending = loadPending();
  const keepExact = new Set(Object.keys(results).map((k) => `${k}.mp3`));
  const pendingKeys = Object.keys(pending);
  let kept = 0;
  let removed = 0;
  for (const f of readdirSync(PREVIEW_DIR)) {
    if (!f.endsWith('.mp3')) continue;
    const isFinal = keepExact.has(f);
    const isPendingPreview = pendingKeys.some((k) => new RegExp(`^${k}-p\\d+\\.mp3$`).test(f));
    if (isFinal || isPendingPreview) {
      kept++;
      continue;
    }
    try {
      unlinkSync(join(PREVIEW_DIR, f));
      removed++;
      console.log(`🗑️  ${f}`);
    } catch {
      /* ignore */
    }
  }
  console.log(`\ntidy: kept ${kept}, removed ${removed}.`);
}

/** Remove ONE voice: delete from the account (free slot) + results.json + its mp3. */
async function remove(client: ElevenLabsClient, key: string): Promise<void> {
  const results = loadResults();
  const entry = results[key];
  if (!entry) {
    console.log(`"${key}" not in results.json — nothing to remove.`);
    return;
  }
  try {
    await client.voices.delete(entry.voiceId);
    console.log(`🗑️  deleted voice ${entry.voiceId} (${key})`);
  } catch (e) {
    console.error(`⚠️ delete failed for ${entry.voiceId}: ${(e instanceof Error ? e.message : String(e)).slice(0, 140)}`);
  }
  delete results[key];
  saveResults(results);
  const mp3 = join(PREVIEW_DIR, `${key}.mp3`);
  if (existsSync(mp3)) {
    try {
      unlinkSync(mp3);
    } catch {
      /* ignore */
    }
  }
  console.log(`✅ removed ${key} from results + previews. (slot freed)`);
}

/** Delete every voice listed in results.json (free slots), then clear it. */
async function deleteAll(client: ElevenLabsClient): Promise<void> {
  const results = loadResults();
  const keys = Object.keys(results);
  if (keys.length === 0) {
    console.log('Nothing to delete (results.json empty).');
    return;
  }
  let del = 0;
  let fail = 0;
  for (const k of keys) {
    const id = results[k].voiceId;
    try {
      await client.voices.delete(id);
      del++;
      console.log(`🗑️  ${k.padEnd(16)} ${id}`);
    } catch (e) {
      fail++;
      console.error(`❌ delete ${k} (${id}): ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`);
    }
  }
  saveResults({});
  console.log(`\nDeleted ${del}, failed ${fail}. results.json cleared.`);
}

/**
 * Authoritative cleanup: list ALL account voices, delete every one labeled
 * app=scribomate (our designed voices), then clear results.json. Use this when
 * results.json drifted from the account (e.g. a runaway batch overwrote it).
 */
async function purge(client: ElevenLabsClient): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: any = await client.voices.getAll();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const voices: any[] = all?.voices ?? [];
  const ours = voices.filter((v) => (v.labels ?? {}).app === 'scribomate');
  console.log(`Account has ${voices.length} voices; ${ours.length} tagged app=scribomate.`);
  let del = 0;
  let fail = 0;
  for (const v of ours) {
    const id = v.voiceId ?? v.voice_id;
    try {
      await client.voices.delete(id);
      del++;
      console.log(`🗑️  ${String(v.name ?? '').padEnd(24)} ${id}`);
    } catch (e) {
      fail++;
      console.error(`❌ ${id}: ${(e instanceof Error ? e.message : String(e)).slice(0, 140)}`);
    }
  }
  saveResults({});
  savePending({});
  console.log(`\nPurged ${del}, failed ${fail}. results.json + pending.json cleared.`);
}

/**
 * Export the final reference mp3s into the shared output archive
 * (output/previews-v2/{lang}-ElevenLabsV3-{key}.mp3), matching the Gemini
 * generator's convention so the same Supabase uploader can pick them up.
 */
function exportToOutput(): void {
  const results = loadResults();
  const keys = Object.keys(results);
  if (keys.length === 0) {
    console.log('results.json empty — nothing to export.');
    return;
  }
  mkdirSync(OUTPUT_PREVIEWS_DIR, { recursive: true });
  // Files are named by voiceId (the UI's stable identifier — see
  // elevenLabsPreviewKey). Drop any stale ElevenLabsV3 previews first so an
  // earlier naming scheme (e.g. key-based) can't leave orphans behind.
  const prefix = `${OUTPUT_LANG}-${OUTPUT_MODEL_TOKEN}-`;
  for (const f of readdirSync(OUTPUT_PREVIEWS_DIR)) {
    if (f.startsWith(prefix) && f.endsWith('.mp3')) {
      try {
        unlinkSync(join(OUTPUT_PREVIEWS_DIR, f));
      } catch {
        /* ignore */
      }
    }
  }
  let copied = 0;
  let missing = 0;
  for (const k of keys) {
    const src = join(PREVIEW_DIR, `${k}.mp3`);
    if (!existsSync(src)) {
      console.warn(`⚠️ no reference mp3 for ${k} (run --pick first)`);
      missing++;
      continue;
    }
    const name = `${prefix}${results[k].voiceId}.mp3`;
    copyFileSync(src, join(OUTPUT_PREVIEWS_DIR, name));
    copied++;
    console.log(`📤 ${name}  (${k})`);
  }
  console.log(`\nexported ${copied}, missing ${missing} → output/previews-v2/`);
  console.log('upload: npx tsx scripts/upload-previews-to-supabase.ts --source-dir output/previews-v2');
}

/** List all account voices (debug) — name, id, app-label. */
async function list(client: ElevenLabsClient): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: any = await client.voices.getAll();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const voices: any[] = all?.voices ?? [];
  console.log(`Account has ${voices.length} voices:`);
  for (const v of voices) {
    const id = v.voiceId ?? v.voice_id;
    const app = (v.labels ?? {}).app === 'scribomate' ? ' [scribomate]' : '';
    console.log(`  ${String(v.name ?? '').padEnd(28)} ${id}${app}`);
  }
}

function argValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  if (i === -1) return undefined;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : undefined;
}

async function main() {
  loadEnvLocal();
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error('❌ ELEVENLABS_API_KEY not set (.env.local).');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const client = new ElevenLabsClient({ apiKey });

  if (args.includes('--status')) return status();
  if (args.includes('--tidy')) return tidy();
  if (args.includes('--export')) return exportToOutput();
  if (args.includes('--list')) return list(client);
  if (args.includes('--purge')) return purge(client);
  if (args.includes('--delete-all')) return deleteAll(client);

  if (args.includes('--remove')) {
    const key = argValue(args, '--remove');
    if (!key) {
      console.error('Usage: --remove <key>   e.g. --remove ju4-cool-w');
      process.exit(1);
    }
    return remove(client, key);
  }

  if (args.includes('--pick')) {
    const key = argValue(args, '--pick');
    const nStr = key ? args[args.indexOf('--pick') + 2] : undefined;
    const n = Number(nStr);
    if (!key || !Number.isInteger(n) || n < 1) {
      console.error('Usage: --pick <key> <previewNumber> [--as <targetKey>]   e.g. --pick ju1-lebhaft-w 2');
      process.exit(1);
    }
    const alias = argValue(args, '--as');
    return pick(client, key, n, alias);
  }

  if (args.includes('--design')) {
    const guidanceRaw = argValue(args, '--guidance');
    const knobs: DesignKnobs = {
      guidanceScale: guidanceRaw !== undefined ? Number(guidanceRaw) : undefined,
      shouldEnhance: args.includes('--enhance'),
    };
    const explicitKey = argValue(args, '--design');
    let persona: PersonaVoice;
    if (explicitKey) {
      persona = findPersona(explicitKey);
    } else {
      const results = loadResults();
      const pending = loadPending();
      const next = PERSONAS.find((p) => !results[p.key]?.voiceId && !pending[p.key]);
      if (!next) {
        console.log('Nothing to design — every persona is done or already has pending previews. (--status)');
        return;
      }
      persona = next;
    }
    return design(client, persona, knobs);
  }

  console.log(`Voice-design CLI. Modes:
  --design [key] [--guidance n] [--enhance]   design previews for ONE persona (next undone if no key). NO slot.
  --pick <key> <n> [--as <k2>]   create the chosen preview as a real voice. 1 slot → results.json.
                                 --as materialises it under a 2nd key (e.g. a narrator) without
                                 consuming the source persona — do alias picks BEFORE the own pick.
  --status                       show done / pending / open per persona.
  --tidy                         keep one <key>.mp3 per used voice, delete the rest.
  --export                       copy reference mp3s → output/previews-v2/de-DE-ElevenLabsV3-<key>.mp3.
  --list                         list all account voices.
  --remove <key>                 delete one voice (account + results + mp3). Frees a slot.
  --purge                        delete all app=scribomate voices + clear results/pending.
  --delete-all                   delete voices listed in results.json.`);
}

main().catch((e) => {
  console.error('\n❌ failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
