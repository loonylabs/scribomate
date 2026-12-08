/**
 * JudyFaqView — reactive, page-specific FAQ shown in the Judy drawer on the
 * Mira Cards pages.
 *
 * Two render modes via the discriminated `faqState`:
 *  - list   → page-specific question buttons. A question WITH a text answer
 *             opens the detail view; a beacon-only question fires its beacon
 *             directly (the drawer closes, the pulse plays in the free screen).
 *  - answer → the text answer (+ optional "Zeig mir ›" to also fire the beacon)
 *             with a "‹ zurück" back link.
 *
 * The generic actions (disable tips / support) are reused from JudyHelpActions
 * so the FAQ view is not a dead-end relative to the normal help menu.
 */
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { JudyHelpActions } from './JudyHelpActions';
import { parseMarkdownBold } from './parseMarkdownBold';
import type { MiraFaqItem } from '@/lib/judy';

/** Drawer sub-view state for the reactive FAQ. */
export type FaqViewState = { mode: 'list' } | { mode: 'answer'; item: MiraFaqItem };

interface JudyFaqViewProps {
  items: MiraFaqItem[];
  faqState: FaqViewState;
  /** Open the text-answer detail for a question. */
  onSelectQuestion: (item: MiraFaqItem) => void;
  /** Return from the answer detail to the list. */
  onBackToList: () => void;
  /** Fire the question's beacon (closes drawer, pulses the target). */
  onShowBeacon: (item: MiraFaqItem) => void;
  /** Disable Judy tips permanently. */
  onDisableTips?: () => void;
  /** Close the drawer. */
  onClose: () => void;
}

export function JudyFaqView({
  items,
  faqState,
  onSelectQuestion,
  onBackToList,
  onShowBeacon,
  onDisableTips,
  onClose,
}: JudyFaqViewProps) {
  const { t } = useTranslation();

  // ── Answer detail ──────────────────────────────────────────────────────────
  if (faqState.mode === 'answer') {
    const { item } = faqState;
    return (
      <div className="space-y-4">
        <button
          onClick={onBackToList}
          className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text-primary transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          {t('judy.faq.back', 'Zurück')}
        </button>

        <h3 className="text-lg font-semibold text-text-primary">{t(item.questionKey)}</h3>

        {item.answerKey && (
          <p className="text-text-secondary whitespace-pre-line leading-relaxed">
            {parseMarkdownBold(t(item.answerKey))}
          </p>
        )}

        {item.beaconTarget && (
          <Button variant="cta" size="sm" onClick={() => onShowBeacon(item)}>
            {t('judy.showMe', 'Zeigs mir')} ›
          </Button>
        )}

        <div className="pt-2 border-t border-border">
          <JudyHelpActions onDisableTips={onDisableTips} />
        </div>
      </div>
    );
  }

  // ── Question list ────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-text-primary">
        {t('judy.faq.title', 'Häufige Fragen')}
      </h3>

      <div className="space-y-2">
        {items.map((item) => {
          const hasAnswer = Boolean(item.answerKey);
          return (
            <button
              key={item.id}
              onClick={() => (hasAnswer ? onSelectQuestion(item) : onShowBeacon(item))}
              className="w-full flex items-center justify-between gap-2 text-left p-3 rounded-lg bg-highlight hover:bg-highlight-hover border border-border transition-colors"
            >
              <span className="font-medium text-text-primary">{t(item.questionKey)}</span>
              {hasAnswer ? (
                <ChevronRight className="w-4 h-4 text-text-muted flex-shrink-0" />
              ) : (
                <MapPin className="w-4 h-4 text-violet-500 flex-shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      <div className="pt-2 border-t border-border">
        <JudyHelpActions onDisableTips={onDisableTips} />
      </div>

      <div className="pt-1">
        <Button variant="secondary" size="sm" fullWidth onClick={onClose}>
          {t('judy.help.close')}
        </Button>
      </div>
    </div>
  );
}

export default JudyFaqView;
