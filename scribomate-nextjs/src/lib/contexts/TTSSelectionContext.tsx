'use client';

/**
 * TTSSelectionContext
 * Global context for TTS voice selection in audio export features
 *
 * Features:
 * - Loads TTS models from API (filtered by modelType='tts')
 * - Stores selected voice in localStorage
 * - Provides voice info with adjectives and gender
 * - Uses native Google Cloud TTS (EU endpoint)
 *
 * Voice ID Format:
 * - Google TTS: {lang}-{region}-{type}-{variant} (e.g., 'de-DE-Neural2-G')
 * - Language is extracted from voice ID (first two parts)
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  ReactNode,
} from 'react';
import {
  ModelInfo,
  TTSCapabilities,
  TTSVoice,
} from '@/shared/types/model-config.types';
import { useModelSelection } from './ModelSelectionContext';
import { logger } from '@/lib/logging';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import {
  DEFAULT_SINGLE_TTS_MODEL,
  DEFAULT_SINGLE_TTS_VOICE,
  canonicalTtsModel,
} from '@/lib/voice/constants';

// =============================================================================
// Types
// =============================================================================

export interface TTSSelection {
  modelName: string;
  voiceId: string;
}

/** Per-locale voice selections stored in localStorage */
interface PersistedTTSData extends TTSSelection {
  localeSelections?: Record<string, TTSSelection>;
}

interface TTSSelectionContextType {
  // Loading state
  isLoading: boolean;
  error: string | null;

  // Available TTS models and voices
  ttsModels: ModelInfo[];
  getVoicesForModel: (modelName: string) => TTSVoice[];

  // Current selection (global / native language)
  selectedModel: string;
  selectedVoice: string;  // Full Google voice ID (e.g., 'de-DE-Neural2-G')
  getSelectedVoiceInfo: () => TTSVoice | null;

  // Selection methods (global / native language)
  setSelectedVoice: (voiceId: string) => void;
  setSelectedModel: (modelName: string) => void;

  // Per-locale voice selection (for translations)
  localeSelections: Record<string, TTSSelection>;
  getVoiceForLocale: (locale: string) => TTSSelection | null;
  setVoiceForLocale: (locale: string, modelName: string, voiceId: string) => void;

  // Convenience methods
  getLanguageFromVoice: () => 'de' | 'en';  // Extract language from voice ID

  // Cost estimation. By default uses the currently selected single-voice model
  // + the MP3 storage multiplier. The multi-voice dialog path overrides both
  // (`model: DIALOG_TTS_MODEL`, `applyStorageMultiplier: false`) so the estimate
  // matches the dialog route's actual deduction (calculateTTSCost, no multiplier).
  estimateCredits: (
    characters: number,
    opts?: { model?: string; applyStorageMultiplier?: boolean },
  ) => number | null;
}

const TTSSelectionContext = createContext<TTSSelectionContextType | undefined>(
  undefined
);

// =============================================================================
// Constants
// =============================================================================

const STORAGE_KEY = 'scribomate_tts_selection';
const DEFAULT_MODEL = DEFAULT_SINGLE_TTS_MODEL;
const DEFAULT_VOICE = DEFAULT_SINGLE_TTS_VOICE;

/**
 * Legacy model identifiers from before the Gemini 3.1 TTS migration.
 * Stored in user localStorage but no longer carry voices in `cfg_models`,
 * so leaving them active forces `getSelectedVoiceInfo()` to return null and
 * the UI falls back to a hardcoded placeholder. Reset on load.
 */
const LEGACY_MODEL_IDS = new Set<string>(['google/tts-neural2']);

// =============================================================================
// Provider
// =============================================================================

export function TTSSelectionProvider({ children }: { children: ReactNode }) {
  // Derive TTS models from ModelSelectionContext instead of fetching /api/models
  // independently — both contexts query the same endpoint with the same auth,
  // and TTS only needs a filter on top. Eliminates the redundant 2× fetch on
  // every page mount (~18 KB encoded / 35 KB decoded saved per refresh).
  const { availableModels, isLoadingModels, modelsError } = useModelSelection();

  const ttsModels = useMemo<ModelInfo[]>(() => {
    return availableModels
      .filter(m => m.modelType === 'tts' && m.active && !m.display?.dialogOnly)
      .sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
  }, [availableModels]);

  const isLoading = isLoadingModels;
  const error = modelsError;

  const [selectedModel, setSelectedModelState] = useState<string>(DEFAULT_MODEL);
  const [selectedVoice, setSelectedVoiceState] = useState<string>(DEFAULT_VOICE);
  const [localeSelections, setLocaleSelections] = useState<Record<string, TTSSelection>>({});

  // ---------------------------------------------------------------------------
  // Load selection from localStorage (with per-locale migration)
  //
  // Legacy values from before the Gemini 3.1 TTS rollout (e.g. `google/tts-neural2`)
  // are dropped on read so the in-memory state starts on the current default.
  // The persist helpers (setSelectedModel/setSelectedVoice/setVoiceForLocale)
  // overwrite localStorage on the first user interaction; until then the legacy
  // entry stays on disk but is ignored.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const data: PersistedTTSData = JSON.parse(stored);
        if (data.modelName && !LEGACY_MODEL_IDS.has(data.modelName)) {
          // A retired Gemini model (3.1) is carried over to the current one —
          // the voices are the same, so the user keeps their saved voice.
          setSelectedModelState(canonicalTtsModel(data.modelName));
          if (data.voiceId) {
            setSelectedVoiceState(data.voiceId);
          }
        }
        // Load per-locale selections (or empty object for legacy data),
        // dropping entries pinned to legacy models.
        if (data.localeSelections && typeof data.localeSelections === 'object') {
          const filtered = Object.fromEntries(
            Object.entries(data.localeSelections)
              .filter(([, sel]) => !LEGACY_MODEL_IDS.has(sel.modelName))
              .map(([locale, sel]) => [locale, { ...sel, modelName: canonicalTtsModel(sel.modelName) }])
          );
          setLocaleSelections(filtered);
        }
      }
    } catch (err) {
      logger.warn('Failed to load from localStorage', { context: 'TTSSelectionContext', error: String(err) });
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Persist selection to localStorage (includes per-locale selections)
  // ---------------------------------------------------------------------------
  const persistSelection = useCallback(
    (modelName: string, voiceId: string, currentLocaleSelections?: Record<string, TTSSelection>) => {
      try {
        const data: PersistedTTSData = {
          modelName,
          voiceId,
          localeSelections: currentLocaleSelections,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (err) {
        logger.warn('Failed to save to localStorage', { context: 'TTSSelectionContext', error: String(err) });
      }
    },
    []
  );

  // ---------------------------------------------------------------------------
  // Get voices for a specific model
  // ---------------------------------------------------------------------------
  const getVoicesForModel = useCallback(
    (modelName: string): TTSVoice[] => {
      const model = ttsModels.find((m) => m.modelName === modelName);
      if (!model) return [];

      const capabilities = model.capabilities as TTSCapabilities;
      return capabilities?.voices || [];
    },
    [ttsModels]
  );

  // ---------------------------------------------------------------------------
  // Get selected voice info
  // ---------------------------------------------------------------------------
  const getSelectedVoiceInfo = useCallback((): TTSVoice | null => {
    const voices = getVoicesForModel(selectedModel);
    return voices.find((v) => v.id === selectedVoice) || null;
  }, [getVoicesForModel, selectedModel, selectedVoice]);

  // ---------------------------------------------------------------------------
  // Set selected voice (global / native)
  // ---------------------------------------------------------------------------
  const setSelectedVoice = useCallback(
    (voiceId: string) => {
      setSelectedVoiceState(voiceId);
      persistSelection(selectedModel, voiceId, localeSelections);
    },
    [selectedModel, localeSelections, persistSelection]
  );

  // ---------------------------------------------------------------------------
  // Set selected model (global / native)
  // ---------------------------------------------------------------------------
  const setSelectedModel = useCallback(
    (modelName: string) => {
      setSelectedModelState(modelName);

      // Reset to default voice for new model
      const model = ttsModels.find((m) => m.modelName === modelName);
      const capabilities = model?.capabilities as TTSCapabilities | undefined;
      const defaultVoice = capabilities?.defaultVoice || DEFAULT_VOICE;

      setSelectedVoiceState(defaultVoice);
      persistSelection(modelName, defaultVoice, localeSelections);
    },
    [ttsModels, localeSelections, persistSelection]
  );

  // ---------------------------------------------------------------------------
  // Per-locale voice selection
  // ---------------------------------------------------------------------------
  const getVoiceForLocale = useCallback(
    (locale: string): TTSSelection | null => {
      return localeSelections[locale] ?? null;
    },
    [localeSelections]
  );

  const setVoiceForLocale = useCallback(
    (locale: string, modelName: string, voiceId: string) => {
      setLocaleSelections((prev) => {
        const updated = { ...prev, [locale]: { modelName, voiceId } };
        persistSelection(selectedModel, selectedVoice, updated);
        return updated;
      });
    },
    [selectedModel, selectedVoice, persistSelection]
  );

  // ---------------------------------------------------------------------------
  // Extract language from voice ID
  // Google format: {lang}-{region}-{type}-{variant} -> 'de-DE-Neural2-G' -> 'de'
  // Gemini format: gemini-{lang}-{voicetag}-{style} -> 'gemini-de-kore-fairytale' -> 'de'
  // Other formats: first 2 chars (e.g., 'de_nova' -> 'de')
  // ---------------------------------------------------------------------------
  const getLanguageFromVoice = useCallback((): 'de' | 'en' => {
    // Gemini compound IDs: gemini-{lang}-{voicetag}-{style}
    if (selectedVoice.startsWith('gemini-')) {
      const parts = selectedVoice.split('-');
      if (parts.length >= 2) {
        return parts[1] === 'en' ? 'en' : 'de';
      }
    }
    // Google/EdenAI/other: first two characters
    const langCode = selectedVoice.substring(0, 2).toLowerCase();
    return langCode === 'en' ? 'en' : 'de';
  }, [selectedVoice]);

  // ---------------------------------------------------------------------------
  // Estimate credits for TTS generation
  // Formula: characters × perCharacter × storageMultiplier × CREDITS_PER_DOLLAR
  // Returns null if pricing info not available
  // ---------------------------------------------------------------------------
  const estimateCredits = useCallback((
    characters: number,
    opts?: { model?: string; applyStorageMultiplier?: boolean },
  ): number | null => {
    const modelName = opts?.model ?? selectedModel;
    const model = ttsModels.find((m) => m.modelName === modelName);
    if (!model) return null;

    const capabilities = model.capabilities as TTSCapabilities;
    const perCharacter = capabilities?.pricing?.perCharacter;
    if (!perCharacter) return null;

    const baseCostDollars = characters * perCharacter;
    // Single-voice exports add an MP3 storage surcharge; the multi-voice dialog
    // route bills the raw character cost (no surcharge), so callers can opt out.
    const applyMultiplier = opts?.applyStorageMultiplier ?? true;
    const totalCostDollars = applyMultiplier
      ? baseCostDollars * EXPORT_CONFIG.pricing.mp3.storageMultiplier
      : baseCostDollars;
    const CREDITS_PER_DOLLAR = 100000;

    return Math.ceil(totalCostDollars * CREDITS_PER_DOLLAR);
  }, [ttsModels, selectedModel]);

  // ---------------------------------------------------------------------------
  // Context value - memoized to prevent unnecessary re-renders
  // ---------------------------------------------------------------------------
  const value = useMemo<TTSSelectionContextType>(() => ({
    isLoading,
    error,
    ttsModels,
    getVoicesForModel,
    selectedModel,
    selectedVoice,
    getSelectedVoiceInfo,
    setSelectedVoice,
    setSelectedModel,
    localeSelections,
    getVoiceForLocale,
    setVoiceForLocale,
    getLanguageFromVoice,
    estimateCredits,
  }), [
    isLoading,
    error,
    ttsModels,
    getVoicesForModel,
    selectedModel,
    selectedVoice,
    getSelectedVoiceInfo,
    setSelectedVoice,
    setSelectedModel,
    localeSelections,
    getVoiceForLocale,
    setVoiceForLocale,
    getLanguageFromVoice,
    estimateCredits,
  ]);

  return (
    <TTSSelectionContext.Provider value={value}>
      {children}
    </TTSSelectionContext.Provider>
  );
}

// =============================================================================
// Hook
// =============================================================================

export function useTTSSelection(): TTSSelectionContextType {
  const context = useContext(TTSSelectionContext);
  if (!context) {
    throw new Error('useTTSSelection must be used within TTSSelectionProvider');
  }
  return context;
}

// Re-export types for convenience
export type { TTSVoice };
