/**
 * ExportStudio Context
 *
 * Provides shared state for all ExportStudio components.
 * Composes all export-related hooks into a single context.
 */

'use client';

import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { logger } from '@/lib/logging';
import { apiClient } from '@/lib/services/api.client';
import { useExportPDF } from '@/lib/hooks/useExportPDF';
import { useExportSectionAudio } from '@/lib/hooks/useExportSectionAudio';
import { useExportBookAudio } from '@/lib/hooks/useExportBookAudio';
import { useExportEPUB } from '@/lib/hooks/exports/useExportEPUB';
import { useIllustrationExport } from '@/lib/hooks/illustration/useIllustrationExport';
import { useAdventureExport } from '@/lib/hooks/adventure/useAdventureExport';
import { useSectionImages } from '@/lib/hooks/illustration/useSectionImages';
import { useSectionMoments } from '@/lib/hooks/illustration/useSectionMoments';
import { useCharacterIllustrations } from '@/lib/hooks/illustration/useCharacterIllustrations';
import { useIllustrationDataProvider } from '@/lib/hooks/illustration/useIllustrationDataProvider';
import { useMomentLayout } from '@/lib/hooks/illustration/useMomentLayout';
import { useMomentVideos } from '@/lib/hooks/exports/useMomentVideos';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import { useToast } from '@/lib/hooks/useToast';
import { useTranslation } from 'react-i18next';
import type {
  ExportStudioContextValue,
  ExportStudioView,
  ChapterData,
  CharacterData,
  BookCreationMode,
} from './types';
import { isValidBookType } from '@/shared/config/book-types.config';
import type { ProviderBookData, RawSectionData } from '@/lib/illustration/providers';
import type { ImageReferenceSelection } from '@/components/shared/ImagePicker';

import { apiFetch } from '@/lib/api/apiFetch';
const ExportStudioContext = createContext<ExportStudioContextValue | null>(null);

interface ExportStudioProviderProps {
  bookId: string;
  enableIllustrations?: boolean;
  children: React.ReactNode;
}

export function ExportStudioProvider({
  bookId,
  enableIllustrations = true,
  children,
}: ExportStudioProviderProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const { selectedModel, selectedVoice, setSelectedVoice } = useTTSSelection();

  // Navigation state
  const [activeView, setActiveViewRaw] = useState<ExportStudioView>('chapters');
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);

  // Mobile master-detail-push state. Ignored on desktop (layout shows both columns).
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const enterDetail = useCallback(() => setMobileShowDetail(true), []);
  const exitDetail = useCallback(() => { setMobileShowDetail(false); setMobileBackOverride(null); }, []);

  // Detail views can register a back-step override so the single shell back button
  // navigates within the view instead of always exiting to the nav list.
  const [mobileBackOverride, setMobileBackOverride] = useState<(() => void) | null>(null);

  // Simple Mode — defaults to true; persisted per book in book_data.book.simpleMode
  const [simpleMode, setSimpleModeState] = useState(true);
  const simpleModeInitRef = useRef(false);
  const narratorVoiceInitRef = useRef(false);

  // Narrator style prompt — persisted per book in book_data.book.audioNarratorStylePrompt
  const [narratorStylePrompt, setNarratorStylePrompt] = useState<string | null>(null);
  const narratorStylePromptInitRef = useRef(false);

  // Wrap setActiveView so any nav-card tap pushes into detail on mobile.
  const setActiveView = useCallback((view: ExportStudioView) => {
    setActiveViewRaw(view);
    setMobileShowDetail(true);
  }, []);

  // Thumbnail reference selections (lifted here to survive view switches in DetailContainer)
  const [thumbnailRefIds, setThumbnailRefIds] = useState<string[]>([]);
  const [thumbnailCharRefs, setThumbnailCharRefs] = useState<ImageReferenceSelection[]>([]);

  // Cover reference selections (lifted here to survive view switches in DetailContainer)
  const [coverRefIds, setCoverRefIds] = useState<string[]>([]);
  const [coverCharRefs, setCoverCharRefs] = useState<ImageReferenceSelection[]>([]);

  // PDF Export hook
  const pdfExport = useExportPDF(bookId, {
    onJobComplete: (job) => {
      if (job.status === 'COMPLETED') {
        if (job.creditsDeducted !== undefined && job.creditsDeducted > 0) {
          // Fetch full quotaInfo (with creditsRemaining) from polling endpoint
          apiFetch(`/api/exports/${job.id}`).then(r => r.json()).then(data => {
            if (data.job?.quotaInfo) {
              toast.successWithQuota(t('export.pdfComplete', 'PDF export completed'), data.job.quotaInfo);
            } else {
              toast.successWithQuota(t('export.pdfComplete', 'PDF export completed'), {
                creditsUsed: job.creditsDeducted,
                costInDollars: job.costDollars,
              });
            }
          }).catch(() => {
            toast.successWithQuota(t('export.pdfComplete', 'PDF export completed'), {
              creditsUsed: job.creditsDeducted,
              costInDollars: job.costDollars,
            });
          });
        } else {
          toast.success(t('export.pdfComplete', 'PDF export completed'));
        }
      } else if (job.status === 'ERROR') {
        toast.error(job.errorMessage || t('export.pdfError', 'PDF export failed'));
      }
    },
  });

  // Section Audio hook
  const sectionAudio = useExportSectionAudio(bookId, {
    ttsConfig: {
      ttsModel: selectedModel,
      ttsVoice: selectedVoice,
    },
    onJobComplete: (job) => {
      if (job.status === 'COMPLETED' && job.creditsDeducted) {
        // Fetch full quotaInfo (with creditsRemaining) from polling endpoint
        apiFetch(`/api/exports/${job.id}`).then(r => r.json()).then(data => {
          if (data.job?.quotaInfo) {
            toast.successWithQuota(t('export.sectionAudioComplete', 'Section audio generated'), data.job.quotaInfo);
          } else {
            toast.successWithQuota(t('export.sectionAudioComplete', 'Section audio generated'), {
              creditsUsed: job.creditsDeducted,
            });
          }
        }).catch(() => {
          toast.successWithQuota(t('export.sectionAudioComplete', 'Section audio generated'), {
            creditsUsed: job.creditsDeducted,
          });
        });
      }
    },
  });

  // Book Audio hook
  const bookAudio = useExportBookAudio(bookId, {
    onJobComplete: (job) => {
      if (job.status === 'COMPLETED') {
        if (job.creditsDeducted && job.creditsDeducted > 0) {
          // Fetch full quotaInfo (with creditsRemaining) from polling endpoint
          apiFetch(`/api/exports/${job.id}`).then(r => r.json()).then(data => {
            if (data.job?.quotaInfo) {
              toast.successWithQuota(t('export.bookAudioComplete', 'Full book audio completed'), data.job.quotaInfo);
            } else {
              toast.successWithQuota(t('export.bookAudioComplete', 'Full book audio completed'), {
                creditsUsed: job.creditsDeducted,
                costInDollars: job.costDollars,
              });
            }
          }).catch(() => {
            toast.successWithQuota(t('export.bookAudioComplete', 'Full book audio completed'), {
              creditsUsed: job.creditsDeducted,
              costInDollars: job.costDollars,
            });
          });
        } else {
          toast.success(t('export.bookAudioComplete', 'Full book audio completed'));
        }
      } else if (job.status === 'ERROR') {
        toast.error(job.errorMessage || t('export.bookAudioError', 'Book audio failed'));
      }
    },
  });

  // EPUB Export hook
  const epubExport = useExportEPUB(bookId);

  // Adventure Mode hook (always rendered — card handles age-gate internally)
  const adventureExport = useAdventureExport({ bookId });

  // Illustration Export hook (only if enabled)
  const illustrationExport = useIllustrationExport({ bookId });

  // IllustrationDataProvider for mode-specific data access
  const { provider, isReady: isProviderReady } = useIllustrationDataProvider({
    bookId,
    bookData: illustrationExport.bookData as ProviderBookData | null,
    bookLanguage: illustrationExport.bookLanguage,
  });

  // Book creation mode from provider (unified detection)
  const bookCreationMode: BookCreationMode = provider?.mode ?? 'unknown';

  // Derive styleReferenceIds from illustration data, with series-level fallback
  // Series-level ensures consistency across episodes - Episode 2 inherits Episode 1's selection
  const styleReferenceIds =
    illustrationExport.illustration?.styleReferenceIds ??
    illustrationExport.seriesStyleReferenceIds ??
    [];

  // Extract worldId from bookData for series character image sharing
  const worldId = (illustrationExport.bookData as ProviderBookData | null)?.book?.worldId;

  // Multi-character illustrations hook (unified for all creation modes)
  // All modes now support multiple characters via unified extraction
  const characterIllustrationsHook = useCharacterIllustrations({
    bookId,
    bookLanguage: illustrationExport.bookLanguage,
    source: bookCreationMode === 'whiteboard-story' ? 'whiteboard' : bookCreationMode === 'book-creator' ? 'book-creator' : 'mira-cards',
    illustration: illustrationExport.illustration,
    saveIllustrationData: illustrationExport.saveIllustrationData,
    styleReferenceIds,
    worldId,
  });

  // Get protagonist info from the hook's flattened characters[0] (R40: raw
  // `IllustrationCharacter` no longer carries `image`/`visualDescription` —
  // those live on the entity + defaultRender, flattened by the hook).
  const primaryCharacter = characterIllustrationsHook.characters[0];
  const protagonistImageStoragePath = primaryCharacter?.image?.storagePath;
  const protagonistDescription = primaryCharacter?.visualDescription || primaryCharacter?.visualDescriptionEnglish;

  // Section Images hook (depends on illustration data)
  const sectionImagesHook = useSectionImages({
    bookId,
    sections: illustrationExport.sections,
    protagonistImageStoragePath,
    protagonistDescription,
    storyTitle: illustrationExport.storyTitle,
    // Full character data for multi-character moment generation (flattened with active outfits)
    characters: characterIllustrationsHook.characters,
    styleReferenceIds,
    illustration: illustrationExport.illustration || undefined,
    updateIllustration: illustrationExport.saveIllustrationData,
  });

  // Build characters array for moment extraction (id + name only). Source is
  // the hook's flattened characters so the name comes from the entity.
  const charactersForMoments = useMemo(() => {
    return characterIllustrationsHook.characters.map((char) => ({
      id: char.id,
      name: char.name,
    }));
  }, [characterIllustrationsHook.characters]);

  // Section Moments hook (for multi-image extraction)
  const sectionMomentsHook = useSectionMoments({
    bookId,
    sections: illustrationExport.sections,
    characters: charactersForMoments,
    storyTitle: illustrationExport.storyTitle,
    illustrationData: illustrationExport.illustration,
    saveIllustrationData: illustrationExport.saveIllustrationData,
  });

  // Moment Layout hook (for image selection and positioning)
  const momentLayoutHook = useMomentLayout({
    bookId,
    illustrationData: illustrationExport.illustration,
  });

  // All moment IDs for TTV prompt caching
  const allMomentIds = useMemo(() => {
    const result: Array<{ momentId: string; sectionId: string }> = [];
    const sections = illustrationExport.illustration?.sections;
    if (!sections) return result;
    for (const [sectionId, sectionData] of Object.entries(sections)) {
      if (!isSectionIllustration(sectionData)) continue;
      for (const moment of sectionData.moments || []) {
        result.push({ momentId: moment.id, sectionId });
      }
    }
    return result;
  }, [illustrationExport.illustration?.sections]);

  // Moment Videos hook (TTV generation)
  const momentVideosHook = useMomentVideos(bookId, { allMomentIds });

  // Sync moment image data after successful generation
  // Listen for section-image-completed events and update book_data
  useEffect(() => {
    const handleImageCompleted = async (event: CustomEvent<{
      sectionId: string;
      momentId?: string;
      bookId: string;
      jobId: string;
    }>) => {
      const { sectionId, momentId, bookId: eventBookId, jobId } = event.detail;

      // Only handle moment images for this book
      if (!momentId || eventBookId !== bookId) return;

      // Fetch the job data directly to get file_url (works for both Supabase + Google Drive)
      try {
        const response = await apiFetch(`/api/exports/${jobId}`);
        if (!response.ok) {
          logger.error('Failed to fetch job for moment image update', {
            context: 'ExportStudio',
            metadata: { jobId, status: response.status },
          });
          return;
        }

        const data = await response.json();
        if (!data.success || !data.job) {
          logger.error('Invalid job response', { context: 'ExportStudio', metadata: { jobId } });
          return;
        }

        const job = data.job;

        // Variants must never auto-set as current image — only base images can be current.
        // Users promote variants to base explicitly via "Set as Base" in CreateVariantModal.
        if (job.exportType === 'section-image-variant') {
          logger.debug('[ExportStudio] Variant completed — skipping auto-update of current image', {
            context: 'ExportStudio',
            metadata: { jobId, momentId, sectionId },
          });
          return;
        }

        // Post-Big-Bang: fileUrl is now a Google Drive download URL (https://),
        // which GDriveImage cannot resolve (https:// → null MediaRef → broken img).
        // Use mediaRef.fileId instead — GDriveImage wraps bare fileIds correctly.
        const fileId = job.mediaRef?.fileId;
        if (!fileId) {
          logger.error('Job has no mediaRef fileId', { context: 'ExportStudio', metadata: { jobId } });
          return;
        }

        // Update the moment in book_data with image data from job (base images only)
        await sectionMomentsHook.updateMomentImage(sectionId, momentId, {
          storagePath: job.imageStoragePath || job.metadata?.image?.storage_path || '',
          imageUrl: fileId,
          prompt: job.imagePrompt || job.metadata?.image?.prompt || '',
          generatedAt: job.completedAt || new Date().toISOString(),
        });

        logger.info('[ExportStudio] Moment imageUrl updated from job', {
          context: 'ExportStudio',
          metadata: { momentId, sectionId, jobId, fileId },
        });
      } catch (error) {
        logger.error('Failed to sync moment image', { context: 'ExportStudio', error: String(error) });
      }
    };

    const handler = handleImageCompleted as unknown as EventListener;
    window.addEventListener('section-image-completed', handler);

    return () => {
      window.removeEventListener('section-image-completed', handler);
    };
  }, [bookId, sectionMomentsHook]);

  // Listen for moment-image-swap events (from Image Swap feature)
  useEffect(() => {
    let isMounted = true;

    const handleMomentSwap = async (event: CustomEvent<{
      sectionId: string;
      momentId: string;
      imageData: {
        storagePath: string;
        imageUrl: string;
        prompt: string;
        generatedAt: string;
      };
    }>) => {
      if (!isMounted) return;

      const { sectionId, momentId, imageData } = event.detail;

      try {
        // Update the moment in book_data with the swapped image
        await sectionMomentsHook.updateMomentImage(sectionId, momentId, {
          storagePath: imageData.storagePath,
          imageUrl: imageData.imageUrl,
          prompt: imageData.prompt,
          generatedAt: imageData.generatedAt,
        });
      } catch (error) {
        logger.error('Failed to swap moment image', { context: 'ExportStudio', error: String(error) });
        throw error;
      }
    };

    const handler = handleMomentSwap as unknown as EventListener;
    window.addEventListener('moment-image-swap', handler);

    return () => {
      isMounted = false;
      window.removeEventListener('moment-image-swap', handler);
    };
  }, [sectionMomentsHook]);

  // Select chapter handler
  const selectChapter = useCallback((chapterId: string) => {
    setSelectedChapterId(chapterId);
    setActiveView('chapters');
  }, []);

  // Style references handler (max 1)
  // Dual-write: save to book_data.illustration AND series_data (if series exists)
  // This ensures episode consistency - all episodes inherit series-level style references
  const setStyleReferenceIds = useCallback(
    async (ids: string[]) => {
      const styleRefIds = ids.length > 0 ? ids : undefined;

      // Save to book_data.illustration
      await illustrationExport.saveIllustrationData({
        styleReferenceIds: styleRefIds,
      });

      // Also save to series_data if this book belongs to a series
      // This ensures future episodes inherit these style references
      if (illustrationExport.seriesId) {
        try {
          await apiClient.patch(`/api/series/${illustrationExport.seriesId}/data`, {
            styleReferenceIds: styleRefIds ?? [],
          });
        } catch (error) {
          logger.warn('[ExportStudio] Failed to save style references to series', {
            context: 'ExportStudioContext.setStyleReferenceIds',
            metadata: { seriesId: illustrationExport.seriesId, error: String(error) },
          });
        }
      }
    },
    [illustrationExport]
  );

  // Build chapters data (combining section info with image/audio status)
  const chapters: ChapterData[] = useMemo(() => {
    return illustrationExport.sections.map((section, index) => {
      const sectionId = section.id;
      const imageStatus = sectionImagesHook.sectionStatuses.find(
        (s) => s.sectionId === sectionId
      ) || null;
      const audioStatus = sectionAudio.getSectionStatus(sectionId);
      const audioJob = sectionAudio.getJobStatus(sectionId);

      // Use provider for mode-specific content check
      const hasContent = provider
        ? provider.sectionHasContent(section as RawSectionData)
        : !!(section as RawSectionData).selectedDraft?.content;

      return {
        id: sectionId,
        index,
        name: section.name,
        hasContent,
        imageStatus,
        hasAudio: audioStatus?.hasAudio || false,
        audioMediaRef: audioStatus?.mediaRef ?? null,
        audioDurationMs: audioStatus?.lastExport?.audioDurationMs || undefined,
        isAudioGenerating: audioJob?.status === 'PENDING' || audioJob?.status === 'PROCESSING',
        audioError: audioJob?.status === 'ERROR' ? audioJob.errorMessage : undefined,
        characterCount: audioStatus?.characterCount || 0,
        // Audio metadata for regenerate logic and display
        audioContentChanged: audioStatus?.contentChanged || false,
        audioExpiresAt: audioStatus?.lastExport?.expiresAt || undefined,
        audioExportedVoice: audioStatus?.lastExport?.ttsVoice || undefined,
        audioExportedStylePrompt: audioStatus?.lastExport?.ttsStylePrompt || undefined,
        // AM03: full ttsAudio for the MasterButton state machine.
        ttsAudio: audioStatus?.ttsAudio ?? null,
      };
    });
  }, [illustrationExport.sections, sectionImagesHook.sectionStatuses, sectionAudio, provider]);

  // Build characters data from useCharacterIllustrations hook (has refreshed URLs!)
  // All workflows now use the unified characters[] array via useCharacterIllustrations
  const characters: CharacterData[] = useMemo(() => {
    if (!enableIllustrations) return [];

    // Use characters from characterIllustrationsHook - these have refreshed URLs
    const hookCharacters = characterIllustrationsHook.characters;
    if (!hookCharacters || hookCharacters.length === 0) return [];

    return hookCharacters.map((char, index) => ({
      id: char.id,
      name: char.name || (index === 0 ? t('export.protagonist', 'Protagonist') : `Character ${index + 1}`),
      description: char.details?.appearance || char.visualDescription?.substring(0, 100) || '',
      // Check both imageUrl and storagePath - storagePath means image exists even if URL needs refresh
      hasImage: !!(char.image?.imageUrl || char.image?.storagePath),
      imageUrl: char.image?.imageUrl,
      isGenerating: char.isGenerating,
      error: char.error,
    }));
  }, [enableIllustrations, characterIllustrationsHook.characters, t]);

  // Compute stats
  const stats = useMemo(() => {
    const chaptersWithImages = sectionImagesHook.sectionStatuses.filter(
      (s) => s.hasImage
    ).length;
    const chaptersWithAudio = sectionAudio.summary.sectionsWithAudio;
    const charactersWithImages = characters.filter((c) => c.hasImage).length;

    return {
      totalChapters: chapters.length,
      chaptersWithImages,
      chaptersWithAudio,
      totalCharacters: characters.length,
      charactersWithImages,
    };
  }, [chapters.length, sectionImagesHook.sectionStatuses, sectionAudio.summary, characters]);

  // Auto-select first chapter if none selected
  React.useEffect(() => {
    if (!selectedChapterId && chapters.length > 0) {
      setSelectedChapterId(chapters[0].id);
    }
  }, [selectedChapterId, chapters]);

  // Init simpleMode from book_data.book.simpleMode once bookData has loaded
  useEffect(() => {
    if (illustrationExport.isLoadingBook) return;
    if (simpleModeInitRef.current) return;
    simpleModeInitRef.current = true;
    const stored = (illustrationExport.bookData as Record<string, unknown> | null)?.book as Record<string, unknown> | undefined;
    const storedSimpleMode = stored?.simpleMode;
    const isSimple = typeof storedSimpleMode === 'boolean' ? storedSimpleMode : true;
    setSimpleModeState(isSimple);
    if (isSimple) setActiveViewRaw('book-audio');

    // Auto-Init Reveal-Pattern (mirrors `setSimpleMode` callback): if the
    // user lands directly in Advanced (because their previous session
    // persisted `simpleMode: false`) AND the illustration flow has never
    // been started for this book version (no chars in book_data — true
    // after a regenerate-cleanup), kick off the Visual-extract just like
    // a manual simple→advanced toggle would. Without this, after a
    // Whiteboard "Story neu erstellen" the user lands in Advanced with
    // `chars.length === 0` and `isStarted === false`, but the trigger
    // gate in CharacterDetail only renders a button — the use cases
    // never auto-fire even though they would on a manual mode toggle.
    if (
      !isSimple &&
      enableIllustrations &&
      !illustrationExport.isStarted &&
      !illustrationExport.isStarting
    ) {
      void illustrationExport.startIllustrationFlow();
    }
  }, [
    illustrationExport.isLoadingBook,
    illustrationExport.bookData,
    enableIllustrations,
    illustrationExport.isStarted,
    illustrationExport.isStarting,
    illustrationExport.startIllustrationFlow,
  ]);

  // Init narrator voice in TTSSelectionContext from book_data.book.audioNarratorVoice
  useEffect(() => {
    if (illustrationExport.isLoadingBook) return;
    if (narratorVoiceInitRef.current) return;
    narratorVoiceInitRef.current = true;
    const stored = (illustrationExport.bookData as Record<string, unknown> | null)?.book as Record<string, unknown> | undefined;
    const narratorVoice = stored?.audioNarratorVoice;
    if (typeof narratorVoice === 'string' && narratorVoice) {
      setSelectedVoice(narratorVoice);
    }
  }, [illustrationExport.isLoadingBook, illustrationExport.bookData, setSelectedVoice]);

  // Init narrator style prompt from book_data.book.audioNarratorStylePrompt
  useEffect(() => {
    if (illustrationExport.isLoadingBook) return;
    if (narratorStylePromptInitRef.current) return;
    narratorStylePromptInitRef.current = true;
    const stored = (illustrationExport.bookData as Record<string, unknown> | null)?.book as Record<string, unknown> | undefined;
    const prompt = stored?.audioNarratorStylePrompt;
    if (typeof prompt === 'string' && prompt) {
      setNarratorStylePrompt(prompt);
    }
  }, [illustrationExport.isLoadingBook, illustrationExport.bookData]);

  const setSimpleMode = useCallback(async (value: boolean) => {
    setSimpleModeState(value);
    if (value && activeView !== 'book-audio' && activeView !== 'pdf') {
      setActiveViewRaw('book-audio');
    }

    // Auto-Init Reveal-Pattern (schema-split): when the user flips to
    // Advanced for the first time and the illustration flow has never
    // been started, kick off the Visual-extract automatically. The
    // ExportStudioShell uses `isAutoInitializing` to hide the cards
    // behind the AutoInitOverlay until the extraction finishes.
    if (
      !value &&
      enableIllustrations &&
      !illustrationExport.isStarted &&
      !illustrationExport.isStarting
    ) {
      // Fire-and-forget — startIllustrationFlow swallows its own errors,
      // surfaces them via extractionError, and resets isStarting in finally.
      void illustrationExport.startIllustrationFlow();
    }

    try {
      await apiFetch(`/api/books/${bookId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book: { simpleMode: value } }),
      });
    } catch (error) {
      logger.error('[ExportStudioContext] Failed to persist simpleMode', {
        context: 'ExportStudioContext.setSimpleMode',
        metadata: { error: error instanceof Error ? error.message : 'Unknown' },
      });
    }
  }, [
    bookId,
    activeView,
    enableIllustrations,
    illustrationExport.isStarted,
    illustrationExport.isStarting,
    illustrationExport.startIllustrationFlow,
  ]);

  // Reveal-Pattern flag: hide all Advanced-mode cards behind the
  // AutoInitOverlay while the extraction is in flight (or being
  // resumed after a page reload).
  const isAutoInitializing = useMemo(() => {
    if (simpleMode) return false;
    if (!enableIllustrations) return false;
    return illustrationExport.isStarting && !illustrationExport.isStarted;
  }, [simpleMode, enableIllustrations, illustrationExport.isStarting, illustrationExport.isStarted]);

  const retryAutoInit = useCallback(() => {
    if (illustrationExport.isStarting) return;
    void illustrationExport.startIllustrationFlow();
  }, [illustrationExport.isStarting, illustrationExport.startIllustrationFlow]);

  const contextValue: ExportStudioContextValue = useMemo(
    () => ({
      bookId,
      bookLanguage: illustrationExport.bookLanguage || 'de',
      bookCreationMode,
      bookType: (() => {
        const b = (illustrationExport.bookData as Record<string, unknown> | null)
          ?.book as Record<string, unknown> | undefined;
        const t = b?.bookType;
        return typeof t === 'string' && isValidBookType(t) ? t : null;
      })(),
      isBootstrapping: illustrationExport.isLoadingBook,
      reloadBookData: illustrationExport.reloadBookData,
      activeView,
      selectedChapterId,
      setActiveView,
      selectChapter,
      mobileShowDetail,
      enterDetail,
      exitDetail,
      mobileBackOverride,
      setMobileBackOverride,
      enableIllustrations,
      simpleMode,
      setSimpleMode,
      isAutoInitializing,
      retryAutoInit,
      narratorStylePrompt,
      setNarratorStylePrompt,
      pdfExport,
      sectionAudio,
      bookAudio,
      epubExport,
      adventure: adventureExport,
      illustration: {
        isStarted: illustrationExport.isStarted,
        isStarting: illustrationExport.isStarting,
        isLoadingBook: illustrationExport.isLoadingBook,
        startIllustrationFlow: illustrationExport.startIllustrationFlow,
        protagonistCharacter: illustrationExport.protagonistCharacter,
        isExtractingProtagonist: illustrationExport.isExtractingProtagonist,
        extractionPhase: illustrationExport.extractionPhase,
        extractionError: illustrationExport.extractionError,
        illustrationData: illustrationExport.illustration,
        saveIllustrationData: illustrationExport.saveIllustrationData,
        updateMomentLayoutInMemory: illustrationExport.updateMomentLayoutInMemory,
        storyTitle: illustrationExport.storyTitle,
        storyContext: provider?.getStoryContext() ?? null,
        styleReferenceIds,  // Uses series-level fallback (defined above)
        setStyleReferenceIds,
      },
      sectionImages: {
        sectionStatuses: sectionImagesHook.sectionStatuses,
        handleGenerateMoment: sectionImagesHook.handleGenerateMoment,
        updateMomentAspectRatio: sectionImagesHook.updateMomentAspectRatio,
        swapMomentImage: sectionImagesHook.swapMomentImage,
        regenerateMomentPrompt: sectionImagesHook.regenerateMomentPrompt,
        generateVariant: sectionImagesHook.generateVariant,
        generateMaskingVariant: sectionImagesHook.generateMaskingVariant,
        generateAnimationVariants: sectionImagesHook.generateAnimationVariants,
        generateSingleAnimationStep: sectionImagesHook.generateSingleAnimationStep,
        deleteMomentImage: sectionImagesHook.deleteMomentImage,
        deleteVariant: sectionImagesHook.deleteVariant,
        clearError: sectionImagesHook.clearError,
        isMomentGenerating: sectionImagesHook.isMomentGenerating,
        getMomentError: sectionImagesHook.getMomentError,
        hasProtagonistImage: sectionImagesHook.hasProtagonistImage,
        isAnyGenerating: sectionImagesHook.isAnyGenerating,
        waitForJobCompletion: sectionImagesHook.waitForJobCompletion,
      },
      sectionMoments: sectionMomentsHook,
      momentLayout: momentLayoutHook,
      momentVideos: momentVideosHook,
      updateMomentAspectRatio: sectionImagesHook.updateMomentAspectRatio,
      characterIllustrations: characterIllustrationsHook,
      sections: illustrationExport.sections,
      chapters,
      characters,
      thumbnailRefIds,
      setThumbnailRefIds,
      thumbnailCharRefs,
      setThumbnailCharRefs,
      coverRefIds,
      setCoverRefIds,
      coverCharRefs,
      setCoverCharRefs,
      stats,
    }),
    [
      bookId,
      bookCreationMode,
      activeView,
      selectedChapterId,
      selectChapter,
      setActiveView,
      mobileShowDetail,
      enterDetail,
      exitDetail,
      mobileBackOverride,
      setMobileBackOverride,
      enableIllustrations,
      simpleMode,
      setSimpleMode,
      isAutoInitializing,
      retryAutoInit,
      narratorStylePrompt,
      setNarratorStylePrompt,
      pdfExport,
      sectionAudio,
      bookAudio,
      epubExport,
      adventureExport,
      illustrationExport,
      provider,
      styleReferenceIds,
      setStyleReferenceIds,
      sectionImagesHook,
      sectionMomentsHook,
      momentLayoutHook,
      momentVideosHook,
      characterIllustrationsHook,
      chapters,
      characters,
      thumbnailRefIds,
      thumbnailCharRefs,
      coverRefIds,
      coverCharRefs,
      stats,
    ]
  );

  return (
    <ExportStudioContext.Provider value={contextValue}>
      {children}
    </ExportStudioContext.Provider>
  );
}

export function useExportStudio(): ExportStudioContextValue {
  const context = useContext(ExportStudioContext);
  if (!context) {
    throw new Error('useExportStudio must be used within ExportStudioProvider');
  }
  return context;
}
