/**
 * useIllustrationExport Hook
 *
 * Main hook for managing illustration export in ExportStudio.
 * Handles character extraction.
 *
 * IMPORTANT: No auto-load! User must explicitly start the illustration flow
 * to avoid unnecessary API costs.
 *
 * REFACTORED: Now uses unified characters[] array instead of legacy protagonist fields.
 * Character image generation is handled by useCharacterIllustrations hook.
 *
 * @see Story TTI03: Character Image Flow
 */

'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { apiClient } from '@/lib/services/api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { runCharacterExtractionPipeline } from '@/lib/services/runCharacterExtractionPipeline';
import { useJob } from '@/lib/hooks/jobs/useJob';
import { createClient } from '@/lib/supabase/client';
import { getEstimatedTTICredits } from '@/lib/tti/ttiQuota';
import { logger } from '@/lib/logging';
import type { IllustrationData, IllustrationSavePayload } from '@/shared/types/tti.types';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { extractBookMetadata } from '@/lib/utils/bookMetadata';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';
import type { WhiteboardStoryConcept as StoryConcept } from '@/shared/types/whiteboard-story.types';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import {
  createIllustrationDataProvider,
  canCreateProvider,
  type ProviderBookData,
  type SectionContent,
} from '@/lib/illustration/providers';

/**
 * Helper to refresh moment image URLs for all sections.
 * Signed URLs expire after 1 hour, so this refreshes them on load.
 */
async function refreshMomentUrls(
  illustration: IllustrationData,
  bookId: string
): Promise<IllustrationData> {
  // Collect all moment paths that need refreshing
  const momentPaths: Record<string, string> = {};

  for (const [sectionId, sectionData] of Object.entries(illustration.sections || {})) {
    if (sectionData && 'moments' in sectionData && Array.isArray(sectionData.moments)) {
      for (const moment of sectionData.moments) {
        if (moment.image?.storagePath) {
          momentPaths[`${sectionId}:${moment.id}`] = moment.image.storagePath;
        }
      }
    }
  }

  if (Object.keys(momentPaths).length === 0) {
    return illustration;
  }

  try {
    logger.debug('[useIllustrationExport] Refreshing moment URLs', {
      context: 'useIllustrationExport.refreshMomentUrls',
      metadata: { momentCount: Object.keys(momentPaths).length },
    });

    const response = await apiClient.post(API_ENDPOINTS.TTI_REFRESH_URLS, {
      bookId,
      momentPaths,
    });

    // Post-Big-Bang the route returns `momentRefs: Record<key, MediaRef>`.
    // Store the bare fileId — GDriveImage wraps it via mediaRefFromProxyUrl.
    // Immutable update to trigger a correct React re-render (direct mutation
    // on the shared `data` object would not schedule a new render cycle).
    const momentRefs = (response as any).momentRefs || {};
    const updatedSections = { ...illustration.sections };

    for (const [key, ref] of Object.entries(momentRefs)) {
      const [sectionId, momentId] = key.split(':');
      const sectionData = updatedSections[sectionId];
      if (sectionData && 'moments' in sectionData && Array.isArray(sectionData.moments)) {
        const momentIdx = sectionData.moments.findIndex((m) => m.id === momentId);
        if (momentIdx !== -1 && sectionData.moments[momentIdx].image && ref && typeof ref === 'object' && 'fileId' in ref) {
          const moments = [...sectionData.moments];
          moments[momentIdx] = {
            ...moments[momentIdx],
            image: { ...moments[momentIdx].image!, imageUrl: (ref as { fileId: string }).fileId },
          };
          updatedSections[sectionId] = { ...sectionData, moments } as typeof sectionData;
        }
      }
    }

    return { ...illustration, sections: updatedSections };
  } catch (error) {
    logger.warn('[useIllustrationExport] Failed to refresh moment URLs', {
      context: 'useIllustrationExport.refreshMomentUrls',
      metadata: { error: error instanceof Error ? error.message : 'Unknown' },
    });
    return illustration;
  }
}

interface BookData {
  concept?: StoryConcept;
  book?: {
    creationMode?: 'mira' | 'whiteboard-story' | 'book-creator';
    whiteboardStoryConfig?: {
      selectedLength?: string;
      sourceSessionId?: string;
      generatedAt?: string;
      concept?: {
        title: string;
        premise: string;
        mainCharacter?: {
          name: string;
          description: string;
          traits?: string[];
          species?: string;
          gender?: string;
          appearance?: string;
        };
        supportingCharacters?: Array<{
          name: string;
          role: string;
          species?: string;
          gender?: string;
          appearance?: string;
        }>;
      };
    };
  };
  illustration?: IllustrationData;
}

interface SectionData {
  id: string;
  name: string;
  selectedDraft?: {
    content?: string;
  };
  rewrite?: {
    content?: string;
  };
}

interface UseIllustrationExportProps {
  bookId: string;
}

export function useIllustrationExport({ bookId }: UseIllustrationExportProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();

  // R56-Phase-1: Read book_data, series_id, world_id from the shared
  // ScribomateBookStorageContext instead of issuing a redundant
  // GET /api/books/[id]. The context is guaranteed to be filled by
  // useBookFromUrl on the host page (section-creator) before the
  // ExportStudio sidepanel tab is mounted lazily.
  const {
    data: contextBookData,
    syncedBookId,
    syncFromServer,
    seriesId: contextSeriesId,
    creationMode: contextCreationMode,
  } = useScribomateBookStorage();

  // Book data — kept locally so we can apply enrichment (creationMode, series
  // fallbacks, refreshed moment URLs) without mutating the shared context.
  const [bookData, setBookData] = useState<BookData | null>(null);
  const [sections, setSections] = useState<SectionData[]>([]);
  const [isLoadingBook, setIsLoadingBook] = useState(true);
  const [bookLanguage, setBookLanguage] = useState<Locale>('de');

  // Flow control
  const [isStarted, setIsStarted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  // jobId of a running/completed extraction job found on mount (resume pattern)
  const [resumeJobId, setResumeJobId] = useState<string | null>(null);

  // Character state - now unified as IllustrationCharacter
  const [protagonistCharacter, setProtagonistCharacter] = useState<IllustrationCharacter | null>(null);
  const [isExtractingProtagonist, setIsExtractingProtagonist] = useState(false);
  /**
   * Two-phase character-extraction pipeline state. `'visual'` = Phase 1
   * (Visual-extract); `'persona'` = Phase 2 (Persona-Pass-2). `'idle'`
   * means no pipeline is running. Surfaced through the ExportStudio
   * context so the AutoInitOverlay can render two-phase progress
   * instead of a single anonymous spinner.
   */
  const [extractionPhase, setExtractionPhase] = useState<
    'idle' | 'visual' | 'persona'
  >('idle');
  const [extractionError, setExtractionError] = useState<string | null>(null);

  // Series-level data for style reference inheritance across episodes.
  // seriesId itself comes from context now (contextSeriesId); kept local var
  // for the public hook return for backwards-compat with existing consumers.
  const [seriesStyleReferenceIds, setSeriesStyleReferenceIds] = useState<string[] | null>(null);

  // Reload trigger: incrementing forces the data-loading useEffect to re-run.
  // We MUST await syncFromServer before bumping reloadKey, otherwise the
  // derive effect runs against the still-stale context payload (the syncedBookId
  // dependency does not change when re-syncing the same book, so a fire-and-
  // forget syncFromServer would leave the derive effect with no second trigger).
  // Consumers (AutoPilotCard, VideoDetail) call reloadBookData() void-style
  // after pipeline completion; ignoring the returned promise is intentional.
  const [reloadKey, setReloadKey] = useState(0);
  const reloadBookData = useCallback(async () => {
    if (bookId) {
      await syncFromServer(bookId);
    }
    setReloadKey((k) => k + 1);
  }, [bookId, syncFromServer]);

  // Hold contextBookData in a ref so the derive effect can read the latest
  // value without listing it as a dependency (which would re-derive on every
  // local updateData call — expensive series fetch + refreshMomentUrls). The
  // ref is updated synchronously during render so it is always current when
  // the effect runs after a re-render.
  const contextBookDataRef = useRef(contextBookData);
  contextBookDataRef.current = contextBookData;

  // Build local bookData from context (+ enrichment) once context has synced
  // this bookId. Still loads sections + series-data from API since neither is
  // cached in the context.
  useEffect(() => {
    const loadAuxData = async () => {
      if (!bookId) return;

      setIsLoadingBook(true);

      // Wait for context sync to complete for THIS book before deriving data.
      if (syncedBookId !== bookId) {
        return;
      }

      try {
        // Deep-clone context payload to avoid mutating shared state.
        const data = structuredClone(contextBookDataRef.current ?? {}) as BookData;

        // Inject creation_mode into book_data.book for provider detection.
        // "whiteboard" (origin) with worldId/seriesId = full Book Creator book → use 'book-creator'.
        // "whiteboard" without worldId = Whiteboard Story (quick story) → use 'whiteboard-story'.
        if (data.book) {
          const dbMode = contextCreationMode || (data.book.creationMode as string | undefined) || null;
          if (dbMode) {
            let creationMode: string = dbMode;
            if (dbMode === 'whiteboard') {
              const hasWorld = !!(data.book as Record<string, unknown>).worldId;
              const hasSeries = !!contextSeriesId;
              creationMode = (hasWorld || hasSeries) ? 'book-creator' : 'whiteboard-story';
            }
            (data.book as Record<string, unknown>).creationMode = creationMode;
          }
        }

        // Load series_data and inject genre/setting/narrative into book_data.book
        // (since the series feature, these fields live in series_data, not book_data).
        // Also store series-level styleReferenceIds for episode consistency.
        // Reset stale series state when switching to a non-series book so the
        // previous book's styleReferenceIds don't leak across.
        if (!contextSeriesId) {
          setSeriesStyleReferenceIds(null);
        }
        if (contextSeriesId) {
          try {
            const seriesRes = await apiClient.get(`/api/series/${contextSeriesId}`) as {
              series?: { seriesData?: Record<string, unknown> };
            };
            const seriesData = seriesRes.series?.seriesData;

            if (seriesData) {
              if (data.book) {
                const bookObj = data.book as Record<string, unknown>;
                if (seriesData.genre && !bookObj.genre) bookObj.genre = seriesData.genre;
                if (seriesData.setting && !bookObj.setting) bookObj.setting = seriesData.setting;
                if (seriesData.narrative && !bookObj.narrative) bookObj.narrative = seriesData.narrative;
              }

              if (Array.isArray(seriesData.styleReferenceIds)) {
                setSeriesStyleReferenceIds(seriesData.styleReferenceIds as string[]);

                // Inject into existing illustration if book has no styleReferenceIds yet
                if (data.illustration && !data.illustration.styleReferenceIds?.length) {
                  data.illustration.styleReferenceIds = seriesData.styleReferenceIds as string[];
                }
              }
            }
          } catch (seriesErr) {
            logger.warn('[useIllustrationExport] Failed to load series data for illustration', {
              context: 'useIllustrationExport.loadAuxData',
              metadata: { seriesId: contextSeriesId, error: seriesErr instanceof Error ? seriesErr.message : 'Unknown' },
            });
          }
        }

        const language = (extractBookMetadata(data).language as Locale) || 'de';
        setBookLanguage(language);

        // Refresh moment image URLs before setting state so React only renders
        // once — with resolved fileIds, not stale DB URLs.
        let bookDataForState: BookData = data;
        if (data.illustration?.sections) {
          const refreshedIllustration = await refreshMomentUrls(data.illustration, bookId);
          bookDataForState = { ...data, illustration: refreshedIllustration };
        }

        setBookData(bookDataForState);

        // Load illustration data into character state.
        // If book_data already has characters → show completed state immediately.
        // Otherwise run the resume lookup (see separate useEffect below) via the
        // resumeJobId state — mirrors useBookPipeline / useStorySparkPipeline but
        // for sys_jobs_llm (single LLM job) instead of sys_jobs_pipeline.
        const illustration = bookDataForState.illustration;
        const illustrationHasCharacters = !!(illustration?.characters?.length);
        if (illustrationHasCharacters) {
          setIsStarted(true);
          setProtagonistCharacter(illustration!.characters![0]);
        }

        // Load sections (still our responsibility — not cached in context)
        const sectionsResponse = await apiClient.get(API_ENDPOINTS.BOOK_SECTIONS(bookId));
        const sectionsRes = sectionsResponse as { sections?: SectionData[]; data?: { sections?: SectionData[] } };
        const sectionsData = sectionsRes.sections || sectionsRes.data?.sections;
        if (sectionsData) {
          setSections(sectionsData);
        }
      } catch (error) {
        logger.error('[useIllustrationExport] Failed to load aux data', {
          context: 'useIllustrationExport',
          metadata: { error: error instanceof Error ? error.message : 'Unknown' },
        });
      } finally {
        setIsLoadingBook(false);
      }
    };

    loadAuxData();
  }, [bookId, syncedBookId, contextSeriesId, contextCreationMode, reloadKey]);

  // Save illustration data to book_data
  // Uses PATCH endpoint for atomic server-side merge to prevent race conditions
  // when parallel operations (character image generation, moment extraction) run simultaneously.
  // Supports both normal partial updates AND targeted momentUpdate payloads.
  const saveIllustrationData = useCallback(
    async (updates: IllustrationSavePayload) => {
      if (!bookId) return;

      try {
        // PATCH endpoint merges updates server-side with fresh DB state
        // For momentUpdate: server reads fresh state, finds exact moment, applies delta
        // For sections: server merges by section key
        const response = await apiClient.patch(API_ENDPOINTS.BOOK_ILLUSTRATION(bookId), updates);

        // Update local state with the merged result from server
        // API returns { success: true, data: { illustration: {...} } }
        const mergedIllustration = (response as any).data?.illustration;
        if (mergedIllustration) {
          setBookData((prev) =>
            prev ? { ...prev, illustration: mergedIllustration } : prev
          );
        }
      } catch (error) {
        logger.error('[useIllustrationExport] Failed to save illustration data', {
          context: 'useIllustrationExport.saveIllustrationData',
          metadata: { error: error instanceof Error ? error.message : 'Unknown' },
        });
      }
    },
    [bookId]
  );

  // Resume lookup: after loadAuxData completes without characters, check
  // sys_jobs_llm for a pending/running/completed extraction job for this book.
  // Closes the gap where the user reloads mid-job and the Realtime listener
  // (postViaJobPipeline promise) was lost.
  useEffect(() => {
    if (isLoadingBook || isStarted || isStarting || resumeJobId || !bookId || syncedBookId !== bookId) return;

    let cancelled = false;
    void (async () => {
      try {
        const supabase = createClient();
        const { data: lastJob } = await supabase
          .from('sys_jobs_llm')
          .select('id, status, result_data')
          .eq('book_id', bookId)
          .eq('use_case', 'illustration-extract-characters')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled || !lastJob) return;

        if (lastJob.status === 'pending' || lastJob.status === 'running') {
          // Job still in flight — show spinner; useJob below will subscribe via Realtime
          setIsStarting(true);
          setResumeJobId(lastJob.id);
        } else if (lastJob.status === 'completed') {
          // Job completed while client was absent — lazy-save the orphaned result
          const characters = (lastJob.result_data as Record<string, unknown>)
            ?.characters as IllustrationCharacter[] | undefined;
          if (characters?.length) {
            await saveIllustrationData({ characters });
            setProtagonistCharacter(characters[0]);
            setIsStarted(true);
          }
        }
      } catch {
        // Resume is best-effort — ignore errors
      }
    })();

    return () => { cancelled = true; };
  }, [bookId, syncedBookId, isLoadingBook, isStarted, isStarting, resumeJobId, saveIllustrationData]);

  // Realtime subscription for the resumed job (noop when resumeJobId is null)
  const resumeJob = useJob<{ characters?: IllustrationCharacter[] }>(
    resumeJobId,
    'sys_jobs_llm',
  );

  // When the resumed job reaches terminal state, persist the result and update UI
  useEffect(() => {
    if (!resumeJob.isTerminal) return;

    if (resumeJob.status === 'completed') {
      const characters = resumeJob.data?.characters ?? [];
      if (characters.length > 0) {
        void saveIllustrationData({ characters }).then(() => {
          setProtagonistCharacter(characters[0]);
          setIsStarted(true);
        });
      }
    } else {
      setExtractionError(
        t('illustration.errors.extractCharactersFailed', 'Could not analyze characters.')
      );
    }
    setIsStarting(false);
  }, [resumeJob.isTerminal, resumeJob.status, resumeJob.data, saveIllustrationData, t]);

  // Update momentLayout in memory without API call.
  // Used by VideoDetail.saveTimelineData to keep in-memory illustrationData in sync
  // after saving timeline data (incl. karaoke/watermark config) via the moment-layout endpoint.
  // Without this, illustrationData becomes stale and tab switches reset timeline state.
  const updateMomentLayoutInMemory = useCallback((momentLayout: MomentLayout) => {
    setBookData((prev) => {
      if (!prev || !prev.illustration) return prev;
      return {
        ...prev,
        illustration: {
          ...prev.illustration,
          momentLayout,
        },
      };
    });
  }, []);

  /**
   * Unified character extraction for all book creation modes.
   * Uses IllustrationDataProvider for mode-specific behavior.
   *
   * - story-spark: mode='protagonist-plus' (max 2 characters), first 3 sections
   * - whiteboard-story: mode='all-characters' (max 5 characters), all sections
   * - book-creator: No extraction needed, characters from cnt_entities
   */
  const extractCharacters = useCallback(async (): Promise<IllustrationCharacter[]> => {
    if (!bookData || !canCreateProvider(bookData as ProviderBookData)) {
      logger.warn('[useIllustrationExport] Cannot extract characters - no valid book data');
      return [];
    }

    // Create provider for mode-specific behavior
    const provider = createIllustrationDataProvider(bookId, bookData as ProviderBookData, bookLanguage);

    // Book Creator: Load existing characters instead of extraction
    if (!provider.needsCharacterExtraction()) {
      try {
        const existing = await provider.getExistingCharacters();
        const characters = provider.transformToIllustrationCharacters(existing);

        if (characters.length > 0) {
          setProtagonistCharacter(characters[0]);
        }

        logger.info('[useIllustrationExport] Loaded existing characters', {
          context: 'useIllustrationExport.extractCharacters',
          metadata: { count: characters.length, mode: provider.mode },
        });

        return characters;
      } catch (error) {
        logger.error('[useIllustrationExport] Failed to load existing characters', {
          context: 'useIllustrationExport.extractCharacters',
          metadata: { error: error instanceof Error ? error.message : 'Unknown' },
        });
        setExtractionError(
          t('illustration.errors.loadCharactersFailed', 'Could not load characters.')
        );
        return [];
      }
    }

    // Story Spark / Whiteboard: Extract characters via LLM
    setIsExtractingProtagonist(true);
    setExtractionError(null);

    const storyContext = provider.getStoryContext();
    const extractionMode = provider.getCharacterExtractionMode();
    const personalization = provider.getPersonalization();

    // Convert sections to SectionContent format and apply provider limits
    const allSections: SectionContent[] = sections.map((s) => ({
      id: s.id,
      title: s.name,
      content: s.selectedDraft?.content || '',
    }));
    const sectionsForExtraction = provider.getSectionsForExtraction(allSections);

    const sectionData = sectionsForExtraction.map((s) => ({
      title: s.title,
      content: s.content,
    }));

    const source = provider.mode === 'whiteboard-story' ? 'whiteboard' : 'mira-cards';

    try {
      logger.info('[useIllustrationExport] Extracting characters', {
        context: 'useIllustrationExport.extractCharacters',
        metadata: { bookId, mode: extractionMode, source, sectionCount: sectionData.length },
      });

      setExtractionPhase('visual');
      const { extractedCharacters, creditsUsed: extractCreditsUsed } =
        await runCharacterExtractionPipeline({
          bookId,
          body: {
            bookId,
            storyTitle: storyContext.title,
            premise: storyContext.premise,
            sections: sectionData,
            mainCharacter: storyContext.mainCharacter,
            supportingCharacters: storyContext.supportingCharacters,
            ...(personalization && {
              childName: personalization.childName,
              childAge: personalization.childAge,
            }),
            mode: extractionMode,
            source,
            bookLanguage,
          },
          onPhaseChange: (phase) => {
            if (phase === 'visual') setExtractionPhase('visual');
            else if (phase === 'persona') setExtractionPhase('persona');
          },
        });

      const characters: IllustrationCharacter[] = extractedCharacters;
      const extractQuotaInfo = extractCreditsUsed
        ? { creditsUsed: extractCreditsUsed, creditsRemaining: 0 }
        : undefined;

      if (characters.length > 0) {
        setProtagonistCharacter(characters[0]);
      }

      if (extractQuotaInfo?.creditsUsed) {
        toast.successWithQuota(
          t('illustration.charactersExtracted', {
            count: characters.length,
            defaultValue: `${characters.length} character(s) extracted`,
          }),
          { creditsUsed: extractQuotaInfo.creditsUsed, creditsRemaining: 0 }
        );
      }

      logger.info('[useIllustrationExport] Characters extracted', {
        context: 'useIllustrationExport.extractCharacters',
        metadata: {
          characterCount: characters.length,
          characterIds: characters.map((c) => c.id),
        },
      });

      return characters;
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        notifyCredits(error);
        return [];
      }
      logger.error('[useIllustrationExport] Failed to extract characters', {
        context: 'useIllustrationExport.extractCharacters',
        metadata: { error: error instanceof Error ? error.message : 'Unknown' },
      });
      setExtractionError(
        t('illustration.errors.extractCharactersFailed', 'Could not analyze characters.')
      );
      return [];
    } finally {
      setIsExtractingProtagonist(false);
      setExtractionPhase('idle');
    }
  }, [bookId, bookData, sections, bookLanguage, t, toast, notifyCredits]);

  /**
   * Start the illustration flow
   */
  const startIllustrationFlow = useCallback(async () => {
    // Use provider to validate book data for any mode (Story Spark, Whiteboard, Book Creator)
    if (!bookData || !canCreateProvider(bookData as ProviderBookData)) {
      logger.warn('[useIllustrationExport] Cannot start - no valid book data for illustration', {
        context: 'useIllustrationExport.startIllustrationFlow',
      });
      toast.error(
        t(
          'illustration.errors.noConceptData',
          'Illustrations require a generated story. Please create your story first.'
        )
      );
      return;
    }

    if (!sections || sections.length === 0) {
      logger.warn('[useIllustrationExport] Cannot start - no sections');
      toast.error(t('illustration.errors.noSections', 'Please create story sections first.'));
      return;
    }

    setIsStarting(true);

    try {
      // Step 1: Extract characters (unified for all book types)
      const characters = await extractCharacters();

      // Step 2: Save to characters[]
      await saveIllustrationData({
        characters: characters.length > 0 ? characters : undefined,
      });

      setIsStarted(true);
    } catch (error) {
      logger.error('[useIllustrationExport] Failed to start illustration flow', {
        context: 'useIllustrationExport.startIllustrationFlow',
        metadata: { error: error instanceof Error ? error.message : 'Unknown' },
      });
    } finally {
      setIsStarting(false);
    }
  }, [bookData, sections, extractCharacters, saveIllustrationData, t, toast]);

  // Compute story title using provider (mode-agnostic)
  const storyTitle = useMemo(() => {
    if (!bookData || !canCreateProvider(bookData as ProviderBookData)) {
      return '';
    }
    try {
      const provider = createIllustrationDataProvider(bookId, bookData as ProviderBookData, bookLanguage);
      return provider.getStoryContext().title;
    } catch {
      return '';
    }
  }, [bookId, bookData, bookLanguage]);

  return {
    // Book data
    bookData,
    sections,
    isLoadingBook,
    bookLanguage,
    reloadBookData,

    // Illustration data
    illustration: bookData?.illustration || null,
    saveIllustrationData,
    updateMomentLayoutInMemory,
    storyTitle,

    // Flow control
    isStarted,
    isStarting,
    startIllustrationFlow,

    // Character extraction (unified character format)
    protagonistCharacter,
    isExtractingProtagonist,
    extractionPhase,
    extractionError,

    // Series-level data for style reference inheritance
    seriesId: contextSeriesId,
    seriesStyleReferenceIds,

    // Estimated cost
    estimatedCredits: getEstimatedTTICredits(1),
  };
}
