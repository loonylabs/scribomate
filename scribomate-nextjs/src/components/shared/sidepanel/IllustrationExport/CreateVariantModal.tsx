/**
 * CreateVariantModal - Modal for creating image variants
 *
 * Supports two modes:
 * - Single Variant: Pick a source image, enter an edit prompt, generate one variant.
 * - Animation Variant: Enter start/end prompts, get LLM-interpolated intermediate prompts,
 *   then generate all images sequentially (each using the previous as reference).
 *
 * Uses shared `findBaseImage`/`groupImagesByBase` to correctly trace back to the
 * true base even when a variant is the currently active image.
 *
 * @since Image Variant Feature
 * @updated Animation Variant Mode
 */

'use client';

import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Loader2, AlertCircle, ImageIcon, Check, Sparkles, Film, Pencil, ArrowUpCircle, ArrowLeftRight, Layers, ListOrdered, Trash2, ImagePlus, Eraser } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { useImageHistory, type HistoryImage } from '@/lib/hooks/illustration/useImageHistory';
import { findBaseImage, groupImagesByBase } from '@/lib/utils/imageGrouping';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { AnimationStepByStepPanel, type StepResult } from './AnimationStepByStepPanel';
import { MaskingCanvas } from './MaskingCanvas';
import { ImagePickerModal, type ImageReferenceSelection, type MomentImageOption } from '@/components/shared/ImagePicker';
import type { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';

// =============================================================================
// Types
// =============================================================================

type VariantMode = 'single' | 'animation' | 'masking';

export interface CreateVariantData {
  sourceImageStoragePath: string;
  /** Signed URL of the source image — forwarded to the TTI model selector for immediate display */
  sourceImageUrl?: string;
  variationPrompt: string;
  outfitId?: string;
  /** Optional: Storage path of a context reference image */
  contextRefStoragePath?: string;
  /** Optional: Signed URL of the context reference image — forwarded to the TTI model selector for immediate display */
  contextRefImageUrl?: string;
  /** Optional: Label for the context reference ("character" | "moment" or similar) */
  contextRefLabel?: string;
  /** Optional: Prompt describing what to use from the context reference image */
  contextRefPrompt?: string;
}

export interface CreateAnimationVariantData {
  sourceImageStoragePath: string;
  prompts: string[];
}

export type MaskingEditMode = 'inpainting-insert' | 'inpainting-remove' | 'background-swap' | 'outpainting';

export interface CreateMaskingVariantData {
  sourceImageStoragePath: string;
  maskBase64: string;
  maskingPrompt: string;
  editMode: MaskingEditMode;
}

export interface CreateVariantModalProps {
  /** Whether modal is open */
  isOpen: boolean;
  /** Close handler */
  onClose: () => void;
  /** Current image storage path (the active image — may be base or variant) */
  currentImageStoragePath: string;
  /** Current image URL for display */
  currentImageUrl: string;
  /** Title for the modal header */
  title: string;
  /** Book ID */
  bookId: string;
  /** Entity type — determines which history to fetch and whether animation mode is available */
  entityType: 'character' | 'moment';
  /** Entity ID (character ID or moment ID) */
  entityId: string;
  /**
   * @deprecated Use entityType='moment' + entityId instead. Kept for backward compatibility.
   */
  momentId?: string;
  /** Aspect ratio to display images in */
  aspectRatio?: string;
  /** Callback when single variant creation is confirmed */
  onCreateVariant: (data: CreateVariantData) => void;
  /** Callback when animation variant creation is confirmed (batch mode) — only shown for entityType='moment' */
  onCreateAnimationVariant?: (data: CreateAnimationVariantData) => void;
  /** Callback when masking/inpainting variant creation is confirmed */
  onCreateMaskingVariant?: (data: CreateMaskingVariantData) => void;
  /** Callback to generate a single animation step (step-by-step mode) — only shown for entityType='moment' */
  onGenerateAnimationStep?: (prompt: string, sourceStoragePath: string) => Promise<StepResult>;
  /** Callback to promote a variant to an independent base image (jobId of the variant) */
  onPromoteToBase?: (jobId: string) => void;
  /** Callback to swap a variant with its base (variant becomes base, base becomes variant) */
  onSwapWithBase?: (variantJobId: string, baseJobId: string) => void;
  /** Whether variant generation is in progress */
  isGenerating?: boolean;
  /** Whether promote-to-base is in progress */
  isPromoting?: boolean;
  /** Callback to delete a variant image by job ID */
  onDeleteVariant?: (jobId: string) => Promise<{ success: boolean }>;
  /** Pre-loaded characters for ImageReferenceModal (context ref selection) */
  availableCharacters?: CharacterWithStatus[];
  /** Pre-loaded moments with images for ImageReferenceModal (context ref selection) */
  availableMomentsForRef?: MomentImageOption[];
}

// =============================================================================
// Component
// =============================================================================

export function CreateVariantModal({
  isOpen,
  onClose,
  currentImageStoragePath,
  currentImageUrl,
  title,
  bookId,
  entityType,
  entityId,
  momentId,
  aspectRatio = '1:1',
  onCreateVariant,
  onCreateAnimationVariant,
  onCreateMaskingVariant,
  onGenerateAnimationStep,
  onPromoteToBase,
  onSwapWithBase,
  isGenerating = false,
  isPromoting = false,
  onDeleteVariant,
  availableCharacters,
  availableMomentsForRef,
}: CreateVariantModalProps) {
  const { t } = useTranslation();
  const notifyCredits = useInsufficientCreditsToast();

  // Shared state
  const [mode, setMode] = useState<VariantMode>('single');
  const [selectedSource, setSelectedSource] = useState<string>(currentImageStoragePath);
  const [selectedSourceUrl, setSelectedSourceUrl] = useState<string>(currentImageUrl);

  // Single variant state
  const [variationPrompt, setVariationPrompt] = useState('');

  // Context reference image state (single variant only)
  const [contextRef, setContextRef] = useState<ImageReferenceSelection | null>(null);
  const [contextRefPrompt, setContextRefPrompt] = useState('');
  const [showRefModal, setShowRefModal] = useState(false);

  // Masking variant state
  const [maskBase64, setMaskBase64] = useState<string | null>(null);
  const [maskingPrompt, setMaskingPrompt] = useState('');
  const [maskingEditMode, setMaskingEditMode] = useState<MaskingEditMode>('inpainting-insert');

  // Animation variant state
  const [startPrompt, setStartPrompt] = useState('');
  const [endPrompt, setEndPrompt] = useState('');
  const [numberOfImages, setNumberOfImages] = useState(3);
  const [interpolatedPrompts, setInterpolatedPrompts] = useState<string[]>([]);
  const [isInterpolating, setIsInterpolating] = useState(false);
  const [interpolationError, setInterpolationError] = useState<string | null>(null);
  const [animationSubMode, setAnimationSubMode] = useState<'batch' | 'step-by-step'>('batch');
  const [isDescribingImage, setIsDescribingImage] = useState(false);

  // Helper: Get Tailwind aspect ratio class
  const getAspectRatioClass = (ratio: string) => {
    switch (ratio) {
      case '16:9': return 'aspect-video';
      case '9:16': return 'aspect-[9/16]';
      case '4:3': return 'aspect-[4/3]';
      case '3:4': return 'aspect-[3/4]';
      case '1:1':
      default: return 'aspect-square';
    }
  };

  const ratioClass = getAspectRatioClass(aspectRatio);

  // Resolve entity ID: prefer new entityId prop, fall back to deprecated momentId
  const resolvedEntityType = entityType ?? 'moment';
  const resolvedEntityId = entityId ?? momentId ?? '';

  // Animation mode only available for moments
  const showAnimationMode = resolvedEntityType === 'moment' && !!onCreateAnimationVariant;
  // Masking mode available when callback is provided
  const showMaskingMode = !!onCreateMaskingVariant;

  // Fetch image history to find variants of the current base image
  const { images, isLoading, error, refetch } = useImageHistory({
    bookId,
    entityType: resolvedEntityType,
    entityId: resolvedEntityId,
    enabled: isOpen,
  });

  // Find true base image and get the active group using shared utility
  const activeGroup = useMemo(() => {
    if (!images.length) return null;
    const trueBase = findBaseImage(images, currentImageStoragePath);
    if (!trueBase) return null;
    const groups = groupImagesByBase(images, currentImageStoragePath);
    return groups.find((g) => g.base.storagePath === trueBase.storagePath) ?? null;
  }, [images, currentImageStoragePath]);

  // Build MomentImageOption list for current moment (all base + variants, except the active image)
  // These are prepended to availableMomentsForRef so the user can reference them in ImageReferenceModal
  const currentMomentImagesForRef = useMemo((): MomentImageOption[] => {
    if (resolvedEntityType !== 'moment' || !images.length) return [];
    return images
      .filter((img) => img.storagePath !== currentImageStoragePath)
      .map((img) => ({
        id: img.id,
        title: img.variantOf ? `${title} (Variant)` : title,
        description: img.variantPrompt || img.prompt || title,
        storagePath: img.storagePath,
        imageUrl: img.signedUrl,
        sectionId: img.sectionId || resolvedEntityId,
        sectionName: title,
      }));
  }, [images, currentImageStoragePath, resolvedEntityType, resolvedEntityId, title]);

  const allMomentsForRef = useMemo(
    (): MomentImageOption[] => [...currentMomentImagesForRef, ...(availableMomentsForRef || [])],
    [currentMomentImagesForRef, availableMomentsForRef],
  );

  // Derive whether the selected source is a variant (for promote/swap buttons)
  const selectedVariantInfo = useMemo(() => {
    if (!activeGroup) return null;
    const variant = activeGroup.variants.find((v) => v.storagePath === selectedSource);
    if (!variant) return null;
    return { jobId: variant.id, baseJobId: activeGroup.base.id };
  }, [activeGroup, selectedSource]);

  // Reset state when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setSelectedSource(currentImageStoragePath);
      setSelectedSourceUrl(currentImageUrl);
      setVariationPrompt('');
      setMode('single');
      setStartPrompt('');
      setEndPrompt('');
      setNumberOfImages(3);
      setInterpolatedPrompts([]);
      setIsInterpolating(false);
      setInterpolationError(null);
      setAnimationSubMode('batch');
      setIsDescribingImage(false);
      setContextRef(null);
      setContextRefPrompt('');
      setShowRefModal(false);
      setMaskBase64(null);
      setMaskingPrompt('');
    }
  }, [isOpen, currentImageStoragePath, currentImageUrl]);

  // Update selected source URL when selection changes
  React.useEffect(() => {
    if (!activeGroup) return;
    const allInGroup = [activeGroup.base, ...activeGroup.variants];
    const found = allInGroup.find((img) => img.storagePath === selectedSource);
    if (found) {
      setSelectedSourceUrl(found.signedUrl);
    }
  }, [selectedSource, activeGroup]);

  // Handle single variant confirm
  const handleConfirm = () => {
    if (!variationPrompt.trim() || !selectedSource) return;
    onCreateVariant({
      sourceImageStoragePath: selectedSource,
      sourceImageUrl: selectedSourceUrl || undefined,
      variationPrompt: variationPrompt.trim(),
      ...(contextRef ? {
        contextRefStoragePath: contextRef.storagePath,
        contextRefImageUrl: contextRef.imageUrl,
        contextRefLabel: contextRef.type === 'character' ? 'Character Ref' : 'Moment Ref',
        contextRefPrompt: variationPrompt.trim(), // Same prompt — prompt builder uses it as presence signal
      } : {}),
    });
  };

  // Handle interpolation
  const handleInterpolate = async () => {
    if (!startPrompt.trim() || !endPrompt.trim()) return;

    setIsInterpolating(true);
    setInterpolationError(null);
    setInterpolatedPrompts([]);

    try {
      const { data } = await postViaJobPipeline<{ prompts?: string[] }>(
        '/api/ai/illustration/interpolate-prompts/initiate',
        {
          startPrompt: startPrompt.trim(),
          endPrompt: endPrompt.trim(),
          numberOfImages,
          bookId,
        },
        { context: 'CreateVariantModal.interpolatePrompts' }
      );

      if (!data?.prompts) {
        throw new Error('Invalid response from server');
      }

      // data.prompts = N-1 intermediate prompts. Append endPrompt → total N
      const allPrompts = [...data.prompts, endPrompt.trim()];
      setInterpolatedPrompts(allPrompts);
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        notifyCredits(err);
        return;
      }
      const message = err instanceof Error ? err.message : 'Unknown error';
      setInterpolationError(message);
    } finally {
      setIsInterpolating(false);
    }
  };

  // Handle masking confirm
  const maskingPromptRequired = maskingEditMode !== 'inpainting-remove';
  const handleMaskingConfirm = () => {
    if (!maskBase64 || !selectedSource || !onCreateMaskingVariant) return;
    if (maskingPromptRequired && !maskingPrompt.trim()) return;
    // inpainting-remove: middleware requires a non-empty prompt; use a neutral fallback
    const finalPrompt = maskingPrompt.trim() || 'Remove object and restore background';
    onCreateMaskingVariant({
      sourceImageStoragePath: selectedSource,
      maskBase64,
      maskingPrompt: finalPrompt,
      editMode: maskingEditMode,
    });
  };

  // Handle animation confirm
  const handleAnimationConfirm = () => {
    if (!onCreateAnimationVariant || interpolatedPrompts.length === 0 || !selectedSource) return;
    onCreateAnimationVariant({
      sourceImageStoragePath: selectedSource,
      prompts: interpolatedPrompts,
    });
  };

  // Handle describe image (Vision-LLM → auto-fill startPrompt)
  const handleDescribeImage = async () => {
    if (!selectedSource || !bookId) return;
    setIsDescribingImage(true);
    try {
      const requestBody = {
        imageStoragePath: selectedSource,
        bookId,
      };

      const r = await postViaJobPipeline<{ description: string }>(
        '/api/ai/illustration/describe-image/initiate',
        requestBody,
        { context: 'CreateVariantModal.describeImage' },
      );
      setStartPrompt(r.data.description);
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        notifyCredits(err);
        return;
      }
      console.error('Describe image failed:', err);
    } finally {
      setIsDescribingImage(false);
    }
  };

  // Update an individual interpolated prompt
  const updatePrompt = (index: number, value: string) => {
    setInterpolatedPrompts((prev) => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
  };

  // Don't render if not open
  if (!isOpen) return null;

  const canInterpolate = startPrompt.trim().length > 0 && endPrompt.trim().length > 0 && !isInterpolating;
  const canGenerateAnimation = interpolatedPrompts.length > 0 && interpolatedPrompts.every((p) => p.trim().length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal — wider in step-by-step mode for side-by-side prompt+image layout */}
      <div className={cn(
        'relative bg-panel border border-border rounded-xl shadow-xl w-full h-[92vh] flex flex-col transition-all',
        mode === 'animation' && animationSubMode === 'step-by-step' && interpolatedPrompts.length > 0
          ? 'max-w-5xl'
          : 'max-w-3xl',
      )}>
        {/* Header */}
        <div className="flex items-center justify-between gap-2 p-4 border-b border-border">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Sparkles className="w-5 h-5 text-violet-500 shrink-0" />
            <h2 className="text-lg font-semibold text-text-primary truncate">
              {t('illustration.createVariant', 'Create Variant')}: {title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors flex-shrink-0"
            disabled={isGenerating}
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Mode Toggle — shown when at least one additional mode is available */}
        {(showAnimationMode || showMaskingMode) && (
          <div className="flex gap-1 px-4 pt-3 overflow-x-auto -mx-1 scrollbar-thin">
            <button
              onClick={() => setMode('single')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex-shrink-0',
                mode === 'single'
                  ? 'bg-primary/10 text-primary border border-primary/30'
                  : 'text-text-secondary hover:bg-highlight-hover border border-transparent'
              )}
            >
              <Pencil className="w-3.5 h-3.5" />
              {t('illustration.singleVariant', 'Single Variant')}
            </button>
            {showAnimationMode && (
              <button
                onClick={() => setMode('animation')}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex-shrink-0',
                  mode === 'animation'
                    ? 'bg-primary/10 text-primary border border-primary/30'
                    : 'text-text-secondary hover:bg-highlight-hover border border-transparent'
                )}
              >
                <Film className="w-3.5 h-3.5" />
                {t('illustration.animationVariant', 'Animation Variant')}
              </button>
            )}
            {showMaskingMode && (
              <button
                onClick={() => setMode('masking')}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex-shrink-0',
                  mode === 'masking'
                    ? 'bg-primary/10 text-primary border border-primary/30'
                    : 'text-text-secondary hover:bg-highlight-hover border border-transparent'
                )}
              >
                <Eraser className="w-3.5 h-3.5" />
                {t('illustration.maskingVariant', 'Masking')}
              </button>
            )}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Source Image Selection (shared between modes) */}
          <div>
            <h3 className="text-sm font-medium text-text-secondary mb-2">
              {t('illustration.selectSourceImage', 'Source Image')}
            </h3>

            {/* Loading State */}
            {isLoading && (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
              </div>
            )}

            {/* Error State */}
            {error && !isLoading && (
              <div className="flex flex-col items-center justify-center py-4 text-center">
                <AlertCircle className="w-6 h-6 text-danger mb-1" />
                <p className="text-xs text-text-muted mb-2">{error}</p>
                <Button variant="secondary" size="sm" onClick={refetch}>
                  {t('common.retry', 'Retry')}
                </Button>
              </div>
            )}

            {/* Source Image Row: Base + Divider + Variants */}
            {!isLoading && !error && activeGroup && (
              <div className="rounded-lg border border-border bg-surface/30 p-2">
                <div className="flex items-start gap-2 flex-wrap">
                  {renderSourceThumb(
                    activeGroup.base,
                    false,
                    activeGroup.base.storagePath === currentImageStoragePath,
                    selectedSource === activeGroup.base.storagePath,
                    ratioClass,
                    t,
                    (path, url) => { setSelectedSource(path); setSelectedSourceUrl(url); },
                    onDeleteVariant,
                    refetch
                  )}
                  {activeGroup.variants.length > 0 && (
                    <>
                      <div className="w-px h-10 bg-border self-center flex-shrink-0" />
                      {activeGroup.variants.map((variant) =>
                        renderSourceThumb(
                          variant,
                          true,
                          variant.storagePath === currentImageStoragePath,
                          selectedSource === variant.storagePath,
                          ratioClass,
                          t,
                          (path, url) => { setSelectedSource(path); setSelectedSourceUrl(url); },
                          onDeleteVariant,
                          refetch
                        )
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Fallback if no group found */}
            {!isLoading && !error && !activeGroup && (
              <div className="rounded-lg border border-border bg-surface/30 p-2">
                <div className="flex items-start gap-2">
                  <div className={cn('relative rounded-lg overflow-hidden border-2 border-primary ring-2 ring-primary/30 w-36 flex-shrink-0', ratioClass)}>
                    <GDriveImage src={currentImageUrl} alt="Base image" className="w-full h-full object-cover" />
                    <div className="absolute bottom-0 left-0 right-0 px-1.5 py-0.5 bg-violet-600/80">
                      <span className="text-[9px] text-white font-medium">{t('illustration.baseImage', 'Base')}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-text-muted py-2">
                    <ImageIcon className="w-3.5 h-3.5" />
                    {t('illustration.noVariantsYet', 'No variants yet')}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ========== SINGLE VARIANT MODE ========== */}
          {mode === 'single' && selectedSourceUrl && (
            <div className="space-y-4">
              {/* Images row: Source + optional Context Reference side by side */}
              <div className="flex items-start gap-3">
                {/* Source image */}
                <div className="flex-shrink-0">
                  <div className={cn('relative w-64 rounded-lg overflow-hidden border border-border', ratioClass)}>
                    <GDriveImage src={selectedSourceUrl} alt="Selected source" className="w-full h-full object-cover" />
                    <div className="absolute bottom-0 left-0 right-0 py-px bg-black/40 flex items-center justify-center">
                      <span className="text-[7px] text-white font-medium">
                        {t('illustration.sourceImage', 'Source Image')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Context Reference thumbnail (shown inline next to source when selected) */}
                {contextRef && (
                  <div className="relative flex-shrink-0">
                    <div className={cn('w-64 rounded-lg overflow-hidden border-2 border-violet-500/50 ring-1 ring-violet-500/20', ratioClass)}>
                      <GDriveImage src={contextRef.imageUrl} alt="Context reference" className="w-full h-full object-cover" />
                      <div className="absolute bottom-0 left-0 right-0 py-px bg-violet-600/60 flex items-center justify-center">
                        <span className="text-[7px] text-white font-medium">
                          {t('illustration.contextReference', 'Context Reference')}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => { setContextRef(null); setContextRefPrompt(''); }}
                      disabled={isGenerating}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center
                                 bg-panel border border-border rounded-full shadow-md
                                 hover:bg-danger/10 hover:border-danger/40 transition-colors z-10"
                      aria-label={t('illustration.removeContextRef', 'Remove reference')}
                    >
                      <X className="w-2.5 h-2.5 text-danger" />
                    </button>
                    <button
                      onClick={() => setShowRefModal(true)}
                      disabled={isGenerating}
                      className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-[9px] text-primary hover:underline
                                 bg-panel/80 backdrop-blur-sm px-1.5 py-0.5 rounded-full border border-border"
                    >
                      {t('illustration.changeContextRef', 'Change')}
                    </button>
                  </div>
                )}
              </div>

              {/* Single prompt field — label and placeholder adapt based on whether context ref is present */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-text-secondary block">
                  {contextRef
                    ? t('illustration.variationPromptWithRef', 'Describe the change (reference image provides visual context)')
                    : t('illustration.variationPrompt', 'What should change?')
                  }
                </label>
                {/* Suggestion chips */}
                {contextRef && !variationPrompt && (
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: 'colorPalette', label: t('illustration.chipAdoptColors', 'Adopt the color palette from the reference') },
                      { key: 'artStyle', label: t('illustration.chipAdoptStyle', 'Apply the art style from the reference') },
                      { key: 'insertCharacter', label: t('illustration.chipInsertCharacter', 'Insert the character from the reference') },
                      { key: 'adoptMood', label: t('illustration.chipAdoptMood', 'Adopt the lighting and mood from the reference') },
                      { key: 'adoptTexture', label: t('illustration.chipAdoptTexture', 'Use the texture/material from the reference') },
                    ].map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => setVariationPrompt(chip.label)}
                        disabled={isGenerating}
                        className="px-2 py-0.5 text-[10px] rounded-full border border-violet-300/50 bg-violet-50 text-violet-700
                                   hover:bg-violet-100 hover:border-violet-400/60 transition-colors
                                   dark:bg-violet-900/20 dark:text-violet-300 dark:border-violet-500/30 dark:hover:bg-violet-900/40"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  value={variationPrompt}
                  onChange={(e) => setVariationPrompt(e.target.value)}
                  placeholder={contextRef
                    ? t(
                        'illustration.variationPromptWithRefPlaceholder',
                        'e.g., "Adopt the color palette from the reference" or "Insert the character from the reference into the scene"'
                      )
                    : t(
                        'illustration.variationPromptPlaceholder',
                        'e.g., "The boy should look angry" or "Add rain to the background"'
                      )
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary
                            placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30
                            focus:border-primary resize-none"
                  rows={3}
                  maxLength={2000}
                  disabled={isGenerating}
                />
                <p className="text-[10px] text-text-muted text-right">
                  {variationPrompt.length}/2000
                </p>
              </div>

              {/* Add Context Reference button (optional, moments only) — shown below prompt when no ref selected */}
              {!contextRef && resolvedEntityType === 'moment' && ((availableCharacters && availableCharacters.length > 0) || allMomentsForRef.length > 0) && (
                <div className="border-t border-border pt-3">
                  <button
                    onClick={() => setShowRefModal(true)}
                    disabled={isGenerating}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-border
                              hover:border-primary/50 hover:bg-highlight-hover transition-colors w-full"
                  >
                    <ImagePlus className="w-4 h-4 text-text-muted" />
                    <span className="text-sm text-text-secondary">
                      {t('illustration.addContextRef', 'Add Context Reference Image (optional)')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ========== MASKING VARIANT MODE ========== */}
          {mode === 'masking' && selectedSourceUrl && (
            <div className="space-y-4">
              {/* Edit mode toggle */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-text-secondary">{t('illustration.maskingMode', 'Edit Mode')}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      {
                        mode: 'inpainting-insert' as MaskingEditMode,
                        icon: <ImagePlus className="w-3.5 h-3.5" />,
                        label: t('illustration.maskModeInsert', 'Insert'),
                        tooltip: t('illustration.maskModeInsertTip', 'Add or replace content in the painted area based on your prompt.'),
                      },
                      {
                        mode: 'inpainting-remove' as MaskingEditMode,
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        label: t('illustration.maskModeRemove', 'Remove'),
                        tooltip: t('illustration.maskModeRemoveTip', 'Erase the painted object and restore a matching background. Prompt is optional — leave empty for auto-fill.'),
                      },
                      {
                        mode: 'background-swap' as MaskingEditMode,
                        icon: <Layers className="w-3.5 h-3.5" />,
                        label: t('illustration.maskModeBgSwap', 'BG Swap'),
                        tooltip: t('illustration.maskModeBgSwapTip', 'Replace the background while preserving the foreground subject. Describe the new background in your prompt.'),
                      },
                      {
                        mode: 'outpainting' as MaskingEditMode,
                        icon: <ArrowUpCircle className="w-3.5 h-3.5" />,
                        label: t('illustration.maskModeOutpaint', 'Extend'),
                        tooltip: t('illustration.maskModeOutpaintTip', 'Extend the image beyond its borders into the painted area. Describe what should appear in the new region.'),
                      },
                    ] as const
                  ).map(({ mode: m, icon, label, tooltip }) => (
                    <div key={m} className="relative group/tip">
                      <button
                        type="button"
                        onClick={() => setMaskingEditMode(m)}
                        disabled={isGenerating}
                        className={`w-full flex flex-col items-center gap-1 py-2 px-1 rounded-lg border text-[10px] font-medium transition-all ${
                          maskingEditMode === m
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-surface text-text-secondary hover:border-primary/50 hover:text-text-primary'
                        }`}
                      >
                        {icon}
                        {label}
                      </button>
                      {/* Tooltip */}
                      <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50
                                      w-44 rounded-lg bg-gray-900 px-3 py-2 text-[11px] text-white shadow-lg
                                      opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150">
                        {tooltip}
                        <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <MaskingCanvas
                imageUrl={selectedSourceUrl}
                onMaskChange={setMaskBase64}
                disabled={isGenerating}
              />

              {/* Masking prompt */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-text-secondary block">
                  {maskingEditMode === 'inpainting-insert' && t('illustration.maskingPromptInsert', 'What should appear in the painted area?')}
                  {maskingEditMode === 'inpainting-remove' && t('illustration.maskingPromptRemove', 'Optional: describe the fill (leave empty for auto)')}
                  {maskingEditMode === 'background-swap' && t('illustration.maskingPromptBgSwap', 'Describe the new background')}
                  {maskingEditMode === 'outpainting' && t('illustration.maskingPromptOutpaint', 'Describe what should appear in the extended area')}
                </label>
                <textarea
                  value={maskingPrompt}
                  onChange={(e) => setMaskingPrompt(e.target.value)}
                  placeholder={
                    maskingEditMode === 'inpainting-insert'
                      ? t('illustration.maskingPlaceholderInsert', 'e.g., "A red umbrella"')
                      : maskingEditMode === 'inpainting-remove'
                      ? t('illustration.maskingPlaceholderRemove', 'e.g., "Wooden floor" — or leave empty')
                      : maskingEditMode === 'background-swap'
                      ? t('illustration.maskingPlaceholderBgSwap', 'e.g., "Snowy mountain landscape"')
                      : t('illustration.maskingPlaceholderOutpaint', 'e.g., "A forest path continuing to the right"')
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary
                            placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30
                            focus:border-primary resize-none"
                  rows={2}
                  maxLength={2000}
                  disabled={isGenerating}
                />
                <p className="text-[10px] text-text-muted text-right">
                  {maskingPrompt.length}/2000
                </p>
              </div>

              {/* Model note */}
              <p className="text-[10px] text-text-muted">
                {t('illustration.maskingModelNote', 'Powered by Imagen Capability via Vertex AI.')}
              </p>

            </div>
          )}

          {/* ========== ANIMATION VARIANT MODE ========== */}
          {mode === 'animation' && (
            <div className="space-y-4">
              {/* Start Prompt */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-text-secondary">
                    {t('illustration.startPrompt', 'Start Prompt')}
                  </label>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleDescribeImage}
                    disabled={isDescribingImage || isInterpolating || isGenerating || !selectedSource}
                    className="h-7 px-2 text-xs"
                  >
                    {isDescribingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 mr-1" />
                        {t('illustration.describeImage', 'Describe')}
                      </>
                    )}
                  </Button>
                </div>
                <textarea
                  value={startPrompt}
                  onChange={(e) => setStartPrompt(e.target.value)}
                  placeholder={t(
                    'illustration.startPromptPlaceholder',
                    'Describe the starting image, e.g., "A friendly boy laughing in a sunny meadow"'
                  )}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary
                            placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30
                            focus:border-primary resize-none"
                  rows={2}
                  maxLength={2000}
                  disabled={isInterpolating || isGenerating}
                />
                <p className="text-[10px] text-text-muted text-right">{startPrompt.length}/2000</p>
              </div>

              {/* End Prompt */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary block">
                  {t('illustration.endPrompt', 'End Prompt')}
                </label>
                <textarea
                  value={endPrompt}
                  onChange={(e) => setEndPrompt(e.target.value)}
                  placeholder={t(
                    'illustration.endPromptPlaceholder',
                    'Describe the ending image, e.g., "The same boy crying under a dark cloudy sky"'
                  )}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary
                            placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30
                            focus:border-primary resize-none"
                  rows={2}
                  maxLength={2000}
                  disabled={isInterpolating || isGenerating}
                />
                <p className="text-[10px] text-text-muted text-right">{endPrompt.length}/2000</p>
              </div>

              {/* Number of Images */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary block">
                  {t('illustration.numberOfImages', 'Number of Images')}
                </label>
                <div className="flex gap-2">
                  {[2, 3, 4].map((n) => (
                    <button
                      key={n}
                      onClick={() => { setNumberOfImages(n); setInterpolatedPrompts([]); }}
                      disabled={isInterpolating || isGenerating}
                      className={cn(
                        'px-4 py-1.5 rounded-lg text-sm font-medium transition-colors border',
                        numberOfImages === n
                          ? 'bg-primary/10 text-primary border-primary/30'
                          : 'text-text-secondary border-border hover:bg-highlight-hover'
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-text-muted">
                  {t(
                    'illustration.numberOfImagesHint',
                    'Total images to generate (source image + {{count}} new)',
                    { count: numberOfImages }
                  )}
                </p>
              </div>

              {/* Interpolate Button */}
              <Button
                variant="cta"
                size="sm"
                onClick={handleInterpolate}
                disabled={!canInterpolate}
                className="w-full"
              >
                {isInterpolating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {t('illustration.interpolating', 'Generating prompts...')}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    {t('illustration.createInterpolatedPrompts', 'Create Interpolated Prompts')}
                  </>
                )}
              </Button>

              {/* Interpolation Error */}
              {interpolationError && (
                <div className="flex items-start gap-2 text-sm text-danger bg-danger/10 rounded-lg p-3">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{interpolationError}</span>
                </div>
              )}

              {/* Generated Prompts — Batch/Step-by-Step toggle + content */}
              {interpolatedPrompts.length > 0 && (
                <div className="space-y-3">
                  {/* Sub-mode toggle: Batch vs Step-by-Step */}
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium text-text-secondary">
                      {t('illustration.generatedPrompts', 'Generated Prompts')}
                    </h3>
                    {onGenerateAnimationStep && (
                      <div className="flex gap-1 bg-surface/50 rounded-lg p-0.5 border border-border">
                        <button
                          onClick={() => setAnimationSubMode('batch')}
                          disabled={isGenerating}
                          className={cn(
                            'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                            animationSubMode === 'batch'
                              ? 'bg-primary/10 text-primary'
                              : 'text-text-muted hover:text-text-secondary',
                          )}
                        >
                          <Layers className="w-3 h-3" />
                          {t('illustration.batchMode', 'Batch')}
                        </button>
                        <button
                          onClick={() => setAnimationSubMode('step-by-step')}
                          disabled={isGenerating}
                          className={cn(
                            'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                            animationSubMode === 'step-by-step'
                              ? 'bg-primary/10 text-primary'
                              : 'text-text-muted hover:text-text-secondary',
                          )}
                        >
                          <ListOrdered className="w-3 h-3" />
                          {t('illustration.stepByStepMode', 'Step-by-Step')}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Batch mode: editable prompt list (existing) */}
                  {animationSubMode === 'batch' && (
                    <>
                      {interpolatedPrompts.map((prompt, index) => (
                        <div key={index} className="space-y-1">
                          <label className="text-xs font-medium text-text-muted">
                            {t('illustration.imageN', 'Image {{n}}', { n: index + 1 })}
                            {index === interpolatedPrompts.length - 1 && (
                              <span className="ml-1 text-primary">
                                ({t('illustration.endImage', 'end')})
                              </span>
                            )}
                          </label>
                          <textarea
                            value={prompt}
                            onChange={(e) => updatePrompt(index, e.target.value)}
                            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary
                                      focus:outline-none focus:ring-2 focus:ring-primary/30
                                      focus:border-primary resize-none"
                            rows={2}
                            maxLength={2000}
                            disabled={isGenerating}
                          />
                        </div>
                      ))}
                    </>
                  )}

                  {/* Step-by-Step mode: interactive panel */}
                  {animationSubMode === 'step-by-step' && onGenerateAnimationStep && (
                    <AnimationStepByStepPanel
                      prompts={interpolatedPrompts}
                      onUpdatePrompt={updatePrompt}
                      onGenerateStep={onGenerateAnimationStep}
                      sourceImageStoragePath={selectedSource}
                      sourceImageUrl={selectedSourceUrl}
                      onComplete={onClose}
                      aspectRatio={aspectRatio}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-border">
          <Button variant="secondary" onClick={onClose} disabled={isGenerating || isPromoting}>
            {t('common.cancel', 'Cancel')}
          </Button>

          {/* Swap with Base — variant becomes base, old base becomes variant */}
          {selectedVariantInfo && onSwapWithBase && (
            <Button
              variant="nav"
              onClick={() => onSwapWithBase(selectedVariantInfo.jobId, selectedVariantInfo.baseJobId)}
              disabled={isGenerating || isPromoting}
            >
              {isPromoting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('illustration.swapping', 'Swapping...')}
                </>
              ) : (
                <>
                  <ArrowLeftRight className="w-4 h-4 mr-2" />
                  {t('illustration.swapWithBase', 'Swap with Base')}
                </>
              )}
            </Button>
          )}

          {/* Promote to Base — variant becomes an independent additional base */}
          {selectedVariantInfo && onPromoteToBase && (
            <Button
              variant="primary"
              onClick={() => onPromoteToBase(selectedVariantInfo.jobId)}
              disabled={isGenerating || isPromoting}
            >
              {isPromoting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('illustration.promoting', 'Promoting...')}
                </>
              ) : (
                <>
                  <ArrowUpCircle className="w-4 h-4 mr-2" />
                  {t('illustration.promoteToBase', 'Promote to Base')}
                </>
              )}
            </Button>
          )}

          {mode === 'masking' && (
            <Button
              variant="cta"
              onClick={handleMaskingConfirm}
              disabled={!maskBase64 || (maskingPromptRequired && !maskingPrompt.trim()) || !selectedSource || isGenerating}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('illustration.generatingVariant', 'Generating...')}
                </>
              ) : (
                <>
                  <Eraser className="w-4 h-4 mr-2" />
                  {t('illustration.applyMask', 'Apply Mask')}
                </>
              )}
            </Button>
          )}

          {mode === 'single' && (
            <Button
              variant="cta"
              onClick={handleConfirm}
              disabled={!variationPrompt.trim() || !selectedSource || isGenerating}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('illustration.generatingVariant', 'Generating...')}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  {t('illustration.createVariantButton', 'Create Variant')}
                </>
              )}
            </Button>
          )}

          {mode === 'animation' && animationSubMode === 'batch' && (
            <Button
              variant="cta"
              onClick={handleAnimationConfirm}
              disabled={!canGenerateAnimation || !selectedSource || isGenerating}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('illustration.generatingVariant', 'Generating...')}
                </>
              ) : (
                <>
                  <Film className="w-4 h-4 mr-2" />
                  {t('illustration.generateImages', 'Generate Images')}
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Context Reference Image Selection Modal (Characters + Moments) */}
      {showRefModal && (
        <ImagePickerModal
          isOpen={showRefModal}
          onClose={() => setShowRefModal(false)}
          sections={[
            { kind: 'characters', id: 'chars', label: t('export.characters', 'Characters'), characters: availableCharacters || [] },
            { kind: 'moments', id: 'moments', label: t('export.scenes', 'Scenes'), moments: allMomentsForRef },
          ]}
          selectedImages={contextRef ? [contextRef] : []}
          // Backend variant flow currently supports exactly one context reference
          // in addition to the source image — clamp the picker to match.
          maxImageSelections={1}
          onChangeImages={(images) => {
            if (images.length > 0) {
              setContextRef(images[0]);
            } else {
              setContextRef(null);
              setContextRefPrompt('');
            }
          }}
        />
      )}

    </div>
  );
}

/** Render a source image thumbnail in the CreateVariantModal row */
function renderSourceThumb(
  img: HistoryImage,
  isVariant: boolean,
  isActive: boolean,
  isSelected: boolean,
  ratioClass: string,
  t: (key: string, fallback: string) => string,
  onSelect: (storagePath: string, signedUrl: string) => void,
  onDelete?: (jobId: string) => Promise<{ success: boolean }>,
  onRefetch?: () => Promise<void>
) {
  return (
    <div key={img.id} className="relative group/thumb flex-shrink-0 w-36">
      <button
        onClick={() => onSelect(img.storagePath, img.signedUrl)}
        className={cn(
          'relative rounded-lg overflow-hidden border-2 transition-all w-full',
          ratioClass,
          isSelected
            ? 'border-primary ring-2 ring-primary/30'
            : 'border-border hover:border-primary/50'
        )}
      >
        <GDriveImage
          src={img.signedUrl}
          alt={isVariant ? 'Variant' : 'Base image'}
          className="w-full h-full object-cover"
        />

        {/* Selection indicator */}
        {isSelected && (
          <div className="absolute top-1 right-1 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
            <Check className="w-3 h-3 text-white" />
          </div>
        )}

        {/* Active badge (top-left, above Base/Variant badge) */}
        {isActive && (
          <div className="absolute top-0.5 left-0.5 bg-primary text-white text-[8px] px-1 py-px rounded font-medium">
            {t('illustration.active', 'Active')}
          </div>
        )}

        {/* Base/Variant badge (bottom) */}
        <div className={cn(
          'absolute bottom-0 left-0 right-0 py-px leading-[0.6] flex items-center justify-center',
          isVariant ? 'bg-amber-600/60' : 'bg-violet-600/60'
        )}>
          <span className="text-[7px] text-white font-medium">
            {isVariant
              ? t('illustration.variant', 'Variant')
              : t('illustration.baseImage', 'Base')}
          </span>
        </div>
      </button>

      {/* Delete button - hover overlay (not on active image) */}
      {onDelete && !isActive && (
        <button
          onClick={async (e) => {
            e.stopPropagation();
            const result = await onDelete(img.id);
            if (result.success && onRefetch) {
              await onRefetch();
            }
          }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center
                     bg-panel border border-border rounded-full shadow-md
                     hover:bg-danger/10 hover:border-danger/40
                     opacity-0 group-hover/thumb:opacity-100 transition-opacity z-10"
          aria-label={t('illustration.deleteImage', 'Delete image')}
        >
          <Trash2 className="w-2.5 h-2.5 text-danger" />
        </button>
      )}
    </div>
  );
}

export default CreateVariantModal;
