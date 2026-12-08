/**
 * Reusable platform link buttons (YouTube, Spotify).
 * External links open in new tab.
 *
 * @since Story sc05: Channels Integration
 * @updated Story cms04: Decoupled from static channel types
 */

'use client';

import { Youtube, Music } from 'lucide-react';

type Platform = 'youtube' | 'spotify';

interface Props {
  platforms: Partial<Record<Platform, string>>;
  size?: 'sm' | 'md';
}

const PLATFORM_CONFIG = {
  youtube: {
    label: 'YouTube',
    bgClass: 'bg-red-600 hover:bg-red-700',
    Icon: Youtube,
  },
  spotify: {
    label: 'Spotify',
    bgClass: 'bg-[#1DB954] hover:bg-[#1aa34a]',
    Icon: Music,
  },
} as const;

export function PlatformLinks({ platforms, size = 'md' }: Props) {
  const entries = Object.entries(platforms).filter(
    ([, url]) => !!url,
  ) as [Platform, string][];

  if (entries.length === 0) return null;

  const sizeClasses =
    size === 'sm' ? 'px-2 py-1 text-xs gap-1' : 'px-3 py-1.5 text-sm gap-1.5';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-4 h-4';

  return (
    <div className="flex items-center gap-2">
      {entries.map(([platform, url]) => {
        const config = PLATFORM_CONFIG[platform];
        const { Icon } = config;
        return (
          <a
            key={platform}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center rounded-lg text-white
                       font-medium transition-colors ${config.bgClass} ${sizeClasses}`}
          >
            <Icon className={iconSize} />
            {config.label}
          </a>
        );
      })}
    </div>
  );
}
