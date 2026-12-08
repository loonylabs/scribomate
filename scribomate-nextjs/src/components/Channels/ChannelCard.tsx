/**
 * Card component for the channels overview grid.
 * Gradient background with large typography — no image/emoji needed.
 *
 * @since Story cms04: Public Channel Pages (replaces LineCard)
 */

'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  name: string;
  emoji: string;
  titleKey: string;
  descriptionKey: string;
  bookCount: number;
}

export function ChannelCard({ name, titleKey, descriptionKey, bookCount }: Props) {
  const { t } = useTranslation();

  return (
    <Link
      href={`/channels/${name}`}
      className="group block relative rounded-2xl overflow-hidden border border-border
                 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
    >
      {/* Gradient background */}
      <div className="absolute inset-0 bg-gradient-to-br from-violet-500/10 to-[#3eddc8]/10 opacity-60" />
      <div className="absolute inset-0 bg-panel opacity-80" />

      {/* Content */}
      <div className="relative p-6 sm:p-8">
        <h3 className="text-xl sm:text-2xl font-bold text-text-primary mb-2 leading-tight">
          {t(titleKey)}
        </h3>

        {/* Violet underline accent */}
        <div className="h-0.5 w-10 rounded-full mb-4 bg-violet-500" />

        <p className="text-sm text-text-secondary line-clamp-2 mb-6">
          {t(descriptionKey)}
        </p>

        <div className="flex items-center justify-between">
          <span className="text-xs text-text-muted bg-highlight/80 px-2.5 py-1 rounded-full">
            {bookCount} {t('channels.books', 'Bücher')}
          </span>
          <span className="flex items-center gap-1 text-sm font-semibold text-violet-600 dark:text-violet-400
                           transition-all group-hover:translate-x-1">
            {t('channels.explore', 'Entdecken')}
            <ArrowRight className="w-4 h-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}
