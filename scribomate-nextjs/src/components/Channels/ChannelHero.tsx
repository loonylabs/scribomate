/**
 * Hero banner for a channel detail page.
 *
 * @since Story cms04: Public Channel Pages (replaces LineHero)
 */

'use client';

import { useTranslation } from 'react-i18next';
import { PlatformLinks } from './PlatformLinks';

interface Props {
  titleKey: string;
  descriptionKey: string;
  platformLinks: Record<string, string | undefined>;
  locale: string;
}

export function ChannelHero({ titleKey, descriptionKey, platformLinks, locale }: Props) {
  const { t } = useTranslation();

  // Select locale-specific platform links
  const platforms: Partial<Record<'youtube' | 'spotify', string>> = {};
  const ytKey = `youtube_${locale}` as keyof typeof platformLinks;
  const spKey = `spotify_${locale}` as keyof typeof platformLinks;
  if (platformLinks[ytKey]) platforms.youtube = platformLinks[ytKey];
  if (platformLinks[spKey]) platforms.spotify = platformLinks[spKey];

  return (
    <header className="mb-8">
      <h1 className="text-3xl sm:text-4xl font-bold text-text-primary mb-2">
        {t(titleKey)}
      </h1>
      <p className="text-lg text-text-secondary max-w-2xl mb-4">
        {t(descriptionKey)}
      </p>
      <PlatformLinks platforms={platforms} size="md" />
    </header>
  );
}
