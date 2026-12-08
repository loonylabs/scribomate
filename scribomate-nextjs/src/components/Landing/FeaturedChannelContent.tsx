/**
 * Featured Channel Content section for the unauth landing page.
 * Shows featured books (is_featured=true) from CMS and active channel quick-nav.
 * Single API call to GET /api/cms/featured.
 *
 * Featured books with public PDF open a PDFViewerModal with ebook preview.
 * Books without public PDF navigate to the channel book detail page.
 *
 * @since Story cms05: Landing Integration + Cleanup
 * @updated Featured Book Preview: Modal instead of navigation for books with publicPdfUrl
 */

'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system';
import { ArrowRight, Volume2, Layers } from 'lucide-react';
import { FeaturedBookPreviewPanel } from '@/components/Channels/FeaturedBookPreviewPanel';
import { logger } from '@/lib/logging';
import { extractLocaleFromPath, localizedHref } from '@/lib/i18n/locale';
import { motion } from 'framer-motion';
import { ScrollReveal } from './ScrollReveal';

import { apiFetch } from '@/lib/api/apiFetch';
// Dynamic import to avoid SSR issues with react-pdf
const PDFViewerModal = dynamic(
  () => import('@/components/shared/modals/PDFViewerModal').then((m) => m.PDFViewerModal),
  { ssr: false }
);

interface FeaturedBook {
  id: string;
  slug: string | null;
  locale: string;
  channelName: string;
  channelEmoji: string;
  bookTitle: string;
  sectionCount: number;
  hasAudio: boolean;
  publicPdfUrl: string | null;
  publicAudioUrl: string | null;
  seoDescription: string | null;
  seoKeywords: string[] | null;
  platformLinks: { youtube?: string; spotify?: string };
  genre?: string;
  audience?: string;
}

interface ChannelInfo {
  id: string;
  name: string;
  emoji: string;
  titleKey: string;
}

const MAX_FEATURED = 6;

const languageFlags: Record<string, string> = {
  en: '\u{1F1EC}\u{1F1E7}',
  de: '\u{1F1E9}\u{1F1EA}',
};

export function FeaturedChannelContent() {
  const { t } = useTranslation();
  const pathname = usePathname() ?? '/';
  const currentLocale = extractLocaleFromPath(pathname);
  const channelsHref = localizedHref('/channels', currentLocale);
  const [featuredBooks, setFeaturedBooks] = useState<FeaturedBook[]>([]);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedBook, setSelectedBook] = useState<FeaturedBook | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await apiFetch('/api/cms/featured');
        if (!res.ok) return;
        const json = await res.json();
        const data = json.data || {};

        setFeaturedBooks(
          (data.featuredBooks || []).slice(0, MAX_FEATURED).map((b: Record<string, unknown>) => ({
            id: b.id,
            slug: b.slug,
            locale: b.locale,
            channelName: b.channelName,
            channelEmoji: b.channelEmoji,
            bookTitle: b.bookTitle,
            sectionCount: b.sectionCount,
            hasAudio: b.hasAudio,
            publicPdfUrl: b.publicPdfUrl || null,
            publicAudioUrl: b.publicAudioUrl || null,
            seoDescription: b.seoDescription || null,
            seoKeywords: b.seoKeywords || null,
            platformLinks: (b.platformLinks as Record<string, string>) || {},
          }))
        );

        setChannels(
          (data.channels || []).map((ch: Record<string, unknown>) => ({
            id: ch.id,
            name: ch.name,
            emoji: ch.emoji,
            titleKey: ch.titleKey,
          }))
        );
      } catch (error) {
        logger.error('Failed to load featured channel content', {
          context: 'FeaturedChannelContent',
          error: String(error),
        });
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  const handleBookClick = useCallback((book: FeaturedBook) => {
    if (book.publicPdfUrl) {
      setSelectedBook(book);
    }
    // If no publicPdfUrl, the Link wrapper handles navigation
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedBook(null);
  }, []);

  if (!isLoading && featuredBooks.length === 0 && channels.length === 0) {
    return null;
  }

  return (
    <section id="featured-section" className="py-12 sm:py-16 bg-surface border-y border-border/40">
      <div className="max-w-6xl mx-auto px-4">
        {/* Header */}
        <ScrollReveal direction="up" duration={0.6}>
          <div className="text-center mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-text-primary mb-3">
              {t('channels.teaser.title', 'Discover Our Stories')}
            </h2>
            <p className="text-text-secondary max-w-xl mx-auto">
              {t(
                'channels.teaser.subtitle',
                'Audio stories on YouTube and Spotify \u2014 created with Scribomate'
              )}
            </p>
          </div>
        </ScrollReveal>

        {/* Featured Books Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 bg-panel border border-border rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : featuredBooks.length > 0 ? (
          <div className="flex flex-wrap justify-center gap-4 mb-8">
            {featuredBooks.map((book, index) => {
              const hasPreview = !!book.publicPdfUrl;
              const cardContent = (
                <>
                  {/* Gradient background (matches ChannelCard) */}
                  <div className="absolute inset-0 bg-gradient-to-br from-violet-500/10 to-[#3eddc8]/10 opacity-60" />
                  <div className="absolute inset-0 bg-panel opacity-80" />

                  <div className="relative">
                    <h3 className="text-xl sm:text-2xl font-bold text-text-primary mb-2 leading-tight line-clamp-2 group-hover:text-accent-violet transition-colors">
                      {book.bookTitle}
                    </h3>

                    {/* Violet underline accent */}
                    <div className="h-0.5 w-10 rounded-full mb-4 bg-violet-500" />

                    <p className="text-sm text-text-secondary line-clamp-1 mb-6">
                      {book.hasAudio
                        ? t('landing.featured.withAudio', 'With audio')
                        : t('landing.demo.createdWith', 'Created with Scribomate')}
                    </p>

                    <div className="flex items-center justify-between">
                      <span className="text-xs text-text-muted bg-highlight/80 px-2.5 py-1 rounded-full flex items-center gap-1.5">
                        {languageFlags[book.locale] || '\u{1F30D}'}
                        <Layers className="w-3.5 h-3.5" />
                        {book.sectionCount} {t('channels.sections', 'Sections')}
                        {book.hasAudio && <Volume2 className="w-3.5 h-3.5 ml-1" />}
                      </span>
                      <span className="flex items-center gap-1 text-sm font-semibold text-violet-600 dark:text-violet-400 transition-all group-hover:translate-x-1">
                        {hasPreview
                          ? t('channels.preview', 'Preview')
                          : t('channels.explore', 'Entdecken')}
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </>
              );

              const cardClasses = "group relative w-full h-full rounded-2xl border border-border overflow-hidden transition-all duration-200 hover:shadow-lg p-6 sm:p-8 block text-left";

              return (
                <motion.div
                  key={book.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: index * 0.08 }}
                  whileHover={{ y: -4, scale: 1.01 }}
                  className="w-full sm:w-72 lg:w-80 cursor-pointer"
                >
                  {hasPreview ? (
                    <button
                      onClick={() => handleBookClick(book)}
                      className={`${cardClasses} cursor-pointer`}
                    >
                      {cardContent}
                    </button>
                  ) : (
                    <Link
                      href={
                        book.slug
                          ? `/channels/${book.channelName}/${book.slug}`
                          : `/channels/${book.channelName}`
                      }
                      className={cardClasses}
                    >
                      {cardContent}
                    </Link>
                  )}
                </motion.div>
              );
            })}
          </div>

        ) : null}


        {/* CTA */}
        <div className="text-center">
          <Link href={channelsHref}>
            <Button variant="nav" size="lg" className="rounded-full px-7 py-3">
              {t('channels.teaser.viewAll', 'Explore All Channels')}
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </Link>
        </div>
      </div>

      {/* PDF Viewer Modal for featured book preview */}
      {selectedBook && (
        <PDFViewerModal
          visible={!!selectedBook}
          pdfUrl={selectedBook.publicPdfUrl}
          bookTitle={selectedBook.bookTitle}
          rightPanel={
            <FeaturedBookPreviewPanel
              bookTitle={selectedBook.bookTitle}
              seoDescription={selectedBook.seoDescription}
              audioUrl={selectedBook.publicAudioUrl}
              locale={selectedBook.locale}
              platformLinks={selectedBook.platformLinks}
              seoKeywords={selectedBook.seoKeywords}
            />
          }
          onClose={handleCloseModal}
        />
      )}
    </section>
  );
}
