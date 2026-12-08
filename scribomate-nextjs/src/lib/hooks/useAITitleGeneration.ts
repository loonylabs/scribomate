import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '@/lib/logging';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useToast } from '@/lib/hooks/useToast';

/**
 * The route this hook posts to. Spelled out rather than taken from
 * API_ENDPOINTS: the constant there pointed at `/api/ai/book-title/create`,
 * which fea9a7b52 deleted, so every click answered 404 while the test suite
 * — which mocked the constant — stayed green.
 */
const BOOK_TITLE_INITIATE_ENDPOINT = '/api/ai/book-title/create/initiate';

/**
 * Title suggestion structure from the AI
 * Uses English internal keys matching the schema (book-title.schema.ts)
 */
export interface TitleSuggestion {
  name: string;
  description: string;
  coreElements: string[];
}

interface AITitleGenerationResult {
  aiSuggestion: TitleSuggestion[] | string | null;
  isGeneratingTitle: boolean;
  generateAITitle: (bookId: string, bookData: any) => Promise<void>;
  clearSuggestion: () => void;
}

/**
 * Hook for generating AI book titles
 * Uses ModelSelectionContext for model selection (default: gemini-3.1-flash-lite-preview)
 */
export const useAITitleGeneration = (): AITitleGenerationResult => {
  const [aiSuggestion, setAiSuggestion] = useState<TitleSuggestion[] | string | null>(null);
  const [isGeneratingTitle, setIsGeneratingTitle] = useState(false);
  const { t } = useTranslation();
  const toast = useToast();

  // Get model selection and AI params from context (pattern-consistent with useEntityCompression)
  const { getSelectedModel, getTemperaturePreset, getReasoningEffort } = useModelSelection();

  const generateAITitle = useCallback(async (
    bookId: string,
    bookData: any
  ) => {
    if (!bookData || !bookId) {
      logger.warn('Missing book data or ID', { context: 'useAITitleGeneration' });
      return;
    }

    try {
      setIsGeneratingTitle(true);

      // Get model and AI params from context (default: gemini-3.1-flash-lite-preview from models.config.ts)
      const model = getSelectedModel('generate-title');
      const temperaturePreset = getTemperaturePreset('generate-title');
      const reasoningEffort = getReasoningEffort('generate-title');
      const userInstruction = "Create a compelling book title that fits the book's characteristics";

      // Create request structure matching backend expectations. bookId stays
      // nested: `bookCreatorRequestSchema` declares no top-level bookId, so
      // z.object would strip one silently. `extractBookId` reads
      // `scribomateBookData.bookId` as an explicit fallback, which is how the
      // job gets attributed to the book.
      const request = {
        scribomateBookData: {
          ...bookData,
          bookId
        },
        userInstruction,
        model,
        temperaturePreset,
        reasoningEffort,
      };

      logger.debug('Generating title', { context: 'useAITitleGeneration', metadata: { bookId, model } });

      const { data, quotaInfo } = await postViaJobPipeline<{ titles?: unknown; title?: unknown }>(
        BOOK_TITLE_INITIATE_ENDPOINT,
        request,
        { context: 'useAITitleGeneration' },
      );

      logger.debug('API Response received', { context: 'useAITitleGeneration' });

      if (Array.isArray(data?.titles) && data.titles.length > 0) {
        setAiSuggestion(data.titles as TitleSuggestion[]);
      } else if (typeof data?.title === 'string') {
        setAiSuggestion(data.title);
      } else {
        setAiSuggestion('AI-generated title');
      }

      if (quotaInfo) {
        toast.successWithQuota(t('bookCreator.aiTitle.generated', 'Title suggestions generated'), quotaInfo);
      }

    } catch (error) {
      // Let the typed credit error through — the central credit toast lives
      // outside this hook and a blanket catch would replace it with a generic
      // failure message.
      if (error instanceof InsufficientCreditsError) {
        setAiSuggestion(null);
        throw error;
      }
      logger.error('Failed to generate AI title', { context: 'useAITitleGeneration', error: String(error) });
      toast.error(t('bookCreator.aiTitle.generateError', 'Title generation failed'));
      setAiSuggestion(null);
    } finally {
      setIsGeneratingTitle(false);
    }
  }, [getSelectedModel, getTemperaturePreset, getReasoningEffort, t, toast]);

  const clearSuggestion = useCallback(() => {
    setAiSuggestion(null);
  }, []);

  return {
    aiSuggestion,
    isGeneratingTitle,
    generateAITitle,
    clearSuggestion
  };
};
