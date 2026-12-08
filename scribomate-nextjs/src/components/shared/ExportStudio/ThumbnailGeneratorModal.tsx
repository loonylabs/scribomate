/**
 * ThumbnailGeneratorModal - Fullscreen redesign with responsive layout.
 *
 * Layout selection:
 *   - ≥ xl: 3-panel (gallery rail · stage · controls)
 *   - md – xl: 2-panel (stage · controls), gallery as horizontal strip under stage
 *   - < md: stage fullscreen + bottom sheet (vaul) for controls
 *
 * The stage hosts the active thumbnail preview (generate mode) or the base-image
 * hero / preview (compose mode). Controls live in the right panel / bottom sheet.
 */

'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Loader2, Palette, MessageSquare, UserRound, Sparkles, Dices, Layers, Plus, ChevronDown, CheckCircle2, BookOpen } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { ImageLightbox } from '@/components/shared/ImageLightbox';
import { ImagePickerModal, type ImageReferenceSelection, type MomentImageOption } from '@/components/shared/ImagePicker';
import { ThumbnailComposeTab } from './ThumbnailComposeTab';
import { TTIModelSelectorModal } from '@/components/shared/sidepanel/IllustrationExport/TTIModelSelectorModal';
import { useExportThumbnail } from '@/lib/hooks/exports/useExportThumbnail';
import { useExportThumbnailCompose } from '@/lib/hooks/exports/useExportThumbnailCompose';
import { useTTIModelSelection } from '@/lib/hooks/illustration/useTTIModelSelection';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { THUMBNAIL_PRESETS, THUMBNAIL_MOODS, getDefaultMoodForAgeGroup, type ThumbnailPresetId, type ThumbnailMoodId, type OverlayPresetId } from '@/lib/config/thumbnail';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { ThumbnailStage } from './thumbnail/ThumbnailStage';
import { ComposeLivePreview } from './thumbnail/ComposeLivePreview';
import { ThumbnailGalleryRail } from './thumbnail/ThumbnailGalleryRail';
import { ThumbnailGalleryStrip } from './thumbnail/ThumbnailGalleryStrip';
import { ThumbnailDesktopLayout } from './thumbnail/layouts/ThumbnailDesktopLayout';
import { ThumbnailSheetLayout } from './thumbnail/layouts/ThumbnailSheetLayout';
import { ModeTabs } from './thumbnail/ModeTabs';
import { SectionFrame } from './thumbnail/SectionFrame';
import { TextOverlaySection } from './thumbnail/sections/TextOverlaySection';
import { StyleRefChips, ImageRefChips } from './thumbnail/RefChips';
import {
  ASPECT_DIMENSIONS,
  DEFAULT_IMAGE_TRANSFORM,
  renderComposeToCanvas,
  type ImageTransform,
} from './thumbnail/composeCanvas';
import { useImageElement } from '@/lib/hooks/media/useImageElement';
import { getOverlayPreset } from '@/lib/config/thumbnail';
import type { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';
import type { ThumbnailData, ThumbnailTextConfig } from '@/types/series.types';
import type { BookSeoMetadata } from '@/types/series.types';
import type { ThumbnailContext } from '@/types/ScribomateBookData';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';

type AspectRatio = '16:9' | '1:1' | '9:16' | '3:4';
type ThumbnailMode = 'generate' | 'compose';

/**
 * Compact panel that confirms a story analysis ran and reveals the four
 * extracted fields on demand. Kept inline because (a) it is only used by
 * this modal and (b) the spec caps it well under the "extract to a file"
 * threshold of ~50 lines.
 */
function ThumbnailContextPanel({
  context,
  isExpanded,
  isReanalyzing,
  onToggle,
  onReanalyze,
}: {
  context: ThumbnailContext;
  isExpanded: boolean;
  isReanalyzing: boolean;
  onToggle: () => void;
  onReanalyze: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between text-xs text-text-secondary hover:text-text-primary transition-colors"
      >
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
          {t('export.thumbnailStoryAnalyzed', 'Story analyzed')}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 text-text-muted transition-transform',
            isExpanded && 'rotate-180',
          )}
        />
      </button>

      {isExpanded && (
        <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed">
          <ContextField label={t('export.thumbnailStoryHook', 'Story Hook')} value={context.storyHook} />
          <ContextField label={t('export.thumbnailDramaticMoment', 'Dramatic Moment')} value={context.keyDramaticMoment} />
          <ContextField label={t('export.thumbnailEmotionalArc', 'Emotional Arc')} value={context.emotionalArc} />
          <ContextField label={t('export.thumbnailMainCharacter', 'Main Character')} value={context.mainCharacterCore} />
          <button
            type="button"
            onClick={onReanalyze}
            disabled={isReanalyzing}
            className="mt-1 inline-flex items-center gap-1 text-[10px] text-text-muted hover:text-text-secondary disabled:opacity-50"
          >
            {isReanalyzing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <BookOpen className="h-3 w-3" />
            )}
            {t('export.thumbnailReanalyze', 'Re-analyze')}
          </button>
        </div>
      )}
    </div>
  );
}

function ContextField({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="flex flex-col">
      <span className="text-text-muted">{label}</span>
      <span className="text-text-primary">{value}</span>
    </div>
  );
}

const DEFAULT_TEXT_CONFIG: ThumbnailTextConfig = {
  position: 'bottom-center',
  titleColor: '#FFFFFF',
  subtitleColor: '#CCCCCC',
  size: 128,
  background: { enabled: true, color: '#000000' },
};

interface ThumbnailGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookId: string;
  bookTitle: string;
  thumbnails: ThumbnailData[];
  activeThumbnailIndex: number;
  onThumbnailUpdate?: (thumbnail: ThumbnailData) => void;
  onDeleteThumbnail?: (generatedAt: string) => void;
  onSetActiveThumbnail?: (index: number) => void;
  thumbnailReferenceIds: string[];
  onThumbnailReferenceIdsChange: (ids: string[]) => void;
  characterRefs: ImageReferenceSelection[];
  onCharacterRefsChange: (refs: ImageReferenceSelection[]) => void;
  availableCharacters: CharacterWithStatus[];
  availableMoments?: MomentImageOption[];
  seoData?: BookSeoMetadata | null;
  targetAgeGroup?: string;
  audience?: string;
  /**
   * Story-derived narrative context (TI01) loaded from book_data.book.thumbnailContext.
   * When present, the modal restores it on open so the user does not pay for a
   * second extraction; the "Story analysieren" button stays available for
   * re-analysis after section edits.
   */
  initialThumbnailContext?: ThumbnailContext | null;
}

export function ThumbnailGeneratorModal(props: ThumbnailGeneratorModalProps) {
  const { isOpen, onClose, bookId, bookTitle, thumbnails, activeThumbnailIndex } = props;

  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const { confirmAsync } = useConfirmDialog();

  // Layout breakpoint: xl+ => 3-panel desktop, < md => mobile sheet, otherwise tablet 2-panel
  const isMobile = useMediaQuery('(max-width: 767px)');

  // ---- Settings state -----------------------------------------------------------
  const [selectedPresetId, setSelectedPresetId] = useState<ThumbnailPresetId>('youtube-thumbnail');
  const [customAspectRatio, setCustomAspectRatio] = useState<AspectRatio>('16:9');
  const [userHint, setUserHint] = useState('');
  const [titleText, setTitleText] = useState(bookTitle || '');
  const [subtitleText, setSubtitleText] = useState('');
  const [textConfig, setTextConfig] = useState<ThumbnailTextConfig>(DEFAULT_TEXT_CONFIG);
  const [showRefModal, setShowRefModal] = useState(false);
  const [showCharModal, setShowCharModal] = useState(false);
  const [pendingGenerate, setPendingGenerate] = useState<{ regenerate: boolean } | null>(null);

  // Compose-mode lifted state (so Stage can render the live composed canvas)
  const [composeImage, setComposeImage] = useState<ImageReferenceSelection | null>(null);
  const [showComposeImageModal, setShowComposeImageModal] = useState(false);
  const [overlayPresetId, setOverlayPresetId] = useState<OverlayPresetId | null>(null);
  const [overlayColor, setOverlayColor] = useState('#000000');
  const [overlayOpacity, setOverlayOpacity] = useState(0.8);
  const [imageTransform, setImageTransform] = useState<ImageTransform>(DEFAULT_IMAGE_TRANSFORM);
  const { image: composeLoadedImage, loading: composeImageLoading } = useImageElement(composeImage?.imageUrl);

  const [selectedMood, setSelectedMood] = useState<ThumbnailMoodId | undefined>(
    () => getDefaultMoodForAgeGroup(props.targetAgeGroup),
  );

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [isSuggestingTitle, setIsSuggestingTitle] = useState(false);
  const [isSuggestingSubtitle, setIsSuggestingSubtitle] = useState(false);
  const [titleSuggestions, setTitleSuggestions] = useState<string[]>([]);
  const [subtitleSuggestions, setSubtitleSuggestions] = useState<string[]>([]);

  // Curiosity-Gap: thumbnailContext (TI01) — extracted once from section content,
  // gates the title-suggest button. Re-analysis is the user's responsibility
  // after section edits (no auto-invalidation in this story).
  const [thumbnailContext, setThumbnailContext] = useState<ThumbnailContext | null>(null);
  const [isExtractingContext, setIsExtractingContext] = useState(false);
  const [isContextExpanded, setIsContextExpanded] = useState(false);

  const { ttiModels, defaultModel, getCreditsForModel } = useTTIModelSelection();

  const activeThumbnail = thumbnails[activeThumbnailIndex] || null;

  // Hydrate-once-per-session pattern.
  //
  // VideoDetail loads `book_data` lazily on modal open (VideoDetail.tsx:837),
  // so `activeThumbnail` and `props.initialThumbnailContext` are typically
  // null at the moment of the false→true `isOpen` transition. We must hydrate
  // when the data finally arrives, not on a fixed timing event — otherwise
  // persisted form fields (titleText, subtitleText, textConfig, mood, …) and
  // story context never make it into local state after an app reload.
  //
  // Two refs keep the concerns separate: form-field hydration triggers on
  // `activeThumbnail` arrival, context hydration on `props.initialThumbnailContext`
  // arrival. Both reset on close so re-opening starts fresh; while open, they
  // ensure user edits / extractions are not clobbered by late-arriving props.
  const hasHydratedFormRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      hasHydratedFormRef.current = false;
      return;
    }
    if (hasHydratedFormRef.current) return;
    if (activeThumbnail) {
      setTitleText(activeThumbnail.titleText || bookTitle || '');
      setSubtitleText(activeThumbnail.subtitleText || '');
      if (activeThumbnail.textConfig) setTextConfig(activeThumbnail.textConfig);
      if (activeThumbnail.presetId) setSelectedPresetId(activeThumbnail.presetId as ThumbnailPresetId);
      if (activeThumbnail.aspectRatio) setCustomAspectRatio(activeThumbnail.aspectRatio);
      if (activeThumbnail.mood) setSelectedMood(activeThumbnail.mood as ThumbnailMoodId);
      if (activeThumbnail.userHint) setUserHint(activeThumbnail.userHint);
      if (activeThumbnail.titleSuggestions?.length) setTitleSuggestions(activeThumbnail.titleSuggestions);
      if (activeThumbnail.subtitleSuggestions?.length) setSubtitleSuggestions(activeThumbnail.subtitleSuggestions);
      hasHydratedFormRef.current = true;
    } else if (bookTitle) {
      // No thumbnail yet — seed bookTitle as starting point, but don't lock
      // so that activeThumbnail can still hydrate the form when it arrives.
      setTitleText(bookTitle);
    }
  }, [isOpen, activeThumbnail, bookTitle]);

  const hasHydratedContextRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      hasHydratedContextRef.current = false;
      return;
    }
    if (hasHydratedContextRef.current) return;
    if (props.initialThumbnailContext) {
      setThumbnailContext(props.initialThumbnailContext);
      setIsContextExpanded(false);
      hasHydratedContextRef.current = true;
    }
  }, [isOpen, props.initialThumbnailContext]);

  const [mode, setMode] = useState<ThumbnailMode>('generate');

  const { status, thumbnailData: generatedThumbnail, errorMessage, initiate } = useExportThumbnail(bookId);
  const {
    status: composeStatus,
    thumbnailData: composedThumbnail,
    errorMessage: composeErrorMessage,
    initiate: initiateCompose,
  } = useExportThumbnailCompose();

  const isGenerating = status === 'pending' || status === 'processing';
  const isComposing = composeStatus === 'pending' || composeStatus === 'processing';
  const isBusy = isGenerating || isComposing;

  const selectedPreset = THUMBNAIL_PRESETS.find((p) => p.id === selectedPresetId) || THUMBNAIL_PRESETS[0];
  const effectiveAspectRatio: AspectRatio = selectedPresetId === 'custom' ? customAspectRatio : selectedPreset.aspectRatio;

  const onThumbnailUpdateRef = useRef(props.onThumbnailUpdate);
  onThumbnailUpdateRef.current = props.onThumbnailUpdate;

  useEffect(() => {
    if (generatedThumbnail) onThumbnailUpdateRef.current?.(generatedThumbnail);
  }, [generatedThumbnail]);
  useEffect(() => {
    if (composedThumbnail) onThumbnailUpdateRef.current?.(composedThumbnail);
  }, [composedThumbnail]);

  /** Render the live compose state to an offscreen high-res canvas and submit. */
  const handleSubmitCompose = useCallback(() => {
    if (!bookId || !composeImage || !composeLoadedImage) return;

    const dims = ASPECT_DIMENSIONS[effectiveAspectRatio] || ASPECT_DIMENSIONS['16:9'];
    const offscreen = document.createElement('canvas');
    offscreen.width = dims.width;
    offscreen.height = dims.height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    const preset = overlayPresetId ? getOverlayPreset(overlayPresetId) : undefined;
    renderComposeToCanvas(ctx, {
      image: composeLoadedImage,
      canvasWidth: offscreen.width,
      canvasHeight: offscreen.height,
      imageTransform,
      overlayPresetId,
      overlayColor,
      overlayOpacity,
      textConfig,
      titleText,
      subtitleText,
      textAlign: preset?.textAlign,
    });

    const dataUrl = offscreen.toDataURL('image/png');
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');

    initiateCompose({
      bookId,
      imageBase64: base64,
      aspectRatio: effectiveAspectRatio,
      presetId: selectedPresetId,
      overlayPresetId: overlayPresetId || undefined,
      overlayColor,
      overlayOpacity,
      titleText: titleText.trim() || undefined,
      subtitleText: subtitleText.trim() || undefined,
      textConfig: (titleText.trim() || subtitleText.trim()) ? textConfig : undefined,
      sourceImagePath: composeImage.storagePath || undefined,
      titleSuggestions: titleSuggestions.length > 0 ? titleSuggestions : undefined,
      subtitleSuggestions: subtitleSuggestions.length > 0 ? subtitleSuggestions : undefined,
    });
  }, [
    bookId, composeImage, composeLoadedImage, effectiveAspectRatio, selectedPresetId,
    overlayPresetId, overlayColor, overlayOpacity, imageTransform,
    textConfig, titleText, subtitleText, initiateCompose,
    titleSuggestions, subtitleSuggestions,
  ]);

  const handleExtractContext = useCallback(async () => {
    if (!bookId || isExtractingContext) return;
    setIsExtractingContext(true);
    try {
      let ctx: ThumbnailContext | null = null;
      let quotaInfo: { creditsUsed?: number; creditsRemaining?: number; costInDollars?: number } | undefined;

      try {
        const r = await postViaJobPipeline<{ thumbnailContext: ThumbnailContext | null }>(
          '/api/ai/thumbnail/extract-context/initiate',
          { bookId },
          { context: 'ThumbnailGeneratorModal.extractContext' },
        );
        ctx = r.data.thumbnailContext;
        quotaInfo = {
          creditsUsed: r.quotaInfo.creditsUsed,
          creditsRemaining: 0,
          costInDollars: r.quotaInfo.costDollars ?? 0,
        };
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          return;
        }
        // Worker throws "No section content available — extraction skipped"
        // when there's nothing to analyze. Surface it as the no-content branch.
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('No section content')) {
          ctx = null;
        } else {
          toast.error(t('export.thumbnailAnalyzeError', 'Story analysis failed'));
          return;
        }
      }

      if (ctx) {
        setThumbnailContext(ctx);
        setIsContextExpanded(false);
        if (quotaInfo) {
          toast.successWithQuota(t('export.thumbnailStoryAnalyzed', 'Story analyzed'), quotaInfo);
        } else {
          toast.success(t('export.thumbnailStoryAnalyzed', 'Story analyzed'));
        }
      } else {
        // Backend returned thumbnailContext: null (no section content yet).
        toast.error(t('export.thumbnailNoStoryContent', 'No story content to analyze yet'));
      }
    } catch {
      toast.error(t('export.thumbnailAnalyzeError', 'Story analysis failed'));
    } finally {
      setIsExtractingContext(false);
    }
  }, [bookId, isExtractingContext, toast, notifyCredits, t]);

  const handleSuggestTitle = useCallback(async () => {
    if (!bookId || isSuggestingTitle) return;
    setIsSuggestingTitle(true);
    setTitleSuggestions([]);
    try {
      // Compose-Mode: use the chosen image's description as a visual anchor.
      // Compose-Image carries Character or Moment description; either is a
      // useful proxy for the TTI prompt for Curiosity-Gap coordination.
      const sceneDesc = mode === 'compose' && composeImage?.description
        ? composeImage.description
        : undefined;

      const requestBody = {
        bookId, bookTitle, audience: props.audience, targetAgeGroup: props.targetAgeGroup,
        mood: selectedMood, seoTitle: props.seoData?.youtube?.title, seoTags: props.seoData?.youtube?.tags,
        thumbnailContext: thumbnailContext ?? undefined,
        selectedSceneDescription: sceneDesc,
      };

      let suggestions: string[] = [];
      let quotaInfo: { creditsUsed?: number; creditsRemaining?: number; costInDollars?: number } | undefined;

      const r = await postViaJobPipeline<{ suggestions: string[] }>(
        '/api/ai/thumbnail/suggest-title/initiate',
        requestBody,
        { context: 'ThumbnailGeneratorModal.suggestTitle' },
      );
      suggestions = r.data.suggestions ?? [];
      quotaInfo = {
        creditsUsed: r.quotaInfo.creditsUsed,
        creditsRemaining: 0,
        costInDollars: r.quotaInfo.costDollars ?? 0,
      };

      setTitleSuggestions(suggestions);
      if (suggestions.length > 0) setTitleText(suggestions[0]);
      if (quotaInfo) toast.successWithQuota(t('export.titleSuggestionsGenerated', 'Title suggestions generated'), quotaInfo);
    } catch (err) {
      if (err instanceof InsufficientCreditsError) notifyCredits(err);
    } finally { setIsSuggestingTitle(false); }
  }, [bookId, bookTitle, props.seoData, isSuggestingTitle, toast, notifyCredits, t, props.audience, props.targetAgeGroup, selectedMood, thumbnailContext, mode, composeImage]);

  const handleSuggestSubtitle = useCallback(async () => {
    if (!bookId || isSuggestingSubtitle) return;
    setIsSuggestingSubtitle(true);
    setSubtitleSuggestions([]);
    try {
      const requestBody = {
        bookId, bookTitle, audience: props.audience, targetAgeGroup: props.targetAgeGroup,
        mood: selectedMood, thumbnailTitle: titleText.trim() || undefined,
        seoDescription: props.seoData?.youtube?.description, seoTags: props.seoData?.youtube?.tags,
        thumbnailContext: thumbnailContext ?? undefined,
      };

      let suggestions: string[] = [];
      let quotaInfo: { creditsUsed?: number; creditsRemaining?: number; costInDollars?: number } | undefined;

      const r = await postViaJobPipeline<{ suggestions: string[] }>(
        '/api/ai/thumbnail/suggest-subtitle/initiate',
        requestBody,
        { context: 'ThumbnailGeneratorModal.suggestSubtitle' },
      );
      suggestions = r.data.suggestions ?? [];
      quotaInfo = {
        creditsUsed: r.quotaInfo.creditsUsed,
        creditsRemaining: 0,
        costInDollars: r.quotaInfo.costDollars ?? 0,
      };

      setSubtitleSuggestions(suggestions);
      if (suggestions.length > 0) setSubtitleText(suggestions[0]);
      if (quotaInfo) toast.successWithQuota(t('export.subtitleSuggestionsGenerated', 'Subtitle suggestions generated'), quotaInfo);
    } catch (err) {
      if (err instanceof InsufficientCreditsError) notifyCredits(err);
    } finally { setIsSuggestingSubtitle(false); }
  }, [bookId, bookTitle, titleText, props.seoData, isSuggestingSubtitle, toast, notifyCredits, t, props.audience, props.targetAgeGroup, selectedMood, thumbnailContext]);

  const handleGenerateClick = useCallback((regenerate: boolean = false) => {
    if (!bookId) return;
    // Always open the selector modal — it carries the reference-image preview,
    // generation-preview and credit cost in addition to model choice. Skipping
    // it (even with one model) would hide that functionality.
    if (ttiModels.length > 0) setPendingGenerate({ regenerate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, ttiModels.length]);

  /**
   * Reset the modal to its first-open state — deselects the active thumbnail
   * and clears every form input. Triggered by the gallery "+ New" affordance,
   * which used to immediately generate; now it sets up a clean draft so the
   * user can configure inputs before hitting Create New / Create Thumbnail.
   */
  const handleStartNewDraft = useCallback(() => {
    setMode('generate');
    setSelectedPresetId('youtube-thumbnail');
    setCustomAspectRatio('16:9');
    setUserHint('');
    setTitleText(bookTitle || '');
    setSubtitleText('');
    setTextConfig(DEFAULT_TEXT_CONFIG);
    setSelectedMood(getDefaultMoodForAgeGroup(props.targetAgeGroup));
    setTitleSuggestions([]);
    setSubtitleSuggestions([]);
    setComposeImage(null);
    setOverlayPresetId(null);
    setOverlayColor('#000000');
    setOverlayOpacity(0.8);
    setImageTransform(DEFAULT_IMAGE_TRANSFORM);
    props.onThumbnailReferenceIdsChange([]);
    props.onCharacterRefsChange([]);
    // Deselect any active thumbnail — out-of-range index resolves to null
    props.onSetActiveThumbnail?.(-1);
  }, [bookTitle, props]);

  const doGenerate = useCallback(async (regenerate: boolean = false, modelName?: string) => {
    if (!bookId) return;
    await initiate({
      bookId,
      aspectRatio: effectiveAspectRatio,
      presetId: selectedPresetId,
      titleText: titleText.trim() || undefined,
      subtitleText: subtitleText.trim() || undefined,
      textConfig: (titleText.trim() || subtitleText.trim()) ? textConfig : undefined,
      thumbnailReferenceIds: props.thumbnailReferenceIds.length > 0 ? props.thumbnailReferenceIds : undefined,
      characterReferences: props.characterRefs.length > 0
        ? props.characterRefs.map(({ id, name, description, storagePath, type }) => ({ id, name, description, storagePath, type }))
        : undefined,
      userHint: userHint.trim() || undefined,
      ttiModel: modelName || defaultModel?.modelName,
      mood: selectedMood,
      titleSuggestions: titleSuggestions.length > 0 ? titleSuggestions : undefined,
      subtitleSuggestions: subtitleSuggestions.length > 0 ? subtitleSuggestions : undefined,
      ...(regenerate && activeThumbnail?.prompt && { optimizedPrompt: activeThumbnail.prompt }),
    });
  }, [bookId, effectiveAspectRatio, selectedPresetId, titleText, subtitleText, textConfig, props.thumbnailReferenceIds, props.characterRefs, userHint, activeThumbnail, initiate, defaultModel, selectedMood, titleSuggestions, subtitleSuggestions]);

  // Wrap parent's delete callback with a confirm-dialog guard. The trash
  // icon in the gallery used to delete on click without confirmation, which
  // was inconsistent with delete-flows elsewhere in the app. MUST be defined
  // above the `if (!isOpen) return null` early-return — calling a hook below
  // a conditional return violates the Rules of Hooks (the hook count drops
  // to zero between renders when the modal is closed).
  const handleDeleteThumbnail = useCallback(
    async (generatedAt: string) => {
      if (!props.onDeleteThumbnail) return;
      const confirmed = await confirmAsync({
        title: t('export.deleteThumbnailTitle', 'Delete thumbnail?'),
        message: t(
          'export.deleteThumbnailMessage',
          'This thumbnail will be permanently removed. This cannot be undone.',
        ),
        confirmText: t('common.delete', 'Delete'),
        destructive: true,
      });
      if (!confirmed) return;
      props.onDeleteThumbnail(generatedAt);
    },
    [props, confirmAsync, t],
  );

  if (!isOpen) return null;

  const customAspectRatioOptions: Array<{ value: AspectRatio; label: string }> = [
    { value: '16:9', label: '16:9' },
    { value: '1:1', label: '1:1' },
    { value: '9:16', label: '9:16' },
    { value: '3:4', label: '3:4' },
  ];

  // ---- Slot builders ------------------------------------------------------------

  const headerNode = (
    <div className="flex items-center justify-between p-4 border-b border-border bg-panel/95 backdrop-blur-sm">
      <div>
        <h2 className="text-lg font-semibold text-text-primary">
          {t('export.thumbnailGenerator', 'Thumbnail Generator')}
        </h2>
        <p className="text-xs text-text-muted mt-0.5">{bookTitle}</p>
      </div>
      <div className="flex items-center gap-3">
        {/* Mode tabs (desktop / tablet — mobile lives in sheet header) */}
        {!isMobile && <ModeTabs mode={mode} onChange={setMode} disabled={isBusy} />}
        <button
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          disabled={isBusy}
        >
          <X className="w-5 h-5 text-text-muted" />
        </button>
      </div>
    </div>
  );

  const stageNode = (
    <ThumbnailStage
      mode={mode}
      activeThumbnail={activeThumbnail}
      composeBaseImage={composeImage ? { imageUrl: composeImage.imageUrl, name: composeImage.name } : null}
      composePreviewSlot={
        mode === 'compose' && composeImage ? (
          <ComposeLivePreview
            imageUrl={composeImage.imageUrl}
            aspectRatio={effectiveAspectRatio}
            imageTransform={imageTransform}
            overlayPresetId={overlayPresetId}
            overlayColor={overlayColor}
            overlayOpacity={overlayOpacity}
            textConfig={textConfig}
            titleText={titleText}
            subtitleText={subtitleText}
          />
        ) : undefined
      }
      onGenerateClick={() => handleGenerateClick(false)}
      onPickBaseImage={() => setShowComposeImageModal(true)}
      onLightbox={(url) => setLightboxUrl(url)}
      disabled={isBusy}
    />
  );

  const downloadFilenamePrefix = `${bookTitle}-thumbnail`;

  const galleryRailNode = (
    <ThumbnailGalleryRail
      thumbnails={thumbnails}
      activeIndex={activeThumbnailIndex}
      onSelect={(i) => props.onSetActiveThumbnail?.(i)}
      onDelete={props.onDeleteThumbnail ? handleDeleteThumbnail : undefined}
      onCreateNew={mode === 'generate' ? handleStartNewDraft : undefined}
      disabled={isBusy}
      downloadFilenamePrefix={downloadFilenamePrefix}
    />
  );

  const galleryStripNode = (
    <ThumbnailGalleryStrip
      thumbnails={thumbnails}
      activeIndex={activeThumbnailIndex}
      onSelect={(i) => props.onSetActiveThumbnail?.(i)}
      onDelete={props.onDeleteThumbnail ? handleDeleteThumbnail : undefined}
      onCreateNew={mode === 'generate' ? handleStartNewDraft : undefined}
      disabled={isBusy}
      downloadFilenamePrefix={downloadFilenamePrefix}
    />
  );

  /** Settings sections — same content for desktop right column AND mobile sheet body. */
  const controlsNode = (
    <div className="p-4 space-y-4 min-w-0">
      {/* Status indicators */}
      {isGenerating && (
        <div className="flex items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/5 px-3 py-2">
          <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
          <span className="text-sm text-text-secondary">
            {status === 'pending'
              ? t('export.thumbnailStarting', 'Starting thumbnail generation...')
              : t('export.thumbnailProcessing', 'Generating thumbnail...')}
          </span>
        </div>
      )}
      {status === 'error' && errorMessage && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2">
          <span className="text-sm text-red-400">{errorMessage}</span>
        </div>
      )}
      {isComposing && (
        <div className="flex items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/5 px-3 py-2">
          <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
          <span className="text-sm text-text-secondary">
            {composeStatus === 'pending'
              ? t('export.composeStarting', 'Uploading thumbnail...')
              : t('export.composeProcessing', 'Creating thumbnail...')}
          </span>
        </div>
      )}
      {composeStatus === 'error' && composeErrorMessage && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2">
          <span className="text-sm text-red-400">{composeErrorMessage}</span>
        </div>
      )}

      {/* Format */}
      <SectionFrame title={t('export.format', 'Format')}>
        <div className="space-y-1.5">
          <label className="block text-xs text-text-muted">
            {t('export.preset', 'Preset')}
          </label>
          <select
            value={selectedPresetId}
            onChange={(e) => setSelectedPresetId(e.target.value as ThumbnailPresetId)}
            className="w-full min-w-0 px-3 py-1.5 text-sm rounded-lg border border-border bg-panel text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500 truncate"
            disabled={isBusy}
          >
            {THUMBNAIL_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label} ({preset.platformHint})
              </option>
            ))}
          </select>
        </div>

        {selectedPresetId === 'custom' && (
          <div className="space-y-1.5 mt-2">
            <label className="block text-xs text-text-muted">
              {t('export.aspectRatio', 'Aspect Ratio')}
            </label>
            <div className="flex flex-wrap rounded-lg border border-border overflow-hidden w-fit">
              {customAspectRatioOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setCustomAspectRatio(opt.value)}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium transition-colors',
                    customAspectRatio === opt.value
                      ? 'bg-violet-500 text-white'
                      : 'text-text-secondary hover:bg-highlight-hover',
                  )}
                  disabled={isBusy}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </SectionFrame>

      {/* Mood (Generate only) */}
      {mode === 'generate' && (
        <SectionFrame title={t('export.mood', 'Mood')}>
          <div className="flex flex-wrap gap-1.5">
            {THUMBNAIL_MOODS.map((mood) => (
              <button
                key={mood.id}
                onClick={() => setSelectedMood(selectedMood === mood.id ? undefined : mood.id)}
                className={cn(
                  'px-2.5 py-1 text-xs rounded-full border transition-colors',
                  selectedMood === mood.id
                    ? 'bg-violet-500/20 border-violet-500/40 text-violet-400 font-medium'
                    : 'border-border text-text-secondary hover:bg-highlight-hover',
                )}
                disabled={isBusy}
              >
                {t(`export.mood.${mood.id}`, mood.labelEn)}
              </button>
            ))}
          </div>
          {props.targetAgeGroup && !selectedMood && (
            <p className="text-[10px] text-text-muted mt-1.5">
              {t('export.moodHint', 'Tip: Select a mood for age-appropriate thumbnails (ages {{age}})', { age: props.targetAgeGroup })}
            </p>
          )}
        </SectionFrame>
      )}

      <TextOverlaySection
        mode={mode}
        isBusy={isBusy}
        isGenerating={isGenerating}
        titleText={titleText}
        onChangeTitleText={setTitleText}
        isSuggestingTitle={isSuggestingTitle}
        onSuggestTitle={handleSuggestTitle}
        titleSuggestions={titleSuggestions}
        onClearTitleSuggestions={() => setTitleSuggestions([])}
        subtitleText={subtitleText}
        onChangeSubtitleText={setSubtitleText}
        isSuggestingSubtitle={isSuggestingSubtitle}
        onSuggestSubtitle={handleSuggestSubtitle}
        subtitleSuggestions={subtitleSuggestions}
        onClearSubtitleSuggestions={() => setSubtitleSuggestions([])}
        textConfig={textConfig}
        onChangeTextConfig={setTextConfig}
        isExtractingContext={isExtractingContext}
        hasContext={!!thumbnailContext}
        onExtractContext={handleExtractContext}
        contextPanel={
          thumbnailContext ? (
            <ThumbnailContextPanel
              context={thumbnailContext}
              isExpanded={isContextExpanded}
              isReanalyzing={isExtractingContext}
              onToggle={() => setIsContextExpanded((v) => !v)}
              onReanalyze={handleExtractContext}
            />
          ) : undefined
        }
        usesImageContext={mode === 'compose' && !!composeImage?.description}
      />

      {/* Generate-only: References + Image refs + Hint */}
      {mode === 'generate' && (
        <>
          <SectionFrame title={t('export.thumbnailRefs', 'Style References')} icon={<Palette className="h-3.5 w-3.5 text-text-muted" />}>
            <div className="flex items-center gap-2 min-w-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowRefModal(true)}
                disabled={isBusy}
                title={t('export.selectReferences', 'Select Style References')}
                className="shrink-0"
              >
                <Plus className="h-4 w-4" />
                {props.thumbnailReferenceIds.length > 0 && (
                  <span className="ml-1 text-text-muted">({props.thumbnailReferenceIds.length})</span>
                )}
              </Button>
              <StyleRefChips ids={props.thumbnailReferenceIds} />
            </div>
          </SectionFrame>

          <SectionFrame title={t('export.imageRefs', 'Image References')} icon={<UserRound className="h-3.5 w-3.5 text-text-muted" />}>
            <div className="flex items-center gap-2 min-w-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowCharModal(true)}
                disabled={isBusy}
                title={t('export.selectImageRefs', 'Select Image References')}
                className="shrink-0"
              >
                <Plus className="h-4 w-4" />
                {props.characterRefs.length > 0 && (
                  <span className="ml-1 text-text-muted">({props.characterRefs.length})</span>
                )}
              </Button>
              <ImageRefChips refs={props.characterRefs} />
            </div>
          </SectionFrame>

          <SectionFrame title={t('export.thumbnailHint', 'Hint (optional)')} icon={<MessageSquare className="h-3.5 w-3.5 text-text-muted" />}>
            <input
              type="text"
              value={userHint}
              onChange={(e) => setUserHint(e.target.value)}
              placeholder={t('export.thumbnailHintPlaceholder', 'e.g., "Focus on the dragon scene" or "Dark moody atmosphere"')}
              className="w-full px-3 py-1.5 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-violet-500"
              maxLength={500}
              disabled={isBusy}
            />
          </SectionFrame>
        </>
      )}

      {/* Compose-mode: layout + overlay + image transform (Create button lives in footer) */}
      {mode === 'compose' && (
        <SectionFrame title={t('export.compose.layout', 'Layout & Overlay')} icon={<Layers className="h-3.5 w-3.5 text-text-muted" />}>
          <ThumbnailComposeTab
            selectedImage={composeImage}
            onRequestPickImage={() => setShowComposeImageModal(true)}
            overlayPresetId={overlayPresetId}
            onChangeOverlayPresetId={setOverlayPresetId}
            overlayColor={overlayColor}
            onChangeOverlayColor={setOverlayColor}
            overlayOpacity={overlayOpacity}
            onChangeOverlayOpacity={setOverlayOpacity}
            imageTransform={imageTransform}
            onChangeImageTransform={setImageTransform}
            textConfig={textConfig}
            onTextConfigChange={setTextConfig}
            disabled={isBusy}
            composeDisabled={composeImageLoading}
            onSubmitCompose={handleSubmitCompose}
            hideComposeButton
          />
        </SectionFrame>
      )}
    </div>
  );

  const footerNode = (
    <div className="flex items-center justify-between p-4 border-t border-border bg-panel/95 backdrop-blur-sm shrink-0">
      <div>
        {mode === 'generate' && activeThumbnail && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => handleGenerateClick(true)}
            disabled={isBusy}
            title={t('export.rerollTooltip', 'Only the image is re-generated, same prompt')}
          >
            {isGenerating
              ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              : <Dices className="h-4 w-4 mr-2" />}
            {t('export.reroll', 'Re-Roll Image')}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={onClose} disabled={isBusy}>
          {t('common.close', 'Close')}
        </Button>
        {mode === 'generate' && (
          <Button
            variant="cta"
            onClick={() => handleGenerateClick(false)}
            disabled={isBusy}
            title={t('export.generateNewTooltip', 'Prompt and image are completely re-created')}
          >
            {isGenerating
              ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              : <Sparkles className="h-4 w-4 mr-2" />}
            {t('export.generateNew', 'Create New')}
          </Button>
        )}
        {mode === 'compose' && (
          <Button
            variant="cta"
            onClick={handleSubmitCompose}
            disabled={isBusy || !composeImage || composeImageLoading}
          >
            {isComposing
              ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              : <Layers className="h-4 w-4 mr-2" />}
            {t('export.compose.create', 'Create Thumbnail')}
          </Button>
        )}
      </div>
    </div>
  );

  // ---- Layout selection ---------------------------------------------------------

  return (
    <>
      {isMobile ? (
        <ThumbnailSheetLayout
          open={isOpen}
          onOpenChange={(open) => { if (!open) onClose(); }}
          header={headerNode}
          stage={stageNode}
          galleryStrip={thumbnails.length > 0 ? galleryStripNode : undefined}
          sheetHeader={
            <div className="space-y-2">
              <ModeTabs mode={mode} onChange={setMode} disabled={isBusy} compact />
              <div className="flex justify-end">
                {mode === 'generate' ? (
                  <Button variant="cta" size="sm" onClick={() => handleGenerateClick(false)} disabled={isBusy}>
                    {isGenerating
                      ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      : <Sparkles className="h-4 w-4 mr-2" />}
                    {t('export.generateNew', 'Create New')}
                  </Button>
                ) : (
                  <Button
                    variant="cta"
                    size="sm"
                    onClick={handleSubmitCompose}
                    disabled={isBusy || !composeImage || composeImageLoading}
                  >
                    {isComposing
                      ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      : <Layers className="h-4 w-4 mr-2" />}
                    {t('export.compose.create', 'Create Thumbnail')}
                  </Button>
                )}
              </div>
            </div>
          }
          sheetBody={controlsNode}
        />
      ) : (
        <ThumbnailDesktopLayout
          header={headerNode}
          galleryRail={thumbnails.length > 0 ? galleryRailNode : undefined}
          galleryStrip={thumbnails.length > 0 ? galleryStripNode : undefined}
          stage={stageNode}
          controls={controlsNode}
          footer={footerNode}
        />
      )}

      {/* TTI Model Selector */}
      {pendingGenerate && defaultModel && (
        <TTIModelSelectorModal
          isOpen={!!pendingGenerate}
          onClose={() => setPendingGenerate(null)}
          onSelect={(modelName) => {
            const { regenerate } = pendingGenerate;
            setPendingGenerate(null);
            doGenerate(regenerate, modelName);
          }}
          ttiModels={ttiModels}
          defaultModelName={defaultModel.modelName}
          getCreditsForModel={getCreditsForModel}
        />
      )}

      {/* Style Reference picker (Generate) */}
      <ImagePickerModal
        isOpen={showRefModal}
        onClose={() => setShowRefModal(false)}
        sections={[{ kind: 'style', id: 'style', label: t('export.thumbnailRefs', 'Style References') }]}
        selectedStyleIds={props.thumbnailReferenceIds}
        onChangeStyleIds={props.onThumbnailReferenceIdsChange}
        title={t('export.selectThumbnailReference', 'Select Thumbnail Reference')}
      />

      {/* Image picker (Generate — characters + moments) */}
      <ImagePickerModal
        isOpen={showCharModal}
        onClose={() => setShowCharModal(false)}
        sections={[
          { kind: 'characters', id: 'chars', label: t('export.characters', 'Characters'), characters: props.availableCharacters },
          { kind: 'moments', id: 'moments', label: t('export.scenes', 'Scenes'), moments: props.availableMoments || [] },
        ]}
        selectedImages={props.characterRefs}
        onChangeImages={props.onCharacterRefsChange}
        title={t('export.selectImageReference', 'Select Image References')}
      />

      {/* Compose-mode Base Image picker (max 1) */}
      <ImagePickerModal
        isOpen={showComposeImageModal}
        onClose={() => setShowComposeImageModal(false)}
        sections={[
          { kind: 'characters', id: 'chars', label: t('export.characters', 'Characters'), characters: props.availableCharacters },
          { kind: 'moments', id: 'moments', label: t('export.scenes', 'Scenes'), moments: props.availableMoments || [] },
        ]}
        selectedImages={composeImage ? [composeImage] : []}
        onChangeImages={(images) => setComposeImage(images.length > 0 ? images[0] : null)}
        maxImageSelections={1}
        title={t('export.compose.pickBaseImage', 'Choose a base image')}
      />

      {/* Lightbox */}
      {lightboxUrl && (
        <ImageLightbox
          imageUrl={lightboxUrl}
          alt={bookTitle}
          onClose={() => setLightboxUrl(null)}
          downloadFilename={`${bookTitle}-thumbnail`}
        />
      )}
    </>
  );
}


