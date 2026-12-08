/**
 * Card component for a book within a channel.
 *
 * @since Story cms04: Public Channel Pages (replaces SeriesCard)
 * @updated Story ch01 channel-cover-foundation: shows real cover with gradient fallback
 */

'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { ChannelCoverFallback } from './ChannelCoverFallback';

interface Props {
  channelName: string;
  slug: string | null;
  bookTitle: string;
  locale: string;
  sectionCount: number;
  hasAudio: boolean;
  coverUrl: string | null;
  updatedAt: string;
  accentColor: string;
}

export function ChannelBookCard({
  channelName,
  slug,
  bookTitle,
  locale,
  sectionCount,
  hasAudio,
  coverUrl,
  updatedAt,
  accentColor,
}: Props) {
  const { t } = useTranslation();
  const localeFlag = locale === 'de' ? '\u{1F1E9}\u{1F1EA}' : '\u{1F1FA}\u{1F1F8}';

  if (!slug) return null;

  // Next.js 16 blocks private IPs (e.g. 127.0.0.1 local Supabase) in the image
  // optimizer as SSRF defense, regardless of `remotePatterns`. Skip the
  // optimizer for such URLs — production URLs on *.supabase.co work normally.
  const isLocalCover = coverUrl
    ? /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(coverUrl)
    : false;

  return (
    <Link
      href={`/channels/${channelName}/${slug}`}
      className="block bg-panel border border-border rounded-lg overflow-hidden
                 hover:bg-highlight-hover transition-colors group"
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-highlight">
        {coverUrl ? (
          <Image
            src={`${coverUrl}?v=${encodeURIComponent(updatedAt)}`}
            alt={bookTitle}
            fill
            sizes="(max-width: 768px) 100vw, 33vw"
            className="object-cover"
            loading="lazy"
            unoptimized={isLocalCover}
          />
        ) : (
          <ChannelCoverFallback bookTitle={bookTitle} accentColor={accentColor} />
        )}
        {hasAudio && (
          <span className="absolute top-2 right-2 bg-panel/80 rounded px-2 py-0.5 text-xs text-text-primary">
            {'\u266B'}
          </span>
        )}
      </div>

      <div className="p-4">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm">{localeFlag}</span>
          <h3 className="text-lg font-semibold text-text-primary line-clamp-1">
            {bookTitle}
          </h3>
        </div>
        <div className="flex items-center gap-3 text-xs text-text-muted">
          <span>
            {sectionCount} {t('channels.sections', 'Sections')}
          </span>
          {hasAudio && (
            <span className="text-accent-mint">
              {'\u266B'} {t('channels.audio', 'Audio')}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
