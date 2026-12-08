/**
 * TTIModelSelectorModal - Compact modal for choosing an image generation model
 *
 * Displays available t2image models as selectable cards in a 3-column grid.
 * Models are sorted by costScore (cheapest first) which naturally places:
 *   Left: Flash v1 (budget) | Center: Flash v2 (new/enhanced) | Right: Pro (premium)
 *
 * The "new" badge model gets a highlighted mint/CTA treatment in the center.
 *
 * @since TTI Model Selection Feature
 */

'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, Sparkles, Zap, Star } from 'lucide-react';
import type { ModelInfo } from '@/shared/types/model-config.types';
import type { MomentRefSelection } from './MomentRefImageModal';
import { GenerationPreviewSection } from './GenerationPreviewSection';
import { GDriveImage } from '@/components/shared/GDriveImage';
import {
  useGenerationPreview,
  type GenerationPreviewContext,
} from '@/lib/hooks/illustration/useGenerationPreview';
import type {
  GenerationPreviewRefImage,
  GenerationPreviewResponse,
} from '@/lib/api/schemas/illustration.schemas';

interface TTIModelSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (modelName: string) => void;
  ttiModels: ModelInfo[];
  defaultModelName: string;
  getCreditsForModel: (modelName: string, referenceImageCount?: number) => number;
  /** Scene reference images selected in MomentRefImageModal (up to 3) */
  momentRefs?: MomentRefSelection[];
  /** Style anchor image selected in MomentRefImageModal (max 1) */
  momentStyleRef?: MomentRefSelection;
  /** Mood reference image selected in MomentRefImageModal (max 1) */
  momentMoodRef?: MomentRefSelection;
  /** Which reference mode was selected ('mood' | 'style' | 'scene') */
  momentRefMode?: 'mood' | 'style' | 'scene';
  /** Context for lazy-loading generation preview. null/undefined → no preview shown. */
  previewContext?: GenerationPreviewContext;
  /** Source image for variant use cases — shown in refs area immediately (before lazy fetch). */
  sourceImagePreview?: { imageUrl: string; label?: string };
  /** Context reference image for moment variants — shown eagerly alongside the source. */
  contextImagePreview?: { imageUrl: string; label?: string };
  /** Callback to (re)generate the optimized TTI prompt. Shown as button in preview section. */
  onRegeneratePrompt?: () => Promise<{ success: boolean }>;
  /** Opens the moment metadata modal so the user can edit fields that feed the prompt. */
  onEditMomentDetails?: () => void;
  /** Suppresses this modal's Escape/close handler while a stacked modal is open on top. */
  suppressEscape?: boolean;
  /** Bumping this value triggers a preview refresh (e.g. after the user edited moment details in a stacked modal). */
  refreshSignal?: number;
}

/** Extract display name from model.display (shortName → displayName → modelName fallback) */
function getDisplayName(model: ModelInfo): string {
  return model.display?.shortName ?? model.display?.displayName ?? model.modelName;
}

/** Check if model has a specific badge */
function hasBadge(model: ModelInfo, badge: string): boolean {
  const badges = model.display?.badges ?? [];
  return (badges as string[]).includes(badge);
}

/** Determine card tier from badges */
function getCardTier(model: ModelInfo): 'new' | 'premium' | 'standard' {
  if (hasBadge(model, 'new')) return 'new';
  if (hasBadge(model, 'premium')) return 'premium';
  return 'standard';
}

/** Card border/background styles per tier — only "new" gets the highlight */
const CARD_STYLES: Record<ReturnType<typeof getCardTier>, string> = {
  new: 'border-mint-400/70 hover:border-mint-400 bg-mint-50/30 dark:bg-mint-900/10 ring-1 ring-mint-400/30 hover:shadow-glow-mint',
  premium: 'border-border hover:border-violet-400 bg-panel',
  standard: 'border-border hover:border-violet-400 bg-panel',
};

/** Badge styles per tier */
const BADGE_STYLES: Record<ReturnType<typeof getCardTier>, string> = {
  new: 'bg-mint-100 dark:bg-mint-900/40 text-mint-700 dark:text-mint-300',
  premium: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300',
  standard: 'bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300',
};

export function TTIModelSelectorModal({
  isOpen,
  onClose,
  onSelect,
  ttiModels,
  defaultModelName,
  getCreditsForModel,
  momentRefs,
  momentStyleRef,
  momentMoodRef,
  momentRefMode,
  previewContext,
  sourceImagePreview,
  contextImagePreview,
  onRegeneratePrompt,
  onEditMomentDetails,
  suppressEscape,
  refreshSignal,
}: TTIModelSelectorModalProps) {
  const { t } = useTranslation();

  // Eagerly fetch the preview so reference images can be rendered above the
  // model cards — no lazy toggle. Prompt details remain collapsed by default
  // inside GenerationPreviewSection.
  const preview = useGenerationPreview(previewContext ?? null);
  const { data: previewData, fetchPreview, refresh: refreshPreview } = preview;

  useEffect(() => {
    if (isOpen && previewContext) {
      void fetchPreview();
    }
  }, [isOpen, previewContext, fetchPreview]);

  // Refresh preview when caller bumps refreshSignal (e.g. after moment edit)
  useEffect(() => {
    if (isOpen && previewContext && refreshSignal !== undefined) {
      void refreshPreview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !suppressEscape) onClose();
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose, suppressEscape]);

  if (!isOpen) return null;

  // Derive reference images from the fetched preview data (per use case).
  // sourceImagePreview (variants) is always rendered eagerly from the caller,
  // so we skip the backend-resolved sourceImage to avoid duplication.
  const derivedRefs = previewData
    ? getRefImagesForDisplay(previewData, !!contextImagePreview)
    : { identity: null, style: [], scene: [], character: [], context: null };

  const totalRefCount =
    (sourceImagePreview ? 1 : 0) +
    (contextImagePreview ? 1 : 0) +
    (momentStyleRef ? 1 : 0) +
    (momentMoodRef ? 1 : 0) +
    (momentRefs?.length ?? 0) +
    (derivedRefs.identity ? 1 : 0) +
    derivedRefs.character.length +
    derivedRefs.style.length +
    (!momentRefs?.length ? derivedRefs.scene.length : 0) +
    (derivedRefs.context ? 1 : 0);

  const refGridCols =
    totalRefCount >= 5 ? 'grid-cols-3' :
    totalRefCount === 4 ? 'grid-cols-2' :
    totalRefCount === 3 ? 'grid-cols-3' :
    totalRefCount === 2 ? 'grid-cols-2' :
    'grid-cols-1';

  const refImgSizeClass =
    totalRefCount >= 5 ? 'w-24 h-24' :
    totalRefCount === 4 ? 'w-32 h-32' :
    totalRefCount === 3 ? 'w-28 h-28' :
    'w-40 h-40';

  const handleSelect = (modelName: string) => {
    onSelect(modelName);
    onClose();
  };

  // Determine grid columns based on model count
  const gridCols = ttiModels.length >= 3 ? 'grid-cols-3' : ttiModels.length === 2 ? 'grid-cols-2' : 'grid-cols-1';
  const maxWidth = ttiModels.length >= 3 ? 'max-w-5xl' : ttiModels.length === 2 ? 'max-w-2xl' : 'max-w-md';

  const modal = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      onClick={onClose}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" />

      {/* Modal content */}
      <div
        className={`relative bg-panel border border-border rounded-xl shadow-2xl ${maxWidth} w-full max-h-[90vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (sticky) */}
        <div className="flex-shrink-0 flex items-center justify-between p-5 border-b border-border">
          <h3 className="text-base font-semibold text-text-primary">
            {t('illustration.selectImageModel', 'Choose Image Model')}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-highlight-hover text-text-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5">
        {/* Reference image summary — shown when user selected style/scene refs, for variants, or derived from preview data */}
        {(momentStyleRef ||
          momentMoodRef ||
          (momentRefs && momentRefs.length > 0) ||
          sourceImagePreview ||
          contextImagePreview ||
          derivedRefs.identity ||
          derivedRefs.style.length > 0 ||
          derivedRefs.scene.length > 0 ||
          derivedRefs.character.length > 0 ||
          derivedRefs.context) && (
          <div className="mb-4 p-3 rounded-lg bg-surface border border-border">
            <div className={`grid ${refGridCols} gap-3 justify-items-center`}>
              {/* Source image (variants) */}
              {sourceImagePreview && (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative flex-shrink-0">
                    <GDriveImage
                      src={sourceImagePreview.imageUrl}
                      alt="Source"
                      className={`${refImgSizeClass} rounded-lg object-cover border-2 border-emerald-400/70`}
                    />
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center shadow-md">
                      <span className="text-[10px] font-bold text-white">B</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {sourceImagePreview.label || t('illustration.preview.baseImage', 'Base Image')}
                  </span>
                </div>
              )}
              {/* Context reference image (variant flow — character or moment) */}
              {contextImagePreview && (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative flex-shrink-0">
                    <GDriveImage
                      src={contextImagePreview.imageUrl}
                      alt="Context reference"
                      className={`${refImgSizeClass} rounded-lg object-cover border-2 border-cyan-400/70`}
                    />
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-cyan-500 flex items-center justify-center shadow-md">
                      <span className="text-[10px] font-bold text-white">X</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-medium">
                    {contextImagePreview.label || t('illustration.preview.contextRef', 'Context Reference')}
                  </span>
                </div>
              )}
              {/* Style anchor */}
              {momentStyleRef && (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative flex-shrink-0">
                    <GDriveImage
                      src={momentStyleRef.imageUrl}
                      alt="Style ref"
                      className={`${refImgSizeClass} rounded-lg object-cover border-2 border-amber-400/70`}
                    />
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-amber-500 flex items-center justify-center shadow-md">
                      <span className="text-[10px] font-bold text-white">S</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                    {t('illustration.styleAnchor', 'Style Anchor')}
                  </span>
                </div>
              )}
              {/* Mood reference */}
              {momentMoodRef && (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative flex-shrink-0">
                    <GDriveImage
                      src={momentMoodRef.imageUrl}
                      alt="Mood ref"
                      className={`${refImgSizeClass} rounded-lg object-cover border-2 border-orange-400/70`}
                    />
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-orange-500 flex items-center justify-center shadow-md">
                      <span className="text-[10px] font-bold text-white">M</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-orange-600 dark:text-orange-400 font-medium">
                    {t('illustration.moodRef', 'Mood Reference')}
                  </span>
                </div>
              )}
              {/* Scene refs */}
              {momentRefs?.map((ref, i) => (
                <div key={ref.storagePath} className="flex flex-col items-center gap-1.5">
                  <div className="relative flex-shrink-0">
                    <GDriveImage
                      src={ref.imageUrl}
                      alt={`Scene ref ${i + 1}`}
                      className={`${refImgSizeClass} rounded-lg object-cover border-2 border-violet-400/70`}
                    />
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-violet-500 flex items-center justify-center shadow-md">
                      <span className="text-[10px] font-bold text-white">{i + 1}</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-violet-600 dark:text-violet-400 font-medium">
                    {t('illustration.sceneRef', 'Scene Ref')}
                  </span>
                </div>
              ))}

              {/* Derived refs from preview data — character-generate / moment-generate / moment-variant context */}
              {derivedRefs.identity && (
                <DerivedRefThumbnail
                  ref={derivedRefs.identity}
                  colorClass="emerald"
                  badge="I"
                  label={t('illustration.preview.identityRef', 'Identity Reference')}
                  imgSizeClass={refImgSizeClass}
                />
              )}
              {derivedRefs.character.map((ref) => (
                <DerivedRefThumbnail
                  key={`char-${ref.storagePath}`}
                  ref={ref}
                  colorClass="violet"
                  badge="C"
                  label={ref.name || t('illustration.preview.characterRefs', 'Characters in Scene')}
                  imgSizeClass={refImgSizeClass}
                />
              ))}
              {derivedRefs.style.map((ref) => (
                <DerivedRefThumbnail
                  key={`style-${ref.storagePath}`}
                  ref={ref}
                  colorClass="amber"
                  badge="S"
                  label={t('illustration.preview.styleRefs', 'Style References')}
                  imgSizeClass={refImgSizeClass}
                />
              ))}
              {/* Skip derivedRefs.scene when momentRefs are shown — they're the same images */}
              {!momentRefs?.length && derivedRefs.scene.map((ref) => (
                <DerivedRefThumbnail
                  key={`scene-${ref.storagePath}`}
                  ref={ref}
                  colorClass="violet"
                  badge="R"
                  label={ref.label || t('illustration.preview.sceneRefs', 'Scene References')}
                  imgSizeClass={refImgSizeClass}
                />
              ))}
              {derivedRefs.context && (
                <DerivedRefThumbnail
                  ref={derivedRefs.context}
                  colorClass="cyan"
                  badge="X"
                  label={t('illustration.preview.contextRef', 'Context Reference')}
                  imgSizeClass={refImgSizeClass}
                />
              )}
            </div>
          </div>
        )}

        {/* Model cards grid */}
        <div className={`grid ${gridCols} gap-3`}>
          {ttiModels.map((model) => {
            const tier = getCardTier(model);
            // Reference-aware: totalRefCount is the exact set of reference
            // images shown above and sent to the provider, so FLUX.2's
            // per-reference surcharge is reflected in the displayed price.
            const credits = getCreditsForModel(model.modelName, totalRefCount);
            const displayName = getDisplayName(model);

            return (
              <button
                key={model.modelName}
                onClick={() => handleSelect(model.modelName)}
                data-testid={model.tier ? `model-tier-${model.tier}` : undefined}
                className={`
                  relative flex flex-col items-center p-4 rounded-lg border-2 transition-all
                  hover:shadow-md cursor-pointer text-center
                  ${CARD_STYLES[tier]}
                `}
              >
                {/* Badge */}
                <span className={`
                  inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide mb-2
                  ${BADGE_STYLES[tier]}
                `}>
                  {tier === 'new' && (
                    <><Star className="w-3 h-3" /> {t('illustration.recommended', 'Recommended')}</>
                  )}
                  {tier === 'premium' && (
                    <><Sparkles className="w-3 h-3" /> Premium</>
                  )}
                  {tier === 'standard' && (
                    <><Zap className="w-3 h-3" /> {t('illustration.budget', 'Budget')}</>
                  )}
                </span>

                {/* Model name */}
                <span className="text-sm font-medium text-text-primary mb-1">
                  {displayName}
                </span>

                {/* Credit cost */}
                <span className="inline-flex items-baseline gap-1">
                  <span className="text-lg font-bold text-text-primary">
                    ~{credits.toLocaleString('en-US')}
                  </span>
                  <span className="text-[10px] text-text-muted">credits</span>
                </span>

                {/* Description */}
                <span className="text-[11px] text-text-secondary mt-2 leading-tight">
                  {tier === 'new' && t('illustration.newModelDesc', 'Better text, more characters')}
                  {tier === 'premium' && t('illustration.premiumModelDesc', 'Best quality, 4K resolution')}
                  {tier === 'standard' && t('illustration.standardModelDesc', 'Fast, cost-effective')}
                </span>

                {/* Provider badge */}
                <span className="inline-flex items-center text-[8px] font-bold tracking-widest uppercase px-1.5 py-0.5 rounded-full border bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20 mt-2"
                  title="Processed via Google Vertex AI"
                >
                  Google Vertex AI
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer hint */}
        <p className="text-[11px] text-text-muted text-center mt-3">
          {t('illustration.modelSelectHint', 'Click a model to start generation')}
        </p>

        {/* Generation preview (lazy-loaded, collapsed by default). Skipped for masking/animation. */}
        {previewContext && (
          <GenerationPreviewSection
            data={preview.data}
            isLoading={preview.isLoading}
            error={preview.error}
            onExpand={() => void fetchPreview()}
            onRegeneratePrompt={onRegeneratePrompt}
            onRefresh={refreshPreview}
            onEditMomentDetails={onEditMomentDetails}
            momentRefMode={momentRefMode}
            momentRefCount={momentMoodRef ? 1 : momentStyleRef ? 1 : (momentRefs?.length ?? 0)}
          />
        )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}

// =============================================================================
// Helpers — derived refs from preview data
// =============================================================================

interface DerivedRefs {
  identity: GenerationPreviewRefImage | null;
  style: GenerationPreviewRefImage[];
  scene: GenerationPreviewRefImage[];
  character: GenerationPreviewRefImage[];
  context: GenerationPreviewRefImage | null;
}

function getRefImagesForDisplay(
  data: GenerationPreviewResponse,
  hasEagerContext: boolean
): DerivedRefs {
  // Style references are intentionally NOT rendered above the model cards:
  // they are book-wide and implicit for every image generation, so showing
  // them in the selector each time would be redundant.
  switch (data.useCase) {
    case 'character-generate':
      return {
        identity: data.identityRef,
        style: [],
        scene: [],
        character: [],
        context: null,
      };
    case 'moment-generate':
      return {
        identity: null,
        style: [],
        scene: data.sceneRefs,
        character: data.characterRefs,
        context: null,
      };
    case 'character-variant':
      // sourceImage is rendered eagerly via sourceImagePreview — skip here.
      return { identity: null, style: [], scene: [], character: [], context: null };
    case 'moment-variant':
      // sourceImage is rendered eagerly via sourceImagePreview.
      // If the caller also provided contextImagePreview eagerly, skip the
      // backend-resolved contextRef to avoid rendering the same image twice.
      return {
        identity: null,
        style: [],
        scene: [],
        character: [],
        context: hasEagerContext ? null : data.contextRef,
      };
  }
}

// Reusable thumbnail matching the existing above-cards style (w-48 h-48, badge, label).
function DerivedRefThumbnail({
  ref,
  colorClass,
  badge,
  label,
  imgSizeClass = 'w-40 h-40',
}: {
  ref: GenerationPreviewRefImage;
  colorClass: 'violet' | 'amber' | 'cyan' | 'emerald';
  badge: string;
  label: string;
  imgSizeClass?: string;
}) {
  const borderMap: Record<typeof colorClass, string> = {
    violet: 'border-violet-400/70',
    amber: 'border-amber-400/70',
    cyan: 'border-cyan-400/70',
    emerald: 'border-emerald-400/70',
  };
  const bgMap: Record<typeof colorClass, string> = {
    violet: 'bg-violet-500',
    amber: 'bg-amber-500',
    cyan: 'bg-cyan-500',
    emerald: 'bg-emerald-500',
  };
  const textMap: Record<typeof colorClass, string> = {
    violet: 'text-violet-600 dark:text-violet-400',
    amber: 'text-amber-600 dark:text-amber-400',
    cyan: 'text-cyan-600 dark:text-cyan-400',
    emerald: 'text-emerald-600 dark:text-emerald-400',
  };

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative flex-shrink-0">
        <GDriveImage
          src={ref.imageUrl}
          alt={label}
          className={`${imgSizeClass} rounded-lg object-cover border-2 ${borderMap[colorClass]}`}
        />
        <div className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full ${bgMap[colorClass]} flex items-center justify-center shadow-md`}>
          <span className="text-[10px] font-bold text-white">{badge}</span>
        </div>
      </div>
      <span className={`text-[10px] font-medium ${textMap[colorClass]}`}>{label}</span>
    </div>
  );
}
