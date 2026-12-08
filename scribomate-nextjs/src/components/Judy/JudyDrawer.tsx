/**
 * JudyDrawer - Main drawer component for Judy assistant
 *
 * Features:
 * - Appears above the JudyIcon when open
 * - Shows either a tip message or help menu
 * - Can be closed via X button or clicking outside
 * - Supports i18n translations via ruleId
 */
'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { JudyMessage } from './JudyMessage';
import { JudyHelpMenu } from './JudyHelpMenu';
import { JudyFaqView, type FaqViewState } from './JudyFaqView';
import type { JudyMessage as JudyMessageType, JudyFeature, MiraFaqItem } from '@/lib/judy';
import { LAYOUT_CONFIG } from '@/lib/config/layout.config';

interface JudyDrawerProps {
  isOpen: boolean;
  message: JudyMessageType | null;
  /** Rule ID for i18n translation lookup */
  ruleId?: string | null;
  isManualMode: boolean;
  /** True when the current tip uses the "Show me / Later" pattern */
  isShowMePattern?: boolean;
  feature?: JudyFeature;
  onClose: () => void;
  onCTA: (action: string, payload?: string) => void;
  onDismiss: () => void;
  /** Called when user clicks "Don't show tips" */
  onDisableTips?: () => void;
  /** If true, currently showing a tour step */
  isTour?: boolean;
  /** Tour progress for display */
  tourProgress?: {
    current: number;
    total: number;
  };
  /** Callback to restart the feature tour */
  onRestartTour?: () => void;
  /** Whether a tour is available for current feature */
  hasTour?: boolean;
  /** Top px of the dragged Judy icon. When set (mobile drag), drawer anchors to it. */
  anchorTop?: number;
  /** True when a dismissed tip is available to restore via help menu */
  hasDismissedTip?: boolean;
  /** Restore the last dismissed tip */
  onShowDismissedTip?: () => void;
  // ── Reactive Mira FAQ ──────────────────────────────────────────────────────
  /** FAQ sub-view state; null → not in FAQ mode (drawer shows tip or help menu). */
  faqState?: FaqViewState | null;
  /** FAQ items for the current page. */
  faqItems?: MiraFaqItem[];
  /** Open the text answer for a question. */
  onSelectFaqQuestion?: (item: MiraFaqItem) => void;
  /** Return from the answer detail to the list. */
  onBackToFaqList?: () => void;
  /** Fire a question's beacon. */
  onShowFaqBeacon?: (item: MiraFaqItem) => void;
}

// Layout constants for anchor-based positioning when Judy has been dragged.
const ICON_HEIGHT_PX = LAYOUT_CONFIG.floatingAvatar.iconSize;
const ANCHOR_GAP_PX = 8;
const VIEWPORT_MARGIN_PX = 16;

function computeAnchoredStyle(anchorTop: number): React.CSSProperties {
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const spaceAbove = anchorTop - ANCHOR_GAP_PX - VIEWPORT_MARGIN_PX;
  const spaceBelow = vh - (anchorTop + ICON_HEIGHT_PX) - ANCHOR_GAP_PX - VIEWPORT_MARGIN_PX;

  // Prefer opening above (matches default Bottom-Right Judy UX). Switch to
  // below only when noticeably more room exists there (icon is in the
  // upper area of the viewport).
  if (spaceBelow > spaceAbove) {
    return {
      top: `${anchorTop + ICON_HEIGHT_PX + ANCHOR_GAP_PX}px`,
      bottom: 'auto',
      maxHeight: `${Math.max(spaceBelow, 120)}px`,
    };
  }
  return {
    bottom: `${vh - anchorTop + ANCHOR_GAP_PX}px`,
    top: 'auto',
    maxHeight: `${Math.max(spaceAbove, 120)}px`,
  };
}

export function JudyDrawer({
  isOpen,
  message,
  ruleId,
  isManualMode,
  isShowMePattern = false,
  feature,
  onClose,
  onCTA,
  onDismiss,
  onDisableTips,
  isTour,
  tourProgress,
  onRestartTour,
  hasTour,
  anchorTop,
  hasDismissedTip = false,
  onShowDismissedTip,
  faqState = null,
  faqItems = [],
  onSelectFaqQuestion,
  onBackToFaqList,
  onShowFaqBeacon,
}: JudyDrawerProps) {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const anchorStyle = anchorTop !== undefined ? computeAnchoredStyle(anchorTop) : undefined;

  return (
    <div
      style={{ ...anchorStyle, overflowY: 'auto' }}
      className={cn(
        // Positioning — above the icon (overridden by anchorStyle when Judy is dragged).
        // Mobile (< lg): bottom = icon-bottom (16) + icon-h (56) + gap (16) = 88px.
        // Desktop (>= lg): bottom-24 right-6 (unchanged).
        // Numeric source of truth: LAYOUT_CONFIG.floatingAvatar.
        'fixed bottom-[88px] right-2 lg:bottom-24 lg:right-6 z-50',
        // Size
        'w-96 max-w-[calc(100vw-3rem)]',
        // Styling
        'bg-panel rounded-lg shadow-2xl',
        'border border-border',
        // Animation
        'animate-slide-in-right',
        'transition-all duration-300 ease-in-out'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="text-2xl" role="img" aria-label={t('judy.aria.fox')}>
            🦊
          </span>
          <span className="font-semibold text-text-primary">{t('judy.name', 'Judy')}</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-lg text-text-muted hover:text-text-primary hover:bg-highlight transition-colors"
          aria-label={t('judy.aria.closeButton')}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div className="p-4">
        {/* Priority: (1) active tip/tour, (2) reactive FAQ, (3) manual help menu */}
        {message && !isManualMode ? (
          <JudyMessage
            message={message}
            ruleId={ruleId}
            isShowMePattern={isShowMePattern}
            onCTA={onCTA}
            onDismiss={onDismiss}
            isTour={isTour}
            tourProgress={tourProgress}
          />
        ) : faqState ? (
          <JudyFaqView
            items={faqItems}
            faqState={faqState}
            onSelectQuestion={onSelectFaqQuestion ?? (() => {})}
            onBackToList={onBackToFaqList ?? (() => {})}
            onShowBeacon={onShowFaqBeacon ?? (() => {})}
            onDisableTips={onDisableTips}
            onClose={onClose}
          />
        ) : (
          <JudyHelpMenu
            feature={feature}
            onClose={onClose}
            onRestartTour={onRestartTour}
            hasTour={hasTour}
            hasDismissedTip={hasDismissedTip}
            onShowDismissedTip={onShowDismissedTip}
            onDisableTips={onDisableTips}
          />
        )}
      </div>
    </div>
  );
}

export default JudyDrawer;
