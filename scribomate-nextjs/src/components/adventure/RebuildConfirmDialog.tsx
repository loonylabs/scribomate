'use client';

/**
 * RebuildConfirmDialog — confirms destructive rebuild of an adventure.
 *
 * Shift+Click on the "Play" button or click on the secondary "Neu
 * erstellen" button triggers this. The user is told that the play state
 * (current beat, gained items, knowledge, NPC statuses) will be lost; the
 * hook stays — only the skeleton is generated fresh.
 *
 * Implementation mirrors HintDialog: plain fixed-position modal, backdrop
 * close + Escape, no vaul/Radix dependency.
 */

import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';

interface RebuildConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Title of the current adventure (free LocaleString already resolved). */
  adventureTitle: string;
  /** Optional beat label / progress hint to surface in the warning body. */
  progressHint?: string;
  /** True while the rebuild request is in flight. */
  isPending?: boolean;
}

export function RebuildConfirmDialog({
  open,
  onClose,
  onConfirm,
  adventureTitle,
  progressHint,
  isPending,
}: RebuildConfirmDialogProps) {
  const { t } = useTranslation();

  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) onClose();
    },
    [onClose, isPending],
  );

  useEffect(() => {
    if (!open) return;
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [open, handleEscape]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!isPending) onClose();
      }}
      role="presentation"
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-panel shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rebuild-dialog-title"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <h2
              id="rebuild-dialog-title"
              className="text-base font-semibold text-text-primary"
            >
              {t('adventure.rebuild.confirmTitle', 'Adventure neu erstellen?')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded p-1 text-text-muted hover:bg-highlight-hover transition-colors disabled:opacity-50"
            aria-label={t('common.close', 'Schließen')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 py-5 space-y-3">
          <p className="text-sm text-text-primary leading-relaxed">
            {t('adventure.rebuild.confirmBody', {
              defaultValue:
                'Dein aktueller Spielstand in „{{title}}" geht verloren. Die Grundidee des Abenteuers bleibt — Schauplätze, Begegnungen und Aufgaben werden neu erstellt.',
              title: adventureTitle,
            })}
          </p>
          {progressHint && (
            <p className="text-xs text-text-muted leading-relaxed italic">
              {progressHint}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text-secondary hover:bg-highlight-hover transition-colors disabled:opacity-50"
          >
            {t('common.cancel', 'Abbrechen')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded bg-amber-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-600 transition-colors disabled:opacity-50"
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {t('adventure.rebuild.confirmCta', 'Neu erstellen')}
          </button>
        </div>
      </div>
    </div>
  );
}
