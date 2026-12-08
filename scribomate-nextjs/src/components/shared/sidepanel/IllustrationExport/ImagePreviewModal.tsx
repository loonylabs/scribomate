/**
 * ImagePreviewModal - Full-size image preview modal
 *
 * Shows the generated image in full size with download and regenerate options.
 * Uses portal for proper z-index stacking.
 *
 * @see Story TTI03: Protagonist Flow
 */

'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { logger } from '@/lib/logging';
import { useTranslation } from 'react-i18next';
import { X, Download, RefreshCw, Loader2, Info } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface ImagePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  title: string;
  onRegenerate?: () => void;
  isRegenerating?: boolean;
  /** Optional prompt used for generation (shown in expandable section) */
  prompt?: string;
  /** Optional callback to open the metadata modal for this item */
  onInfoClick?: () => void;
  /** Optional tooltip content for the info button (same as gallery card) */
  tooltipContent?: React.ReactNode;
}

export function ImagePreviewModal({
  isOpen,
  onClose,
  imageUrl,
  title,
  onRegenerate,
  isRegenerating,
  prompt,
  onInfoClick,
  tooltipContent,
}: ImagePreviewModalProps) {
  const { t } = useTranslation();

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      // Prevent body scroll
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  // Handle download
  const handleDownload = async () => {
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.replace(/\s+/g, '-').toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      logger.error('Download failed', { context: 'ImagePreviewModal', error: String(error) });
    }
  };

  if (!isOpen) return null;

  // SSR safety check
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-preview-title"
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
            <h2 id="image-preview-title" className="text-lg font-semibold text-text-primary">
              {title}
            </h2>
            {onInfoClick && (
              <RichTooltip content={tooltipContent ?? t('common.showMetadata', 'Show metadata')} size={tooltipContent ? 'default' : 'compact'}>
                <button
                  onClick={() => { onClose(); onInfoClick(); }}
                  className="w-6 h-6 flex items-center justify-center rounded-full border border-border
                             bg-panel hover:bg-highlight-hover transition-colors shadow-sm"
                  aria-label={t('common.showMetadata', 'Show metadata')}
                >
                  <Info className="w-3 h-3 text-text-secondary" />
                </button>
              </RichTooltip>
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

        {/* Image - using GDriveImage for proxy support and re-auth signaling */}
        <div className="flex justify-center p-4 bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <GDriveImage
            src={imageUrl}
            alt={title}
            className="max-w-full max-h-[60vh] rounded-lg object-contain"
          />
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

export default ImagePreviewModal;
