'use client';

/**
 * DownloadButton — 4-state button for making a book available offline.
 *
 * States:
 *   idle        : cloud-down icon — click starts download
 *   downloading : spinner + "X/N" — click X cancels
 *   done        : green check     — click opens remove-confirm dialog
 *   failed      : warning         — click retries
 *
 * On iOS (where offline download is unsupported), renders nothing.
 */

import React, { useState } from 'react';
import { Download, Loader2, Check, AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDownloadAction } from '@/lib/hooks/pwa/useDownloadAction';
import { useInstallPrompt } from '@/lib/hooks/pwa/useInstallPrompt';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import type { DownloadSection } from '@/lib/storage/offlineDownload.service';

export interface DownloadButtonProps {
  bookId: string;
  /** Latest book title — passed via buildInput at click-time. */
  title: string;
  /** Producer function: returns sections at click-time (lazy capture). */
  getSections: () => DownloadSection[];
  className?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function DownloadButton({ bookId, title, getSections, className }: DownloadButtonProps) {
  const t = usePwaT();
  const { platform } = useInstallPrompt();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { state, progress, bytesDownloaded, errorMessage, start, cancel, remove } = useDownloadAction({
    bookId,
    buildInput: () => ({ bookId, title, sections: getSections() }),
  });

  // iOS Safari does not support reliable persistent storage for our use case
  // (aggressive eviction after 7 days idle). Hide the button entirely.
  if (platform === 'ios-safari' || platform === 'other') return null;

  const handlePrimaryClick = async () => {
    if (state === 'idle' || state === 'failed') {
      await start();
    } else if (state === 'done') {
      setConfirmOpen(true);
    }
  };

  const confirmRemove = async () => {
    await remove();
    setConfirmOpen(false);
  };

  const renderIcon = () => {
    if (state === 'downloading') return <Loader2 className="w-4 h-4 animate-spin" />;
    if (state === 'done') return <Check className="w-4 h-4" />;
    if (state === 'failed') return <AlertTriangle className="w-4 h-4" />;
    return <Download className="w-4 h-4" />;
  };

  const renderLabel = () => {
    if (state === 'downloading') {
      return t('pwa.download.downloading', {
        current: progress.current,
        total: progress.total,
      });
    }
    if (state === 'done') return t('pwa.download.done');
    if (state === 'failed') return t('pwa.download.failed');
    return t('pwa.download.idle');
  };

  return (
    <>
      <div className={cn('inline-flex items-center gap-1.5', className)}>
        <button
          type="button"
          onClick={handlePrimaryClick}
          aria-label={renderLabel()}
          title={state === 'failed' && errorMessage ? `${renderLabel()} — ${errorMessage}` : renderLabel()}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest transition-all',
            state === 'done'
              ? 'bg-mint-500/15 text-mint-600 dark:text-mint-400 hover:bg-mint-500/25'
              : state === 'failed'
                ? 'bg-red-500/15 text-red-600 dark:text-red-400 hover:bg-red-500/25'
                : state === 'downloading'
                  ? 'bg-violet-500/15 text-violet-500'
                  : 'bg-violet-500/10 text-violet-500 hover:bg-violet-500/20',
          )}
        >
          {renderIcon()}
          <span className="hidden sm:inline">{renderLabel()}</span>
        </button>
        {state === 'downloading' && (
          <button
            type="button"
            onClick={cancel}
            aria-label={t('pwa.download.removeConfirm.cancel')}
            className="inline-flex items-center justify-center w-7 h-7 rounded-full text-text-muted hover:text-text-primary hover:bg-highlight-hover transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Remove-confirm dialog */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="relative w-full max-w-sm bg-panel border border-border rounded-2xl shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-serif italic text-lg text-text-primary mb-2">
              {t('pwa.download.removeConfirm.title')}
            </h2>
            <p className="text-sm text-text-secondary mb-5">
              {t('pwa.download.removeConfirm.description', { size: formatBytes(bytesDownloaded) })}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-highlight text-text-primary text-sm font-semibold hover:bg-highlight-hover transition-colors"
              >
                {t('pwa.download.removeConfirm.cancel')}
              </button>
              <button
                type="button"
                onClick={confirmRemove}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors"
              >
                {t('pwa.download.removeConfirm.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
