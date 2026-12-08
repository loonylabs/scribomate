/**
 * loadAdventureContextBundle — single source of truth for "all book data
 * an adventure use-case needs as context".
 *
 * Called by both the AdventurePrepPipeline (compress + extract phases) and
 * the AdventureBuildPipeline (load-context phase) so every use case sees
 * the same context shape. Pulls together:
 *
 *   - book_data.book.{targetAgeGroup, language, bookType}
 *   - book_data.book.whiteboardStoryConfig.concept.*  (genre, setting,
 *     plot, sections, narrativeStyle, writingGuidance)
 *   - book_data.book.sparkSeed.{childName, childAge, derivedPitch}
 *   - Full CharacterDetail[] from loadBookCharacterDetails (R40-aware —
 *     traits, speakingStyle, appearance, persona, variants, voice)
 *   - cnt_book_sections with content + FNV-hash for cache invalidation
 *   - book_data.adventures (existing sectionContexts, hooks, …) when
 *     present, so consumers can decide whether to skip Prep
 *
 * The bundle is pure data; no LLM calls, no writes. Cheap to call
 * (a handful of Supabase reads, parallelised internally).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  loadBookCharacterDetails,
  type CharacterDetail,
} from '@/lib/voice/characterDetailsLoader';
import { hashSectionContent, resolveSectionContent } from './sectionHash';
import {
  type AdventureEligibleAgeGroup,
  type BookDataAdventuresField,
} from '@/shared/types/adventure.types';
import { deriveAdventureMaturity } from './maturity';

export interface AdventureConceptGenre {
  name?: string;
  description?: string;
}

export interface AdventureConceptSetting {
  name?: string;
  atmosphere?: string;
  description?: string;
  visualAesthetic?: string;
}

export interface AdventureConceptPlot {
  premise?: string;
  keyMoments?: string[];
}

export interface AdventureConceptSectionOutline {
  index: number;
  title?: string;
  outline?: string;
}

export interface AdventureConceptNarrativeStyle {
  tone?: string;
  tense?: string;
  perspective?: string;
  linguisticStyle?: string;
  sentenceComplexity?: string;
  temporalStructure?: string;
  narrativeTechnique?: string;
}

export interface AdventureConceptWritingGuidance {
  avoidances?: string;
  descriptionDensity?: string;
}

export interface AdventureConcept {
  title?: string;
  genre?: AdventureConceptGenre;
  setting?: AdventureConceptSetting;
  plot?: AdventureConceptPlot;
  sections?: AdventureConceptSectionOutline[];
  narrativeStyle?: AdventureConceptNarrativeStyle;
  writingGuidance?: AdventureConceptWritingGuidance;
}

export interface AdventureSparkSeed {
  childName?: string;
  childAge?: number;
  derivedPitch?: string;
}

export interface AdventureBundleSection {
  id: string;
  name: string | null;
  sectionOrder: number;
  /** Raw source content (selected_draft.content || drafts[0].content). */
  content: string | null;
  /** FNV-1a hash of `content`. Null when content is empty/missing. */
  contentHash: string | null;
}

export interface AdventureContextBundle {
  bookId: string;
  bookTitle: string | null;
  bookType?: string;
  bookLanguage: 'de' | 'en';
  /** Adventure-eligible age group OR null when book is age-gated out. */
  targetAgeGroup: AdventureEligibleAgeGroup | null;
  /** Raw ageGroup string from DB (for 422-error attribution). */
  rawAgeGroup: string | null;

  concept?: AdventureConcept;
  sparkSeed?: AdventureSparkSeed;

  /** Full CharacterDetail[] from loadBookCharacterDetails — never reduced. */
  characters: CharacterDetail[];

  /** All sections of the book, ordered by section_order ASC. */
  sections: AdventureBundleSection[];

  /** Existing book_data.adventures (sectionContexts, hooks, …). */
  adventures?: BookDataAdventuresField;
}

/**
 * Load every piece of book context an adventure use-case might need.
 *
 * Throws when the book can't be read (404, RLS); returns a bundle with
 * `targetAgeGroup=null` when the book exists but is age-gated out
 * (caller decides whether to 422 or proceed).
 */
export async function loadAdventureContextBundle(
  bookId: string,
  supabase: SupabaseClient,
): Promise<AdventureContextBundle> {
  // Three reads in parallel — book, sections, characters. Each handles its
  // own error surfacing.
  const [bookRowRes, sectionRowsRes, characters] = await Promise.all([
    supabase
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', bookId)
      .maybeSingle(),
    supabase
      .from('cnt_book_sections')
      .select('id, name, section_order, selected_draft, drafts')
      .eq('book_id', bookId)
      .order('section_order', { ascending: true }),
    loadBookCharacterDetails(bookId, supabase),
  ]);

  if (bookRowRes.error || !bookRowRes.data) {
    throw new Error(
      `loadAdventureContextBundle: book not found (${bookId}): ${bookRowRes.error?.message ?? 'no row'}`,
    );
  }

  const bookRow = bookRowRes.data;
  const bookData = (bookRow.book_data ?? {}) as Record<string, unknown>;
  const bookMeta = (bookData.book ?? {}) as Record<string, unknown>;

  const rawAgeGroup =
    typeof bookMeta.targetAgeGroup === 'string'
      ? (bookMeta.targetAgeGroup as string)
      : null;

  const bookLanguage =
    (bookMeta.language as 'de' | 'en' | undefined) ?? 'de';

  const bookType =
    typeof bookMeta.bookType === 'string'
      ? (bookMeta.bookType as string)
      : undefined;

  // Maturity-derivation routes non-ChildrensBook bookTypes (YoungAdult, Novel)
  // to the pauschal '14+' bracket. ChildrensBook stays gated on its
  // `targetAgeGroup`.
  const targetAgeGroup = deriveAdventureMaturity({
    bookType,
    targetAgeGroup: rawAgeGroup,
  });

  // Concept extraction — defensive optional chaining at every step.
  const wsc = bookMeta.whiteboardStoryConfig as
    | { concept?: Record<string, unknown> }
    | undefined;
  const conceptRaw = (wsc?.concept ?? null) as Record<string, unknown> | null;
  const concept = conceptRaw ? mapConcept(conceptRaw) : undefined;

  const sparkSeedRaw = bookMeta.sparkSeed as Record<string, unknown> | undefined;
  const sparkSeed = sparkSeedRaw
    ? {
        childName:
          typeof sparkSeedRaw.childName === 'string'
            ? (sparkSeedRaw.childName as string)
            : undefined,
        childAge:
          typeof sparkSeedRaw.childAge === 'number'
            ? (sparkSeedRaw.childAge as number)
            : undefined,
        derivedPitch:
          typeof sparkSeedRaw.derivedPitch === 'string'
            ? (sparkSeedRaw.derivedPitch as string)
            : undefined,
      }
    : undefined;

  // Sections — compute content + hash for cache invalidation.
  const sectionRows = (sectionRowsRes.data ?? []) as Array<{
    id: string;
    name: string | null;
    section_order: number;
    selected_draft: { content?: string | null } | null;
    drafts: Array<{ content?: string | null }> | null;
  }>;
  const sections: AdventureBundleSection[] = sectionRows.map((row) => {
    const content = resolveSectionContent(row);
    return {
      id: row.id,
      name: row.name,
      sectionOrder: row.section_order,
      content,
      contentHash: content ? hashSectionContent(content) : null,
    };
  });

  const adventuresRaw = bookData.adventures as
    | BookDataAdventuresField
    | undefined;

  return {
    bookId,
    bookTitle: bookRow.title ?? null,
    bookType,
    bookLanguage,
    targetAgeGroup,
    rawAgeGroup,
    concept,
    sparkSeed,
    characters,
    sections,
    adventures: adventuresRaw,
  };
}

// ============================================================================
// Concept mapping — defensive read of unknown JSONB shape
// ============================================================================

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function asStringArray(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((x): x is string => typeof x === 'string' && x.length > 0);
  return out.length > 0 ? out : undefined;
}

function mapConcept(c: Record<string, unknown>): AdventureConcept {
  const concept: AdventureConcept = {
    title: asString(c.title),
  };

  const genre = c.genre as Record<string, unknown> | undefined;
  if (genre && typeof genre === 'object') {
    concept.genre = {
      name: asString(genre.name),
      description: asString(genre.description),
    };
  }

  const setting = c.setting as Record<string, unknown> | undefined;
  if (setting && typeof setting === 'object') {
    concept.setting = {
      name: asString(setting.name),
      atmosphere: asString(setting.atmosphere),
      description: asString(setting.description),
      visualAesthetic: asString(setting.visualAesthetic),
    };
  }

  const plot = c.plot as Record<string, unknown> | undefined;
  if (plot && typeof plot === 'object') {
    concept.plot = {
      premise: asString(plot.premise),
      keyMoments: asStringArray(plot.keyMoments),
    };
  }

  const sectionsRaw = c.sections;
  if (Array.isArray(sectionsRaw)) {
    concept.sections = sectionsRaw
      .map((s): AdventureConceptSectionOutline | null => {
        if (!s || typeof s !== 'object') return null;
        const rec = s as Record<string, unknown>;
        const idx = typeof rec.index === 'number' ? rec.index : null;
        if (idx === null) return null;
        return {
          index: idx,
          title: asString(rec.title),
          outline: asString(rec.outline),
        };
      })
      .filter((s): s is AdventureConceptSectionOutline => s !== null);
  }

  const ns = c.narrativeStyle as Record<string, unknown> | undefined;
  if (ns && typeof ns === 'object') {
    concept.narrativeStyle = {
      tone: asString(ns.tone),
      tense: asString(ns.tense),
      perspective: asString(ns.perspective),
      linguisticStyle: asString(ns.linguisticStyle),
      sentenceComplexity: asString(ns.sentenceComplexity),
      temporalStructure: asString(ns.temporalStructure),
      narrativeTechnique: asString(ns.narrativeTechnique),
    };
  }

  const wg = c.writingGuidance as Record<string, unknown> | undefined;
  if (wg && typeof wg === 'object') {
    concept.writingGuidance = {
      avoidances: asString(wg.avoidances),
      descriptionDensity: asString(wg.descriptionDensity),
    };
  }

  return concept;
}
