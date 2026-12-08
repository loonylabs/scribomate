/**
 * Client wrapper for the channels overview page (DB-driven).
 * Handles i18n translation for channel cards.
 *
 * @since Story cms04: Public Channel Pages (replaces ChannelsOverviewClient)
 */

'use client';

import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ChannelCard } from './ChannelCard';

interface ChannelData {
  id: string;
  name: string;
  emoji: string;
  titleKey: string;
  descriptionKey: string;
  bookCount: number;
}

interface Props {
  channels: ChannelData[];
}

export function ChannelsOverviewDB({ channels }: Props) {
  const { t } = useTranslation();

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12">
      {/* Hero */}
      <header className="text-center mb-12">
        <h1 className="text-3xl sm:text-4xl font-bold text-text-primary mb-3">
          {t('channels.title')}
        </h1>
        <p className="text-text-secondary max-w-xl mx-auto">
          {t('channels.subtitle')}
        </p>
      </header>

      {/* Channel Cards Grid — centered single card, 2-col for multiple */}
      <div className={cn(
        'grid gap-6',
        channels.length === 1
          ? 'grid-cols-1 max-w-sm mx-auto'
          : 'grid-cols-1 sm:grid-cols-2'
      )}>
        {channels.map((channel) => (
          <ChannelCard
            key={channel.id}
            name={channel.name}
            emoji={channel.emoji}
            titleKey={channel.titleKey}
            descriptionKey={channel.descriptionKey}
            bookCount={channel.bookCount}
          />
        ))}
      </div>
    </div>
  );
}
