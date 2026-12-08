'use client';

/**
 * SectionContext - Section data context for Next.js
 *
 * Manages book sections from cnt_book_sections table.
 * Provides section-level operations for the Section Creator wizard.
 * Replaces the old JSONB sections[] + finalizedSections{} pattern.
 *
 * @since Entity Schema Refactoring
 */

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  ReactNode,
  useRef,
} from 'react';
import { useAuth } from './AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type {
  BookSection,
  BeatSuggestion,
  SectionDraft,
  CritiqueCategoryResult,
  SectionSummary,
  WizardStep,
} from '@/types/ScribomateBookData';
import { countWords } from '@/lib/utils/textAnalysis';

// Re-export types for convenience
export type { BookSection, WizardStep } from '@/types/ScribomateBookData';

// Context type
interface SectionContextType {
  // Section state
  sections: BookSection[];
  currentSection: BookSection | null;
  currentBookId: string | null;
  isLoadingSections: boolean;
  sectionError: string | null;
  isSaving: boolean;

  // Section operations
  loadSections: (bookId: string) => Promise<void>;
  loadSection: (sectionId: string) => Promise<BookSection | null>;
  createSection: (bookId: string, name: string, description?: string) => Promise<BookSection>;
  updateSection: (sectionId: string, updates: Partial<BookSection>) => Promise<BookSection>;
  deleteSection: (sectionId: string) => Promise<void>;
  reorderSections: (bookId: string, sectionIds: string[]) => Promise<void>;
  setCurrentSection: (section: BookSection | null) => void;
  setCurrentBookId: (bookId: string | null) => void;

  // Pipeline operations
  updatePipelineStep: (sectionId: string, step: WizardStep, data: unknown) => Promise<void>;
  addSuggestions: (
    sectionId: string,
    type: 'beats' | 'drafts' | 'critiqueCategories',
    suggestions: BeatSuggestion[] | SectionDraft[] | CritiqueCategoryResult[]
  ) => Promise<void>;
  selectBeat: (sectionId: string, beat: BeatSuggestion) => Promise<void>;
  selectDraft: (sectionId: string, draft: SectionDraft) => Promise<void>;
  saveCritique: (sectionId: string, categories: CritiqueCategoryResult[]) => Promise<void>;
  saveRewrite: (sectionId: string, rewrite: SectionDraft) => Promise<void>;
  saveSummary: (sectionId: string, summary: SectionSummary) => Promise<void>;
  finalizeSection: (sectionId: string) => Promise<void>;

  // Utility
  getSectionById: (sectionId: string) => BookSection | undefined;
  getSectionByOrder: (order: number) => BookSection | undefined;
  refreshSections: () => Promise<void>;
}

const SectionContext = createContext<SectionContextType | undefined>(undefined);

export const SectionProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();

  // Section state
  const [sections, setSections] = useState<BookSection[]>([]);
  const [currentSection, setCurrentSection] = useState<BookSection | null>(null);
  const [currentBookId, setCurrentBookId] = useState<string | null>(null);
  const [isLoadingSections, setIsLoadingSections] = useState(false);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Track current book for refresh
  const currentBookIdRef = useRef<string | null>(null);

  // Keep ref in sync
  React.useEffect(() => {
    currentBookIdRef.current = currentBookId;
  }, [currentBookId]);

  /**
   * Load all sections for a book
   */
  const loadSections = useCallback(async (bookId: string): Promise<void> => {
    if (!isAuthenticated) return;

    // Clear stale sections from previous book before loading new ones
    // This prevents showing wrong data during the loading period
    setSections([]);
    setCurrentSection(null);

    setIsLoadingSections(true);
    setSectionError(null);
    setCurrentBookId(bookId);

    try {
      const response = await apiClient.get<{ success: boolean; sections: BookSection[] }>(
        `/api/books/${bookId}/sections`
      );
      if (response.success) {
        setSections(response.sections);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load sections';
      setSectionError(errorMessage);
      logger.error('Failed to load sections', { context: 'SectionContext', error: errorMessage });
    } finally {
      setIsLoadingSections(false);
    }
  }, [isAuthenticated]);

  /**
   * Load a specific section by ID
   */
  const loadSection = useCallback(async (sectionId: string): Promise<BookSection | null> => {
    if (!isAuthenticated) return null;

    try {
      const response = await apiClient.get<{ success: boolean; section: BookSection }>(
        `/api/books/sections/${sectionId}`
      );
      if (response.success) {
        return response.section;
      }
      return null;
    } catch (error) {
      logger.error('Failed to load section', { context: 'SectionContext', error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }, [isAuthenticated]);

  /**
   * Create a new section
   */
  const createSection = useCallback(async (
    bookId: string,
    name: string,
    description?: string
  ): Promise<BookSection> => {
    setIsSaving(true);
    try {
      const response = await apiClient.post<{ success: boolean; section: BookSection }>(
        `/api/books/${bookId}/sections`,
        { name, description }
      );
      if (response.success) {
        setSections((prev) => [...prev, response.section]);
        return response.section;
      }
      throw new Error('Failed to create section');
    } finally {
      setIsSaving(false);
    }
  }, []);

  /**
   * Update a section
   */
  const updateSection = useCallback(async (
    sectionId: string,
    updates: Partial<BookSection>
  ): Promise<BookSection> => {
    setIsSaving(true);
    try {
      const response = await apiClient.patch<{ success: boolean; section: BookSection }>(
        `/api/books/sections/${sectionId}`,
        updates
      );
      if (response.success) {
        setSections((prev) =>
          prev.map((s) => (s.id === sectionId ? response.section : s))
        );
        if (currentSection?.id === sectionId) {
          setCurrentSection(response.section);
        }
        return response.section;
      }
      throw new Error('Failed to update section');
    } finally {
      setIsSaving(false);
    }
  }, [currentSection]);

  /**
   * Delete a section
   */
  const deleteSection = useCallback(async (sectionId: string): Promise<void> => {
    setIsSaving(true);
    try {
      await apiClient.delete(`/api/books/sections/${sectionId}`);
      setSections((prev) => prev.filter((s) => s.id !== sectionId));
      if (currentSection?.id === sectionId) {
        setCurrentSection(null);
      }
    } finally {
      setIsSaving(false);
    }
  }, [currentSection]);

  /**
   * Reorder sections
   */
  const reorderSections = useCallback(async (
    bookId: string,
    sectionIds: string[]
  ): Promise<void> => {
    setIsSaving(true);
    try {
      await apiClient.post(`/api/books/${bookId}/sections/reorder`, { sectionIds });
      // Reload sections to get updated order
      await loadSections(bookId);
    } finally {
      setIsSaving(false);
    }
  }, [loadSections]);

  /**
   * Update a specific pipeline step
   */
  const updatePipelineStep = useCallback(async (
    sectionId: string,
    step: WizardStep,
    data: unknown
  ): Promise<void> => {
    const updates: Partial<BookSection> = {
      currentStep: step,
    };

    switch (step) {
      case 'beats':
        updates.selectedBeat = data as BeatSuggestion;
        break;
      case 'drafts':
        updates.selectedDraft = data as SectionDraft;
        break;
      case 'critique':
        updates.critiqueCategories = data as CritiqueCategoryResult[];
        break;
      case 'rewrite':
        updates.rewrite = data as SectionDraft;
        break;
      case 'summary':
        updates.summary = data as SectionSummary;
        break;
    }

    await updateSection(sectionId, updates);
  }, [updateSection]);

  /**
   * Add suggestions to a section
   */
  const addSuggestions = useCallback(async (
    sectionId: string,
    type: 'beats' | 'drafts' | 'critiqueCategories',
    suggestions: BeatSuggestion[] | SectionDraft[] | CritiqueCategoryResult[]
  ): Promise<void> => {
    const section = sections.find((s) => s.id === sectionId);
    if (!section) return;

    const updatedSuggestions = {
      ...section.suggestions,
      [type]: suggestions,
    };

    await updateSection(sectionId, { suggestions: updatedSuggestions });
  }, [sections, updateSection]);

  /**
   * Select a beat for the section
   */
  const selectBeat = useCallback(async (sectionId: string, beat: BeatSuggestion): Promise<void> => {
    await updateSection(sectionId, {
      selectedBeat: beat,
      currentStep: 'drafts',
    });
  }, [updateSection]);

  /**
   * Select a draft for the section
   * Also updates wordCount based on draft content
   */
  const selectDraft = useCallback(async (sectionId: string, draft: SectionDraft): Promise<void> => {
    await updateSection(sectionId, {
      selectedDraft: draft,
      currentStep: 'critique',
      wordCount: countWords(draft.content),
    });
  }, [updateSection]);

  /**
   * Save critique categories
   */
  const saveCritique = useCallback(async (
    sectionId: string,
    categories: CritiqueCategoryResult[]
  ): Promise<void> => {
    await updateSection(sectionId, {
      critiqueCategories: categories,
      currentStep: 'summary', // Skip 'rewrite' step - rewrite is now done via ContentDialog
    });
  }, [updateSection]);

  /**
   * Save rewrite
   * Also updates wordCount based on rewrite content
   */
  const saveRewrite = useCallback(async (sectionId: string, rewrite: SectionDraft): Promise<void> => {
    await updateSection(sectionId, {
      rewrite,
      currentStep: 'summary',
      wordCount: countWords(rewrite.content),
    });
  }, [updateSection]);

  /**
   * Save summary
   */
  const saveSummary = useCallback(async (sectionId: string, summary: SectionSummary): Promise<void> => {
    await updateSection(sectionId, {
      summary,
      status: 'finalized',
    });
  }, [updateSection]);

  /**
   * Finalize a section
   */
  const finalizeSection = useCallback(async (sectionId: string): Promise<void> => {
    await updateSection(sectionId, { status: 'finalized' });
  }, [updateSection]);

  /**
   * Get a section by ID from current state
   */
  const getSectionById = useCallback((sectionId: string): BookSection | undefined => {
    return sections.find((s) => s.id === sectionId);
  }, [sections]);

  /**
   * Get a section by order from current state
   */
  const getSectionByOrder = useCallback((order: number): BookSection | undefined => {
    return sections.find((s) => s.sectionOrder === order);
  }, [sections]);

  /**
   * Refresh sections for current book
   */
  const refreshSections = useCallback(async (): Promise<void> => {
    if (currentBookIdRef.current) {
      await loadSections(currentBookIdRef.current);
    }
  }, [loadSections]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<SectionContextType>(() => ({
    // Section state
    sections,
    currentSection,
    currentBookId,
    isLoadingSections,
    sectionError,
    isSaving,

    // Section operations
    loadSections,
    loadSection,
    createSection,
    updateSection,
    deleteSection,
    reorderSections,
    setCurrentSection,
    setCurrentBookId,

    // Pipeline operations
    updatePipelineStep,
    addSuggestions,
    selectBeat,
    selectDraft,
    saveCritique,
    saveRewrite,
    saveSummary,
    finalizeSection,

    // Utility
    getSectionById,
    getSectionByOrder,
    refreshSections,
  }), [
    sections,
    currentSection,
    currentBookId,
    isLoadingSections,
    sectionError,
    isSaving,
    loadSections,
    loadSection,
    createSection,
    updateSection,
    deleteSection,
    reorderSections,
    updatePipelineStep,
    addSuggestions,
    selectBeat,
    selectDraft,
    saveCritique,
    saveRewrite,
    saveSummary,
    finalizeSection,
    getSectionById,
    getSectionByOrder,
    refreshSections,
  ]);

  return <SectionContext.Provider value={value}>{children}</SectionContext.Provider>;
};

/**
 * Hook to use section context
 */
export const useSection = (): SectionContextType => {
  const context = useContext(SectionContext);
  if (context === undefined) {
    throw new Error('useSection must be used within a SectionProvider');
  }
  return context;
};

/**
 * Safe hook that returns null if used outside SectionProvider
 * Useful for components that need to optionally access sections
 */
export const useSectionSafe = (): SectionContextType | null => {
  const context = useContext(SectionContext);
  return context ?? null;
};
