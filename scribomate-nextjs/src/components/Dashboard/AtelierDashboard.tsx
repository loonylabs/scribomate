'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { motion, LayoutGroup } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { ActionsInk } from '@/design-system/atelier';
import { BookManagementDialog } from '@/components/shared/BookManagementDialog';
import { BookSyncService, type BookSummary } from '@/lib/services/bookSync.service';
import { apiEvents } from '@/lib/services/api.events';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { logger } from '@/lib/logging';
import { AtelierBookHero } from './AtelierBookHero';
import { AtelierRecentGallery } from './AtelierRecentGallery';
import { AtelierEmptyState } from './AtelierEmptyState';
import { InstallBanner } from '@/components/pwa/InstallBanner';
import { MiraTagesBriefSheet } from '@/components/MiraCards/MiraTagesBriefSheet';

import { apiFetch } from '@/lib/api/apiFetch';
import { useOfflineGuardedNavigate } from '@/lib/hooks/pwa/useOfflineGuardedNavigate';
interface HeroEnrichment {
  protagonistName?: string;
  firstSentence?: string;
}

export function AtelierDashboard() {
  const router = useRouter();
  const navigateGuarded = useOfflineGuardedNavigate();
  const { t } = useTranslation();
  const { activateAndNavigate } = useActivateAndNavigate();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showBookDialog, setShowBookDialog] = useState(false);
  const [heroEnrichment, setHeroEnrichment] = useState<HeroEnrichment>({});

  const fetchBooks = useCallback(async () => {
    try {
      // 4: 1 for the hero + 3 for the gallery
      const list = await BookSyncService.fetchRecentBooks(4);
      setBooks(list);
    } catch (err) {
      logger.error('Failed to fetch recent books', {
        context: 'AtelierDashboard',
        error: String(err),
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBooks();
    const unsubscribe = apiEvents.on('bookListChanged', () => {
      void fetchBooks();
    });
    return () => unsubscribe();
  }, [fetchBooks]);

  // Hero enrichment: protagonist + first sentence of section 1.
  // Both calls are optional — if they fail, the hero renders without
  // subtitle/quote (empty-state fallback).
  useEffect(() => {
    const hero = books[0];
    if (!hero) {
      setHeroEnrichment({});
      return;
    }

    let cancelled = false;

    (async () => {
      const next: HeroEnrichment = {};

      // Protagonist — role='protagonist' in the book-entity link (cnt_book_entities.role);
      // the name sits directly on the joined entity (entity.name, not entity.data.name).
      try {
        const res = await apiFetch(`/api/books/${hero.id}/entities?include=entities`);
        if (res.ok) {
          const json = (await res.json()) as {
            entities?: Array<{ role?: string; entity?: { name?: string; entityType?: string } }>;
          };
          const protagonist = json.entities?.find((e) => e.role === 'protagonist' && e.entity?.entityType === 'character');
          const name = protagonist?.entity?.name;
          if (typeof name === 'string' && name.trim()) {
            next.protagonistName = name.trim();
          }
        }
      } catch (err) {
        logger.warn('Hero protagonist fetch failed', { context: 'AtelierDashboard', error: String(err) });
      }

      // First sentence — the repository returns camelCase; sectionOrder may start at 0 or 1,
      // so sort by sectionOrder ASC and take the first one.
      try {
        const res = await apiFetch(`/api/books/${hero.id}/sections`);
        if (res.ok) {
          const json = (await res.json()) as {
            sections?: Array<{ sectionOrder?: number; selectedDraft?: { content?: string } | null }>;
          };
          const sorted = [...(json.sections ?? [])].sort(
            (a, b) => (a.sectionOrder ?? 0) - (b.sectionOrder ?? 0),
          );
          const content = sorted[0]?.selectedDraft?.content;
          if (typeof content === 'string') {
            const match = content.match(/^[^.!?]+[.!?]/);
            const sentence = match ? match[0].trim() : content.slice(0, 90).trim();
            if (sentence) next.firstSentence = sentence;
          }
        }
      } catch (err) {
        logger.warn('Hero first sentence fetch failed', { context: 'AtelierDashboard', error: String(err) });
      }

      if (!cancelled) setHeroEnrichment(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [books]);

  if (isLoading) {
    return (
      <ScreenLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
        </div>
      </ScreenLayout>
    );
  }

  const hero = books[0];
  const recents = books.slice(1, 4);
  const hasBooks = books.length > 0;

  return (
    <ScreenLayout>
      <LayoutGroup>
        {/* PWA install banner — appears once the user has visited 2+ sessions
            and the platform supports installation. Self-hides for installed
            apps, dismissed users, or unsupported browsers (e.g. iOS Chrome). */}
        <InstallBanner />
        {/* ActionsInk uses position:sticky bottom-0 to stay pinned during scroll
            and un-stick at end-of-content. flex-1 spacer pushes it to the bottom
            of the inner block on short content. Footer comes from ScreenLayout
            via the default mt-auto slot. */}
        <div className="min-h-full flex flex-col pt-2">
          <div className="flex-1 flex flex-col pb-4">
            {hasBooks ? (
              <>
                {hero && (
                  <AtelierBookHero
                    book={hero}
                    firstSentence={heroEnrichment.firstSentence}
                    protagonistName={heroEnrichment.protagonistName}
                  />
                )}
                <motion.div layout>
                  <MiraTagesBriefSheet />
                </motion.div>
                {recents.length > 0 && (
                  <motion.div layout className="mt-5">
                    <AtelierRecentGallery books={recents} />
                  </motion.div>
                )}
                <div className="flex-1" />
              </>
            ) : (
              <AtelierEmptyState />
            )}
          </div>

          {hasBooks && (
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 95, damping: 15, delay: 0.2 }}
              className="sticky bottom-0 z-10 bg-background mx-auto w-full max-w-[480px] px-7 pt-1 pb-6"
            >
              <ActionsInk
                leftLabel={t('atelier.footer.library')}
                rightLabel={t('atelier.footer.newBook')}
                onLeft={() => setShowBookDialog(true)}
                onRight={() => navigateGuarded('/mode-type-selection')}
              />
            </motion.div>
          )}
        </div>

        <BookManagementDialog
          visible={showBookDialog}
          onClose={() => setShowBookDialog(false)}
          onBookSelected={async (bookId, book) => {
            setShowBookDialog(false);
            await activateAndNavigate(bookId, book);
          }}
          ctaButtonText={t('common.continue', 'Weiter')}
          hideCtaButtonForActiveBook={false}
        />
      </LayoutGroup>
    </ScreenLayout>
  );
}

export default AtelierDashboard;
