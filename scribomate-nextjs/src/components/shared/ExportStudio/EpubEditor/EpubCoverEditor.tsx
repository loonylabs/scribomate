/**
 * EpubCoverEditor Component
 *
 * Two-step cover generation flow:
 * 1. Generate concept (LLM) → shows prompt preview
 * 2. Generate image (TTI) → shows cover preview
 *
 * Supports:
 * - TTI model selection (TTIModelSelectorModal)
 * - Style reference images (ThumbnailReferenceModal, reused with same bucket)
 * - Character/moment image references (ImageReferenceModal)
 *
 * Integrated in EPUBDetail before the page editor.
 *
 * @since KDP EPUB Publishing Feature v1.0
 * @updated Cover Reference Images + Model Selection v2.0
 */

'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { Image, Loader2, RefreshCw, Pencil, Sparkles, ChevronDown, ChevronUp, Palette, UserRound } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { useTranslation } from 'react-i18next';
import type { EpubBookLayout } from '@/shared/types/tti.layout.types';
import type { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useTTIModelSelection } from '@/lib/hooks/illustration/useTTIModelSelection';
import { TTIModelSelectorModal } from '@/components/shared/sidepanel/IllustrationExport/TTIModelSelectorModal';
import { ImagePickerModal, type ImageReferenceSelection, type MomentImageOption } from '@/components/shared/ImagePicker';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

type CoverStep = 'idle' | 'generating-concept' | 'concept-ready' | 'generating-image' | 'completed' | 'error';

interface CoverConcept {
  coverPrompt: string;
  colorPalette: string[];
  mood: string;
  composition: string;
  titlePlacement: string;
}

export interface EpubCoverEditorProps {
  layout: EpubBookLayout;
  bookId: string;
  onCoverUpdated: (coverData: {
    coverImageUrl?: string;
    coverImageStoragePath?: string;
    coverImageProvider?: 'supabase' | 'google_drive';
    coverConcept?: EpubBookLayout['coverConcept'];
  }) => void;
  /** Style reference IDs (controlled, from ExportStudioContext) */
  styleReferenceIds: string[];
  onStyleReferenceIdsChange: (ids: string[]) => void;
  /** Character/moment image references (controlled, from ExportStudioContext) */
  characterRefs: ImageReferenceSelection[];
  onCharacterRefsChange: (refs: ImageReferenceSelection[]) => void;
  /** Available characters for image reference selection */
  availableCharacters: CharacterWithStatus[];
  /** Available moment images for reference selection */
  availableMoments?: MomentImageOption[];
}

// ============================================
// CONSTANTS
// ============================================

const POLL_INTERVAL_MS = 3000;

/**
 * Resolve the best display URL for the cover image.
 *
 * Google Drive: coverImageUrl is already a permanent proxy URL (from gdrive-adapter.getDownloadUrl).
 * Supabase export storage was removed (GDS02).
 */
function resolveCoverDisplayUrl(
  storagePath?: string,
  signedUrl?: string,
  provider?: 'supabase' | 'google_drive'
): string {
  if (signedUrl) return signedUrl;
  return '';
}

/**
 * Determine initial step from persisted layout data.
 */
function resolveInitialStep(layout: EpubBookLayout): CoverStep {
  if (layout.coverImageUrl || layout.coverImageStoragePath) return 'completed';
  if (layout.coverConcept) return 'concept-ready';
  return 'idle';
}

// ============================================
// COMPONENT
// ============================================

export function EpubCoverEditor({
  layout,
  bookId,
  onCoverUpdated,
  styleReferenceIds,
  onStyleReferenceIdsChange,
  characterRefs,
  onCharacterRefsChange,
  availableCharacters,
  availableMoments,
}: EpubCoverEditorProps) {
  const { t } = useTranslation();
  const notifyCredits = useInsufficientCreditsToast();

  // State — restore from persisted layout data
  const [step, setStep] = useState<CoverStep>(() => resolveInitialStep(layout));
  const [concept, setConcept] = useState<CoverConcept | null>(layout.coverConcept ? {
    coverPrompt: layout.coverConcept.prompt,
    colorPalette: layout.coverConcept.colorPalette,
    mood: layout.coverConcept.mood,
    composition: layout.coverConcept.composition,
    titlePlacement: layout.coverConcept.titlePlacement,
  } : null);
  const [editablePrompt, setEditablePrompt] = useState(layout.coverConcept?.prompt || '');
  const [isEditingPrompt, setIsEditingPrompt] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState(
    () => resolveCoverDisplayUrl(layout.coverImageStoragePath, layout.coverImageUrl, layout.coverImageProvider)
  );
  const hasCoverImage = !!(layout.coverImageUrl || layout.coverImageStoragePath);
  const [isExpanded, setIsExpanded] = useState(!hasCoverImage); // Collapsed if cover exists

  // TTI Model Selection
  const { ttiModels, defaultModel, getCreditsForModel } = useTTIModelSelection();
  const [pendingGenerateImage, setPendingGenerateImage] = useState(false);

  // Reference modal visibility
  const [showStyleRefModal, setShowStyleRefModal] = useState(false);
  const [showCharRefModal, setShowCharRefModal] = useState(false);

  // Polling for image generation
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  // Reference summary for display
  const refSummary = useMemo(() => {
    const parts: string[] = [];
    if (styleReferenceIds.length > 0) parts.push(`${styleReferenceIds.length} style`);
    if (characterRefs.length > 0) parts.push(`${characterRefs.length} character`);
    return parts.length > 0 ? parts.join(' + ') : null;
  }, [styleReferenceIds, characterRefs]);

  // ── Step 1: Generate Concept ──────────────────────────────────────────

  const handleGenerateConcept = useCallback(async () => {
    setStep('generating-concept');
    setErrorMessage(null);

    try {
      const r = await postViaJobPipeline<{ coverConcept: CoverConcept }>(
        '/api/ai/cover/concept/initiate',
        { bookId },
        { context: 'EpubCoverEditor.generateConcept' },
      );
      const newConcept: CoverConcept = r.data.coverConcept;
      setConcept(newConcept);
      setEditablePrompt(newConcept.coverPrompt);
      setStep('concept-ready');

      // Persist concept in layout
      onCoverUpdated({
        coverConcept: {
          prompt: newConcept.coverPrompt,
          colorPalette: newConcept.colorPalette,
          mood: newConcept.mood,
          composition: newConcept.composition,
          titlePlacement: newConcept.titlePlacement,
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        notifyCredits(err);
        setStep('idle');
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate concept');
      setStep('error');
    }
  }, [bookId, onCoverUpdated]);

  // ── Step 2: Generate Image ────────────────────────────────────────────

  const handleGenerateImage = useCallback(async (ttiModel?: string) => {
    const promptToUse = isEditingPrompt ? editablePrompt : (concept?.coverPrompt || '');
    if (!promptToUse) return;

    setStep('generating-image');
    setErrorMessage(null);

    try {
      const res = await apiFetch('/api/ai/cover/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId,
          coverPrompt: promptToUse,
          aspectRatio: '3:4', // Portrait for book covers
          ttiModel: ttiModel || defaultModel?.modelName,
          // Reference images
          ...(styleReferenceIds.length > 0 && { styleReferenceIds }),
          ...(characterRefs.length > 0 && {
            characterReferences: characterRefs.map((ref) => ({
              id: ref.id,
              name: ref.name,
              description: ref.description,
              storagePath: ref.storagePath,
              type: ref.type,
            })),
          }),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      const data = await res.json();
      if (!data.success || !data.jobId) {
        throw new Error('Invalid response from cover image API');
      }

      // Start polling for job completion
      const jobId = data.jobId;
      pollRef.current = setInterval(async () => {
        try {
          const pollRes = await apiFetch(`/api/exports/${jobId}`);
          if (!pollRes.ok) return;

          const pollData = await pollRes.json();
          if (!pollData.success || !pollData.job) return;

          const job = pollData.job;

          if (job.status === 'COMPLETED') {
            stopPolling();
            const storagePath = job.imageStoragePath || job.metadata?.image?.storage_path || '';
            // Bare GDrive fileId beats `fileUrl` (download URL) — `<GDriveImage>`
            // can't resolve the download URL via the OAuth blob-cache.
            const signedUrl = job.mediaRef?.fileId || job.fileUrl || '';
            const storageProvider = job.metadata?.storage?.provider as 'supabase' | 'google_drive' | undefined;
            const displayUrl = resolveCoverDisplayUrl(storagePath, signedUrl, storageProvider);
            setCoverImageUrl(displayUrl);
            setStep('completed');

            // Persist cover image in layout (store fileId + permanent storage path + provider)
            onCoverUpdated({
              coverImageUrl: signedUrl,
              coverImageStoragePath: storagePath,
              coverImageProvider: storageProvider,
            });
          } else if (job.status === 'ERROR') {
            stopPolling();
            setErrorMessage(job.errorMessage || 'Cover image generation failed');
            setStep('error');
          }
        } catch {
          // Transient error — keep polling
        }
      }, POLL_INTERVAL_MS);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to start image generation');
      setStep('error');
    }
  }, [bookId, concept, editablePrompt, isEditingPrompt, stopPolling, onCoverUpdated, defaultModel, styleReferenceIds, characterRefs]);

  // ── Generate Image with Model Selection ─────────────────────────────

  const handleGenerateImageClick = useCallback(() => {
    // Always open the selector modal — it shows reference-image preview,
    // generation-preview and credit cost in addition to model choice.
    if (ttiModels.length > 0) {
      setPendingGenerateImage(true);
    }
  }, [ttiModels.length]);

  // ── Combined: Generate Both Steps ─────────────────────────────────────

  const handleGenerateCover = useCallback(async () => {
    setIsExpanded(true);
    await handleGenerateConcept();
    // Image generation is triggered separately after concept is ready
  }, [handleGenerateConcept]);

  // ── Regenerate: Start from scratch ────────────────────────────────────

  const handleRegenerate = useCallback(() => {
    setStep('idle');
    setConcept(null);
    setCoverImageUrl('');
    setIsEditingPrompt(false);
    setErrorMessage(null);
    setIsExpanded(true);
  }, []);

  // ── Render ────────────────────────────────────────────────────────────

  return (
    <div className="rounded-lg border border-border bg-panel">
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-4 hover:bg-highlight-hover transition-colors rounded-t-lg"
      >
        <div className="flex items-center gap-2">
          <Image className="h-5 w-5 text-accent-violet" />
          <span className="text-sm font-medium text-text-primary">
            {t('export.coverTitle', 'Book Cover')}
          </span>
          {step === 'completed' && (
            <span className="text-xs text-accent-mint">
              {t('export.coverReady', 'Ready')}
            </span>
          )}
        </div>
        {isExpanded ? (
          <ChevronUp className="h-4 w-4 text-text-muted" />
        ) : (
          <ChevronDown className="h-4 w-4 text-text-muted" />
        )}
      </button>

      {/* Body */}
      {isExpanded && (
        <div className="p-4 pt-0 space-y-4">
          {/* Reference Buttons — shown in idle + concept-ready + completed states */}
          {(step === 'idle' || step === 'concept-ready' || step === 'completed') && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowStyleRefModal(true)}
              >
                <Palette className="h-3.5 w-3.5 mr-1.5" />
                {t('export.styleReferences', 'Style References')}
                {styleReferenceIds.length > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-medium bg-violet-500/10 text-violet-500 rounded-full">
                    {styleReferenceIds.length}
                  </span>
                )}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowCharRefModal(true)}
              >
                <UserRound className="h-3.5 w-3.5 mr-1.5" />
                {t('export.imageReferences', 'Image References')}
                {characterRefs.length > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-medium bg-violet-500/10 text-violet-500 rounded-full">
                    {characterRefs.length}
                  </span>
                )}
              </Button>
              {refSummary && (
                <span className="text-[11px] text-text-muted">{refSummary}</span>
              )}
            </div>
          )}

          {/* No cover yet */}
          {step === 'idle' && (
            <div className="text-center py-6">
              <Image className="h-10 w-10 text-text-muted mx-auto mb-3" />
              <p className="text-sm text-text-secondary mb-4">
                {t('export.coverDescription', 'Generate an AI cover for your book. The AI analyzes your story and creates a matching cover image.')}
              </p>
              <Button variant="cta" onClick={handleGenerateCover}>
                <Sparkles className="h-4 w-4 mr-2" />
                {t('export.generateCover', 'Generate Cover')}
              </Button>
            </div>
          )}

          {/* Generating concept */}
          {step === 'generating-concept' && (
            <div className="text-center py-6">
              <Loader2 className="h-8 w-8 animate-spin text-accent-violet mx-auto mb-3" />
              <p className="text-sm text-text-secondary">
                {t('export.coverAnalyzing', 'Analyzing your book...')}
              </p>
            </div>
          )}

          {/* Concept ready — show prompt + generate image button */}
          {step === 'concept-ready' && concept && (
            <div className="space-y-3">
              {/* Concept details */}
              <div className="rounded-lg border border-border bg-surface p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-text-secondary uppercase tracking-wide">
                    {t('export.coverPrompt', 'Cover Prompt')}
                  </span>
                  <button
                    onClick={() => setIsEditingPrompt(!isEditingPrompt)}
                    className="text-xs text-accent-violet flex items-center gap-1 hover:underline"
                  >
                    <Pencil className="h-3 w-3" />
                    {isEditingPrompt ? t('common.done', 'Done') : t('common.edit', 'Edit')}
                  </button>
                </div>

                {isEditingPrompt ? (
                  <textarea
                    value={editablePrompt}
                    onChange={(e) => setEditablePrompt(e.target.value)}
                    className="w-full h-32 text-sm bg-panel border border-border rounded-md p-2 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-accent-violet"
                  />
                ) : (
                  <p className="text-sm text-text-primary leading-relaxed">
                    {concept.coverPrompt}
                  </p>
                )}

                {/* Mood & Composition */}
                <div className="flex gap-4 text-xs text-text-muted">
                  <span>Mood: {concept.mood}</span>
                  <span>Title: {concept.titlePlacement}</span>
                </div>

                {/* Color palette */}
                {concept.colorPalette.length > 0 && (
                  <div className="flex items-center gap-1">
                    {concept.colorPalette.map((color, i) => (
                      <RichTooltip key={i} content={color} size="compact">
                        <div
                          className="h-4 w-4 rounded-full border border-border"
                          style={{ backgroundColor: color }}
                        />
                      </RichTooltip>
                    ))}
                  </div>
                )}
              </div>

              {/* Generate image button */}
              <Button variant="cta" onClick={handleGenerateImageClick} className="w-full">
                <Sparkles className="h-4 w-4 mr-2" />
                {t('export.generateCoverImage', 'Generate Cover Image')}
              </Button>
            </div>
          )}

          {/* Generating image */}
          {step === 'generating-image' && (
            <div className="text-center py-6">
              <Loader2 className="h-8 w-8 animate-spin text-accent-violet mx-auto mb-3" />
              <p className="text-sm text-text-secondary">
                {t('export.coverGenerating', 'Creating cover image...')}
              </p>
              <p className="text-xs text-text-muted mt-1">
                {t('export.coverGeneratingHint', 'This may take up to 30 seconds')}
              </p>
            </div>
          )}

          {/* Cover completed — show preview */}
          {step === 'completed' && coverImageUrl && (
            <div className="space-y-3">
              {/* Cover preview */}
              <div className="relative mx-auto max-w-[300px]">
                <div className="aspect-[3/4] rounded-lg overflow-hidden border border-border shadow-sm">
                  <GDriveImage
                    src={coverImageUrl}
                    alt="Book Cover"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              {/* Regenerate button */}
              <div className="flex justify-center">
                <Button variant="secondary" size="sm" onClick={handleRegenerate}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  {t('export.regenerateCover', 'Regenerate Cover')}
                </Button>
              </div>
            </div>
          )}

          {/* Error state */}
          {step === 'error' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 p-3">
                <p className="text-sm text-red-600 dark:text-red-400">{errorMessage}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleRegenerate}>
                <RefreshCw className="h-4 w-4 mr-2" />
                {t('common.retry', 'Retry')}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TTI Model Selector Modal */}
      {pendingGenerateImage && defaultModel && (
        <TTIModelSelectorModal
          isOpen={pendingGenerateImage}
          onClose={() => setPendingGenerateImage(false)}
          onSelect={(modelName) => {
            setPendingGenerateImage(false);
            handleGenerateImage(modelName);
          }}
          ttiModels={ttiModels}
          defaultModelName={defaultModel.modelName}
          getCreditsForModel={getCreditsForModel}
        />
      )}

      {/* Style Reference picker (reuses thumbnail references — same bucket) */}
      <ImagePickerModal
        isOpen={showStyleRefModal}
        onClose={() => setShowStyleRefModal(false)}
        sections={[{ kind: 'style', id: 'style', label: t('export.thumbnailRefs', 'Style References') }]}
        selectedStyleIds={styleReferenceIds}
        onChangeStyleIds={onStyleReferenceIdsChange}
        title={t('export.selectCoverStyleReference', 'Select Cover Style Reference')}
      />

      {/* Character/Moment Image picker */}
      <ImagePickerModal
        isOpen={showCharRefModal}
        onClose={() => setShowCharRefModal(false)}
        sections={[
          { kind: 'characters', id: 'chars', label: t('export.characters', 'Characters'), characters: availableCharacters },
          { kind: 'moments', id: 'moments', label: t('export.scenes', 'Scenes'), moments: availableMoments || [] },
        ]}
        selectedImages={characterRefs}
        onChangeImages={onCharacterRefsChange}
      />
    </div>
  );
}
