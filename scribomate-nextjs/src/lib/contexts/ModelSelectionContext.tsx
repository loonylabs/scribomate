'use client';

/**
 * ModelSelectionContext
 * Global context for AI model selection across the app
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from 'react';
import {
  type UseCase,
  type UseCaseModelConfig as UseCaseConfig,
  getDefaultTierForUseCase,
  getDefaultTemperatureForUseCase,
  getDefaultReasoningEffortForUseCase,
} from '@/shared/config/model-availability.config';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { useAuth } from './AuthContext';
import { logger } from '@/lib/logging';
import {
  ModelInfo,
  ModelTier,
  BadgeType,
  ModelProperties,
  TemperatureConfig,
  TemperaturePreset,
  TemperaturePresetsConfig,
  TEMPERATURE_PRESETS,
  getTemperaturePreset as floatToPreset,
  DEFAULT_TEMPERATURE_CONFIG,
  DEFAULT_TEMPERATURE_PRESETS_CONFIG,
  ReasoningEffort,
  REASONING_EFFORT_PRESETS,
  REASONING_EFFORT_ORDER,
  getReasoningEffortIndex,
  getReasoningEffortFromIndex,
  DEFAULT_REASONING_EFFORT,
} from '@/shared/types/model-config.types';

import { apiFetch } from '@/lib/api/apiFetch';
// Re-export types for consumers
export type { ModelInfo, ModelTier, BadgeType, ModelProperties, TemperatureConfig, TemperaturePreset, TemperaturePresetsConfig, ReasoningEffort };
export type { UseCaseConfig as UseCaseModelConfig }; // Legacy alias for backwards compatibility
export { TEMPERATURE_PRESETS, DEFAULT_TEMPERATURE_CONFIG, DEFAULT_TEMPERATURE_PRESETS_CONFIG, REASONING_EFFORT_PRESETS, REASONING_EFFORT_ORDER, getReasoningEffortIndex, getReasoningEffortFromIndex, DEFAULT_REASONING_EFFORT };

/**
 * User's per-use-case model selections, stored in localStorage as
 * `Record<useCase, SimpleTier>`. Tier-based since the 20260509 cfg_models
 * tier-and-display refactor — concrete model names live in DB and resolve
 * to `availableModels.find(tier=…)` at read time. Tier-storage stays valid
 * across model swaps (e.g. preview → GA, Flash 3 → Flash 3.2).
 */
type ModelSelections = Record<string, SimpleTier>;
type TemperatureSettings = Record<string, TemperaturePreset>; // useCase -> temperature preset
type ReasoningEffortSettings = Record<string, ReasoningEffort>; // useCase -> reasoning effort

/** Default temperature preset when nothing is configured */
const DEFAULT_TEMPERATURE_PRESET: TemperaturePreset = 'balanced';

interface ModelSelectionContextType {
  availableModels: ModelInfo[];
  isLoadingModels: boolean;
  modelsError: string | null;
  selectedModels: ModelSelections;
  useCaseConfigs: Map<string, UseCaseConfig>;
  getSelectedModel: (useCase: UseCase) => string;
  getModelInfo: (modelName: string) => ModelInfo | undefined;
  setSelectedModel: (useCase: UseCase, modelName: string) => void;
  clearSelection: (useCase: UseCase) => void;
  isModelSelected: (useCase: UseCase, modelName: string) => boolean;
  loadModelsForUseCase: (useCase: UseCase) => Promise<{ models: ModelInfo[]; config: UseCaseConfig | null }>;
  isLoadingPreferences: boolean;
  // Temperature settings (presets only - backend resolves to float)
  temperatureSettings: TemperatureSettings;
  getTemperaturePreset: (useCase: UseCase) => TemperaturePreset;
  setTemperaturePreset: (useCase: UseCase, preset: TemperaturePreset) => void;
  // Reasoning effort settings
  reasoningEffortSettings: ReasoningEffortSettings;
  getReasoningEffort: (useCase: UseCase) => ReasoningEffort;
  setReasoningEffort: (useCase: UseCase, effort: ReasoningEffort) => void;
  supportsReasoning: (modelName: string) => boolean;
}

const ModelSelectionContext = createContext<ModelSelectionContextType | undefined>(undefined);

const FALLBACK_DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const STORAGE_KEY = 'scribomate_model_selections';
const TEMPERATURE_STORAGE_KEY = 'scribomate_temperature_settings';
const REASONING_EFFORT_STORAGE_KEY = 'scribomate_reasoning_effort_settings';

export function ModelSelectionProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, role, accountStatus, isLoading: isAuthLoading } = useAuth();
  const [availableModels, setAvailableModels] = useState<ModelInfo[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [selectedModels, setSelectedModels] = useState<ModelSelections>({});
  const [useCaseConfigs, setUseCaseConfigs] = useState<Map<string, UseCaseConfig>>(new Map());
  const [isLoadingPreferences, setIsLoadingPreferences] = useState(false);
  const [temperatureSettings, setTemperatureSettings] = useState<TemperatureSettings>({});
  const [reasoningEffortSettings, setReasoningEffortSettings] = useState<ReasoningEffortSettings>({});

  // Load models from backend on mount and when role changes
  // Role affects which models are visible (admin-only models)
  // Dedup: wait for auth to settle, then fire once. Without the isAuthLoading
  // guard the effect fires twice on cold load (auth bootstrap transitions role
  // and accountStatus from undefined → resolved values, each transition kicks
  // a fetch). The fetched-key + inflight refs guard against any remaining
  // double-fires (e.g. role change at runtime).
  const fetchedKeyRef = useRef<string | null>(null);
  const inflightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    // Wait for auth bootstrap to complete — prevents fetching with transient
    // (true, undefined, undefined) tuple that flips to (true, 'user', 'active').
    if (isAuthLoading) return;

    // Skip loading if not authenticated or pending user (proxy blocks with 403)
    if (!isAuthenticated || (accountStatus === 'pending' && role === 'user')) {
      setIsLoadingModels(false);
      return;
    }

    const key = `${isAuthenticated}|${role}|${accountStatus}`;
    if (fetchedKeyRef.current === key) return;
    if (inflightRef.current) return;

    const loadModels = async () => {
      try {
        setIsLoadingModels(true);
        setModelsError(null);

        // Use internal Next.js API route
        const response = await apiFetch('/api/models');

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        if (!data.success || !Array.isArray(data.data)) {
          throw new Error('Invalid response format');
        }

        setAvailableModels(data.data);
        fetchedKeyRef.current = key;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.error('Failed to load models', { context: 'ModelSelectionContext', error: errorMessage });
        setModelsError(errorMessage);
        setAvailableModels([]);
      } finally {
        setIsLoadingModels(false);
        inflightRef.current = null;
      }
    };

    inflightRef.current = loadModels();
  }, [isAuthLoading, isAuthenticated, role, accountStatus]);

  // Load selections from localStorage. Two formats supported:
  //   - new: { useCase: SimpleTier }
  //   - legacy: { useCase: modelName: string } — pre 20260509 tier refactor
  //
  // Legacy values are migrated lazily once `availableModels` arrives: each
  // legacy modelName is mapped to the tier it carried in cfg_models. Models
  // that have been deactivated and lost their tier (lifecycle pattern) drop
  // out — `getSelectedModel` then falls back to the use-case tier default.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        setSelectedModels(JSON.parse(stored));
      }
    } catch (error) {
      logger.warn('Failed to load from localStorage', { context: 'ModelSelectionContext', error: String(error) });
    }
  }, []);

  // Lazy migration: legacy modelName entries → SimpleTier entries.
  // Runs once `availableModels` are loaded so we can look up `model.tier`.
  // Idempotent (only fires when an actual tier-string entry was found).
  const migratedRef = useRef(false);
  useEffect(() => {
    if (migratedRef.current) return;
    if (availableModels.length === 0) return;
    if (Object.keys(selectedModels).length === 0) {
      migratedRef.current = true;
      return;
    }

    const VALID_TIERS: SimpleTier[] = ['superBudget', 'allround', 'premium'];
    let needsMigration = false;
    const migrated: ModelSelections = {};

    for (const [useCase, value] of Object.entries(selectedModels)) {
      if (typeof value === 'string' && VALID_TIERS.includes(value as SimpleTier)) {
        // Already a tier — keep as-is.
        migrated[useCase] = value as SimpleTier;
        continue;
      }
      if (typeof value === 'string') {
        // Legacy modelName — derive tier in two passes:
        //   1. direct lookup in availableModels (still active → tier).
        //   2. family-match: the stored model is deactivated (tier=NULL by
        //      lifecycle pattern), but a successor model in the same
        //      `display.modelFamily` carries the inherited tier. Example:
        //      stored=gemini-3.1-flash-lite-preview → family=
        //      'gemini-3.1-flash-lite' → matches GA `gemini-3.1-flash-lite`
        //      with tier=superBudget. Preserves the user's choice across
        //      preview→GA swaps.
        const direct = availableModels.find((am) => am.modelName === value);
        const directTier = direct?.tier as SimpleTier | undefined;
        if (directTier && VALID_TIERS.includes(directTier)) {
          migrated[useCase] = directTier;
          needsMigration = true;
          continue;
        }

        // Family heuristic: strip `-preview` suffix and try to match a
        // remaining family — works because both preview and GA rows share
        // the same `display.modelFamily`. Falls back to a substring scan
        // if the strip-and-equal compare misses (e.g. dated suffixes).
        const stripped = value.replace(/-preview$|-\d{3,}$/, '');
        const familyMatch = availableModels.find((am) => {
          const family = am.display?.modelFamily;
          if (!family) return false;
          return family === stripped || family === value || stripped.startsWith(family);
        });
        const familyTier = familyMatch?.tier as SimpleTier | undefined;
        if (familyTier && VALID_TIERS.includes(familyTier)) {
          migrated[useCase] = familyTier;
          needsMigration = true;
          logger.info('Migrated legacy model selection via family match', {
            context: 'ModelSelectionContext',
            metadata: { useCase, legacyModel: value, family: familyMatch?.display?.modelFamily, tier: familyTier },
          });
          continue;
        }
        // Truly stale entry (no successor in any active family) → drop.
        // getSelectedModel will fall back to the use-case's default tier.
        needsMigration = true;
      }
    }

    if (needsMigration) {
      setSelectedModels(migrated);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        logger.info('Migrated model selections from modelName → SimpleTier', {
          context: 'ModelSelectionContext',
          metadata: { entries: Object.keys(migrated).length },
        });
      } catch (error) {
        logger.warn('Failed to persist migrated model selections', {
          context: 'ModelSelectionContext',
          error: String(error),
        });
      }
    }
    migratedRef.current = true;
  }, [availableModels, selectedModels]);

  // Load temperature settings from localStorage (with migration from old float format)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(TEMPERATURE_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        // Migrate old float values to presets
        const migrated: TemperatureSettings = {};
        let needsMigration = false;
        for (const [useCase, value] of Object.entries(parsed)) {
          if (typeof value === 'number') {
            // Old format: float → convert to preset
            needsMigration = true;
            migrated[useCase] = floatToPreset(value);
          } else if (typeof value === 'string' && ['balanced', 'creative', 'wild'].includes(value)) {
            // New format: preset
            migrated[useCase] = value as TemperaturePreset;
          }
        }
        setTemperatureSettings(migrated);
        // Persist migrated settings
        if (needsMigration) {
          localStorage.setItem(TEMPERATURE_STORAGE_KEY, JSON.stringify(migrated));
          logger.info('Migrated temperature settings from float to preset', { context: 'ModelSelectionContext' });
        }
      }
    } catch (error) {
      logger.warn('Failed to load temperature settings', { context: 'ModelSelectionContext', error: String(error) });
    }
  }, []);

  // Load reasoning effort settings from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(REASONING_EFFORT_STORAGE_KEY);
      if (stored) {
        setReasoningEffortSettings(JSON.parse(stored));
      }
    } catch (error) {
      logger.warn('Failed to load reasoning effort settings', { context: 'ModelSelectionContext', error: String(error) });
    }
  }, []);

  // Save selections to localStorage
  const persistSelections = useCallback((selections: ModelSelections) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selections));
    } catch (error) {
      logger.warn('Failed to save to localStorage', { context: 'ModelSelectionContext', error: String(error) });
    }
  }, []);

  // Save temperature settings to localStorage
  const persistTemperatureSettings = useCallback((settings: TemperatureSettings) => {
    try {
      localStorage.setItem(TEMPERATURE_STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      logger.warn('Failed to save temperature settings', { context: 'ModelSelectionContext', error: String(error) });
    }
  }, []);

  // Save reasoning effort settings to localStorage
  const persistReasoningEffortSettings = useCallback((settings: ReasoningEffortSettings) => {
    try {
      localStorage.setItem(REASONING_EFFORT_STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      logger.warn('Failed to save reasoning effort settings', { context: 'ModelSelectionContext', error: String(error) });
    }
  }, []);

  const loadModelsForUseCase = useCallback(async (useCase: UseCase): Promise<{ models: ModelInfo[]; config: UseCaseConfig | null }> => {
    try {
      // Use internal Next.js API route
      const response = await apiFetch(`/api/models?useCase=${useCase}`);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (!data.success || !Array.isArray(data.data)) {
        throw new Error('Invalid response');
      }

      if (data.useCaseConfig) {
        setUseCaseConfigs(prev => new Map(prev).set(useCase, data.useCaseConfig));
      }

      return {
        models: data.data,
        config: data.useCaseConfig || null
      };
    } catch (error) {
      logger.error('Failed to load models for useCase', { context: 'ModelSelectionContext', metadata: { useCase }, error: String(error) });
      return { models: availableModels, config: null };
    }
  }, [availableModels]);

  const getSelectedModel = useCallback((useCase: UseCase): string => {
    // Resolution chain (tier-storage post 20260509 refactor):
    //   1. user's persisted tier choice (localStorage)
    //   2. server-provided useCaseConfig.default tier (from /api/models)
    //   3. central config default tier (model-availability.config.ts)
    // The tier is then resolved to the active model name via availableModels.
    const userTier = selectedModels[useCase];
    const config = useCaseConfigs.get(useCase);
    const targetTier: SimpleTier =
      userTier ?? (config?.default as SimpleTier | undefined) ?? getDefaultTierForUseCase(useCase);

    const match = availableModels.find(
      (m) => m.modelType === 'llm' && m.tier === targetTier && m.active,
    );
    return match?.modelName ?? '';
  }, [selectedModels, useCaseConfigs, availableModels]);

  const getModelInfo = useCallback((modelName: string): ModelInfo | undefined => {
    return availableModels.find(m => m.modelName === modelName);
  }, [availableModels]);

  /**
   * Persist the user's per-use-case selection.
   *
   * Caller passes a `modelName` (the selector renders model cards). We
   * derive the tier from `availableModels` and persist *the tier*, so the
   * user's choice survives a model swap inside the same tier (e.g.
   * Flash 3 → Flash 3.2). If the modelName has no tier (admin-only model
   * pinned, ttv, etc.), we drop the call silently — those don't appear in
   * the simple selector anyway.
   */
  const setSelectedModel = useCallback((useCase: UseCase, modelName: string) => {
    const m = availableModels.find((am) => am.modelName === modelName);
    const tier = m?.tier as SimpleTier | undefined;
    if (!tier || !['superBudget', 'allround', 'premium'].includes(tier)) {
      logger.warn('setSelectedModel: model has no SimpleTier, ignoring', {
        context: 'ModelSelectionContext',
        metadata: { useCase, modelName, foundTier: m?.tier ?? null },
      });
      return;
    }
    setSelectedModels(prev => {
      const newSelections = { ...prev, [useCase]: tier };
      persistSelections(newSelections);
      return newSelections;
    });
  }, [persistSelections, availableModels]);

  const clearSelection = useCallback((useCase: UseCase) => {
    setSelectedModels(prev => {
      const newSelections = { ...prev };
      delete newSelections[useCase];
      persistSelections(newSelections);
      return newSelections;
    });
  }, [persistSelections]);

  const isModelSelected = useCallback((useCase: UseCase, modelName: string): boolean => {
    return getSelectedModel(useCase) === modelName;
  }, [getSelectedModel]);

  /**
   * Get temperature preset for a use case (user setting → config default → global default)
   * Returns the preset name - backend resolves to float using model capabilities
   */
  const getTemperaturePreset = useCallback((useCase: UseCase): TemperaturePreset => {
    // 1. User has set a custom preset
    if (temperatureSettings[useCase] !== undefined) {
      return temperatureSettings[useCase];
    }

    // 2. Check use case config default
    const configPreset = getDefaultTemperatureForUseCase(useCase);
    if (configPreset !== undefined) {
      return configPreset;
    }

    // 3. Fall back to global default
    return DEFAULT_TEMPERATURE_PRESET;
  }, [temperatureSettings]);

  /**
   * Set temperature preset for a use case
   */
  const setTemperaturePreset = useCallback((useCase: UseCase, preset: TemperaturePreset) => {
    setTemperatureSettings(prev => {
      const newSettings = { ...prev, [useCase]: preset };
      persistTemperatureSettings(newSettings);
      return newSettings;
    });
  }, [persistTemperatureSettings]);

  /**
   * Check if a model supports reasoning (capabilities.reasoning post-refactor).
   */
  const supportsReasoning = useCallback((modelName: string): boolean => {
    const model = availableModels.find(m => m.modelName === modelName);
    const caps = model?.capabilities as { reasoning?: boolean } | undefined;
    return caps?.reasoning === true;
  }, [availableModels]);

  /**
   * Get reasoning effort for a use case (user setting → config default → global default)
   * Only returns a value if the selected model supports reasoning
   */
  const getReasoningEffort = useCallback((useCase: UseCase): ReasoningEffort => {
    // Check if selected model supports reasoning
    const selectedModel = getSelectedModel(useCase);
    if (!supportsReasoning(selectedModel)) {
      return DEFAULT_REASONING_EFFORT; // Still return default, but UI should hide control
    }

    // 1. User has set a custom reasoning effort.
    //    Clamp legacy/persisted 'high' (removed 2026-05-29) → 'medium' so an
    //    old localStorage value never reaches the (now 3-value) request schemas.
    const stored = reasoningEffortSettings[useCase];
    if (stored !== undefined) {
      return REASONING_EFFORT_ORDER.includes(stored) ? stored : 'medium';
    }

    // 2. Check use case config default
    const configDefault = getDefaultReasoningEffortForUseCase(useCase);
    if (configDefault !== undefined) {
      return configDefault;
    }

    // 3. Fall back to global default
    return DEFAULT_REASONING_EFFORT;
  }, [reasoningEffortSettings, getSelectedModel, supportsReasoning]);

  /**
   * Set reasoning effort for a use case
   */
  const setReasoningEffort = useCallback((useCase: UseCase, effort: ReasoningEffort) => {
    setReasoningEffortSettings(prev => {
      const newSettings = { ...prev, [useCase]: effort };
      persistReasoningEffortSettings(newSettings);
      return newSettings;
    });
  }, [persistReasoningEffortSettings]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<ModelSelectionContextType>(() => ({
    availableModels,
    isLoadingModels,
    modelsError,
    selectedModels,
    useCaseConfigs,
    getSelectedModel,
    getModelInfo,
    setSelectedModel,
    clearSelection,
    isModelSelected,
    loadModelsForUseCase,
    isLoadingPreferences,
    // Temperature (presets only)
    temperatureSettings,
    getTemperaturePreset,
    setTemperaturePreset,
    // Reasoning effort
    reasoningEffortSettings,
    getReasoningEffort,
    setReasoningEffort,
    supportsReasoning,
  }), [
    availableModels,
    isLoadingModels,
    modelsError,
    selectedModels,
    useCaseConfigs,
    getSelectedModel,
    getModelInfo,
    setSelectedModel,
    clearSelection,
    isModelSelected,
    loadModelsForUseCase,
    isLoadingPreferences,
    temperatureSettings,
    getTemperaturePreset,
    setTemperaturePreset,
    reasoningEffortSettings,
    getReasoningEffort,
    setReasoningEffort,
    supportsReasoning,
  ]);

  return (
    <ModelSelectionContext.Provider value={value}>
      {children}
    </ModelSelectionContext.Provider>
  );
}

export function useModelSelection(): ModelSelectionContextType {
  const context = useContext(ModelSelectionContext);
  if (!context) {
    throw new Error('useModelSelection must be used within ModelSelectionProvider');
  }
  return context;
}

export type { UseCase };
export type { ModelSelections };
