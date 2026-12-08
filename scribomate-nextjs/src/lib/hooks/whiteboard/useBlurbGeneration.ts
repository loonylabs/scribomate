'use client';

/**
 * useBlurbGeneration Hook
 *
 * Manages blurb generation state for the whiteboard sidepanel.
 * Handles API calls, loading states, error handling, and toast notifications.
 *
 * @module lib/hooks/whiteboard/useBlurbGeneration
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { BlurbData } from '@/usecases/ai-usecases/whiteboard/generate-blurb.usecase';
import { useToast } from '@/lib/hooks/useToast';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';

import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';

interface BlurbGenerationState {
  blurb: BlurbData | null;
  isLoading: boolean;
  error: string | null;
  hasGenerated: boolean;
  isCached: boolean;
}

interface UseBlurbGenerationOptions {
  sessionId: string | null;
  model?: string;
  autoLoad?: boolean;
}

interface UseBlurbGenerationReturn extends BlurbGenerationState {
  generate: () => Promise<void>;
  regenerate: () => Promise<void>;
  reset: () => void;
}

/**
 * Hook for generating and managing blurb state
 */
export function useBlurbGeneration({
  sessionId,
  model: modelOverride,
  autoLoad = false,
}: UseBlurbGenerationOptions): UseBlurbGenerationReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const { getSelectedModel, getTemperaturePreset, getReasoningEffort } = useModelSelection();
  const [state, setState] = useState<BlurbGenerationState>({
    blurb: null,
    isLoading: false,
    error: null,
    hasGenerated: false,
    isCached: false,
  });

  // Prevent double-execution in React StrictMode
  const hasAutoLoaded = useRef(false);

  const generate = useCallback(async () => {
    if (!sessionId) {
      setState(prev => ({
        ...prev,
        error: 'No session available',
      }));
      toast.error(t('whiteboard.blurb.noSession', 'No session available'));
      return;
    }

    setState(prev => ({
      ...prev,
      isLoading: true,
      error: null,
    }));

    try {
      // Get AI params from context with fallback to defaults
      const model = modelOverride || getSelectedModel('whiteboard-blurb');
      const temperaturePreset = getTemperaturePreset('whiteboard-blurb');
      const reasoningEffort = getReasoningEffort('whiteboard-blurb');

      const requestBody = {
        sessionId,
        model,
        temperaturePreset,
        reasoningEffort,
      };

      let blurbResult: BlurbData | undefined;
      let isCached = false;
      let quotaInfo: QuotaInfo | undefined;

      const r = await postViaJobPipeline<{ blurb: BlurbData }>(
        '/api/whiteboard/generate-blurb/initiate',
        requestBody,
        { context: 'useBlurbGeneration' },
      );
      blurbResult = r.data.blurb;
      isCached = r.isCached ?? false;
      quotaInfo = {
        creditsUsed: r.quotaInfo.creditsUsed ?? 0,
        creditsRemaining: 0,
        costInDollars: r.quotaInfo.costDollars ?? 0,
      };

      setState({
        blurb: blurbResult,
        isLoading: false,
        error: null,
        hasGenerated: true,
        isCached,
      });

      // Only show toast for newly generated blurbs (not cached)
      if (!isCached) {
        if (quotaInfo) {
          toast.successWithQuota(
            t('whiteboard.blurb.generated', 'Blurb generated'),
            quotaInfo
          );
        } else {
          toast.success(t('whiteboard.blurb.generated', 'Blurb generated'));
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      setState(prev => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      toast.error(t('whiteboard.blurb.error', 'Failed to generate blurb: {{message}}', { message: errorMessage }));
    }
  }, [sessionId, modelOverride, t, toast, getSelectedModel, getTemperaturePreset, getReasoningEffort]);

  const regenerate = useCallback(async () => {
    setState(prev => ({
      ...prev,
      blurb: null,
      hasGenerated: false,
    }));
    await generate();
  }, [generate]);

  const reset = useCallback(() => {
    hasAutoLoaded.current = false;
    setState({
      blurb: null,
      isLoading: false,
      error: null,
      hasGenerated: false,
      isCached: false,
    });
  }, []);

  // Auto-load cached blurb on mount if enabled (ref prevents double-execution in StrictMode)
  useEffect(() => {
    if (autoLoad && sessionId && !hasAutoLoaded.current) {
      hasAutoLoaded.current = true;
      generate();
    }
  }, [autoLoad, sessionId, generate]);

  return {
    ...state,
    generate,
    regenerate,
    reset,
  };
}

export default useBlurbGeneration;
