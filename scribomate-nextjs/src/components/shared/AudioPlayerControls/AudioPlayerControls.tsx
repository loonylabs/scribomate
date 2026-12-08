/**
 * AudioPlayerControls Component
 *
 * Reusable play/pause and download controls for audio files.
 * Used by SectionAudioRow and FullBookAudioRow.
 *
 * @since Audio Export Feature v1.1
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Pause, Download, RefreshCw, Loader2 } from 'lucide-react';
import { IconButton } from '@/components/design-system';
import { RichTooltip } from '@/components/shared/RichTooltip';

/**
 * Component props
 */
export interface AudioPlayerControlsProps {
  /** Whether audio is currently playing */
  isPlaying: boolean;
  /** Toggle play/pause callback */
  onTogglePlay: () => void;
  /** Download URL */
  downloadUrl: string;
  /** Filename for download (without extension) */
  downloadFilename: string;
  /** Whether regeneration is available */
  canRegenerate?: boolean;
  /** Regenerate callback */
  onRegenerate?: () => void;
  /** Regenerate tooltip text */
  regenerateTooltip?: string;
  /** Whether component is in loading state */
  isLoading?: boolean;
}

/**
 * AudioPlayerControls Component
 */
export function AudioPlayerControls({
  isPlaying,
  onTogglePlay,
  downloadUrl,
  downloadFilename,
  canRegenerate = false,
  onRegenerate,
  regenerateTooltip,
  isLoading = false,
}: AudioPlayerControlsProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-1">
      {/* Play/Pause button */}
      <IconButton
        variant="primary"
        styleMode="tinted"
        size="lg"
        rounded="lg"
        isActive={isPlaying}
        onClick={onTogglePlay}
        tooltip={isPlaying ? t('audio.pause', 'Pause') : t('audio.play', 'Play')}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      </IconButton>

      {/* Download button - using <a> tag with IconButton styling */}
      <RichTooltip content={t('audio.download', 'Download')} size="compact">
        <a
          href={downloadUrl}
          download={`${downloadFilename}.mp3`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-info/20 text-info hover:bg-info/30 transition-all duration-200"
        >
          <Download className="w-4 h-4" />
        </a>
      </RichTooltip>

      {/* Regenerate button (optional) */}
      {canRegenerate && onRegenerate && (
        <IconButton
          variant="warning"
          styleMode="tinted"
          size="lg"
          rounded="lg"
          onClick={onRegenerate}
          disabled={isLoading}
          tooltip={regenerateTooltip || t('audio.regenerate', 'Regenerate')}
        >
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </IconButton>
      )}
    </div>
  );
}
