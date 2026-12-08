'use client';

/**
 * HintDialog — two-stage hint reveal triggered by the light-bulb button.
 *
 * Stage 1 (default): renders `hint.concrete` — the actionable next step.
 * Stage 2 (after "Lösung verraten", "reveal solution"): renders `hint.spoiler` — same step plus
 *   the underlying story reason / prerequisite chain.
 *
 * Implementation: plain fixed-position modal with backdrop. No vaul/Radix
 * dependency to keep the bundle small and avoid hydration-flicker; outside-
 * click + Escape close the dialog.
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Lightbulb } from 'lucide-react';
import type { HintStep, LocaleString } from '@/shared/types/adventure.types';
import type { HintStatus } from '@/lib/hooks/adventure/useAdventureHint';

interface HintDialogProps {
  open: boolean;
  onClose: () => void;
  hint: HintStep | null;
  /** Distinguishes won/lost/dead-end when hint is null. Defaults to 'next-step'. */
  status?: HintStatus;
  locale: 'de' | 'en';
}

function pickLocale(s: LocaleString | undefined, locale: 'de' | 'en'): string {
  if (!s) return '';
  return s[locale] ?? s.de ?? s.en ?? '';
}

export function HintDialog({ open, onClose, hint, status = 'next-step', locale }: HintDialogProps) {
  const { t } = useTranslation();
  // Track the (open, hint) pair we last initialised for so we can collapse
  // the spoiler back to its concrete form every time the dialog re-opens
  // with a different hint. Resetting via useEffect+setState triggered the
  // react-hooks/set-state-in-effect lint — this state-derivation pattern
  // (see https://react.dev/learn/you-might-not-need-an-effect) avoids it.
  const [revealKey, setRevealKey] = useState<string | null>(null);
  const [showSpoiler, setShowSpoiler] = useState(false);
  const currentKey = open && hint ? `${hint.beatId}|${hint.action.verb}|${hint.action.targetId}|${hint.action.secondaryTargetId ?? ''}` : null;
  if (currentKey !== revealKey) {
    setRevealKey(currentKey);
    if (showSpoiler) setShowSpoiler(false);
  }

  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  useEffect(() => {
    if (!open) return;
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [open, handleEscape]);

  if (!open) return null;

  const concreteText = hint ? pickLocale(hint.concrete, locale) : '';
  const spoilerText = hint ? pickLocale(hint.spoiler, locale) : '';
  const bodyText = showSpoiler && spoilerText ? spoilerText : concreteText;
  const hasSpoiler = !!spoilerText && spoilerText !== concreteText;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-panel shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hint-dialog-title"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-amber-500" />
            <h2
              id="hint-dialog-title"
              className="text-base font-semibold text-text-primary"
            >
              {t('adventure.hints.dialogTitle', 'Hinweis')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-text-muted hover:bg-highlight-hover transition-colors"
            aria-label={t('common.close', 'Schließen')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 py-5">
          {hint ? (
            <p className="text-sm text-text-primary leading-relaxed">{bodyText}</p>
          ) : status === 'dead-end' ? (
            <p className="text-sm text-amber-600 dark:text-amber-400 leading-relaxed">
              {t(
                'adventure.hints.deadEnd',
                'Hier kommt das Abenteuer nicht weiter — es scheint eine Verbindung zu fehlen, der du folgen könntest. Erstelle es über den Knopf „Adventure neu erstellen" neu.',
              )}
            </p>
          ) : status === 'won' ? (
            <p className="text-sm text-text-muted leading-relaxed">
              {t(
                'adventure.hints.won',
                'Du hast das Abenteuer geschafft. Es gibt nichts mehr zu tun.',
              )}
            </p>
          ) : status === 'lost' ? (
            <p className="text-sm text-text-muted leading-relaxed">
              {t(
                'adventure.hints.lost',
                'Der Kampf ist verloren. Erstelle das Abenteuer über den Knopf „Adventure neu erstellen" neu.',
              )}
            </p>
          ) : (
            <p className="text-sm text-text-muted leading-relaxed">
              {t(
                'adventure.hints.noHintAvailable',
                'Du bist auf dem richtigen Weg. Weiter so.',
              )}
            </p>
          )}
        </div>

        {hint && hasSpoiler && !showSpoiler && (
          <div className="border-t border-border px-4 py-3 flex justify-end">
            <button
              type="button"
              onClick={() => setShowSpoiler(true)}
              className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text-secondary hover:bg-highlight-hover transition-colors"
            >
              {t('adventure.hints.spoilerCta', 'Lösung verraten')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
