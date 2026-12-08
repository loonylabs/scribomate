'use client';

import React, { Suspense, useEffect, useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { WhiteboardLoadingScreen } from './_components/WhiteboardLoadingScreen';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { logger } from '@/lib/logging';
import type { WhiteboardSeriesContextData } from '@/lib/hooks/useWhiteboardSeriesContext';
import { entityToCharacter } from '@/types/ScribomateBookData';
import type { Entity } from '@/types/ScribomateBookData';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * WhiteboardEntryScreen (page.tsx)
 *
 * Phase detection and routing screen for session resumption.
 * This page handles session initialization for all whiteboard pages.
 * The layout.tsx redirects to this page if no session exists.
 *
 * Flow: phase0 → phase1 → phase2 (extraction) → complete
 *
 * Routes to appropriate screen:
 * - phase0 or empty → /whiteboard/strategy-selection
 * - phase1 → /whiteboard/conversation
 * - phase2 → /whiteboard/extraction
 * - complete → /whiteboard/conversation (review)
 *
 * This screen should only be visible briefly while routing.
 */
function WhiteboardEntryContent() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Load book from URL - this is the source of truth for which book we're editing
  const { bookId: urlBookId, isReady: isBookReady, error: bookError } = useBookFromUrl({
    required: true,
    redirectTo: '/',
  });

  const { session, hasSession, isLoading, loadOrCreateSession, updateSession } = useWhiteboardSession();
  const { getActiveBookId, data: bookData } = useScribomateBookStorage();
  const { loadSeriesById, currentSeries, episodes, updateEpisode } = useSeries();
  const { isAdmin } = useUserRole();
  const [hasTimedOut, setHasTimedOut] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const initStartedRef = useRef(false);

  // Read optional entry strategy from URL (passed by Plot Manager "Whiteboard" button)
  // When present, skip strategy-selection and advance directly to phase1
  const urlEntryStrategy = searchParams.get('entryStrategy') as 'dialog' | 'decomposition' | 'wild_ideas' | null;

  // Read optional series context from URL (passed by Series Manager "Brainstorm" button)
  const urlSeriesId = searchParams.get('seriesId');
  const urlEpisodeId = searchParams.get('episodeId');

  // Initialize session on mount or when book changes
  // Check if current session matches active book - if not, load correct session
  // Only run after book is ready from URL
  useEffect(() => {
    // Wait for book to be loaded from URL first
    if (!isBookReady) return;

    // Prevent duplicate init calls
    if (initStartedRef.current) return;

    const init = async () => {
      initStartedRef.current = true;

      const activeBookId = getActiveBookId() || undefined;
      const sessionMatchesBook = session?.linkedBookId === activeBookId;

      // Load new session if: no session exists OR session belongs to different book
      if ((!hasSession || !sessionMatchesBook) && !isLoading) {
        // Priority: book.language > i18n.language > 'de'
        const bookLanguage = bookData?.book?.language
          || (i18n.language?.toLowerCase().startsWith('de') ? 'de' : 'en');

        logger.debug('Initializing session', {
          context: 'WhiteboardEntry',
          metadata: {
            activeBookId,
            currentLinkedBookId: session?.linkedBookId,
            reason: !hasSession ? 'no session' : 'book mismatch',
            bookLanguage,
            seriesId: urlSeriesId,
            episodeId: urlEpisodeId,
          },
        });
        await loadOrCreateSession(activeBookId, bookLanguage);
      }

      // If series context was passed via URL, load series and store in session
      if (urlSeriesId) {
        try {
          await loadSeriesById(urlSeriesId);
        } catch (err) {
          logger.error('Failed to load series for whiteboard', {
            context: 'WhiteboardEntry',
            error: String(err),
          });
        }
      }

      setIsInitializing(false);
    };
    init();
  }, [isBookReady, hasSession, session?.linkedBookId, isLoading, loadOrCreateSession, getActiveBookId, bookData?.book?.language, i18n.language, urlSeriesId, urlEpisodeId, loadSeriesById]);

  // Store series context in session once series is loaded
  useEffect(() => {
    if (!urlSeriesId || !currentSeries || currentSeries.id !== urlSeriesId) return;
    if (!session) return;

    // Don't overwrite if already stored
    const existing = session.context?.seriesContext as WhiteboardSeriesContextData | undefined;
    if (existing?.seriesId === urlSeriesId) return;

    // Find the episode linked to the current book
    const episode = urlEpisodeId
      ? episodes.find((e) => e.id === urlEpisodeId)
      : undefined;

    // Collect summaries of other episodes for context
    const otherEpisodes = episodes
      .filter((e) => e.id !== urlEpisodeId)
      .map((e) => ({
        title: e.title,
        description: e.description,
        episodeNumber: e.episodeNumber,
        status: e.status,
        bookSummary: e.episodeData?.bookSummary,
      }));

    const buildAndStoreContext = async () => {
      // Fetch characters from the series world
      let characters: WhiteboardSeriesContextData['characters'];
      if (currentSeries.worldId) {
        try {
          const res = await apiFetch(`/api/worlds/${currentSeries.worldId}/entities?type=character`);
          if (res.ok) {
            const json = await res.json();
            const entities = json.entities || [];
            // Map API entity format to Character format using canonical converter
            characters = entities.map((e: Entity) => entityToCharacter(e));
          }
        } catch (err) {
          logger.warn('Failed to fetch characters for series context', {
            context: 'WhiteboardEntry',
            error: String(err),
          });
        }
      }

      const seriesContext: WhiteboardSeriesContextData = {
        seriesId: currentSeries.id,
        seriesTitle: currentSeries.title,
        seriesData: currentSeries.seriesData,
        ...(episode && {
          episodeId: episode.id,
          episodeTitle: episode.title,
          episodeDescription: episode.description,
        }),
        ...(characters && characters.length > 0 && { characters }),
        ...(otherEpisodes.length > 0 && { otherEpisodes }),
      };

      updateSession((prev) => ({
        ...prev,
        entryStrategy: prev.entryStrategy || 'dialog',
        currentPhase: prev.currentPhase === 'phase0' ? 'phase1' : prev.currentPhase,
        context: {
          ...prev.context,
          seriesContext,
        },
      }));

      logger.debug('Series context stored in whiteboard session', {
        context: 'WhiteboardEntry',
        metadata: { seriesId: urlSeriesId, episodeId: urlEpisodeId },
      });

      // Wire up whiteboard_session_id on the episode (uses DB UUID, not text session_id)
      if (urlEpisodeId && session.dbId) {
        updateEpisode(urlSeriesId, urlEpisodeId, { whiteboardSessionId: session.dbId }).catch((err) => {
          logger.error('Failed to update episode whiteboard_session_id', {
            context: 'WhiteboardEntry',
            error: String(err),
          });
        });
      }
    };

    buildAndStoreContext();
  }, [urlSeriesId, urlEpisodeId, currentSeries, episodes, session, updateSession, updateEpisode]);

  // Apply entry strategy from URL param (passed by Plot Manager WorkflowChoiceDialog)
  // Same pattern as series context: skip strategy-selection and advance to phase1
  useEffect(() => {
    if (!urlEntryStrategy || !session) return;
    // Only apply if session is still at phase0 (don't override resumed sessions)
    if (session.currentPhase !== 'phase0') return;
    // Don't overwrite if entry strategy is already set
    if (session.entryStrategy) return;

    logger.debug('Applying entry strategy from URL param', {
      context: 'WhiteboardEntry',
      metadata: { entryStrategy: urlEntryStrategy },
    });

    updateSession((prev) => ({
      ...prev,
      entryStrategy: urlEntryStrategy,
      currentPhase: 'phase1',
    }));
  }, [urlEntryStrategy, session, updateSession]);

  // Timeout handling: If session doesn't load within 10 seconds, fallback to Phase 0
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (!hasSession && !isLoading) {
        logger.warn('Session loading timeout - falling back to Phase 0', { context: 'WhiteboardEntry' });
        setHasTimedOut(true);
        router.replace(`/whiteboard/strategy-selection?bookId=${urlBookId}`);
      }
    }, 10000); // 10 second timeout

    return () => clearTimeout(timeoutId);
  }, [hasSession, isLoading, router, urlBookId]);

  useEffect(() => {
    // Wait for session to be loaded
    if (isInitializing || isLoading || hasTimedOut) return;

    const currentPhase = session?.currentPhase;

    // Determine target route based on phase (all routes include bookId for consistency)
    let targetRoute: string;

    if (!currentPhase || currentPhase === 'phase0') {
      // Empty state or Phase 0 → Strategy Selection
      targetRoute = `/whiteboard/strategy-selection?bookId=${urlBookId}`;
    } else if (currentPhase === 'phase1') {
      // Phase 1 → Conversation screen
      targetRoute = `/whiteboard/conversation?bookId=${urlBookId}`;
    } else if (currentPhase === 'phase2') {
      // Phase 2 → ExtractionProgressScreen. That screen is admin-only (its
      // only exit is the Book Creator), so a normal user resuming an old
      // phase2 session goes back to the conversation instead of bouncing off
      // the gate. Their path onward is the story pipeline in the sidepanel.
      targetRoute = isAdmin
        ? `/whiteboard/extraction?bookId=${urlBookId}`
        : `/whiteboard/conversation?bookId=${urlBookId}`;
    } else if (currentPhase === 'complete') {
      // Complete → Conversation screen (review mode)
      targetRoute = `/whiteboard/conversation?bookId=${urlBookId}`;
    } else {
      // Default fallback
      targetRoute = `/whiteboard/strategy-selection?bookId=${urlBookId}`;
    }

    // Perform routing
    logger.debug('Routing to target', { context: 'WhiteboardEntry', metadata: { targetRoute, phase: currentPhase || 'undefined' } });
    router.replace(targetRoute);
  }, [session, isInitializing, isLoading, router, hasTimedOut, urlBookId, isAdmin]);

  // Show error state if book loading failed
  if (bookError) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <p className="text-red-500 mb-4">{bookError}</p>
          <button
            onClick={() => router.push('/')}
            className="text-violet-500 hover:underline"
          >
            {t('common.backToHome', 'Back to Home')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  // Loading screen while determining route
  return <WhiteboardLoadingScreen />;
}

export default function WhiteboardEntryPage() {
  return (
    <BetaGuard>
      <OfflineGate>
        <Suspense fallback={<WhiteboardLoadingScreen />}>
          <WhiteboardEntryContent />
        </Suspense>
      </OfflineGate>
    </BetaGuard>
  );
}
