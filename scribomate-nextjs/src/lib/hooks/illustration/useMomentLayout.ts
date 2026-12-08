/**
 * useMomentLayout Hook
 *
 * Manages moment image selection and placement for exports (PDF, Video).
 * Handles loading, saving (debounced), and toggling moment selections.
 *
 * @since Moment Layout Refactoring v2.0 (renamed from usePdfMomentSettings)
 */

'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import type { MomentPlacement } from '@/shared/types/tti.moment.types';

import { apiFetch } from '@/lib/api/apiFetch';
/** Debounce delay for auto-save (ms) */
const SAVE_DEBOUNCE_MS = 1000;

interface UseMomentLayoutParams {
  bookId: string;
  /** Current illustration data (source for initial momentLayout) */
  illustrationData: IllustrationData | null;
}

export interface UseMomentLayoutReturn {
  /** Current selected moments per section */
  selectedMoments: Record<string, string[]>;
  /** Current confirmed moment placements */
  momentPlacements: Record<string, MomentPlacement>;
  /** Empty snap points per section (manually created, no image yet) */
  emptySnapPoints: Record<string, string[]>;
  /** Check if a specific moment is selected */
  isMomentSelected: (sectionId: string, momentId: string) => boolean;
  /** Toggle a moment's selection state */
  toggleMoment: (sectionId: string, momentId: string) => void;
  /** Select all moments in a section */
  selectAllInSection: (sectionId: string, momentIds: string[]) => void;
  /** Deselect all moments in a section */
  deselectAllInSection: (sectionId: string) => void;
  /** Get count of selected moments for a section */
  getSelectedCount: (sectionId: string) => number;
  /** Get total count of moments with images for a section */
  getMomentsWithImagesCount: (sectionId: string, illustrationData: IllustrationData | null) => number;
  /** Set or update a moment's placement (with optional sentence-level snap point key). Auto-selects the moment for export. */
  setMomentPlacement: (sectionId: string, momentId: string, afterParagraphIndex: number, snapPointKey?: string) => void;
  /** Clear a moment's placement */
  clearMomentPlacement: (momentId: string) => void;
  /** Get a moment's placement (if any) */
  getMomentPlacement: (momentId: string) => MomentPlacement | undefined;
  /** Add an empty snap point for a section */
  addEmptySnapPoint: (sectionId: string, snapPointKey: string) => void;
  /** Remove an empty snap point from a section */
  removeEmptySnapPoint: (sectionId: string, snapPointKey: string) => void;
  /** Is currently saving */
  isSaving: boolean;
  /** Has unsaved changes */
  hasUnsavedChanges: boolean;
  /** Last save timestamp */
  lastSavedAt: string | null;
  /** Error message */
  error: string | null;
  /** Force save now (bypasses debounce) */
  saveNow: () => Promise<void>;
}

/**
 * useMomentLayout Hook
 */
export function useMomentLayout({
  bookId,
  illustrationData,
}: UseMomentLayoutParams): UseMomentLayoutReturn {
  const { t } = useTranslation();

  // State
  const [selectedMoments, setSelectedMoments] = useState<Record<string, string[]>>({});
  const [momentPlacements, setMomentPlacements] = useState<Record<string, MomentPlacement>>({});
  const [emptySnapPoints, setEmptySnapPoints] = useState<Record<string, string[]>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  // Refs
  const isMounted = useRef(true);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingChangesRef = useRef<{
    selectedMoments: Record<string, string[]>;
    momentPlacements: Record<string, MomentPlacement>;
    emptySnapPoints: Record<string, string[]>;
  } | null>(null);
  const selectedMomentsRef = useRef(selectedMoments);
  const momentPlacementsRef = useRef(momentPlacements);
  const emptySnapPointsRef = useRef(emptySnapPoints);

  // Keep refs in sync with state
  useEffect(() => {
    selectedMomentsRef.current = selectedMoments;
  }, [selectedMoments]);

  useEffect(() => {
    momentPlacementsRef.current = momentPlacements;
  }, [momentPlacements]);

  useEffect(() => {
    emptySnapPointsRef.current = emptySnapPoints;
  }, [emptySnapPoints]);

  // Track mounted state and handle cleanup
  useEffect(() => {
    isMounted.current = true;

    const handleBeforeUnload = () => {
      if (pendingChangesRef.current && bookId) {
        try {
          apiFetch(`/api/books/${bookId}/illustration/moment-layout`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              selectedMoments: pendingChangesRef.current.selectedMoments,
              momentPlacements: pendingChangesRef.current.momentPlacements,
              emptySnapPoints: pendingChangesRef.current.emptySnapPoints,
            }),
            keepalive: true,
          });
        } catch {
          // Ignore errors during unload
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      isMounted.current = false;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [bookId]);

  // Initialize from illustrationData when it loads
  useEffect(() => {
    if (!illustrationData) return;
    if (isInitialized) return;

    // Try momentLayout first, fall back to legacy pdfSettings
    const layout = illustrationData.momentLayout || illustrationData.pdfSettings;

    if (layout) {
      setSelectedMoments(layout.selectedMoments || {});
      // Support both new momentPlacements and legacy momentPositions
      const placements = (layout as any).momentPlacements || (layout as any).momentPositions || {};
      setMomentPlacements(placements);
      setEmptySnapPoints(layout.emptySnapPoints || {});
      setLastSavedAt(layout.updatedAt || null);
      setIsInitialized(true);

      logger.debug('[useMomentLayout] Initialized from saved momentLayout', {
        context: 'useMomentLayout.init',
        metadata: {
          sectionCount: Object.keys(layout.selectedMoments || {}).length,
          placementCount: Object.keys(placements).length,
          emptySnapPointSections: Object.keys(layout.emptySnapPoints || {}).length,
        },
      });
      return;
    }

    // No layout - initialize with all moments with images selected (default)
    if (illustrationData.sections) {
      const defaultSelection: Record<string, string[]> = {};

      for (const [sectionId, sectionData] of Object.entries(illustrationData.sections)) {
        if ('moments' in sectionData && Array.isArray(sectionData.moments)) {
          const momentsWithImages = sectionData.moments
            .filter((m) => m.image?.imageUrl)
            .map((m) => m.id);

          if (momentsWithImages.length > 0) {
            defaultSelection[sectionId] = momentsWithImages;
          }
        }
      }

      if (Object.keys(defaultSelection).length > 0) {
        setSelectedMoments(defaultSelection);
        setHasUnsavedChanges(true);

        logger.debug('[useMomentLayout] Initialized with default selection (all images)', {
          context: 'useMomentLayout.init',
          metadata: {
            sectionCount: Object.keys(defaultSelection).length,
          },
        });
      }
    }

    setIsInitialized(true);
  }, [illustrationData, isInitialized]);

  /**
   * Save settings to API
   */
  const saveSettings = useCallback(
    async (settings: {
      selectedMoments: Record<string, string[]>;
      momentPlacements: Record<string, MomentPlacement>;
      emptySnapPoints: Record<string, string[]>;
    }) => {
      if (!bookId || !isMounted.current) return;

      setIsSaving(true);
      setError(null);

      try {
        logger.debug('[useMomentLayout] Saving settings', {
          context: 'useMomentLayout.saveSettings',
          metadata: {
            bookId,
            sectionCount: Object.keys(settings.selectedMoments).length,
            placementCount: Object.keys(settings.momentPlacements).length,
          },
        });

        await apiClient.put(`/api/books/${bookId}/illustration/moment-layout`, {
          selectedMoments: settings.selectedMoments,
          momentPlacements: settings.momentPlacements,
          emptySnapPoints: settings.emptySnapPoints,
        });

        if (!isMounted.current) return;

        setLastSavedAt(new Date().toISOString());
        setHasUnsavedChanges(false);
        pendingChangesRef.current = null;

        logger.info('[useMomentLayout] Settings saved', {
          context: 'useMomentLayout.saveSettings',
          metadata: { bookId },
        });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to save settings';

        logger.error('[useMomentLayout] Save failed', {
          context: 'useMomentLayout.saveSettings',
          metadata: { bookId, error: errorMessage },
        });

        if (isMounted.current) {
          setError(t('export.pdfSettings.saveFailed', 'Failed to save selection'));
        }
      } finally {
        if (isMounted.current) {
          setIsSaving(false);
        }
      }
    },
    [bookId, t]
  );

  /**
   * Schedule debounced save
   */
  const scheduleSave = useCallback(
    (settings: {
      selectedMoments: Record<string, string[]>;
      momentPlacements: Record<string, MomentPlacement>;
      emptySnapPoints: Record<string, string[]>;
    }) => {
      pendingChangesRef.current = settings;
      setHasUnsavedChanges(true);

      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }

      saveTimeoutRef.current = setTimeout(() => {
        if (pendingChangesRef.current && isMounted.current) {
          saveSettings(pendingChangesRef.current);
        }
      }, SAVE_DEBOUNCE_MS);
    },
    [saveSettings]
  );

  const isMomentSelected = useCallback(
    (sectionId: string, momentId: string): boolean => {
      const sectionMoments = selectedMoments[sectionId];
      return sectionMoments ? sectionMoments.includes(momentId) : false;
    },
    [selectedMoments]
  );

  const toggleMoment = useCallback(
    (sectionId: string, momentId: string) => {
      setSelectedMoments((prev) => {
        const sectionMoments = prev[sectionId] || [];
        const isSelected = sectionMoments.includes(momentId);

        const newSectionMoments = isSelected
          ? sectionMoments.filter((id) => id !== momentId)
          : [...sectionMoments, momentId];

        const newSettings = {
          ...prev,
          [sectionId]: newSectionMoments,
        };

        if (newSectionMoments.length === 0) {
          delete newSettings[sectionId];
        }

        scheduleSave({
          selectedMoments: newSettings,
          momentPlacements: momentPlacementsRef.current,
          emptySnapPoints: emptySnapPointsRef.current,
        });

        return newSettings;
      });
    },
    [scheduleSave]
  );

  const selectAllInSection = useCallback(
    (sectionId: string, momentIds: string[]) => {
      setSelectedMoments((prev) => {
        const newSettings = {
          ...prev,
          [sectionId]: momentIds,
        };

        scheduleSave({
          selectedMoments: newSettings,
          momentPlacements: momentPlacementsRef.current,
          emptySnapPoints: emptySnapPointsRef.current,
        });
        return newSettings;
      });
    },
    [scheduleSave]
  );

  const deselectAllInSection = useCallback(
    (sectionId: string) => {
      setSelectedMoments((prev) => {
        const newSettings = { ...prev };
        delete newSettings[sectionId];

        scheduleSave({
          selectedMoments: newSettings,
          momentPlacements: momentPlacementsRef.current,
          emptySnapPoints: emptySnapPointsRef.current,
        });
        return newSettings;
      });
    },
    [scheduleSave]
  );

  const getSelectedCount = useCallback(
    (sectionId: string): number => {
      return selectedMoments[sectionId]?.length || 0;
    },
    [selectedMoments]
  );

  const getMomentsWithImagesCount = useCallback(
    (sectionId: string, data: IllustrationData | null): number => {
      if (!data?.sections) return 0;

      const sectionData = data.sections[sectionId];
      if (!sectionData || !('moments' in sectionData)) return 0;

      return sectionData.moments.filter((m) => m.image?.imageUrl).length;
    },
    []
  );

  const setMomentPlacement = useCallback(
    (sectionId: string, momentId: string, afterParagraphIndex: number, snapPointKey?: string) => {
      // Auto-select the moment for export if not already selected
      const currentSelected = selectedMomentsRef.current;
      const sectionMoments = currentSelected[sectionId] || [];
      let newSelectedMoments = currentSelected;
      if (!sectionMoments.includes(momentId)) {
        newSelectedMoments = {
          ...currentSelected,
          [sectionId]: [...sectionMoments, momentId],
        };
        setSelectedMoments(newSelectedMoments);
        selectedMomentsRef.current = newSelectedMoments;
      }

      setMomentPlacements((prev) => {
        const placement: MomentPlacement = {
          afterParagraphIndex,
          setAt: new Date().toISOString(),
        };
        if (snapPointKey) {
          placement.snapPointKey = snapPointKey;
        }
        const newPlacements: Record<string, MomentPlacement> = {
          ...prev,
          [momentId]: placement,
        };

        scheduleSave({
          selectedMoments: newSelectedMoments,
          momentPlacements: newPlacements,
          emptySnapPoints: emptySnapPointsRef.current,
        });

        return newPlacements;
      });
    },
    [scheduleSave]
  );

  const clearMomentPlacement = useCallback(
    (momentId: string) => {
      setMomentPlacements((prev) => {
        const newPlacements = { ...prev };
        delete newPlacements[momentId];

        scheduleSave({
          selectedMoments: selectedMomentsRef.current,
          momentPlacements: newPlacements,
          emptySnapPoints: emptySnapPointsRef.current,
        });

        return newPlacements;
      });
    },
    [scheduleSave]
  );

  const getMomentPlacement = useCallback(
    (momentId: string): MomentPlacement | undefined => {
      return momentPlacements[momentId];
    },
    [momentPlacements]
  );

  const addEmptySnapPoint = useCallback(
    (sectionId: string, snapPointKey: string) => {
      setEmptySnapPoints((prev) => {
        const existing = prev[sectionId] || [];
        if (existing.includes(snapPointKey)) return prev;
        const newSnapPoints = {
          ...prev,
          [sectionId]: [...existing, snapPointKey],
        };

        scheduleSave({
          selectedMoments: selectedMomentsRef.current,
          momentPlacements: momentPlacementsRef.current,
          emptySnapPoints: newSnapPoints,
        });

        return newSnapPoints;
      });
    },
    [scheduleSave]
  );

  const removeEmptySnapPoint = useCallback(
    (sectionId: string, snapPointKey: string) => {
      setEmptySnapPoints((prev) => {
        const existing = prev[sectionId] || [];
        const filtered = existing.filter((k) => k !== snapPointKey);
        const newSnapPoints = { ...prev };
        if (filtered.length > 0) {
          newSnapPoints[sectionId] = filtered;
        } else {
          delete newSnapPoints[sectionId];
        }

        scheduleSave({
          selectedMoments: selectedMomentsRef.current,
          momentPlacements: momentPlacementsRef.current,
          emptySnapPoints: newSnapPoints,
        });

        return newSnapPoints;
      });
    },
    [scheduleSave]
  );

  const saveNow = useCallback(async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    await saveSettings({
      selectedMoments: selectedMomentsRef.current,
      momentPlacements: momentPlacementsRef.current,
      emptySnapPoints: emptySnapPointsRef.current,
    });
  }, [saveSettings]);

  return {
    selectedMoments,
    momentPlacements,
    emptySnapPoints,
    isMomentSelected,
    toggleMoment,
    selectAllInSection,
    deselectAllInSection,
    getSelectedCount,
    getMomentsWithImagesCount,
    setMomentPlacement,
    clearMomentPlacement,
    getMomentPlacement,
    addEmptySnapPoint,
    removeEmptySnapPoint,
    isSaving,
    hasUnsavedChanges,
    lastSavedAt,
    error,
    saveNow,
  };
}
