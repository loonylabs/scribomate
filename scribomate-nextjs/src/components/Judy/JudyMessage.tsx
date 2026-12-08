/**
 * JudyMessage - Message display with CTA and dismiss buttons
 *
 * Renders the tip content with optional action buttons.
 * Supports markdown-style bold (**text**) in content.
 * Supports tour progress display for first-visit tours.
 * Uses i18n translations based on ruleId when available.
 *
 * Two render patterns:
 * - "Show me" pattern (isShowMePattern=true): unified [Zeigs mir] + [Später]
 *   buttons. CTA fires `showBeacons`, dismiss is `onDismiss`. Drawer closes
 *   on both, beacon fires only on "Zeigs mir". For tours, dismiss skips the
 *   tour.
 * - Classic pattern: rule-defined CTA + dismiss labels & actions.
 */
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import type { JudyMessage as JudyMessageType } from '@/lib/judy';
import { parseMarkdownBold } from './parseMarkdownBold';

interface JudyMessageProps {
  message: JudyMessageType;
  ruleId?: string | null;
  /** Render the unified "Show me / Later" pattern */
  isShowMePattern?: boolean;
  onCTA: (action: string, payload?: string) => void;
  onDismiss: () => void;
  isTour?: boolean;
  tourProgress?: {
    current: number;
    total: number;
  };
}

const RULE_TO_I18N_KEY: Record<string, string> = {
  // Basic rules
  welcome: 'judy.welcome',
  modelSelectorExplain: 'judy.modelSelector',
  errorEmptyInput: 'judy.errorEmptyInput',
  // Completion rules
  whiteboardStuckDetection: 'judy.whiteboardStuck',
  whiteboardCompletion: 'judy.whiteboardCompletion',
  // Onboarding flow rules
  modeSelectionFirstVisit: 'judy.modeSelectionFirstVisit',
};

// Tour rules map to their i18n base key
const TOUR_RULE_TO_I18N_KEY: Record<string, string> = {
  whiteboardFirstVisit: 'judy.tours.whiteboard',
  bookCreatorFirstVisit: 'judy.tours.bookCreator',
  sectionCreatorFirstVisit: 'judy.tours.sectionCreator',
};

export function JudyMessage({
  message,
  ruleId,
  isShowMePattern = false,
  onCTA,
  onDismiss,
  isTour,
  tourProgress,
}: JudyMessageProps) {
  const { t } = useTranslation();

  // Determine i18n key based on whether this is a tour step or regular rule
  const tourBaseKey = ruleId ? TOUR_RULE_TO_I18N_KEY[ruleId] : null;
  const regularI18nKey = ruleId ? RULE_TO_I18N_KEY[ruleId] : null;

  // For tour steps, build the step-specific key (e.g., judy.tours.whiteboard.step1)
  const tourStepKey = isTour && tourBaseKey && tourProgress
    ? `${tourBaseKey}.step${tourProgress.current}`
    : null;

  // For tour completion messages, use the completion key
  const tourCompletionKey = !isTour && tourBaseKey ? `${tourBaseKey}.completion` : null;

  // Determine the final i18n key to use
  const i18nKey = tourStepKey || tourCompletionKey || regularI18nKey;

  // Get translated text with fallback to message values
  let title: string | undefined;
  let content: string;

  if (tourStepKey) {
    // Tour step: use step-specific keys
    title = t(`${tourStepKey}.title`, message.title || '');
    content = t(`${tourStepKey}.content`, message.content);
  } else if (tourCompletionKey) {
    // Tour completion: title and completion are both translated
    title = t(`${tourBaseKey}.completionTitle`, message.title || '');
    content = t(tourCompletionKey, message.content);
  } else if (regularI18nKey) {
    // Regular rule: use rule-specific keys
    title = t(`${regularI18nKey}.title`, message.title || '');
    content = t(`${regularI18nKey}.content`, message.content);
  } else {
    // Fallback to raw message
    title = message.title;
    content = message.content;
  }

  // Tour-step dismiss is always "Skip Tour"; classic-pattern dismiss uses rule label
  const tourDismissLabel = t('judy.tours.skip');
  const ruleDismissLabel = regularI18nKey && message.dismiss
    ? t(`${regularI18nKey}.dismiss`, message.dismiss.label)
    : message.dismiss?.label;

  // Classic-pattern CTA label
  let classicCtaLabel: string | undefined;
  if (message.cta) {
    if ((isTour || tourCompletionKey) && (message.cta.action === 'tour:continue' || message.cta.action === 'tour:acknowledge')) {
      classicCtaLabel = t('judy.tours.gotIt');
    } else if (tourCompletionKey && message.cta.action === 'dismiss') {
      classicCtaLabel = t('judy.tours.gotIt');
    } else if (i18nKey) {
      classicCtaLabel = t(`${i18nKey}.cta`, message.cta.label);
    } else {
      classicCtaLabel = message.cta.label;
    }
  }

  const tourProgressText = tourProgress
    ? t('judy.tours.stepOf', { current: tourProgress.current, total: tourProgress.total })
    : null;

  return (
    <div className="space-y-4">
      {isTour && tourProgress && (
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            {Array.from({ length: tourProgress.total }).map((_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full transition-colors ${i < tourProgress.current ? 'bg-violet-500' : 'bg-border'}`}
              />
            ))}
          </div>
          <span className="text-sm text-text-muted">{tourProgressText}</span>
        </div>
      )}
      {title && <h3 className="text-lg font-semibold text-text-primary">{title}</h3>}
      <p className="text-text-secondary whitespace-pre-line leading-relaxed">{parseMarkdownBold(content)}</p>

      <div className="flex gap-2 pt-2">
        {isShowMePattern ? (
          <>
            <Button
              variant="cta"
              size="sm"
              onClick={() => onCTA('showBeacons')}
            >
              {t('judy.showMe', 'Zeigs mir')}
            </Button>
            <Button variant="secondary" size="sm" onClick={onDismiss}>
              {isTour ? tourDismissLabel : t('judy.notNow', 'Später')}
            </Button>
          </>
        ) : (
          <>
            {message.cta && classicCtaLabel && (
              <Button variant="cta" size="sm" onClick={() => onCTA(message.cta!.action, message.cta?.payload)}>
                {classicCtaLabel}
              </Button>
            )}
            {message.dismiss && (ruleDismissLabel || tourDismissLabel) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (message.dismiss?.action && message.dismiss.action !== 'dismiss') {
                    onCTA(message.dismiss.action, message.dismiss.payload);
                  } else {
                    onDismiss();
                  }
                }}
              >
                {isTour ? tourDismissLabel : ruleDismissLabel}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default JudyMessage;
