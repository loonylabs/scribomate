// src/lib/hooks/usePromptOverrides.ts
/**
 * usePromptOverrides Hook
 *
 * Provides access to prompt overrides passed from Whiteboard to BookCreator.
 * In Next.js, overrides can be passed via:
 * - URL search params (encoded JSON)
 * - Session storage
 *
 * @see Story 6.1: Prompt Override System in BookCreator
 */

import { useMemo, useCallback, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { logger } from '@/lib/logging';

/**
 * Extracted prompts from Whiteboard
 */
export interface ExtractedPrompts {
  genrePrompt?: string;
  worldLorePrompt?: string;
  settingPrompt?: string;
  audiencePrompt?: string;
  plotPrompt?: string;
  narrativePrompt?: string;
  stylePrompt?: string;
  characterPrompts?: string[];
  sectionPrompt?: string;
  suggestedTitle?: string;
}

/**
 * Mapping from step names to ExtractedPrompts keys
 */
const STEP_TO_PROMPT_KEY_MAP: Record<string, keyof ExtractedPrompts> = {
  genre: 'genrePrompt',
  worldLore: 'worldLorePrompt',
  setting: 'settingPrompt',
  audience: 'audiencePrompt',
  plot: 'plotPrompt',
  narrative: 'narrativePrompt',
  style: 'stylePrompt',
  character: 'characterPrompts',
  section: 'sectionPrompt',
};

const BASE_STORAGE_KEY = 'scribomate.promptOverrides';

/**
 * Hook return type
 */
export interface UsePromptOverridesResult {
  /** All prompt overrides from navigation params */
  promptOverrides: ExtractedPrompts | undefined;

  /** Get override for a specific wizard step */
  getOverrideForStep: (stepName: string) => string | string[] | undefined;

  /** Check if a step has an override available */
  hasOverride: (stepName: string) => boolean;

  /** Get suggested title if available */
  getSuggestedTitle: () => string | undefined;

  /** Set prompt overrides (e.g., from Whiteboard) */
  setPromptOverrides: (overrides: ExtractedPrompts) => void;

  /** Clear all overrides */
  clearOverrides: () => void;
}

/**
 * usePromptOverrides Hook
 *
 * Provides access to prompt overrides passed via navigation from Whiteboard.
 *
 * @param bookId Optional book ID to scope the storage key. If provided, overrides are isolated per book.
 *
 * Usage:
 * ```typescript
 * const { hasOverride, getOverrideForStep, setPromptOverrides } = usePromptOverrides(bookId);
 * ```
 */
export function usePromptOverrides(bookId?: string): UsePromptOverridesResult {
  const searchParams = useSearchParams();
  const [storedOverrides, setStoredOverrides] = useState<ExtractedPrompts | undefined>(undefined);

  // Determine storage key based on bookId
  const storageKey = useMemo(() => {
    return bookId ? `${BASE_STORAGE_KEY}.${bookId}` : BASE_STORAGE_KEY;
  }, [bookId]);

  // Load from session storage on mount or when key changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const sessionOverrides = sessionStorage.getItem(storageKey);
        
        // Debug log
        logger.debug('Loading prompt overrides', { context: 'usePromptOverrides', metadata: { storageKey, hasData: !!sessionOverrides, bookId } });

        if (sessionOverrides) {
          const parsed = JSON.parse(sessionOverrides);
          setStoredOverrides(parsed);
        } else {
          setStoredOverrides(undefined);
        }
      } catch (error) {
        logger.warn('Failed to parse session overrides', { context: 'usePromptOverrides', error: String(error) });
      }
    }
  }, [storageKey, bookId]);

  // Get overrides from URL params or session storage
  const promptOverrides = useMemo((): ExtractedPrompts | undefined => {
    // Try URL params first
    const urlOverrides = searchParams.get('overrides');
    if (urlOverrides) {
      try {
        return JSON.parse(decodeURIComponent(urlOverrides));
      } catch {
        logger.warn('Failed to parse URL overrides', { context: 'usePromptOverrides' });
      }
    }

    // Fall back to session storage
    return storedOverrides;
  }, [searchParams, storedOverrides]);

  /**
   * Get override prompt for a specific wizard step
   */
  const getOverrideForStep = useCallback(
    (stepName: string): string | string[] | undefined => {
      if (!promptOverrides) return undefined;

      const key = STEP_TO_PROMPT_KEY_MAP[stepName];
      if (!key) return undefined;

      const value = promptOverrides[key];

      // Return undefined if value is empty string or empty array
      if (typeof value === 'string' && value.trim() === '') return undefined;
      if (Array.isArray(value) && value.length === 0) return undefined;

      return value;
    },
    [promptOverrides]
  );

  /**
   * Check if a wizard step has an override available
   */
  const hasOverride = useCallback(
    (stepName: string): boolean => {
      const override = getOverrideForStep(stepName);
      return override !== undefined;
    },
    [getOverrideForStep]
  );

  /**
   * Get suggested title from prompt overrides
   */
  const getSuggestedTitle = useCallback((): string | undefined => {
    if (!promptOverrides?.suggestedTitle) return undefined;
    if (promptOverrides.suggestedTitle.trim() === '') return undefined;
    return promptOverrides.suggestedTitle;
  }, [promptOverrides]);

  /**
   * Set prompt overrides (stores in session storage)
   */
  const setPromptOverrides = useCallback((overrides: ExtractedPrompts) => {
    logger.debug('Setting prompt overrides', { context: 'usePromptOverrides', metadata: { storageKey } });
    // Store in session storage for cross-page access
    if (typeof window !== 'undefined') {
      try {
        const json = JSON.stringify(overrides);
        sessionStorage.setItem(storageKey, json);
        setStoredOverrides(overrides);
      } catch (error) {
        logger.warn('Failed to save to session storage', { context: 'usePromptOverrides', error: String(error) });
      }
    }
  }, [storageKey]);

  /**
   * Clear all overrides
   */
  const clearOverrides = useCallback(() => {
    // Clear session storage
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(storageKey);
        setStoredOverrides(undefined);
      } catch (error) {
        logger.warn('Failed to clear session storage', { context: 'usePromptOverrides', error: String(error) });
      }
    }
  }, [storageKey]);

  return {
    promptOverrides,
    getOverrideForStep,
    hasOverride,
    getSuggestedTitle,
    setPromptOverrides,
    clearOverrides,
  };
}

export default usePromptOverrides;