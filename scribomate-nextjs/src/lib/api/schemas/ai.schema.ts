/**
 * AI API Zod Schemas
 *
 * Schemas for AI generation endpoints (section wizard, book creator, whiteboard).
 * These schemas validate the common body fields used across AI routes.
 *
 * @module lib/api/schemas/ai
 */

import { z } from 'zod';
import { uuidSchema, nonEmptyString, localeSchema } from './common.schema';

// =============================================================================
// Size Limits (to prevent DoS via memory exhaustion)
// =============================================================================

/** Max items in array fields */
const MAX_ARRAY_ITEMS = 500;
/** Max length for text content (drafts, critiques) - ~100k chars */
const MAX_TEXT_LENGTH = 100000;
/** Max length for short strings (titles, tags, etc.) */
const MAX_SHORT_STRING = 500;
/** Max length for prompts/instructions */
const MAX_PROMPT_LENGTH = 50000;

// =============================================================================
// Common AI Request Fields
// =============================================================================

/**
 * Temperature preset enum
 */
export const temperaturePresetSchema = z.enum([
  'balanced',
  'creative',
  'wild',
]);

/**
 * Reasoning effort enum (for models that support extended thinking)
 * 'none' = no extended thinking (default for most models)
 */
export const reasoningEffortSchema = z.enum(['none', 'low', 'medium']);

/**
 * Book type enum
 */
export const bookTypeSchema = z.enum([
  'childrens_book',
  'young_adult',
  'novel',
]);

/**
 * Scribomate book data structure (nested book context)
 * Uses passthrough() to allow additional fields from BookContext
 */
export const scribomateBookDataSchema = z
  .object({
    book: z
      .object({
        id: uuidSchema.optional(),
        bookLanguage: localeSchema.optional(),
      })
      .passthrough() // Allow full BookContext fields
      .optional(),
    bookId: uuidSchema.optional(),
    worldId: uuidSchema.optional(), // Entity Schema Refactoring: For RAG context
    bookType: bookTypeSchema.optional(),
  })
  .passthrough(); // Allow additional context fields

/**
 * Base schema for all AI requests
 * Validates common fields required by AI endpoints.
 */
export const aiBaseRequestSchema = z.object({
  /** AI model identifier (required) */
  model: nonEmptyString,

  /** Temperature preset for creativity control */
  temperaturePreset: temperaturePresetSchema.optional(),

  /** Reasoning effort for extended thinking models */
  reasoningEffort: reasoningEffortSchema.optional(),

  /** Book language */
  bookLanguage: localeSchema.optional(),

  /** Nested book context data */
  scribomateBookData: scribomateBookDataSchema.optional(),
});

export type AIBaseRequestInput = z.infer<typeof aiBaseRequestSchema>;

// =============================================================================
// Book Creator Schemas
// =============================================================================

/**
 * Schema for Book Creator entity generation routes
 * POST /api/ai/{entity}/create (genre, character, plot, setting, etc.)
 */
export const bookCreatorRequestSchema = aiBaseRequestSchema.extend({
  /** User instruction/prompt for generation (max ~50k chars) */
  userInstruction: z.string().min(1, 'User instruction is required').max(MAX_PROMPT_LENGTH),

  /** Client-side context for logging/debugging (optional, passed through) */
  context: z
    .object({
      entityType: z.string().max(50).optional(),
      timestamp: z.string().max(50).optional(),
      requestId: z.string().max(100).optional(),
    })
    .passthrough()
    .optional(),
});

export type BookCreatorRequestInput = z.infer<typeof bookCreatorRequestSchema>;

// =============================================================================
// Section Wizard Schemas
// =============================================================================

/**
 * Section context for wizard steps
 */
export const sectionContextSchema = z
  .object({
    theme: z.string().max(MAX_SHORT_STRING).optional(),
    tone: z.string().max(MAX_SHORT_STRING).optional(),
    setting: z.string().max(MAX_SHORT_STRING).optional(),
  })
  .passthrough(); // Allow additional fields

/**
 * Base schema for Section Wizard requests
 */
export const sectionWizardBaseSchema = aiBaseRequestSchema.extend({
  /** Section context with generation parameters */
  sectionContext: sectionContextSchema.optional(),

  /** Current section index being worked on */
  currentSectionIndex: z.number().int().min(0).max(1000).optional(),
});

/**
 * Schema for Section Wizard - Beats generation
 * POST /api/ai/section-wizard/beats
 */
export const sectionWizardBeatsSchema = sectionWizardBaseSchema.extend({
  /** All sections in the book (max 500 items) */
  sections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Characters in the book (max 500 items) */
  characters: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Book sections overview (max 500 items) */
  bookSections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** User instruction for beat generation */
  userInstruction: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** Pages per section (for pacing) */
  pagesPerSection: z.number().int().min(1).max(100).optional(),

  /** Section summaries for context (max 500 items) */
  sectionSummaries: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),
});

export type SectionWizardBeatsInput = z.infer<typeof sectionWizardBeatsSchema>;

/**
 * Schema for Section Wizard - Drafts generation
 * POST /api/ai/section-wizard/drafts
 */
export const sectionWizardDraftsSchema = sectionWizardBaseSchema.extend({
  /** Selected beat to generate draft for */
  beat: z.unknown(), // Can be string or object

  /** Previous drafts for context (max 100 items) */
  previousDrafts: z.array(z.unknown()).max(100).optional(),

  /** User instruction for draft generation */
  userInstruction: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** Number of drafts to generate */
  draftCount: z.number().int().min(1).max(10).optional(),

  /** Characters for context (max 500 items) */
  characters: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Book sections for context (max 500 items) */
  bookSections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),
});

export type SectionWizardDraftsInput = z.infer<typeof sectionWizardDraftsSchema>;

/**
 * Draft object schema for section wizard
 * Can be a string (legacy) or object with content/title/approach
 */
const draftSchema = z.union([
  z.string().min(1).max(MAX_TEXT_LENGTH),
  z.object({
    content: z.string().min(1).max(MAX_TEXT_LENGTH),
    title: z.string().max(MAX_SHORT_STRING).optional(),
    approach: z.string().max(MAX_SHORT_STRING).optional(),
  }).passthrough(),
]);

/**
 * Schema for Section Wizard - Critique
 * POST /api/ai/section-wizard/critique
 */
export const sectionWizardCritiqueSchema = sectionWizardBaseSchema.extend({
  /** Draft to critique (string or object with content/title/approach) */
  draft: draftSchema,

  /** Original beat the draft was based on */
  beat: z.unknown().optional(),

  /** User instruction for the critique */
  userInstruction: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** User prompt override */
  userPrompt: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** Characters for context (max 500 items) */
  characters: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Book sections for context (max 500 items) */
  bookSections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Section metadata (max 500 items) */
  sections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Style guide */
  styleGuide: z.unknown().optional(),
});

export type SectionWizardCritiqueInput = z.infer<typeof sectionWizardCritiqueSchema>;

/**
 * Schema for Section Wizard - Rewrite
 * POST /api/ai/section-wizard/rewrite
 */
export const sectionWizardRewriteSchema = sectionWizardBaseSchema.extend({
  /** Draft to rewrite (string or object) */
  draft: draftSchema,

  /** Critique feedback to apply (string or object, max ~50k chars) */
  critique: z.union([
    z.string().max(MAX_PROMPT_LENGTH),
    z.unknown(), // Allow object format for reflectionFeedback
  ]).optional(),

  /** Reflection feedback object (alternative to critique string) */
  reflectionFeedback: z.object({
    category: z.string().max(MAX_SHORT_STRING),
    originalText: z.string().max(MAX_TEXT_LENGTH),
    improvedText: z.string().max(MAX_TEXT_LENGTH),
    reasoning: z.string().max(MAX_PROMPT_LENGTH),
  }).optional(),

  /** Selected category for targeted rewrite */
  selectedCategory: z.unknown().optional(),

  /** Original beat */
  beat: z.unknown().optional(),

  /** User instruction for the rewrite */
  userInstruction: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** User prompt override */
  userPrompt: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** Style guide */
  styleGuide: z.unknown().optional(),

  /** Characters for context (max 500 items) */
  characters: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Book sections for context (max 500 items) */
  bookSections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Section metadata (max 500 items) */
  sections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),
});

export type SectionWizardRewriteInput = z.infer<typeof sectionWizardRewriteSchema>;

/**
 * Schema for Section Wizard - Focused Rewrite
 * POST /api/ai/section-wizard/rewrite-focused
 */
export const sectionWizardRewriteFocusedSchema = sectionWizardBaseSchema.extend({
  /** Draft to rewrite (string or object) */
  draft: draftSchema,

  /** Specific focus area for rewrite (string) */
  focusArea: z.string().max(MAX_SHORT_STRING).optional(),

  /** Selected critique category for focused rewrite */
  selectedCategory: z.unknown().optional(),

  /** User instructions for the rewrite */
  instructions: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** User instruction (alternative name) */
  userInstruction: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** User prompt override */
  userPrompt: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** Characters for context (max 500 items) */
  characters: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Book sections for context (max 500 items) */
  bookSections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Section metadata (max 500 items) */
  sections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),
});

export type SectionWizardRewriteFocusedInput = z.infer<
  typeof sectionWizardRewriteFocusedSchema
>;

/**
 * Schema for Section Wizard - Summary generation
 * POST /api/ai/section-wizard/summary
 *
 * Note: Uses 'sectionText' instead of 'draft' for backwards compatibility
 * with existing route implementation.
 */
export const sectionWizardSummarySchema = sectionWizardBaseSchema.extend({
  /** Section text to summarize (max ~100k chars) */
  sectionText: z.string().min(1, 'sectionText is required').max(MAX_TEXT_LENGTH),

  /** Optional section ID */
  sectionId: uuidSchema.optional(),

  /** Optional section data for context */
  sectionData: z.unknown().optional(),

  /** User instruction for summary generation */
  userInstruction: z.string().max(MAX_PROMPT_LENGTH).optional(),

  /** Sections context (max 500 items) */
  sections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Book sections for context (max 500 items) */
  bookSections: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Characters for context (max 500 items) */
  characters: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),
});

export type SectionWizardSummaryInput = z.infer<typeof sectionWizardSummarySchema>;

// =============================================================================
// Whiteboard Schemas
// =============================================================================

/**
 * Base schema for Whiteboard requests
 */
export const whiteboardBaseSchema = aiBaseRequestSchema.extend({
  /** Book ID for context (canonical position — drives sys_jobs_llm.book_id) */
  bookId: uuidSchema.optional(),

  /** Book type for context-aware generation */
  bookType: bookTypeSchema.optional(),

  /**
   * Legacy nested form — accepted for defense-in-depth so the orchestrator's
   * `extractBookId` helper can still recover `bookId` if a caller forgets to
   * lift it to the top level. Without this, Zod would silently strip the
   * field (the root cause of a past bug where usage logs lost their
   * `book_id`). New callers MUST use
   * top-level `bookId`.
   */
  scribomateBookData: z
    .object({
      bookId: uuidSchema.optional(),
    })
    .passthrough()
    .optional(),
});

/**
 * Schema for Whiteboard - Extract DNA
 * POST /api/whiteboard/extract-dna
 */
export const whiteboardExtractDnaSchema = whiteboardBaseSchema.extend({
  /** Titles to extract DNA from (max 100 titles, each max 500 chars) */
  titles: z
    .array(z.string().max(MAX_SHORT_STRING))
    .min(1, 'At least one title is required')
    .max(100),
});

export type WhiteboardExtractDnaInput = z.infer<typeof whiteboardExtractDnaSchema>;

/**
 * Schema for Whiteboard - Generate Seed
 * POST /api/whiteboard/generate-seed
 */
export const whiteboardGenerateSeedSchema = whiteboardBaseSchema.extend({
  /** Tags to generate seed from - accepts both 'tags' and 'selectedTags' */
  tags: z.array(z.string().max(100)).max(100).optional(),
  selectedTags: z.array(z.string().max(100)).max(100).optional(),
}).refine(
  (data) => (data.tags && data.tags.length > 0) || (data.selectedTags && data.selectedTags.length > 0),
  { message: 'At least one tag is required (provide tags or selectedTags)' }
);

export type WhiteboardGenerateSeedInput = z.infer<typeof whiteboardGenerateSeedSchema>;

/**
 * Schema for Whiteboard - Extract entities/prompts
 * POST /api/whiteboard/extract
 */
export const whiteboardExtractSchema = whiteboardBaseSchema.extend({
  /** Conversation history to extract from (max 500 messages) */
  messages: z
    .array(z.unknown())
    .min(1, 'At least one message is required')
    .max(MAX_ARRAY_ITEMS),

  /** Type of extraction to perform */
  extractionType: z.string().max(100).optional(),
});

export type WhiteboardExtractInput = z.infer<typeof whiteboardExtractSchema>;

/**
 * Schema for Whiteboard - Adaptive Message
 * POST /api/whiteboard/adaptive-message
 */
export const whiteboardAdaptiveMessageSchema = whiteboardBaseSchema.extend({
  /** User message to respond to (max ~50k chars) */
  message: z.string().min(1, 'Message is required').max(MAX_PROMPT_LENGTH),

  /** Conversation history (max 500 messages) */
  conversationHistory: z.array(z.unknown()).max(MAX_ARRAY_ITEMS).optional(),

  /** Session context */
  sessionContext: z.unknown().optional(),
});

export type WhiteboardAdaptiveMessageInput = z.infer<
  typeof whiteboardAdaptiveMessageSchema
>;

/**
 * Schema for Whiteboard - Generate Blurb
 * POST /api/whiteboard/generate-blurb
 */
export const whiteboardGenerateBlurbSchema = whiteboardBaseSchema.extend({
  /** Book data to generate blurb from */
  bookData: z.unknown(),
});

export type WhiteboardGenerateBlurbInput = z.infer<typeof whiteboardGenerateBlurbSchema>;

/**
 * Schema for Whiteboard - Generate Story Preview
 * POST /api/whiteboard/generate-story-preview
 */
export const whiteboardGenerateStoryPreviewSchema = whiteboardBaseSchema.extend({
  /** Story elements to preview */
  storyElements: z.unknown(),
});

export type WhiteboardGenerateStoryPreviewInput = z.infer<
  typeof whiteboardGenerateStoryPreviewSchema
>;

/**
 * Schema for Whiteboard - Generate Wild Ideas
 * POST /api/whiteboard/generate-wild-ideas
 */
export const whiteboardGenerateWildIdeasSchema = whiteboardBaseSchema.extend({
  /** Current story context */
  context: z.unknown().optional(),

  /** Number of ideas to generate */
  count: z.number().int().min(1).max(10).default(5),
});

export type WhiteboardGenerateWildIdeasInput = z.infer<
  typeof whiteboardGenerateWildIdeasSchema
>;
