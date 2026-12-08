/**
 * useEpubPageLayout Hook
 *
 * Manages the EPUB page layout state with debounced auto-save.
 * Provides methods for:
 * - Flow editor: smart auto-paginate, page break insertion/removal
 * - Page config updates (template, image assignment)
 * - Legacy: individual page updates, reorder, add, delete
 * - Debounced persistence to the API (1500ms)
 *
 * @since KDP EPUB Publishing Feature v1.0
 * @updated EPUB Flow Editor v2.0
 */

'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import type { IllustrationData } from '@/shared/types/tti.types';
import type {
  EpubBookLayout,
  EpubPage,
  EpubPageTemplate,
  EpubPageConfig,
  FlowEditorState,
} from '@/shared/types/tti.layout.types';
import {
  autoSplitSectionsToPages,
  type AutoSplitInput,
} from '@/lib/services/epub/epubAutoSplit';
import { smartAutoSplit, type SmartSplitInput } from '@/lib/services/epub/epubSmartSplit';
import { deriveEpubPages, computeContentHash } from '@/lib/services/epub/epubDerivation';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';

import { apiFetch } from '@/lib/api/apiFetch';
const SAVE_DEBOUNCE_MS = 1500;

/** Section shape for flow editor initialization */
interface FlowEditorSection {
  id: string;
  name: string;
  rewrite?: { content?: string } | null;
  selected_draft?: { content?: string } | null;
  selectedDraft?: { content?: string } | null;
}

export interface UseEpubPageLayoutReturn {
  layout: EpubBookLayout | null;
  isLoading: boolean;
  error: string | null;

  /** Generate pages from sections using auto-split algorithm (legacy) */
  generatePages: (input: AutoSplitInput) => Promise<void>;
  /** Update a single page (template, text, image assignment) */
  updatePage: (pageId: string, updates: Partial<EpubPage>) => void;
  /** Reorder pages by providing new page ID order */
  reorderPages: (pageIds: string[]) => void;
  /** Delete a page */
  deletePage: (pageId: string) => void;
  /** Add a blank page after the given page */
  addPageAfter: (afterPageId: string, template: EpubPageTemplate) => void;
  /** Update cover data (image URL, storage path, provider, concept) */
  updateCover: (coverData: Partial<Pick<EpubBookLayout, 'coverImageUrl' | 'coverImageStoragePath' | 'coverImageProvider' | 'coverConcept'>>) => void;

  // ─── Flow Editor Methods ─────────────────────────────────

  /** Initialize flow state via smart auto-paginate */
  initFlowState: (input: SmartSplitInput) => Promise<void>;
  /** Insert a page break at a position */
  insertPageBreak: (sectionId: string, paragraphIndex: number, sentenceIndex?: number) => void;
  /** Remove a page break by ID */
  removePageBreak: (sectionId: string, breakId: string) => void;
  /** Update config for a page segment (template, image) */
  updatePageConfig: (sectionId: string, segmentIndex: number, config: Partial<EpubPageConfig>) => void;
  /** Set the active section in the flow editor */
  setActiveSectionId: (sectionId: string | undefined) => void;
  /** Current flow editor state */
  flowEditorState: FlowEditorState | null;
  /** Sections data needed for derivation (set via initFlowState) */
  flowSections: FlowEditorSection[];

  /** Persistence state */
  isSaving: boolean;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  saveNow: () => Promise<void>;
}

export function useEpubPageLayout(bookId: string): UseEpubPageLayoutReturn {
  const [layout, setLayout] = useState<EpubBookLayout | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [flowSections, setFlowSections] = useState<FlowEditorSection[]>([]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layoutRef = useRef<EpubBookLayout | null>(null);
  const sectionsRef = useRef<FlowEditorSection[]>([]);
  const isMountedRef = useRef(true);

  // Keep refs in sync
  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  useEffect(() => {
    sectionsRef.current = flowSections;
  }, [flowSections]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Convenience: flow editor state from layout
  const flowEditorState = layout?.flowEditorState ?? null;

  // ─── Persistence ──────────────────────────────────────────

  const saveToAPI = useCallback(
    async (layoutToSave: EpubBookLayout) => {
      if (!isMountedRef.current) return;
      setIsSaving(true);
      try {
        const response = await apiFetch(`/api/books/${bookId}/epub-layout`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(layoutToSave),
        });

        if (!response.ok) {
          throw new Error(`Save failed: ${response.status}`);
        }

        if (isMountedRef.current) {
          setHasUnsavedChanges(false);
          setLastSavedAt(new Date().toISOString());
        }
      } catch (err) {
        if (isMountedRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to save');
        }
      } finally {
        if (isMountedRef.current) {
          setIsSaving(false);
        }
      }
    },
    [bookId]
  );

  const scheduleSave = useCallback(
    (updatedLayout: EpubBookLayout) => {
      setHasUnsavedChanges(true);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        saveToAPI(updatedLayout);
      }, SAVE_DEBOUNCE_MS);
    },
    [saveToAPI]
  );

  const saveNow = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (layoutRef.current) {
      await saveToAPI(layoutRef.current);
    }
  }, [saveToAPI]);

  // ─── Re-derive pages from flow state ─────────────────────

  const rederiveAndUpdate = useCallback(
    (prevLayout: EpubBookLayout, updatedFlowState: FlowEditorState): EpubBookLayout => {
      const pages = deriveEpubPages(
        updatedFlowState,
        sectionsRef.current,
        getPrioritizedSectionContent
      );

      const updated: EpubBookLayout = {
        ...prevLayout,
        pages,
        flowEditorState: updatedFlowState,
        updatedAt: new Date().toISOString(),
      };
      scheduleSave(updated);
      return updated;
    },
    [scheduleSave]
  );

  // ─── Load on mount ────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setIsLoading(true);
        const response = await apiFetch(`/api/books/${bookId}/epub-layout`);
        if (!response.ok) throw new Error(`Load failed: ${response.status}`);

        const data = await response.json();
        if (!cancelled) {
          setLayout(data.data?.epubLayout ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  // ─── Legacy Actions ─────────────────────────────────────

  const generatePages = useCallback(
    async (input: AutoSplitInput) => {
      setError(null);
      const newLayout = autoSplitSectionsToPages(input);

      // Preserve existing cover data if present
      if (layoutRef.current?.coverImageUrl) {
        newLayout.coverImageUrl = layoutRef.current.coverImageUrl;
        newLayout.coverImageStoragePath = layoutRef.current.coverImageStoragePath;
        newLayout.coverConcept = layoutRef.current.coverConcept;
      }

      setLayout(newLayout);
      await saveToAPI(newLayout);
    },
    [saveToAPI]
  );

  const updatePage = useCallback(
    (pageId: string, updates: Partial<EpubPage>) => {
      setLayout((prev) => {
        if (!prev) return prev;
        const updatedPages = prev.pages.map((page) =>
          page.id === pageId ? { ...page, ...updates } : page
        );
        const updated: EpubBookLayout = {
          ...prev,
          pages: updatedPages,
          updatedAt: new Date().toISOString(),
        };
        scheduleSave(updated);
        return updated;
      });
    },
    [scheduleSave]
  );

  const reorderPages = useCallback(
    (pageIds: string[]) => {
      setLayout((prev) => {
        if (!prev) return prev;
        const pageMap = new Map(prev.pages.map((p) => [p.id, p]));
        const reordered = pageIds
          .map((id) => pageMap.get(id))
          .filter((p): p is EpubPage => !!p)
          .map((page, index) => ({ ...page, pageNumber: index + 1 }));

        const updated: EpubBookLayout = {
          ...prev,
          pages: reordered,
          updatedAt: new Date().toISOString(),
        };
        scheduleSave(updated);
        return updated;
      });
    },
    [scheduleSave]
  );

  const deletePage = useCallback(
    (pageId: string) => {
      setLayout((prev) => {
        if (!prev) return prev;
        const filtered = prev.pages
          .filter((p) => p.id !== pageId)
          .map((page, index) => ({ ...page, pageNumber: index + 1 }));

        const updated: EpubBookLayout = {
          ...prev,
          pages: filtered,
          updatedAt: new Date().toISOString(),
        };
        scheduleSave(updated);
        return updated;
      });
    },
    [scheduleSave]
  );

  const addPageAfter = useCallback(
    (afterPageId: string, template: EpubPageTemplate) => {
      setLayout((prev) => {
        if (!prev) return prev;

        const afterIndex = prev.pages.findIndex((p) => p.id === afterPageId);
        if (afterIndex === -1) return prev;

        const afterPage = prev.pages[afterIndex];
        const newPage: EpubPage = {
          id: `new-${Date.now()}`,
          pageNumber: 0,
          template,
          text: '',
          sectionId: afterPage.sectionId,
        };

        const newPages = [...prev.pages];
        newPages.splice(afterIndex + 1, 0, newPage);

        const renumbered = newPages.map((page, index) => ({
          ...page,
          pageNumber: index + 1,
        }));

        const updated: EpubBookLayout = {
          ...prev,
          pages: renumbered,
          updatedAt: new Date().toISOString(),
        };
        scheduleSave(updated);
        return updated;
      });
    },
    [scheduleSave]
  );

  const updateCover = useCallback(
    (coverData: Partial<Pick<EpubBookLayout, 'coverImageUrl' | 'coverImageStoragePath' | 'coverImageProvider' | 'coverConcept'>>) => {
      setLayout((prev) => {
        if (!prev) {
          const newLayout: EpubBookLayout = {
            pages: [],
            ...coverData,
            updatedAt: new Date().toISOString(),
            autoSplitVersion: 0,
          };
          scheduleSave(newLayout);
          return newLayout;
        }
        const updated: EpubBookLayout = {
          ...prev,
          ...coverData,
          updatedAt: new Date().toISOString(),
        };
        scheduleSave(updated);
        return updated;
      });
    },
    [scheduleSave]
  );

  // ─── Flow Editor Actions ────────────────────────────────

  const initFlowState = useCallback(
    async (input: SmartSplitInput) => {
      setError(null);
      setFlowSections(input.sections);

      const flowState = smartAutoSplit(input);
      const pages = deriveEpubPages(
        flowState,
        input.sections,
        getPrioritizedSectionContent
      );

      const newLayout: EpubBookLayout = {
        pages,
        flowEditorState: flowState,
        updatedAt: new Date().toISOString(),
        autoSplitVersion: 2,
      };

      // Preserve existing cover data
      if (layoutRef.current?.coverImageUrl) {
        newLayout.coverImageUrl = layoutRef.current.coverImageUrl;
        newLayout.coverImageStoragePath = layoutRef.current.coverImageStoragePath;
        newLayout.coverConcept = layoutRef.current.coverConcept;
      }

      setLayout(newLayout);
      await saveToAPI(newLayout);
    },
    [saveToAPI]
  );

  const insertPageBreak = useCallback(
    (sectionId: string, paragraphIndex: number, sentenceIndex?: number) => {
      setLayout((prev) => {
        if (!prev?.flowEditorState) return prev;

        const sectionState = prev.flowEditorState.sections[sectionId];
        if (!sectionState) return prev;

        const newBreak = {
          id: `break-${sectionId}-${Date.now()}`,
          paragraphIndex,
          sentenceIndex,
        };

        // Insert and re-sort
        const newBreaks = [...sectionState.pageBreaks, newBreak].sort((a, b) => {
          if (a.paragraphIndex !== b.paragraphIndex) {
            return a.paragraphIndex - b.paragraphIndex;
          }
          return (a.sentenceIndex ?? Infinity) - (b.sentenceIndex ?? Infinity);
        });

        // Find the index of the new break to split pageConfigs
        const newBreakIdx = newBreaks.findIndex((b) => b.id === newBreak.id);
        const affectedSegment = newBreakIdx; // Segment that gets split

        // Rebuild pageConfigs: the new break splits one segment into two
        const newConfigs: Record<number, EpubPageConfig> = {};
        for (const [key, cfg] of Object.entries(sectionState.pageConfigs)) {
          const idx = Number(key);
          if (idx < affectedSegment) {
            newConfigs[idx] = cfg;
          } else if (idx === affectedSegment) {
            // Keep original config for the first part
            newConfigs[idx] = cfg;
            // New segment gets text-only default
            newConfigs[idx + 1] = { template: 'text-only' };
          } else {
            // Shift subsequent segments by 1
            newConfigs[idx + 1] = cfg;
          }
        }

        const updatedFlowState: FlowEditorState = {
          ...prev.flowEditorState,
          sections: {
            ...prev.flowEditorState.sections,
            [sectionId]: {
              ...sectionState,
              pageBreaks: newBreaks,
              pageConfigs: newConfigs,
            },
          },
        };

        return rederiveAndUpdate(prev, updatedFlowState);
      });
    },
    [rederiveAndUpdate]
  );

  const removePageBreak = useCallback(
    (sectionId: string, breakId: string) => {
      setLayout((prev) => {
        if (!prev?.flowEditorState) return prev;

        const sectionState = prev.flowEditorState.sections[sectionId];
        if (!sectionState) return prev;

        const breakIdx = sectionState.pageBreaks.findIndex((b) => b.id === breakId);
        if (breakIdx === -1) return prev;

        const newBreaks = sectionState.pageBreaks.filter((b) => b.id !== breakId);

        // Merge pageConfigs: the two segments around the removed break become one
        const removedSegment = breakIdx; // segment before the break
        const mergedSegment = breakIdx + 1; // segment after the break (gets absorbed)

        const newConfigs: Record<number, EpubPageConfig> = {};
        for (const [key, cfg] of Object.entries(sectionState.pageConfigs)) {
          const idx = Number(key);
          if (idx < mergedSegment) {
            newConfigs[idx] = cfg;
          } else if (idx === mergedSegment) {
            // This segment is absorbed — keep its image if the previous has none
            const prevCfg = newConfigs[removedSegment];
            if (prevCfg && !prevCfg.momentId && cfg.momentId) {
              newConfigs[removedSegment] = cfg;
            }
            // Skip this index (absorbed)
          } else {
            // Shift subsequent segments down by 1
            newConfigs[idx - 1] = cfg;
          }
        }

        const updatedFlowState: FlowEditorState = {
          ...prev.flowEditorState,
          sections: {
            ...prev.flowEditorState.sections,
            [sectionId]: {
              ...sectionState,
              pageBreaks: newBreaks,
              pageConfigs: newConfigs,
            },
          },
        };

        return rederiveAndUpdate(prev, updatedFlowState);
      });
    },
    [rederiveAndUpdate]
  );

  const updatePageConfig = useCallback(
    (sectionId: string, segmentIndex: number, config: Partial<EpubPageConfig>) => {
      setLayout((prev) => {
        if (!prev?.flowEditorState) return prev;

        const sectionState = prev.flowEditorState.sections[sectionId];
        if (!sectionState) return prev;

        const existingConfig = sectionState.pageConfigs[segmentIndex] ?? { template: 'text-only' as const };

        // Auto-switch template when image is added/removed
        let newTemplate = config.template ?? existingConfig.template;
        if (config.momentId && newTemplate === 'text-only') {
          newTemplate = 'image-top';
        }
        if (config.momentId === undefined && config.imageUrl === undefined &&
            'momentId' in config && existingConfig.momentId) {
          // Image removed — switch to text-only
          newTemplate = 'text-only';
        }

        const updatedFlowState: FlowEditorState = {
          ...prev.flowEditorState,
          sections: {
            ...prev.flowEditorState.sections,
            [sectionId]: {
              ...sectionState,
              pageConfigs: {
                ...sectionState.pageConfigs,
                [segmentIndex]: {
                  ...existingConfig,
                  ...config,
                  template: newTemplate,
                },
              },
            },
          },
        };

        return rederiveAndUpdate(prev, updatedFlowState);
      });
    },
    [rederiveAndUpdate]
  );

  const setActiveSectionId = useCallback(
    (sectionId: string | undefined) => {
      setLayout((prev) => {
        if (!prev?.flowEditorState) return prev;
        const updated: EpubBookLayout = {
          ...prev,
          flowEditorState: {
            ...prev.flowEditorState,
            activeSectionId: sectionId,
          },
          updatedAt: new Date().toISOString(),
        };
        // Don't schedule save for just active section change
        return updated;
      });
    },
    []
  );

  return {
    layout,
    isLoading,
    error,
    generatePages,
    updatePage,
    reorderPages,
    deletePage,
    addPageAfter,
    updateCover,
    // Flow editor
    initFlowState,
    insertPageBreak,
    removePageBreak,
    updatePageConfig,
    setActiveSectionId,
    flowEditorState,
    flowSections,
    // Persistence
    isSaving,
    hasUnsavedChanges,
    lastSavedAt,
    saveNow,
  };
}
