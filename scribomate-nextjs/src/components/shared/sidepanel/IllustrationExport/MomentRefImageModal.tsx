/**
 * MomentRefImageModal - Modal for selecting a reference image and choosing
 * how strongly it should influence the generated image.
 *
 * Three modes controlled by a 3-position slider:
 * - "Stimmung" (mood)  — max 1 image, extracts ONLY color palette + light mood, no poses/composition
 * - "Stil"    (style)  — max 1 image, copies rendering style/medium/technique (no scene content)
 * - "Szene"   (scene)  — max 3 images, copies scene layout exactly as visual reference
 *
 * One unified gallery shows all moments across all sections. Mode is selected
 * globally for the request — user always selects exactly one mode.
 *
 * Shown BEFORE the TTIModelSelectorModal in the generate flow.
 *
 * @since Multi-Ref v3 (Mood/Style/Scene slider redesign)
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, ImageIcon, SkipForward, Sparkles, Star, MapPin } from 'lucide-react';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { DiscreteSlider } from '@/components/shared/DiscreteSlider';
import { GDriveImage } from '@/components/shared/GDriveImage';

export type RefMode = 'mood' | 'style' | 'scene';

const MAX_SELECTION: Record<RefMode, number> = { mood: 1, style: 1, scene: 3 };

const MODE_CONFIG: Record<RefMode, {
  labelKey: string;
  labelFallback: string;
  descKey: string;
  descFallback: string;
  badgeColor: string;
  borderSelected: string;
  ringSelected: string;
}> = {
  mood: {
    labelKey: 'illustration.refMode.mood',
    labelFallback: 'Stimmung',
    descKey: 'illustration.refMode.moodDescription',
    descFallback: 'Überträgt nur Farbpalette und Lichtstimmung — keine Posen oder Szenenstruktur.',
    badgeColor: 'bg-orange-500',
    borderSelected: 'border-orange-500 ring-2 ring-orange-500/30',
    ringSelected: '',
  },
  style: {
    labelKey: 'illustration.refMode.style',
    labelFallback: 'Stil',
    descKey: 'illustration.refMode.styleDescription',
    descFallback: 'Überträgt Zeichenstil, Medium und Renderingästhetik.',
    badgeColor: 'bg-amber-500',
    borderSelected: 'border-amber-500 ring-2 ring-amber-500/30',
    ringSelected: '',
  },
  scene: {
    labelKey: 'illustration.refMode.scene',
    labelFallback: 'Szene',
    descKey: 'illustration.refMode.sceneDescription',
    descFallback: 'Übernimmt den gesamten Szenenaufbau als visuelle Vorlage.',
    badgeColor: 'bg-violet-500',
    borderSelected: 'border-violet-500 ring-2 ring-violet-500/30',
    ringSelected: '',
  },
};

const MODES: RefMode[] = ['mood', 'style', 'scene'];

export interface MomentRefSelection {
  storagePath: string;
  imageUrl: string;
  sourceMomentId: string;
}

export type MomentWithSection = SectionMoment & { sectionId: string; sectionName: string };

interface MomentRefImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (selections: MomentRefSelection[], mode: RefMode) => void;
  onSkip: () => void;
  availableMoments: MomentWithSection[];
  currentSectionId: string;
  targetMomentId: string;
  suggestedMomentIds?: string[];
  targetLocationId?: string;
}

export function MomentRefImageModal({
  isOpen,
  onClose,
  onSelect,
  onSkip,
  availableMoments,
  currentSectionId,
  targetMomentId,
  suggestedMomentIds,
  targetLocationId,
}: MomentRefImageModalProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<RefMode>('style');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) {
      setMode('style');
      setSelectedIds([]);
    }
  }, [isOpen]);

  const selectableMoments = useMemo(
    () => availableMoments.filter(
      (m) => m.id !== targetMomentId && m.image?.imageUrl && m.image?.storagePath
    ),
    [availableMoments, targetMomentId]
  );

  // Group by section, current section first, suggested moments first within each group
  const groupedBySection = useMemo(() => {
    const groups = new Map<string, { sectionName: string; moments: MomentWithSection[] }>();
    for (const moment of selectableMoments) {
      const existing = groups.get(moment.sectionId);
      if (existing) {
        existing.moments.push(moment);
      } else {
        groups.set(moment.sectionId, { sectionName: moment.sectionName, moments: [moment] });
      }
    }
    const entries = [...groups.entries()];
    entries.sort((a, b) => {
      if (a[0] === currentSectionId) return -1;
      if (b[0] === currentSectionId) return 1;
      return 0;
    });
    if (suggestedMomentIds && suggestedMomentIds.length > 0) {
      const suggestedSet = new Set(suggestedMomentIds);
      for (const [, group] of entries) {
        group.moments.sort((a, b) => {
          const aSuggested = suggestedSet.has(a.id) ? 0 : 1;
          const bSuggested = suggestedSet.has(b.id) ? 0 : 1;
          return aSuggested - bSuggested;
        });
      }
    }
    return entries.map(([sectionId, group]) => ({ sectionId, ...group }));
  }, [selectableMoments, currentSectionId, suggestedMomentIds]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxSel = MAX_SELECTION[mode];
  const cfg = MODE_CONFIG[mode];

  const handleModeChange = (newMode: RefMode) => {
    const newMax = MAX_SELECTION[newMode];
    setMode(newMode);
    // Auto-reduce selection if new mode allows fewer images
    if (selectedIds.length > newMax) {
      setSelectedIds(selectedIds.slice(0, newMax));
    }
  };

  const handleImageClick = (moment: MomentWithSection) => {
    if (!moment.image?.storagePath || !moment.image?.imageUrl) return;
    setSelectedIds((prev) => {
      const idx = prev.indexOf(moment.id);
      if (idx >= 0) return prev.filter((id) => id !== moment.id);
      if (prev.length >= maxSel) {
        // Replace last if at limit for single-select modes, or block for multi
        if (maxSel === 1) return [moment.id];
        return prev;
      }
      return [...prev, moment.id];
    });
  };

  const buildSelection = (momentId: string): MomentRefSelection | null => {
    const moment = selectableMoments.find((m) => m.id === momentId);
    if (!moment?.image?.storagePath || !moment?.image?.imageUrl) return null;
    return { storagePath: moment.image.storagePath, imageUrl: moment.image.imageUrl, sourceMomentId: moment.id };
  };

  const handleProceed = () => {
    if (selectedIds.length === 0) return;
    const selections = selectedIds.map(buildSelection).filter(Boolean) as MomentRefSelection[];
    onSelect(selections, mode);
  };

  const sliderSteps = MODES.map((m) => ({
    value: m,
    label: t(MODE_CONFIG[m].labelKey, MODE_CONFIG[m].labelFallback),
  }));

  const modal = (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50" />

      <div
        className="relative bg-panel border border-border rounded-xl shadow-2xl max-w-5xl w-full h-[92vh] flex flex-col p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-text-secondary" />
            <h3 className="text-base font-semibold text-text-primary">
              {t('illustration.momentRefTitle', 'Reference Image (Optional)')}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-md hover:bg-highlight-hover text-text-muted transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {selectableMoments.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-text-muted">
              {t('illustration.noMomentImagesAvailable', 'No other moment images available.')}
            </p>
          </div>
        ) : (
          <>
            {/* Mode slider — desktop: slider left (55%) + description right (45%); mobile: stacked */}
            <div className="mb-5 flex flex-col md:flex-row md:items-center gap-x-6 gap-y-3">
              {/* Slider block */}
              <div className="md:w-[55%] flex-shrink-0">
                <DiscreteSlider
                  steps={sliderSteps}
                  value={mode}
                  onChange={handleModeChange}
                  accentColor="violet"
                  ariaLabel={t('illustration.refModeAriaLabel', 'Reference mode')}
                />
              </div>
              {/* Description — subtle pill container, right-aligned text */}
              <div className="md:flex-1 flex md:justify-end">
                <div className="rounded-lg bg-surface border border-border px-3 py-2">
                  <p className="text-[11px] text-text-secondary leading-relaxed md:text-right">
                    {t(cfg.descKey, cfg.descFallback)}
                  </p>
                </div>
              </div>
            </div>

            {/* Gallery */}
            <div className="flex-1 overflow-y-auto pr-1 space-y-4">
              {groupedBySection.map((group) => (
                <div key={group.sectionId}>
                  <h4 className="text-[11px] font-medium text-text-muted uppercase tracking-wide mb-2">
                    {group.sectionId === currentSectionId
                      ? t('illustration.currentSection', 'Current Section')
                      : group.sectionName}
                  </h4>
                  <div className="grid grid-cols-4 gap-3">
                    {group.moments.map((moment) => {
                      const selIdx = selectedIds.indexOf(moment.id);
                      const isSelected = selIdx >= 0;
                      const isAtLimit = !isSelected && selectedIds.length >= maxSel;
                      const isSuggested = suggestedMomentIds?.includes(moment.id) ?? false;
                      const isSameLocation = Boolean(targetLocationId && moment.sceneLocationId === targetLocationId);

                      return (
                        <button
                          key={moment.id}
                          onClick={() => handleImageClick(moment)}
                          disabled={isAtLimit}
                          className={`group relative flex flex-col rounded-lg border-2 transition-all bg-panel
                            ${isSelected
                              ? cfg.borderSelected
                              : isAtLimit
                                ? 'border-border opacity-40 cursor-not-allowed'
                                : isSuggested
                                  ? 'border-amber-400 ring-1 ring-amber-400/30'
                                  : isSameLocation
                                    ? 'border-mint-400 ring-1 ring-mint-400/30'
                                    : 'border-border hover:border-violet-400'
                            }`}
                        >
                          {/* Thumbnail */}
                          <div className="aspect-square w-full overflow-hidden rounded-t-lg bg-black/5">
                            <GDriveImage
                              src={moment.image!.imageUrl}
                              alt={moment.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          </div>

                          {/* Selection badge */}
                          {isSelected && (
                            <div className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full ${cfg.badgeColor} flex items-center justify-center shadow-md`}>
                              <span className="text-[10px] font-bold text-white">
                                {maxSel > 1 ? selIdx + 1 : '✓'}
                              </span>
                            </div>
                          )}

                          {/* AI suggested + same-location badges */}
                          {!isSelected && (isSuggested || isSameLocation) && (
                            <div className="absolute top-1.5 left-1.5 flex items-center gap-1.5">
                              {isSuggested && (
                                <RichTooltip content="AI suggested" size="compact" position="top">
                                  <div className="w-4 h-4 rounded-full bg-amber-500 flex items-center justify-center shadow-md">
                                    <Star className="w-2.5 h-2.5 text-white" />
                                  </div>
                                </RichTooltip>
                              )}
                              {isSameLocation && (
                                <RichTooltip content={t('illustration.sameLocationHint', 'Same location')} size="compact" position="top">
                                  <div className="w-4 h-4 rounded-full bg-mint-500 flex items-center justify-center shadow-md">
                                    <MapPin className="w-2.5 h-2.5 text-white" />
                                  </div>
                                </RichTooltip>
                              )}
                            </div>
                          )}

                          {/* Label */}
                          <div className="px-2 py-1.5">
                            <span className="text-[11px] text-text-secondary leading-tight line-clamp-2">
                              {moment.title}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
          <p className="text-[11px] text-text-muted">
            {selectedIds.length > 0
              ? t('illustration.momentRefSelectedCount', '{{count}} Bild(er) gewählt', { count: selectedIds.length })
              : t('illustration.momentRefOptional', 'This step is optional')}
          </p>
          <div className="flex items-center gap-2">
            {selectedIds.length > 0 && (
              <RichTooltip content={t('illustration.useAsRefTooltip', 'Use all shared elements automatically')} size="compact">
                <button
                  onClick={handleProceed}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium
                             bg-mint-500/15 text-mint-600 dark:text-mint-400
                             hover:bg-mint-500/25 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {t('illustration.useAsRef', 'Use as Reference')}
                </button>
              </RichTooltip>
            )}
            <button
              onClick={onSkip}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium
                         text-text-secondary hover:text-text-primary hover:bg-highlight-hover transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
              {t('illustration.skipMomentRef', 'Skip')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
