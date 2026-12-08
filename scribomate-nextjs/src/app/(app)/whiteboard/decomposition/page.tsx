'use client';

import React, { useState, useMemo, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Plus, X, Sparkles, Loader2 } from 'lucide-react';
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
 * DecompositionEntryScreen (Phase 0)
 *
 * Authors-Workspace style refresh. UX flow unchanged: enter book/film titles
 * → extract DNA tags → select tags → synthesize seed idea → Phase 1.
 * Full mockup port (8-aspect grid with source-story banner) deferred.
 */
function DecompositionEntryContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const steps = useCreatorFlowSteps();

  useBookFromUrl({ required: true, redirectTo: '/' });

  const [titleInput, setTitleInput] = useState('');
  const [titles, setTitles] = useState<string[]>([]);
  const [extractedTags, setExtractedTags] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { session, updateSession } = useWhiteboardSession();
  const { getActiveBookId, data: bookData } = useScribomateBookStorage();
  const { getSelectedModel, getTemperaturePreset, getReasoningEffort } = useModelSelection();

  const activeBookId = getActiveBookId();
  const selectedBookType = bookData?.book?.bookType || null;

  const aiParams = useMemo(
    () => ({
      model: getSelectedModel('whiteboard-decomposition'),
      temperaturePreset: getTemperaturePreset('whiteboard-decomposition'),
      reasoningEffort: getReasoningEffort('whiteboard-decomposition'),
    }),
    [getSelectedModel, getTemperaturePreset, getReasoningEffort],
  );

  const handleAddTitle = () => {
    const trimmed = titleInput.trim();
    if (trimmed && !titles.includes(trimmed)) {
      setTitles([...titles, trimmed]);
      setTitleInput('');
      setError(null);
    }
  };

  const handleRemoveTitle = (titleToRemove: string) => {
    setTitles(titles.filter((tt) => tt !== titleToRemove));
  };

  const handleExtractDNA = async () => {
    if (titles.length === 0) return;

    setIsExtracting(true);
    setError(null);

    try {
      if (!activeBookId) {
        setError('Kein aktives Buch. Bitte zurück zum Whiteboard.');
        setIsExtracting(false);
        return;
      }
      const bookLanguage = (session?.bookLanguage || bookData?.book?.language || 'de') as 'de' | 'en';

      const response = await whiteboardApiService.extractDNA({
        titles,
        ...aiParams,
        bookId: activeBookId,
        scribomateBookData: { bookId: activeBookId },
        bookType: selectedBookType || undefined,
        bookLanguage,
      });

      setExtractedTags(response.tags || []);

      if (response.quotaInfo) {
        toast.successWithQuota(
          t('whiteboard.decomposition_entry.dnaExtracted', 'Aspekte extrahiert'),
          response.quotaInfo,
        );
      }
    } catch (err) {
      setError('Aspekte konnten nicht extrahiert werden. Bitte erneut versuchen.');
      toast.error(
        t(
          'whiteboard.decomposition_entry.error.extract_dna_failed',
          'Extraktion fehlgeschlagen',
        ),
      );
      logger.error('Error extracting DNA', {
        context: 'DecompositionEntry',
        error: String(err),
      });
    } finally {
      setIsExtracting(false);
    }
  };

  const handleToggleTag = (tag: string) => {
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter((tt) => tt !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  const handleGenerateSeed = async () => {
    if (selectedTags.length === 0) return;

    setIsGenerating(true);
    setError(null);

    try {
      if (!activeBookId) {
        setError('Kein aktives Buch. Bitte zurück zum Whiteboard.');
        setIsGenerating(false);
        return;
      }
      const bookLanguage = (session?.bookLanguage || bookData?.book?.language || 'de') as 'de' | 'en';

      const response = await whiteboardApiService.generateSeedIdea({
        selectedTags,
        ...aiParams,
        bookId: activeBookId,
        scribomateBookData: { bookId: activeBookId },
        bookType: selectedBookType || undefined,
        bookLanguage,
      });

      const seedIdea = response.seedIdea || 'Failed to generate seed idea.';

      if (response.quotaInfo) {
        toast.successWithQuota(
          t('whiteboard.decomposition_entry.seedGenerated', 'Saat-Idee bereit'),
          response.quotaInfo,
        );
      }

      const seedMessage = {
        role: 'assistant' as const,
        content: seedIdea,
        timestamp: new Date().toISOString(),
      };

      await updateSession((prev) => ({
        ...prev,
        decompositionTags: selectedTags,
        conversationHistory: [seedMessage],
        currentPhase: 'phase1',
        entryStrategy: 'decomposition',
      }));

      router.push(`/whiteboard/conversation?bookId=${activeBookId}`);
    } catch (err) {
      setError('Saat-Idee konnte nicht erzeugt werden. Bitte erneut versuchen.');
      logger.error('Error generating seed', {
        context: 'DecompositionEntry',
        error: String(err),
      });
      setIsGenerating(false);
    }
  };

  const accentTextColor = 'var(--color-violet-ink)';
  const cyanAccent = '#06b6d4';
  const cyanDark = '#0e7490';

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
              {t('whiteboard.decomposition_entry.title', 'Welche Geschichten')}{' '}
              <span className="italic" style={{ color: accentTextColor }}>
                {t('whiteboard.decomposition_entry.accent', 'inspirieren dich?')}
              </span>
            </h1>
            <p className="mt-2 font-serif italic text-sm sm:text-base leading-relaxed text-text-secondary max-w-md">
              {t(
                'whiteboard.decomposition_entry.subtitle',
                'Gib Titel ein — die KI liest die DNA und du wählst, was hineinfließt.',
              )}
            </p>
          </div>

          {/* Title input — no outer container, inset-paper inner */}
          <div className="mb-6">
            <div className="flex gap-2">
              <input
                type="text"
                className="flex-1 rounded-lg px-4 py-3 text-text-primary placeholder:text-text-muted focus:outline-none font-serif text-sm"
                style={{
                  background: 'var(--color-surface)',
                  boxShadow:
                    'inset 0 2px 4px -2px rgba(60,40,20,0.12), inset 0 0 0 1px var(--color-border-inset)',
                }}
                placeholder={t(
                  'whiteboard.decomposition_entry.placeholder',
                  'z. B. „Der Hobbit" oder „Interstellar"',
                )}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTitle()}
              />
              <button
                onClick={handleAddTitle}
                disabled={!titleInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 rounded-lg transition-colors hover:bg-[rgba(76,29,149,0.12)] disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: 'rgba(76,29,149,0.08)',
                  border: '1px solid rgba(76,29,149,0.30)',
                  color: 'var(--color-violet-ink)',
                }}
                aria-label={t('whiteboard.decomposition_entry.add_button', 'Hinzufügen')}
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} />
              </button>
            </div>

            {titles.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {titles.map((title, index) => (
                  <span
                    key={index}
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-card border border-border-subtle text-text-primary rounded-full text-xs font-serif"
                  >
                    <span className="italic">{title}</span>
                    <button
                      onClick={() => handleRemoveTitle(title)}
                      className="text-text-muted hover:text-text-primary transition-colors"
                    >
                      <X className="w-3 h-3" strokeWidth={2.5} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <button
              onClick={handleExtractDNA}
              disabled={titles.length === 0 || isExtracting}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-serif italic font-medium text-sm transition-colors hover:bg-[rgba(6,182,212,0.14)] disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: 'rgba(6,182,212,0.10)',
                border: '1px solid rgba(6,182,212,0.35)',
                color: cyanDark,
              }}
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin not-italic" />
                  <span>
                    {t('whiteboard.decomposition_entry.extracting', 'Wird gelesen …')}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 not-italic" />
                  <span>
                    {t(
                      'whiteboard.decomposition_entry.extract_button',
                      'Aspekte extrahieren',
                    )}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Extracted Tags Section */}
          {extractedTags.length > 0 && (
            <div className="mb-5 animate-fade-in">
              <h2 className="font-serif font-medium text-xl text-text-primary mb-3">
                {t(
                  'whiteboard.decomposition_entry.tags_title_pre',
                  'Wähle die',
                )}{' '}
                <span className="italic" style={{ color: cyanDark }}>
                  {t(
                    'whiteboard.decomposition_entry.tags_title_accent',
                    'passenden Aspekte.',
                  )}
                </span>
              </h2>

              <div className="flex flex-wrap gap-2 mb-5">
                {extractedTags.map((tag, index) => {
                  const isSelected = selectedTags.includes(tag);
                  return (
                    <button
                      key={index}
                      onClick={() => handleToggleTag(tag)}
                      className={cn(
                        'px-4 py-2 rounded-full border font-serif italic text-xs transition-colors',
                        isSelected
                          ? 'text-white'
                          : 'bg-transparent text-text-secondary border-border hover:border-violet-ink/50',
                      )}
                      style={
                        isSelected
                          ? { backgroundColor: cyanAccent, borderColor: cyanAccent }
                          : undefined
                      }
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="font-serif italic text-xs text-text-muted">
                  {selectedTags.length > 0
                    ? t(
                        'whiteboard.decomposition_entry.selected_hint',
                        `${selectedTags.length} ausgewählt`,
                        { count: selectedTags.length },
                      )
                    : t(
                        'whiteboard.decomposition_entry.select_hint',
                        'Tippe Aspekte an.',
                      )}
                </span>
                <button
                  onClick={handleGenerateSeed}
                  disabled={selectedTags.length === 0 || isGenerating}
                  className="inline-flex items-center gap-2 font-serif italic font-medium text-base pb-0.5 border-b-2 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ color: accentTextColor, borderColor: accentTextColor }}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin not-italic" />
                      <span>
                        {t(
                          'whiteboard.decomposition_entry.generating',
                          'Wird gesponnen …',
                        )}
                      </span>
                    </>
                  ) : (
                    <>
                      {t(
                        'whiteboard.decomposition_entry.generate_button',
                        'Saat-Idee erzeugen',
                      )}
                      <span className="not-italic">›</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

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

export default function DecompositionEntryPage() {
  return (
    <OfflineGate>
      <Suspense fallback={<LoadingFallback />}>
        <DecompositionEntryContent />
      </Suspense>
    </OfflineGate>
  );
}
