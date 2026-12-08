/**
 * ChapterDetail Component
 *
 * Detail view for a selected chapter.
 * Shows stacked rows: Audio on top, Images below.
 *
 * Multi-Image Feature:
 * - "Extract Moments" button to extract visual scenes from section
 * - Placeholder thumbnails with generate buttons for each moment
 * - Click on generated image to preview
 */

'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  Image,
  Volume2,
  Loader2,
  CheckCircle,
  Clock,
  AlertCircle,
  RefreshCw,
  Play,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Sparkles,
  ImageIcon,
  Info,
  Layers,
  FileText,
  Film,
  Copy,
  Trash2,
  ImagePlus,
  Upload,
  Users,
  MapPin,
  Link2,
  Pencil,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useExportStudio } from '../ExportStudioContext';
import { ImageActionMenu, type ImageActionMenuItem } from '../shared/ImageActionMenu';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { IconButton } from '@/components/design-system/IconButton';
import { Button } from '@/components/design-system/Button';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { GDriveAudio } from '@/components/shared/GDriveAudio';
import { MasterButton, AudioComparePlayer } from '@/components/shared/AudioMastering';
import { pickComparePair } from '@/lib/services/audio-mastering';
import { getCharacterColorById, getLocationColorById } from '@/lib/config/illustration';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { ImagePreviewModal } from '@/components/shared/sidepanel/IllustrationExport/ImagePreviewModal';
import { ImageSwapModal, type ImageSwapData } from '@/components/shared/sidepanel/IllustrationExport/ImageSwapModal';
import { CreateVariantModal, type CreateVariantData, type CreateAnimationVariantData, type CreateMaskingVariantData } from '@/components/shared/sidepanel/IllustrationExport/CreateVariantModal';
import { useAvailableMomentImageOptions } from '@/lib/hooks/illustration/useAvailableMomentImageOptions';
import { ExpirationBadge } from '@/components/shared/ExpirationBadge';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import { isSectionIllustration, getSceneLocation } from '@/shared/types/tti.moment.helpers';
import { countWords } from '@/lib/utils/textAnalysis';
import { getTTICreditsPerImage } from '@/lib/tti/ttiQuota';
import type { SectionMoment, MomentDensity } from '@/shared/types/tti.moment.types';
import { AspectRatioToggle } from '@/components/shared/sidepanel/IllustrationExport/AspectRatioToggle';
import { MomentDensityExtractButton } from './MomentDensityExtractButton';
import { BookImagePickerModal, type BookImagePickerResult } from './BookImagePickerModal';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { ContentDialog } from '@/components/shared/ContentDialog';
import { MomentPromptEditModal } from '../components/MomentPromptEditModal';
import { MomentMetadataModal } from '../components/MomentMetadataModal';
import { TTVConfirmModal } from '../components/TTVConfirmModal';
import { VideoPreviewModal } from '../components/VideoPreviewModal';
import { VideoSwapModal, type VideoSwapData } from '../components/VideoSwapModal';
import type { VeoModel, VideoDuration, VideoAspectRatio } from '@/lib/ttv/types';
import type { GeneratePromptInput } from '@/lib/hooks/exports/useMomentVideos';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { TTIModelSelectorModal } from '@/components/shared/sidepanel/IllustrationExport/TTIModelSelectorModal';
import { MomentRefImageModal, type MomentRefSelection } from '@/components/shared/sidepanel/IllustrationExport/MomentRefImageModal';
import { useTTIModelSelection } from '@/lib/hooks/illustration/useTTIModelSelection';
import { useImageUpload } from '@/lib/hooks/illustration/useImageUpload';
import { MultiVoiceEditor as VoiceAssignmentEditor } from '@/components/shared/MultiVoiceEditor';
import { TTSVoiceSelectorSendButton } from '@/components/shared/TTSVoiceSelector';
import { NarratorStylePromptDialog } from '@/components/shared/voice/NarratorStylePromptDialog';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { apiClient } from '@/lib/services/api.client';
import { InlineEditTitle } from '@/components/design-system/InlineEditTitle';

import { apiFetch } from '@/lib/api/apiFetch';
// Format credits with thousands separator
const formatCredits = (credits: number) => credits.toLocaleString('en-US');

/** Info button with metadata tooltip — shared between with-image and placeholder moment views */
function MomentTooltipContent({
  moment,
  characterNames,
  refMomentTitles,
  sceneLocationName,
}: {
  moment: SectionMoment;
  characterNames: string[];
  refMomentTitles: Record<string, string>;
  sceneLocationName?: string;
}) {
  return (
    <>
      {moment.sceneLocationId && (
        <div className="flex items-center gap-1 text-cyan-600 dark:text-cyan-400">
          <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
          <span className="truncate">{sceneLocationName ?? moment.sceneLocationId}</span>
        </div>
      )}
      {moment.mood && (
        <div className="text-text-secondary truncate">
          <span className="text-text-muted">Mood:</span> {moment.mood}
        </div>
      )}
      {characterNames.length > 0 && (
        <div className="text-text-secondary truncate">
          <span className="text-text-muted">Characters:</span> {characterNames.join(', ')}
        </div>
      )}
      {moment.description && (
        <p className="text-text-muted line-clamp-2">{moment.description}</p>
      )}
      {moment.sceneElements && moment.sceneElements.length > 0 && (
        <div className="flex items-center gap-1 text-text-secondary">
          <Layers className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span>{moment.sceneElements.length} scene elements</span>
        </div>
      )}
      {moment.visualElements && moment.visualElements.length > 0 && (
        <div className="text-text-secondary truncate">
          <span className="text-text-muted">Visual:</span> {moment.visualElements.join(', ')}
        </div>
      )}
      {moment.refMoments && moment.refMoments.length > 0 && (
        <div className="text-violet-600 dark:text-violet-400 space-y-0.5">
          {moment.refMoments.map((ref) => (
            <div key={ref.momentId} className="flex items-center gap-1">
              <Link2 className="w-2.5 h-2.5 flex-shrink-0" />
              <span className="truncate">{refMomentTitles[ref.momentId] || 'Linked moment'}</span>
            </div>
          ))}
        </div>
      )}
      {moment.optimizedPrompt && (
        <div className="flex items-center gap-1 text-text-secondary">
          <FileText className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span>Prompt ready</span>
        </div>
      )}
    </>
  );
}

function MomentInfoButton({
  moment,
  characterNames,
  refMomentTitles,
  sceneLocationName,
  alwaysVisible,
  onClickInfo,
}: {
  moment: SectionMoment;
  characterNames: string[];
  refMomentTitles: Record<string, string>;
  sceneLocationName?: string;
  alwaysVisible?: boolean;
  onClickInfo: () => void;
}) {
  return (
    <div className="absolute -top-2 -left-2 z-10">
      <RichTooltip
        className="w-48"
        content={<MomentTooltipContent moment={moment} characterNames={characterNames} refMomentTitles={refMomentTitles} sceneLocationName={sceneLocationName} />}
      >
        <div
          className={`w-6 h-6 flex items-center justify-center
                     bg-panel border border-border rounded-full shadow-md cursor-pointer
                     transition-opacity
                     ${alwaysVisible ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
          onClick={(e) => {
            e.stopPropagation();
            onClickInfo();
          }}
        >
          <Info className="w-3 h-3 text-text-secondary" />
        </div>
      </RichTooltip>
    </div>
  );
}

export function ChapterDetail() {
  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const { confirmAsync } = useConfirmDialog();
  const { isAdmin } = useUserRole();
  const {
    bookId,
    bookLanguage,
    chapters,
    selectedChapterId,
    selectChapter,
    sectionImages,
    sectionMoments,
    sectionAudio,
    enableIllustrations,
    illustration,
    characters,
    characterIllustrations,
    sections,
    momentVideos,
    reloadBookData,
    narratorStylePrompt,
    setNarratorStylePrompt,
    bookType,
  } = useExportStudio();

  // Find selected chapter
  const selectedChapter = chapters.find((c) => c.id === selectedChapterId);
  const currentIndex = chapters.findIndex((c) => c.id === selectedChapterId);

  // Audio player for this section — `audioMediaRef` is the canonical shape,
  // resolved via the shared blob-cache. The `<audio>` element plays the blob
  // URL only, so no Railway egress (see STORAGE-ARCHITECTURE.md).
  const chapterAudioRef = selectedChapter?.audioMediaRef ?? null;

  // AM04: A/B compare player — only renders when BOTH the original and
  // the mastered file exist. The pair is recomputed cheaply per render
  // (pickComparePair is pure); state lives here so toggling it doesn't
  // tear down/rebuild the player when the chapter list re-renders.
  const comparePair = pickComparePair(selectedChapter?.ttsAudio);
  const hasComparePair = !!(comparePair.original && comparePair.mastered);
  const [compareOpen, setCompareOpen] = useState(false);

  // TTS selection for voice comparison, cost estimation, and single-voice regenerate
  const { selectedVoice, ttsModels, getVoicesForModel, estimateCredits } = useTTSSelection();

  // Image preview modal state
  const [previewMoment, setPreviewMoment] = useState<SectionMoment | null>(null);

  // Image swap modal state
  const [swapMoment, setSwapMoment] = useState<{ sectionId: string; moment: SectionMoment } | null>(null);
  const [isSwapping, setIsSwapping] = useState(false);

  // Create variant modal state
  const [variantMoment, setVariantMoment] = useState<{ sectionId: string; moment: SectionMoment } | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);

  // Video preview modal state
  const [videoPreviewMoment, setVideoPreviewMoment] = useState<SectionMoment | null>(null);

  // Video swap modal state
  const [videoSwapMoment, setVideoSwapMoment] = useState<{ sectionId: string; moment: SectionMoment } | null>(null);
  const [isVideoSwapping, setIsVideoSwapping] = useState(false);

  // Book image picker modal state (for assigning existing images to moments without images)
  const [pickImageForMoment, setPickImageForMoment] = useState<{ sectionId: string; momentId: string } | null>(null);
  const [isAssigningImage, setIsAssigningImage] = useState(false);

  // Aspect ratio state per moment (momentId → aspectRatio)
  const [momentAspectRatios, setMomentAspectRatios] = useState<Record<string, string>>({});

  // Moment metadata modal state
  const [metadataMoment, setMetadataMoment] = useState<SectionMoment | null>(null);
  const [ttiPreviewRefreshSignal, setTtiPreviewRefreshSignal] = useState(0);

  // Content dialog state
  const { dialogState, openContentViewer, closeContentViewer } = useContentDialog();
  const [contentOverrides, setContentOverrides] = useState<Record<string, string>>({});

  // Prompt edit modal state (tracks which moment's prompt is being edited)
  const [promptEditMoment, setPromptEditMoment] = useState<SectionMoment | null>(null);

  // TTI/TTV mode toggle: 'tti' (images) or 'ttv' (video)
  type MediaMode = 'tti' | 'ttv';
  const [mediaMode, setMediaMode] = useState<MediaMode>('tti');

  // TTV confirm modal state
  const [ttvConfirmMoment, setTtvConfirmMoment] = useState<SectionMoment | null>(null);

  // TTI model selection
  const { ttiModels, defaultModel, getCreditsForModel } = useTTIModelSelection();
  const [pendingMoment, setPendingMoment] = useState<{ moment: SectionMoment; altKey: boolean; momentRefs?: MomentRefSelection[]; momentStyleRef?: MomentRefSelection; momentMoodRef?: MomentRefSelection; momentRefMode?: 'mood' | 'style' | 'scene' } | null>(null);
  // Pending variant selection (shown after CreateVariantModal to choose model)
  const [pendingVariant, setPendingVariant] = useState<{
    sectionId: string;
    moment: SectionMoment;
    data: CreateVariantData | CreateAnimationVariantData | CreateMaskingVariantData;
    type: 'single' | 'animation' | 'masking'
  } | null>(null);

  // Moment ref image selection (shown before TTI model selector)
  const [momentRefPending, setMomentRefPending] = useState<{ moment: SectionMoment; altKey: boolean } | null>(null);

  // Voice Assignment Editor state
  const [showVoiceAssignmentEditor, setShowVoiceAssignmentEditor] = useState(false);

  // Narrator style prompt dialog state (gear icon next to single-voice picker)
  const [stylePromptOpen, setStylePromptOpen] = useState(false);

  // Image upload
  const { uploadMomentImage, isUploading, uploadingMomentId } = useImageUpload();
  const uploadFileInputRef = React.useRef<HTMLInputElement>(null);
  const [uploadTargetMoment, setUploadTargetMoment] = useState<SectionMoment | null>(null);

  // Helper: Get Tailwind aspect ratio class for a moment
  const getAspectRatioClass = (momentId: string, moment: SectionMoment): string => {
    const aspectRatio = momentAspectRatios[momentId] || moment.aspectRatio || moment.image?.aspectRatio || '16:9';

    switch (aspectRatio) {
      case '16:9': return 'aspect-video';      // Tailwind built-in (16/9)
      case '9:16': return 'aspect-[9/16]';     // Portrait
      case '4:3': return 'aspect-[4/3]';       // Landscape
      case '3:4': return 'aspect-[3/4]';       // Portrait
      case '1:1':
      default: return 'aspect-square';         // Square
    }
  };

  // Get moments for the selected chapter from illustration data
  const chapterMoments: SectionMoment[] = useMemo(() => {
    if (!selectedChapter) return [];
    const sectionData = illustration.illustrationData?.sections?.[selectedChapter.id];
    if (sectionData && isSectionIllustration(sectionData)) {
      return sectionData.moments || [];
    }
    return [];
  }, [selectedChapter, illustration.illustrationData]);

  const hasMoments = chapterMoments.length > 0;
  const momentsWithImages = chapterMoments.filter((m) => !!m.image?.imageUrl);
  const isExtracting = selectedChapter ? sectionMoments.isExtracting(selectedChapter.id) : false;
  const isDiscovering = selectedChapter ? sectionMoments.isDiscovering(selectedChapter.id) : false;

  // Cross-section catalog of all moment images (base + variants), driven by a
  // single batch-history fetch. Powers both the picker-shaped reference list
  // for the variant context modal and the raw moment list used elsewhere.
  const {
    momentImageOptions: availableMomentsForImageRef,
    allMomentsWithImages,
    hasAnyBookImages,
  } = useAvailableMomentImageOptions({
    bookId,
    illustrationData: illustration.illustrationData,
    chapters,
  });

  // All moments grouped by sectionId (for ID-based ref lookup in metadata modal)
  const allSectionMoments = useMemo(() => {
    const sections = illustration.illustrationData?.sections;
    if (!sections) return {};
    const result: Record<string, Array<{ id: string; title: string }>> = {};
    for (const chapter of chapters) {
      const sectionData = sections[chapter.id];
      if (sectionData && isSectionIllustration(sectionData)) {
        result[chapter.id] = (sectionData.moments || []).map((m) => ({ id: m.id, title: m.title }));
      }
    }
    return result;
  }, [chapters, illustration.illustrationData]);

  // Distinct camera perspectives / moods across all moments for combobox suggestions
  const { availableCameraPerspectives, availableMoods } = useMemo(() => {
    const perspSet = new Set<string>();
    const moodSet = new Set<string>();
    const sections = illustration.illustrationData?.sections;
    if (sections) {
      for (const sd of Object.values(sections)) {
        if (sd && isSectionIllustration(sd)) {
          for (const m of sd.moments || []) {
            if (m.cameraPerspective?.trim()) perspSet.add(m.cameraPerspective.trim());
            if (m.mood?.trim()) moodSet.add(m.mood.trim());
          }
        }
      }
    }
    return {
      availableCameraPerspectives: Array.from(perspSet).sort(),
      availableMoods: Array.from(moodSet).sort(),
    };
  }, [illustration.illustrationData]);

  // All scene locations for manual reassignment dropdown
  const availableLocations = useMemo(() => {
    const locs = illustration.illustrationData?.locations;
    if (!locs) return [];
    return Object.values(locs)
      .map((l) => ({ id: l.id, name: l.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [illustration.illustrationData]);

  // Voice name lookup
  const getVoiceName = (voiceId: string | null | undefined): string | null => {
    if (!voiceId) return null;
    for (const model of ttsModels) {
      const voices = getVoicesForModel(model.modelName);
      const voice = voices.find((v) => v.id === voiceId);
      if (voice) return voice.name;
    }
    const parts = voiceId.split('-');
    return parts.length >= 3 ? parts.slice(2).join('-') : voiceId;
  };

  const handleSaveChapterTitle = useCallback(async (newName: string) => {
    if (!selectedChapter) return;
    await apiClient.patch(`/api/books/${bookId}/sections/rename-title`, {
      sectionIndex: selectedChapter.index,
      newTitle: newName,
    });
    await reloadBookData();
    window.dispatchEvent(new CustomEvent('section-title-renamed', { detail: { bookId } }));
  }, [selectedChapter?.index, bookId, reloadBookData]);

  if (!selectedChapter) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        {t('export.selectChapter', 'Select a chapter from the list')}
      </div>
    );
  }

  // Navigation
  const canGoPrev = currentIndex > 0;
  const canGoNext = currentIndex < chapters.length - 1;
  const handlePrev = () => canGoPrev && selectChapter(chapters[currentIndex - 1].id);
  const handleNext = () => canGoNext && selectChapter(chapters[currentIndex + 1].id);

  // Moment actions
  const handleExtractMoments = async (density?: MomentDensity) => {
    await sectionMoments.extractMoments(selectedChapter.id, density);
  };

  const handleDiscoverMoment = async () => {
    await sectionMoments.discoverMoment(selectedChapter.id);
  };

  const handleGenerateMomentImage = (moment: SectionMoment, ttiModel?: string, momentRefs?: MomentRefSelection[], altKey = false, momentStyleRef?: MomentRefSelection, momentMoodRef?: MomentRefSelection) => {
    // Get aspect ratio for this moment (from state or moment data or default to 1:1)
    const aspectRatio = momentAspectRatios[moment.id] || moment.aspectRatio || moment.image?.aspectRatio || '16:9';

    // Resolve the scene location at click-time from the live context value.
    // This avoids the stale-closure issue where illustration?.locations inside
    // useSectionImages.handleGenerateMoment may not yet reflect the latest persistentElements.
    const targetLocation = illustration.illustrationData
      ? getSceneLocation(moment, illustration.illustrationData.locations)
      : undefined;

    // Shift+Click forces re-generation. Alt+Shift+Click triggers dry mode.
    sectionImages.handleGenerateMoment(
      selectedChapter.id,
      moment.id,
      moment.description,
      {
        characterIds: moment.characterIds,
        visualElements: moment.visualElements,
        mood: moment.mood,
        aspectRatio,
        dry: altKey, // Alt+Click triggers dry mode
        // Reuse existing optimized prompt if available (saves credits on regeneration)
        existingOptimizedPrompt: moment.optimizedPrompt,
        // Save the optimized prompt for future regenerations
        onOptimizedPromptGenerated: async (optimizedPrompt: string) => {
          await sectionMoments.updateMomentOptimizedPrompt(
            selectedChapter.id,
            moment.id,
            optimizedPrompt
          );
        },
        // TTI model selection
        ...(ttiModel && { ttiModel }),
        // Moment reference images for cross-moment consistency (up to 3)
        ...(momentRefs && momentRefs.length > 0 && {
          momentRefs: momentRefs.map((ref) => ({
            storagePath: ref.storagePath,
            imageUrl: ref.imageUrl,
            sourceMomentId: ref.sourceMomentId,
          })),
        }),
        // Moment style reference image for style anchoring (max 1)
        ...(momentStyleRef && {
          momentStyleRef: {
            storagePath: momentStyleRef.storagePath,
            imageUrl: momentStyleRef.imageUrl,
            sourceMomentId: momentStyleRef.sourceMomentId,
          },
        }),
        // Moment mood reference image — color/light mood only (max 1)
        ...(momentMoodRef && {
          momentMoodRef: {
            storagePath: momentMoodRef.storagePath,
            imageUrl: momentMoodRef.imageUrl,
            sourceMomentId: momentMoodRef.sourceMomentId,
          },
        }),
        // Pre-resolved location (avoids stale-closure in useCallback)
        ...(targetLocation && { targetLocation }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any
    );
  };

  /** Proceed to model selector modal after moment ref step. Always opens the
   *  modal — it surfaces reference-image preview, generation-preview and
   *  credit cost in addition to model choice, even when only one model is
   *  available. */
  const proceedAfterMomentRef = (moment: SectionMoment, momentRefs?: MomentRefSelection[], altKey = false, momentStyleRef?: MomentRefSelection, momentMoodRef?: MomentRefSelection, momentRefMode?: 'mood' | 'style' | 'scene') => {
    if (ttiModels.length > 0) {
      setPendingMoment({ moment, altKey, momentRefs, momentStyleRef, momentMoodRef, momentRefMode });
    }
  };

  /** Intercept generate click: show moment ref modal if images exist, then model selector */
  const handleMomentGenerateClick = (moment: SectionMoment, altKey = false) => {
    // Check if there are other moments with images across ALL sections (for ref selection)
    const otherMomentsWithImages = allMomentsWithImages.filter((m) => m.id !== moment.id);

    if (otherMomentsWithImages.length > 0) {
      // Show moment ref image selection modal first
      setMomentRefPending({ moment, altKey });
    } else {
      // No ref images available → skip ref modal
      proceedAfterMomentRef(moment, undefined, altKey);
    }
  };

  // Assign an existing book image to a moment (from BookImagePickerModal)
  // 1. Adopt: update sys_jobs_export records (moment_id + section_id)
  // 2. Swap: update book_data (moment.image)
  const handleAssignBookImage = async (imageData: BookImagePickerResult) => {
    if (!pickImageForMoment) return;

    setIsAssigningImage(true);
    try {
      // Step 1: Adopt — update sys_jobs_export records
      const adoptResponse = await apiFetch('/api/images/adopt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId,
          targetMomentId: pickImageForMoment.momentId,
          targetSectionId: pickImageForMoment.sectionId,
          sourceStoragePath: imageData.storagePath,
        }),
      });

      if (!adoptResponse.ok) {
        const errorData = await adoptResponse.json().catch(() => ({}));
        throw new Error(errorData.error?.message || 'Failed to adopt image');
      }

      // Step 2: Swap — update book_data (moment.image)
      await sectionImages.swapMomentImage(
        pickImageForMoment.sectionId,
        pickImageForMoment.momentId,
        {
          storagePath: imageData.storagePath,
          imageUrl: imageData.imageUrl,
          prompt: imageData.prompt,
          generatedAt: imageData.generatedAt,
        }
      );

      toast.success(t('illustration.imageAssigned', 'Image assigned successfully'));
      setPickImageForMoment(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Assignment failed';
      toast.error(message);
    } finally {
      setIsAssigningImage(false);
    }
  };

  // Handle aspect ratio change for a moment
  const handleMomentAspectRatioChange = (momentId: string, aspectRatio: string) => {
    // Update local state for immediate UI feedback
    setMomentAspectRatios((prev) => ({ ...prev, [momentId]: aspectRatio }));

    // Persist to book_data
    if (sectionImages.updateMomentAspectRatio) {
      sectionImages.updateMomentAspectRatio(selectedChapter.id, momentId, aspectRatio);
    }
  };

  // Single-voice audio generate/regenerate. When an audio already exists, ask
  // for confirmation (overwrite + credit cost) — identical wording to the
  // per-section regenerate in BookAudioDetail so users see the same dialog on
  // both surfaces. No special-case for mastered audio: auto-mastering (AM04)
  // runs on every generate, so a fresh mastered file replaces any prior one.
  const handleGenerateAudio = async () => {
    if (selectedChapter.hasAudio) {
      const confirmed = await confirmAsync({
        title: t('bookAudio.regenerateConfirmTitle', 'Audio erneut generieren?'),
        message: t(
          'bookAudio.regenerateConfirmMessage',
          'Die bestehende Audio-Datei wird ersetzt. Der Vorgang verbraucht Credits.',
        ),
        confirmText: t('bookAudio.regenerateConfirm', 'Generieren'),
      });
      if (!confirmed) return;
    }
    try {
      await sectionAudio.exportAudio(selectedChapter.id);
    } catch {
      // Error handled by hook
    }
  };

  // Swap moment image handler
  const handleSwapMomentConfirm = async (imageData: ImageSwapData) => {
    if (!swapMoment) return;

    setIsSwapping(true);
    try {
      await sectionImages.swapMomentImage(
        swapMoment.sectionId,
        swapMoment.moment.id,
        {
          storagePath: imageData.storagePath,
          imageUrl: imageData.imageUrl,
          prompt: imageData.prompt,
          generatedAt: imageData.generatedAt,
        }
      );

      toast.success(t('illustration.swapSuccess', 'Image swapped successfully'));
      setSwapMoment(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Swap failed';
      toast.error(message);
    } finally {
      setIsSwapping(false);
    }
  };

  // Delete moment image handler (with confirmation)
  const handleDeleteMomentImage = async (moment: SectionMoment) => {
    if (!selectedChapter) return;
    const confirmed = await confirmAsync({
      title: t('illustration.deleteImageTitle', 'Delete Image?'),
      message: t('illustration.deleteImageMessage', 'The image will be permanently removed. Billing records are preserved.'),
      confirmText: t('common.delete', 'Delete'),
      destructive: true,
    });
    if (!confirmed) return;
    await sectionImages.deleteMomentImage(selectedChapter.id, moment.id);
  };

  // Upload image handler — opens file picker for a specific moment
  const handleUploadClick = (moment: SectionMoment) => {
    setUploadTargetMoment(moment);
    // Reset the file input so the same file can be re-selected
    if (uploadFileInputRef.current) {
      uploadFileInputRef.current.value = '';
      uploadFileInputRef.current.click();
    }
  };

  // Handle file selection from the hidden input
  const handleUploadFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTargetMoment || !selectedChapter) {
      setUploadTargetMoment(null);
      return;
    }
    await uploadMomentImage(bookId, selectedChapter.id, uploadTargetMoment.id, file);
    setUploadTargetMoment(null);
  };

  // Delete variant handler (for modals — with confirmation)
  const handleDeleteVariant = async (jobId: string) => {
    const confirmed = await confirmAsync({
      title: t('illustration.deleteImageTitle', 'Delete Image?'),
      message: t('illustration.deleteImageMessage', 'The image will be permanently removed. Billing records are preserved.'),
      confirmText: t('common.delete', 'Delete'),
      destructive: true,
    });
    if (!confirmed) return { success: false };
    return sectionImages.deleteVariant(jobId);
  };

  // Create variant handler
  const handleCreateVariant = async (data: CreateVariantData) => {
    if (!variantMoment) return;
    setPendingVariant({ sectionId: variantMoment.sectionId, moment: variantMoment.moment, data, type: 'single' });
    setVariantMoment(null);
  };

  // Create animation variant handler (sequential image chain)
  const handleCreateAnimationVariant = (data: CreateAnimationVariantData) => {
    if (!variantMoment) return;
    setPendingVariant({ sectionId: variantMoment.sectionId, moment: variantMoment.moment, data, type: 'animation' });
    setVariantMoment(null);
  };

  // Create masking/inpainting variant handler
  const handleCreateMaskingVariant = (data: CreateMaskingVariantData) => {
    if (!variantMoment) return;
    setPendingVariant({ sectionId: variantMoment.sectionId, moment: variantMoment.moment, data, type: 'masking' });
    setVariantMoment(null);
  };

  /** Finalize variant generation after model selection */
  const finalizeVariantGeneration = async (modelName: string) => {
    if (!pendingVariant || !selectedChapter) return;
    const { sectionId, moment, data, type } = pendingVariant;
    const aspectRatio = (momentAspectRatios[moment.id] || moment.aspectRatio || moment.image?.aspectRatio || '16:9') as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

    if (type === 'single') {
      const variantData = data as CreateVariantData;
      // Fire and forget the async workflow — capture sectionId/momentId to avoid stale state
      const capturedSectionId = sectionId;
      const capturedMomentId = moment.id;
      (async () => {
        try {
          const jobId = await sectionImages.generateVariant(
            selectedChapter.id,
            capturedMomentId,
            {
              sourceImageStoragePath: variantData.sourceImageStoragePath,
              variationPrompt: variantData.variationPrompt,
              aspectRatio,
              ...(modelName ? { ttiModel: modelName } : {}),
              ...(variantData.contextRefStoragePath && variantData.contextRefPrompt ? {
                contextRefStoragePath: variantData.contextRefStoragePath,
                contextRefPrompt: variantData.contextRefPrompt,
              } : {}),
            }
          );
          if (jobId) {
            // Wait for completion
            await sectionImages.waitForJobCompletion(jobId, selectedChapter.id, capturedMomentId);
            // Activate the variant as the current moment image without promoting to base
            // (preserve variant_of so history correctly shows it as a variant)
            setIsPromoting(true);
            try {
              const jobRes = await apiFetch(`/api/exports/${jobId}`);
              const jobData = await jobRes.json();
              if (jobRes.ok && jobData.job?.status === 'COMPLETED') {
                const jobMeta = jobData.job.metadata?.image || {};
                // `mediaRef.fileId` is the canonical bare GDrive ID;
                // `fileUrl` is the download URL (https://drive.google.com/uc?…)
                // which `<GDriveImage>` can't resolve to a blob.
                const fileId = jobData.job.mediaRef?.fileId || '';
                window.dispatchEvent(new CustomEvent('moment-image-swap', {
                  detail: {
                    sectionId: capturedSectionId,
                    momentId: capturedMomentId,
                    imageData: {
                      storagePath: jobMeta.storage_path || '',
                      imageUrl: fileId,
                      prompt: jobMeta.prompt || '',
                      generatedAt: jobData.job.completedAt || jobData.job.createdAt || new Date().toISOString(),
                    },
                  },
                }));
                toast.success(t('illustration.variantActivated', 'Variant activated'));
              }
            } finally {
              setIsPromoting(false);
            }
          }
        } catch (error) {
          console.error('[ChapterDetail] Auto-activate variant failed', error);
        }
      })();
    } else if (type === 'masking') {
      const maskingData = data as CreateMaskingVariantData;
      const capturedSectionId = sectionId;
      const capturedMomentId = moment.id;
      (async () => {
        try {
          const jobId = await sectionImages.generateMaskingVariant(
            selectedChapter.id,
            capturedMomentId,
            {
              sourceImageStoragePath: maskingData.sourceImageStoragePath,
              maskBase64: maskingData.maskBase64,
              maskingPrompt: maskingData.maskingPrompt,
              editMode: maskingData.editMode,
              aspectRatio,
              ...(modelName ? { ttiModel: modelName } : {}),
            }
          );
          if (jobId) {
            await sectionImages.waitForJobCompletion(jobId, selectedChapter.id, capturedMomentId);
            // Activate the masking variant as the current moment image without promoting to base
            setIsPromoting(true);
            try {
              const jobRes = await apiFetch(`/api/exports/${jobId}`);
              const jobData = await jobRes.json();
              if (jobRes.ok && jobData.job?.status === 'COMPLETED') {
                const jobMeta = jobData.job.metadata?.image || {};
                // bare fileId, see comment above on the variant branch
                const fileId = jobData.job.mediaRef?.fileId || '';
                window.dispatchEvent(new CustomEvent('moment-image-swap', {
                  detail: {
                    sectionId: capturedSectionId,
                    momentId: capturedMomentId,
                    imageData: {
                      storagePath: jobMeta.storage_path || '',
                      imageUrl: fileId,
                      prompt: jobMeta.prompt || '',
                      generatedAt: jobData.job.completedAt || jobData.job.createdAt || new Date().toISOString(),
                    },
                  },
                }));
                toast.success(t('illustration.variantActivated', 'Variant activated'));
              }
            } finally {
              setIsPromoting(false);
            }
          }
        } catch (error) {
          console.error('[ChapterDetail] Auto-activate masking variant failed', error);
        }
      })();
    } else {
      const animationData = data as CreateAnimationVariantData;
      sectionImages.generateAnimationVariants(
        selectedChapter.id,
        moment.id,
        {
          sourceImageStoragePath: animationData.sourceImageStoragePath,
          prompts: animationData.prompts,
          aspectRatio,
          ...(modelName ? { ttiModel: modelName } : {}),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any
      );
    }
    setPendingVariant(null);
  };

  // Step-by-step animation handler
  const handleGenerateAnimationStep = async (prompt: string, sourceStoragePath: string) => {
    if (!variantMoment) throw new Error('No variant moment');

    const moment = variantMoment.moment;
    const aspectRatio = (momentAspectRatios[moment.id] || moment.aspectRatio || moment.image?.aspectRatio || '16:9') as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

    return sectionImages.generateSingleAnimationStep(
      variantMoment.sectionId,
      variantMoment.moment.id,
      {
        sourceImageStoragePath: sourceStoragePath,
        prompt,

        aspectRatio,
      }
    );
  };

  // Promote variant to base image handler
  const handlePromoteToBase = async (jobId: string) => {
    if (!variantMoment) return;

    setIsPromoting(true);
    try {
      const response = await apiFetch('/api/images/promote-to-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to promote variant');
      }

      // Dispatch moment-image-swap event so ExportStudioContext updates book_data
      window.dispatchEvent(new CustomEvent('moment-image-swap', {
        detail: {
          sectionId: variantMoment.sectionId,
          momentId: variantMoment.moment.id,
          imageData: data.image,
        },
      }));

      toast.success(t('illustration.promotedToBase', 'Variant promoted to base image'));
      setVariantMoment(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Promote failed';
      toast.error(message);
    } finally {
      setIsPromoting(false);
    }
  };

  // Swap variant with base handler (variant becomes base, old base becomes variant)
  const handleSwapWithBase = async (variantJobId: string, baseJobId: string) => {
    if (!variantMoment) return;

    setIsPromoting(true);
    try {
      const response = await apiFetch('/api/images/promote-to-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: variantJobId, mode: 'swap', baseJobId }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to swap variant with base');
      }

      // Dispatch moment-image-swap event so ExportStudioContext updates book_data
      window.dispatchEvent(new CustomEvent('moment-image-swap', {
        detail: {
          sectionId: variantMoment.sectionId,
          momentId: variantMoment.moment.id,
          imageData: data.image,
        },
      }));

      toast.success(t('illustration.swappedWithBase', 'Variant swapped with base image'));
      setVariantMoment(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Swap failed';
      toast.error(message);
    } finally {
      setIsPromoting(false);
    }
  };

  // Swap moment video handler
  const handleSwapVideoConfirm = (videoData: VideoSwapData) => {
    if (!videoSwapMoment) return;

    setIsVideoSwapping(true);
    try {
      momentVideos.swapVideo(videoSwapMoment.moment.id, {
        videoUrl: videoData.videoUrl,
        storagePath: videoData.storagePath,
        durationSeconds: videoData.durationSeconds,
        prompt: videoData.prompt,
        generatedAt: videoData.generatedAt,
        jobId: videoData.jobId,
      });

      setVideoSwapMoment(null);
    } finally {
      setIsVideoSwapping(false);
    }
  };

  const handleDownloadAudio = () => {
    const fileId = selectedChapter.audioMediaRef?.fileId;
    if (!fileId) return;
    const link = document.createElement('a');
    link.href = `https://drive.google.com/uc?id=${fileId}&export=download`;
    link.download = `${selectedChapter.name}.mp3`;
    link.click();
  };

  // Content dialog
  const selectedSection = sections.find(s => s.id === selectedChapterId);
  const sectionContent = contentOverrides[selectedChapter.id]
    ?? selectedSection?.selectedDraft?.content
    ?? '';

  const openContentDialogForChapter = (chapter: { id: string; name: string }) => {
    const section = sections.find((s) => s.id === chapter.id);
    const content = contentOverrides[chapter.id] ?? section?.selectedDraft?.content ?? '';
    openContentViewer({
      entityType: 'section-content',
      fieldKey: 'content',
      item: { content, title: chapter.name } as Record<string, unknown>,
      mode: 'write',
      title: chapter.name,
    });
  };

  const handleOpenContentDialog = () => openContentDialogForChapter(selectedChapter);

  const handleDialogNavigatePrev = () => {
    if (!canGoPrev) return;
    const prev = chapters[currentIndex - 1];
    selectChapter(prev.id);
    openContentDialogForChapter(prev);
  };

  const handleDialogNavigateNext = () => {
    if (!canGoNext) return;
    const next = chapters[currentIndex + 1];
    selectChapter(next.id);
    openContentDialogForChapter(next);
  };

  const handleSavePrompt = async (newPrompt: string) => {
    if (!promptEditMoment) return;
    try {
      await sectionMoments.updateMomentOptimizedPrompt(
        selectedChapter.id,
        promptEditMoment.id,
        newPrompt
      );
      toast.success(t('illustration.promptSaved', 'Prompt saved'));
      setPromptEditMoment(null);
    } catch {
      toast.error(t('illustration.promptSaveFailed', 'Failed to save prompt'));
    }
  };

  const handleRegeneratePrompt = async (): Promise<string> => {
    const moment = promptEditMoment!;
    // R40: read flattened name/visualDescription from the hook (entity + active render).
    const characterRefs = characterIllustrations.characters
      .filter((c) => moment.characterIds?.includes(c.id))
      .map((c) => ({ name: c.name, visualDescription: c.visualDescription }));

    const requestBody = {
      bookId,
      momentDescription: moment.description,
      visualElements: moment.visualElements,
      sceneElements: moment.sceneElements,
      sceneLocation: getSceneLocation(moment, illustration.illustrationData?.locations),
      cameraPerspective: moment.cameraPerspective,
      mood: moment.mood,
      characters: characterRefs,
      storyTitle: illustration.storyTitle,
    };

    try {
      const r = await postViaJobPipeline<{ prompt: string }>(
        '/api/ai/illustration/generate-moment-prompt/initiate',
        requestBody,
        { context: 'ChapterDetail.regeneratePrompt' },
      );
      return r.data.prompt;
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        notifyCredits(err);
        return ''; // signal to MomentPromptEditor that no new prompt was generated
      }
      throw err;
    }
  };

  const handleSaveContent = async (newContent: string) => {
    try {
      const response = await apiFetch(`/api/books/sections/${selectedChapter.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedDraft: { ...selectedSection?.selectedDraft, content: newContent }
        }),
      });
      if (!response.ok) throw new Error('Failed to save');
      setContentOverrides(prev => ({ ...prev, [selectedChapter.id]: newContent }));
      await sectionAudio.refreshHistory();
      toast.success(t('export.contentSaved', 'Content saved'));
      closeContentViewer();
    } catch {
      toast.error(t('export.contentSaveFailed', 'Failed to save content'));
    }
  };

  // TTV: Handle video generation after modal confirmation
  const handleGenerateVideo = async (settings: { model: VeoModel; duration: VideoDuration }) => {
    if (!ttvConfirmMoment || !selectedChapter) return;
    const moment = ttvConfirmMoment;
    const aspectRatio = (momentAspectRatios[moment.id] || moment.aspectRatio || moment.image?.aspectRatio || '16:9') as VideoAspectRatio;

    // Build prompt input from moment data
    const promptInput: GeneratePromptInput = {
      momentDescription: moment.description,
      visualElements: moment.visualElements,
      mood: moment.mood,
      characters: characterIllustrations.characters
        .filter((c) => moment.characterIds?.includes(c.id))
        .map((c) => ({ name: c.name, visualDescription: c.visualDescription ?? '' })),
      storyTitle: illustration.storyTitle,
    };

    setTtvConfirmMoment(null);

    try {
      // Step 1: Generate optimized video prompt
      const prompt = await momentVideos.generatePrompt(moment.id, promptInput);
      if (!prompt) return;

      // Step 2: Initiate video generation
      await momentVideos.generateVideo({
        sectionId: selectedChapter.id,
        momentId: moment.id,
        prompt,
        model: settings.model,
        duration: settings.duration,
        aspectRatio,
        referenceImagePath: moment.image?.storagePath,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Video generation failed');
    }
  };

  // Format duration
  const formatDuration = (ms?: number) => {
    if (!ms) return '0:00';
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  // Audio metadata for single-voice regenerate logic
  const exportedVoice = selectedChapter.audioExportedVoice;
  const voiceChanged = selectedChapter.hasAudio && exportedVoice && exportedVoice !== selectedVoice;
  const contentChanged = selectedChapter.audioContentChanged;
  const needsUpdate = contentChanged || voiceChanged;
  const exportedVoiceName = getVoiceName(exportedVoice);
  // Per-section credit estimate for single-voice TTS. Surfaced near each
  // Generate/Regenerate/Retry button so users see the cost before clicking.
  const estimatedCredits = estimateCredits(selectedChapter.characterCount);
  // Active-source detection. `source==='dialog-v2'` marks Multi-Voice audio
  // produced by the dialog TTS pipeline; legacy/Single audios are treated as
  // 'single'. Drives both the inline source badge and the "Aktuelle Quelle"
  // label that flags which generator produced the active file.
  const audioSource: 'single' | 'multi' =
    selectedChapter.ttsAudio?.source === 'dialog-v2' ? 'multi' : 'single';
  const isMastered = !!selectedChapter.ttsAudio?.masteredStoragePath;

  // Check prerequisites for illustrations
  // Multi-character mode: can extract moments once characters exist (no images needed)
  // Single protagonist mode: needs protagonist image
  const hasCharacters = characters.length > 0;
  const canExtractMoments = illustration.isStarted && hasCharacters;
  // For generating moment images, we need character images (checked per-moment in SectionMomentRow)
  const canUseIllustrations = canExtractMoments;

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 px-6 py-2 border-b border-border">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-primary min-w-0">
            <InlineEditTitle
              value={selectedChapter.name}
              onSave={handleSaveChapterTitle}
              className="text-base font-semibold text-text-primary"
              inputClassName="text-base font-semibold w-full"
            />
          </h2>

          {/* Navigation arrows */}
          <div className="flex items-center gap-2">
            <IconButton
              onClick={handlePrev}
              disabled={!canGoPrev}
              size="sm"
              styleMode="outline"
              rounded="full"
              tooltip={t('export.previousChapter', 'Previous chapter')}
            >
              <ChevronLeft className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={handleNext}
              disabled={!canGoNext}
              size="sm"
              styleMode="outline"
              rounded="full"
              tooltip={t('export.nextChapter', 'Next chapter')}
            >
              <ChevronRight className="w-4 h-4" />
            </IconButton>
          </div>
        </div>
      </div>

      {/* Content: Stacked rows (Audio top, Images below) */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {/* Content & Audio Panel */}
        <div className="rounded-xl border border-border bg-panel p-4">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            {/* Left: Content Preview (3/5) */}
            <div className="lg:col-span-3 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-violet-500" />
                  <h3 className="font-medium text-text-primary text-sm">
                    {t('export.content', 'Content')}
                  </h3>
                </div>
                {sectionContent && (
                  <button
                    type="button"
                    onClick={handleOpenContentDialog}
                    className="flex items-center gap-1 text-xs text-violet-500 hover:text-violet-400 transition-colors"
                  >
                    <Pencil className="w-3 h-3" />
                    {t('export.edit', 'Edit')}
                  </button>
                )}
              </div>
              {sectionContent ? (
                <>
                  <p className="text-sm text-text-secondary leading-relaxed line-clamp-4">
                    {sectionContent}
                  </p>
                  <span className="text-xs text-text-muted mt-1.5 block">
                    {countWords(sectionContent).toLocaleString()} {t('contentDialog.words', 'words')}
                  </span>
                </>
              ) : (
                <p className="text-sm text-text-muted italic">
                  {t('export.noContentAvailable', 'No content available')}
                </p>
              )}
            </div>

            {/* Right: Audio (2/5) */}
            <div className="lg:col-span-2 lg:border-l border-border lg:pl-4 border-t pt-4 lg:border-t-0 lg:pt-0">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-violet-500" />
                  <h3 className="font-medium text-text-primary text-sm">
                    {t('export.audio', 'Audio')}
                  </h3>
                </div>
                {selectedChapter.hasAudio && (
                  <div className="flex items-center gap-1">
                    {contentChanged ? (
                      <RefreshCw className="h-3 w-3 text-warning" />
                    ) : (
                      <CheckCircle className="h-3 w-3 text-green-600" />
                    )}
                    {selectedChapter.audioExpiresAt && (
                      <ExpirationBadge expiresAt={selectedChapter.audioExpiresAt} compact />
                    )}
                  </div>
                )}
              </div>

              {selectedChapter.hasAudio && selectedChapter.audioMediaRef ? (
                <div className="space-y-3">
                  {/* Player + inline source/voice/mastered info — single text
                      line, no competing pills. Multi-voice is rendered with a
                      Users-icon and locale string; single-voice surfaces the
                      voice name. Mastered marker (Sparkles + label) is appended
                      via separator only when a mastered file exists. */}
                  <div className="space-y-1.5">
                    <GDriveAudio mediaRef={chapterAudioRef} controls className="w-full" />
                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      {audioSource === 'multi' ? (
                        <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 font-medium">
                          <Users className="h-3 w-3" />
                          {t('audio.multiVoiceBadge', 'Multi-Voice')}
                        </span>
                      ) : (
                        exportedVoiceName && (
                          <span className="text-violet-600 dark:text-violet-400 font-medium">
                            {exportedVoiceName}
                          </span>
                        )
                      )}
                      {isMastered && (
                        <>
                          <span className="text-text-muted">·</span>
                          <span
                            className="inline-flex items-center gap-1 text-cta font-medium"
                            title={t(
                              'audioMastering.playingMasteredTooltip',
                              'Player spielt die gemasterte Version. Vergleich unten aufklappen.',
                            )}
                          >
                            <Sparkles className="h-3 w-3" />
                            {t('audio.masteredInline', 'Gemastert')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Generate actions: Single-voice regenerate is the default
                      surface (always rendered). Multi-Voice editor is admin-only
                      while the dialog pipeline matures. */}
                  <div className="space-y-1.5">
                    <TTSVoiceSelectorSendButton
                      language={bookLanguage as 'de' | 'en'}
                      narratorStyle={{ stylePrompt: narratorStylePrompt, bookType }}
                      onSend={handleGenerateAudio}
                      canSend={!!needsUpdate}
                      loading={!!selectedChapter.isAudioGenerating}
                      sendIcon={<RefreshCw className="w-3.5 h-3.5" />}
                      sendButtonText={
                        estimatedCredits
                          ? `${t('export.regenerate', 'Regenerate')} (~${formatCredits(estimatedCredits)} ${t('common.credits', 'Credits')})`
                          : t('export.regenerate', 'Regenerate')
                      }
                      onSettingsClick={() => setStylePromptOpen(true)}
                      settingsTooltip={t('bookAudio.editStylePrompt', 'Erzählstil anpassen')}
                      fullWidth
                    />
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setShowVoiceAssignmentEditor(true)}
                        className="flex items-center justify-center gap-2 w-full px-3 py-1.5 rounded-md border border-border bg-surface hover:bg-highlight-hover text-xs font-medium text-text-secondary hover:text-text-primary transition-colors"
                      >
                        <Users className="w-3.5 h-3.5 text-violet-500" />
                        <span>{t('audio.multiVoiceEditor', 'Multi-Voice Editor')}</span>
                      </button>
                    )}
                  </div>

                  {/* Tertiary actions — Master, Download, A/B-compare toggle.
                      A/B-compare button only renders when both original and
                      mastered files exist; expanded player surfaces below the
                      row to keep the schmal column flow clean. */}
                  <div className="flex items-center gap-1 flex-wrap">
                    <MasterButton
                      bookId={bookId}
                      sectionId={selectedChapter.id}
                      locale={bookLanguage}
                      ttsAudio={selectedChapter.ttsAudio}
                      onCompleted={() => {
                        void sectionAudio.refreshHistory();
                      }}
                    />
                    <IconButton
                      onClick={handleDownloadAudio}
                      size="sm"
                      styleMode="tinted"
                      variant="cta"
                      tooltip={t('export.download', 'Download')}
                    >
                      <Download className="w-3 h-3" />
                    </IconButton>
                    {hasComparePair && (
                      <RichTooltip
                        content={t('audio.abCompare', 'Original ↔ Gemastert vergleichen')}
                        size="compact"
                        position="top"
                      >
                        <button
                          type="button"
                          onClick={() => setCompareOpen((o) => !o)}
                          className={cn(
                            'inline-flex items-center justify-center gap-1 h-7 px-2 rounded-xl text-xs font-medium transition-all duration-200',
                            compareOpen
                              ? 'bg-primary text-text-on-primary'
                              : 'bg-primary/20 text-primary hover:bg-primary/30'
                          )}
                        >
                          {compareOpen ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                          <span>A/B</span>
                        </button>
                      </RichTooltip>
                    )}
                  </div>

                  {hasComparePair && compareOpen && (
                    <AudioComparePlayer
                      originalRef={comparePair.original}
                      masteredRef={comparePair.mastered}
                    />
                  )}
                </div>
              ) : selectedChapter.audioError ? (
                <div className="space-y-2 py-2">
                  <div className="flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 text-danger flex-shrink-0" />
                    <span className="text-xs text-danger line-clamp-2">{selectedChapter.audioError}</span>
                  </div>
                  <TTSVoiceSelectorSendButton
                    language={bookLanguage as 'de' | 'en'}
                    narratorStyle={{ stylePrompt: narratorStylePrompt, bookType }}
                    onSend={handleGenerateAudio}
                    canSend={true}
                    fullWidth
                    sendButtonText={
                      estimatedCredits
                        ? `${t('export.retry', 'Retry')} (~${formatCredits(estimatedCredits)} ${t('common.credits', 'Credits')})`
                        : t('export.retry', 'Retry')
                    }
                    onSettingsClick={() => setStylePromptOpen(true)}
                    settingsTooltip={t('bookAudio.editStylePrompt', 'Erzählstil anpassen')}
                  />
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowVoiceAssignmentEditor(true)}
                      className="flex items-center justify-center gap-2 w-full px-3 py-1.5 rounded-md border border-border bg-surface hover:bg-highlight-hover text-xs font-medium text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-violet-500" />
                      <span>{t('audio.multiVoiceEditor', 'Multi-Voice Editor')}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2 py-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Clock className="h-3 w-3 text-text-muted flex-shrink-0" />
                    <span className="text-xs text-text-muted">
                      {t('export.noAudioYet', 'No audio yet')}
                    </span>
                    <span className="text-xs text-text-muted">·</span>
                    <span className="text-xs text-text-muted">
                      {selectedChapter.characterCount.toLocaleString()} {t('export.characters', 'chars')}
                    </span>
                  </div>
                  <TTSVoiceSelectorSendButton
                    language={bookLanguage as 'de' | 'en'}
                    narratorStyle={{ stylePrompt: narratorStylePrompt, bookType }}
                    onSend={handleGenerateAudio}
                    canSend={!selectedChapter.isAudioGenerating}
                    loading={!!selectedChapter.isAudioGenerating}
                    fullWidth
                    sendButtonText={
                      estimatedCredits
                        ? `${t('export.generateAudio', 'Generate')} (~${formatCredits(estimatedCredits)} ${t('common.credits', 'Credits')})`
                        : t('export.generateAudio', 'Generate')
                    }
                    onSettingsClick={() => setStylePromptOpen(true)}
                    settingsTooltip={t('bookAudio.editStylePrompt', 'Erzählstil anpassen')}
                  />
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowVoiceAssignmentEditor(true)}
                      className="flex items-center justify-center gap-2 w-full px-3 py-1.5 rounded-md border border-border bg-surface hover:bg-highlight-hover text-xs font-medium text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-violet-500" />
                      <span>{t('audio.multiVoiceEditor', 'Multi-Voice Editor')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Images / Video Panel */}
        {enableIllustrations && (
          <div className="rounded-xl border border-border bg-panel p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                {mediaMode === 'tti' ? (
                  <Image className="h-4 w-4 text-violet-500" />
                ) : (
                  <Film className="h-4 w-4 text-violet-500" />
                )}
                <h3 className="font-medium text-text-primary text-sm">
                  {mediaMode === 'tti'
                    ? t('export.images', 'Images')
                    : t('export.aiVideo', 'AI Video')}
                </h3>
                {hasMoments && (
                  <span className="text-xs text-text-muted bg-surface px-1.5 py-0.5 rounded-full">
                    {momentsWithImages.length}/{chapterMoments.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {/* TTI/TTV Mode Toggle — admin only */}
                {hasMoments && isAdmin && (
                  <div className="flex rounded-lg border border-border overflow-hidden">
                    <RichTooltip content={t('export.imageMode', 'Image mode')} size="compact">
                    <button
                      onClick={() => setMediaMode('tti')}
                      className={`flex items-center gap-1 px-2 py-1 text-xs transition-colors ${
                        mediaMode === 'tti'
                          ? 'bg-violet-500 text-white'
                          : 'bg-panel text-text-secondary hover:bg-highlight-hover'
                      }`}
                    >
                      <Image className="h-3 w-3" />
                      {t('export.tti', 'Image')}
                    </button>
                    </RichTooltip>
                    <RichTooltip content={t('export.videoMode', 'Video mode')} size="compact">
                    <button
                      onClick={() => setMediaMode('ttv')}
                      className={`flex items-center gap-1 px-2 py-1 text-xs transition-colors ${
                        mediaMode === 'ttv'
                          ? 'bg-violet-500 text-white'
                          : 'bg-panel text-text-secondary hover:bg-highlight-hover'
                      }`}
                    >
                      <Film className="h-3 w-3" />
                      {t('export.ttv', 'Video')}
                    </button>
                    </RichTooltip>
                  </div>
                )}
                {momentsWithImages.length > 0 && mediaMode === 'tti' && (
                  <span className="flex items-center gap-1 text-xs text-green-600">
                    <CheckCircle className="h-3 w-3" />
                    {t('export.ready', 'Ready')}
                  </span>
                )}
              </div>
            </div>

            {/* Image content */}
            {!canUseIllustrations ? (
              /* Prerequisites not met */
              <div className="flex items-center justify-between py-3 px-4 rounded-lg bg-surface/50">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-text-muted" />
                  <span className="text-sm text-text-muted">
                    {!illustration.isStarted
                      ? t('export.startIllustrationsFirst', 'Start illustration flow first')
                      : t('export.extractCharactersFirst', 'Extract characters first')}
                  </span>
                </div>
              </div>
            ) : !hasMoments ? (
              /* No moments yet - show Extract button */
              <div className="flex items-center justify-between py-3 px-4 rounded-lg bg-surface/50">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-text-muted" />
                  <span className="text-sm text-text-muted">
                    {!selectedChapter.hasContent
                      ? t('export.noContentYet', 'Write section content first to extract moments')
                      : t('export.extractMomentsHint', 'Extract visual moments from this section')}
                  </span>
                </div>
                <MomentDensityExtractButton
                  onExtract={handleExtractMoments}
                  isExtracting={isExtracting}
                  disabled={!selectedChapter.hasContent}
                  disabledTitle={t('export.noContentTooltip', 'Section has no content yet. Complete the draft first.')}
                  variant="cta"
                />
              </div>
            ) : (
              /* Moments exist - show gallery with placeholders */
              <div className="space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                  {chapterMoments.map((moment) => {
                    const isMomentGenerating = sectionImages.isMomentGenerating(
                      selectedChapter.id,
                      moment.id
                    );
                    const momentError = sectionImages.getMomentError(
                      selectedChapter.id,
                      moment.id
                    );
                    const hasImage = !!moment.image?.imageUrl;

                    // Character-based enable logic
                    const momentCharacterIds = moment.characterIds ?? [];
                    const missingCharacterImages = momentCharacterIds
                      .map((id) => {
                        const char = characters.find((c) => c.id === id);
                        return char && !char.hasImage ? char.name : null;
                      })
                      .filter((name): name is string => name !== null);
                    const canGenerateMoment =
                      momentCharacterIds.length === 0 || missingCharacterImages.length === 0;
                    const disabledTitle = !canGenerateMoment
                      ? t('illustration.characterImagesRequired', 'Generate images for: {{characters}}', {
                          characters: missingCharacterImages.join(', '),
                        })
                      : undefined;

                    // Pre-compute character names, ref titles and location name for info tooltip
                    const momentCharacterNames = momentCharacterIds
                      .map((id) => characters.find((c) => c.id === id)?.name)
                      .filter((n): n is string => !!n);
                    const momentRefTitles: Record<string, string> = {};
                    for (const ref of moment.refMoments ?? []) {
                      const title = allSectionMoments[ref.sectionId]?.find((m) => m.id === ref.momentId)?.title;
                      if (title) momentRefTitles[ref.momentId] = title;
                    }
                    const momentLocationName = moment.sceneLocationId
                      ? illustration.illustrationData?.locations?.[moment.sceneLocationId]?.name
                      : undefined;

                    // TTV video state for this moment
                    const videoState = momentVideos.getVideoForMoment(moment.id);
                    const isVideoGenerating = videoState?.status === 'generating-prompt' || videoState?.status === 'pending' || videoState?.status === 'processing';
                    const hasVideo = videoState?.status === 'completed' && !!videoState.videoUrl;
                    const videoError = videoState?.status === 'error' ? videoState.error : undefined;

                    return (
                      <div key={moment.id} className="space-y-1.5">
                        {/* Thumbnail / Placeholder */}
                        {hasImage ? (
                          /* Generated image - same pattern as ProtagonistSection */
                          <div className={`relative group ${getAspectRatioClass(moment.id, moment)}`}>
                            {/* Clickable thumbnail */}
                            <button
                              onClick={() => {
                                if (mediaMode === 'ttv' && hasVideo && videoState?.videoUrl) {
                                  setVideoPreviewMoment(moment);
                                } else {
                                  setPreviewMoment(moment);
                                }
                              }}
                              className="w-full h-full rounded-lg overflow-hidden border border-border
                                        hover:border-primary transition-colors cursor-pointer"
                            >
                              <GDriveImage
                                src={moment.image!.imageUrl}
                                alt={moment.title}
                                className="w-full h-full object-cover"
                              />
                            </button>

                            {/* TTV Mode: Video overlay */}
                            {mediaMode === 'ttv' && (
                              <>
                                {isVideoGenerating ? (
                                  /* Video generating overlay */
                                  <div className="absolute inset-0 rounded-lg bg-black/40 flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                                    <Loader2 className="w-6 h-6 animate-spin text-white" />
                                    <span className="text-[10px] text-white font-medium">
                                      {videoState?.status === 'generating-prompt'
                                        ? t('export.generatingPrompt', 'Prompt...')
                                        : t('export.generatingVideo', 'Video...')}
                                    </span>
                                  </div>
                                ) : hasVideo ? (
                                  /* Video completed overlay */
                                  <div className="absolute inset-0 rounded-lg flex items-center justify-center pointer-events-none">
                                    <div className="w-8 h-8 rounded-full bg-green-500/90 flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                      <Play className="w-4 h-4 text-white ml-0.5" />
                                    </div>
                                    <div className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-green-500/90 text-white text-[9px] font-medium">
                                      {videoState.durationSeconds}s
                                    </div>
                                  </div>
                                ) : videoError ? (
                                  /* Video error overlay */
                                  <div className="absolute inset-0 rounded-lg bg-danger/20 flex flex-col items-center justify-center gap-1">
                                    <AlertCircle className="w-5 h-5 text-danger" />
                                    <RichTooltip content={t('export.retryVideoGeneration', 'Retry video generation')} size="compact">
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setTtvConfirmMoment(moment);
                                      }}
                                      className="text-[10px] text-danger hover:underline"
                                    >
                                      {t('export.retry', 'Retry')}
                                    </button>
                                    </RichTooltip>
                                  </div>
                                ) : (
                                  /* Generate video button overlay */
                                  <RichTooltip content={t('export.generateVideo', 'Generate video')} size="compact">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTtvConfirmMoment(moment);
                                    }}
                                    className="absolute inset-0 rounded-lg bg-black/0 hover:bg-black/30 flex items-center justify-center transition-colors"
                                  >
                                    <div className="w-10 h-10 rounded-full bg-violet-500/90 flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                      <Sparkles className="w-5 h-5 text-white" />
                                    </div>
                                  </button>
                                  </RichTooltip>
                                )}
                              </>
                            )}

                            {/* TTI Mode: Aspect Ratio Toggle - bottom left corner on hover */}
                            {mediaMode === 'tti' && (
                              <AspectRatioToggle
                                current={(momentAspectRatios[moment.id] || moment.aspectRatio || moment.image?.aspectRatio || '16:9') as '1:1' | '16:9' | '9:16'}
                                onChange={(newRatio) => handleMomentAspectRatioChange(moment.id, newRatio)}
                                disabled={isMomentGenerating}
                                position="bottom-left"
                              />
                            )}

                            {/* Aspect Ratio Badge - bottom right corner on hover */}
                            <div
                              className="absolute -bottom-2 -right-2 px-1.5 py-0.5
                                        bg-panel/95 border border-border rounded shadow-md
                                        opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <span className="text-[9px] font-medium text-text-secondary">
                                {momentAspectRatios[moment.id] || moment.aspectRatio || moment.image?.aspectRatio || '16:9'}
                              </span>
                            </div>

                            <MomentInfoButton
                              moment={moment}
                              characterNames={momentCharacterNames}
                              refMomentTitles={momentRefTitles}
                              sceneLocationName={momentLocationName}
                              alwaysVisible={isMomentGenerating}
                              onClickInfo={() => setMetadataMoment(moment)}
                            />

                            {/* TTI Mode: Mobile kebab menu (replaces hover overlay on <lg) */}
                            {mediaMode === 'tti' && (() => {
                              const ttiMobileActions: ImageActionMenuItem[] = [
                                {
                                  id: 'swap',
                                  icon: Layers,
                                  label: t('illustration.swapImage', 'Swap image'),
                                  onClick: () => setSwapMoment({ sectionId: selectedChapter.id, moment }),
                                  disabled: isMomentGenerating,
                                },
                                {
                                  id: 'variant',
                                  icon: Copy,
                                  label: t('illustration.createVariant', 'Create variant'),
                                  onClick: () => setVariantMoment({ sectionId: selectedChapter.id, moment }),
                                  disabled: isMomentGenerating,
                                },
                                {
                                  id: 'regenerate',
                                  icon: RefreshCw,
                                  label: t('illustration.regenerate', 'Regenerate'),
                                  onClick: () => handleMomentGenerateClick(moment),
                                  disabled: isMomentGenerating || !canGenerateMoment,
                                  loading: isMomentGenerating,
                                },
                                {
                                  id: 'upload',
                                  icon: Upload,
                                  label: t('illustration.uploadImage', 'Upload image'),
                                  onClick: () => handleUploadClick(moment),
                                  disabled: isMomentGenerating || (isUploading && uploadingMomentId === moment.id),
                                  loading: isUploading && uploadingMomentId === moment.id,
                                },
                                {
                                  id: 'pick',
                                  icon: ImagePlus,
                                  label: t('illustration.chooseExistingImage', 'Choose existing image'),
                                  onClick: () => setPickImageForMoment({ sectionId: selectedChapter.id, momentId: moment.id }),
                                  disabled: isMomentGenerating,
                                  hidden: !hasAnyBookImages,
                                },
                                {
                                  id: 'delete',
                                  icon: Trash2,
                                  label: t('illustration.deleteImage', 'Delete image'),
                                  onClick: () => handleDeleteMomentImage(moment),
                                  disabled: isMomentGenerating,
                                  tone: 'danger',
                                },
                              ];
                              return (
                                <ImageActionMenu
                                  actions={ttiMobileActions}
                                  className="absolute top-1 right-1 z-20"
                                />
                              );
                            })()}

                            {/* TTI Mode: Action buttons - top right corner on hover (desktop only) */}
                            {mediaMode === 'tti' && (
                              <div
                                className={`absolute -top-2 -right-2 hidden lg:flex items-center gap-1
                                          transition-opacity
                                          ${isMomentGenerating ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                              >
                                {/* Swap button */}
                                <RichTooltip content={t('illustration.swapImage', 'Swap image')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSwapMoment({ sectionId: selectedChapter.id, moment });
                                  }}
                                  disabled={isMomentGenerating}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('illustration.swapImage', 'Swap image')}
                                >
                                  <Layers className="w-3 h-3 text-text-secondary" />
                                </button>
                                </RichTooltip>

{/* Create Variant button */}
                                <RichTooltip content={t('illustration.createVariant', 'Create variant')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setVariantMoment({ sectionId: selectedChapter.id, moment });
                                  }}
                                  disabled={isMomentGenerating}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('illustration.createVariant', 'Create variant')}
                                >
                                  <Copy className="w-3 h-3 text-text-secondary" />
                                </button>
                                </RichTooltip>

                                {/* Regenerate button */}
                                <RichTooltip content={disabledTitle || t('illustration.regenerateHint', 'Regenerate (Shift: new prompt)')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMomentGenerateClick(moment, e.altKey);
                                  }}
                                  disabled={isMomentGenerating || !canGenerateMoment}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('illustration.regenerate', 'Regenerate')}
                                >
                                  {isMomentGenerating ? (
                                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3 text-text-secondary" />
                                  )}
                                </button>
                                </RichTooltip>

                                {/* Upload button */}
                                <RichTooltip content={t('illustration.uploadImage', 'Upload image')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUploadClick(moment);
                                  }}
                                  disabled={isMomentGenerating || (isUploading && uploadingMomentId === moment.id)}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('illustration.uploadImage', 'Upload image')}
                                >
                                  {isUploading && uploadingMomentId === moment.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                                  ) : (
                                    <Upload className="w-3 h-3 text-text-secondary" />
                                  )}
                                </button>
                                </RichTooltip>

                                {/* Choose existing image button */}
                                {hasAnyBookImages && (
                                  <RichTooltip content={t('illustration.chooseExistingImage', 'Choose existing image')} size="compact">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPickImageForMoment({ sectionId: selectedChapter.id, momentId: moment.id });
                                    }}
                                    disabled={isMomentGenerating}
                                    className="w-6 h-6 flex items-center justify-center
                                              bg-panel border border-border rounded-full shadow-md
                                              hover:bg-highlight-hover hover:border-primary/50 disabled:cursor-not-allowed"
                                    aria-label={t('illustration.chooseExistingImage', 'Choose existing image')}
                                  >
                                    <ImagePlus className="w-3 h-3 text-violet-500" />
                                  </button>
                                  </RichTooltip>
                                )}

                                {/* Delete button */}
                                <RichTooltip content={t('illustration.deleteImage', 'Delete image')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteMomentImage(moment);
                                  }}
                                  disabled={isMomentGenerating}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-danger/10 hover:border-danger/40 disabled:cursor-not-allowed"
                                  aria-label={t('illustration.deleteImage', 'Delete image')}
                                >
                                  <Trash2 className="w-3 h-3 text-danger" />
                                </button>
                                </RichTooltip>
                              </div>
                            )}

                            {/* TTV Mode: Mobile kebab menu (replaces hover overlay on <lg) */}
                            {mediaMode === 'ttv' && hasVideo && (() => {
                              const ttvMobileActions: ImageActionMenuItem[] = [
                                {
                                  id: 'swap-video',
                                  icon: Layers,
                                  label: t('video.swapVideo', 'Swap video'),
                                  onClick: () => setVideoSwapMoment({ sectionId: selectedChapter.id, moment }),
                                  disabled: isVideoGenerating,
                                },
                                {
                                  id: 'regenerate-video',
                                  icon: RefreshCw,
                                  label: t('video.regenerateVideo', 'Regenerate video'),
                                  onClick: () => setTtvConfirmMoment(moment),
                                  disabled: isVideoGenerating,
                                  loading: isVideoGenerating,
                                },
                              ];
                              return (
                                <ImageActionMenu
                                  actions={ttvMobileActions}
                                  className="absolute top-1 right-1 z-20"
                                />
                              );
                            })()}

                            {/* TTV Mode: Action buttons - top right corner on hover (desktop only) */}
                            {mediaMode === 'ttv' && hasVideo && (
                              <div
                                className={`absolute -top-2 -right-2 hidden lg:flex items-center gap-1
                                          transition-opacity
                                          ${isVideoGenerating ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                              >
                                {/* Swap video button (gallery) */}
                                <RichTooltip content={t('video.swapVideo', 'Swap video')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setVideoSwapMoment({ sectionId: selectedChapter.id, moment });
                                  }}
                                  disabled={isVideoGenerating}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('video.swapVideo', 'Swap video')}
                                >
                                  <Layers className="w-3 h-3 text-text-secondary" />
                                </button>
                                </RichTooltip>

                                {/* Regenerate video button */}
                                <RichTooltip content={t('video.regenerateVideo', 'Regenerate video')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTtvConfirmMoment(moment);
                                  }}
                                  disabled={isVideoGenerating}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('video.regenerateVideo', 'Regenerate video')}
                                >
                                  {isVideoGenerating ? (
                                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3 text-text-secondary" />
                                  )}
                                </button>
                                </RichTooltip>
                              </div>
                            )}
                          </div>
                        ) : isMomentGenerating ? (
                          /* Generating state */
                          <div className={`${getAspectRatioClass(moment.id, moment)} rounded-lg border border-dashed border-border/50 bg-surface/50
                                        flex flex-col items-center justify-center gap-2`}>
                            <Loader2 className="w-6 h-6 animate-spin text-violet-500" />
                            <span className="text-[10px] text-text-muted">
                              {t('export.generating', 'Generating...')}
                            </span>
                          </div>
                        ) : momentError ? (
                          /* Error state */
                          <div className={`${getAspectRatioClass(moment.id, moment)} rounded-lg border border-dashed border-danger/30 bg-danger/5
                                        flex flex-col items-center justify-center gap-1 p-2`}>
                            <AlertCircle className="w-5 h-5 text-danger" />
                            <span className="text-[10px] text-danger text-center line-clamp-2">
                              {momentError}
                            </span>
                            <button
                              onClick={() => canGenerateMoment && handleMomentGenerateClick(moment)}
                              disabled={!canGenerateMoment}
                              title={disabledTitle}
                              className={`text-[10px] ${canGenerateMoment ? 'text-primary hover:underline' : 'text-text-muted cursor-not-allowed'}`}
                            >
                              {t('export.retry', 'Retry')}
                            </button>
                          </div>
                        ) : (
                          /* Placeholder with generate button */
                          <div className={`relative group ${getAspectRatioClass(moment.id, moment)}`}>
                            {mediaMode === 'ttv' ? (
                              /* TTV mode: show "generate image first" placeholder */
                              <div
                                className="w-full h-full rounded-lg border border-dashed border-border/50 bg-surface/50
                                          flex flex-col items-center justify-center gap-1.5"
                              >
                                <ImageIcon className="w-5 h-5 text-text-muted" />
                                <span className="text-[10px] text-text-muted text-center px-2">
                                  {t('export.generateImageFirst', 'Image needed')}
                                </span>
                              </div>
                            ) : (
                              /* TTI mode: generate image button */
                              <button
                                onClick={() => canGenerateMoment && handleMomentGenerateClick(moment)}
                                disabled={!canGenerateMoment}
                                title={disabledTitle || t('export.generate', 'Generate')}
                                className={`w-full h-full rounded-lg border border-dashed bg-surface/50
                                          flex flex-col items-center justify-center gap-2
                                          transition-colors ${
                                            canGenerateMoment
                                              ? 'border-border/50 hover:bg-surface hover:border-border cursor-pointer'
                                              : 'border-amber-300/50 cursor-not-allowed'
                                          }`}
                              >
                                <ImageIcon className={`w-6 h-6 ${canGenerateMoment ? 'text-text-muted' : 'text-amber-500'}`} />
                                <span className={`text-[10px] ${canGenerateMoment ? 'text-text-muted' : 'text-amber-500'}`}>
                                  {canGenerateMoment
                                    ? `~${formatCredits(defaultModel ? getCreditsForModel(defaultModel.modelName) : getTTICreditsPerImage())}`
                                    : t('export.needsCharacterImages', 'Needs images')}
                                </span>
                              </button>
                            )}

                            {/* Aspect Ratio Toggle - bottom left corner, always visible (TTI only) */}
                            {mediaMode === 'tti' && (
                              <AspectRatioToggle
                                current={(momentAspectRatios[moment.id] || moment.aspectRatio || '16:9') as '1:1' | '16:9' | '9:16'}
                                onChange={(newRatio) => handleMomentAspectRatioChange(moment.id, newRatio)}
                                disabled={!canGenerateMoment}
                                alwaysVisible
                                position="bottom-left"
                              />
                            )}

                            {/* Aspect Ratio Badge - bottom right corner, always visible */}
                            <div
                              className="absolute -bottom-2 -right-2 px-1.5 py-0.5
                                        bg-panel/95 border border-border rounded shadow-md"
                            >
                              <span className="text-[9px] font-medium text-text-secondary">
                                {momentAspectRatios[moment.id] || moment.aspectRatio || '16:9'}
                              </span>
                            </div>

                            <MomentInfoButton
                              moment={moment}
                              characterNames={momentCharacterNames}
                              refMomentTitles={momentRefTitles}
                              sceneLocationName={momentLocationName}
                              onClickInfo={() => setMetadataMoment(moment)}
                            />

                            {/* Placeholder: Mobile kebab menu (Upload + Choose existing) */}
                            {mediaMode === 'tti' && (() => {
                              const placeholderMobileActions: ImageActionMenuItem[] = [
                                {
                                  id: 'upload',
                                  icon: Upload,
                                  label: t('illustration.uploadImage', 'Upload image'),
                                  onClick: () => handleUploadClick(moment),
                                  disabled: isUploading && uploadingMomentId === moment.id,
                                  loading: isUploading && uploadingMomentId === moment.id,
                                },
                                {
                                  id: 'pick',
                                  icon: ImagePlus,
                                  label: t('illustration.chooseExistingImage', 'Choose existing image'),
                                  onClick: () => setPickImageForMoment({ sectionId: selectedChapter.id, momentId: moment.id }),
                                  hidden: !hasAnyBookImages,
                                },
                              ];
                              return (
                                <ImageActionMenu
                                  actions={placeholderMobileActions}
                                  className="absolute top-1 right-1 z-20"
                                />
                              );
                            })()}

                            {/* Top right corner buttons on hover (TTI only, desktop) */}
                            {mediaMode === 'tti' && (
                              <div
                                className="absolute -top-2 -right-2 hidden lg:flex items-center gap-1
                                          opacity-0 group-hover:opacity-100 transition-opacity z-10"
                              >
                                {/* Upload image button */}
                                <RichTooltip content={t('illustration.uploadImage', 'Upload image')} size="compact">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUploadClick(moment);
                                  }}
                                  disabled={isUploading && uploadingMomentId === moment.id}
                                  className="w-6 h-6 flex items-center justify-center
                                            bg-panel border border-border rounded-full shadow-md
                                            hover:bg-highlight-hover disabled:cursor-not-allowed"
                                  aria-label={t('illustration.uploadImage', 'Upload image')}
                                >
                                  {isUploading && uploadingMomentId === moment.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                                  ) : (
                                    <Upload className="w-3 h-3 text-text-secondary" />
                                  )}
                                </button>
                                </RichTooltip>

                                {/* Choose existing image button */}
                                {hasAnyBookImages && (
                                  <RichTooltip content={t('illustration.chooseExistingImage', 'Choose existing image')} size="compact">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPickImageForMoment({ sectionId: selectedChapter.id, momentId: moment.id });
                                    }}
                                    className="w-6 h-6 flex items-center justify-center
                                              bg-panel border border-border rounded-full shadow-md
                                              hover:bg-highlight-hover hover:border-primary/50"
                                    aria-label={t('illustration.chooseExistingImage', 'Choose existing image')}
                                  >
                                    <ImagePlus className="w-3 h-3 text-violet-500" />
                                  </button>
                                  </RichTooltip>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Moment title */}
                        <p className="text-xs text-text-secondary truncate px-1" title={moment.title}>
                          {moment.title}
                        </p>

                        {/* Character + Location + RefMoment badges */}
                        {(() => {
                          const momentSceneLocation = getSceneLocation(moment, illustration.illustrationData?.locations);
                          return (momentCharacterIds.length > 0 || momentSceneLocation || (moment.refMoments && moment.refMoments.length > 0)) && (
                          <div className="flex flex-wrap gap-0.5 px-1">
                            {momentCharacterIds.map((id) => {
                              const char = characters.find((c) => c.id === id);
                              if (!char) return null;
                              const colorConfig = getCharacterColorById(id, characters);
                              const displayName = char.name.length > 8 ? char.name.substring(0, 8) + '…' : char.name;

                              return char.hasImage ? (
                                <RichTooltip
                                  key={id}
                                  content={
                                    <>
                                      <div className="font-medium text-text-primary">{char.name}</div>
                                      <div className="flex items-center gap-1 text-green-600 dark:text-green-400">
                                        <CheckCircle className="w-2.5 h-2.5 flex-shrink-0" />
                                        <span>{t('illustration.imageReady', 'Image ready')}</span>
                                      </div>
                                    </>
                                  }
                                >
                                  <span
                                    className={`inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded
                                               bg-green-500/15 text-green-600 dark:text-green-400`}
                                  >
                                    <CheckCircle className="w-2.5 h-2.5" />
                                    {displayName}
                                  </span>
                                </RichTooltip>
                              ) : (
                                <RichTooltip
                                  key={id}
                                  content={
                                    <>
                                      <div className="font-medium text-text-primary">{char.name}</div>
                                      <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                                        <AlertCircle className="w-2.5 h-2.5 flex-shrink-0" />
                                        <span>{t('illustration.characterImageMissing', '{{name}} - image missing', { name: char.name })}</span>
                                      </div>
                                    </>
                                  }
                                >
                                  <span
                                    className={`inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded
                                               ${colorConfig.bg} ${colorConfig.text}`}
                                  >
                                    {displayName}
                                  </span>
                                </RichTooltip>
                              );
                            })}
                            {momentSceneLocation && (() => {
                              const locColor = getLocationColorById(momentSceneLocation.id, availableLocations);
                              const locIndex = availableLocations.findIndex((l) => l.id === momentSceneLocation.id);
                              const locNumber = locIndex >= 0 ? locIndex + 1 : null;
                              return (
                              <RichTooltip
                                content={
                                  <>
                                    <div className={`flex items-center gap-1 ${locColor.text}`}>
                                      <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
                                      <span className="font-medium">{momentSceneLocation.name}</span>
                                    </div>
                                    {momentSceneLocation.description && (
                                      <p className="text-text-muted line-clamp-3">{momentSceneLocation.description}</p>
                                    )}
                                  </>
                                }
                              >
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded
                                             ${locColor.bg} ${locColor.text}`}
                                >
                                  <MapPin className="w-2.5 h-2.5" />
                                  {momentSceneLocation.name.length > 12
                                    ? `${momentSceneLocation.name.substring(0, 12)}…${locNumber !== null ? ` (${locNumber})` : ''}`
                                    : momentSceneLocation.name}
                                </span>
                              </RichTooltip>
                              );
                            })()}
                            {moment.refMoments?.map((ref) => {
                              const refTitle = allSectionMoments[ref.sectionId]
                                ?.find((m) => m.id === ref.momentId)?.title;
                              if (!refTitle) return null;
                              const displayTitle = refTitle.length > 10 ? refTitle.substring(0, 10) + '…' : refTitle;
                              return (
                                <RichTooltip
                                  key={ref.momentId}
                                  content={
                                    <>
                                      <div className="flex items-center gap-1 text-violet-600 dark:text-violet-400">
                                        <Link2 className="w-2.5 h-2.5 flex-shrink-0" />
                                        <span className="font-medium">{refTitle}</span>
                                      </div>
                                      {ref.reason && (
                                        <p className="text-text-muted">{ref.reason}</p>
                                      )}
                                    </>
                                  }
                                >
                                  <span
                                    className="inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded
                                               bg-violet-500/15 text-violet-600 dark:text-violet-400"
                                  >
                                    <Link2 className="w-2.5 h-2.5" />
                                    {displayTitle}
                                  </span>
                                </RichTooltip>
                              );
                            })}
                          </div>
                        );
                        })()}
                      </div>
                    );
                  })}
                </div>

                {/* Discover + Re-extract buttons */}
                <div className="flex items-center justify-between">
                  <RichTooltip content={t('export.discoverMomentHint', 'AI finds a missing moment in this section')} size="compact">
                  <button
                    onClick={handleDiscoverMoment}
                    disabled={isDiscovering || isExtracting}
                    className={cn(
                      'flex items-center gap-2 px-4 py-2 rounded-2xl text-[10px] font-bold tracking-[0.15em] uppercase',
                      'border border-border/40 bg-surface/80 shadow-sm backdrop-blur-sm',
                      'transition-all duration-200',
                      isDiscovering || isExtracting
                        ? 'opacity-50 cursor-not-allowed'
                        : 'hover:border-violet-500/50 hover:bg-highlight-hover active:scale-95'
                    )}
                  >
                    {isDiscovering ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500" strokeWidth={2} />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-violet-500" strokeWidth={2} />
                    )}
                    <span className="text-text-primary">
                      {isDiscovering
                        ? t('export.discovering', 'Discovering...')
                        : t('export.discoverMoment', 'Discover Moment')}
                    </span>
                  </button>
                  </RichTooltip>
                  <MomentDensityExtractButton
                    onExtract={handleExtractMoments}
                    isExtracting={isExtracting}
                    variant="secondary"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer with navigation */}
      <div className="flex-shrink-0 px-6 py-3 border-t border-border flex items-center justify-between">
        <Button
          variant="secondary"
          size="sm"
          onClick={handlePrev}
          disabled={!canGoPrev}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          {canGoPrev ? chapters[currentIndex - 1].name : t('export.previousChapter', 'Previous')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleNext}
          disabled={!canGoNext}
        >
          {canGoNext ? chapters[currentIndex + 1].name : t('export.nextChapter', 'Next')}
          <ChevronRight className="h-4 w-4 ml-1" />
        </Button>
      </div>

      {/* Moment Preview Modal */}
      {previewMoment && previewMoment.image?.imageUrl && (() => {
        const charNames = (previewMoment.characterIds ?? [])
          .map((id) => characters.find((c) => c.id === id)?.name)
          .filter((n): n is string => !!n);
        const refTitles: Record<string, string> = {};
        for (const ref of previewMoment.refMoments ?? []) {
          const title = allSectionMoments[ref.sectionId]?.find((m) => m.id === ref.momentId)?.title;
          if (title) refTitles[ref.momentId] = title;
        }
        const previewLocationName = previewMoment.sceneLocationId
          ? illustration.illustrationData?.locations?.[previewMoment.sceneLocationId]?.name
          : undefined;
        return (
          <ImagePreviewModal
            isOpen={!!previewMoment}
            onClose={() => setPreviewMoment(null)}
            imageUrl={previewMoment.image.imageUrl}
            title={previewMoment.title}
            prompt={previewMoment.image.prompt}
            tooltipContent={<MomentTooltipContent moment={previewMoment} characterNames={charNames} refMomentTitles={refTitles} sceneLocationName={previewLocationName} />}
            onInfoClick={() => {
              const moment = previewMoment;
              setPreviewMoment(null);
              setMetadataMoment(moment);
            }}
          />
        );
      })()}

      {/* Moment Swap Modal */}
      {swapMoment && (
        <ImageSwapModal
          isOpen={!!swapMoment}
          onClose={() => setSwapMoment(null)}
          currentImageUrl={swapMoment.moment.image?.imageUrl || ''}
          title={swapMoment.moment.title}
          bookId={bookId}
          entityType="moment"
          entityId={swapMoment.moment.id}
          sectionId={swapMoment.sectionId}
          aspectRatio={momentAspectRatios[swapMoment.moment.id] || swapMoment.moment.aspectRatio || swapMoment.moment.image?.aspectRatio || '16:9'}
          onSwap={handleSwapMomentConfirm}
          onDeleteVariant={handleDeleteVariant}
          isSwapping={isSwapping}
        />
      )}

      {/* Create Variant Modal */}
      {variantMoment && (
        <CreateVariantModal
          isOpen={!!variantMoment}
          onClose={() => setVariantMoment(null)}
          currentImageStoragePath={variantMoment.moment.image?.storagePath || ''}
          currentImageUrl={variantMoment.moment.image?.imageUrl || ''}
          title={variantMoment.moment.title}
          bookId={bookId}
          entityType="moment"
          entityId={variantMoment.moment.id}
          aspectRatio={momentAspectRatios[variantMoment.moment.id] || variantMoment.moment.aspectRatio || variantMoment.moment.image?.aspectRatio || '16:9'}
          onCreateVariant={handleCreateVariant}
          onCreateAnimationVariant={handleCreateAnimationVariant}
          onCreateMaskingVariant={handleCreateMaskingVariant}
          onGenerateAnimationStep={handleGenerateAnimationStep}
          onPromoteToBase={handlePromoteToBase}
          onSwapWithBase={handleSwapWithBase}
          isGenerating={sectionImages.isMomentGenerating(variantMoment.sectionId, variantMoment.moment.id)}
          isPromoting={isPromoting}
          onDeleteVariant={handleDeleteVariant}
          availableCharacters={characterIllustrations.characters}
          availableMomentsForRef={availableMomentsForImageRef.filter((m) => m.id !== variantMoment.moment.id)}
        />
      )}

      {/* Hidden file input for image upload */}
      <input
        ref={uploadFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadFileChange}
      />

      {/* Content Dialog (section content only) */}
      <ContentDialog
        visible={dialogState.visible}
        mode={dialogState.mode}
        title={dialogState.title}
        content={dialogState.content}
        entityType={dialogState.entityType}
        onClose={closeContentViewer}
        onSave={handleSaveContent}
        defaultMaximized
        features={{
          tts: true,
          textAnalysis: true,
          renderMarkdown: false,
        }}
        onNavigatePrev={canGoPrev ? handleDialogNavigatePrev : undefined}
        onNavigateNext={canGoNext ? handleDialogNavigateNext : undefined}
        canNavigatePrev={canGoPrev}
        canNavigateNext={canGoNext}
        prevSectionName={canGoPrev ? chapters[currentIndex - 1].name : undefined}
        nextSectionName={canGoNext ? chapters[currentIndex + 1].name : undefined}
      />

      {/* Moment Prompt Edit Modal */}
      {promptEditMoment && (
        <MomentPromptEditModal
          isOpen={!!promptEditMoment}
          onClose={() => setPromptEditMoment(null)}
          moment={promptEditMoment}
          onSave={handleSavePrompt}
          onRegenerate={handleRegeneratePrompt}
        />
      )}

      {/* Video Preview Modal */}
      {videoPreviewMoment && (() => {
        const vpVideoState = momentVideos.getVideoForMoment(videoPreviewMoment.id);
        return vpVideoState?.videoUrl ? (
          <VideoPreviewModal
            isOpen={!!videoPreviewMoment}
            onClose={() => setVideoPreviewMoment(null)}
            videoUrl={vpVideoState.videoUrl}
            title={videoPreviewMoment.title}
            prompt={vpVideoState.prompt}
            durationSeconds={vpVideoState.durationSeconds}
            onRegenerate={() => {
              setVideoPreviewMoment(null);
              setTtvConfirmMoment(videoPreviewMoment);
            }}
          />
        ) : null;
      })()}

      {/* Video Swap Modal */}
      {videoSwapMoment && (() => {
        const vsVideoState = momentVideos.getVideoForMoment(videoSwapMoment.moment.id);
        return (
          <VideoSwapModal
            isOpen={!!videoSwapMoment}
            onClose={() => setVideoSwapMoment(null)}
            currentVideoUrl={vsVideoState?.videoUrl || ''}
            title={videoSwapMoment.moment.title}
            bookId={bookId}
            momentId={videoSwapMoment.moment.id}
            onSwap={handleSwapVideoConfirm}
            isSwapping={isVideoSwapping}
          />
        );
      })()}

      {/* TTV Confirm Modal */}
      {ttvConfirmMoment && (
        <TTVConfirmModal
          isOpen={!!ttvConfirmMoment}
          onClose={() => setTtvConfirmMoment(null)}
          onConfirm={handleGenerateVideo}
          momentTitle={ttvConfirmMoment.title}
          momentImageUrl={ttvConfirmMoment.image?.imageUrl}
          aspectRatio={momentAspectRatios[ttvConfirmMoment.id] || ttvConfirmMoment.aspectRatio || ttvConfirmMoment.image?.aspectRatio || '16:9'}
        />
      )}

      {/* Book Image Picker Modal (assign existing image to moment) */}
      <BookImagePickerModal
        visible={!!pickImageForMoment}
        onClose={() => setPickImageForMoment(null)}
        bookId={bookId}
        chapters={chapters}
        onSelect={handleAssignBookImage}
        isAssigning={isAssigningImage}
      />

      {/* Moment Reference Image Modal (shown before model selector — style anchor + multi-select up to 3) */}
      {momentRefPending && (
        <MomentRefImageModal
          isOpen={!!momentRefPending}
          onClose={() => setMomentRefPending(null)}
          onSelect={(selections, mode) => {
            if (!momentRefPending || selections.length === 0) return;
            const { moment, altKey } = momentRefPending;
            setMomentRefPending(null);
            const sceneRefs = mode === 'scene' ? selections : undefined;
            const styleRef = mode === 'style' ? selections[0] : undefined;
            const moodRef = mode === 'mood' ? selections[0] : undefined;
            proceedAfterMomentRef(moment, sceneRefs, altKey, styleRef, moodRef, mode);
          }}
          onSkip={() => {
            if (momentRefPending) {
              const { moment, altKey } = momentRefPending;
              setMomentRefPending(null);
              proceedAfterMomentRef(moment, undefined, altKey);
            }
          }}
          availableMoments={allMomentsWithImages}
          currentSectionId={selectedChapter?.id || ''}
          targetMomentId={momentRefPending.moment.id}
          targetLocationId={momentRefPending.moment.sceneLocationId}
          suggestedMomentIds={momentRefPending.moment.refMoments
            ?.map((ref) => ref.momentId)
            .filter((id) => allMomentsWithImages.some((m) => m.id === id))}
        />
      )}

      {/* TTI Model Selector Modal (for moment image generation) */}
      {pendingMoment && defaultModel && (
        <TTIModelSelectorModal
          isOpen={!!pendingMoment}
          onClose={() => setPendingMoment(null)}
          onSelect={(modelName) => {
            if (pendingMoment) {
              handleGenerateMomentImage(pendingMoment.moment, modelName, pendingMoment.momentRefs, pendingMoment.altKey, pendingMoment.momentStyleRef, pendingMoment.momentMoodRef);
              setPendingMoment(null);
            }
          }}
          ttiModels={ttiModels}
          defaultModelName={defaultModel.modelName}
          getCreditsForModel={getCreditsForModel}
          momentRefs={pendingMoment.momentRefs}
          momentStyleRef={pendingMoment.momentStyleRef}
          momentMoodRef={pendingMoment.momentMoodRef}
          momentRefMode={pendingMoment.momentRefMode}
          previewContext={
            selectedChapter
              ? {
                  useCase: 'moment-generate',
                  bookId,
                  sectionId: selectedChapter.id,
                  momentId: pendingMoment.moment.id,
                  sceneRefStoragePaths: pendingMoment.momentRefs?.map((r) => r.storagePath) ?? [],
                }
              : undefined
          }
          onRegeneratePrompt={
            selectedChapter
              ? () => sectionImages.regenerateMomentPrompt(selectedChapter.id, pendingMoment.moment.id)
              : undefined
          }
          onEditMomentDetails={() => setMetadataMoment(pendingMoment.moment)}
          suppressEscape={!!metadataMoment || !!promptEditMoment}
          refreshSignal={ttiPreviewRefreshSignal}
        />
      )}

      {/* TTI Model Selector Modal (for VARIANT generation) */}
      {pendingVariant && defaultModel && (
        <TTIModelSelectorModal
          isOpen={!!pendingVariant}
          onClose={() => setPendingVariant(null)}
          onSelect={(modelName) => {
            finalizeVariantGeneration(modelName);
          }}
          ttiModels={
            pendingVariant.type === 'masking'
              ? ttiModels.filter((m) => (m.capabilities as { imageEditing?: boolean }).imageEditing === true)
              : ttiModels
          }
          defaultModelName={
            pendingVariant.type === 'masking'
              ? (ttiModels.find((m) => (m.capabilities as { imageEditing?: boolean }).imageEditing === true)?.modelName ?? defaultModel.modelName)
              : defaultModel.modelName
          }
          getCreditsForModel={getCreditsForModel}
          previewContext={
            pendingVariant.type === 'single'
              ? {
                  useCase: 'moment-variant',
                  bookId,
                  sectionId: pendingVariant.sectionId,
                  momentId: pendingVariant.moment.id,
                  sourceImageStoragePath: (pendingVariant.data as CreateVariantData).sourceImageStoragePath,
                  variationPrompt: (pendingVariant.data as CreateVariantData).variationPrompt,
                  contextImageStoragePath: (pendingVariant.data as CreateVariantData).contextRefStoragePath,
                }
              : undefined
          }
          sourceImagePreview={
            pendingVariant.type === 'single' && (pendingVariant.data as CreateVariantData).sourceImageUrl
              ? { imageUrl: (pendingVariant.data as CreateVariantData).sourceImageUrl! }
              : undefined
          }
          contextImagePreview={
            pendingVariant.type === 'single' && (pendingVariant.data as CreateVariantData).contextRefImageUrl
              ? {
                  imageUrl: (pendingVariant.data as CreateVariantData).contextRefImageUrl!,
                  label: (pendingVariant.data as CreateVariantData).contextRefLabel,
                }
              : undefined
          }
        />
      )}

      {/* Narrator Style Prompt Dialog — gear button in TTSVoiceSelectorSendButton.
          PATCHes book_data.book.audioNarratorStylePrompt; both single-voice TTS
          and Multi-Voice parser-route consume that field as the narrator anchor. */}
      {stylePromptOpen && (
        <NarratorStylePromptDialog
          bookId={bookId}
          currentPrompt={narratorStylePrompt}
          bookType={bookType}
          bookLanguage={(bookLanguage as 'de' | 'en') || 'de'}
          onClose={() => setStylePromptOpen(false)}
          onSave={(value) => {
            setNarratorStylePrompt(value);
            setStylePromptOpen(false);
          }}
        />
      )}

      {/* Voice Assignment Editor (Multi-Voice TTS) */}
      <VoiceAssignmentEditor
        isOpen={showVoiceAssignmentEditor}
        onClose={() => { setShowVoiceAssignmentEditor(false); sectionAudio.refreshHistory(); }}
        sectionId={selectedChapter.id}
        bookId={bookId}
        sectionText={sectionContent}
        sectionName={selectedChapter.name}
        bookLanguage={bookLanguage as 'de' | 'en'}
        onNavigatePrev={canGoPrev ? handlePrev : undefined}
        onNavigateNext={canGoNext ? handleNext : undefined}
        canNavigatePrev={canGoPrev}
        canNavigateNext={canGoNext}
        prevSectionName={canGoPrev ? chapters[currentIndex - 1].name : undefined}
        nextSectionName={canGoNext ? chapters[currentIndex + 1].name : undefined}
      />

      {/* Moment Metadata Modal (read-only + pin functionality) */}
      {metadataMoment && (() => {
        // Find fresh moment from illustration state to ensure we show pinned elements immediately
        const freshMoment = chapterMoments.find((m) => m.id === metadataMoment.id) || metadataMoment;
        
        return (
          <MomentMetadataModal
            isOpen={!!metadataMoment}
            onClose={() => {
              setMetadataMoment(null);
              // If the TTI model selector is stacked underneath, refresh its cached
              // preview so edits to moment details are reflected immediately.
              if (pendingMoment) setTtiPreviewRefreshSignal((n) => n + 1);
            }}
            moment={freshMoment}
            sceneLocation={getSceneLocation(freshMoment, illustration.illustrationData?.locations)}
            characters={characters}
            sections={chapters}
            allSectionMoments={allSectionMoments}
            bookId={bookId}
            sectionId={selectedChapter.id}
            onUpdateLocation={sectionMoments.updateLocation}
            bookLanguage={bookLanguage}
            onReassignLocation={(secId, momId) =>
              sectionMoments.reassignMomentLocation(secId, momId, sectionContent || '', illustration.storyTitle)
            }
            onApplyReassignment={sectionMoments.applyReassignment}
            isReassigning={sectionMoments.isReassigning(freshMoment.id)}
            onOpenPromptEdit={() => {
              setPromptEditMoment(freshMoment);
            }}
            isPromptEditOpen={!!promptEditMoment}
            onUpdateMomentFields={(fields) =>
              sectionMoments.updateMomentFields(selectedChapter.id, freshMoment.id, fields)
            }
            availableLocations={availableLocations}
            availableCameraPerspectives={availableCameraPerspectives}
            availableMoods={availableMoods}
          />
        );
      })()}
    </div>
  );
}
