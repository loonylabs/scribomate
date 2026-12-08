'use client';

/**
 * MiraBuilderConfirmModal — final "Geschichte erzählen?" ("tell the story?") confirmation.
 *
 * Shows a summary of the 3 mandatory + optional cards the user picked, plus
 * an optional freetext-prompt field, before triggering the LLM pipeline.
 * Mirrors the PlayConfirmModal style used in Tonight.
 */

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AtelierEyebrow, InkLink } from '@/design-system/atelier';
import { MiraCardTile } from './MiraCardTile';
import type { Card } from '@/lib/miraCards/loadCards';

interface MiraBuilderConfirmModalProps {
  cards: { hero: Card; setting: Card; conflict: Card; object: Card | null; virtue: Card | null };
  imageUrls: Map<string, string>;
  locale?: 'de' | 'en';
  freeform: string;
  setFreeform: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  isSubmitting: boolean;
}

export function MiraBuilderConfirmModal({
  cards,
  imageUrls,
  locale = 'de',
  freeform,
  setFreeform,
  onConfirm,
  onCancel,
  isSubmitting,
}: MiraBuilderConfirmModalProps) {
  const { t } = useTranslation();

  const allCards = [
    cards.hero,
    cards.setting,
    cards.conflict,
    cards.object,
    cards.virtue,
  ].filter((c): c is Card => c !== null);

  const TILT_PATTERN = [-3, 1, -2, 2, -1];

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onCancel]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center p-5"
      style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(6px)' }}
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface rounded-md w-full max-w-[440px] shadow-xl"
        style={{ padding: '20px 22px' }}
      >
        <AtelierEyebrow tone="muted" className="mb-1">
          {t('miraCards.builder.confirmModal.title')}
        </AtelierEyebrow>

        {/* Summary — all picked cards (3-5) as equal tiles */}
        <div className="mt-3">
          <div
            className="font-sans font-bold uppercase text-text-secondary mb-2"
            style={{ fontSize: 9, letterSpacing: '0.22em' }}
          >
            {t('miraCards.builder.confirmModal.summaryEyebrow')}
          </div>
          <div className="flex gap-2 items-end justify-center flex-wrap">
            {allCards.map((c, i) => (
              <MiraCardTile
                key={c.id}
                card={c}
                imageUrl={imageUrls.get(c.id)}
                size="sm"
                showName={false}
                tilt={TILT_PATTERN[i] ?? 0}
                locale={locale}
              />
            ))}
          </div>
        </div>

        {/* Freetext */}
        <label className="block mt-4">
          <span
            className="font-sans font-bold uppercase text-text-secondary"
            style={{ fontSize: 9, letterSpacing: '0.22em' }}
          >
            {t('miraCards.builder.confirmModal.freetextLabel')}
          </span>
          <textarea
            value={freeform}
            onChange={(e) => setFreeform(e.target.value)}
            placeholder={t('miraCards.builder.confirmModal.freetextPlaceholder')}
            maxLength={500}
            rows={3}
            className="mt-1.5 w-full px-3 py-2 border border-border rounded-md bg-background text-sm font-serif italic"
          />
        </label>

        <div className="mt-5 flex items-center justify-between">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="font-serif italic text-text-muted hover:opacity-70 transition-opacity disabled:opacity-40"
            style={{ fontSize: 14 }}
          >
            {t('miraCards.builder.confirmModal.cancel')}
          </button>
          <InkLink size="lg" onClick={onConfirm}>
            {isSubmitting ? '…' : t('miraCards.builder.confirmModal.playCta')}
          </InkLink>
        </div>
      </div>
    </div>,
    document.body,
  );
}
