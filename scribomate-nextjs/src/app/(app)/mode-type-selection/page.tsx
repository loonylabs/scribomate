'use client';

/**
 * Mode Selection Page
 *
 * Allows user to choose creation mode:
 * - Story Spark: Quick story generation (only for children's books)
 * - Whiteboard: Creative brainstorming with AI
 * - Book Wizard: Classic structured approach (admin-only)
 *
 * Book type selection is shown first, with "Children's Book" pre-selected.
 * Story Spark is disabled for non-children's book types.
 * Book Wizard is gated behind isAdmin.
 */

import React, { useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Lightbulb, Wand2, Loader2, Sparkles } from 'lucide-react';
import type { BookLanguage } from '@/types/ScribomateBookData';
import { ScreenLayout } from '@/components/layout';
import { BookTypeSelector, BetaGuard, StepProgressIndicator, HeroSelectionCard } from '@/components/shared';
import { useCreatorFlowSteps, CREATOR_FLOW_STEP_INDICES } from '@/lib/constants/creatorFlow.constants';
import type { BookType } from '@/shared/config/book-types.config';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { BookSyncService } from '@/lib/services/bookSync.service';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { useFirstVisitTour } from '@/lib/hooks/judy';

// Mode theme colors mirror the mockup palette
const MODE_THEMES = {
  mira: { accent: '#7c3aed', tint: 'rgba(167, 139, 250, 0.14)' },
  whiteboard: { accent: '#ff8c42', tint: 'rgba(255, 140, 66, 0.14)' },
  wizard: { accent: '#8b5cf6', tint: 'rgba(139, 92, 246, 0.10)' },
} as const;

function ModeSelectionContent() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const existingBookId = searchParams?.get('bookId') ?? null;
  const toast = useToast();
  const { setActiveBook, syncFromServer } = useScribomateBookStorage();
  const { isAdmin } = useUserRole();
  const steps = useCreatorFlowSteps();

  useFirstVisitTour('mode-type-selection');

  const [isCreating, setIsCreating] = useState(false);
  const isCreatingRef = useRef(false);

  // Book type selection - defaults to children's book
  const [selectedBookType, setSelectedBookType] = useState<BookType>('childrens_book');

  // Mira Cards is only available for children's books (Story Spark removed in mira-cards cleanup)
  const isMiraCardsEnabled = selectedBookType === 'childrens_book';

  const handleModeSelect = async (mode: 'whiteboard' | 'book-creator' | 'mira-cards') => {
    if (isCreatingRef.current) {
      logger.debug('Duplicate call prevented by ref guard', { context: 'ModeSelection' });
      return;
    }
    isCreatingRef.current = true;
    setIsCreating(true);

    // The `mode` value also doubles as a URL token below, but `creationMode`
    // in book_data uses the canonical short form. Map at the boundary so the
    // persisted marker is consistent with what the Mira initiate route writes
    // post-pipeline.
    const creationMode = mode === 'mira-cards' ? 'mira' : mode;

    try {
      const timestamp = new Date().toISOString().split('T')[0];
      const bookLanguage: BookLanguage = i18n.language?.toLowerCase().startsWith('de') ? 'de' : 'en';

      let bookId: string;

      if (existingBookId) {
        const existing = await BookSyncService.fetchBook(existingBookId);
        if (!existing) {
          throw new Error(`Book ${existingBookId} not found`);
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const existingData = existing.book_data as any;
        const mergedBookData = {
          ...existingData,
          book: {
            ...(existingData?.book ?? {}),
            language: existingData?.book?.language ?? bookLanguage,
            bookType: selectedBookType,
            creationMode,
          },
        };
        await BookSyncService.updateBook(existingBookId, { bookData: mergedBookData });
        await BookSyncService.activateBook(existingBookId);
        await setActiveBook(existingBookId);
        await syncFromServer(existingBookId);
        bookId = existingBookId;
        logger.debug('Updated existing book', { context: 'ModeSelection', metadata: { bookId } });
      } else {
        const initialBookData = {
          book: {
            language: bookLanguage,
            bookType: selectedBookType,
            creationMode,
          },
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const newBook = await BookSyncService.createBook(`New Book ${timestamp}`, initialBookData as any, {});
        await BookSyncService.activateBook(newBook.id);
        await setActiveBook(newBook.id);
        await syncFromServer(newBook.id);
        bookId = newBook.id;
        logger.debug('Created new book', { context: 'ModeSelection', metadata: { bookId } });

        // Back from the next page must return here WITH this book, or picking
        // again creates a second empty one (found 2026-10-15: whiteboard → Back
        // → switch to "Roman" → whiteboard). Rewritten in place: router.replace
        // would navigate before the push below.
        window.history.replaceState(null, '', `/mode-type-selection?bookId=${bookId}`);
      }

      if (mode === 'mira-cards') {
        router.push(`/mira-cards?bookId=${bookId}`);
      } else if (mode === 'whiteboard') {
        router.push(`/whiteboard?bookId=${bookId}`);
      } else {
        router.push(`/book-creator?bookId=${bookId}`);
      }
    } catch (error) {
      logger.error('Failed to start mode', { context: 'ModeSelection', error: String(error) });
      toast.error(t('modeTypeSelection.createError', 'Failed to create book. Please try again.'));
      isCreatingRef.current = false;
    } finally {
      setIsCreating(false);
    }
  };

  const accentTextColor = 'var(--color-violet-ink)';

  return (
    <ScreenLayout withFooter={false} scrollable>
      <div className="relative z-10 min-h-full bg-paper-pattern">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
          <StepProgressIndicator
            steps={steps}
            currentStep={CREATOR_FLOW_STEP_INDICES.MODE_TYPE_SELECTION}
          />

          {/* Header — Authors-Workspace serif headline + italic dek */}
          <div className="mt-5 mb-5">
            <h1 className="font-serif font-medium text-3xl sm:text-4xl leading-tight tracking-tight text-text-primary">
              {t('modeTypeSelection.title', 'Wähle deinen')}{' '}
              <span className="italic" style={{ color: accentTextColor }}>
                {t('modeTypeSelection.accent', 'Ausgangspunkt.')}
              </span>
            </h1>
            <p className="mt-2 font-serif italic text-sm sm:text-base leading-relaxed text-text-secondary max-w-md">
              {t('modeTypeSelection.dek', 'Zwei Wege — eine schnelle Geschichte oder deine persönliche im Brainstorming mit genau der Hilfe, die du dir wünschst.')}
            </p>
          </div>

          {/* Book Type Selector */}
          <div className="mb-5">
            <BookTypeSelector
              selected={selectedBookType}
              onSelect={setSelectedBookType}
              disabled={isCreating}
              variant="warm"
            />
          </div>

          {/* Hero Tiles — landscape, stacked (matches Strategy pages) */}
          <div className="flex flex-col gap-3">
            {/* Story Spark removed in mira-cards cleanup — replaced by Mira Cards tile below */}

            {/* Mira Cards */}
            <div className="relative group" data-tour="mode-selection-mira-cards">
              <HeroSelectionCard
                title={t('miraCards.modeSelection.title', 'Mira Cards')}
                blurb={t('miraCards.modeSelection.blurb', 'Tägliches Karten-Ritual + Geschichten aus deinem Deck')}
                icon={Sparkles}
                features={[
                  t('miraCards.modeSelection.feature1', 'Karten sammeln'),
                  t('miraCards.modeSelection.feature2', 'Geschichten erzählen'),
                  t('miraCards.modeSelection.feature3', 'kostenlos'),
                ]}
                accentColor={MODE_THEMES.mira.accent}
                tintColor={MODE_THEMES.mira.tint}
                badge="NEU"
                variant="landscape"
                onPress={() => handleModeSelect('mira-cards')}
                isLoading={isCreating}
                disabled={!isMiraCardsEnabled}
              />
              {!isMiraCardsEnabled && (
                <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 translate-y-full opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-10">
                  <div className="bg-panel text-text-primary text-xs px-3 py-2 rounded-lg shadow-lg whitespace-nowrap border border-border">
                    {t('modeTypeSelection.miraCardsOnlyChildrens', 'Mira Cards ist nur für Kinderbücher verfügbar')}
                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-panel border-l border-t border-border rotate-45" />
                  </div>
                </div>
              )}
            </div>

            {/* Whiteboard */}
            <HeroSelectionCard
              title={t('whiteboard.modeCard.title', 'Whiteboard')}
              blurb={t('modeTypeSelection.whiteboard.blurb', 'Deine persönliche Geschichte — gemeinsam entwickelt.')}
              icon={Lightbulb}
              features={[
                t('modeTypeSelection.whiteboard.feature1', 'assistiertes Brainstorming'),
                t('modeTypeSelection.whiteboard.feature2', 'deine eigene Geschichte'),
              ]}
              accentColor={MODE_THEMES.whiteboard.accent}
              tintColor={MODE_THEMES.whiteboard.tint}
              variant="landscape"
              onPress={() => handleModeSelect('whiteboard')}
              isLoading={isCreating}
            />

            {/* Book Wizard (Admin only) */}
            {isAdmin && (
              <HeroSelectionCard
                title={t('bookCreator.modeCard.title', 'Book Wizard')}
                blurb={t('modeTypeSelection.wizard.blurb', 'Klassischer Buch-Wizard — Schritt für Schritt durch alle Felder.')}
                icon={Wand2}
                features={[
                  t('modeTypeSelection.wizard.feature1', 'tiefe Kontrolle'),
                  t('modeTypeSelection.wizard.feature2', 'alle Optionen'),
                ]}
                accentColor={MODE_THEMES.wizard.accent}
                tintColor={MODE_THEMES.wizard.tint}
                variant="landscape"
                onPress={() => handleModeSelect('book-creator')}
                isLoading={isCreating}
              />
            )}
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}

function LoadingFallback() {
  return (
    <ScreenLayout>
      <div className="p-8 min-h-full flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
        <p className="mt-4 text-text-secondary">Loading...</p>
      </div>
    </ScreenLayout>
  );
}

export default function ModeSelectionPage() {
  return (
    <BetaGuard>
      <Suspense fallback={<LoadingFallback />}>
        <ModeSelectionContent />
      </Suspense>
    </BetaGuard>
  );
}
