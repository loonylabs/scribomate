'use client';

import React, { useEffect, useRef } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { MaterialSheet, Stamp, AtelierEyebrow, InkLink } from '@/design-system/atelier';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { formatRelativeTime } from '@/lib/utils/date';
import { TTS_NARRATION_WPM } from '@/lib/config/whiteboard-story/word-count.config';
import type { BookSummary } from '@/lib/services/bookSync.service';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useOfflineBookStatus } from '@/lib/hooks/pwa/useOfflineBookStatus';
import { useOfflineReadStatus } from '@/lib/hooks/pwa/useOfflineReadStatus';
import { useToast } from '@/lib/hooks/useToast';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { useActivePipelineForBook } from '@/lib/hooks/jobs/useActivePipelineForBook';
import { usePipelineJob } from '@/lib/hooks/jobs/usePipelineJob';
import {
  whiteboardAgentMapper,
  type AgentProgressViewModel,
} from '@/lib/services/agent/whiteboardAgentMapper';
import { deriveAgentProgress } from '@/lib/services/agent/agentProgressView';
import { apiEvents } from '@/lib/services/api.events';
import { HeroPipelineRow } from './HeroPipelineRow';

interface AtelierBookHeroProps {
  book: BookSummary;
  /** First sentence of section 1, optional — shown truncated */
  firstSentence?: string;
  /** Main protagonist's name, optional */
  protagonistName?: string;
}

const QUOTE_MAX = 88;

function truncateSentence(s: string): string {
  if (s.length <= QUOTE_MAX) return s;
  return s.slice(0, QUOTE_MAX).replace(/[ ,;:.\-]+$/, '') + '…';
}

function stampParts(dateString: string, locale: string): { day: string; month: string; year: string } {
  const date = new Date(dateString);
  const day = String(date.getDate()).padStart(2, '0');
  const month = new Intl.DateTimeFormat(locale, { month: 'short' })
    .format(date)
    .replace('.', '')
    .toUpperCase();
  const year = String(date.getFullYear());
  return { day, month, year };
}

export function AtelierBookHero({ book, firstSentence, protagonistName }: AtelierBookHeroProps) {
  const { t, i18n } = useTranslation();
  const tPwa = usePwaT();
  const { activateAndNavigate } = useActivateAndNavigate();
  const { isOnline } = useOnlineStatus();
  const { isDownloaded } = useOfflineBookStatus(book.id);
  const { isReadable } = useOfflineReadStatus(book.id);
  const toast = useToast();
  const offlineBlocked = !isOnline && !isDownloaded && !isReadable;

  // ── Live pipeline progress (Mira / Whiteboard book being generated) ──────
  // A book that is still generating floats to the top of "recent" (sorted by
  // last_modified_at) and lands here as the hero — usually with an empty title
  // and no metadata yet. Detect an in-flight pipeline and surface a progress
  // row instead. usePipelineJob tolerates a null id (no-op until resolved).
  const { activePipelineId } = useActivePipelineForBook(book.id);
  const pipelineJob = usePipelineJob<AgentProgressViewModel>({
    pipelineId: activePipelineId,
    mapper: whiteboardAgentMapper,
  });
  const isGenerating =
    Boolean(activePipelineId) && !pipelineJob.isCompleted && !pipelineJob.isFailed;
  const progress = deriveAgentProgress(pipelineJob.view, t);

  // On completion, refresh the dashboard list (fires bookListChanged, which
  // AtelierDashboard already listens for) so the hero flips back to its
  // finished form with the now-present title + metadata. Fire once.
  const notifiedRef = useRef(false);
  useEffect(() => {
    if (pipelineJob.isCompleted && !notifiedRef.current) {
      notifiedRef.current = true;
      apiEvents.emit('bookListChanged', { action: 'updated', bookId: book.id });
    }
  }, [pipelineJob.isCompleted, book.id]);

  // While generating, book.title is unreliable: it can be empty OR a raw
  // seed/prompt fragment ("[BLOCK 1] Erzähl-Auftrag …", "narration brief") that the pipeline
  // parks there mid-run. The polished title is only written on completion.
  // So always show the mode-aware headline while generating — never book.title.
  const titleNode: React.ReactNode = isGenerating
    ? generatingHeadline(t, book.creation_mode, book.kid_name)
    : book.title;

  const typeLabel = book.book_type ? t(`bookManagement.bookTypes.${book.book_type}`) : null;
  const ageLabel = book.target_age_group ? `${book.target_age_group} J.` : null;
  const eyebrowSecondary = [typeLabel?.toUpperCase(), ageLabel].filter(Boolean).join(' · ');

  const words = book.total_word_count ?? 0;
  const ttsMinutesRaw = words > 0 ? Math.round(words / TTS_NARRATION_WPM) : 0;
  const durationLabel = words > 0
    ? ttsMinutesRaw >= 60
      ? t('atelier.hero.duration.full', { h: Math.floor(ttsMinutesRaw / 60), m: ttsMinutesRaw % 60 })
      : t('atelier.hero.duration.minutesOnly', { m: ttsMinutesRaw })
    : null;

  const lastEdit = formatRelativeTime(book.last_modified_at, t, i18n.language);
  const stamp = stampParts(book.last_modified_at, i18n.language || 'de');
  const quote = firstSentence ? truncateSentence(firstSentence.trim()) : null;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
      className="mx-auto max-w-[480px] px-5 mt-1"
    >
      <MaterialSheet className="relative px-6 pt-5 pb-5" tilt={-0.5}>
        {/* Stamp top right */}
        <motion.div
          initial={{ opacity: 0, scale: 1.4, rotate: 18 }}
          animate={{ opacity: 1, scale: 1, rotate: 3 }}
          transition={{
            type: 'spring',
            stiffness: 90,
            damping: 12,
            delay: 0.3,
          }}
          className="absolute"
          style={{ top: 14, right: 14 }}
        >
          <Stamp day={stamp.day} month={stamp.month} year={stamp.year} />
        </motion.div>

        {/* Eyebrows */}
        <AtelierEyebrow className="mb-1">
          {t('atelier.eyebrow.lastWritten')}
        </AtelierEyebrow>
        {eyebrowSecondary && (
          <AtelierEyebrow tone="text2" className="mb-2.5">
            {eyebrowSecondary}
          </AtelierEyebrow>
        )}

        {/* Title + Protagonist */}
        <div style={{ paddingRight: 68 }}>
          <h1
            className="font-serif font-medium text-text-primary"
            style={{
              fontSize: 26,
              lineHeight: 1.06,
              letterSpacing: '-0.02em',
              textWrap: 'balance' as React.CSSProperties['textWrap'],
            }}
          >
            {titleNode}
          </h1>
          {!isGenerating && protagonistName && (
            <div
              className="font-serif italic text-text-secondary mt-1"
              style={{ fontSize: 14 }}
            >
              {/* Render the templated phrase with the protagonist highlighted */}
              {renderProtagonistPhrase(t('atelier.hero.protagonistWith', { name: protagonistName }), protagonistName)}
            </div>
          )}
        </div>

        {/* Words + Audio + first sentence — hidden while the book is still
            being generated (no metadata yet); the progress row stands in. */}
        {!isGenerating && (
          <>
            <motion.div
              layout
              className="flex items-baseline justify-between gap-2 mt-3.5 pt-2.5 font-serif italic text-text-muted"
              style={{
                borderTop: '1px dotted rgba(146,130,141,.45)',
                fontSize: 12,
              }}
            >
              <span>
                {words.toLocaleString(i18n.language || 'de-DE')} {t('atelier.hero.wordsLabel')}
                {durationLabel && (
                  <>
                    {' '}
                    <span style={{ color: 'rgba(146,130,141,.55)' }}>·</span> ≈ {durationLabel} {t('atelier.hero.audioSuffix')}
                  </>
                )}
              </span>
              {lastEdit && <span style={{ flexShrink: 0 }}>{lastEdit}</span>}
            </motion.div>

            {/* First sentence with typewriter reveal */}
            {quote && (
              <StoryQuote quote={quote} />
            )}
          </>
        )}

        {isGenerating ? (
          /* Live progress row replaces the continue affordance */
          <div
            className="pt-2.5"
            style={{ borderTop: '1px solid var(--color-border-subtle)' }}
          >
            <HeroPipelineRow
              phaseLabel={progress.phaseLabel}
              percent={progress.percent}
              subProgressText={progress.subProgressText}
            />
          </div>
        ) : (
          /* Continue */
          <motion.div
            layout
            className="flex items-center justify-between pt-2.5"
            style={{ borderTop: '1px solid var(--color-border-subtle)' }}
          >
            <InkLink
              size="lg"
              className={offlineBlocked ? 'opacity-50 cursor-not-allowed' : undefined}
              ariaLabel={offlineBlocked ? tPwa('pwa.offline.disabled.bookNotDownloaded') : undefined}
              onClick={() => {
                if (offlineBlocked) {
                  toast.warning(tPwa('pwa.offline.disabled.bookNotDownloaded'));
                  return;
                }
                activateAndNavigate(book.id, book);
              }}
            >
              {t('atelier.hero.continueWriting')}
            </InkLink>
            <span
              className="font-serif italic text-violet-ink"
              style={{ fontSize: 20 }}
              aria-hidden="true"
            >
              ›
            </span>
          </motion.div>
        )}
      </MaterialSheet>
    </motion.div>
  );
}

// Highlights the protagonist's name typographically within the i18n phrase.
function renderProtagonistPhrase(phrase: string, name: string): React.ReactNode {
  const idx = phrase.indexOf(name);
  if (idx === -1) return phrase;
  return (
    <>
      {phrase.slice(0, idx)}
      <span className="text-violet-ink">{name}</span>
      {phrase.slice(idx + name.length)}
    </>
  );
}

// Mode-aware headline shown while a still-untitled book is generating.
// Mira books address the child by name when known; the name is highlighted
// the same way the protagonist phrase is. The i18n value must NOT contain
// markdown — emphasis comes from renderProtagonistPhrase's span.
function generatingHeadline(
  t: TFunction,
  creationMode: BookSummary['creation_mode'],
  kidName: string | null,
): React.ReactNode {
  if (creationMode === 'mira') {
    const name = kidName?.trim();
    if (name) {
      return renderProtagonistPhrase(t('atelier.hero.generating.miraNamed', { name }), name);
    }
    return t('atelier.hero.generating.mira');
  }
  return t('atelier.hero.generating.whiteboard');
}

function StoryQuote({ quote }: { quote: string }) {
  const words = quote.split(' ');

  return (
    <motion.p
      layout
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.12, // Slowed down for a calm, organic reading pace
          },
        },
      }}
      className="font-serif italic text-text-secondary"
      style={{ fontSize: 14, lineHeight: 1.55, margin: '14px 0 16px' }}
    >
      „
      {words.map((word, idx) => (
        <motion.span
          key={idx}
          variants={{
            hidden: { opacity: 0, y: 3 },
            visible: { opacity: 1, y: 0 },
          }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="inline-block"
          style={{ marginRight: '0.25em' }}
        >
          {word}
        </motion.span>
      ))}
      {`"`}
    </motion.p>
  );
}

