/**
 * TTI Layout Types
 *
 * EPUB fixed-layout, flow editor, moment layout, and PDF/video positioning types.
 * Imports: tti.moment.types (MomentPlacement), tti.animation.types (TimelineLayoutData)
 *
 * @see tti.types.ts for root container types (IllustrationData)
 */

import type { MomentPlacement } from './tti.moment.types';
import type { TimelineLayoutData } from './tti.animation.types';

// ============================================
// EPUB LAYOUT TYPES (KDP EPUB Publishing)
// ============================================

/**
 * Available page layout templates for Fixed-Layout EPUB.
 * Each template defines how image and text are arranged on a page.
 */
export type EpubPageTemplate =
  | 'image-top'           // Image above, text below
  | 'image-bottom'        // Text above, image below
  | 'image-left'          // Image left, text right (landscape feel)
  | 'fullscreen-overlay'  // Full-page image with text overlay
  | 'text-only';          // Text only, no image

/**
 * A single page in the EPUB book layout.
 * Represents one fixed-layout page with content + template selection.
 */
export interface EpubPage {
  /** Unique page ID (deterministic: `${sectionId}-p${index}`) */
  id: string;
  /** Display page number (1-based, includes cover) */
  pageNumber: number;
  /** Selected layout template */
  template: EpubPageTemplate;
  /** Text content for this page (1-2 paragraphs max) */
  text: string;
  /** Page title (optional, from section name) */
  title?: string;
  /** Image URL for this page (signed URL from moment) */
  imageUrl?: string;
  /** Storage path for the image (for EPUB embedding) */
  imageStoragePath?: string;
  /** Reference to the moment this image comes from */
  momentId?: string;
  /** Reference to the source section */
  sectionId: string;
  /** Image aspect ratio (inherited from moment) */
  imageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Image/text split percentage (30-70). Image gets this %, text gets the rest. Default: 60 (top/bottom), 45 (left) */
  imageSplitPercent?: number;
  /** Focal point for image cropping/positioning (0-100 each, 50/50 = center) */
  focalPoint?: { x: number; y: number };
  /** Image zoom level (100-300, default 100 = cover/no zoom) */
  imageZoom?: number;
}

// ============================================
// EPUB FLOW EDITOR TYPES (Page Break Markers)
// ============================================

/**
 * A page break position within section text.
 * References the source text by paragraph/sentence index.
 */
export interface EpubPageBreak {
  /** Unique ID for React keys and removal */
  id: string;
  /** Break AFTER this paragraph (0-based) */
  paragraphIndex: number;
  /** Optional: break after this sentence within the paragraph */
  sentenceIndex?: number;
}

/**
 * Per-page configuration for a text segment (between two breaks).
 */
export interface EpubPageConfig {
  template: EpubPageTemplate;
  momentId?: string;
  imageUrl?: string;
  imageStoragePath?: string;
  imageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** Image/text split percentage (30-70). Image gets this %, text gets the rest. */
  imageSplitPercent?: number;
  /** Focal point for image cropping/positioning (0-100 each, 50/50 = center) */
  focalPoint?: { x: number; y: number };
  /** Image zoom level (100-300, default 100 = cover/no zoom) */
  imageZoom?: number;
}

/**
 * Flow editor state for a single section.
 * Page breaks reference positions in the section text.
 */
export interface FlowEditorSectionState {
  sectionId: string;
  /** Ordered by position (ascending paragraphIndex, then sentenceIndex) */
  pageBreaks: EpubPageBreak[];
  /** segmentIndex → page config (template, image). Segment 0 = before first break. */
  pageConfigs: Record<number, EpubPageConfig>;
  /** Hash of section text at save time for drift detection */
  contentHash?: string;
}

/**
 * Complete flow editor state across all sections.
 * Stored in EpubBookLayout.flowEditorState.
 */
export interface FlowEditorState {
  sections: Record<string, FlowEditorSectionState>;
  activeSectionId?: string;
  /** Schema version for future migrations */
  version: number;
}

/**
 * Complete EPUB book layout.
 * Persisted in book_data.illustration.momentLayout.epubLayout
 */
export interface EpubBookLayout {
  /** Ordered array of pages */
  pages: EpubPage[];
  /** Cover image URL (generated via Cover UseCase, Story 3) */
  coverImageUrl?: string;
  /** Cover image storage path */
  coverImageStoragePath?: string;
  /** Storage provider used for the cover image ('supabase' | 'google_drive') */
  coverImageProvider?: 'supabase' | 'google_drive';
  /** Cover concept data from LLM (for regeneration) */
  coverConcept?: {
    prompt: string;
    colorPalette: string[];
    mood: string;
    composition: string;
    titlePlacement: string;
    generatedAt: string;
  };
  /** ISO timestamp of last update */
  updatedAt: string;
  /** Version of the auto-split algorithm that generated this layout */
  autoSplitVersion: number;
  /** Flow editor state for page break marker system (optional — backward compat) */
  flowEditorState?: FlowEditorState;
}

// ============================================
// MOMENT LAYOUT TYPES
// ============================================

/**
 * Layout settings for moment image selection and positioning.
 * Persisted in book_data.illustration.momentLayout.
 */
export interface MomentLayout {
  /** Map of sectionId to array of selected momentIds for export */
  selectedMoments: Record<string, string[]>;
  /**
   * Map of momentId to confirmed placement.
   * Used for manual image positioning in exports.
   */
  momentPlacements?: Record<string, MomentPlacement>;
  /**
   * Map of sectionId to array of snap point keys (e.g. ["p0s2", "p1s0"]).
   * Tracks manually created empty snap zones that have no image yet.
   */
  emptySnapPoints?: Record<string, string[]>;
  /** ISO timestamp of last update */
  updatedAt: string;
  /**
   * Timeline-specific data for Video Export.
   * Contains clips, audio edits, and transitions for the Timeline Editor.
   * @since Timeline Video Editor Feature v1.0
   */
  timeline?: TimelineLayoutData;
  /**
   * Per-language timeline data for translated video export.
   * Each key is a locale code (e.g. 'en', 'fr') mapping to independent timeline state.
   * Native language state stays in `timeline` (backward compatible).
   * Deep-copied from native on first language switch, then independent.
   * @since Translation Story 4 (TR04)
   */
  timelineByLocale?: Record<string, TimelineLayoutData>;

  /**
   * Per-locale moment placements for PDF export.
   * Each key is a locale code (e.g. 'en', 'fr') mapping to placement data.
   * Native language placements stay in `momentPlacements` (backward compatible).
   * @since Multi-Locale Export Feature
   */
  momentPlacementsByLocale?: Record<string, Record<string, MomentPlacement>>;

  /**
   * EPUB page layout data for Fixed-Layout EPUB export.
   * Contains page-by-page layout with templates.
   * @since KDP EPUB Publishing Feature v1.0
   */
  epubLayout?: EpubBookLayout;
}

/** @deprecated Use MomentLayout instead */
export type PdfMomentSettings = MomentLayout;

/**
 * AI-suggested image position (calculated on mount, not persisted).
 * Used by ImagePositionEditor for showing suggestions.
 */
export interface SuggestedImagePosition {
  /** ID of the moment */
  momentId: string;
  /** 0-based paragraph index to place image after */
  afterParagraphIndex: number;
  /** Confidence score from anchor matching (0-1) */
  confidence: number;
}
