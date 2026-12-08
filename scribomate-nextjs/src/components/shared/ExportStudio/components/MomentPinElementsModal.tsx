'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, Loader2, Sparkles, Box, Trees, Sun, Layers, Plus, RefreshCw, MapPin } from 'lucide-react';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SceneElement, SceneLocation, MomentRefElementCategory } from '@/shared/types/tti.scene.types';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';

interface MomentPinElementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  moment: SectionMoment;
  /** Resolved scene location (from central locations store) */
  sceneLocation?: SceneLocation;
  bookId: string;
  sectionId: string;
  onUpdateLocation: (locationId: string, location: SceneLocation) => Promise<void>;
  bookLanguage?: string;
}

interface DiscoverResult {
  newElements: SceneElement[];
  updatedElements: SceneElement[];
  updatedLocation?: { spatialComposition?: string };
}

const CATEGORY_ICONS: Record<MomentRefElementCategory, React.ReactNode> = {
  character: null,
  object: <Box className="w-3.5 h-3.5" />,
  environment: <Trees className="w-3.5 h-3.5" />,
  lighting: <Sun className="w-3.5 h-3.5" />,
  texture: <Layers className="w-3.5 h-3.5" />,
};

export function MomentPinElementsModal({
  isOpen,
  onClose,
  moment,
  sceneLocation,
  bookId,
  sectionId: _sectionId,
  onUpdateLocation,
  bookLanguage,
}: MomentPinElementsModalProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();

  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<DiscoverResult | null>(null);
  // Index-based selection for new elements (pin)
  const [selectedNew, setSelectedNew] = useState<Set<number>>(new Set());
  // Name-based selection for updated elements
  const [selectedUpdates, setSelectedUpdates] = useState<Set<string>>(new Set());
  // Whether to accept the suggested spatialComposition
  const [acceptSpatialUpdate, setAcceptSpatialUpdate] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Analyze image once when modal opens. Uses a `cancelled` ref to ignore
  // late results when the modal closes / unmounts (the underlying job keeps
  // running server-side — credits already reserved by /initiate).
  const cancelledRef = useRef(false);
  useEffect(() => {
    if (!isOpen || !moment.image?.storagePath) return;

    cancelledRef.current = false;
    setIsLoading(true);
    setResult(null);
    setSelectedNew(new Set());
    setSelectedUpdates(new Set());
    setAcceptSpatialUpdate(false);

    (async () => {
      try {
        const { data, quotaInfo } = await postViaJobPipeline<{
          newElements?: SceneElement[];
          updatedElements?: SceneElement[];
          updatedLocation?: { spatialComposition?: string };
        }>(
          '/api/ai/illustration/discover-image-elements/initiate',
          {
            bookId,
            imageStoragePath: moment.image!.storagePath,
            targetLocation: sceneLocation,
            currentSceneElements: moment.sceneElements,
            bookLanguage,
            cameraPerspective: moment.cameraPerspective,
          },
          { context: 'MomentPinElementsModal.discoverImageElements' }
        );

        if (cancelledRef.current) return;

        if (!data?.newElements) {
          throw new Error('Invalid response data');
        }
        const fetchedResult: DiscoverResult = {
          newElements: data.newElements ?? [],
          updatedElements: data.updatedElements ?? [],
          updatedLocation: data.updatedLocation,
        };
        setResult(fetchedResult);
        // Auto-accept spatial composition when the location has none yet —
        // no override risk, so opt the user in by default.
        if (
          fetchedResult.updatedLocation?.spatialComposition &&
          !sceneLocation?.spatialComposition
        ) {
          setAcceptSpatialUpdate(true);
        }
        if (quotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('illustration.elementsDiscovered', 'Analysis complete'),
            { creditsUsed: quotaInfo.creditsUsed, creditsRemaining: 0 }
          );
        }
      } catch (err) {
        if (cancelledRef.current) return;
        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          onClose();
          return;
        }
        toast.error(err instanceof Error ? err.message : String(err));
        onClose();
      } finally {
        if (!cancelledRef.current) setIsLoading(false);
      }
    })();

    return () => {
      cancelledRef.current = true;
    };
    // sceneLocation/sceneElements/bookLanguage captured at open time — intentional
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, moment.image?.storagePath, bookId]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const toggleNew = (index: number) => {
    const next = new Set(selectedNew);
    if (next.has(index)) next.delete(index); else next.add(index);
    setSelectedNew(next);
  };

  const toggleUpdate = (name: string) => {
    const next = new Set(selectedUpdates);
    if (next.has(name)) next.delete(name); else next.add(name);
    setSelectedUpdates(next);
  };

  const totalSelected = selectedNew.size + selectedUpdates.size + (acceptSpatialUpdate ? 1 : 0);

  const handleSave = async () => {
    if (totalSelected === 0 || !moment.sceneLocationId || !sceneLocation) {
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      // Start from current persistent elements
      const existingElements = sceneLocation.persistentElements ?? [];

      // Apply selected updates (by name match, keep pinnedByUser)
      const mergedElements = existingElements.map((el) => {
        if (selectedUpdates.has(el.name)) {
          const update = result!.updatedElements.find((u) => u.name === el.name);
          if (update) return { ...el, ...update, pinnedByUser: el.pinnedByUser ?? true };
        }
        return el;
      });

      // Add newly pinned elements (mark pinnedByUser: true)
      const newlyPinned = Array.from(selectedNew).map((i) => ({
        ...result!.newElements[i],
        pinnedByUser: true as const,
      }));

      const updatedLocation: SceneLocation = {
        ...sceneLocation,
        ...(acceptSpatialUpdate && result?.updatedLocation?.spatialComposition
          ? { spatialComposition: result.updatedLocation.spatialComposition }
          : {}),
        persistentElements: [...mergedElements, ...newlyPinned],
      };

      await onUpdateLocation(moment.sceneLocationId, updatedLocation);

      const parts: string[] = [];
      if (newlyPinned.length > 0) parts.push(`${newlyPinned.length} pinned`);
      if (selectedUpdates.size > 0) parts.push(`${selectedUpdates.size} updated`);
      if (acceptSpatialUpdate) parts.push('layout updated');

      toast.success(parts.join(', '));
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save changes');
    } finally {
      setIsSaving(false);
    }
  };

  const hasAnything = result && (
    result.newElements.length > 0 ||
    result.updatedElements.length > 0 ||
    (result.updatedLocation?.spatialComposition && result.updatedLocation.spatialComposition !== sceneLocation?.spatialComposition)
  );
  const suggestedSpatialComposition = result?.updatedLocation?.spatialComposition &&
    result.updatedLocation.spatialComposition !== sceneLocation?.spatialComposition
    ? result.updatedLocation.spatialComposition
    : null;

  return createPortal(
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[10000]
                 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden
                   animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-500" />
            <h2 className="text-lg font-semibold text-text-primary">
              {t('illustration.discoverNewProps', 'Discover New Props')}
            </h2>
          </div>
          <button
            onClick={onClose}
            disabled={isLoading || isSaving}
            className="p-1 rounded-md hover:bg-highlight transition-colors flex-shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5 text-text-secondary" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-5">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-text-muted">
              <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
              <p className="text-sm">{t('illustration.analyzingImage', 'Analyzing generated image for new objects...')}</p>
            </div>
          ) : hasAnything ? (
            <>
              {/* New elements to pin */}
              {result!.newElements.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                    {t('illustration.newElements', 'New Elements')}
                  </p>
                  <p className="text-sm text-text-secondary">
                    {t('illustration.discoveredPropsText', 'New objects found in this image — pin them to this location permanently.')}
                  </p>
                  <div className="space-y-2">
                    {result!.newElements.map((el, idx) => {
                      const isSelected = selectedNew.has(idx);
                      return (
                        <div
                          key={idx}
                          onClick={() => toggleNew(idx)}
                          className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                            isSelected
                              ? 'border-violet-500 bg-violet-500/10'
                              : 'border-border/50 bg-surface hover:border-border'
                          }`}
                        >
                          <div className="mt-0.5">
                            <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                              isSelected ? 'bg-violet-500 border-violet-500' : 'border-text-muted'
                            }`}>
                              {isSelected && <Plus className="w-3 h-3 text-white" />}
                            </div>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="text-text-muted">{CATEGORY_ICONS[el.category]}</span>
                              <span className={`text-sm font-medium ${isSelected ? 'text-violet-600 dark:text-violet-400' : 'text-text-primary'}`}>
                                {el.name}
                              </span>
                            </div>
                            <p className="text-xs text-text-secondary leading-relaxed">{el.visualDescription}</p>
                            {el.position && (
                              <p className="text-xs text-text-muted mt-1 flex items-center gap-1">
                                <MapPin className="w-3 h-3 flex-shrink-0" />
                                {el.position}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Suggested updates to existing elements */}
              {result!.updatedElements.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                    {t('illustration.suggestedUpdates', 'Suggested Updates')}
                  </p>
                  <p className="text-sm text-text-secondary">
                    {t('illustration.suggestedUpdatesText', 'These existing elements can be improved based on what is visible in the image.')}
                  </p>
                  <div className="space-y-2">
                    {result!.updatedElements.map((el) => {
                      const isSelected = selectedUpdates.has(el.name);
                      const existing = sceneLocation?.persistentElements?.find(
                        (e) => e.name.toLowerCase() === el.name.toLowerCase()
                      );
                      const descChanged = existing && existing.visualDescription !== el.visualDescription;
                      const posChanged = el.position && existing?.position !== el.position;

                      const tooltipContent = (
                        <div className="space-y-2">
                          {descChanged && (
                            <div className="space-y-0.5">
                              <p className="text-text-muted font-medium">Description</p>
                              <p className="text-text-muted line-through opacity-60">{existing!.visualDescription}</p>
                              <p className="text-text-primary">{el.visualDescription}</p>
                            </div>
                          )}
                          {posChanged && (
                            <div className="space-y-0.5">
                              <p className="text-text-muted font-medium flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> Position
                              </p>
                              {existing?.position && (
                                <p className="text-text-muted line-through opacity-60">{existing.position}</p>
                              )}
                              <p className="text-text-primary">{el.position}</p>
                            </div>
                          )}
                          {!descChanged && !posChanged && (
                            <p className="text-text-secondary">{el.visualDescription}</p>
                          )}
                        </div>
                      );

                      return (
                        <RichTooltip
                          key={el.name}
                          position="top"
                          className="max-w-72"
                          content={tooltipContent}
                          triggerClassName="w-full"
                        >
                          <div
                            onClick={() => toggleUpdate(el.name)}
                            className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all w-full ${
                              isSelected
                                ? 'border-amber-500 bg-amber-500/10'
                                : 'border-border/50 bg-surface hover:border-border'
                            }`}
                          >
                            <div className="mt-0.5">
                              <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${
                                isSelected ? 'bg-amber-500 border-amber-500' : 'border-text-muted'
                              }`}>
                                {isSelected && <RefreshCw className="w-3 h-3 text-white" />}
                              </div>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="text-text-muted">{CATEGORY_ICONS[el.category]}</span>
                                <span className={`text-sm font-medium truncate ${isSelected ? 'text-amber-600 dark:text-amber-400' : 'text-text-primary'}`}>
                                  {el.name}
                                </span>
                                <span className="text-xs px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 font-medium flex-shrink-0">
                                  Update
                                </span>
                              </div>
                              <p className="text-xs text-text-secondary line-clamp-1">{el.visualDescription}</p>
                              {el.position && (
                                <p className="text-xs text-text-muted mt-0.5 flex items-center gap-1 truncate">
                                  <MapPin className="w-3 h-3 flex-shrink-0" />
                                  {el.position}
                                </p>
                              )}
                            </div>
                          </div>
                        </RichTooltip>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Suggested spatial composition update */}
              {suggestedSpatialComposition && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                    {t('illustration.spatialLayoutUpdate', 'Spatial Layout Update')}
                  </p>
                  <div
                    onClick={() => setAcceptSpatialUpdate((v) => !v)}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                      acceptSpatialUpdate
                        ? 'border-teal-500 bg-teal-500/10'
                        : 'border-border/50 bg-surface hover:border-border'
                    }`}
                  >
                    <div className="mt-0.5">
                      <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                        acceptSpatialUpdate ? 'bg-teal-500 border-teal-500' : 'border-text-muted'
                      }`}>
                        {acceptSpatialUpdate && <RefreshCw className="w-3 h-3 text-white" />}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <MapPin className="w-3.5 h-3.5 text-text-muted" />
                        <span className={`text-sm font-medium ${acceptSpatialUpdate ? 'text-teal-600 dark:text-teal-400' : 'text-text-primary'}`}>
                          {t('illustration.updateLayoutDescription', 'Update layout description')}
                        </span>
                        <span className="text-xs px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 font-medium">
                          Update
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary leading-relaxed italic">
                        &ldquo;{suggestedSpatialComposition}&rdquo;
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : result ? (
            <div className="py-8 text-center text-text-muted">
              <p>{t('illustration.noNewElements', 'No new objects or updates were found in this image.')}</p>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-border flex-shrink-0 bg-panel">
          <button
            onClick={onClose}
            disabled={isLoading || isSaving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            onClick={handleSave}
            disabled={isLoading || isSaving || totalSelected === 0}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {t('illustration.saveChanges', 'Save Changes')} {totalSelected > 0 && `(${totalSelected})`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
