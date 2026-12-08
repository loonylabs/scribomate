/**
 * AutoInitOverlay — Reveal-Pattern Loading State for Advanced Mode
 *
 * Shown when the user flips simpleMode → false and the Visual-extract
 * pipeline is running for the first time. Strict policy: while the
 * pipeline runs, ALL Advanced-mode cards are hidden behind this overlay.
 * Once the extraction is done, the overlay disappears and the full nav
 * is revealed in one go.
 *
 * Resume-aware: useIllustrationExport reconstructs the running-job state
 * on mount, so a page reload during init brings the overlay back and
 * Realtime takes over.
 *
 * @since Schema-Split (2026-05-05)
 */

'use client';

import React from 'react';
import { Loader2, AlertTriangle, RefreshCw, CheckCircle2, Circle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface AutoInitOverlayProps {
  /** True while the auto-init is in flight. */
  isLoading: boolean;
  /** Error string when the init failed; falsy = no error. */
  error?: string | null;
  /** Re-try the auto-init. */
  onRetry?: () => void;
  /**
   * Active pipeline phase for the two-step character-extraction. When
   * provided, the overlay renders explicit per-phase progress (Visual →
   * Persona) instead of a single anonymous spinner.
   */
  phase?: 'idle' | 'visual' | 'persona';
}

export function AutoInitOverlay({ isLoading, error, onRetry, phase }: AutoInitOverlayProps) {
  const { t } = useTranslation();
  const showError = !isLoading && !!error;
  const showPhases = isLoading && (phase === 'visual' || phase === 'persona');

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 h-full w-full items-center justify-center bg-background"
    >
      <div className="flex flex-col items-center max-w-md px-6 text-center">
        {showError ? (
          <>
            <AlertTriangle className="w-12 h-12 text-amber-500 mb-6" />
            <h2 className="text-base font-semibold text-text-primary mb-2">
              {t(
                'exportStudio.autoInit.errorTitle',
                'Vorbereitung fehlgeschlagen',
              )}
            </h2>
            <p className="text-sm text-text-muted mb-6">
              {error}
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-600 text-white text-sm font-medium transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                {t('common.retry', 'Erneut versuchen')}
              </button>
            )}
          </>
        ) : showPhases ? (
          <>
            <p className="text-text-muted font-light tracking-widest uppercase text-xs mb-6">
              {t(
                'exportStudio.autoInit.preparing',
                'Advanced Mode wird vorbereitet…',
              )}
            </p>
            <div className="flex flex-col gap-3 items-start text-left">
              <div className="flex items-center gap-3">
                {phase === 'visual' ? (
                  <Loader2 className="w-5 h-5 animate-spin text-violet-500" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-green-500" />
                )}
                <span className="text-sm text-text-primary">
                  {t(
                    'exportStudio.autoInit.phaseVisual',
                    'Phase 1: Visuelle Beschreibungen extrahieren',
                  )}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {phase === 'persona' ? (
                  <Loader2 className="w-5 h-5 animate-spin text-violet-500" />
                ) : (
                  <Circle className="w-5 h-5 text-text-muted/40" />
                )}
                <span className={`text-sm ${phase === 'persona' ? 'text-text-primary' : 'text-text-muted'}`}>
                  {t(
                    'exportStudio.autoInit.phasePersona',
                    'Phase 2: Persönlichkeiten verfeinern',
                  )}
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
            <p className="text-text-muted font-light tracking-widest uppercase text-xs">
              {t(
                'exportStudio.autoInit.preparing',
                'Advanced Mode wird vorbereitet…',
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
