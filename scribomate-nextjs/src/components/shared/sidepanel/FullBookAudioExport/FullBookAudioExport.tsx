/**
 * FullBookAudioExport Component
 *
 * Button and status display for merging all section audios into a single full-book MP3.
 * Shows existing audio with playback controls if available, otherwise shows generate button.
 * Only available when all sections have generated audio.
 *
 * @since Full Book Audio Feature v1.0
 * @updated v1.1 - Added FullBookAudioRow for existing exports
 */

'use client';

import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { BookAudio, Loader2, AlertCircle, CheckCircle, Info } from 'lucide-react';
import { Button } from '@/components/design-system';
import {
  useExportBookAudio,
  BOOK_AUDIO_DEFAULTS,
  type BookAudioExportJob,
} from '@/lib/hooks/useExportBookAudio';
import { useToast } from '@/lib/hooks/useToast';
import { useScribomateBookStorage } from '@/lib/contexts';
import { FullBookAudioRow } from './FullBookAudioRow';
import { logger } from '@/lib/logging';

/**
 * Component props
 */
export interface FullBookAudioExportProps {
  bookId: string;
}

/**
 * FullBookAudioExport Component
 */
export function FullBookAudioExport({ bookId }: FullBookAudioExportProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const { data: bookData } = useScribomateBookStorage();

  // Get book language (default to 'de' if not set)
  const bookLanguage = (bookData?.book?.language as 'de' | 'en') || 'de';

  // Handle job completion
  const handleJobComplete = useCallback(
    (job: BookAudioExportJob) => {
      if (job.status === 'COMPLETED') {
        if (job.creditsDeducted !== undefined && job.creditsDeducted > 0) {
          toast.successWithQuota(t('audio.fullBookComplete', 'Full book audio ready!'), {
            creditsUsed: job.creditsDeducted,
            costInDollars: job.costDollars,
          });
        } else {
          toast.success(t('audio.fullBookComplete', 'Full book audio ready!'));
        }
      } else if (job.status === 'ERROR') {
        toast.error(job.errorMessage || t('audio.fullBookFailed', 'Full book audio export failed'));
      }
    },
    [t, toast]
  );

  const {
    exportBookAudio,
    jobStatus,
    isLoading,
    error,
    clearError,
    availability,
    isCheckingAvailability,
    existingExport,
    isLoadingHistory,
    reloadHistory,
    bookAudioConfig,
  } = useExportBookAudio(bookId, {
    onJobComplete: handleJobComplete,
    language: bookLanguage,
  });

  // This sidepanel widget has no picker UI of its own — it always uses the
  // per-book persisted picks, falling back to shared defaults on first run.
  // The full picker lives in `BookAudioDetail` (Export Studio detail view).
  const exportArgs = {
    voice: bookAudioConfig?.voice ?? BOOK_AUDIO_DEFAULTS.voice,
    headerMode: bookAudioConfig?.headerMode ?? BOOK_AUDIO_DEFAULTS.headerMode,
  };

  const handleExport = async () => {
    try {
      await exportBookAudio(exportArgs);
    } catch (err) {
      // Error is handled in hook
      logger.error('Export error', { context: 'FullBookAudioExport', error: String(err) });
    }
  };

  // Handle regeneration (export and reload history when done)
  const handleRegenerate = async () => {
    try {
      await exportBookAudio(exportArgs);
      // History will be reloaded when job completes via onJobComplete
    } catch (err) {
      logger.error('Regenerate error', { context: 'FullBookAudioExport', error: String(err) });
    }
  };

  // Determine state
  const isProcessing = jobStatus?.status === 'PENDING' || jobStatus?.status === 'PROCESSING';
  const isAvailable = availability?.available === true;
  const isDisabled = !isAvailable || isProcessing || isLoading;
  const hasExistingAudio = existingExport !== null && existingExport.job.fileUrl;

  // Loading state while checking availability or history
  if (isCheckingAvailability || isLoadingHistory) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-2 text-text-secondary">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-sm">{t('audio.checkingAvailability', 'Checking availability...')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      {/* Header */}
      <div>
        <h4 className="text-sm font-semibold text-text-primary mb-1 flex items-center gap-2">
          <BookAudio className="w-4 h-4" />
          {t('audio.fullBookAudio', 'Full Book Audio')}
        </h4>
        <p className="text-xs text-text-secondary">
          {t(
            'audio.fullBookDescription',
            'Merge all section audios into a single MP3 file with spoken chapter headers.'
          )}
        </p>
      </div>

      {/* Existing audio row - shows when audio exists and no job is processing */}
      {hasExistingAudio && !isProcessing && (
        <FullBookAudioRow
          job={existingExport.job}
          bookTitle={existingExport.bookTitle}
          onRegenerate={isAvailable ? handleRegenerate : undefined}
          isRegenerating={isLoading}
        />
      )}

      {/* Availability info - only show when no existing audio or processing */}
      {!hasExistingAudio && availability && (
        <div className="flex flex-wrap gap-2 text-xs">
          {isAvailable ? (
            <span className="px-2 py-1 rounded-full bg-green-500/20 text-green-600 dark:text-green-400 flex items-center gap-1">
              <CheckCircle className="w-3 h-3" />
              {t('audio.allSectionsReady', 'All {{count}} sections ready', { count: availability.totalSections })}
            </span>
          ) : (
            <span className="px-2 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center gap-1">
              <Info className="w-3 h-3" />
              {t('audio.sectionsRemaining', '{{done}}/{{total}} sections have audio', {
                done: availability.sectionsWithAudio,
                total: availability.totalSections,
              })}
            </span>
          )}
        </div>
      )}

      {/* Missing sections hint */}
      {availability && !isAvailable && availability.missingSections.length > 0 && (
        <div className="text-xs text-text-muted bg-surface/50 rounded-lg p-2">
          <span className="font-medium">{t('audio.missingSections', 'Missing audio for:')}</span>{' '}
          {availability.missingSections.slice(0, 3).join(', ')}
          {availability.missingSections.length > 3 && ` +${availability.missingSections.length - 3} more`}
        </div>
      )}

      {/* Error display */}
      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <button onClick={clearError} className="text-xs text-red-500 hover:text-red-600 underline mt-1">
              {t('common.dismiss', 'Dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* Processing status */}
      {isProcessing && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
          <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
          <div className="flex-1">
            <p className="text-sm text-blue-600 dark:text-blue-400">
              {jobStatus?.status === 'PENDING'
                ? t('audio.fullBookQueued', 'Queued for processing...')
                : t('audio.fullBookGenerating', 'Generating full book audio...')}
            </p>
            <p className="text-xs text-blue-500/80 mt-0.5">
              {t('audio.thisCanTakeAWhile', 'This may take a few minutes depending on book length.')}
            </p>
          </div>
        </div>
      )}

      {/* Generate button - only show when no existing audio and not processing */}
      {!hasExistingAudio && !isProcessing && (
        <Button
          variant={isAvailable ? 'cta' : 'secondary'}
          size="sm"
          onClick={handleExport}
          disabled={isDisabled}
          className="w-full flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t('audio.starting', 'Starting...')}
            </>
          ) : (
            <>
              <BookAudio className="w-4 h-4" />
              {isAvailable
                ? t('audio.generateFullBook', 'Generate Full Book Audio')
                : t('audio.generateAllFirst', 'Generate all section audios first')}
            </>
          )}
        </Button>
      )}

      {/* Cost info */}
      <p className="text-xs text-text-muted italic">
        {t(
          'audio.fullBookCostNote',
          'Cost: 1,000 credits + TTS cost for chapter headers. Book title and section numbers are spoken by a narrator voice.'
        )}
      </p>
    </div>
  );
}
