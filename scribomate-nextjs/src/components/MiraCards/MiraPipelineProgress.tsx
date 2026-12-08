'use client';

/**
 * MiraPipelineProgress — shared overlay for the running Whiteboard-Lite
 * pipeline started by Mira's Tonight or Builder mode.
 *
 * Forked from `src/components/StorySpark/SparkPipelineProgress.tsx` (which
 * gets deleted in Session 3). Both use the same `kind: 'whiteboard-full'`
 * pipeline + `whiteboardAgentMapper`, so the logic is identical.
 *
 * Three states:
 *   - running  → progress + warm Lora-italic wait-quote rotation
 *   - completed → auto-navigate to /books/[bookId]/read (Mira's reader path)
 *   - failed    → error message + "Nochmal" CTA (calls onRetry)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2, AlertCircle } from 'lucide-react';
import { usePipelineJob } from '@/lib/hooks/jobs/usePipelineJob';
import {
  whiteboardAgentMapper,
  type AgentProgressViewModel,
} from '@/lib/services/agent/whiteboardAgentMapper';
import { deriveAgentProgress } from '@/lib/services/agent/agentProgressView';
import { PipelineProgressBar } from '@/components/shared/PipelineProgressBar';

interface Props {
  pipelineId: string;
  bookId: string;
  /** Optional 1-sentence pitch the server wove. Display-only. */
  derivedPitch?: string;
  /** Called when the user clicks "Nochmal" after a failure. */
  onRetry?: () => void;
}

const WAIT_QUOTES: Record<string, { de: string[]; en: string[] }> = {
  init: {
    de: [
      'Mortimer schnürt seine Schuhe.',
      'Das Tintenfass öffnet sich leise.',
      'Mira holt ihre Schreibfeder.',
    ],
    en: [
      'Mortimer ties his shoes.',
      'An inkpot opens with a hush.',
      'Mira fetches her quill.',
    ],
  },
  story: {
    de: [
      'Figuren stellen sich vor.',
      'Der Schauplatz öffnet seine Tür.',
      'Konflikte werden abgewogen.',
      'Das Echo des Walds wird befragt.',
      'Die Stimmung sucht ihre Farbe.',
    ],
    en: [
      'Characters introduce themselves.',
      'The setting opens its door.',
      'Conflicts are being weighed.',
      'The wood is asked for its echo.',
      'The mood is choosing its colour.',
    ],
  },
  'section-writing': {
    de: [
      'Das erste Kapitel zieht ein.',
      'Eine Szene wird gelesen — und überarbeitet.',
      'Der Held tappt durchs Halbdunkel.',
      'Ein Dialog wird geprobt.',
      'Das Tempo kalibriert sich.',
    ],
    en: [
      'The first chapter sits down.',
      'A scene is read — and rewritten.',
      'The hero stumbles through half-light.',
      'A dialogue is being rehearsed.',
      'The pacing tunes itself.',
    ],
  },
  done: {
    de: ['Gleich kannst du lesen.'],
    en: ['You can read in a moment.'],
  },
};

function pickQuote(phase: string, locale: 'de' | 'en', tick: number): string {
  const bank = WAIT_QUOTES[phase] ?? WAIT_QUOTES.story!;
  const arr = bank[locale];
  if (arr.length === 0) return '';
  return arr[tick % arr.length]!;
}

export function MiraPipelineProgress({ pipelineId, bookId, derivedPitch, onRetry }: Props) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = (i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'de') as 'de' | 'en';

  const job = usePipelineJob<AgentProgressViewModel>({
    pipelineId,
    mapper: whiteboardAgentMapper,
  });

  const isCompleted = job.isCompleted;
  const isFailed = job.isFailed;
  const view = job.view;
  const { phaseLabel, percent, subProgressText } = deriveAgentProgress(
    view,
    t,
    'miraCards.pipeline.phaseNames',
  );

  // Auto-navigate to the reader as soon as the pipeline is done.
  // Mira books use the standard book-reader at `/books/[id]/read`.
  useEffect(() => {
    if (isCompleted && bookId) {
      router.replace(`/books/${bookId}/read`);
    }
  }, [isCompleted, bookId, router]);

  // Rotating wait-quote ticker — bumps every 6s, skipped on completion/failure.
  const [quoteTick, setQuoteTick] = useState(0);
  useEffect(() => {
    if (isCompleted || isFailed) return;
    const id = setInterval(() => setQuoteTick((t) => t + 1), 6_000);
    return () => clearInterval(id);
  }, [isCompleted, isFailed]);

  useEffect(() => {
    setQuoteTick(0);
  }, [view.currentPhase]);

  const currentQuote = useMemo(
    () => pickQuote(view.currentPhase, locale, quoteTick),
    [view.currentPhase, locale, quoteTick],
  );

  if (isFailed) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center">
        <AlertCircle className="w-12 h-12 mx-auto mb-4 text-red-500" />
        <h2 className="text-xl font-semibold text-text-primary mb-3">
          {locale === 'de'
            ? 'Die Geschichte konnte nicht fertig werden.'
            : 'The story could not be finished.'}
        </h2>
        {job.error && (
          <p className="text-sm text-text-muted mb-6 max-w-md mx-auto">{job.error}</p>
        )}
        {onRetry && (
          <button
            onClick={onRetry}
            className="px-6 py-3 rounded-xl bg-violet-500 text-white font-semibold hover:bg-violet-600 transition-colors"
          >
            {locale === 'de' ? '↺ Nochmal versuchen' : '↺ Try again'}
          </button>
        )}
      </div>
    );
  }

  if (isCompleted) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center">
        <Loader2 className="w-8 h-8 mx-auto mb-4 text-violet-500 animate-spin" />
        <p className="text-sm text-text-muted">
          {locale === 'de' ? 'Geschichte wird geöffnet…' : 'Opening your story…'}
        </p>
      </div>
    );
  }

  // Running
  return (
    <div className="max-w-2xl mx-auto px-6 py-16 text-center">
      <div className="relative w-16 h-16 mx-auto mb-6">
        <div className="w-16 h-16 rounded-full bg-violet-500/10 flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-violet-500 animate-spin" />
        </div>
      </div>

      <h2 className="text-2xl font-serif italic text-text-primary mb-2">
        {locale === 'de' ? 'Die Geschichte entsteht…' : 'The story is taking shape…'}
      </h2>
      <p className="text-sm text-text-secondary mb-8">
        {phaseLabel}
        {subProgressText ? ` · ${subProgressText}` : ''}
      </p>

      <div className="max-w-md mx-auto mb-8">
        <PipelineProgressBar percent={percent} gradient="violet-pink" />
        <div className="text-[10px] tracking-[0.2em] text-text-muted mt-2 uppercase">
          {percent}%
        </div>
      </div>

      {derivedPitch && (
        <p className="font-serif italic text-text-secondary text-sm max-w-md mx-auto leading-relaxed">
          „{derivedPitch}"
        </p>
      )}

      {/* Rotating wait-quote — soft cross-fade via key change */}
      <div className="mt-10 min-h-[2.5rem]">
        <p
          key={`${view.currentPhase}-${quoteTick}`}
          className="font-serif italic text-text-muted text-sm max-w-md mx-auto leading-relaxed animate-fade-in"
        >
          {currentQuote}
        </p>
      </div>

      <p className="text-xs text-text-muted mt-6">
        {locale === 'de'
          ? 'Etwa 2–3 Minuten. Du kannst die Seite offen lassen.'
          : 'About 2–3 minutes. Feel free to leave this page open.'}
      </p>
    </div>
  );
}
