/**
 * Multi-Voice V2 — Character details loader (entity-only).
 *
 * **Single Source of Truth:** `cnt_entities` + `cnt_book_entities` where
 * `entity_type = 'character'`. The loader does NOT fall back to the
 * whiteboard concept or the illustration array anymore — those surface
 * LLM prose, which is exactly what the entity-only model eliminated.
 *
 * **Legacy whiteboard books:** books created before the entity model were
 * backfilled with entity rows by a SQL migration; the loader no longer
 * migrates lazily from `book_data.book.whiteboardStoryConfig.concept` (see
 * `loadBookCharacterDetails` below).
 *
 * Story-Spark books without Export-Studio-initialization have NO
 * characters (neither entities nor concept). They intentionally return
 * an empty list — the user triggers extraction on demand via the
 * Characters-Card.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { coerceGender, type Gender } from '@/lib/api/schemas/entity.schemas';

export interface CharacterDetail {
  /**
   * `cnt_entities.id` — stable canonical reference so consumers can join
   * this record back against the illustration overlay
   * (`book_data.illustration.characters[i].entityId`) without relying on
   * name-matching. A later migration dropped `name` from the overlay,
   * so the id is now the join key used by `useCharacterIllustrations`.
   * Optional at the type level for legacy test fixtures; always populated
   * when produced by `loadBookCharacterDetails()`.
   */
  entityId?: string;
  /**
   * `cnt_entities.world_id` — used to deep-link from a book-context UI into
   * the WorldEditor (`/world-editor?worldId=…`) where base-level edits
   * happen. Optional because older records may not have a world link.
   */
  worldId?: string;
  name: string;
  description?: string;
  species?: string;
  gender?: Gender;
  /** Persona — vocal-tonal personality keywords. From `data.persona.traits`. */
  traits?: string[];
  /** Persona — 1-sentence voice style hint. From `data.persona.speakingStyle`. */
  speakingStyle?: string;
  /** Visual — physical appearance, hair/eyes/skin. From `data.visual.appearance`. */
  appearance?: string;
  /** Visual — typical clothing. From `data.visual.clothing`. */
  clothing?: string;
  /** Visual — accessories, scars, signature items. From `data.visual.distinctiveFeatures`. */
  distinctiveFeatures?: string;
  /** Identity — age label (qualitative). */
  age?: string;
  /** Visual — body type / stature. From `data.visual.bodyType`. */
  bodyType?: string;
  /** Visual — relative-height bucket. From `data.visual.heightCategory`. */
  heightCategory?: string;
  role?: string;
  isProtagonist?: boolean;
  /**
   * L1/L2/L3-merged prose TTI prompt seed (book-language). Takes the
   * variant.details.visualDescriptionPrompt when a variant is active,
   * else the book-override value, else the entity base. The cached
   * render-level `visualDescription` is separate (lives at L4 in the
   * illustration overlay) and read-only for the user.
   */
  visualDescriptionPrompt?: string;
  visualDescriptionPromptEnglish?: string;
  /**
   * Book-scoped variant definitions for this character. Array of
   * `CharacterVariant`-shaped objects; the UI reads these via the hook so
   * the variant-modal and metadata-modal don't need to touch
   * `book_data.illustration.characters[i].variantRenders` directly.
   *
   * Definitions only — no rendering artefacts. Rendering artefacts
   * continue to live in the illustration overlay.
   */
  variants?: Array<{
    id: string;
    name: string;
    details?: Record<string, unknown>;
    visualDescriptionPrompt?: string;
    visualDescriptionPromptEnglish?: string;
    voiceOverride?: { voice: string; stylePromptHint?: string };
  }>;
  /**
   * Entity-level voice config (`cnt_entities.voice_config`). Surfaced here
   * so the CharacterMetadataModal "Persönlichkeit" (personality) tab can display and edit
   * the `voicePhrase` (the stable per-character TTS anchor) without a
   * separate fetch. The full object is passed through so the save callback
   * can do a safe read-modify-write (preserving `voiceName` + other fields).
   */
  voiceConfig?: {
    voiceName?: string;
    voicePhrase?: { de?: string; en?: string };
    voicePhraseGeneratedFrom?: { de?: string; en?: string };
    updatedAt?: string;
  };
  /**
   * Optional provenance — which source provided each resolved field.
   * Populated only when the loader is called with `{ includeProvenance: true }`.
   * Used by UI to show "overridden in this book" badges. Variant-scoped
   * fields are marked `variant-override`.
   */
  _source?: Partial<Record<keyof CharacterDetail, 'entity' | 'book-override' | 'variant-override'>>;
}

/**
 * Normalized name key for merge-by-name de-duplication. Also used by
 * `upsertCharacterEntity()` and the cast route — **import from here as the
 * single source of truth**, do not redefine.
 */
export function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Reads optional freeform fields out of a JSONB container. Used for
 * Identity-flat lookup on `merged` and for sub-object lookup on
 * `merged.persona` / `merged.visual`.
 */
function readStringField(data: unknown, ...keys: string[]): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const obj = data as Record<string, unknown>;
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'string' && v.trim().length > 0) return v;
  }
  return undefined;
}

function readStringArrayField(data: unknown, ...keys: string[]): string[] | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const obj = data as Record<string, unknown>;
  for (const key of keys) {
    const v = obj[key];
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v as string[];
  }
  return undefined;
}

function readBoolField(data: unknown, key: string): boolean | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const v = (data as Record<string, unknown>)[key];
  return typeof v === 'boolean' ? v : undefined;
}

/**
 * Gets a sub-object container ("persona" | "visual") from a parent JSONB.
 * Returns `{}` when missing/malformed so callers can chain reads safely
 * without nullchecks. Keeps the schema-split read paths uniform whether
 * we're reading entity.data, cnt_book_entities.overrides, or variant.details.
 */
function readSubObject(parent: unknown, key: 'persona' | 'visual'): Record<string, unknown> {
  if (!parent || typeof parent !== 'object') return {};
  const v = (parent as Record<string, unknown>)[key];
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return v as Record<string, unknown>;
}

function readLangMap(obj: unknown, key: string): { de?: string; en?: string } | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const v = (obj as Record<string, unknown>)[key];
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const m = v as Record<string, unknown>;
  const de = typeof m.de === 'string' ? m.de : undefined;
  const en = typeof m.en === 'string' ? m.en : undefined;
  return (de || en) ? { de, en } : undefined;
}

function readVoiceConfig(raw: unknown): CharacterDetail['voiceConfig'] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const voiceName = typeof obj.voiceName === 'string' ? obj.voiceName : undefined;
  const voicePhrase = readLangMap(obj, 'voicePhrase');
  const voicePhraseGeneratedFrom = readLangMap(obj, 'voicePhraseGeneratedFrom');
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined;
  if (!voiceName && !voicePhrase && !voicePhraseGeneratedFrom) return undefined;
  return { voiceName, voicePhrase, voicePhraseGeneratedFrom, updatedAt };
}

type EntityJoinRow = {
  cnt_entities: {
    id: string;
    name: string;
    entity_type: string;
    description: string | null;
    data: unknown;
    tags: string[] | null;
    world_id: string | null;
    voice_config: unknown;
  };
  role: string | null;
  /**
   * Book-scoped override layer (L2). Shallow-merged onto entity.data at
   * read time — any non-null/non-empty field here beats the entity-base.
   */
  overrides: unknown;
  /**
   * Book-scoped variant definitions (L3). Array of `CharacterVariant`.
   * When a variant is active, its `details` merge on top of `overrides`
   * at read time.
   */
  variants: unknown;
};

/**
 * Merge entity.data (L1, world-global base) with cnt_book_entities.overrides
 * (L2, book-scoped override) and — when a variant is active — the variant's
 * details (L3, variant-scope). Higher layers win.
 *
 * Schema split: identity-flat keys shallow-merge across layers, but the
 * `persona` and `visual` sub-objects deep-merge — so an override that
 * touches only one persona key (e.g. `overrides.persona = { traits: [...]}`)
 * does NOT wipe sibling keys like `speakingStyle` from entity.data.persona.
 * This mirrors the deep-merge logic in `buildMergedOverrides`
 * (book-override route) so write-then-read round-trips are consistent.
 *
 * Layer model: see docs/CHARACTER-DATA-MODEL.md.
 */
function mergeSubObjectAcrossLayers(
  base: Record<string, unknown>,
  over: Record<string, unknown>,
  vari: Record<string, unknown>,
  key: 'persona' | 'visual',
): Record<string, unknown> | undefined {
  const baseSub = base[key];
  const overSub = over[key];
  const variSub = vari[key];
  const baseObj = (baseSub && typeof baseSub === 'object' && !Array.isArray(baseSub))
    ? (baseSub as Record<string, unknown>) : {};
  const overObj = (overSub && typeof overSub === 'object' && !Array.isArray(overSub))
    ? (overSub as Record<string, unknown>) : {};
  const variObj = (variSub && typeof variSub === 'object' && !Array.isArray(variSub))
    ? (variSub as Record<string, unknown>) : {};
  const merged = { ...baseObj, ...overObj, ...variObj };
  return Object.keys(merged).length === 0 ? undefined : merged;
}

function mergeBaseAndOverride(
  entityData: unknown,
  overrides: unknown,
  variantDetails?: unknown,
): Record<string, unknown> {
  const base = (entityData && typeof entityData === 'object') ? entityData as Record<string, unknown> : {};
  const over = (overrides && typeof overrides === 'object') ? overrides as Record<string, unknown> : {};
  const vari = (variantDetails && typeof variantDetails === 'object') ? variantDetails as Record<string, unknown> : {};
  // Shallow merge for identity-flat + passthrough fields (incl. legacy junk).
  const merged: Record<string, unknown> = { ...base, ...over, ...vari };
  // Deep-merge for persona / visual sub-objects so a partial override
  // (e.g. only persona.traits) preserves sibling keys (speakingStyle, …)
  // from the lower layer.
  const persona = mergeSubObjectAcrossLayers(base, over, vari, 'persona');
  const visual = mergeSubObjectAcrossLayers(base, over, vari, 'visual');
  if (persona) merged.persona = persona; else delete merged.persona;
  if (visual) merged.visual = visual; else delete merged.visual;
  return merged;
}

/**
 * Look up a variant definition inside a book-entity pivot row by id.
 * Returns `null` when the variant is missing or the `variants` array is
 * malformed — the caller then falls back to the base+override merge.
 */
function findVariantById(variants: unknown, variantId: string | undefined): Record<string, unknown> | null {
  if (!variantId) return null;
  if (!Array.isArray(variants)) return null;
  for (const entry of variants) {
    if (entry && typeof entry === 'object' && (entry as Record<string, unknown>).id === variantId) {
      return entry as Record<string, unknown>;
    }
  }
  return null;
}

/**
 * Which base-overridable keys we care about for provenance tracking.
 * `entityId` / `name` are not book-overridable in the UI, so they are
 * omitted — and `_source` is itself excluded by definition.
 *
 * Schema-split: provenance lookup walks the matching domain sub-object
 * (`persona` for traits/speakingStyle, `visual` for appearance/clothing/…,
 * flat for identity).
 */
const OVERRIDABLE_KEYS = [
  // Identity (flat)
  'species',
  'gender',
  'age',
  'role',
  'isProtagonist',
  'description',
  // Persona
  'traits',
  'speakingStyle',
  // Visual
  'appearance',
  'clothing',
  'distinctiveFeatures',
  'bodyType',
  'heightCategory',
  'visualDescriptionPrompt',
  'visualDescriptionPromptEnglish',
] as const;

type OverridableKey = typeof OVERRIDABLE_KEYS[number];

const PERSONA_KEYS = new Set<string>(['traits', 'speakingStyle']);
const VISUAL_KEYS = new Set<string>([
  'appearance',
  'clothing',
  'distinctiveFeatures',
  'bodyType',
  'heightCategory',
  'visualDescriptionPrompt',
  'visualDescriptionPromptEnglish',
]);

/**
 * Resolves which sub-object container holds `key` in a schema-split JSONB.
 * Returns `null` for Identity-flat keys (looked up directly on the parent).
 */
function getDomain(key: string): 'persona' | 'visual' | null {
  if (PERSONA_KEYS.has(key)) return 'persona';
  if (VISUAL_KEYS.has(key)) return 'visual';
  return null;
}

function hasOverrideValue(overrides: unknown, key: string): boolean {
  if (!overrides || typeof overrides !== 'object') return false;
  const domain = getDomain(key);
  const container = domain
    ? (overrides as Record<string, unknown>)[domain]
    : overrides;
  if (!container || typeof container !== 'object') return false;
  const obj = container as Record<string, unknown>;
  if (!(key in obj)) return false;
  const v = obj[key];
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

function buildProvenance(
  overrides: unknown,
  variantDetails?: unknown,
): Partial<Record<OverridableKey, 'entity' | 'book-override' | 'variant-override'>> {
  const out: Partial<Record<OverridableKey, 'entity' | 'book-override' | 'variant-override'>> = {};
  for (const key of OVERRIDABLE_KEYS) {
    if (hasOverrideValue(variantDetails, key)) {
      out[key] = 'variant-override';
    } else if (hasOverrideValue(overrides, key)) {
      out[key] = 'book-override';
    } else {
      out[key] = 'entity';
    }
  }
  return out;
}

function mapEntitiesToCharacterDetails(
  rows: EntityJoinRow[],
  options: {
    includeProvenance?: boolean;
    /**
     * Optional per-character active-variant map: `entityId → variantId`.
     * When a character has an active variant, its `details` merge on top
     * of the base+override layers before the CharacterDetail is emitted.
     * Missing entries default to "no variant active".
     */
    activeVariantByEntity?: Record<string, string | undefined>;
  } = {},
): CharacterDetail[] {
  return rows
    .filter((row) => row.cnt_entities?.entity_type === 'character')
    .map((row) => {
      const e = row.cnt_entities;
      const variantId = options.activeVariantByEntity?.[e.id];
      const variant = findVariantById(row.variants, variantId);
      const merged = mergeBaseAndOverride(e.data, row.overrides, variant?.details);
      const variantsArr: CharacterDetail['variants'] = Array.isArray(row.variants)
        ? (row.variants as Array<Record<string, unknown>>).map((v) => ({
            id: String(v.id ?? ''),
            name: String(v.name ?? ''),
            details: (v.details && typeof v.details === 'object')
              ? (v.details as Record<string, unknown>)
              : undefined,
            visualDescriptionPrompt:
              typeof v.visualDescriptionPrompt === 'string' ? v.visualDescriptionPrompt : undefined,
            visualDescriptionPromptEnglish:
              typeof v.visualDescriptionPromptEnglish === 'string'
                ? v.visualDescriptionPromptEnglish
                : undefined,
            voiceOverride:
              v.voiceOverride && typeof v.voiceOverride === 'object'
                ? {
                    voice: String(
                      (v.voiceOverride as Record<string, unknown>).voice ?? '',
                    ),
                    stylePromptHint:
                      typeof (v.voiceOverride as Record<string, unknown>).stylePromptHint === 'string'
                        ? String((v.voiceOverride as Record<string, unknown>).stylePromptHint)
                        : undefined,
                  }
                : undefined,
          }))
        : undefined;
      // Schema-split lookup: Identity reads flat, Persona reads from
      // `merged.persona`, Visual reads from `merged.visual`. Legacy top-
      // level fields are silently ignored — the migration lifts them
      // into the sub-objects.
      const personaData = readSubObject(merged, 'persona');
      const visualData = readSubObject(merged, 'visual');
      const detail: CharacterDetail = {
        entityId: e.id,
        worldId: e.world_id ?? undefined,
        name: e.name,
        // Identity (flat)
        description: readStringField(merged, 'description') ?? e.description ?? undefined,
        species: readStringField(merged, 'species'),
        gender: coerceGender(readStringField(merged, 'gender')),
        age: readStringField(merged, 'age'),
        role: readStringField(merged, 'role') ?? row.role ?? undefined,
        isProtagonist: readBoolField(merged, 'isProtagonist'),
        // Persona
        traits: readStringArrayField(personaData, 'traits') ?? e.tags ?? undefined,
        speakingStyle: readStringField(personaData, 'speakingStyle'),
        // Visual
        appearance: readStringField(visualData, 'appearance'),
        clothing: readStringField(visualData, 'clothing'),
        distinctiveFeatures: readStringField(visualData, 'distinctiveFeatures'),
        bodyType: readStringField(visualData, 'bodyType'),
        heightCategory: readStringField(visualData, 'heightCategory'),
        visualDescriptionPrompt: readStringField(visualData, 'visualDescriptionPrompt'),
        visualDescriptionPromptEnglish: readStringField(visualData, 'visualDescriptionPromptEnglish'),
        variants: variantsArr,
        voiceConfig: readVoiceConfig(e.voice_config),
      };
      if (options.includeProvenance) {
        detail._source = buildProvenance(row.overrides, variant?.details) as CharacterDetail['_source'];
      }
      return detail;
    });
}

async function readCharacterEntityRows(
  bookId: string,
  supabase: SupabaseClient,
): Promise<EntityJoinRow[]> {
  const { data } = await supabase
    .from('cnt_book_entities')
    .select('role, overrides, variants, cnt_entities!inner(id, name, entity_type, description, data, tags, world_id, voice_config)')
    .eq('book_id', bookId);
  return (data as unknown as EntityJoinRow[] | null) ?? [];
}

/**
 * Loads character details for a book from `cnt_entities` + the book-scope
 * `cnt_book_entities.overrides` layer.
 *
 * The lazy-migrate fallback that used to auto-build entities from a legacy
 * whiteboard concept is gone — a backfill SQL migration populated entities
 * for every legacy book, and a later SQL migration has since dropped the
 * concept character fields themselves.
 * A book with no entity rows now genuinely has no characters (e.g. a
 * Story-Spark book without Export-Studio init), which is a legitimate state.
 */
export async function loadBookCharacterDetails(
  bookId: string,
  supabase: SupabaseClient,
  options: {
    includeProvenance?: boolean;
    /**
     * Per-character active-variant map. When passed, each character's
     * active-variant `details` merge on top of base+override before the
     * CharacterDetail is returned. Caller typically derives this map from
     * `book_data.illustration.characters[i].{entityId, activeVariantId}`.
     */
    activeVariantByEntity?: Record<string, string | undefined>;
  } = {},
): Promise<CharacterDetail[]> {
  const rows = await readCharacterEntityRows(bookId, supabase);
  return mapEntitiesToCharacterDetails(rows, options);
}
