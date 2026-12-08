/**
 * useWhiteboardConversation Hook
 *
 * Main whiteboard conversation hook for managing:
 * - Conversation state and history
 * - Smart options and topic-switch tracking
 * - Readiness score and extraction gating
 * - Delete and startOver functionality (GDPR)
 *
 * Uses WhiteboardSessionContext for persistence to sess_whiteboard table.
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { logger } from '@/lib/logging';
import { useTranslation } from 'react-i18next';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useJudyOptional } from '@/lib/contexts/JudyContext';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import {
  whiteboardApiService,
  type AdaptiveMessageRequest,
  type NextMessageRequest,
} from '@/lib/services/whiteboard-api.service';
import type { ConversationMessage, WhiteboardContext } from '@/shared/types/whiteboard.types';
import type { BookType } from '@/types/ScribomateBookData';

/* ========== Types ========== */

/** Fallback smart options (English) for when i18n fails */
const FALLBACK_SMART_OPTIONS: string[] = [
  'I want to develop my idea further',
  'Help me make my vision more concrete',
  "Let's talk about the core elements",
];

/* ========== Hook ========== */

export interface UseWhiteboardConversationReturn {
  // Conversation state
  conversationHistory: ConversationMessage[];
  isLoading: boolean;
  isGeneratingNextMessage: boolean;
  error: string | null;

  // Smart options
  smartOptions: string[];
  showTopicSwitch: boolean;

  // Readiness
  readinessScore: number;
  canExtract: boolean;

  // Session state
  hasSession: boolean;
  sessionId: string | null;

  // Actions
  sendMessage: (text: string) => Promise<void>;
  generateNextMessage: () => Promise<void>;
  editMessage: (index: number, newContent: string) => Promise<void>;
  handleSmartOptionClick: (option: string, index?: number) => void;
  handleExtractIdeas: () => void;
  handleDeleteConversation: () => Promise<boolean>;
  handleStartOver: () => Promise<boolean>;
  initializeSession: (bookId?: string) => Promise<void>;
}

export function useWhiteboardConversation(): UseWhiteboardConversationReturn {
  const router = useRouter();
  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const {
    session,
    sessionId,
    hasSession,
    updateSession,
    loadOrCreateSession,
    deleteConversation: deleteConversationApi,
    deleteSession,
  } = useWhiteboardSession();
  const { getSelectedModel, getTemperaturePreset, getReasoningEffort } = useModelSelection();
  const { data: bookData, getActiveBookId } = useScribomateBookStorage();
  const { currentSeries } = useSeries();
  const judy = useJudyOptional();

  // ========== Derived State from Session ==========
  const conversationHistory = useMemo<ConversationMessage[]>(
    () => session?.conversationHistory || [],
    [session?.conversationHistory]
  );

  const storedSmartOptions = useMemo<string[]>(
    () => session?.smartOptions || [],
    [session?.smartOptions]
  );

  const readinessScore = useMemo<number>(
    () => session?.readinessScore || 0,
    [session?.readinessScore]
  );

  const messagesSinceTopicSwitch = useMemo<number>(
    () => session?.messagesSinceTopicSwitch || 0,
    [session?.messagesSinceTopicSwitch]
  );

  // ========== Local State ==========
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingNextMessage, setIsGeneratingNextMessage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ========== Computed Values ==========
  const smartOptions = useMemo<string[]>(() => {
    if (storedSmartOptions.length > 0) {
      return storedSmartOptions;
    }
    // Initial options must match the BOOK language, not the UI locale — otherwise
    // a German-UI user on an English book sees German starter buttons. Override
    // i18next's language per-call with the session's bookLanguage.
    const translatedOptions = t('whiteboard.initialOptions.vague_idea', {
      lng: session?.bookLanguage ?? undefined,
      returnObjects: true,
    });
    if (Array.isArray(translatedOptions) && translatedOptions.length > 0) {
      return translatedOptions as string[];
    }
    // Fallback to English defaults
    return FALLBACK_SMART_OPTIONS;
  }, [storedSmartOptions, t, session?.bookLanguage]);

  const showTopicSwitch = messagesSinceTopicSwitch >= 2;
  const canExtract = readinessScore >= 0.2;

  // ========== Initialize Session ==========
  const initializeSession = useCallback(async (bookId?: string): Promise<void> => {
    if (hasSession) return;
    await loadOrCreateSession(bookId);
  }, [hasSession, loadOrCreateSession]);

  // ========== Send Message ==========
  const sendMessage = useCallback(async (text: string, resetTopicCounter = false) => {
    if (!text.trim() || isLoading) return;

    // Ensure session exists
    if (!hasSession) {
      toast.error('No session. Please start a new session first.');
      return;
    }

    setIsLoading(true);
    setError(null);

    // Create user message
    const userMsg: ConversationMessage = {
      role: 'user',
      content: text.trim(),
      timestamp: new Date().toISOString(),
    };

    // Calculate new topic-switch counter
    const newMessagesSinceTopicSwitch = resetTopicCounter ? 1 : messagesSinceTopicSwitch + 1;
    const newShowTopicSwitch = newMessagesSinceTopicSwitch >= 2;

    // Optimistically add user message
    const currentHistory = [...conversationHistory, userMsg];

    try {
      // Get selected model
      const model = getSelectedModel('whiteboard-chat');

      // Build context - include bookType (series-level with book-level fallback)
      const context: WhiteboardContext = session?.context || {};
      const bookType: BookType | undefined = (currentSeries?.seriesData?.bookType as BookType | undefined) ?? bookData?.book?.bookType;
      if (bookType) {
        // Use i18n label for the bookType, falling back to raw value
        const bookTypeLabel = t(`bookManagement.bookTypes.${bookType}`, bookType);
        context.bookTypeContext = `[${t('whiteboard.context.bookType', 'Buchtyp')}: ${bookTypeLabel}]`;
      }

      // Build request
      // Get active book ID from storage context
      const activeBookId = getActiveBookId();
      // Get temperature preset from user settings
      const temperaturePreset = getTemperaturePreset('whiteboard-chat');
      // Get reasoning effort from user settings
      const reasoningEffort = getReasoningEffort('whiteboard-chat');

      const request: AdaptiveMessageRequest = {
        userMessage: text.trim(),
        context,
        conversationHistory: conversationHistory, // Send previous messages (not including current)
        model,
        temperaturePreset,
        reasoningEffort,
        showTopicSwitch: newShowTopicSwitch,
        scribomateBookData: activeBookId ? { bookId: activeBookId } : undefined,
        bookLanguage: (session?.bookLanguage as 'de' | 'en') || 'de',
        bookType, // Pass bookType for tailored AI guidance
        targetAgeGroup: bookData?.book?.targetAgeGroup, // Pass age group for children's book fine-tuning
      };

      // Call API
      const response = await whiteboardApiService.sendAdaptiveMessage(request);

      // Create assistant message
      const assistantMsg: ConversationMessage = {
        role: 'assistant',
        content: response.assistantMessage,
        timestamp: new Date().toISOString(),
        metadata: {
          smartOptions: response.smartOptions,
          readinessScore: response.readinessScore,
        },
      };

      // Show success toast with quota info if available
      if (response.quotaInfo) {
        toast.successWithQuota(t('whiteboard.chat.created', 'Antwort generiert'), response.quotaInfo);
      }

      // Persist to session storage
      await updateSession(prev => ({
        ...prev,
        conversationHistory: [...currentHistory, assistantMsg],
        smartOptions: response.smartOptions || [],
        readinessScore: Math.max(prev.readinessScore ?? 0, response.readinessScore),
        messagesSinceTopicSwitch: newMessagesSinceTopicSwitch,
        currentPhase: 'phase1',
      }));

      // Check Judy rules with message count (for modelSelectorExplain rule at 10 messages)
      const userMessageCount = currentHistory.filter(m => m.role === 'user').length;
      judy?.checkRules({
        feature: 'whiteboard',
        messageCount: userMessageCount,
        trigger: 'messageCount',
      });

    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        // Central toast with quotaInfo + "Credits kaufen"-CTA is shown.
        // Don't double-toast and don't leave a misleading "Fehler"-message
        // in the conversation transcript.
        notifyCredits(err);
        return;
      }

      logger.error('Error sending message', { context: 'useWhiteboardConversation', error: String(err) });
      const errorMessage = err instanceof Error ? err.message : 'Failed to send message';
      setError(errorMessage);
      toast.error(errorMessage);

      // Add error message to conversation
      const errorMsg: ConversationMessage = {
        role: 'assistant',
        content: 'Entschuldigung, ich bin auf einen Fehler gestoßen. Bitte versuchen Sie es erneut.',
        timestamp: new Date().toISOString(),
      };

      await updateSession(prev => ({
        ...prev,
        conversationHistory: [...currentHistory, errorMsg],
      }));
    } finally {
      setIsLoading(false);
    }
  }, [
    isLoading, hasSession, toast, notifyCredits, conversationHistory,
    messagesSinceTopicSwitch, session, sessionId, getSelectedModel, getTemperaturePreset,
    getReasoningEffort, updateSession, t, bookData, getActiveBookId
  ]);

  // ========== Smart Option Click ==========
  const handleSmartOptionClick = useCallback((option: string, index?: number) => {
    // Check if this is the 3rd option (topic switch) being clicked
    const isThirdOption = index === 2 || (smartOptions.length === 3 && option === smartOptions[2]);
    const isTopicSwitchClick = isThirdOption && showTopicSwitch;

    if (isTopicSwitchClick) {
      logger.debug('Topic switch selected, counter will reset', { context: 'useWhiteboardConversation' });
    }

    sendMessage(option, isTopicSwitchClick);
  }, [smartOptions, showTopicSwitch, sendMessage]);

  // ========== Extract Ideas ==========
  const handleExtractIdeas = useCallback(() => {
    if (!canExtract) {
      toast.error('Readiness score must be at least 20% to extract ideas.');
      return;
    }
    const activeBookId = getActiveBookId();
    router.push(`/whiteboard/extraction?bookId=${activeBookId}`);
  }, [canExtract, router, toast, getActiveBookId]);

  // ========== Delete Conversation (GDPR) ==========
  const handleDeleteConversation = useCallback(async (): Promise<boolean> => {
    try {
      const success = await deleteConversationApi();

      if (success) {
        toast.success('Conversation deleted successfully.');
        const activeBookId = getActiveBookId();
        router.push(`/whiteboard/strategy-selection?bookId=${activeBookId}`);
        return true;
      }

      toast.error('Failed to delete conversation.');
      return false;
    } catch (err) {
      logger.error('Error deleting conversation', { context: 'useWhiteboardConversation', error: String(err) });
      toast.error('Failed to delete conversation.');
      return false;
    }
  }, [deleteConversationApi, toast, router, getActiveBookId]);

  // ========== Generate Next Message (alternating) ==========
  // - Last msg = assistant → generates user message via reflection → adds to session (no AI call)
  // - Last msg = user      → sends last user message to AI → adds AI response to session
  const generateNextMessage = useCallback(async (): Promise<void> => {
    if (isLoading || isGeneratingNextMessage || !hasSession || conversationHistory.length === 0) return;

    const lastMsg = conversationHistory[conversationHistory.length - 1];

    if (lastMsg.role === 'assistant') {
      // ── Step A: generate next user message via reflection, add to history ──
      setIsGeneratingNextMessage(true);
      setError(null);
      try {
        const model = getSelectedModel('whiteboard-chat');
        const concept = (bookData?.book as Record<string, unknown> | undefined)?.concept as string | undefined ?? '';
        const bookType = ((currentSeries?.seriesData?.bookType as string | undefined) ?? bookData?.book?.bookType) as string | undefined;

        const result = await whiteboardApiService.generateNextMessage({
          conversationHistory,
          concept,
          model,
          bookLanguage: (session?.bookLanguage as 'de' | 'en') || 'de',
          bookType,
          readinessScore,
        });

        const userMsg: ConversationMessage = {
          role: 'user',
          content: result.nextMessage,
          timestamp: new Date().toISOString(),
        };

        await updateSession(prev => ({
          ...prev,
          conversationHistory: [...(prev.conversationHistory ?? []), userMsg],
          messagesSinceTopicSwitch: (prev.messagesSinceTopicSwitch ?? 0) + 1,
        }));
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          return;
        }
        logger.error('Error generating next user message', { context: 'useWhiteboardConversation', error: String(err) });
        const errorMessage = err instanceof Error ? err.message : 'Failed to generate next message';
        setError(errorMessage);
        toast.error(errorMessage);
      } finally {
        setIsGeneratingNextMessage(false);
      }

    } else if (lastMsg.role === 'user') {
      // ── Step B: send last user message to AI, add AI response to history ──
      setIsLoading(true);
      setError(null);
      try {
        const model = getSelectedModel('whiteboard-chat');
        const context: WhiteboardContext = session?.context || {};
        const bookType: BookType | undefined = (currentSeries?.seriesData?.bookType as BookType | undefined) ?? bookData?.book?.bookType;
        if (bookType) {
          const bookTypeLabel = t(`bookManagement.bookTypes.${bookType}`, bookType);
          context.bookTypeContext = `[${t('whiteboard.context.bookType', 'Buchtyp')}: ${bookTypeLabel}]`;
        }
        const activeBookId = getActiveBookId();
        const temperaturePreset = getTemperaturePreset('whiteboard-chat');
        const reasoningEffort = getReasoningEffort('whiteboard-chat');
        const historyForAPI = conversationHistory.slice(0, -1); // all except last user msg

        const response = await whiteboardApiService.sendAdaptiveMessage({
          userMessage: lastMsg.content,
          context,
          conversationHistory: historyForAPI,
          model,
          temperaturePreset,
          reasoningEffort,
          showTopicSwitch: false,
          scribomateBookData: activeBookId ? { bookId: activeBookId } : undefined,
          bookLanguage: (session?.bookLanguage as 'de' | 'en') || 'de',
          bookType,
          targetAgeGroup: bookData?.book?.targetAgeGroup,
        });

        const assistantMsg: ConversationMessage = {
          role: 'assistant',
          content: response.assistantMessage,
          timestamp: new Date().toISOString(),
          metadata: { smartOptions: response.smartOptions, readinessScore: response.readinessScore },
        };

        if (response.quotaInfo) {
          toast.successWithQuota(t('whiteboard.chat.created', 'Antwort generiert'), response.quotaInfo);
        }

        await updateSession(prev => ({
          ...prev,
          conversationHistory: [...(prev.conversationHistory ?? []), assistantMsg],
          smartOptions: response.smartOptions || [],
          readinessScore: Math.max(prev.readinessScore ?? 0, response.readinessScore),
          messagesSinceTopicSwitch: (prev.messagesSinceTopicSwitch ?? 0) + 1,
          currentPhase: 'phase1',
        }));
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          return;
        }
        logger.error('Error triggering AI response', { context: 'useWhiteboardConversation', error: String(err) });
        const errorMessage = err instanceof Error ? err.message : 'Failed to get AI response';
        setError(errorMessage);
        toast.error(errorMessage);
      } finally {
        setIsLoading(false);
      }
    }
  }, [
    isLoading, isGeneratingNextMessage, hasSession, conversationHistory, readinessScore,
    getSelectedModel, getTemperaturePreset, getReasoningEffort, getActiveBookId,
    bookData, currentSeries, session, updateSession, toast, notifyCredits, t,
  ]);

  // ========== Edit Message ==========
  const editMessage = useCallback(async (index: number, newContent: string) => {
    if (!newContent.trim()) return;
    await updateSession((prev) => {
      const history = prev.conversationHistory ?? [];
      if (index < 0 || index >= history.length) return prev;
      const updated = history.map((msg, i) =>
        i === index ? { ...msg, content: newContent.trim() } : msg
      );
      return { ...prev, conversationHistory: updated };
    });
  }, [updateSession]);

  // ========== Start Over ==========
  const handleStartOver = useCallback(async (): Promise<boolean> => {
    try {
      // Delete current session and create a new one
      await deleteSession();

      toast.success('Whiteboard reset. Starting fresh!');
      const activeBookId = getActiveBookId();
      router.push(`/whiteboard/strategy-selection?bookId=${activeBookId}`);
      return true;
    } catch (err) {
      logger.error('Error starting over', { context: 'useWhiteboardConversation', error: String(err) });
      toast.error('Failed to reset whiteboard.');
      return false;
    }
  }, [deleteSession, toast, router, getActiveBookId]);

  return {
    // Conversation state
    conversationHistory,
    isLoading,
    isGeneratingNextMessage,
    error,

    // Smart options
    smartOptions,
    showTopicSwitch,

    // Readiness
    readinessScore,
    canExtract,

    // Session state
    hasSession,
    sessionId,

    // Actions
    sendMessage,
    generateNextMessage,
    editMessage,
    handleSmartOptionClick,
    handleExtractIdeas,
    handleDeleteConversation,
    handleStartOver,
    initializeSession,
  };
}

// Re-export types for convenience
export type { ConversationMessage };
