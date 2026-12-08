/**
 * VideoPreviewModal - Full-size video preview modal
 *
 * Shows the generated video in an inline player with download and regenerate options.
 * Uses portal for proper z-index stacking.
 *
 * @since TTV Gallery Feature
 */

'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { logger } from '@/lib/logging';
import { useTranslation } from 'react-i18next';
import { X, Download, RefreshCw, Loader2 } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { GDriveVideo } from '@/components/shared/GDriveVideo';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { extractFileIdFromProxyUrl } from '@/lib/storage/gdriveClient';

interface VideoPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoUrl: string;
  title: string;
  onRegenerate?: () => void;
  isRegenerating?: boolean;
  /** Optional prompt used for generation (shown in expandable section) */
  prompt?: string;
  /** Video duration in seconds */
  durationSeconds?: number;
}

export function VideoPreviewModal({
  isOpen,
  onClose,
  videoUrl,
  title,
  onRegenerate,
  isRegenerating,
  prompt,
  durationSeconds,
}: VideoPreviewModalProps) {
  const { t } = useTranslation();
  // Transitional: caller still passes a proxy-URL string. Wrap in MediaRef
  // so the `<GDriveVideo>` component can resolve it via the shared blob
  // cache and render `<video>` only once the blob is ready.
  const videoMediaRef = mediaRefFromProxyUrl(videoUrl, 'moment-video');

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  // Handle download — bypass Railway proxy via direct GDrive download URL
  const handleDownload = () => {
    const fileId = extractFileIdFromProxyUrl(videoUrl);
    const href = fileId
      ? `https://drive.google.com/uc?id=${fileId}&export=download`
      : videoUrl;
    const a = document.createElement('a');
    a.href = href;
    a.download = `${title.replace(/\s+/g, '-').toLowerCase()}.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-preview-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[9999]
                 animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Modal Container */}
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-2xl w-full mx-4 overflow-hidden
                   animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <h2 id="video-preview-title" className="text-lg font-semibold text-text-primary">
              {title}
            </h2>
            {durationSeconds && (
              <span className="text-xs text-text-muted bg-surface px-2 py-0.5 rounded">
                {durationSeconds}s
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-highlight transition-colors"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5 text-text-secondary" />
          </button>
        </div>

        {/* Video Player */}
        <div className="flex justify-center p-4 bg-surface">
          <GDriveVideo
            mediaRef={videoMediaRef}
            controls
            autoPlay
            className="max-w-full max-h-[60vh] rounded-lg"
          />
          {/* Note: when blob is not yet ready, GDriveVideo renders a
              skeleton placeholder instead of <video>. Browsers that do not
              support video playback are a non-issue post-blob-migration. */}
        </div>

        {/* Prompt section (if available) */}
        {prompt && (
          <div className="px-4 pb-2">
            <details className="group">
              <summary className="cursor-pointer text-sm text-text-secondary hover:text-text-primary transition-colors">
                {t('illustration.showPrompt', 'Show prompt')}
              </summary>
              <div className="mt-2 p-3 rounded-lg bg-surface text-sm text-text-secondary font-mono whitespace-pre-wrap">
                {prompt}
              </div>
            </details>
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2 p-4 border-t border-border">
          {onRegenerate && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onRegenerate}
              disabled={isRegenerating}
            >
              {isRegenerating ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              {t('illustration.regenerate', 'Regenerate')}
            </Button>
          )}

          <Button variant="primary" size="sm" onClick={handleDownload}>
            <Download className="w-4 h-4 mr-2" />
            {t('illustration.download', 'Download')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default VideoPreviewModal;
