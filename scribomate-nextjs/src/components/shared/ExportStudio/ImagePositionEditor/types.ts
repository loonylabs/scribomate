/**
 * ImagePositionEditor Types
 *
 * Shared type definitions for the Image Position Editor.
 * Simplified after Story 5 cleanup (removed Advanced Mode / Animations Tab).
 */

import type { IllustrationData } from '@/shared/types/tti.types';
import type {
  SectionMoment,
  MomentPlacement,
} from '@/shared/types/tti.moment.types';
import type { BookSection } from '@/types/ScribomateBookData';

// ============================================
// SHARED PROPS FOR EDITOR COMPONENTS
// ============================================

/**
 * Common props for editor components.
 */
export interface EditorCommonProps {
  /** Current section ID */
  sectionId: string | null;
  /** Current section data */
  section: BookSection | null;
  /** All sections */
  sections: BookSection[];
  /** Illustration data */
  illustrationData: IllustrationData | null;
  /** Selected moment IDs per section */
  selectedMoments: Record<string, string[]>;
  /** Moments for current section (selected + with images) */
  currentMoments: SectionMoment[];
}

/**
 * Props for the Positions view.
 */
export interface PositionsViewProps extends EditorCommonProps {
  /** Confirmed moment placements */
  momentPlacements: Record<string, MomentPlacement>;
  /** Empty snap points per section */
  emptySnapPoints: Record<string, string[]>;
  /** Set a moment's placement */
  setMomentPlacement: (sectionId: string, momentId: string, afterParagraphIndex: number, snapPointKey?: string) => void;
  /** Clear a moment's placement */
  clearMomentPlacement: (momentId: string) => void;
  /** Add an empty snap point for a section */
  addEmptySnapPoint: (sectionId: string, snapPointKey: string) => void;
  /** Remove an empty snap point from a section */
  removeEmptySnapPoint: (sectionId: string, snapPointKey: string) => void;
  /** Add a manual moment (optional) */
  onAddManualMoment?: (sectionId: string, title: string, description: string) => Promise<SectionMoment | null>;
  /** Delete a moment (optional) */
  onDeleteMoment?: (sectionId: string, momentId: string) => Promise<void>;
}
