/**
 * SectionAudioRow Component
 *
 * Displays a single section with its audio export status.
 * Shows: section name, status indicator, and action button (generate/play).
 *
 * @since Audio Export Feature v1.0
 * @updated v1.1 - Uses shared useAudioPlayer hook and AudioPlayerControls
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, RefreshCw, Loader2, AlertCircle, CheckCircle, Clock } from 'lucide-react';
import type { SectionAudioStatus, AudioExportJob } from '@/lib/hooks/useExportSectionAudio';
import { IconButton } from '@/components/design-system';
import { ExpirationBadge } from '@/components/shared/ExpirationBadge';
import { AudioPlayerControls } from '@/components/shared/AudioPlayerControls';
import { useAudioPlayer } from '@/lib/hooks/useAudioPlayer';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';

/**
 * Component props
 */
export interface SectionAudioRowProps {
  section: SectionAudioStatus;
  jobStatus: AudioExportJob | null;
  onGenerateAudio: (sectionId: string) => void;
  isLoading?: boolean;
}

/**
 * Format file size for display
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * SectionAudioRow Component
 */
export function SectionAudioRow({
  section,
  jobStatus,
  onGenerateAudio,
  isLoading = false,
}: SectionAudioRowProps) {
  const { t } = useTranslation();

  // Resolve MediaRef → blob URL via the shared cache (no Railway egress).
  // The blob URL, once ready, is fed to `useAudioPlayer` — note that we
  // intentionally pass `null` while the blob is loading: the `<AudioPlayerControls>`
  // below reads `isPlaying` / `togglePlay` but won't attempt playback until
  // a real URL is available.
  const { blobUrl: audioBlobUrl } = useGDriveMedia(section.mediaRef);
  const { isPlaying, audioError, togglePlay } = useAudioPlayer(audioBlobUrl);

  // Get current TTS selection for voice comparison and cost estimation
  const { selectedVoice, ttsModels, getVoicesForModel, estimateCredits } = useTTSSelection();

  // Determine current status
  const isProcessing =
    jobStatus?.status === 'PENDING' || jobStatus?.status === 'PROCESSING' || section.activeJob !== null;

  const hasError = jobStatus?.status === 'ERROR';
  const hasAudio = section.hasAudio && section.downloadUrl;

  // Check if voice changed (selected voice differs from the one used for export)
  const exportedVoice = section.lastExport?.ttsVoice;
  const voiceChanged = hasAudio && exportedVoice && exportedVoice !== selectedVoice;

  // Needs update if content changed OR voice changed
  const contentChanged = section.hasAudio && section.contentChanged;
  const needsUpdate = contentChanged || voiceChanged;

  const hasContent = section.hasContent;
  // Long content is now supported via chunking - no longer a blocker
  const isLongContent = section.characterCount > section.maxCharacters;

  // Get voice name for display (from any loaded model's voices)
  const getVoiceName = (voiceId: string | null | undefined): string | null => {
    if (!voiceId) return null;
    for (const model of ttsModels) {
      const voices = getVoicesForModel(model.modelName);
      const voice = voices.find((v) => v.id === voiceId);
      if (voice) return voice.name;
    }
    // Fallback: extract readable part from voice ID (e.g., "de-DE-Neural2-G" -> "Neural2-G")
    const parts = voiceId.split('-');
    return parts.length >= 3 ? parts.slice(2).join('-') : voiceId;
  };

  const exportedVoiceName = getVoiceName(exportedVoice);

  // Handle generate/regenerate
  const handleGenerate = () => {
    onGenerateAudio(section.sectionId);
  };

  // Get regenerate tooltip based on what changed
  const getRegenerateTooltip = () => {
    if (contentChanged && voiceChanged) {
      return t('audio.regenerateTextAndVoice', 'Text and voice changed');
    }
    if (voiceChanged) {
      return t('audio.regenerateVoice', 'Different voice selected');
    }
    return t('audio.regenerateText', 'Text changed');
  };

  // Render status indicator
  const renderStatusIndicator = () => {
    if (isProcessing) {
      return (
        <div className="flex items-center gap-1.5 text-warning">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-xs">
            {jobStatus?.status === 'PENDING' ? t('audio.pending', 'Queued') : t('audio.processing', 'Generating...')}
          </span>
        </div>
      );
    }

    if (hasError) {
      return (
        <div className="flex items-center gap-1.5 text-danger">
          <AlertCircle className="w-4 h-4" />
          <span className="text-xs">{t('audio.error', 'Error')}</span>
        </div>
      );
    }

    if (hasAudio) {
      // Show "Outdated" badge ONLY for content changes (not voice changes)
      // Voice changes only enable regenerate button but don't show outdated badge
      if (contentChanged) {
        return (
          <div className="flex items-center gap-1.5 text-warning">
            <RefreshCw className="w-4 h-4" />
            <span className="text-xs">
              {t('audio.outdated', 'Outdated')} · {section.characterCount.toLocaleString()} {t('audio.chars', 'chars')}
            </span>
            {exportedVoiceName && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-600 dark:text-violet-400 font-medium">
                {exportedVoiceName}
              </span>
            )}
          </div>
        );
      }

      return (
        <div className="flex items-center gap-1.5 text-success">
          <CheckCircle className="w-4 h-4" />
          <span className="text-xs">
            {section.lastExport?.fileSizeBytes
              ? formatFileSize(section.lastExport.fileSizeBytes)
              : t('audio.ready', 'Ready')}
          </span>
          {exportedVoiceName && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-600 dark:text-violet-400 font-medium">
              {exportedVoiceName}
            </span>
          )}
        </div>
      );
    }

    // No content available
    if (!hasContent) {
      return (
        <div className="flex items-center gap-1.5 text-text-muted">
          <AlertCircle className="w-4 h-4" />
          <span className="text-xs">{t('audio.noContent', 'No content')}</span>
        </div>
      );
    }

    // Long content - show info (chunking will handle it)
    if (isLongContent) {
      return (
        <div className="flex items-center gap-1.5 text-info">
          <Clock className="w-4 h-4" />
          <span className="text-xs">
            {section.characterCount.toLocaleString()} {t('audio.chars', 'chars')}
          </span>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-1.5 text-text-muted">
        <Clock className="w-4 h-4" />
        <span className="text-xs">
          {section.characterCount.toLocaleString()} {t('audio.chars', 'chars')}
        </span>
      </div>
    );
  };

  // Render action button
  const renderActionButton = () => {
    // Has audio: use shared AudioPlayerControls (spinner in regenerate button via isLoading)
    if (hasAudio) {
      return (
        <AudioPlayerControls
          isPlaying={isPlaying}
          onTogglePlay={togglePlay}
          downloadUrl={section.downloadUrl!}
          downloadFilename={section.sectionName}
          canRegenerate={!!needsUpdate || isProcessing}
          onRegenerate={handleGenerate}
          regenerateTooltip={getRegenerateTooltip()}
          isLoading={isProcessing}
        />
      );
    }

    // Processing (first generation, no audio yet): show spinner
    if (isProcessing) {
      return (
        <IconButton variant="warning" styleMode="tinted" size="lg" rounded="lg" disabled>
          <Loader2 className="w-4 h-4 animate-spin" />
        </IconButton>
      );
    }

    // Error: show retry button
    if (hasError) {
      return (
        <IconButton
          variant="danger"
          styleMode="tinted"
          size="lg"
          rounded="lg"
          onClick={handleGenerate}
          disabled={isLoading}
          tooltip={t('audio.retry', 'Retry')}
        >
          <RefreshCw className="w-4 h-4" />
        </IconButton>
      );
    }

    // No content: show disabled button with tooltip
    if (!hasContent) {
      return (
        <IconButton
          variant="muted"
          styleMode="tinted"
          size="lg"
          rounded="lg"
          disabled
          tooltip={t('audio.noContentTooltip', 'Create a draft first to generate audio')}
        >
          <Volume2 className="w-4 h-4" />
        </IconButton>
      );
    }

    // No audio: show generate button (long content is handled by chunking)
    const estimatedCost = estimateCredits(section.characterCount);
    const generateTitle = estimatedCost
      ? `${t('audio.generate', 'Generate Audio')}: ~${estimatedCost.toLocaleString()}`
      : t('audio.generate', 'Generate Audio');

    return (
      <IconButton
        variant="primary"
        styleMode="tinted"
        size="lg"
        rounded="lg"
        onClick={handleGenerate}
        disabled={isLoading}
        tooltip={generateTitle}
      >
        <Volume2 className="w-4 h-4" />
      </IconButton>
    );
  };

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-surface/50 hover:bg-surface/80 transition-colors">
      {/* Section name and status */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate">{section.sectionName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          {renderStatusIndicator()}
          {/* Expiration badge for sections with audio */}
          {section.hasAudio && section.lastExport?.expiresAt && (
            <ExpirationBadge expiresAt={section.lastExport.expiresAt} compact />
          )}
        </div>
        {audioError && <p className="text-xs text-danger mt-0.5">{audioError}</p>}
      </div>

      {/* Action button */}
      {renderActionButton()}
    </div>
  );
}
