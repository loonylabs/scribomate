'use client';

/**
 * PlayerEmptyState — rendered when /listen/[bookId] has 0 vertonized
 * sections. Shows the cover above + greyed tracklist below + a prominent
 * "Vertone Kapitel 1"-CTA in between.
 *
 * No auto-play after the generation completes — the user decides.
 */

import React from 'react';
import { Mic, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface PlayerEmptyStateProps {
  onGenerateFirst: () => void;
  isPending: boolean;
}

export function PlayerEmptyState({ onGenerateFirst, isPending }: PlayerEmptyStateProps) {
  const { t } = useTranslation();

  return (
    <div className="text-center px-6 py-12">
      <h2 className="font-serif italic text-2xl text-text-primary mb-3">
        {t('player.empty.title')}
      </h2>
      <p className="text-sm text-text-muted max-w-md mx-auto mb-6">
        {t('player.empty.description')}
      </p>
      <button
        type="button"
        onClick={onGenerateFirst}
        disabled={isPending}
        className={cn(
          'inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold transition-all',
          'bg-mint-500 text-white shadow-md',
          'hover:bg-mint-600 hover:shadow-lg',
          'disabled:opacity-60 disabled:cursor-not-allowed',
        )}
      >
        {isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mic className="w-5 h-5" />}
        {t('player.empty.cta')}
      </button>
    </div>
  );
}
