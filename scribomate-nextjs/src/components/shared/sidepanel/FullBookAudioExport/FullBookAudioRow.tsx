/**
 * FullBookAudioRow Component
 *
 * Displays an existing full-book audio export with a direct download link.
 *
 * **UX change (re02 / egress refactor):** No in-browser player for full-book
 * audio (files are 20-100+ MB; blob-preloading them is hostile on mobile).
 * Users get a clear download button pointing at Google Drive directly — no
 * Railway bytes involved.
 *
 * @since Audio Export Feature v1.1 (player removed in re02)
 */

'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { BookAudio, CheckCircle, Download, RefreshCw } from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import type { BookAudioExportJob } from '@/lib/hooks/useExportBookAudio';

/**
 * Format file size for display
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Format duration for display (ms to MM:SS)
 */
function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export interface FullBookAudioRowProps {
  /** The completed export job. `fileUrl` holds the direct Google-Drive
   *  download URL (post-re02 — populated from `buildDownloadUrl(job)`). */
  job: BookAudioExportJob;
  /** Book title for display and download filename. */
  bookTitle: string;
  /** Callback to regenerate the audio. */
  onRegenerate?: () => void;
  /** Whether regeneration is in progress. */
  isRegenerating?: boolean;
}

export function FullBookAudioRow({
  job,
  bookTitle,
  onRegenerate,
  isRegenerating = false,
}: FullBookAudioRowProps) {
  const { t } = useTranslation();
  const downloadUrl = job.fileUrl || null;

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-surface/50 hover:bg-surface/80 transition-colors">
      {/* Title and status */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate flex items-center gap-2">
          <BookAudio className="w-4 h-4 flex-shrink-0 text-primary" />
          {t('audio.fullBookAudio', 'Full Book Audio')}
        </p>
        <div className="flex items-center gap-2 mt-0.5">
          <div className="flex items-center gap-1.5 text-success">
            <CheckCircle className="w-4 h-4" />
            <span className="text-xs">
              {job.fileSizeBytes ? formatFileSize(job.fileSizeBytes) : t('audio.ready', 'Ready')}
              {job.audioDurationMs && ` · ${formatDuration(job.audioDurationMs)}`}
            </span>
          </div>
        </div>
      </div>

      {/* Download + Regenerate */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {onRegenerate && (
          <IconButton
            onClick={onRegenerate}
            size="sm"
            styleMode="outline"
            disabled={isRegenerating}
            tooltip={t('audio.regenerateFullBook', 'Regenerate Full Book Audio')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </IconButton>
        )}
        {downloadUrl ? (
          <a
            href={downloadUrl}
            download={`${bookTitle || 'full-book-audio'}.mp3`}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-accent-mint/10 hover:bg-accent-mint/20 border border-accent-mint/20 text-accent-mint text-xs font-medium transition-colors"
          >
            <Download className="w-3 h-3" />
            {t('common.download', 'Download')}
          </a>
        ) : null}
      </div>
    </div>
  );
}
