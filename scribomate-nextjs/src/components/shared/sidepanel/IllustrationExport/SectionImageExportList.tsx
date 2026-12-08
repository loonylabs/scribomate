/**
 * SectionImageExportList - Container for section image generation
 *
 * Shows summary of generated images and lists all sections with their status.
 * Requires a protagonist image before section generation can begin.
 *
 * @see Story TTI04: Section Images
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Images, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { SectionImageRow } from './SectionImageRow';
import type { SectionImageStatus } from '@/lib/hooks/illustration/useSectionImages';

interface SectionImageExportListProps {
  sections: SectionImageStatus[];
  hasProtagonistImage: boolean;
  onGenerate: (sectionId: string) => void;
  onRegenerate: (sectionId: string) => void;
  estimatedCreditsPerImage: number;
}

export function SectionImageExportList({
  sections,
  hasProtagonistImage,
  onGenerate,
  onRegenerate,
  estimatedCreditsPerImage,
}: SectionImageExportListProps) {
  const { t } = useTranslation();

  const sectionsWithImages = sections.filter((s) => s.hasImage).length;
  const sectionsGenerating = sections.filter((s) => s.isGenerating).length;
  const totalSections = sections.length;

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Images className="w-4 h-4 text-text-secondary" />
          <span className="text-sm font-medium text-text-secondary">
            {t('illustration.sectionImages', 'Section Images')}
          </span>
        </div>

        {/* Summary badges */}
        <div className="flex items-center gap-2">
          {sectionsWithImages > 0 && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                         bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs"
            >
              <CheckCircle2 className="w-3 h-3" />
              {sectionsWithImages}/{totalSections}
            </span>
          )}

          {sectionsGenerating > 0 && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                         bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-xs"
            >
              <Clock className="w-3 h-3 animate-pulse" />
              {sectionsGenerating}
            </span>
          )}
        </div>
      </div>

      {/* Protagonist required warning */}
      {!hasProtagonistImage && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950/20 rounded-lg">
          <AlertCircle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-amber-700 dark:text-amber-400">
            {t(
              'illustration.protagonistRequired',
              'Create a protagonist image first for consistent character appearance.'
            )}
          </p>
        </div>
      )}

      {/* Section list */}
      <div className="space-y-2">
        {sections.map((section) => (
          <SectionImageRow
            key={section.sectionId}
            section={section}
            onGenerate={onGenerate}
            onRegenerate={onRegenerate}
            disabled={!hasProtagonistImage}
            estimatedCredits={estimatedCreditsPerImage}
          />
        ))}
      </div>

      {/* Empty state */}
      {sections.length === 0 && (
        <p className="text-sm text-text-muted text-center py-4">
          {t('illustration.noSections', 'No sections available.')}
        </p>
      )}
    </div>
  );
}
