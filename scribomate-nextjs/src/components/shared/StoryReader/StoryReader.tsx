'use client';

/**
 * StoryReader — pure presentational chapter reader
 *
 * Editorial style: serif title, optional italic pitch, chapter-pill nav,
 * swipe gestures, prev/next footer. Datasource-agnostic — consumes a
 * `StoryReaderViewModel` produced by the caller's normalizer.
 *
 * Two surface modes via `embedded`:
 *   - `embedded={false}` (default, page surface): top bar with a back-link
 *     and outer max-w-3xl container.
 *   - `embedded={true}` (sidepanel surface): no top bar, full-width
 *     container, tighter padding — the surrounding tab already provides
 *     framing.
 */

import React, { useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChevronLeft, Headphones, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useReaderPosition } from './useReaderPosition';
import type { StoryReaderViewModel } from './StoryReader.types';

export interface StoryReaderProps {
  viewModel: StoryReaderViewModel;
  /** Hide top bar + use compact container — for sidepanel-tab embedding. */
  embedded?: boolean;
  /** Called when the user taps the back-link in the standalone top bar. */
  onBack?: () => void;
  /**
   * Optional UI-language override. When omitted the current i18n language
   * drives the labels. Whiteboard passes the book-language here so the
   * sidepanel tab matches the story's language regardless of UI locale.
   */
  locale?: 'de' | 'en';
  /**
   * When set, renders a top-right "Anhören" ("listen") link in the top bar that
   * navigates to this href (typically `/listen?bookId=...`). The caller
   * is responsible for only passing it when audio actually exists for
   * the book (otherwise the player would land on its empty-state).
   */
  audioHref?: string;
}

export function StoryReader({ viewModel, embedded = false, onBack, locale, audioHref }: StoryReaderProps) {
  const { t, i18n } = useTranslation();
  const activeLocale: 'de' | 'en' =
    locale ?? (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de');

  const totalSections = viewModel.sections.length;
  const [current, setCurrent] = useReaderPosition(viewModel.bookId, totalSections);

  const section = viewModel.sections[current];

  const totalWords = useMemo(
    () => viewModel.sections.reduce((sum, s) => sum + (s.wordCount ?? 0), 0),
    [viewModel.sections],
  );

  // Swipe navigation between chapters — 60px horizontal threshold, 30px max
  // vertical drift to ignore scrolls.
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }, []);
  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dy) > 30) return;
      if (dx <= -60) setCurrent((c) => c + 1);
      else if (dx >= 60) setCurrent((c) => c - 1);
    },
    [setCurrent],
  );

  if (totalSections === 0 || !section) {
    return (
      <div className="px-6 py-12 text-center text-text-muted">
        {t('storyReader.empty.noChapters', { lng: activeLocale })}
      </div>
    );
  }

  const canBack = current > 0;
  const canForward = current < totalSections - 1;

  // pb-16 keeps the chapter-nav (prev / next) above the mobile
  // ExportStudioBottomSheet peek button. Desktop reverts.
  const containerClass = embedded
    ? 'w-full px-4 pt-6 pb-16 lg:pb-6'
    : 'max-w-3xl mx-auto px-6 pt-8 pb-16 lg:pb-8';

  return (
    <div
      className={containerClass}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top bar — only on standalone surface. Rendered whenever EITHER a
          back-link OR an audio-link is needed; the layout shrinks gracefully
          when one side is empty. */}
      {!embedded && (onBack || audioHref) && (
        <div className="flex items-center justify-between mb-8 gap-2">
          {onBack ? (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1 text-xs tracking-[0.18em] uppercase text-text-muted hover:text-text-secondary"
            >
              <ChevronLeft className="w-4 h-4" /> {t('storyReader.topbar.home', { lng: activeLocale })}
            </button>
          ) : (
            <span />
          )}
          {audioHref && (
            <Link
              href={audioHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-mint-500/10 border border-mint-500/30 text-mint-600 dark:text-mint-400 text-xs font-bold tracking-[0.18em] uppercase hover:bg-mint-500/20 transition-colors"
            >
              <Headphones className="w-4 h-4" />
              {t('storyReader.topbar.listen', { lng: activeLocale })}
            </Link>
          )}
        </div>
      )}

      {/* Story header */}
      <div className="text-center mb-10">
        {viewModel.mode && viewModel.mode !== 'whiteboard' && (
          <div className="inline-flex items-center gap-1.5 text-[9px] tracking-[0.25em] uppercase font-semibold text-violet-500 mb-3">
            <Sparkles className="w-3 h-3" />
            {t('storyReader.modeBadge', { lng: activeLocale })}
          </div>
        )}
        <h1 className="font-serif italic text-3xl md:text-5xl text-text-primary leading-tight mb-4">
          {viewModel.title || t('storyReader.untitled', { lng: activeLocale })}
        </h1>
        {viewModel.pitch && (
          <p className="font-serif italic text-base text-text-secondary max-w-xl mx-auto leading-relaxed">
            "{viewModel.pitch}"
          </p>
        )}
        <div className="flex items-center justify-center gap-3 mt-5 text-[10px] tracking-[0.2em] uppercase text-text-muted">
          <span className="bg-highlight px-3 py-1 rounded-full border border-border font-semibold">
            {totalSections} {t('storyReader.meta.chapters', { lng: activeLocale })}
          </span>
          <span className="opacity-40">•</span>
          <span className="bg-highlight px-3 py-1 rounded-full border border-border font-semibold">
            {totalWords} {t('storyReader.meta.words', { lng: activeLocale })}
          </span>
        </div>
      </div>

      {/* Chapter pills */}
      <div className="flex flex-wrap items-center justify-center gap-2 mb-10">
        {viewModel.sections.map((s, idx) => {
          const active = idx === current;
          return (
            <button
              key={s.id}
              onClick={() => setCurrent(idx)}
              className={`px-3 py-1.5 rounded-full text-[10px] tracking-[0.15em] uppercase font-semibold transition-colors ${
                active
                  ? 'bg-violet-500 text-white shadow-md'
                  : 'bg-highlight text-text-secondary hover:bg-highlight-hover'
              }`}
            >
              {idx + 1}. {s.name}
            </button>
          );
        })}
      </div>

      {/* Section body */}
      <article className="prose prose-lg max-w-none text-text-primary font-serif leading-relaxed">
        <h2 className="font-serif italic text-2xl md:text-3xl text-text-primary mb-6 mt-0">
          {section.name}
        </h2>
        {section.content ? (
          section.content.split(/\n\s*\n/).map((para, i) => (
            <p key={i} className="mb-4 text-text-secondary leading-[1.85]">
              {para}
            </p>
          ))
        ) : (
          <p className="italic text-text-muted">
            {t('storyReader.empty.noContent', { lng: activeLocale })}
          </p>
        )}
      </article>

      {/* Bottom navigation */}
      <div className="flex items-center justify-between mt-12 pt-6 border-t border-border">
        <button
          onClick={() => canBack && setCurrent((c) => c - 1)}
          disabled={!canBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-text-secondary hover:bg-highlight-hover disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ArrowLeft className="w-4 h-4" /> {t('storyReader.nav.previous', { lng: activeLocale })}
        </button>
        <span className="text-[10px] tracking-[0.2em] uppercase text-text-muted">
          {current + 1} / {totalSections}
        </span>
        <button
          onClick={() => canForward && setCurrent((c) => c + 1)}
          disabled={!canForward}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-text-secondary hover:bg-highlight-hover disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {t('storyReader.nav.next', { lng: activeLocale })} <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
