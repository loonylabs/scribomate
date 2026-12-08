/**
 * ExportStudio Types
 *
 * Type definitions for the ExportStudio component system (F2.2 design).
 * Master-Detail layout with compact card navigation and side-by-side content.
 */

import type { UseExportPDFReturn } from '@/lib/hooks/useExportPDF';
import type { UseExportSectionAudioReturn } from '@/lib/hooks/useExportSectionAudio';
import type { UseExportBookAudioReturn } from '@/lib/hooks/useExportBookAudio';
import type { UseExportEPUBReturn } from '@/lib/hooks/exports/useExportEPUB';
import type { UseAdventureExportReturn } from '@/lib/hooks/adventure/useAdventureExport';
import type { IllustrationData, MomentLayout } from '@/shared/types/tti.types';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { SectionImageStatus } from '@/lib/hooks/illustration/useSectionImages';
import type { UseSectionMomentsReturn } from '@/lib/hooks/illustration/useSectionMoments';
import type { UseCharacterIllustrationsReturn } from '@/lib/hooks/illustration/useCharacterIllustrations';
import type { UseMomentLayoutReturn } from '@/lib/hooks/illustration/useMomentLayout';
import type { UseMomentVideosResult } from '@/lib/hooks/exports/useMomentVideos';
import type { ImageReferenceSelection } from '@/components/shared/ImagePicker';
import type { StoryContext } from '@/lib/illustration/providers/types';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import type { BookType } from '@/shared/config/book-types.config';

/**
 * Book creation mode - determines which illustration flow to use
 */
export type BookCreationMode = 'mira' | 'whiteboard-story' | 'book-creator' | 'unknown';

/**
 * Active view in the detail panel
 */
export type ExportStudioView = 'chapters' | 'characters' | 'book-audio' | 'pdf' | 'epub' | 'video' | 'translation' | 'illustrated-book-lite' | 'adventure';

/**
 * Character data for display
 */
export interface CharacterData {
  id: string;
  name: string;
  description: string;
  hasImage: boolean;
  imageUrl?: string;
  isGenerating: boolean;
  error?: string;
}

/**
 * Chapter data for display (combines section info with image/audio status)
 */
export interface ChapterData {
  id: string;
  index: number;
  name: string;
  // Content status
  hasContent: boolean;
  // Image status
  imageStatus: SectionImageStatus | null;
  // Audio status (from SectionAudioStatus). Canonical shape is a `MediaRef`
  // — consumers render through `<GDriveAudio mediaRef={...}>` or
  // `useGDriveMedia(mediaRef)`, same pattern as images. No URL-strings.
  hasAudio: boolean;
  audioMediaRef?: MediaRef | null;
  audioDurationMs?: number;
  isAudioGenerating: boolean;
  audioError?: string;
  characterCount: number;
  // Audio metadata for regenerate logic and display
  audioContentChanged: boolean;
  audioExpiresAt?: string;
  audioExportedVoice?: string;
  audioExportedStylePrompt?: string;
  /**
   * Full ttsAudio entry — drives the AM03 `<MasterButton>` state machine
   * (mastered? re-master available? processing?). `null` when no audio yet.
   *
   * @since AM03
   */
  ttsAudio?: import('@/shared/types/translation.types').SectionTranslationTTS | null;
}

/**
 * Props for ExportStudio component
 */
export interface ExportStudioProps {
  /** Book ID for all export operations */
  bookId: string;
  /** Whether illustrations are enabled for this feature */
  enableIllustrations?: boolean;
  /** Custom class name */
  className?: string;
}

/**
 * Context value for ExportStudio
 */
export interface ExportStudioContextValue {
  // Book ID
  bookId: string;

  // Native language of the book (e.g. 'de', 'en')
  bookLanguage: string;

  // Book type (determines which illustration flow to use)
  bookCreationMode: BookCreationMode;

  // Canonical book type (childrens_book | young_adult | novel), null if not yet loaded
  bookType: BookType | null;

  // True while initial book_data fetch is in flight. Consumers should block
  // interactive UI until this is false to avoid mounting detail panels with
  // half-initialised state (e.g. CharacterDetail before characters are loaded).
  isBootstrapping: boolean;

  // Navigation state
  activeView: ExportStudioView;
  selectedChapterId: string | null;
  setActiveView: (view: ExportStudioView) => void;
  selectChapter: (chapterId: string) => void;

  // Mobile master-detail-push state — on <lg viewport, ExportStudio shows either
  // the nav list OR the detail view, never both. Setting a view via setActiveView
  // or selectChapter automatically enters detail mode.
  mobileShowDetail: boolean;
  enterDetail: () => void;
  exitDetail: () => void;
  // Detail views can register a back-step override so the single shell back button
  // navigates within the view instead of always exiting to the nav list.
  mobileBackOverride: (() => void) | null;
  setMobileBackOverride: (fn: (() => void) | null) => void;

  // Feature flags
  enableIllustrations: boolean;
  simpleMode: boolean;
  setSimpleMode: (v: boolean) => Promise<void>;
  /**
   * Reveal-Pattern flag (schema-split): true while the Visual-extract
   * pipeline is running for the first Advanced-mode entry. The shell
   * hides all Advanced-mode cards behind the AutoInitOverlay until the
   * extraction finishes, then reveals everything in one go.
   */
  isAutoInitializing: boolean;
  /** Re-trigger startIllustrationFlow after a failed auto-init. */
  retryAutoInit: () => void;

  // Per-book narrator style prompt (null = use gender-based default)
  narratorStylePrompt: string | null;
  setNarratorStylePrompt: (v: string | null) => void;

  // PDF Export (from useExportPDF)
  pdfExport: UseExportPDFReturn;

  // Section Audio (from useExportSectionAudio)
  sectionAudio: UseExportSectionAudioReturn;

  // Book Audio (from useExportBookAudio)
  bookAudio: UseExportBookAudioReturn;

  // EPUB Export (from useExportEPUB)
  epubExport: UseExportEPUBReturn;

  // Adventure (from useAdventureExport) — undefined while disabled at the
  // feature-flag layer. Card + Detail components null-guard.
  adventure?: UseAdventureExportReturn;

  // Reload book data (triggers full re-fetch of book_data from server then
  // re-derives the local state). Returns a promise that resolves when the
  // refresh has propagated; callers may safely ignore it.
  reloadBookData: () => Promise<void>;

  // Illustration state (from useIllustrationExport)
  illustration: {
    isStarted: boolean;
    isStarting: boolean;
    isLoadingBook: boolean;
    startIllustrationFlow: () => Promise<void>;
    // Character extraction (unified character format)
    protagonistCharacter: IllustrationCharacter | null;
    isExtractingProtagonist: boolean;
    /**
     * Current phase of the two-step character-extraction pipeline.
     * `'visual'` = Phase 1 running, `'persona'` = Phase 2 running,
     * `'idle'` = no pipeline active. Surfaced so the AutoInitOverlay
     * can render two-phase progress instead of a single anonymous spinner.
     */
    extractionPhase: 'idle' | 'visual' | 'persona';
    extractionError: string | null;
    // Data
    illustrationData: IllustrationData | null;
    saveIllustrationData: (updates: Partial<IllustrationData>) => Promise<void>;
    updateMomentLayoutInMemory: (momentLayout: MomentLayout) => void;
    storyTitle: string;
    // Story context from provider (for character extraction)
    storyContext: StoryContext | null;
    // Style references (max 1)
    styleReferenceIds: string[];
    setStyleReferenceIds: (ids: string[]) => Promise<void>;
  };

  // Section Images (from useSectionImages)
  sectionImages: {
    sectionStatuses: SectionImageStatus[];
    handleGenerateMoment: (sectionId: string, momentId: string, momentDescription: string, options?: {
      characterIds?: string[];
      visualElements?: string[];
      mood?: string;
      dry?: boolean;
      existingOptimizedPrompt?: string;
      onOptimizedPromptGenerated?: (optimizedPrompt: string) => Promise<void>;
    }) => Promise<void>;
    swapMomentImage: (sectionId: string, momentId: string, imageData: {
      storagePath: string;
      imageUrl: string;
      prompt: string;
      generatedAt: string;
    }) => Promise<void>;
    regenerateMomentPrompt: (sectionId: string, momentId: string) => Promise<{ success: boolean; prompt?: string }>;
    generateVariant: (sectionId: string, momentId: string, options: {
      sourceImageStoragePath: string;
      variationPrompt: string;
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
      ttiModel?: string;
    }) => Promise<string | undefined>;
    generateMaskingVariant: (sectionId: string, momentId: string, options: {
      sourceImageStoragePath: string;
      maskBase64: string;
      maskingPrompt: string;
      editMode?: 'inpainting-insert' | 'inpainting-remove' | 'background-swap' | 'outpainting';
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
      ttiModel?: string;
    }) => Promise<string | undefined>;
    generateAnimationVariants: (sectionId: string, momentId: string, options: {
      sourceImageStoragePath: string;
      prompts: string[];
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    }) => void;
    generateSingleAnimationStep: (sectionId: string, momentId: string, options: {
      sourceImageStoragePath: string;
      prompt: string;
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    }) => Promise<{ storagePath: string; signedUrl: string; jobId: string }>;
    deleteMomentImage: (sectionId: string, momentId: string) => Promise<{ success: boolean; hasVariants?: boolean; variantCount?: number }>;
    deleteVariant: (jobId: string) => Promise<{ success: boolean; hasVariants?: boolean; variantCount?: number }>;
    clearError: (sectionId: string) => void;
    isMomentGenerating: (sectionId: string, momentId: string) => boolean;
    getMomentError: (sectionId: string, momentId: string) => string | undefined;
    updateMomentAspectRatio?: (sectionId: string, momentId: string, aspectRatio: string) => void;
    hasProtagonistImage: boolean;
    isAnyGenerating: boolean;
    waitForJobCompletion: (jobId: string, sectionId: string, momentId: string) => Promise<string>;
  };

  // Update moment aspect ratio (convenience accessor)
  updateMomentAspectRatio?: (sectionId: string, momentId: string, aspectRatio: string) => void;

  // Section Moments (from useSectionMoments)
  sectionMoments: UseSectionMomentsReturn;

  // Moment Layout (from useMomentLayout)
  momentLayout: UseMomentLayoutReturn;

  // Moment Videos (TTV - from useMomentVideos)
  momentVideos: UseMomentVideosResult;

  // Character Illustrations (from useCharacterIllustrations) - unified for all creation modes
  characterIllustrations: UseCharacterIllustrationsReturn;

  // Sections data (for chapter list)
  sections: Array<{
    id: string;
    name: string;
    selectedDraft?: { content?: string };
    rewrite?: { content?: string };
  }>;

  // Computed data
  chapters: ChapterData[];
  characters: CharacterData[];

  // Thumbnail reference selections (persists across view switches)
  thumbnailRefIds: string[];
  setThumbnailRefIds: (ids: string[]) => void;
  thumbnailCharRefs: ImageReferenceSelection[];
  setThumbnailCharRefs: (refs: ImageReferenceSelection[]) => void;

  // Cover reference selections (persists across view switches)
  coverRefIds: string[];
  setCoverRefIds: (ids: string[]) => void;
  coverCharRefs: ImageReferenceSelection[];
  setCoverCharRefs: (refs: ImageReferenceSelection[]) => void;

  // Summary stats
  stats: {
    totalChapters: number;
    chaptersWithImages: number;
    chaptersWithAudio: number;
    totalCharacters: number;
    charactersWithImages: number;
  };
}

/**
 * Props for navigation cards
 */
export interface NavigationCardProps {
  className?: string;
}

/**
 * Props for detail views
 */
export interface DetailViewProps {
  className?: string;
}
