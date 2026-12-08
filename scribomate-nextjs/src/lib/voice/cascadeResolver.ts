/**
 * Multi-Voice V2 — Voice cascade resolver.
 *
 * Resolves a speaker name (e.g. "Tom", "Narrator") to a Gemini voice by
 * walking the container hierarchy:
 *
 *   Narrator → cnt_books.voice_config.narrator
 *   Named speaker →
 *     1. Linked entity (cnt_book_entities → cnt_entities.voice_config)
 *     2. Ad-hoc registry on book (cnt_books.voice_config.adhocSpeakers)
 *     3. World defaults (cnt_worlds.voice_config.characterDefaults)
 *     4. Series defaults (cnt_series.voice_config.characterDefaults)
 *     5. Deterministic fallback (pickUnusedVoice)
 *
 * Batching: `resolveSpeakerVoices` loads all container data **once** via
 * `prefetchCascadeData` and runs per-speaker resolution in-memory —
 * max 4 DB queries regardless of how many speakers are resolved.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { ELEVENLABS_VOICE_IDS } from './adminProviderVoices';
import type {
  BookVoiceConfig,
  ContainerVoiceConfig,
  EntityVoiceConfig,
  VoiceResolutionSource,
  VoiceId,
} from './types';

// Re-export for backward compat with existing importers.
export type { VoiceResolutionSource };

export interface ResolverContext {
  bookId: string;
  worldId?: string | null;
  seriesId?: string | null;
  /** Voices already used in the current section — avoided by fallback. */
  alreadyUsedVoices?: VoiceId[];
}

export interface ResolvedVoice {
  voice: VoiceId;
  source: VoiceResolutionSource;
}

type BookEntityRow = {
  entity_id: string;
  cnt_entities: {
    id: string;
    name: string;
    voice_config: EntityVoiceConfig | null;
    entity_type: string;
  };
};

interface PrefetchedCascadeData {
  bookCfg: BookVoiceConfig | null;
  worldId: string | null;
  seriesId: string | null;
  bookEntities: BookEntityRow[];
  worldCfg: ContainerVoiceConfig | null;
  seriesCfg: ContainerVoiceConfig | null;
}

/**
 * Deterministic name hash — same input always maps to same number.
 * Used by `pickUnusedVoice` so fallback assignments are stable across reloads.
 */
function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = ((h << 5) - h + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * Pick an ElevenLabs voice not already used in this section.
 *
 * If after the used-filter the pool is empty (more speakers than catalog
 * voices in one section), falls back to the full catalog to guarantee *some*
 * assignment. Deterministic via `hashName` so fallbacks are stable on reload.
 */
export function pickUnusedVoice(name: string, used: VoiceId[] = []): VoiceId {
  const available = ELEVENLABS_VOICE_IDS.filter((v) => !used.includes(v));
  const pool = available.length > 0 ? available : ELEVENLABS_VOICE_IDS;
  return pool[hashName(name) % pool.length];
}

/**
 * Normalize name for fuzzy matching (lowercase, strip punctuation).
 */
function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function matchByName<T extends { name?: string; entityName?: string }>(
  items: T[] | undefined,
  target: string,
  key: 'name' | 'entityName',
): T | undefined {
  if (!items) return undefined;
  const normTarget = normalizeName(target);
  return items.find((item) => {
    const candidate = item[key];
    return candidate && normalizeName(candidate) === normTarget;
  });
}

/**
 * Load all container data needed by the cascade in at most 4 queries.
 *
 * Query plan:
 *   Phase 1 (parallel): cnt_books + cnt_book_entities
 *   Phase 2 (parallel, conditional): cnt_worlds + cnt_series
 *
 * `ctx.worldId` / `ctx.seriesId` take precedence over the values on
 * `cnt_books` — matches the original single-speaker behavior.
 */
async function prefetchCascadeData(
  ctx: ResolverContext,
  supabase: SupabaseClient,
): Promise<PrefetchedCascadeData> {
  const bookPromise = supabase
    .from('cnt_books')
    .select('voice_config, world_id, series_id')
    .eq('id', ctx.bookId)
    .single();

  const entitiesPromise = supabase
    .from('cnt_book_entities')
    .select('entity_id, cnt_entities!inner(id, name, voice_config, entity_type)')
    .eq('book_id', ctx.bookId);

  const [{ data: book }, { data: bookEntitiesRaw }] = await Promise.all([
    bookPromise,
    entitiesPromise,
  ]);

  const bookCfg = (book?.voice_config as BookVoiceConfig | null) ?? null;
  const worldId = ctx.worldId ?? book?.world_id ?? null;
  const seriesId = ctx.seriesId ?? book?.series_id ?? null;
  const bookEntities = (bookEntitiesRaw as BookEntityRow[] | null) ?? [];

  const worldPromise = worldId
    ? supabase.from('cnt_worlds').select('voice_config').eq('id', worldId).single()
    : Promise.resolve({ data: null });
  const seriesPromise = seriesId
    ? supabase.from('cnt_series').select('voice_config').eq('id', seriesId).single()
    : Promise.resolve({ data: null });

  const [{ data: world }, { data: series }] = await Promise.all([worldPromise, seriesPromise]);

  return {
    bookCfg,
    worldId,
    seriesId,
    bookEntities,
    worldCfg: (world?.voice_config as ContainerVoiceConfig | null) ?? null,
    seriesCfg: (series?.voice_config as ContainerVoiceConfig | null) ?? null,
  };
}

/**
 * Pure (synchronous) resolution against prefetched container data.
 * Business logic mirrors the original single-call resolver step-for-step.
 */
function resolveSpeakerVoiceFromCache(
  speakerName: string,
  ctx: ResolverContext,
  data: PrefetchedCascadeData,
): ResolvedVoice {
  const used = ctx.alreadyUsedVoices ?? [];

  // 1. Narrator short-circuit
  if (normalizeName(speakerName) === 'narrator') {
    if (data.bookCfg?.narrator?.voiceName) {
      return { voice: data.bookCfg.narrator.voiceName, source: 'narrator' };
    }
    return { voice: pickUnusedVoice(speakerName, used), source: 'fallback' };
  }

  // 2. Linked entity by name match.
  //    NOTE: The actual DB column is `entity_type` (see migration
  //    20260109165051_remote_schema.sql). Earlier revisions of this code
  //    selected `type` which silently returned no rows — contributing to
  //    cross-section voice drift because the entity branch never fired.
  const entityMatch = data.bookEntities.find((row) => {
    const entity = row.cnt_entities;
    if (!entity || entity.entity_type !== 'character') return false;
    return normalizeName(entity.name) === normalizeName(speakerName);
  });

  if (entityMatch?.cnt_entities.voice_config?.voiceName) {
    return { voice: entityMatch.cnt_entities.voice_config.voiceName, source: 'entity' };
  }

  // 3. Ad-hoc registry in book — match by canonical name OR by any alias.
  //    Aliases are filled by the cast-book-characters UseCase so prose
  //    variants (e.g. "Turbo" / "der Frosch" for canonical "Turbosahne")
  //    resolve to the same voice instead of falling through to the hash-
  //    based fallback.
  if (data.bookCfg?.adhocSpeakers) {
    const normTarget = normalizeName(speakerName);
    const adhoc = data.bookCfg.adhocSpeakers.find((s) => {
      if (normalizeName(s.name) === normTarget) return true;
      if (s.aliases) {
        for (const alias of s.aliases) {
          if (normalizeName(alias) === normTarget) return true;
        }
      }
      return false;
    });
    if (adhoc?.voiceName) {
      return { voice: adhoc.voiceName, source: 'adhoc' };
    }
  }

  // 4. World defaults
  if (data.worldCfg) {
    const worldMatch = matchByName(data.worldCfg.characterDefaults, speakerName, 'entityName');
    if (worldMatch?.voiceName) {
      return { voice: worldMatch.voiceName, source: 'world' };
    }
  }

  // 5. Series defaults
  if (data.seriesCfg) {
    const seriesMatch = matchByName(data.seriesCfg.characterDefaults, speakerName, 'entityName');
    if (seriesMatch?.voiceName) {
      return { voice: seriesMatch.voiceName, source: 'series' };
    }
  }

  // 6. Deterministic fallback
  return { voice: pickUnusedVoice(speakerName, used), source: 'fallback' };
}

/**
 * Main resolver. Async because it hits Supabase for container data.
 *
 * For resolving multiple speakers at once, prefer `resolveSpeakerVoices`
 * which prefetches once and resolves the rest in-memory.
 *
 * `supabase` may be either a server client (with service role) or a browser
 * client — caller decides. Typically server-side.
 */
export async function resolveSpeakerVoice(
  speakerName: string,
  ctx: ResolverContext,
  supabase: SupabaseClient,
): Promise<ResolvedVoice> {
  const data = await prefetchCascadeData(ctx, supabase);
  return resolveSpeakerVoiceFromCache(speakerName, ctx, data);
}

/**
 * Batch-resolve multiple speakers with **one** container prefetch.
 * Tracks already-used voices to prefer variety in fallback cases.
 */
export async function resolveSpeakerVoices(
  speakers: string[],
  ctx: ResolverContext,
  supabase: SupabaseClient,
): Promise<Array<{ speaker: string; resolved: ResolvedVoice }>> {
  const data = await prefetchCascadeData(ctx, supabase);
  const results: Array<{ speaker: string; resolved: ResolvedVoice }> = [];
  const used: VoiceId[] = [...(ctx.alreadyUsedVoices ?? [])];

  for (const speaker of speakers) {
    const resolved = resolveSpeakerVoiceFromCache(
      speaker,
      { ...ctx, alreadyUsedVoices: used },
      data,
    );
    used.push(resolved.voice);
    results.push({ speaker, resolved });
  }
  return results;
}
