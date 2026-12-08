// src/types/ScribomateBookData.ts
/**
 * Unified ScribomateBookData interface v3.0
 * Combines BookCreator and SectionCreator data into a single source of truth
 *
 * Ported from scribomate-frontend for Next.js compatibility
 */

import type { CompressionData } from '@/lib/config/entities/types';
import { BookType } from '@/shared/config/book-types.config';
import type { TargetAgeGroup } from '@/shared/config/target-age-group.config';
import type { Gender } from '@/lib/api/schemas/entity.schemas';

/* ========== Book Type ========== */

/**
 * Re-export BookType from canonical source.
 * The single source of truth is in shared/config/book-types.config.ts
 */
export { BookType };

/* ========== BookCreator Steps ========== */

export type BookCreatorStep =
  | 'bookType'
  | 'genre'
  | 'worldLore'
  | 'setting'
  | 'audience'
  | 'plot'
  | 'narrative'
  | 'style'
  | 'character'
  | 'section'
  | 'review';

/* ========== Entity Types ========== */

/** Base entity with optional ID and compression data */
interface BaseEntity {
  _id?: string;
  /** Optional compression data for AI prompt optimization */
  _compression?: CompressionData;
}

/* ========== World & Entity Types (Entity Schema Refactoring) ========== */

/**
 * World entity - Universe container for entities and books.
 * Stored in cnt_worlds table.
 */
export interface World {
  id: string;
  name: string;
  description?: string;
  defaultGenre?: Genre;
  defaultTone?: 'dark' | 'light' | 'humorous' | 'dramatic' | 'neutral';
  coverImageUrl?: string;
  tags?: string[];
}

/**
 * Entity types supported in cnt_entities table.
 */
export type EntityType = 'character' | 'location' | 'faction' | 'item' | 'lore_rule' | 'event';

/**
 * Entity - Reusable world element (character, location, etc.).
 * Stored in cnt_entities table.
 */
export interface Entity {
  id: string;
  worldId: string;
  entityType: EntityType;
  name: string;
  description?: string;
  data: Record<string, unknown>;
  /** Shared character images across all books/episodes (character entities only) */
  imageData?: import('@/shared/types/tti.character.types').EntityImageData | null;
  tags?: string[];
  displayOrder?: number;
  isTemplate?: boolean;
  templateSourceId?: string;
}

/**
 * BookEntity - Links an entity to a book with role and overrides.
 * Stored in cnt_book_entities table.
 */
export interface BookEntity {
  id: string;
  bookId: string;
  entityId: string;
  role?: string;
  overrides?: Record<string, unknown>;
  notes?: string;
  displayOrder?: number;
}

/**
 * BookSection - Section with full pipeline data.
 * Stored in cnt_book_sections table.
 * Replaces the old JSONB sections[] array + finalizedSections{} pattern.
 */
export interface BookSection {
  id: string;
  bookId: string;
  sectionOrder: number;
  name: string;
  description?: string;
  // Pipeline data (all stored per-section, no more Working Directory pattern)
  // Note: Fields allow null for explicit deletion via API (undefined is stripped by JSON.stringify)
  beats?: BeatSuggestion[];
  selectedBeat?: BeatSuggestion | null;
  drafts?: SectionDraft[];
  selectedDraft?: SectionDraft | null;
  critiqueCategories?: CritiqueCategoryResult[] | null;
  rewrite?: SectionDraft | null;
  summary?: SectionSummary | null;
  // UI state
  suggestions?: {
    beats?: BeatSuggestion[];
    drafts?: SectionDraft[];
    critiqueCategories?: CritiqueCategoryResult[];
  };
  pinnedItems?: {
    beats?: string[];
    drafts?: string[];
    critiqueCategories?: string[];
  };
  // Status
  currentStep: WizardStep;
  status: 'draft' | 'in_progress' | 'finalized';
  wordCount?: number;
}

/* ---------- Genre ---------- */
/**
 * Genre entity with English keys (internal format).
 * LLM responses are transformed from locale-specific keys to these internal keys.
 */
export interface Genre extends BaseEntity {
  name: string;
  description: string;
  coreElements: string[];
}

/* ---------- Setting ---------- */
/**
 * Setting atmosphere with English keys (internal format).
 */
export interface SettingAtmosphere {
  mood: string;
  sensoryDetails: string[];
  thematicElements: string[];
}

/**
 * Setting entity with English keys (internal format).
 */
export interface Setting extends BaseEntity {
  name: string;
  description: string;
  location?: string;
  timePeriod?: string;
  atmosphere?: SettingAtmosphere;
}

/* ---------- Audience ---------- */
/**
 * Audience entity with English keys (internal format).
 */
export interface Audience extends BaseEntity {
  name: string;
  description: string;
  parentGroup?: string;
  ageRange?: string;
  needs?: string[];
  preferences?: string[];
  dislikes?: string[];
  intellectLevel?: string;
  interests?: string[];
}

/* ---------- Plot ---------- */
/**
 * Plot entity with English keys (internal format).
 */
export interface Plot extends BaseEntity {
  name: string;
  description: string;
  keyMoments: string[];
}

/* ---------- Character ---------- */
/**
 * Character relationships with English keys (internal format).
 */
export interface CharacterRelationships {
  family?: string;
  friends?: string;
  rivals?: string;
}

/**
 * Character entity with English keys (internal format).
 *
 * R37: `gender`, `species`, `traits` are now first-class fields. They
 * flow through to `cnt_entities.data` via `characterToEntityData()` so that
 * Voice-Cast and TTI-Illustration can rely on structured cues instead of
 * LLM inference.
 */
export interface Character extends BaseEntity {
  name: string;
  description: string;
  appearance?: string;
  strengths?: string[];
  weaknesses?: string[];
  selfImage?: string;
  relationships?: CharacterRelationships;
  specialty?: string;
  speakingStyle?: string;
  // R37 additions — structured cues for Voice/TTI
  gender?: Gender;
  species?: string;
  traits?: string[];
}

/* ---------- Narrative ---------- */
/**
 * Narrative impact with English keys (internal format).
 */
export interface NarrativeImpact {
  readerExperience: string;
  narrativeStrengths: string[];
  challenges: string[];
}

/**
 * Narrative style elements with English keys (internal format).
 */
export interface NarrativeStyleElements {
  dialoguePortion: string;
  dialogueStyle: string;
  linguisticStyle: string;
  sentenceComplexity: string;
  rhythm: string;
}

/**
 * Narrative entity with English keys (internal format).
 */
export interface Narrative extends BaseEntity {
  name: string;
  description: string;
  narrativeTechnique: string;
  temporalStructure: string;
  perspective: string;
  impact?: NarrativeImpact;
  styleElements?: NarrativeStyleElements;
}

/* ---------- Style ---------- */
/**
 * Style entity with English keys (internal format).
 * Defines HOW the story sounds and feels - the writing voice.
 * Separate from Narrative (WHO tells and WHEN) for clarity.
 */
export interface Style extends BaseEntity {
  name: string;
  description: string;
  proseStyle: string;
  tone: string[];
  sentenceStructure?: string;
  vocabularyLevel?: string;
  dialogueStyle?: string;
  descriptionDensity?: string;
  styleInfluences?: string;
  avoidances?: string;
}

/* ---------- Section ---------- */
/**
 * Section entity with English keys (internal format).
 */
export interface Section extends BaseEntity {
  name: string;
  description: string;
}

/* ========== SectionCreator Types ========== */

export type WizardStep = 'beats' | 'drafts' | 'critique' | 'rewrite' | 'summary';

export interface SectionBeat {
  id: string;
  goal: string;
  conflict: string;
  turn: string;
  contentBullets: string[];
  transition?: string;
  location?: string;
  characters?: string[];
  // Scene-style fields for detailed writing guidance
  scenePacing?: string;
  sceneDetailLevel?: string;
  sceneEmotionalTone?: string;
  sceneApproach?: string;
  sceneFocus?: string;
}

export interface BeatSuggestion {
  id: string;
  title: string;
  description: string;
  beat: SectionBeat;
}

export interface ReflectionFeedback {
  styleIssues: string[];
  repetitionIssues: string[];
  logicIssues: string[];
  transitionQuality?: string[];
  suggestions: string[];
  overallScore: number;
  strengths: string[];
  improvements: string[];
}

export interface CritiqueCategoryResult {
  id: string;
  category: 'wordVariety' | 'sentenceStructure' | 'logicFlow' | 'transitions' | 'characterConsistency';
  categoryLabel: string;
  score: number;
  issues: string[];
  examples: string[];
  explanation: string;
  suggestions: string[];
  analyzedAt: string;
}

export interface SectionDraft {
  id: string;
  title: string;
  content: string;
  basedOnSuggestion?: string;
  approach: string;
  generatedAt: string;
  metadata?: Record<string, any>;
  reflectionFeedback?: ReflectionFeedback;
  refinementHistory?: {
    iterationCount: number;
    lastRefinedAt?: string;
    qualityProgression?: number[];
  };
  previousVersion?: {
    content: string;
    title: string;
    reflectionFeedback?: ReflectionFeedback;
    savedAt: string;
  };
  focusCategory?: string;
  modifiedSentences?: string[];
}

export interface SectionSummary {
  sectionId: string;
  sectionName: string;
  sectionNr?: number;
  hasData: boolean;
  pageTitle?: string;
  characters?: string[];
  locations?: string[];
  timeframe?: string;
  plotProgression?: string;
  newInformation?: string;
  importantDetails?: string;
  continuityNotes?: string;
  mood?: string;
  specificDetails?: string[];
  openQuestions?: string[];
  endState?: string;
  metadata?: Record<string, any>;
}

/* ========== Finalized Section Data ========== */

export interface FinalizedSectionData {
  // Note: Fields allow null because BookSection fields can be null (for explicit deletion)
  beat?: BeatSuggestion | null;
  draft?: SectionDraft | null;
  critiqueCategories?: CritiqueCategoryResult[] | null;
  rewrite?: SectionDraft | null;
  summary?: SectionSummary | null;
  suggestions?: {
    beats?: BeatSuggestion[];
    drafts?: SectionDraft[];
    critiqueCategories?: CritiqueCategoryResult[];
  };
  pinnedItems?: {
    beats?: string[];
    drafts?: string[];
    critiqueCategories?: string[];
  };
}

/* ========== Main ScribomateBookData Interface ========== */

/**
 * Main unified interface for all Scribomate book data (v3.0)
 */
/**
 * Supported book content languages.
 * Set at book creation, immutable thereafter.
 */
export type BookLanguage = 'de' | 'en';

/* ========== SEO Keyword Selection (kwi03) ========== */

/**
 * Content-type lens for SEO opportunity scoring. Mirrors the
 * `ContentTypeLens` in `@/lib/keyword-intelligence/types` — kept
 * here as a string literal union to avoid pulling the module into
 * `ScribomateBookData` (which is used ubiquitously client-side).
 */
export type SeoContentType = 'video' | 'audio' | 'book';

/**
 * Keywords the user picked in PlotFormDialog during book planning.
 *
 * Flat array (max 5 entries) — all keywords are equal in weight.
 * Story kwi05 (Export Studio) feeds all of them into the SEO LLM as
 * "user-chosen focus keywords"; none of them is formally primary.
 *
 * Earlier revisions distinguished `primary` + `secondary[]`, but that
 * distinction had no technical consequence downstream — it was pure
 * UI theatre. Collapsed to a single list for clarity (kwi03 post-QA).
 */
export interface SeoKeywordSelection {
  keywords: string[];
  contentType: SeoContentType;
  updatedAt: string; // ISO 8601
}

/** Upper bound for `keywords[]` length in the UI and Zod schema. */
export const SEO_KEYWORDS_MAX = 5;

/* ========== Thumbnail Context (TI01) ========== */

/**
 * Story-derived narrative context for thumbnail title/subtitle generation.
 *
 * Extracted once via `POST /api/ai/thumbnail/extract-context` from the
 * book's section content (rewrite > selected_draft) and persisted to
 * `book_data.book.thumbnailContext`. Consumed by the title/subtitle
 * UseCases (TI02) to seed story-specific Curiosity Gap suggestions.
 */
export interface ThumbnailContext {
  /** Most surprising or intriguing element of the story (max ~100 chars) */
  storyHook: string;
  /** Most emotional or dramatic turning point (max ~100 chars) */
  keyDramaticMoment: string;
  /** Character emotional journey in 3-5 words (e.g. "scared → brave → proud") */
  emotionalArc: string;
  /** Protagonist's defining trait relevant to the story (max ~80 chars) */
  mainCharacterCore: string;
  /** ISO 8601 timestamp of extraction */
  extractedAt: string;
}

export interface ScribomateBookData {
  // ✅ ALL book data under "book" key
  book: {
    /**
     * Book content language - set at creation, immutable.
     * Determines which locale is used for AI prompts and responses.
     * Stored in JSONB, no Supabase schema migration needed.
     */
    language?: BookLanguage;

    // Book title (user-editable)
    title?: string;

    /**
     * Reference to cnt_worlds table.
     * Every book belongs to a world (auto-created on book creation).
     * @since Entity Schema Refactoring
     */
    worldId?: string;

    /** Target age group for children's books */
    targetAgeGroup?: TargetAgeGroup;

    // Book metadata entities (Book Creator)
    bookType?: BookType;
    genre?: Genre;
    setting?: Setting;
    plot?: Plot;
    narrative?: Narrative;
    style?: Style;
    audience?: Audience;

    // NOTE: Characters are now stored in cnt_entities table.
    // Use WorldContext.getEntitiesByType('character') to access.
    // NOTE: Sections are now stored in cnt_book_sections table.
    // Use SectionContext.sections to access.

    // Cached AI-generated synonyms (book-level, shared across all sections)
    synonyms?: Record<string, {
      suggestions: Array<{ synonym: string; nuance: string }>;
      contextExplanation?: string;
    }>;

    /** SEO metadata container — per-platform buckets (YouTube, TikTok, Instagram) */
    seo?: import('@/types/series.types').BookSeoMetadata;

    /**
     * User-selected focus keywords from PlotFormDialog (Story kwi03).
     * One primary + up to 4 secondary. Flows into the Export Studio SEO
     * generation as mandatory keywords (Story kwi05). The raw market data
     * lives in seo_keyword_signals; this struct only persists the user's
     * chosen subset per book.
     */
    seoKeywords?: SeoKeywordSelection;

    /** Thumbnail images for YouTube/social media publishing (gallery) */
    thumbnails?: import('@/types/series.types').ThumbnailData[];
    /** Index of the active/selected thumbnail in the thumbnails array */
    activeThumbnailIndex?: number;

    /**
     * Story-derived narrative context for Curiosity-Gap thumbnail text.
     * Extracted once from section content; consumed by title/subtitle UseCases.
     */
    thumbnailContext?: ThumbnailContext;
  };

  // NOTE: Whiteboard session state has been moved to sess_whiteboard table
  // and is now managed by WhiteboardSessionContext, not ScribomateBookData

  // ✅ UI state (now also persisted to support wizard state recovery)
  ui: {
    selectedSectionId?: string;
    bookCreator: {
      currentStep: BookCreatorStep;
      isLoading: boolean;
      error?: string;

      // Generated suggestions (result cards from AI generation)
      suggestions: {
        genres: Genre[];
        settings: Setting[];
        audiences: Audience[];
        plots: Plot[];
        narratives: Narrative[];
        styles: Style[];
        characters: Character[];
        sections: Section[];
      };

      // Pinned items (stored by entity identifier for persistence)
      pinnedItems: {
        genres: string[];
        settings: string[];
        audiences: string[];
        plots: string[];
        narratives: string[];
        styles: string[];
        characters: string[];
        sections: string[];
      };

      // Compression view preferences
      compressionViewPreferences: {
        genre?: boolean;
        setting?: boolean;
        audience?: boolean;
        plot?: boolean;
        narrative?: boolean;
        style?: boolean;
        character?: boolean | Record<string, boolean>;
        section?: boolean | Record<string, boolean>;
      };
    };
    sectionCreator: {
      currentStep: WizardStep;
      isLoading: boolean;
      error?: string;

      suggestions: {
        beats: BeatSuggestion[];
        drafts: SectionDraft[];
        critiqueCategories: CritiqueCategoryResult[];
      };

      pinnedItems: {
        beats: string[];
        drafts: string[];
        critiqueCategories: string[];
      };
    };
  };

  // ✅ Plot Management data (isolated from Book Creator entities)
  plotManagement?: {
    genre?: string;
    audience?: string;
    description?: string;
    notes?: string;
  };

  // ✅ System metadata
  _meta: {
    version: string;
    saveTime: string;
    saveCount: number;
    currentMode: 'book' | 'section';
  };
}

/* ========== Helper Types ========== */

export interface BookMetadata {
  language?: BookLanguage;
  bookType?: BookType;
  genre?: Genre;
  setting?: Setting;
  plot?: Plot;
  narrative?: Narrative;
  style?: Style;
  audience?: Audience;
  // NOTE: Characters are now in cnt_entities (via WorldContext)
}

/* ========== Factory Functions ========== */

/**
 * Factory function for creating empty ScribomateBookData
 */
export const getEmptyScribomateBookData = (language?: BookLanguage): ScribomateBookData => ({
  book: {
    language: language, // Set at creation, immutable
    title: undefined,
    worldId: undefined, // Will be set when book is created
    bookType: undefined,
    genre: undefined,
    setting: undefined,
    plot: undefined,
    narrative: undefined,
    style: undefined,
    audience: undefined,
    // NOTE: Characters → cnt_entities (via WorldContext)
    // NOTE: Sections → cnt_book_sections (via SectionContext)
  },
  ui: {
    selectedSectionId: undefined,
    bookCreator: {
      currentStep: 'bookType',
      isLoading: false,
      error: undefined,
      suggestions: {
        genres: [],
        settings: [],
        audiences: [],
        plots: [],
        narratives: [],
        styles: [],
        characters: [],
        sections: []
      },
      pinnedItems: {
        genres: [],
        settings: [],
        audiences: [],
        plots: [],
        narratives: [],
        styles: [],
        characters: [],
        sections: []
      },
      compressionViewPreferences: {
        genre: false,
        setting: false,
        audience: false,
        plot: false,
        narrative: false,
        style: false,
        character: {},
        section: {}
      }
    },
    sectionCreator: {
      currentStep: 'beats',
      isLoading: false,
      error: undefined,
      suggestions: {
        beats: [],
        drafts: [],
        critiqueCategories: []
      },
      pinnedItems: {
        beats: [],
        drafts: [],
        critiqueCategories: []
      }
    }
  },
  _meta: {
    version: '3.0',
    saveTime: new Date().toISOString(),
    saveCount: 0,
    currentMode: 'book'
  }
});

/**
 * Factory function for creating empty finalized section data
 * @deprecated Use BookSection type instead
 */
export const getEmptyFinalizedSectionData = (): FinalizedSectionData => ({
  beat: undefined,
  draft: undefined,
  critiqueCategories: undefined,
  rewrite: undefined,
  summary: undefined
});

/**
 * Factory function for creating a new BookSection
 * @since Entity Schema Refactoring
 */
export const createBookSection = (
  bookId: string,
  sectionOrder: number,
  name: string,
  description?: string
): Omit<BookSection, 'id'> => ({
  bookId,
  sectionOrder,
  name,
  description,
  beats: [],
  selectedBeat: undefined,
  drafts: [],
  selectedDraft: undefined,
  critiqueCategories: [],
  rewrite: undefined,
  summary: undefined,
  suggestions: { beats: [], drafts: [], critiqueCategories: [] },
  pinnedItems: { beats: [], drafts: [], critiqueCategories: [] },
  currentStep: 'beats',
  status: 'draft',
  wordCount: 0,
});

/**
 * Factory function for creating a new World
 * @since Entity Schema Refactoring
 */
export const createWorld = (name?: string): Omit<World, 'id'> => ({
  name: name || 'Untitled World',
  description: undefined,
  defaultGenre: undefined,
  defaultTone: undefined,
  tags: [],
});

/**
 * Factory function for creating a new Entity
 * @since Entity Schema Refactoring
 */
export const createEntity = (
  worldId: string,
  entityType: EntityType,
  name: string,
  data: Record<string, unknown> = {}
): Omit<Entity, 'id'> => ({
  worldId,
  entityType,
  name,
  description: undefined,
  data,
  tags: [],
  displayOrder: 0,
  isTemplate: false,
});

/* ========== Type Guards ========== */

/**
 * Type guard for ScribomateBookData
 */
export const isScribomateBookData = (data: any): data is ScribomateBookData => {
  return (
    data &&
    typeof data === 'object' &&
    data.book &&
    typeof data.book === 'object' &&
    data.ui &&
    typeof data.ui === 'object' &&
    data._meta &&
    typeof data._meta === 'object' &&
    typeof data._meta.version === 'string'
  );
};

/**
 * Type guard for FinalizedSectionData
 */
export const isFinalizedSectionData = (data: any): data is FinalizedSectionData => {
  return (
    data &&
    typeof data === 'object'
  );
};

/* ========== Migration Utilities ========== */

/**
 * Migrates v2.0 flat structure to v3.0 nested structure
 * Used when loading existing book data from storage
 *
 * NOTE: characters and sections are now stored in database tables
 * (cnt_entities and cnt_book_sections), not in book_data JSONB.
 * These fields are ignored during migration.
 *
 * @since Entity Schema Refactoring
 */
export const migrateToV3 = (data: any): ScribomateBookData => {
  // Already v3.0 with explicit version
  if (data._meta?.version === '3.0' && data.book) {
    // Strip deprecated fields that might exist in old data
    const { characters, sections, finalizedSections, ...cleanBook } = data.book;
    return {
      ...data,
      book: cleanBook,
    } as ScribomateBookData;
  }

  // v3.0 structure without explicit _meta.version (from old frontend/database)
  // Detect by checking if data.book exists with nested structure
  if (data.book && typeof data.book === 'object') {
    const empty = getEmptyScribomateBookData();
    // Strip deprecated fields that might exist in old data
    const { characters, sections, finalizedSections, ...cleanBook } = data.book;
    // Preserve extra top-level keys (illustration, _agent, concept, etc.)
    // that may have been written by the agent pipeline or illustration flow
    const { book: _book, ui: _ui, _meta: _metaRaw, ...extraKeys } = data;
    return {
      ...extraKeys,
      book: {
        ...empty.book,
        ...cleanBook,
        // NOTE: characters → cnt_entities (via WorldContext)
        // NOTE: sections → cnt_book_sections (via SectionContext)
      },
      // NOTE: whiteboard data is now in sess_whiteboard table, not book_data
      ui: {
        ...empty.ui,
        bookCreator: {
          ...empty.ui.bookCreator,
          ...(data.ui?.bookCreator || {})
        },
        sectionCreator: {
          ...empty.ui.sectionCreator,
          ...(data.ui?.sectionCreator || {})
        }
      },
      _meta: {
        version: '3.0',
        saveTime: data._meta?.saveTime || new Date().toISOString(),
        saveCount: (data._meta?.saveCount || 0) + 1,
        currentMode: data._meta?.currentMode || 'book'
      }
    };
  }

  // Migrate from v2.0 flat structure (data.sections at root level)
  const empty = getEmptyScribomateBookData();

  return {
    book: {
      ...empty.book,
      title: data.title,
      bookType: data.bookType,
      genre: data.genre,
      setting: data.setting,
      plot: data.plot,
      narrative: data.narrative,
      style: data.style,
      audience: data.audience,
      // NOTE: characters → cnt_entities (via WorldContext)
      // NOTE: sections → cnt_book_sections (via SectionContext)
    },
    // NOTE: whiteboard data is now in sess_whiteboard table, not book_data
    ui: {
      ...empty.ui,
      // Preserve any existing UI state if present
      bookCreator: {
        ...empty.ui.bookCreator,
        ...(data.ui?.bookCreator || {})
      },
      sectionCreator: {
        ...empty.ui.sectionCreator,
        ...(data.ui?.sectionCreator || {})
      }
    },
    _meta: {
      version: '3.0',
      saveTime: data._meta?.saveTime || new Date().toISOString(),
      saveCount: (data._meta?.saveCount || 0) + 1,
      currentMode: data._meta?.currentMode || 'book'
    }
  };
};

/* ========== Validation Utilities ========== */

/**
 * Validates ScribomateBookData structure
 */
export const validateScribomateBookData = (data: any): {
  isValid: boolean;
  errors: string[]
} => {
  const errors: string[] = [];

  if (!isScribomateBookData(data)) {
    errors.push('Invalid ScribomateBookData structure');
    return { isValid: false, errors };
  }

  // NOTE: book.characters, book.sections, book.finalizedSections removed
  // Characters → cnt_entities (via WorldContext)
  // Sections → cnt_book_sections (via SectionContext)

  // Validate UI structure
  if (typeof data.ui.bookCreator !== 'object') {
    errors.push('ui.bookCreator must be an object');
  }

  if (typeof data.ui.sectionCreator !== 'object') {
    errors.push('ui.sectionCreator must be an object');
  }

  // Validate meta structure
  if (!data._meta.version || typeof data._meta.version !== 'string') {
    errors.push('_meta.version is required and must be a string');
  }

  if (!data._meta.saveTime || typeof data._meta.saveTime !== 'string') {
    errors.push('_meta.saveTime is required and must be a string');
  }

  if (typeof data._meta.saveCount !== 'number') {
    errors.push('_meta.saveCount must be a number');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

export default ScribomateBookData;

/* ========== Entity Adapter Functions ========== */

/**
 * Convert a Character to Entity data format.
 * Used when saving characters to cnt_entities table.
 * @since Hook Migration to Database Contexts
 */
export const characterToEntityData = (character: Character): Record<string, unknown> => ({
  description: character.description,
  appearance: character.appearance,
  strengths: character.strengths,
  weaknesses: character.weaknesses,
  selfImage: character.selfImage,
  relationships: character.relationships,
  specialty: character.specialty,
  speakingStyle: character.speakingStyle,
  // R37: structured voice/TTI cues
  gender: character.gender,
  species: character.species,
  traits: character.traits,
  // Preserve the old _id for backward compatibility during migration
  legacyId: character._id,
  // Preserve compression data for AI prompt optimization
  _compression: character._compression,
});

/**
 * Convert an Entity back to Character format.
 * Used when loading characters from cnt_entities table.
 * @since Hook Migration to Database Contexts
 */
export const entityToCharacter = (entity: Entity): Character => {
  const data = entity.data || {};
  return {
    _id: entity.id,
    name: entity.name,
    description: (data.description as string) || entity.description || '',
    appearance: data.appearance as string | undefined,
    strengths: data.strengths as string[] | undefined,
    weaknesses: data.weaknesses as string[] | undefined,
    selfImage: data.selfImage as string | undefined,
    relationships: data.relationships as CharacterRelationships | undefined,
    specialty: data.specialty as string | undefined,
    speakingStyle: data.speakingStyle as string | undefined,
    // R37: structured voice/TTI cues
    gender: data.gender as Gender | undefined,
    species: data.species as string | undefined,
    traits: data.traits as string[] | undefined,
    // Restore compression data for AI prompt optimization
    _compression: data._compression as CompressionData | undefined,
  };
};

/**
 * Convert a Section to BookSection format (for adapter compatibility).
 * Used when bridging old Section[] to new BookSection[].
 * @since Hook Migration to Database Contexts
 */
export const sectionToBookSection = (
  section: Section,
  bookId: string,
  order: number
): Omit<BookSection, 'id'> => ({
  bookId,
  sectionOrder: order,
  name: section.name,
  description: section.description,
  beats: [],
  selectedBeat: undefined,
  drafts: [],
  selectedDraft: undefined,
  critiqueCategories: [],
  rewrite: undefined,
  summary: undefined,
  suggestions: { beats: [], drafts: [], critiqueCategories: [] },
  pinnedItems: { beats: [], drafts: [], critiqueCategories: [] },
  currentStep: 'beats',
  status: 'draft',
  wordCount: 0,
});

/**
 * Convert a BookSection back to the simpler Section format.
 * Used for UI components that expect the old Section interface.
 * @since Hook Migration to Database Contexts
 */
export const bookSectionToSection = (bookSection: BookSection): Section => ({
  _id: bookSection.id,
  name: bookSection.name,
  description: bookSection.description || '',
});
