'use client';

/**
 * useStoryIntelligence Hook
 *
 * Manages Story Intelligence generation and state for the whiteboard sidepanel.
 * Initializes from the session context (persisted in DB), updates on generate.
 *
 * @module lib/hooks/whiteboard/useStoryIntelligence
 */

import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useToast } from '@/lib/hooks/useToast';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import type { StoryIntelligenceData } from '@/shared/types/whiteboard.types';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';

interface StoryIntelligenceState {
  intelligence: StoryIntelligenceData | null;
  isLoading: boolean;
  error: string | null;
  hasGenerated: boolean;
}

interface UseStoryIntelligenceOptions {
  sessionId: string | null;
}

interface UseStoryIntelligenceReturn extends StoryIntelligenceState {
  analyze: () => Promise<void>;
}

export function useStoryIntelligence({
  sessionId,
}: UseStoryIntelligenceOptions): UseStoryIntelligenceReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const { session, updateSession } = useWhiteboardSession();

  const [state, setState] = useState<StoryIntelligenceState>({
    intelligence: session?.storyIntelligence ?? null,
    isLoading: false,
    error: null,
    hasGenerated: !!session?.storyIntelligence,
  });

  // Sync with session state when it loads from DB (e.g. on page reload)
  useEffect(() => {
    if (session?.storyIntelligence && !state.hasGenerated) {
      setState({
        intelligence: session.storyIntelligence,
        isLoading: false,
        error: null,
        hasGenerated: true,
      });
    }
  }, [session?.storyIntelligence, state.hasGenerated]);

  const analyze = useCallback(async () => {
    if (!sessionId) {
      toast.error(t('whiteboard.intelligence.noSession', 'Keine Session verfügbar'));
      return;
    }

    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      let intelligence: StoryIntelligenceData | undefined;
      let quotaInfo: QuotaInfo | undefined;

      const r = await postViaJobPipeline<{ intelligence: StoryIntelligenceData }>(
        '/api/whiteboard/analyze-story/initiate',
        { sessionId },
        { context: 'useStoryIntelligence' },
      );
      intelligence = r.data.intelligence;
      quotaInfo = {
        creditsUsed: r.quotaInfo.creditsUsed ?? 0,
        creditsRemaining: 0,
        costInDollars: r.quotaInfo.costDollars ?? 0,
      };

      const finalIntelligence = intelligence;
      setState({
        intelligence: finalIntelligence,
        isLoading: false,
        error: null,
        hasGenerated: true,
      });

      // Sync to session context so it's available across components
      updateSession((prev) => ({ ...prev, storyIntelligence: finalIntelligence }));

      if (quotaInfo) {
        toast.successWithQuota(
          t('whiteboard.intelligence.generated', 'Story analysiert'),
          quotaInfo
        );
      } else {
        toast.success(t('whiteboard.intelligence.generated', 'Story analysiert'));
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      setState((prev) => ({ ...prev, isLoading: false, error: errorMessage }));
      toast.error(
        t('whiteboard.intelligence.error', 'Analyse fehlgeschlagen: {{message}}', { message: errorMessage })
      );
    }
  }, [sessionId, t, toast, updateSession]);

  return { ...state, analyze };
}

export default useStoryIntelligence;
