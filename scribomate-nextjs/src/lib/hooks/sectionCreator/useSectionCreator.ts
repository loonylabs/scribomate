// src/lib/hooks/sectionCreator/useSectionCreator.ts
/**
 * Main business logic hook for Section Creator
 * Manages section selection, pipeline data, and pin system
 *
 * @since Hook Migration to Database Contexts:
 * - Migrated from JSONB storage to SectionContext (cnt_book_sections table)
 * - Sections are now loaded/saved via API routes
 * - Each section has its own pipeline data (no more Working Directory pattern)
 * - Archive system removed (each section stores its own data)
 * - Pin system kept in JSONB ui.sectionCreator.pinnedItems for UI preferences
 */

import { useCallback, useMemo, useEffect, useRef } from 'react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { logger } from '@/lib/logging';
import { useSection } from '@/lib/contexts/SectionContext';
import type {
  Section,
  BookSection,
  BeatSuggestion,
  SectionDraft,
  CritiqueCategoryResult,
  SectionSummary,
  FinalizedSectionData,
} from '@/types/ScribomateBookData';
import { bookSectionToSection } from '@/types/ScribomateBookData';

// Entity ID extractors for pinning and deduplication
export const getEntityId = {
  beat: (item: BeatSuggestion) => item.id,
  draft: (item: SectionDraft) => item.id,
  critiqueCategory: (item: CritiqueCategoryResult) => item.id,
};

// Helper to dedupe lists by ID while preserving order
const dedupeById = <T extends { id: string }>(items: T[]): T[] => {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (item.id && !seen.has(item.id)) {
      seen.add(item.id);
      result.push(item);
    }
  }
  return result;
};

export interface UseSectionCreatorReturn {
  // Section selection
  selectedSectionId: string | undefined;
  selectedSection: Section | undefined;
  selectSection: (sectionId: string) => Promise<void>;
  sections: Section[];

  // Working directory accessors (now from currentSection)
  // Note: Return types allow null because BookSection fields can be null (for explicit deletion)
  getCurrentBeat: () => BeatSuggestion | null | undefined;
  getCurrentDraft: () => SectionDraft | null | undefined;
  getCurrentCritiqueCategories: () => CritiqueCategoryResult[];
  getCurrentRewrite: () => SectionDraft | null | undefined;
  getCurrentSummary: () => SectionSummary | null | undefined;
  getRefinedContent: () => SectionDraft | null | undefined;
  getRefinedContentText: () => string;

  // Suggestions accessors
  beatSuggestions: BeatSuggestion[];
  draftSuggestions: SectionDraft[];
  critiqueCategories: CritiqueCategoryResult[];

  // Selection methods
  selectBeat: (beat: BeatSuggestion) => void;
  selectDraft: (draft: SectionDraft) => void;
  selectCritiqueCategory: (category: CritiqueCategoryResult) => void;

  // Update methods (called by operations hook)
  updateBeats: (suggestions: BeatSuggestion[]) => void;
  updateDrafts: (drafts: SectionDraft[]) => void;
  updateCritiqueCategories: (categories: CritiqueCategoryResult[]) => void;
  updateRewrite: (rewrite: SectionDraft) => void;
  updateDraftWithReflection: (draft: SectionDraft) => void;
  updateSummary: (summary: SectionSummary) => void;

  // Remove methods (cascade delete)
  removeBeat: () => void;
  removeDraft: () => void;
  removeRewrite: () => void;

  // Archive methods (simplified - now just reads from section data)
  saveToArchive: (sectionId?: string) => Promise<void>;
  loadFromArchive: (sectionId: string) => Promise<void>;
  getArchive: (sectionId: string) => FinalizedSectionData | undefined;

  // Pin system (kept in JSONB for UI preferences)
  togglePinBeat: (beatId: string) => void;
  togglePinDraft: (draftId: string) => void;
  togglePinCritiqueCategory: (categoryId: string) => void;
  isPinnedBeat: (beatId: string) => boolean;
  isPinnedDraft: (draftId: string) => boolean;
  isPinnedCritiqueCategory: (categoryId: string) => boolean;

  // Section status
  isSectionComplete: (sectionId: string) => boolean;
  getSectionProgress: (sectionId: string) => {
    hasBeat: boolean;
    hasDraft: boolean;
    hasCritique: boolean;
    hasRewrite: boolean;
    hasSummary: boolean;
  };
}

/**
 * Section Creator main hook
 * Manages business logic for section creation wizard
 * Now uses SectionContext for database-backed storage
 */
export function useSectionCreator(): UseSectionCreatorReturn {
  const { data, updateData, getActiveBookId, syncedBookId } = useScribomateBookStorage();
  const {
    sections: dbSections,
    currentSection,
    currentBookId,
    loadSections,
    setCurrentSection,
    getSectionById,
    updateSection,
    addSuggestions: contextAddSuggestions,
    selectBeat: contextSelectBeat,
    selectDraft: contextSelectDraft,
    saveCritique,
    saveRewrite,
    saveSummary,
  } = useSection();

  // Track if we've loaded sections for the current book
  const loadedBookIdRef = useRef<string | null>(null);

  // Load sections when book sync completes
  // Uses syncedBookId (React state) instead of getActiveBookId() (ref callback)
  // because ref values don't trigger re-renders when changed
  useEffect(() => {
    if (syncedBookId && syncedBookId !== loadedBookIdRef.current) {
      loadedBookIdRef.current = syncedBookId;
      loadSections(syncedBookId);
    }
  }, [syncedBookId, loadSections]);

  // Auto-sync currentSection when sections load and selectedSectionId exists
  // This fixes the race condition where user re-enters Section Creator with a step active
  // but currentSection is null because sections hadn't loaded yet
  useEffect(() => {
    const storedSelectedId = data?.ui?.selectedSectionId;

    // Only sync if:
    // 1. We have sections loaded
    // 2. There's a stored selectedSectionId
    // 3. currentSection is not set yet
    if (dbSections.length > 0 && storedSelectedId && !currentSection) {
      const section = dbSections.find(s => s.id === storedSelectedId);
      if (section) {
        setCurrentSection(section);
      }
    }
  }, [dbSections, data?.ui?.selectedSectionId, currentSection, setCurrentSection]);

  // Convert BookSection[] to Section[] for backward compatibility
  const sections = useMemo<Section[]>(() => {
    return dbSections.map(bookSectionToSection);
  }, [dbSections]);

  // Selected section ID from UI state (kept for compatibility)
  const selectedSectionId = currentSection?.id || data?.ui?.selectedSectionId;

  // Get selected section as Section type (for backward compatibility)
  const selectedSection = useMemo<Section | undefined>(() => {
    if (!currentSection) return undefined;
    return bookSectionToSection(currentSection);
  }, [currentSection]);

  // Working directory accessors - now read from currentSection
  // Note: Return types allow null because BookSection fields can be null (for explicit deletion)
  const getCurrentBeat = useCallback((): BeatSuggestion | null | undefined => {
    return currentSection?.selectedBeat;
  }, [currentSection?.selectedBeat]);

  const getCurrentDraft = useCallback((): SectionDraft | null | undefined => {
    return currentSection?.selectedDraft;
  }, [currentSection?.selectedDraft]);

  const getCurrentCritiqueCategories = useCallback((): CritiqueCategoryResult[] => {
    return currentSection?.critiqueCategories || [];
  }, [currentSection?.critiqueCategories]);

  const getCurrentRewrite = useCallback((): SectionDraft | null | undefined => {
    return currentSection?.rewrite;
  }, [currentSection?.rewrite]);

  const getCurrentSummary = useCallback((): SectionSummary | null | undefined => {
    return currentSection?.summary;
  }, [currentSection?.summary]);

  // Get best available content (rewrite > selectedDraft)
  // This allows Summary generation even without a rewrite
  const getRefinedContent = useCallback((): SectionDraft | null | undefined => {
    const result = currentSection?.rewrite || currentSection?.selectedDraft;
    return result;
  }, [currentSection?.rewrite, currentSection?.selectedDraft]);

  const getRefinedContentText = useCallback((): string => {
    const refined = getRefinedContent();
    return refined?.content || '';
  }, [getRefinedContent]);

  // Suggestions from current section (now stored per-section in DB)
  const beatSuggestions = useMemo(() => {
    return currentSection?.suggestions?.beats || [];
  }, [currentSection?.suggestions?.beats]);

  const draftSuggestions = useMemo(() => {
    return currentSection?.suggestions?.drafts || [];
  }, [currentSection?.suggestions?.drafts]);

  const critiqueCategories = useMemo(() => {
    return currentSection?.suggestions?.critiqueCategories || [];
  }, [currentSection?.suggestions?.critiqueCategories]);

  // Pinned items - kept in JSONB for UI preferences
  const pinnedBeats = useMemo(() => {
    return data?.ui?.sectionCreator?.pinnedItems?.beats || [];
  }, [data?.ui?.sectionCreator?.pinnedItems?.beats]);

  const pinnedDrafts = useMemo(() => {
    return data?.ui?.sectionCreator?.pinnedItems?.drafts || [];
  }, [data?.ui?.sectionCreator?.pinnedItems?.drafts]);

  const pinnedCritiqueCategories = useMemo(() => {
    return data?.ui?.sectionCreator?.pinnedItems?.critiqueCategories || [];
  }, [data?.ui?.sectionCreator?.pinnedItems?.critiqueCategories]);

  // Select section - simplified, no archive needed
  const selectSection = useCallback(async (sectionId: string) => {
    // Find the section in our loaded sections
    const section = getSectionById(sectionId);

    if (section) {
      setCurrentSection(section);
    } else {
      logger.warn('Section not found for ID', { context: 'useSectionCreator', metadata: { sectionId } });
    }

    // Also update UI state for compatibility
    await updateData(prev => ({
      ...prev,
      ui: {
        ...prev.ui,
        selectedSectionId: sectionId,
        sectionCreator: {
          ...prev.ui.sectionCreator,
          currentStep: section?.currentStep || 'beats',
        },
      },
    }));
  }, [getSectionById, setCurrentSection, updateData]);

  // Select beat - save to database
  const selectBeat = useCallback(async (beat: BeatSuggestion) => {
    if (!currentSection) {
      logger.warn('No current section for selectBeat', { context: 'useSectionCreator' });
      return;
    }

    try {
      await contextSelectBeat(currentSection.id, beat);
      logger.debug('Selected beat', { context: 'useSectionCreator', metadata: { title: beat.title } });
    } catch (error) {
      logger.error('Failed to select beat', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, contextSelectBeat]);

  // Select draft - save to database
  const selectDraft = useCallback(async (draft: SectionDraft) => {
    if (!currentSection) {
      logger.warn('No current section for selectDraft', { context: 'useSectionCreator' });
      return;
    }

    try {
      await contextSelectDraft(currentSection.id, draft);
      logger.debug('Selected draft', { context: 'useSectionCreator', metadata: { title: draft.title } });
    } catch (error) {
      logger.error('Failed to select draft', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, contextSelectDraft]);

  // Select critique category (for focused rewrite - UI state only)
  const selectCritiqueCategory = useCallback((category: CritiqueCategoryResult) => {
    logger.debug('Selected critique category', { context: 'useSectionCreator', metadata: { categoryLabel: category.categoryLabel } });
  }, []);

  // Update beats suggestions with pin merge
  const updateBeats = useCallback(async (suggestions: BeatSuggestion[]) => {
    if (!currentSection) {
      logger.warn('No current section for updateBeats', { context: 'useSectionCreator' });
      return;
    }

    // Merge with pinned items
    const currentSuggestions = currentSection.suggestions?.beats || [];
    const pinnedIds = pinnedBeats;
    const selectedBeat = currentSection.selectedBeat;

    // Extract pinned items from current suggestions
    const pinnedItems = currentSuggestions.filter(item => pinnedIds.includes(item.id));

    // Extract selected item if not pinned
    const selectedItems = selectedBeat && !pinnedIds.includes(selectedBeat.id) ? [selectedBeat] : [];

    // Filter new items (exclude pinned and selected)
    const selectedIds = selectedItems.map(i => i.id);
    const filteredNew = suggestions.filter(
      item => !pinnedIds.includes(item.id) && !selectedIds.includes(item.id)
    );

    // Merge: pinned + selected + new
    const merged = dedupeById([...pinnedItems, ...selectedItems, ...filteredNew]);

    try {
      await contextAddSuggestions(currentSection.id, 'beats', merged);
    } catch (error) {
      logger.error('Failed to update beats', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, pinnedBeats, contextAddSuggestions]);

  // Update drafts suggestions with pin merge
  const updateDrafts = useCallback(async (drafts: SectionDraft[]) => {
    if (!currentSection) {
      logger.warn('No current section for updateDrafts', { context: 'useSectionCreator' });
      return;
    }

    // Merge with pinned items
    const currentSuggestions = currentSection.suggestions?.drafts || [];
    const pinnedIds = pinnedDrafts;
    const selectedDraft = currentSection.selectedDraft;

    // Extract pinned items
    const pinnedItems = currentSuggestions.filter(item => pinnedIds.includes(item.id));

    // Extract selected item if not pinned
    const selectedItems = selectedDraft && !pinnedIds.includes(selectedDraft.id) ? [selectedDraft] : [];

    // Filter new items
    const selectedIds = selectedItems.map(i => i.id);
    const filteredNew = drafts.filter(
      item => !pinnedIds.includes(item.id) && !selectedIds.includes(item.id)
    );

    // Merge
    const merged = dedupeById([...pinnedItems, ...selectedItems, ...filteredNew]);

    try {
      await contextAddSuggestions(currentSection.id, 'drafts', merged);
    } catch (error) {
      logger.error('Failed to update drafts', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, pinnedDrafts, contextAddSuggestions]);

  // Update critique categories with pin merge
  const updateCritiqueCategories = useCallback(async (categories: CritiqueCategoryResult[]) => {
    if (!currentSection) {
      logger.warn('No current section for updateCritiqueCategories', { context: 'useSectionCreator' });
      return;
    }

    // Merge with pinned items
    const currentCategories = currentSection.suggestions?.critiqueCategories || [];
    const pinnedIds = pinnedCritiqueCategories;

    // Extract pinned items
    const pinnedItems = currentCategories.filter(item => pinnedIds.includes(item.id));

    // Filter new items
    const filteredNew = categories.filter(item => !pinnedIds.includes(item.id));

    // Merge
    const merged = dedupeById([...pinnedItems, ...filteredNew]);

    try {
      await contextAddSuggestions(currentSection.id, 'critiqueCategories', merged);
      // Also save to the section's critiqueCategories field
      await saveCritique(currentSection.id, merged);
    } catch (error) {
      logger.error('Failed to update critique categories', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, pinnedCritiqueCategories, contextAddSuggestions, saveCritique]);

  // Update rewrite - save to database
  const updateRewrite = useCallback(async (rewrite: SectionDraft) => {
    if (!currentSection) {
      logger.warn('No current section for updateRewrite', { context: 'useSectionCreator' });
      return;
    }

    try {
      await saveRewrite(currentSection.id, rewrite);
      logger.debug('Updated rewrite', { context: 'useSectionCreator' });
    } catch (error) {
      logger.error('Failed to update rewrite', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, saveRewrite]);

  // Update draft with reflection feedback
  const updateDraftWithReflection = useCallback(async (draft: SectionDraft) => {
    if (!currentSection) {
      logger.warn('No current section for updateDraftWithReflection', { context: 'useSectionCreator' });
      return;
    }

    try {
      await updateSection(currentSection.id, { selectedDraft: draft });
      logger.debug('Updated draft with reflection', { context: 'useSectionCreator' });
    } catch (error) {
      logger.error('Failed to update draft with reflection', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, updateSection]);

  // Update summary - save to database
  const updateSummary = useCallback(async (summary: SectionSummary) => {
    if (!currentSection) {
      logger.warn('No current section for updateSummary', { context: 'useSectionCreator' });
      return;
    }

    try {
      await saveSummary(currentSection.id, summary);
      logger.debug('Updated summary', { context: 'useSectionCreator' });
    } catch (error) {
      logger.error('Failed to update summary', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, saveSummary]);

  // Remove beat - cascade delete all downstream data
  // Note: Use null instead of undefined - undefined is stripped by JSON.stringify
  const removeBeat = useCallback(async () => {
    if (!currentSection) {
      logger.warn('No current section for removeBeat', { context: 'useSectionCreator' });
      return;
    }

    try {
      await updateSection(currentSection.id, {
        selectedBeat: null,
        selectedDraft: null,
        critiqueCategories: [],
        rewrite: null,
        summary: null,
        suggestions: {
          ...currentSection.suggestions,
          drafts: [],
          critiqueCategories: [],
        },
        currentStep: 'beats',
      });
      logger.debug('Removed beat (cascade delete)', { context: 'useSectionCreator' });
    } catch (error) {
      logger.error('Failed to remove beat', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, updateSection]);

  // Remove draft - cascade delete downstream
  // Note: Use null instead of undefined - undefined is stripped by JSON.stringify
  const removeDraft = useCallback(async () => {
    if (!currentSection) {
      logger.warn('No current section for removeDraft', { context: 'useSectionCreator' });
      return;
    }

    try {
      await updateSection(currentSection.id, {
        selectedDraft: null,
        critiqueCategories: [],
        rewrite: null,
        summary: null,
        suggestions: {
          ...currentSection.suggestions,
          critiqueCategories: [],
        },
        currentStep: 'drafts',
      });
      logger.debug('Removed draft (cascade delete)', { context: 'useSectionCreator' });
    } catch (error) {
      logger.error('Failed to remove draft', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, updateSection]);

  // Remove rewrite - cascade delete summary
  // Note: Use null instead of undefined - undefined is stripped by JSON.stringify
  const removeRewrite = useCallback(async () => {
    if (!currentSection) {
      logger.warn('No current section for removeRewrite', { context: 'useSectionCreator' });
      return;
    }

    try {
      await updateSection(currentSection.id, {
        rewrite: null,
        summary: null,
        currentStep: 'rewrite',
      });
      logger.debug('Removed rewrite (cascade delete)', { context: 'useSectionCreator' });
    } catch (error) {
      logger.error('Failed to remove rewrite', { context: 'useSectionCreator', error: String(error) });
    }
  }, [currentSection, updateSection]);

  // Archive methods - simplified (no longer needed, each section has its own data)
  const saveToArchive = useCallback(async (_sectionId?: string) => {
    // No-op: Each section now stores its own data in the database
    // This method is kept for backward compatibility but does nothing
    logger.debug('saveToArchive called (no-op in new system)', { context: 'useSectionCreator' });
  }, []);

  const loadFromArchive = useCallback(async (sectionId: string) => {
    // Just select the section - its data is already in the database
    await selectSection(sectionId);
    logger.debug('loadFromArchive called - section selected', { context: 'useSectionCreator', metadata: { sectionId } });
  }, [selectSection]);

  // Get archive - returns section data in FinalizedSectionData format
  const getArchive = useCallback((sectionId: string): FinalizedSectionData | undefined => {
    const section = getSectionById(sectionId);
    if (!section) return undefined;

    return {
      beat: section.selectedBeat,
      draft: section.selectedDraft,
      critiqueCategories: section.critiqueCategories,
      rewrite: section.rewrite,
      summary: section.summary,
      suggestions: section.suggestions,
      pinnedItems: section.pinnedItems,
    };
  }, [getSectionById]);

  // Pin toggle methods - kept in JSONB for UI preferences
  const togglePinBeat = useCallback((beatId: string) => {
    updateData(prev => {
      const current = prev.ui.sectionCreator?.pinnedItems?.beats || [];
      const isPinned = current.includes(beatId);
      const updated = isPinned
        ? current.filter(id => id !== beatId)
        : [...current, beatId];

      return {
        ...prev,
        ui: {
          ...prev.ui,
          sectionCreator: {
            ...prev.ui.sectionCreator,
            pinnedItems: {
              ...prev.ui.sectionCreator.pinnedItems,
              beats: updated,
            },
          },
        },
      };
    });
  }, [updateData]);

  const togglePinDraft = useCallback((draftId: string) => {
    updateData(prev => {
      const current = prev.ui.sectionCreator?.pinnedItems?.drafts || [];
      const isPinned = current.includes(draftId);
      const updated = isPinned
        ? current.filter(id => id !== draftId)
        : [...current, draftId];

      return {
        ...prev,
        ui: {
          ...prev.ui,
          sectionCreator: {
            ...prev.ui.sectionCreator,
            pinnedItems: {
              ...prev.ui.sectionCreator.pinnedItems,
              drafts: updated,
            },
          },
        },
      };
    });
  }, [updateData]);

  const togglePinCritiqueCategory = useCallback((categoryId: string) => {
    updateData(prev => {
      const current = prev.ui.sectionCreator?.pinnedItems?.critiqueCategories || [];
      const isPinned = current.includes(categoryId);
      const updated = isPinned
        ? current.filter(id => id !== categoryId)
        : [...current, categoryId];

      return {
        ...prev,
        ui: {
          ...prev.ui,
          sectionCreator: {
            ...prev.ui.sectionCreator,
            pinnedItems: {
              ...prev.ui.sectionCreator.pinnedItems,
              critiqueCategories: updated,
            },
          },
        },
      };
    });
  }, [updateData]);

  // Pin check methods
  const isPinnedBeat = useCallback((beatId: string): boolean => {
    return pinnedBeats.includes(beatId);
  }, [pinnedBeats]);

  const isPinnedDraft = useCallback((draftId: string): boolean => {
    return pinnedDrafts.includes(draftId);
  }, [pinnedDrafts]);

  const isPinnedCritiqueCategory = useCallback((categoryId: string): boolean => {
    return pinnedCritiqueCategories.includes(categoryId);
  }, [pinnedCritiqueCategories]);

  // Section completion status
  const isSectionComplete = useCallback((sectionId: string): boolean => {
    const section = getSectionById(sectionId);
    if (!section) return false;

    return !!(
      section.selectedBeat &&
      section.selectedDraft &&
      section.rewrite &&
      section.summary
    );
  }, [getSectionById]);

  const getSectionProgress = useCallback((sectionId: string) => {
    const section = getSectionById(sectionId);
    if (!section) {
      return {
        hasBeat: false,
        hasDraft: false,
        hasCritique: false,
        hasRewrite: false,
        hasSummary: false,
      };
    }

    return {
      hasBeat: !!section.selectedBeat,
      hasDraft: !!section.selectedDraft,
      hasCritique: !!(section.critiqueCategories && section.critiqueCategories.length > 0),
      hasRewrite: !!section.rewrite,
      hasSummary: !!section.summary,
    };
  }, [getSectionById]);

  return {
    // Section selection
    selectedSectionId,
    selectedSection,
    selectSection,
    sections,

    // Working directory accessors
    getCurrentBeat,
    getCurrentDraft,
    getCurrentCritiqueCategories,
    getCurrentRewrite,
    getCurrentSummary,
    getRefinedContent,
    getRefinedContentText,

    // Suggestions
    beatSuggestions,
    draftSuggestions,
    critiqueCategories,

    // Selection methods
    selectBeat,
    selectDraft,
    selectCritiqueCategory,

    // Update methods
    updateBeats,
    updateDrafts,
    updateCritiqueCategories,
    updateRewrite,
    updateDraftWithReflection,
    updateSummary,

    // Remove methods
    removeBeat,
    removeDraft,
    removeRewrite,

    // Archive methods (simplified)
    saveToArchive,
    loadFromArchive,
    getArchive,

    // Pin system
    togglePinBeat,
    togglePinDraft,
    togglePinCritiqueCategory,
    isPinnedBeat,
    isPinnedDraft,
    isPinnedCritiqueCategory,

    // Section status
    isSectionComplete,
    getSectionProgress,
  };
}
