/**
 * useTimelinePersistence Hook
 *
 * Handles auto-save and loading of Timeline Editor data.
 * Integrates with MomentLayout persistence through ExportStudioContext.
 *
 * Features:
 * - Debounced auto-save (1 second) on clip/transition/audio changes
 * - Initial load from existing MomentLayout data
 * - Migration from old format to new timeline format
 *
 * @since Timeline Video Editor Feature v1.0 (Story 5)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimelineLayoutData } from '@/shared/types/tti.animation.types';
import type { TimelineClip, ClipTransition, AudioSegment } from '../TimelineEditor.types';
import { isImageClip, isVideoClip } from '../TimelineEditor.types';
import { createTimelineLayoutData, TIMELINE_SCHEMA_VERSION } from '../utils/migration';

/** Save delay in milliseconds */
const SAVE_DEBOUNCE_MS = 1000;

export interface UseTimelinePersistenceProps {
  /** Book ID for identifying the data */
  bookId: string;
  /** Current clips state */
  clips: TimelineClip[];
  /** Current transitions state */
  transitions: ClipTransition[];
  /** Current audio edits (sectionId -> { segments, audioUrl, audioDuration }) */
  audioEdits: Record<string, { segments: AudioSegment[]; audioUrl: string; audioDuration: number }>;
  /** Callback to save timeline data to MomentLayout */
  onSave: (data: TimelineLayoutData) => Promise<void>;
  /** Callback to load timeline data (returns null if not found or migration needed) */
  onLoad: () => Promise<TimelineLayoutData | null>;
  /** Optional: Called when save completes */
  onSaveComplete?: () => void;
  /** Optional: Called when save fails */
  onSaveError?: (error: Error) => void;
}

export interface UseTimelinePersistenceReturn {
  /** Whether initial data has been loaded */
  isInitialized: boolean;
  /** Whether a save is currently in progress */
  isSaving: boolean;
  /** Whether there are unsaved changes */
  hasUnsavedChanges: boolean;
  /** Last save timestamp */
  lastSavedAt: Date | null;
  /** Force an immediate save (flush debounce) */
  saveNow: () => void;
}

export function useTimelinePersistence({
  bookId,
  clips,
  transitions,
  audioEdits,
  onSave,
  onLoad,
  onSaveComplete,
  onSaveError,
}: UseTimelinePersistenceProps): UseTimelinePersistenceReturn {
  const [isInitialized, setIsInitialized] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

  // Track last saved hash to avoid duplicate saves
  const lastSavedHashRef = useRef<string>('');
  // Track if this is the first load (skip save on initial data population)
  const isFirstLoad = useRef(true);
  // Debounce timer ref
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Creates a hash of the current state for change detection.
   * Handles both image and video clips via discriminated union.
   */
  const createStateHash = useCallback((): string => {
    const state = {
      clips: clips.map((c) => {
        const baseClipData = {
          id: c.id,
          type: c.type,
          startTime: c.startTime,
          endTime: c.endTime,
        };

        if (isImageClip(c)) {
          return {
            ...baseClipData,
            animation: c.animation,
            linkedToClipId: c.linkedToClipId,
          };
        }

        if (isVideoClip(c)) {
          return {
            ...baseClipData,
            videoSettings: c.videoSettings,
          };
        }

        return baseClipData;
      }),
      transitions: transitions.map((t) => ({
        fromClipId: t.fromClipId,
        toClipId: t.toClipId,
        type: t.type,
        duration: t.duration,
      })),
      audioEdits: Object.entries(audioEdits).map(([sectionId, data]) => ({
        sectionId,
        segments: data.segments.map((s) => ({
          id: s.id,
          timelineStart: s.timelineStart,
          timelineEnd: s.timelineEnd,
          playbackRate: s.playbackRate,
          volume: s.volume,
        })),
      })),
    };
    return JSON.stringify(state);
  }, [clips, transitions, audioEdits]);

  /**
   * Performs the actual save operation.
   */
  const performSave = useCallback(async () => {
    const currentHash = createStateHash();

    // Skip if nothing changed
    if (currentHash === lastSavedHashRef.current) {
      setHasUnsavedChanges(false);
      return;
    }

    setIsSaving(true);

    try {
      const timelineData = createTimelineLayoutData({
        clips,
        audioEdits,
        transitions,
      });

      await onSave(timelineData);

      lastSavedHashRef.current = currentHash;
      setLastSavedAt(new Date());
      setHasUnsavedChanges(false);
      onSaveComplete?.();
    } catch (error) {
      console.error('[useTimelinePersistence] Save failed:', error);
      onSaveError?.(error instanceof Error ? error : new Error('Save failed'));
    } finally {
      setIsSaving(false);
    }
  }, [clips, transitions, audioEdits, onSave, onSaveComplete, onSaveError, createStateHash]);

  /**
   * Debounced save - schedules a save after SAVE_DEBOUNCE_MS.
   */
  const debouncedSave = useCallback(() => {
    // Clear existing timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    // Schedule new save
    debounceTimerRef.current = setTimeout(() => {
      performSave();
      debounceTimerRef.current = null;
    }, SAVE_DEBOUNCE_MS);
  }, [performSave]);

  /**
   * Force immediate save (flush debounce).
   */
  const saveNow = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    performSave();
  }, [performSave]);

  /**
   * Cleanup on unmount.
   */
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  /**
   * Initial data load on mount.
   */
  useEffect(() => {
    const loadData = async () => {
      try {
        const data = await onLoad();

        if (data && data.version >= TIMELINE_SCHEMA_VERSION) {
          // Data loaded successfully, store the initial hash
          // (The parent component should use this data to initialize clips/transitions/audioEdits)
          lastSavedHashRef.current = createStateHash();
        }
      } catch (error) {
        console.error('[useTimelinePersistence] Load failed:', error);
      } finally {
        setIsInitialized(true);
        isFirstLoad.current = false;
      }
    };

    loadData();
  }, [bookId]); // Only reload when bookId changes

  /**
   * Trigger auto-save when state changes (after initialization).
   */
  useEffect(() => {
    // Skip during initial load and before initialization
    if (!isInitialized || isFirstLoad.current) {
      return;
    }

    const currentHash = createStateHash();
    if (currentHash !== lastSavedHashRef.current) {
      setHasUnsavedChanges(true);
      debouncedSave();
    }
  }, [clips, transitions, audioEdits, isInitialized, createStateHash, debouncedSave]);

  return {
    isInitialized,
    isSaving,
    hasUnsavedChanges,
    lastSavedAt,
    saveNow,
  };
}
