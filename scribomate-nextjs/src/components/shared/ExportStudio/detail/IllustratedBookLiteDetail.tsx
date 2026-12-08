/**
 * IllustratedBookLiteDetail
 *
 * Detail view for the One-Click "Illustriertes Buch (Lite)" flow. Four
 * states driven by the pipeline progress mapper:
 *
 *   - Idle:    4-image style picker (liteFeatured set) + Generieren CTA.
 *              Pre-flight check before kickoff: if the book already has
 *              illustration data, surface a confirm-modal.
 *   - Running: Step list with spinners + overall progress bar
 *              (Story-Spark-style UX).
 *   - Done:    Read-only hint that everything is ready + suggestion to
 *              switch to Advanced for fine-tuning.
 *   - Error:   Failed-step indicator + Erneut starten CTA (only escape
 *              hatch — Lite has no per-image re-roll in v1).
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Loader2, CheckCircle, AlertCircle, Check, FileText, AudioLines } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import {
  STYLE_REFERENCES,
  getLiteFeaturedStyleReferences,
} from '@/lib/config/illustration/styleReferences.config';
import { createClient as createBrowserClient } from '@/lib/supabase/client';
import { useExportStudio } from '../ExportStudioContext';
import { useIllustratedBookLitePipelineContext } from '@/lib/hooks/illustration/IllustratedBookLitePipelineProvider';
import type { IllustrationDataPresence } from '@/lib/services/illustration/checkBookHasIllustrationData';
import { cn } from '@/lib/utils';
import { useBookCharacters } from '@/lib/hooks/useBookCharacters';
import { EstimatedCostHint } from '@/components/shared/EstimatedCostHint';
import { estimateIllustratedBookLiteRealisticCredits } from '@/lib/quota/estimators/realistic/illustratedBookLite';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================================================
// Style Picker — 4 curated cards from styleReferences.config.ts (liteFeatured)
// ============================================================================

interface LiteStylePickerProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function LiteStylePicker({ selectedId, onSelect }: LiteStylePickerProps) {
  const { t } = useTranslation();
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  const featuredStyles = useMemo(() => getLiteFeaturedStyleReferences(), []);

  useEffect(() => {
    if (featuredStyles.length === 0) return;
    const supabase = createBrowserClient();
    const filenames = featuredStyles.map((s) => s.filename);
    supabase.storage
      .from('illustration-style-references')
      .createSignedUrls(filenames, 3600)
      .then(({ data }) => {
        if (!data) return;
        const map: Record<string, string> = {};
        data.forEach((item, idx) => {
          if (item.signedUrl) map[filenames[idx]] = item.signedUrl;
        });
        setSignedUrls(map);
      });
  }, [featuredStyles]);

  if (featuredStyles.length === 0) {
    return (
      <div className="text-sm text-text-muted py-4">
        {t('exportStudio.lite.noFeaturedStyles', 'Keine Lite-Styles konfiguriert.')}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {featuredStyles.map((style) => {
        const isSelected = selectedId === style.id;
        const url = signedUrls[style.filename];
        return (
          <button
            key={style.id}
            type="button"
            onClick={() => onSelect(style.id)}
            className={cn(
              'relative rounded-xl overflow-hidden border-2 transition-all aspect-square',
              isSelected
                ? 'border-violet-500 ring-2 ring-violet-300/50'
                : 'border-border hover:border-violet-400',
            )}
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={style.description} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-highlight animate-pulse" />
            )}
            <div className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-xs font-medium px-2 py-1 text-center">
              {t(style.nameKey, style.description.split(' ').slice(0, 2).join(' '))}
            </div>
            {isSelected && (
              <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-violet-500 text-white flex items-center justify-center">
                <Check className="w-4 h-4" />
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ============================================================================
// Confirm Modal (existing illustration data → ask before overwrite)
// ============================================================================

interface ConfirmOverwriteModalProps {
  presence: IllustrationDataPresence;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmOverwriteModal({ presence, onConfirm, onCancel }: ConfirmOverwriteModalProps) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 z-[10001] bg-black/60 flex items-center justify-center p-4">
      <div className="bg-panel rounded-xl shadow-2xl max-w-md w-full p-6 border border-border">
        <h3 className="text-lg font-semibold text-text-primary mb-3">
          {t('exportStudio.lite.confirmTitle', 'Bestehende Daten überschreiben?')}
        </h3>
        <p className="text-sm text-text-secondary mb-4">
          {t(
            'exportStudio.lite.confirmBody',
            'Du hast bereits Inhalte aus dem Erweitert-Modus. Lite generiert alles neu und überschreibt:',
          )}
        </p>
        <ul className="text-sm text-text-secondary mb-6 space-y-1 ml-4 list-disc">
          {presence.characterCount > 0 && (
            <li>{t('exportStudio.lite.confirmCharacters', '{{n}} Charaktere', { n: presence.characterCount })}</li>
          )}
          {presence.charactersWithImageCount > 0 && (
            <li>{t('exportStudio.lite.confirmCharImages', '{{n}} Charakter-Bilder', { n: presence.charactersWithImageCount })}</li>
          )}
          {presence.momentCount > 0 && (
            <li>{t('exportStudio.lite.confirmMoments', '{{n}} Moments', { n: presence.momentCount })}</li>
          )}
          {presence.momentsWithImageCount > 0 && (
            <li>{t('exportStudio.lite.confirmSectionImages', '{{n}} Section-Bilder', { n: presence.momentsWithImageCount })}</li>
          )}
        </ul>
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" onClick={onCancel}>
            {t('common.cancel', 'Abbrechen')}
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {t('exportStudio.lite.confirmProceed', 'Trotzdem fortfahren')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Detail — main state machine
// ============================================================================

export function IllustratedBookLiteDetail() {
  const { t } = useTranslation();
  const { bookId, reloadBookData, setActiveView, chapters, bookLanguage } = useExportStudio();
  // Shared pipeline state with the Card status icon — see provider docs.
  const pipeline = useIllustratedBookLitePipelineContext();
  // Real character count from cnt_book_entities (not book_data.illustration —
  // that's empty until the user has actually run the illustration flow, and
  // we want the estimate BEFORE the run starts).
  const { characters: bookCharacters } = useBookCharacters(bookId);
  const locale: 'de' | 'en' = bookLanguage === 'en' ? 'en' : 'de';
  const estimatedCredits = estimateIllustratedBookLiteRealisticCredits({
    characterCount: bookCharacters?.length,
    sectionCount: chapters.length,
  });

  const [selectedStyleId, setSelectedStyleId] = useState<string | null>(null);
  const [presence, setPresence] = useState<IllustrationDataPresence | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Default-select first liteFeatured style (so Generieren is enabled by default).
  useEffect(() => {
    if (selectedStyleId) return;
    const first = STYLE_REFERENCES.find((s) => s.liteFeatured);
    if (first) setSelectedStyleId(first.id);
  }, [selectedStyleId]);

  // When the Lite pipeline completes, force a refresh of the in-memory
  // bookData (via context). The pipeline writes to `cnt_books.book_data` on
  // the server, but `useIllustrationExport`'s local state was loaded once at
  // Studio mount and is now stale — that's why the PDF tab looks empty
  // immediately after the pipeline finishes, and why toggling to Advanced
  // would re-trigger extraction (Advanced reads the stale `isStarted=false`
  // before its setSimpleMode handler fires `startIllustrationFlow`).
  // reloadBookData re-fetches book_data and bumps the loadAuxData reload key,
  // which propagates the new illustration.characters[] + sections.moments[]
  // into the Studio's render path.
  const completedTriggerRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!pipeline.isCompleted || !pipeline.pipelineId) return;
    if (completedTriggerRef.current === pipeline.pipelineId) return;
    completedTriggerRef.current = pipeline.pipelineId;
    void reloadBookData();
  }, [pipeline.isCompleted, pipeline.pipelineId, reloadBookData]);

  const handleStartClick = async () => {
    if (!selectedStyleId) return;
    setSubmitError(null);

    // Pre-flight check — only trigger the confirm-modal when the user has
    // actually invested in Advanced-mode work (images / discovered moments).
    // Bare cnt_book_entities rows are auto-created by Story-Spark / Whiteboard
    // and don't count as "user data Lite would destroy".
    try {
      const res = await apiFetch(`/api/ai/illustration/illustrated-book-lite/preflight?bookId=${encodeURIComponent(bookId)}`,
      );
      if (res.ok) {
        const json = (await res.json()) as { data: IllustrationDataPresence };
        const hasUserInvestment =
          json.data.charactersWithImageCount > 0 ||
          json.data.momentCount > 0 ||
          json.data.momentsWithImageCount > 0;
        if (hasUserInvestment) {
          setPresence(json.data);
          setShowConfirm(true);
          return;
        }
      }
    } catch {
      // Pre-flight failure → fall through to start without modal
    }
    await actuallyStart(false);
  };

  const actuallyStart = async (confirmed: boolean) => {
    if (!selectedStyleId) return;
    try {
      await pipeline.start({ bookId, styleId: selectedStyleId, confirmedOverwrite: confirmed });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    }
  };

  // ---------------------------------------------------------------------
  // Render branches by pipeline phase
  // ---------------------------------------------------------------------

  const phase = pipeline.progress.currentPhase;
  const isRunning = phase === 'load' || phase === 'characters' || phase === 'character-images' || phase === 'sections';

  // Error
  if (phase === 'error' || pipeline.isFailed) {
    return (
      <div className="p-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <AlertCircle className="w-6 h-6 text-red-500" />
          <h2 className="text-lg font-semibold text-text-primary">
            {t('exportStudio.lite.errorTitle', 'Pipeline fehlgeschlagen')}
          </h2>
        </div>
        {pipeline.progress.failedStep && (
          <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-3 mb-4">
            <p className="font-medium text-red-700 dark:text-red-300">
              {pipeline.progress.failedStep.id}
            </p>
            <p className="text-sm text-red-600 dark:text-red-400 mt-1">
              {pipeline.progress.failedStep.error}
            </p>
          </div>
        )}
        <Button variant="cta" onClick={() => actuallyStart(true)}>
          {t('exportStudio.lite.errorRestart', 'Erneut starten')}
        </Button>
      </div>
    );
  }

  // Done
  if (phase === 'done' && pipeline.isCompleted) {
    return (
      <div className="p-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <CheckCircle className="w-6 h-6 text-green-500" />
          <h2 className="text-lg font-semibold text-text-primary">
            {t('exportStudio.lite.doneTitle', 'Illustriertes Buch ist bereit')}
          </h2>
        </div>
        <p className="text-sm text-text-secondary mb-6">
          {t(
            'exportStudio.lite.doneBody',
            'Alle Charaktere, Moments und Bilder wurden generiert. Weiter mit:',
          )}
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Button variant="cta" onClick={() => setActiveView('pdf')}>
            <FileText className="w-4 h-4" />
            {t('exportStudio.lite.doneCTAPdf', 'PDF exportieren')}
          </Button>
          <Button variant="nav" onClick={() => setActiveView('book-audio')}>
            <AudioLines className="w-4 h-4" />
            {t('exportStudio.lite.doneCTAAudio', 'Hörbuch erstellen')}
          </Button>
        </div>
      </div>
    );
  }

  // Running
  if (isRunning) {
    return (
      <div className="p-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <Loader2 className="w-6 h-6 text-violet-500 animate-spin" />
          <h2 className="text-lg font-semibold text-text-primary">
            {t('exportStudio.lite.runningTitle', 'Wird erstellt…')}
          </h2>
        </div>

        {/* Progress bar */}
        <div className="mb-6">
          <div className="flex justify-between text-xs text-text-muted mb-1">
            <span>
              {t('exportStudio.lite.step', 'Schritt {{n}}/{{total}}', {
                n: pipeline.progress.currentStepNumber,
                total: pipeline.progress.totalSteps,
              })}
            </span>
            <span>{pipeline.progress.generationProgress}%</span>
          </div>
          <div className="h-2 bg-highlight rounded-full overflow-hidden">
            <div
              className="h-full bg-violet-500 transition-all duration-500"
              style={{ width: `${pipeline.progress.generationProgress}%` }}
            />
          </div>
        </div>

        {/* Step list */}
        <ul className="space-y-2">
          {pipeline.progress.steps.map((step) => (
            <li
              key={step.id}
              className="flex items-center gap-3 p-2 rounded-md bg-panel border border-border"
            >
              {step.status === 'running' && (
                <Loader2 className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
              )}
              {step.status === 'completed' && (
                <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
              )}
              {step.status === 'failed' && (
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              )}
              {step.status === 'pending' && (
                <div className="w-4 h-4 rounded-full border-2 border-text-muted shrink-0" />
              )}
              <span className="text-sm text-text-primary">{step.label}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Idle
  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-2">
        <Sparkles className="w-6 h-6 text-violet-500" />
        <h2 className="text-lg font-semibold text-text-primary">
          {t('exportStudio.lite.idleTitle', 'Illustriertes Buch (Lite)')}
        </h2>
      </div>
      <p className="text-sm text-text-secondary mb-6">
        {t(
          'exportStudio.lite.idleBody',
          'Wähle einen Stil und wir generieren automatisch Charaktere, Moments und Bilder.',
        )}
      </p>

      <h3 className="text-sm font-medium text-text-primary mb-3">
        {t('exportStudio.lite.stylePickerLabel', 'Stil wählen')}
      </h3>
      <LiteStylePicker selectedId={selectedStyleId} onSelect={setSelectedStyleId} />

      {submitError && (
        <div className="mt-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-3">
          <p className="text-sm text-red-700 dark:text-red-300">{submitError}</p>
        </div>
      )}

      <div className="mt-6 flex items-center justify-end gap-3">
        <EstimatedCostHint credits={estimatedCredits} locale={locale} />
        <Button
          variant="cta"
          onClick={handleStartClick}
          disabled={!selectedStyleId}
        >
          {t('exportStudio.lite.startCta', 'Generieren')}
        </Button>
      </div>

      {showConfirm && presence && (
        <ConfirmOverwriteModal
          presence={presence}
          onConfirm={() => {
            setShowConfirm(false);
            void actuallyStart(true);
          }}
          onCancel={() => setShowConfirm(false)}
        />
      )}
    </div>
  );
}
