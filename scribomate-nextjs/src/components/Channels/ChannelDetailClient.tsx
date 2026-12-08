/**
 * Client wrapper for the channel detail page.
 * Handles i18n and interactive language filter.
 *
 * @since Story cms04: Public Channel Pages (replaces LineDetailClient)
 * @updated Story ch01 channel-cover-foundation: pass coverUrl/updatedAt/accentColor through
 */

'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChannelHero } from './ChannelHero';
import { ChannelBookCard } from './ChannelBookCard';

interface ChannelBookData {
  id: string;
  slug: string | null;
  locale: string;
  bookTitle: string;
  sectionCount: number;
  hasAudio: boolean;
  coverUrl: string | null;
  updatedAt: string;
}

interface Props {
  channelName: string;
  titleKey: string;
  descriptionKey: string;
  platformLinks: Record<string, string | undefined>;
  accentColor: string;
  books: ChannelBookData[];
}

export function ChannelDetailClient({
  channelName,
  titleKey,
  descriptionKey,
  platformLinks,
  accentColor,
  books,
}: Props) {
  const { t, i18n } = useTranslation();
  const defaultLocale = i18n.language?.startsWith('de') ? 'de' : 'en';
  const [localeFilter, setLocaleFilter] = useState<string>(defaultLocale);

  const filteredBooks = localeFilter === 'all'
    ? books
    : books.filter((b) => b.locale === localeFilter);

  const filterOptions = [
    { value: 'all', label: t('channels.filter.all', 'All') },
    { value: 'de', label: 'DE' },
    { value: 'en', label: 'EN' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <ChannelHero
        titleKey={titleKey}
        descriptionKey={descriptionKey}
        platformLinks={platformLinks}
        locale={defaultLocale}
      />

      {/* Language Filter */}
      <div className="flex items-center gap-2 mb-6">
        {filterOptions.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setLocaleFilter(opt.value)}
            className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
              localeFilter === opt.value
                ? 'bg-accent-violet/10 border-accent-violet text-accent-violet'
                : 'border-border text-text-secondary hover:bg-highlight-hover'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Book Grid */}
      {filteredBooks.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBooks.map((book) => (
            <ChannelBookCard
              key={book.id}
              channelName={channelName}
              slug={book.slug}
              bookTitle={book.bookTitle}
              locale={book.locale}
              sectionCount={book.sectionCount}
              hasAudio={book.hasAudio}
              coverUrl={book.coverUrl}
              updatedAt={book.updatedAt}
              accentColor={accentColor}
            />
          ))}
        </div>
      ) : (
        <p className="text-center text-text-muted py-12">
          {t('channels.noBooks', 'No books in this channel yet.')}
        </p>
      )}
    </div>
  );
}
