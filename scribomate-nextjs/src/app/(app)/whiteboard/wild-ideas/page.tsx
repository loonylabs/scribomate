'use client';

import React, { useState, useMemo, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Sparkles, Loader2, Check } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { StepProgressIndicator } from '@/components/shared';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { useToast } from '@/lib/hooks/useToast';
import { whiteboardApiService } from '@/lib/services/whiteboard-api.service';
import { CREATOR_FLOW_STEP_INDICES, useCreatorFlowSteps } from '@/lib/constants/creatorFlow.constants';

import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';

/**
 * WildIdeasEntryScreen (Phase 0)
 *
 * Wild Ideas entry — Authors-Workspace style (warm parchment, Lora serif).
 * UX flow unchanged: optional constraint → generate loglines → single-select
 * → continue. Full mockup port (6 tiles + heat) deferred.
 */
function WildIdeasEntryContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const steps = useCreatorFlowSteps();

  const { isReady: isBookReady } = useBookFromUrl({
    required: true,
    redirectTo: '/',
  });

  const [constraint, setConstraint] = useState('');
  const [generatedLoglines, setGeneratedLoglines] = useState<string[]>([]);
  const [selectedLoglineIndex, setSelectedLoglineIndex] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { session, updateSession } = useWhiteboardSession();
  const { getActiveBookId, data } = useScribomateBookStorage();
  const { getSelectedModel, getTemperaturePreset, getReasoningEffort } = useModelSelection();

  const activeBookId = getActiveBookId();
  const selectedBookType = data?.book?.bookType || null;

  const aiParams = useMemo(
    () => ({
      model: getSelectedModel('whiteboard-wild-ideas'),
      temperaturePreset: getTemperaturePreset('whiteboard-wild-ideas'),
      reasoningEffort: getReasoningEffort('whiteboard-wild-ideas'),
    }),
    [getSelectedModel, getTemperaturePreset, getReasoningEffort],
  );

  if (!isBookReady) {
    return (
      <ScreenLayout>
        <div className="min-h-screen flex flex-col items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
          <p className="mt-4 font-serif italic text-text-secondary">
            {t('whiteboard.wild_ideas_entry.loading', 'Lädt …')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  const handleGenerateIdeas = async () => {
    if (!selectedBookType) {
      setError(
        t(
          'whiteboard.wild_ideas_entry.no_book_type',
          'Kein Buchtyp ausgewählt. Bitte zurückgehen und einen Buchtyp wählen.',
        ),
      );
      return;
    }

    setIsGenerating(true);
    setError(null);
    setGeneratedLoglines([]);
    setSelectedLoglineIndex(null);

    try {
      if (!activeBookId) {
        setError('Kein aktives Buch. Bitte zurück zum Whiteboard.');
        setIsGenerating(false);
        return;
      }
      const bookLanguage = (session?.bookLanguage || data?.book?.language || 'de') as 'de' | 'en';

      const response = await whiteboardApiService.generateWildIdeas({
        constraint: constraint.trim() || undefined,
        ...aiParams,
        bookId: activeBookId,
        scribomateBookData: { bookId: activeBookId },
        bookType: selectedBookType,
        bookLanguage,
      });

      setGeneratedLoglines(response.loglines || []);

      if (response.quotaInfo) {
        toast.successWithQuota(
          t('whiteboard.wild_ideas_entry.ideasGenerated', 'Wilde Ideen sind da'),
          response.quotaInfo,
        );
      }
    } catch (err) {
      setError(
        t(
          'whiteboard.wild_ideas_entry.error',
          'Ideen konnten nicht erzeugt werden. Bitte erneut versuchen.',
        ),
      );
      toast.error(
        t('whiteboard.wild_ideas_entry.error', 'Ideen konnten nicht erzeugt werden'),
      );
      logger.error('Error generating wild ideas', {
        context: 'WildIdeasEntry',
        error: String(err),
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleContinueWithIdea = async () => {
    if (selectedLoglineIndex === null || !selectedBookType) return;

    const selectedLogline = generatedLoglines[selectedLoglineIndex];

    try {
      const loglineMessage = {
        role: 'assistant' as const,
        content: selectedLogline,
        timestamp: new Date().toISOString(),
      };

      await updateSession((prev) => ({
        ...prev,
        conversationHistory: [loglineMessage],
        currentPhase: 'phase1',
        entryStrategy: 'wild_ideas',
      }));

      router.push(`/whiteboard/conversation?bookId=${activeBookId}`);
    } catch (err) {
      setError(
        t(
          'whiteboard.wild_ideas_entry.save_error',
          'Idee konnte nicht gespeichert werden. Bitte erneut versuchen.',
        ),
      );
      logger.error('Error continuing with idea', {
        context: 'WildIdeasEntry',
        error: String(err),
      });
    }
  };

  const accentTextColor = 'var(--color-violet-ink)';
  const orangeAccent = '#ff8c42';
  const orangeDark = '#c2410c';

  return (
    <ScreenLayout withFooter={false} scrollable>
      <div className="relative z-10 min-h-full bg-paper-pattern">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
          <StepProgressIndicator
            steps={steps}
            currentStep={CREATOR_FLOW_STEP_INDICES.ENTRY_SCREEN}
          />

          {/* Header */}
          <div className="mt-5 mb-5">
            <h1 className="font-serif font-medium text-3xl sm:text-4xl leading-tight tracking-tight text-text-primary">
              {t('whiteboard.wild_ideas_entry.title', 'Frische')}{' '}
              <span className="italic" style={{ color: accentTextColor }}>
                {t('whiteboard.wild_ideas_entry.accent', 'Ideen.')}
              </span>
            </h1>
            <p className="mt-2 font-serif italic text-sm sm:text-base leading-relaxed text-text-secondary max-w-md">
              {t(
                'whiteboard.wild_ideas_entry.subtitle',
                'Lass dich überraschen — radikal verschiedene Story-Konzepte aus dem Hut.',
              )}
            </p>
          </div>

          {/* Constraint input — no outer container, inset-paper inner */}
          <div className="mb-6">
            <label className="block font-serif italic text-xs text-text-muted mb-2">
              {t(
                'whiteboard.wild_ideas_entry.constraint_label',
                'Optionaler Rahmen — Thema, Setting, Stimmung',
              )}
            </label>
            <textarea
              className="w-full rounded-lg px-4 py-3 text-text-primary placeholder:text-text-muted focus:outline-none font-serif text-sm leading-relaxed resize-none"
              style={{
                background: 'var(--color-surface)',
                boxShadow:
                  'inset 0 2px 4px -2px rgba(60,40,20,0.12), inset 0 0 0 1px var(--color-border-inset)',
              }}
              placeholder={t(
                'whiteboard.wild_ideas_entry.constraint_placeholder',
                'z.B. „Eine Geschichte in einer Welt ohne Klang" oder „Thema: Verrat"',
              )}
              value={constraint}
              onChange={(e) => setConstraint(e.target.value)}
              rows={2}
            />
            <button
              onClick={handleGenerateIdeas}
              disabled={isGenerating}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-serif italic font-medium text-sm transition-colors hover:bg-[rgba(76,29,149,0.12)] disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: 'rgba(76,29,149,0.08)',
                border: '1px solid rgba(76,29,149,0.30)',
                color: 'var(--color-violet-ink)',
              }}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin not-italic" />
                  <span>
                    {t('whiteboard.wild_ideas_entry.generating', 'Werden gesucht …')}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 not-italic" />
                  <span>
                    {t(
                      'whiteboard.wild_ideas_entry.generate_button',
                      generatedLoglines.length > 0 ? 'Neu mischen' : 'Ideen finden',
                    )}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Generated loglines */}
          {generatedLoglines.length > 0 && (
            <div className="mb-5 animate-fade-in">
              <h2 className="font-serif font-medium text-xl text-text-primary mb-3">
                {t('whiteboard.wild_ideas_entry.loglines_title_pre', 'Wähle deine')}{' '}
                <span className="italic" style={{ color: orangeDark }}>
                  {t('whiteboard.wild_ideas_entry.loglines_title_accent', 'Lieblings-Idee.')}
                </span>
              </h2>

              <div className="flex flex-col gap-2 mb-5">
                {generatedLoglines.map((logline, index) => {
                  const isSelected = selectedLoglineIndex === index;
                  return (
                    <button
                      key={index}
                      onClick={() => setSelectedLoglineIndex(index)}
                      className={cn(
                        'w-full text-left p-3 sm:p-4 rounded-xl border transition-all duration-200',
                        isSelected
                          ? 'border-orange-400/60 shadow-sm'
                          : 'bg-surface border-border-subtle hover:border-orange-400/40',
                      )}
                      style={
                        isSelected
                          ? { backgroundColor: 'rgba(255, 140, 66, 0.10)' }
                          : undefined
                      }
                    >
                      <div className="flex gap-3 items-start">
                        <span
                          className={cn(
                            'font-serif font-medium text-base shrink-0',
                            isSelected ? '' : 'text-text-muted',
                          )}
                          style={isSelected ? { color: orangeDark } : undefined}
                        >
                          {(index + 1).toString().padStart(2, '0')}.
                        </span>
                        <span className="flex-1 font-serif text-sm leading-relaxed text-text-primary">
                          {logline}
                        </span>
                        {isSelected && (
                          <div
                            className="flex items-center justify-center w-5 h-5 rounded-full text-white shrink-0 mt-0.5"
                            style={{ backgroundColor: orangeAccent }}
                          >
                            <Check className="w-3 h-3" strokeWidth={2.5} />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Continue link */}
              <div className="flex items-center justify-between gap-4 mt-3">
                <span className="font-serif italic text-xs text-text-muted">
                  {selectedLoglineIndex !== null
                    ? t(
                        'whiteboard.wild_ideas_entry.selected_hint',
                        '1 Idee ausgewählt',
                      )
                    : t(
                        'whiteboard.wild_ideas_entry.select_hint',
                        'Tippe eine Idee an.',
                      )}
                </span>
                <button
                  onClick={handleContinueWithIdea}
                  disabled={selectedLoglineIndex === null}
                  className="inline-flex items-center gap-2 font-serif italic font-medium text-base pb-0.5 border-b-2 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ color: orangeDark, borderColor: orangeDark }}
                >
                  {t(
                    'whiteboard.wild_ideas_entry.continue_button',
                    'Mit dieser Idee weiter',
                  )}
                  <span className="not-italic">›</span>
                </button>
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="rounded-xl p-4 mb-5 border border-red-500/30 bg-red-500/10">
              <p className="text-red-700 dark:text-red-400 text-sm font-medium">{error}</p>
            </div>
          )}
        </div>
      </div>
    </ScreenLayout>
  );
}

function LoadingFallback() {
  return (
    <ScreenLayout>
      <div className="min-h-screen flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
        <p className="mt-4 font-serif italic text-text-secondary">Lädt …</p>
      </div>
    </ScreenLayout>
  );
}

export default function WildIdeasEntryPage() {
  return (
    <OfflineGate>
      <Suspense fallback={<LoadingFallback />}>
        <WildIdeasEntryContent />
      </Suspense>
    </OfflineGate>
  );
}
