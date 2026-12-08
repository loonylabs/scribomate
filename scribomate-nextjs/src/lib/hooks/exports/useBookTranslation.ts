/**
 * useBookTranslation Hook
 *
 * Manages translation state and actions for the TranslationDetail panel:
 * - Fetches section translation statuses per target locale
 * - Single-section translation via translate-section API
 * - Per-section TTS generation via translated-section-audio API
 * - Save edited translations via update-section API
 *
 * @since Translation Detail Panel (TR02)
 * @updated Batch-to-per-section refactoring (TR05) — removed all batch infrastructure
 */

'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError, parseApiErrorBody } from '@/lib/api/parseApiError';
import { getAvailableTargetLocales } from '@/shared/config/translation.config';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import type { SectionTranslationStatus, TranslationHistoryResponse } from '@/app/api/exports/section-translation/history/[bookId]/route';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================
// TYPES
// ============================================

export interface UseBookTranslationReturn {
  // Status
  sections: SectionTranslationStatus[];
  isLoading: boolean;

  // Active language
  targetLocale: string;
  setTargetLocale: (locale: string) => void;
  availableTargetLocales: Array<{ code: string; label: string }>;

  // Translation actions
  translateSection: (sectionId: string) => Promise<void>;
  saveTranslation: (sectionId: string, name: string, content: string) => Promise<void>;
  refreshSections: () => Promise<void>;

  // Per-section loading state
  translatingIds: Set<string>;

  // TTS actions
  generateTtsForSection: (sectionId: string, ttsModel: string, ttsVoice: string) => Promise<void>;

  // Per-section TTS loading state
  ttsGeneratingIds: Set<string>;

  // Summary
  summary: {
    totalSections: number;
    translatedSections: number;
    sectionsWithTts: number;
  };
}

// ============================================
// CONSTANTS
// ============================================

const POLL_INTERVAL_MS = 3000;
const STORAGE_KEY_PREFIX = 'translation-locale:';

function getStoredLocale(bookId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(`${STORAGE_KEY_PREFIX}${bookId}`);
  } catch {
    return null;
  }
}

function storeLocale(bookId: string, locale: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${bookId}`, locale);
  } catch {
    // Ignore
  }
}

// ============================================
// HOOK
// ============================================

export function useBookTranslation(bookId: string, bookLanguage: string): UseBookTranslationReturn {
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();

  // Available target locales (all except native)
  const availableTargetLocales = useMemo(
    () => getAvailableTargetLocales(bookLanguage).map((l) => ({ code: l.code, label: l.label })),
    [bookLanguage]
  );

  // Target locale state (default: first available or stored preference)
  const [targetLocale, setTargetLocaleState] = useState<string>(() => {
    const stored = getStoredLocale(bookId);
    if (stored && availableTargetLocales.some((l) => l.code === stored)) return stored;
    return availableTargetLocales[0]?.code ?? 'en';
  });

  // Sections state
  const [sections, setSections] = useState<SectionTranslationStatus[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [summary, setSummary] = useState({ totalSections: 0, translatedSections: 0, sectionsWithTts: 0 });

  // Per-section translating state
  const [translatingIds, setTranslatingIds] = useState<Set<string>>(new Set());

  // Per-section TTS generating state
  const [ttsGeneratingIds, setTtsGeneratingIds] = useState<Set<string>>(new Set());

  // ── Set target locale with persistence ────────────────────────────
  const setTargetLocale = useCallback(
    (locale: string) => {
      setTargetLocaleState(locale);
      storeLocale(bookId, locale);
    },
    [bookId]
  );

  // ── Fetch translation history ─────────────────────────────────────
  const fetchHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiFetch(`/api/exports/section-translation/history/${bookId}?locale=${targetLocale}`
      );
      if (!res.ok) throw new Error('Failed to fetch translation history');

      const data: TranslationHistoryResponse = await res.json();
      if (data.success) {
        setSections(data.data.sections);
        setSummary(data.data.summary);
      }
    } catch (error) {
      toast.error('Failed to load translation status');
    } finally {
      setIsLoading(false);
    }
  }, [bookId, targetLocale, toast]);

  // Fetch on mount and when target locale changes
  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // ── Single-section translation ────────────────────────────────────
  const translateSection = useCallback(
    async (sectionId: string) => {
      const section = sections.find((s) => s.sectionId === sectionId);
      if (!section) return;

      setTranslatingIds((prev) => new Set(prev).add(sectionId));

      try {
        // We need the source text — fetch it from the section
        const sectionRes = await apiFetch(`/api/books/sections/${sectionId}`);
        if (!sectionRes.ok) throw new Error('Failed to fetch section content');
        const sectionData = await sectionRes.json();

        // Get prioritized content (rewrite > selectedDraft)
        const s = sectionData.section;
        const sourceText =
          s?.rewrite?.content ||
          s?.selected_draft?.content ||
          s?.selectedDraft?.content ||
          '';

        if (!sourceText) {
          toast.error('Section has no content to translate');
          return;
        }

        const requestBody = {
          sectionId,
          bookId,
          sourceLocale: bookLanguage,
          targetLocale,
          sourceText,
          sourceName: section.sectionName,
        };

        let translationQuotaInfo: { creditsUsed?: number; costInDollars?: number; creditsRemaining?: number } | undefined;

        try {
          const r = await postViaJobPipeline(
            '/api/ai/translation/translate-section/initiate',
            requestBody,
            { context: 'useBookTranslation' },
          );
          translationQuotaInfo = {
            creditsUsed: r.quotaInfo.creditsUsed,
            costInDollars: r.quotaInfo.costDollars,
            creditsRemaining: 0,
          };
        } catch (err) {
          if (err instanceof InsufficientCreditsError) {
            notifyCredits(err);
            return;
          }
          const msg = err instanceof Error ? err.message : 'Translation failed';
          toast.error(msg);
          return;
        }

        // Refresh the section list to show the new translation
        await fetchHistory();

        // Show toast with quota info if available
        if (translationQuotaInfo) {
          toast.successWithQuota(`"${section.sectionName}" translated`, translationQuotaInfo);
        } else {
          toast.success(`"${section.sectionName}" translated`);
        }
      } catch {
        toast.error('Translation failed');
      } finally {
        setTranslatingIds((prev) => {
          const next = new Set(prev);
          next.delete(sectionId);
          return next;
        });
      }
    },
    [sections, bookId, bookLanguage, targetLocale, fetchHistory, toast, notifyCredits]
  );

  // ── Per-section TTS generation ──────────────────────────────────
  const generateTtsForSection = useCallback(
    async (sectionId: string, ttsModel: string, ttsVoice: string) => {
      setTtsGeneratingIds((prev) => new Set(prev).add(sectionId));

      try {
        const res = await apiFetch('/api/exports/translated-section-audio/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId,
            targetLocale,
            ttsModel,
            ttsVoice,
            sectionId,
          }),
        });

        const data = await res.json();

        if (!res.ok) {
          const apiError = parseApiErrorBody(res.status, data);
          if (notifyCredits(apiError)) return;
          const msg =
            apiError.kind === 'unknown'
              ? apiError.message
              : 'Failed to start TTS generation';
          toast.error(msg);
          return;
        }

        // Poll for this single-section job
        const jobId = data.jobId;
        const pollSingle = async () => {
          try {
            const pollRes = await apiFetch(`/api/exports/${jobId}`);
            if (!pollRes.ok) return false;
            const pollData = await pollRes.json();
            if (!pollData.success || !pollData.job) return false;

            switch (pollData.job.status) {
              case 'COMPLETED':
                await fetchHistory();
                if (pollData.job.creditsDeducted) {
                  toast.successWithQuota('TTS audio generated', {
                    creditsUsed: pollData.job.creditsDeducted,
                  });
                } else {
                  toast.success('TTS audio generated');
                }
                return true;
              case 'ERROR':
                toast.error(pollData.job.errorMessage || 'TTS generation failed');
                return true;
              default:
                return false;
            }
          } catch {
            return false;
          }
        };

        // Simple polling loop for single section
        const interval = setInterval(async () => {
          const done = await pollSingle();
          if (done) {
            clearInterval(interval);
            setTtsGeneratingIds((prev) => {
              const next = new Set(prev);
              next.delete(sectionId);
              return next;
            });
          }
        }, POLL_INTERVAL_MS);

        // Also check immediately
        const doneFast = await pollSingle();
        if (doneFast) {
          clearInterval(interval);
          setTtsGeneratingIds((prev) => {
            const next = new Set(prev);
            next.delete(sectionId);
            return next;
          });
        }
      } catch {
        toast.error('Failed to start TTS generation');
        setTtsGeneratingIds((prev) => {
          const next = new Set(prev);
          next.delete(sectionId);
          return next;
        });
      }
    },
    [bookId, targetLocale, fetchHistory, toast]
  );

  // ── Save edited translation ───────────────────────────────────────
  const saveTranslation = useCallback(
    async (sectionId: string, name: string, content: string) => {
      try {
        const res = await apiFetch('/api/ai/translation/update-section', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sectionId,
            bookId,
            targetLocale,
            translatedName: name,
            translatedContent: content,
          }),
        });

        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error?.message || data.error || 'Failed to save translation');
        }

        // Update local state immediately
        setSections((prev) =>
          prev.map((s) =>
            s.sectionId === sectionId
              ? {
                  ...s,
                  translatedName: name,
                  translatedContent: content,
                  translatedAt: new Date().toISOString(),
                }
              : s
          )
        );

        toast.success('Translation saved');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to save translation');
      }
    },
    [bookId, targetLocale, toast]
  );

  return {
    sections,
    isLoading,
    targetLocale,
    setTargetLocale,
    availableTargetLocales,
    translateSection,
    saveTranslation,
    refreshSections: fetchHistory,
    translatingIds,
    generateTtsForSection,
    ttsGeneratingIds,
    summary,
  };
}
