/**
 * SectionAudioExportList Component
 *
 * Presentational component that displays a list of all sections with their audio export status.
 * Receives all data via props - does NOT create its own hooks.
 *
 * @since Audio Export Feature v1.0
 * @refactored v2.0 - Changed to presentational component to prevent duplicate hook instances
 */

'use client';

import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, Loader2, AlertCircle } from 'lucide-react';
import { SectionAudioRow } from './SectionAudioRow';
import type { SectionAudioStatus, AudioExportJob } from '@/lib/hooks/useExportSectionAudio';
import { logger } from '@/lib/logging';

/**
 * Component props - all data comes from parent (typically ExportStudioContext)
 */
export interface SectionAudioExportListProps {
  /** Section audio statuses from useExportSectionAudio */
  sections: SectionAudioStatus[];
  /** Whether initial history check is in progress */
  isChecking: boolean;
  /** Whether an export operation is in progress */
  isLoading: boolean;
  /** Current error message, if any */
  error: string | null;
  /** Function to trigger audio export for a section */
  exportAudio: (sectionId: string) => Promise<string>;
  /** Function to get job status for a section */
  getJobStatus: (sectionId: string) => AudioExportJob | null;
  /** Summary statistics */
  summary: {
    totalSections: number;
    sectionsWithAudio: number;
    sectionsNeedingUpdate: number;
    sectionsProcessing: number;
  };
  /** Function to clear the current error */
  clearError: () => void;
}

/**
 * SectionAudioExportList Component
 *
 * Pure presentational component - all data and callbacks come from props.
 * This prevents duplicate hook instances when used within ExportStudioContext.
 */
export function SectionAudioExportList({
  sections,
  isChecking,
  isLoading,
  error,
  exportAudio,
  getJobStatus,
  summary,
  clearError,
}: SectionAudioExportListProps) {
  const { t } = useTranslation();

  // Handle generate audio for a section
  const handleGenerateAudio = useCallback(
    async (sectionId: string) => {
      try {
        await exportAudio(sectionId);
      } catch (err) {
        // Error is handled by parent
        logger.error('Export error', { context: 'SectionAudioExportList', error: String(err) });
      }
    },
    [exportAudio]
  );

  // Loading state
  if (isChecking) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-2 text-text-secondary">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-sm">{t('audio.checkingStatus', 'Checking audio status...')}</span>
        </div>
      </div>
    );
  }

  // No sections
  if (sections.length === 0) {
    return (
      <div className="p-4">
        <div className="flex flex-col items-center justify-center py-8 text-text-muted">
          <Volume2 className="w-12 h-12 mb-3 opacity-50" />
          <p className="text-sm">{t('audio.noSections', 'No sections to export')}</p>
          <p className="text-xs mt-1">
            {t('audio.createSections', 'Create sections in the Section Creator to export audio')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      {/* Header */}
      <div>
        <h4 className="text-sm font-semibold text-text-primary mb-1">
          {t('audio.sectionAudio', 'Section Audio')}
        </h4>
        <p className="text-xs text-text-secondary">
          {t(
            'audio.description',
            'Generate audio for each section using AI text-to-speech. Click the speaker icon to generate, or play to listen.'
          )}
        </p>
      </div>

      {/* Summary Row */}
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="px-2 py-1 rounded-full bg-surface/80 text-text-secondary">
          {summary.totalSections} {t('audio.sections', 'sections')}
        </span>
        {summary.sectionsWithAudio > 0 && (
          <span className="px-2 py-1 rounded-full bg-green-500/20 text-green-600 dark:text-green-400">
            {summary.sectionsWithAudio} {t('audio.withAudio', 'with audio')}
          </span>
        )}
        {summary.sectionsNeedingUpdate > 0 && (
          <span className="px-2 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400">
            {summary.sectionsNeedingUpdate} {t('audio.needUpdate', 'need update')}
          </span>
        )}
        {summary.sectionsProcessing > 0 && (
          <span className="px-2 py-1 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400">
            {summary.sectionsProcessing} {t('audio.processing', 'processing')}
          </span>
        )}
      </div>

      {/* Error display */}
      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <button
              onClick={clearError}
              className="text-xs text-red-500 hover:text-red-600 underline mt-1"
            >
              {t('common.dismiss', 'Dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* Section list */}
      <div className="space-y-2">
        {sections.map((section) => (
          <SectionAudioRow
            key={section.sectionId}
            section={section}
            jobStatus={getJobStatus(section.sectionId)}
            onGenerateAudio={handleGenerateAudio}
            isLoading={isLoading}
          />
        ))}
      </div>
    </div>
  );
}
