'use client';

/**
 * MiraReaderInfoTab — first sidepanel tab on the Mira-Cards Reader surface
 *
 * Forked from the deleted StorySparkInfoTab (commit 3d456bf97). Same
 * structure: story-meta (mode badge, chapter/word counts, reading time,
 * age group) + the mira-seed-derived pitch + protagonist card from
 * `cnt_entities` via `useBookCharacters`.
 *
 * The `seed` data comes through `viewModel.pitch` / `viewModel.mode`,
 * which `useStoryReaderData` reads from `book_data.book.miraSeed`
 * (with a `sparkSeed` legacy-fallback).
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, BookOpen, Clock, Users } from 'lucide-react';
import { useBookCharacters } from '@/lib/hooks/useBookCharacters';
import type {
  StoryReaderViewModel,
  StoryReaderMode,
} from '@/components/shared/StoryReader/StoryReader.types';

const WORDS_PER_MINUTE = 150;

export interface MiraReaderInfoTabProps {
  viewModel: StoryReaderViewModel;
  bookMeta: Record<string, unknown> | null;
  locale: 'de' | 'en';
}

export function MiraReaderInfoTab({ viewModel, bookMeta, locale }: MiraReaderInfoTabProps) {
  const { t } = useTranslation();
  const { characters } = useBookCharacters(viewModel.bookId);

  const totalWords = viewModel.sections.reduce((sum, s) => sum + (s.wordCount ?? 0), 0);
  const readingTimeMin = Math.max(1, Math.round(totalWords / WORDS_PER_MINUTE));
  const targetAgeGroup = readAgeGroup(bookMeta);
  const protagonist =
    characters && characters.length > 0
      ? (characters.find((c) => c.isProtagonist) ?? characters[0])
      : null;

  const modeLabel = readModeLabel(viewModel.mode, t, locale);

  return (
    // pb-16 keeps the last meta block clear of the mobile
    // ExportStudioBottomSheet peek button.
    <div className="flex flex-col h-full overflow-y-auto pb-16 lg:pb-0">
      {/* Header */}
      <div className="px-5 pt-5 pb-3 border-b border-border">
        {modeLabel && (
          <div className="inline-flex items-center gap-1.5 text-[9px] tracking-[0.25em] uppercase font-semibold text-violet-500 mb-2">
            <Sparkles className="w-3 h-3" />
            {t('storyReader.modeBadge', { lng: locale })} · {modeLabel}
          </div>
        )}
        <h2 className="font-serif italic text-xl text-text-primary leading-snug">
          {viewModel.title || t('storyReader.untitled', { lng: locale })}
        </h2>
      </div>

      {/* Meta card */}
      <div className="px-5 py-4 grid grid-cols-2 gap-3 border-b border-border">
        <MetaItem
          icon={<BookOpen className="w-3.5 h-3.5" />}
          label={t('storyReader.meta.chapters', { lng: locale })}
          value={String(viewModel.sections.length)}
        />
        <MetaItem
          icon={<Sparkles className="w-3.5 h-3.5" />}
          label={t('storyReader.meta.words', { lng: locale })}
          value={totalWords.toLocaleString()}
        />
        <MetaItem
          icon={<Clock className="w-3.5 h-3.5" />}
          label={t('storyReader.meta.readingTime', { lng: locale })}
          value={`~${readingTimeMin} ${t('storyReader.meta.readingTimeUnit', { lng: locale })}`}
        />
        {targetAgeGroup && (
          <MetaItem
            icon={<Users className="w-3.5 h-3.5" />}
            label={t('storyReader.meta.ageGroup', { lng: locale })}
            value={targetAgeGroup}
          />
        )}
      </div>

      {/* Mira seed: derived pitch (the LLM-woven 1-sentence story idea). */}
      {viewModel.pitch && (
        <div className="px-5 py-4 border-b border-border">
          <div className="text-[9px] tracking-[0.2em] uppercase text-text-muted font-semibold mb-2">
            {t('storyReader.info.seed', { lng: locale })}
          </div>
          <p className="font-serif italic text-sm text-text-secondary leading-relaxed">
            "{viewModel.pitch}"
          </p>
        </div>
      )}

      {/* Protagonist */}
      {protagonist && (
        <div className="px-5 py-4 border-b border-border">
          <div className="text-[9px] tracking-[0.2em] uppercase text-text-muted font-semibold mb-2">
            {t('storyReader.info.protagonist', { lng: locale })}
          </div>
          <div className="font-serif text-base text-text-primary mb-1">
            {protagonist.name}
          </div>
          {protagonist.description && (
            <p className="text-xs text-text-muted leading-relaxed line-clamp-3">
              {protagonist.description}
            </p>
          )}
        </div>
      )}

    </div>
  );
}

function MetaItem({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-text-muted">
        {icon}
        <span className="text-[9px] tracking-[0.18em] uppercase font-semibold">
          {label}
        </span>
      </div>
      <div className="text-sm font-semibold text-text-primary">{value}</div>
    </div>
  );
}

function readAgeGroup(bookMeta: Record<string, unknown> | null): string | null {
  if (!bookMeta) return null;
  const raw = bookMeta.targetAgeGroup;
  if (typeof raw === 'string' && raw.trim().length > 0) return raw;
  return null;
}

function readModeLabel(
  mode: StoryReaderMode | undefined,
  t: ReturnType<typeof useTranslation>['t'],
  locale: 'de' | 'en',
): string | null {
  if (!mode || mode === 'whiteboard') return null;
  return t(`storyReader.modeName.${mode}`, { lng: locale });
}
