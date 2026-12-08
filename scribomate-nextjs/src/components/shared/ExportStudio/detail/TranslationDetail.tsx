/**
 * TranslationDetail Component
 *
 * Detail view for multi-language section translation + TTS audio generation.
 * Shows native language, target language dropdown, sections table with
 * translation + TTS status, and per-section actions.
 *
 * Integrates with ContentDialog for viewing/editing translations
 * and TTSVoiceSelectorSimple for per-locale voice selection.
 *
 * @since Translation Detail Panel (TR02)
 * @updated Batch-to-per-section refactoring (TR05) — removed batch buttons
 */

'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { getGDriveToken } from '@/lib/hooks/useGDriveToken';
import { extractFileIdFromProxyUrl, fetchGDriveFileAsBlob } from '@/lib/storage/gdriveClient';
import {
  Languages,
  Loader2,
  CheckCircle,
  AlertCircle,
  Pencil,
  ChevronDown,
  Volume2,
  Play,
  Pause,
  Music,
  BookOpen,
} from 'lucide-react';
import { useExportStudio } from '../ExportStudioContext';
import { useBookTranslation } from '@/lib/hooks/exports/useBookTranslation';
import { createClient } from '@/lib/supabase/client';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { ContentDialog } from '@/components/shared/ContentDialog';
import { TTSVoiceSelectorV2 } from '@/components/shared/TTSVoiceSelector/TTSVoiceSelectorV2';
import { Button } from '@/components/design-system/Button';
import { IconButton } from '@/components/design-system/IconButton';
import { getLocaleLabel } from '@/shared/config/translation.config';
import { useTranslation } from 'react-i18next';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import type { SectionTranslationStatus } from '@/app/api/exports/section-translation/history/[bookId]/route';

export function TranslationDetail() {
  const { t } = useTranslation();
  const { bookId, bookLanguage } = useExportStudio();
  const { getVoiceForLocale } = useTTSSelection();
  const notifyCredits = useInsufficientCreditsToast();

  const {
    sections,
    isLoading,
    targetLocale,
    setTargetLocale,
    availableTargetLocales,
    translateSection,
    saveTranslation,
    translatingIds,
    generateTtsForSection,
    ttsGeneratingIds,
    summary,
  } = useBookTranslation(bookId, bookLanguage);

  // Book title translation state
  const [bookTitle, setBookTitle] = useState<string>('');
  const [titleTranslations, setTitleTranslations] = useState<Record<string, string>>({});
  const [isTranslatingTitle, setIsTranslatingTitle] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);

  // Fetch book title and existing translations
  useEffect(() => {
    if (!bookId) return;
    const supabase = createClient();
    supabase
      .from('cnt_books')
      .select('title, translations')
      .eq('id', bookId)
      .single()
      .then(({ data }) => {
        if (data) {
          setBookTitle((data as any).title || '');
          // Extract title per locale from translations JSONB
          const translations = (data as any).translations as Record<string, any> | null;
          const titles: Record<string, string> = {};
          if (translations) {
            for (const [locale, t] of Object.entries(translations)) {
              if (t?.title) titles[locale] = t.title;
            }
          }
          setTitleTranslations(titles);
        }
      });
  }, [bookId]);

  const handleTranslateTitle = async () => {
    if (!bookTitle || !targetLocale || !bookLanguage) return;
    setIsTranslatingTitle(true);
    setTitleError(null);
    try {
      const requestBody = {
        bookId,
        sourceLocale: bookLanguage,
        targetLocale,
        sourceTitle: bookTitle,
      };

      const r = await postViaJobPipeline<{ translatedTitle: string }>(
        '/api/ai/translation/translate-book-title/initiate',
        requestBody,
        { context: 'TranslationDetail.translateTitle' },
      );
      setTitleTranslations((prev) => ({ ...prev, [targetLocale]: r.data.translatedTitle }));
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        notifyCredits(err);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Translation failed';
      setTitleError(msg);
    } finally {
      setIsTranslatingTitle(false);
    }
  };

  // ContentDialog state
  const { dialogState, openContentViewer, closeContentViewer } = useContentDialog();
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionName, setEditingSectionName] = useState<string>('');

  // Voice selector state
  const [voiceSelectorOpen, setVoiceSelectorOpen] = useState(false);

  // Audio playback state
  const [playingSectionId, setPlayingSectionId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Current voice for target locale
  const targetVoice = getVoiceForLocale(targetLocale);

  // Open ContentDialog for editing a translation
  const handleOpenEditor = (sectionId: string, translatedName: string, translatedContent: string) => {
    setEditingSectionId(sectionId);
    setEditingSectionName(translatedName);
    openContentViewer({
      entityType: 'section-translation',
      fieldKey: 'content',
      item: { content: translatedContent, name: translatedName },
      mode: 'write',
      title: `${translatedName} (${targetLocale.toUpperCase()})`,
    });
  };

  // Save from ContentDialog
  const handleSaveFromDialog = async (editedContent: string) => {
    if (!editingSectionId) return;
    await saveTranslation(editingSectionId, editingSectionName, editedContent);
    closeContentViewer();
    setEditingSectionId(null);
  };

  // View translation (read-only)
  const handleViewTranslation = (translatedName: string, translatedContent: string) => {
    openContentViewer({
      entityType: 'section-translation',
      fieldKey: 'content',
      item: { content: translatedContent, name: translatedName },
      mode: 'read',
      title: `${translatedName} (${targetLocale.toUpperCase()})`,
    });
  };

  // Generate TTS for a single section
  const handleGenerateTtsForSection = (sectionId: string) => {
    if (!targetVoice) {
      setVoiceSelectorOpen(true);
      return;
    }
    generateTtsForSection(sectionId, targetVoice.modelName, targetVoice.voiceId);
  };

  // Handle voice selected from voice selector
  const handleVoiceSelected = (_modelName: string, _voiceId: string) => {
    // Voice is now saved per-locale via setVoiceForLocale in TTSVoiceSelectorSimple
    // No additional action needed here
  };

  // Audio playback
  const blobUrlRef = useRef<string | null>(null);
  const handlePlayAudio = useCallback(async (sectionId: string, audioUrl: string) => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }

    if (playingSectionId === sectionId) {
      setPlayingSectionId(null);
      return;
    }

    let playUrl = audioUrl;
    const fileId = extractFileIdFromProxyUrl(audioUrl);
    if (fileId) {
      const token = await getGDriveToken();
      if (token) {
        try {
          const blob = await fetchGDriveFileAsBlob(fileId, token);
          playUrl = URL.createObjectURL(blob);
          blobUrlRef.current = playUrl;
        } catch { /* fall through to proxy URL */ }
      }
    }

    const audio = new Audio(playUrl);
    audioRef.current = audio;
    setPlayingSectionId(sectionId);

    audio.onended = () => { setPlayingSectionId(null); };
    audio.onerror = () => { setPlayingSectionId(null); };
    audio.play().catch(() => setPlayingSectionId(null));
  }, [playingSectionId]);

  // Format duration
  const formatDuration = (ms: number) => {
    const totalSeconds = Math.round(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 p-4 border-b border-border">
        <div className="flex items-center gap-2 mb-3">
          <Languages className="h-5 w-5 text-violet-500" />
          <h2 className="text-lg font-semibold text-text-primary">
            {t('export.translations', 'Translations')}
          </h2>
        </div>

        {/* Language Selection */}
        <div className="flex items-center gap-4">
          {/* Native Language (read-only) */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-text-muted">
              {t('export.nativeLanguage', 'Native')}:
            </span>
            <span className="text-sm font-medium text-text-primary">
              {getLocaleLabel(bookLanguage)}
            </span>
          </div>

          {/* Arrow */}
          <span className="text-text-muted">&rarr;</span>

          {/* Target Language Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-text-muted">
              {t('export.targetLanguage', 'Target')}:
            </span>
            <div className="relative">
              <select
                value={targetLocale}
                onChange={(e) => setTargetLocale(e.target.value)}
                className="appearance-none bg-panel border border-border rounded-md pl-3 pr-8 py-1.5 text-sm font-medium text-text-primary cursor-pointer hover:bg-highlight-hover focus:outline-none focus:ring-2 focus:ring-accent-violet"
              >
                {availableTargetLocales.map((locale) => (
                  <option key={locale.code} value={locale.code}>
                    {locale.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Voice Selection Row */}
        <div className="flex items-center gap-3 mt-3">
          <Volume2 className="h-4 w-4 text-text-muted" />
          <span className="text-sm text-text-muted">
            {t('export.voice', 'Voice')}:
          </span>
          {targetVoice ? (
            <button
              onClick={() => setVoiceSelectorOpen(true)}
              className="text-sm font-medium text-accent-violet hover:underline cursor-pointer"
            >
              {targetVoice.voiceId}
            </button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setVoiceSelectorOpen(true)}
            >
              {t('export.selectVoice', 'Select Voice')}
            </Button>
          )}
        </div>
      </div>

      {/* Book Title Translation */}
      {bookTitle && (
        <div className="flex-shrink-0 px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2 mb-2">
            <BookOpen className="h-4 w-4 text-text-muted" />
            <span className="text-sm font-medium text-text-primary">
              {t('export.bookTitle', 'Book Title')}
            </span>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm text-text-secondary truncate" title={bookTitle}>
              {bookTitle}
            </p>
            <div className="flex items-center gap-2">
              {titleTranslations[targetLocale] ? (
                <>
                  <CheckCircle className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />
                  <p className="text-sm text-text-primary truncate flex-1" title={titleTranslations[targetLocale]}>
                    {titleTranslations[targetLocale]}
                  </p>
                  <Button variant="primary" size="sm" onClick={handleTranslateTitle} disabled={isTranslatingTitle}>
                    {t('export.retranslate', 'Retranslate')}
                  </Button>
                </>
              ) : (
                <Button variant="cta" size="sm" onClick={handleTranslateTitle} disabled={isTranslatingTitle}>
                  {isTranslatingTitle ? (
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {t('export.translating', 'Translating...')}
                    </span>
                  ) : (
                    t('export.translateTitle', 'Translate Title')
                  )}
                </Button>
              )}
            </div>
            {titleError && (
              <p className="text-xs text-red-500">{titleError}</p>
            )}
          </div>
        </div>
      )}

      {/* Summary Bar */}
      <div className="flex-shrink-0 px-4 py-3 border-b border-border">
        <span className="text-sm text-text-secondary">
          {summary.translatedSections}/{summary.totalSections} {t('export.translated', 'translated')}
          {' | '}
          {summary.sectionsWithTts}/{summary.translatedSections} {t('export.withAudio', 'with audio')}
        </span>
      </div>

      {/* Sections Table */}
      <div className="flex-1 overflow-y-auto p-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-text-muted" />
          </div>
        ) : sections.length === 0 ? (
          <div className="text-center py-12 text-text-muted">
            {t('export.noSections', 'No sections found')}
          </div>
        ) : (
          <div className="space-y-2">
            {sections.map((section, index) => {
              const isTranslating = translatingIds.has(section.sectionId);
              const isTtsGenerating = ttsGeneratingIds.has(section.sectionId);

              return (
                <SectionRow
                  key={section.sectionId}
                  index={index + 1}
                  section={section}
                  isTranslating={isTranslating}
                  isTtsGenerating={isTtsGenerating}
                  playingSectionId={playingSectionId}
                  onTranslate={() => translateSection(section.sectionId)}
                  onGenerateTts={() => handleGenerateTtsForSection(section.sectionId)}
                  onEdit={() =>
                    handleOpenEditor(
                      section.sectionId,
                      section.translatedName || section.sectionName,
                      section.translatedContent || ''
                    )
                  }
                  onView={() =>
                    handleViewTranslation(
                      section.translatedName || section.sectionName,
                      section.translatedContent || ''
                    )
                  }
                  onPlayAudio={handlePlayAudio}
                  formatDuration={formatDuration}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* ContentDialog for editing translations */}
      <ContentDialog
        visible={dialogState.visible}
        mode={dialogState.mode}
        title={dialogState.title}
        content={dialogState.content}
        entityType={dialogState.entityType}
        onClose={() => {
          closeContentViewer();
          setEditingSectionId(null);
        }}
        onSave={handleSaveFromDialog}
        features={{ tts: true, textAnalysis: true }}
      />

      {/* TTS Voice Selector (per-locale mode) */}
      <TTSVoiceSelectorV2
        isOpen={voiceSelectorOpen}
        onClose={() => setVoiceSelectorOpen(false)}
        targetLocale={targetLocale}
        onVoiceSelected={handleVoiceSelected}
      />
    </div>
  );
}

// ============================================
// SectionRow Sub-Component
// ============================================

interface SectionRowProps {
  index: number;
  section: SectionTranslationStatus;
  isTranslating: boolean;
  isTtsGenerating: boolean;
  playingSectionId: string | null;
  onTranslate: () => void;
  onGenerateTts: () => void;
  onEdit: () => void;
  onView: () => void;
  onPlayAudio: (sectionId: string, audioUrl: string) => void;
  formatDuration: (ms: number) => string;
}

function SectionRow({
  index,
  section,
  isTranslating,
  isTtsGenerating,
  playingSectionId,
  onTranslate,
  onGenerateTts,
  onEdit,
  onView,
  onPlayAudio,
  formatDuration,
}: SectionRowProps) {
  const { t } = useTranslation();
  const isPlaying = playingSectionId === section.sectionId;

  return (
    <div
      className={`flex items-center gap-3 p-3 rounded-lg border border-border transition-colors ${
        section.hasTranslation
          ? 'bg-panel hover:bg-highlight-hover cursor-pointer'
          : 'bg-panel'
      }`}
      onClick={section.hasTranslation ? onView : undefined}
    >
      {/* Index */}
      <span className="flex-shrink-0 w-8 text-center text-sm font-mono text-text-muted">
        {index}
      </span>

      {/* Section Name */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate">
          {section.sectionName}
        </p>
        {section.hasTranslation && section.translatedName && (
          <p className="text-xs text-text-secondary truncate mt-0.5">
            &rarr; {section.translatedName}
          </p>
        )}
      </div>

      {/* Translation Status Badge */}
      <div className="flex-shrink-0">
        {isTranslating ? (
          <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t('export.translating', 'Translating...')}
          </span>
        ) : section.hasTranslation ? (
          <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
            <CheckCircle className="h-3.5 w-3.5" />
            {t('export.translated', 'Translated')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-text-muted">
            <AlertCircle className="h-3.5 w-3.5" />
            {t('export.notTranslated', 'Not translated')}
          </span>
        )}
      </div>

      {/* TTS Audio Status */}
      <div className="flex-shrink-0 w-16 text-center">
        {section.hasTtsAudio && section.ttsAudioDurationMs ? (
          <span className="text-xs text-green-600 dark:text-green-400 font-mono">
            {formatDuration(section.ttsAudioDurationMs)}
          </span>
        ) : section.hasTranslation ? (
          <span className="text-xs text-text-muted">--</span>
        ) : null}
      </div>

      {/* Actions */}
      <div className="flex-shrink-0 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {/* Audio Play Button */}
        {section.hasTtsAudio && section.ttsAudioDownloadUrl && (
          <IconButton
            onClick={() => onPlayAudio(section.sectionId, section.ttsAudioDownloadUrl!)}
            size="sm"
            styleMode="tinted"
            tooltip={isPlaying ? t('export.pause', 'Pause') : t('export.play', 'Play')}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </IconButton>
        )}

        {/* Per-section TTS Generate Button */}
        {section.hasTranslation && !section.hasTtsAudio && (
          <IconButton
            onClick={onGenerateTts}
            size="sm"
            styleMode="outline"
            disabled={isTtsGenerating}
            tooltip={t('export.generateTts', 'Generate TTS')}
          >
            {isTtsGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Music className="w-3.5 h-3.5" />
            )}
          </IconButton>
        )}

        {section.hasTranslation ? (
          <IconButton
            onClick={onEdit}
            size="sm"
            styleMode="outline"
            tooltip={t('export.editTranslation', 'Edit translation')}
          >
            <Pencil className="w-3.5 h-3.5" />
          </IconButton>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={onTranslate}
            disabled={isTranslating}
          >
            {t('export.translate', 'Translate')}
          </Button>
        )}
      </div>
    </div>
  );
}
