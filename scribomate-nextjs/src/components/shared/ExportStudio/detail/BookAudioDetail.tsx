/**
 * BookAudioDetail Component
 *
 * Detail view for full book audio export.
 *
 * **2026-04-27 (player return):** In-browser playback is back, but opt-in.
 * The "Existing Export" card renders a "Player laden" button by default;
 * only on click do we mount `<GDriveAudio mediaRef={...}>`, which triggers
 * the 20-100 MB blob fetch from GDrive. This keeps mobile users from
 * paying that cost just for opening the panel, while still giving desktop
 * users a quick-listen path that doesn't require leaving the app. Direct
 * download stays available as the primary CTA.
 *
 * **2026-04-27 (voice picker):** Voice + header-mode are user-selectable
 * via the same TTSVoiceSelectorV2 modal as Section Audio (Gemini 3.1
 * single-voice path). Picks persist in `book_data.bookAudio` and are
 * surfaced via `useExportBookAudio.bookAudioConfig`. When the picks
 * differ from `existingExport.job` metadata, the Regenerate button is
 * emphasised so the user notices their last export is stale.
 */

'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines,
  Loader2,
  CheckCircle,
  Clock,
  AlertCircle,
  Download,
  Share2,
  Volume2,
  Sparkles,
  UserRound,
  Play,
  Pencil,
  RefreshCw,
  Settings2,
  Mic2,
  FileText,
} from 'lucide-react';
import { useExportStudio } from '../ExportStudioContext';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { LanguageDropdown } from '@/components/shared/ExportStudio/components/LanguageDropdown';
import { useSectionTranslations } from '@/lib/hooks/exports/useSectionTranslations';
import { getAvailableLocalesForTimeline } from '@/lib/utils/translationTimeline.utils';
import { TTSVoiceSelectorV2 } from '@/components/shared/TTSVoiceSelector';
import { GEMINI_VOICES, type GeminiVoice } from '@/lib/voice/constants';
import { resolveVoiceDisplayName } from '@/lib/voice/adminProviderVoices';
import { NarratorStylePromptDialog } from '@/components/shared/voice/NarratorStylePromptDialog';
import { cn } from '@/lib/utils';
import { BOOK_AUDIO_DEFAULTS, type BookAudioHeaderMode } from '@/lib/hooks/useExportBookAudio';
import { LazyAudioPlayer } from './LazyAudioPlayer';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import { useContentDialog } from '@/lib/hooks/useContentDialog';
import { ContentDialog } from '@/components/shared/ContentDialog';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { acquire, release } from '@/lib/storage/blobCache';
import { fetchGDriveFileAsBlob, GDriveAuthError } from '@/lib/storage/gdriveClient';
import { getGDriveToken } from '@/lib/hooks/useGDriveToken';
import { ID3Writer } from 'browser-id3-writer';
import { IconButton } from '@/components/design-system/IconButton';
import { RichTooltip } from '@/components/shared/RichTooltip';

import { apiFetch } from '@/lib/api/apiFetch';
function AudioMismatchTooltipContent({
  exportedVoice,
  currentVoice,
  exportedStylePrompt,
  currentStylePrompt,
}: {
  exportedVoice?: string;
  currentVoice: string;
  exportedStylePrompt?: string;
  currentStylePrompt: string | null;
}) {
  const { t } = useTranslation();
  const voiceMismatch = !!exportedVoice && exportedVoice !== currentVoice;
  const promptMismatch = !!exportedStylePrompt && exportedStylePrompt !== currentStylePrompt;
  return (
    <div className="space-y-2">
      {voiceMismatch && (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 text-text-muted text-[10px] uppercase tracking-widest">
            <Mic2 className="w-2.5 h-2.5" />
            {t('bookAudio.mismatchVoiceLabel', 'Stimme beim Generieren')}
          </div>
          <div className="text-text-primary font-medium">{exportedVoice}</div>
        </div>
      )}
      {promptMismatch && (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 text-text-muted text-[10px] uppercase tracking-widest">
            <FileText className="w-2.5 h-2.5" />
            {t('bookAudio.mismatchPromptLabel', 'Erzählstil beim Generieren')}
          </div>
          <div className="text-text-secondary text-xs leading-snug">{exportedStylePrompt}</div>
        </div>
      )}
      <div className="text-text-muted text-xs border-t border-border pt-1.5">
        {t('bookAudio.mismatchHint', 'Neu generieren um aktuelle Einstellungen zu übernehmen')}
      </div>
    </div>
  );
}

export function BookAudioDetail() {
  const { t } = useTranslation();
  const toast = useToast();
  const { confirmAsync } = useConfirmDialog();
  const { bookId, bookLanguage, bookAudio, chapters, sections, sectionAudio, stats, narratorStylePrompt, setNarratorStylePrompt, bookType } = useExportStudio();
  const { selectedVoice: narratorVoice, setSelectedVoice: setNarratorVoice } = useTTSSelection();
  const { dialogState, openContentViewer, closeContentViewer } = useContentDialog();

  // Language selection for export
  const nativeLocale = bookLanguage || 'de';
  const [activeLocale, setActiveLocale] = useState<string>(nativeLocale);
  const sectionTranslations = useSectionTranslations(bookId);

  // Only show locales where ALL sections have translated TTS audio
  const availableLocales = useMemo(() => {
    if (!sectionTranslations.sections.length) {
      return [{ locale: nativeLocale, ready: true, missingTts: 0, missingTranslation: 0 }];
    }
    return getAvailableLocalesForTimeline(sectionTranslations.sections, nativeLocale);
  }, [sectionTranslations.sections, nativeLocale]);

  const {
    exportBookAudio,
    jobStatus,
    isLoading,
    error,
    availability,
    isCheckingAvailability,
    existingExport,
    bookAudioConfig,
  } = bookAudio;

  // Defaults apply until bookAudioConfig loads (first hydration).
  const [selectedVoice, setSelectedVoice] = useState<GeminiVoice>(BOOK_AUDIO_DEFAULTS.voice as GeminiVoice);
  const [selectedHeaderMode, setSelectedHeaderMode] = useState<BookAudioHeaderMode>(BOOK_AUDIO_DEFAULTS.headerMode);
  const [voiceSelectorOpen, setVoiceSelectorOpen] = useState(false);
  const [narratorVoiceSelectorOpen, setNarratorVoiceSelectorOpen] = useState(false);
  const [stylePromptOpen, setStylePromptOpen] = useState(false);
  const [hydratedFromConfig, setHydratedFromConfig] = useState(false);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [activeChapterPlayerId, setActiveChapterPlayerId] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [shareMetaOpen, setShareMetaOpen] = useState(false);
  const shareBlobUrlRef = useRef<string | null>(null);

  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

  // Sync once when persisted config arrives. We deliberately don't keep
  // syncing — once the user touches the picker, their unsaved choice wins
  // until they click Generate (which writes the new config back).
  useEffect(() => {
    if (hydratedFromConfig || !bookAudioConfig) return;
    if (bookAudioConfig.voice && bookAudioConfig.voice in GEMINI_VOICES) {
      setSelectedVoice(bookAudioConfig.voice as GeminiVoice);
    }
    if (bookAudioConfig.headerMode) {
      setSelectedHeaderMode(bookAudioConfig.headerMode);
    }
    setHydratedFromConfig(true);
  }, [bookAudioConfig, hydratedFromConfig]);

  const isProcessing = jobStatus?.status === 'PENDING' || jobStatus?.status === 'PROCESSING';
  const hasError = !!error || jobStatus?.status === 'ERROR';
  const isAvailable = availability?.available || false;
  // `fileUrl` now holds the direct Google-Drive download URL (see
  // /api/exports/book-audio/history/[bookId]/route.ts — post-re02 it is
  // populated from `buildDownloadUrl(job)`).
  const downloadUrl = existingExport?.job?.fileUrl ?? null;
  const hasExistingAudio = !!downloadUrl;
  const existingMediaRef = existingExport?.job?.mediaRef ?? null;
  const existingJobId = existingExport?.job?.id ?? null;

  // Opt-in player: blob-fetch only fires when the user clicks "Player laden".
  // Reset on job change so a fresh regenerate doesn't auto-load the new file.
  const [playerActivated, setPlayerActivated] = useState(false);
  useEffect(() => {
    setPlayerActivated(false);
  }, [existingJobId]);

  // Legacy jobs (pre-2026-04-27) carry no `headerMode` in metadata —
  // they only ever ran in `with-section-headers`, so default accordingly.
  // Diff is only evaluated post-hydration to avoid a flicker where the
  // pre-hydration default ("Aoede") falsely diverges from a stored Charon pick.
  const existingVoice = existingExport?.job?.ttsVoice ?? null;
  const existingHeaderMode = existingExport?.job?.headerMode ?? BOOK_AUDIO_DEFAULTS.headerMode;
  const isOutdated =
    hydratedFromConfig &&
    hasExistingAudio &&
    ((existingVoice && existingVoice !== selectedVoice) ||
      existingHeaderMode !== selectedHeaderMode);

  const openShareModal = useCallback(async () => {
    if (!existingMediaRef || existingMediaRef.kind !== 'gdrive') return;
    setShareMetaOpen(true);
    try {
      const token = await getGDriveToken();
      if (!token) return;
      const fileId = existingMediaRef.fileId;
      shareBlobUrlRef.current = await acquire(fileId, () => fetchGDriveFileAsBlob(fileId, token));
    } catch {
      // Non-fatal — handleShare will retry on "Weiter"
    }
  }, [existingMediaRef]);

  const handleExport = async () => {
    try {
      await exportBookAudio({
        language: activeLocale !== nativeLocale ? activeLocale : undefined,
        voice: selectedVoice,
        headerMode: selectedHeaderMode,
      });
    } catch {
      // Error handled by hook
    }
  };

  const handleShare = async (artist: string, title: string, skipId3 = false) => {
    if (!existingMediaRef || existingMediaRef.kind !== 'gdrive') return;
    setShareMetaOpen(false);
    setIsSharing(true);
    const fileId = existingMediaRef.fileId;
    try {
      // Use pre-fetched blobUrl from openShareModal; fall back to fresh fetch if needed
      const blobUrl = shareBlobUrlRef.current ?? await (async () => {
        const token = await getGDriveToken();
        if (!token) throw new Error('no-token');
        return acquire(fileId, () => fetchGDriveFileAsBlob(fileId, token));
      })();
      shareBlobUrlRef.current = null;

      let fileBlob: Blob;
      const fileName = `${title || 'book-audio'}.mp3`;

      if (skipId3) {
        fileBlob = await fetch(blobUrl).then(r => r.blob());
      } else {
        const arrayBuffer = await fetch(blobUrl).then(r => r.arrayBuffer());
        const writer = new ID3Writer(arrayBuffer);
        writer.setFrame('TIT2', title).setFrame('TPE1', [artist]);
        writer.addTag();
        fileBlob = writer.getBlob();
      }

      const file = new File([fileBlob], fileName, { type: 'audio/mpeg' });

      console.log('[Share] file size:', file.size, 'type:', file.type);
      console.log('[Share] canShare(files):', navigator.canShare({ files: [file] }));
      console.log('[Share] calling navigator.share...');
      await navigator.share({ title, text: artist, files: [file] });
      console.log('[Share] done');
    } catch (err) {
      console.error('[Share] error:', err, err instanceof Error ? { name: (err as Error).name, message: (err as Error).message } : null);
      if (err instanceof GDriveAuthError) { toast.error(t('export.shareError')); return; }
      if (err instanceof Error && (err.name === 'AbortError' || err.message === 'no-token')) return;
      toast.error(t('export.shareError'));
    } finally {
      release(fileId);
      setIsSharing(false);
    }
  };

  const handleNarratorVoiceSelect = useCallback(async (voice: GeminiVoice) => {
    setNarratorVoice(voice);
    setNarratorVoiceSelectorOpen(false);
    try {
      await apiFetch(`/api/books/${bookId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book: { audioNarratorVoice: voice } }),
      });
    } catch {
      // non-fatal
    }
  }, [bookId, setNarratorVoice]);

  const handleGenerateAll = useCallback(async () => {
    setIsGeneratingAll(true);
    try {
      for (const chapter of chapters) {
        if (!chapter.hasAudio && !chapter.isAudioGenerating) {
          await sectionAudio.exportAudio(chapter.id);
        }
      }
    } finally {
      setIsGeneratingAll(false);
    }
  }, [chapters, sectionAudio]);

  const openChapterDialog = useCallback((chapterId: string, chapterName: string) => {
    const section = sections.find(s => s.id === chapterId);
    const content = section?.selectedDraft?.content ?? '';
    openContentViewer({
      entityType: 'section-content',
      fieldKey: 'content',
      item: { id: chapterId, content, title: chapterName },
      mode: 'write',
      title: chapterName,
    });
  }, [sections, openContentViewer]);

  const handleSaveChapterContent = useCallback(async (newContent: string) => {
    const item = dialogState.item as { id?: string } | null;
    const sectionId = item?.id;
    if (!sectionId) return;
    const section = sections.find(s => s.id === sectionId);
    try {
      const response = await apiFetch(`/api/books/sections/${sectionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedDraft: { ...section?.selectedDraft, content: newContent },
        }),
      });
      if (!response.ok) throw new Error('Failed to save');
      toast.success(t('export.contentSaved', 'Content saved'));
      closeContentViewer();
    } catch {
      toast.error(t('export.contentSaveFailed', 'Failed to save content'));
    }
  }, [dialogState.item, sections, t, toast, closeContentViewer]);

  // Format duration
  const formatDuration = (ms?: number) => {
    if (!ms) return '0:00';
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  // Format file size
  const formatFileSize = (bytes?: number) => {
    if (!bytes) return '';
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  };

  const downloadFileName = activeLocale !== nativeLocale
    ? `book-audio_${activeLocale}.mp3`
    : 'book-audio.mp3';

  const handleDownload = useCallback(() => {
    if (!downloadUrl) return;
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = downloadFileName;
    a.click();
  }, [downloadUrl, downloadFileName]);

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 px-6 py-2 border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AudioLines className="h-4 w-4 text-violet-500" />
            <h2 className="text-base font-semibold text-text-primary">
              {t('export.fullBookAudio', 'Full Book Audio')}
            </h2>
          </div>
          <LanguageDropdown
            activeLocale={activeLocale}
            nativeLocale={nativeLocale}
            availableLocales={availableLocales}
            onChange={setActiveLocale}
          />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Voice + Mode Picker Card */}
          <div className="rounded-xl border border-border bg-panel p-4 space-y-4">
            <h3 className="font-semibold text-text-primary">
              {t('bookAudio.voiceAndMode', 'Sprecher & Modus')}
            </h3>

            {/* Two voice pickers side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Header voice (left) */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-widest text-text-muted">
                  {t('bookAudio.headerVoiceShort', 'Titel & Kapitel')}
                </label>
                <button
                  type="button"
                  onClick={() => setVoiceSelectorOpen(true)}
                  disabled={isProcessing || isLoading}
                  className={cn(
                    'w-full flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2.5',
                    'text-left transition-colors',
                    'hover:bg-highlight-hover disabled:opacity-50 disabled:cursor-not-allowed',
                  )}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <UserRound className="h-4 w-4 text-violet-500 flex-shrink-0" />
                    <span className="font-medium text-text-primary truncate text-sm">{resolveVoiceDisplayName(selectedVoice)}</span>
                  </span>
                  <span className="text-xs text-violet-500 font-medium flex-shrink-0">
                    {t('bookAudio.changeVoice', 'Ändern')}
                  </span>
                </button>
              </div>

              {/* Narrator voice (right) */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-widest text-text-muted">
                  {t('bookAudio.narratorVoice', 'Erzähler')}
                </label>
                <div className="relative group/narrator">
                  <button
                    type="button"
                    onClick={() => setNarratorVoiceSelectorOpen(true)}
                    disabled={isProcessing || isLoading}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2.5',
                      'text-left transition-colors',
                      'hover:bg-highlight-hover disabled:opacity-50 disabled:cursor-not-allowed',
                    )}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <UserRound className="h-4 w-4 text-accent-mint flex-shrink-0" />
                      <span className="font-medium text-text-primary truncate text-sm">{resolveVoiceDisplayName(narratorVoice)}</span>
                    </span>
                    <span className="text-xs text-accent-mint font-medium flex-shrink-0 pr-6">
                      {t('bookAudio.changeVoice', 'Ändern')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStylePromptOpen(true)}
                    disabled={isProcessing || isLoading}
                    className={cn(
                      'absolute right-2 top-1/2 -translate-y-1/2',
                      'opacity-100 lg:opacity-0 lg:group-hover/narrator:opacity-100 transition-opacity',
                      'p-1 rounded text-text-muted hover:text-accent-violet',
                    )}
                    title={t('bookAudio.editStylePrompt', 'Erzählstil anpassen')}
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Mode toggle */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium uppercase tracking-widest text-text-muted">
                {t('bookAudio.headerMode', 'Modus')}
              </label>
              <div className="flex rounded-xl bg-highlight/50 p-1">
                {(
                  [
                    {
                      value: 'with-section-headers' as const,
                      label: t('bookAudio.modeWithHeaders', 'Buchtitel + Kapitel-Titel'),
                    },
                    {
                      value: 'title-only' as const,
                      label: t('bookAudio.modeTitleOnly', 'Nur Buchtitel'),
                    },
                  ] satisfies Array<{ value: BookAudioHeaderMode; label: string }>
                ).map((opt) => {
                  const active = selectedHeaderMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedHeaderMode(opt.value)}
                      disabled={isProcessing || isLoading}
                      className={cn(
                        'flex-1 py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all',
                        'disabled:opacity-50 disabled:cursor-not-allowed',
                        active
                          ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
                          : 'text-text-muted hover:text-text-secondary',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-text-muted">
                {selectedHeaderMode === 'title-only'
                  ? t(
                      'bookAudio.modeTitleOnlyHint',
                      'Buchtitel zu Beginn, danach die Kapitel ohne gesprochene Zwischen-Titel.',
                    )
                  : t(
                      'bookAudio.modeWithHeadersHint',
                      'Buchtitel zu Beginn, vor jedem Kapitel wird "Abschnitt X – Titel" vorgelesen.',
                    )}
              </p>
            </div>
          </div>

          {/* Chapters Audio Card */}
          <div className="rounded-xl border border-border bg-panel p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-text-primary">
                {t('bookAudio.chaptersAudio', 'Kapitel-Audio')}
              </h3>
              {chapters.some(c => !c.hasAudio && !c.isAudioGenerating) && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleGenerateAll}
                  disabled={isGeneratingAll}
                >
                  {isGeneratingAll ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {t('bookAudio.generateAll', 'Alle generieren')}
                </Button>
              )}
            </div>

            {isCheckingAvailability ? (
              <div className="flex items-center gap-2 text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('export.checkingAvailability', 'Checking availability...')}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Status badge */}
                {isAvailable ? (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500/20 text-green-600 dark:text-green-400">
                    <CheckCircle className="h-5 w-5" />
                    <span className="font-medium">
                      {t('export.allSectionsHaveAudio', 'All sections have audio')}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400">
                    <Clock className="h-5 w-5" />
                    <span className="font-medium">
                      {stats.chaptersWithAudio}/{stats.totalChapters}{' '}
                      {t('export.sectionsHaveAudio', 'sections have audio')}
                    </span>
                  </div>
                )}

                {/* Section list */}
                <div className="space-y-1">
                  {chapters.map((chapter, index) => {
                    const isPlayerOpen = activeChapterPlayerId === chapter.id;
                    return (
                      <div
                        key={chapter.id}
                        className="rounded hover:bg-highlight-hover group"
                      >
                        <div className="flex items-center gap-2 py-1.5 px-2">
                          <span className="w-6 h-6 rounded-full bg-surface flex items-center justify-center text-xs text-text-muted flex-shrink-0">
                            {index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => openChapterDialog(chapter.id, chapter.name)}
                            className="flex-1 text-left text-sm text-text-primary truncate hover:text-violet-500 transition-colors"
                            title={t('bookAudio.editContent', 'Inhalt bearbeiten')}
                          >
                            {chapter.name}
                          </button>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => openChapterDialog(chapter.id, chapter.name)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-highlight-hover text-text-muted hover:text-text-primary transition-all"
                              title={t('bookAudio.editContent', 'Inhalt bearbeiten')}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            {chapter.isAudioGenerating ? (
                              <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                            ) : chapter.hasAudio ? (
                              <div className="flex items-center gap-1">
                                {chapter.audioMediaRef && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveChapterPlayerId(isPlayerOpen ? null : chapter.id)}
                                    className={cn(
                                      'p-1 rounded transition-colors',
                                      isPlayerOpen
                                        ? 'text-accent-mint hover:text-accent-mint/70'
                                        : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 text-text-muted hover:text-accent-mint',
                                    )}
                                    title={isPlayerOpen
                                      ? t('bookAudio.closePlayer', 'Player schließen')
                                      : t('bookAudio.previewAudio', 'Vorhören')}
                                  >
                                    <Play className={cn('h-3.5 w-3.5', isPlayerOpen && 'fill-current')} />
                                  </button>
                                )}
                                {(!!chapter.audioExportedVoice && chapter.audioExportedVoice !== narratorVoice) ||
                                (!!chapter.audioExportedStylePrompt && chapter.audioExportedStylePrompt !== narratorStylePrompt) ? (
                                  <RichTooltip
                                    position="top"
                                    className="w-64"
                                    content={
                                      <AudioMismatchTooltipContent
                                        exportedVoice={chapter.audioExportedVoice}
                                        currentVoice={narratorVoice}
                                        exportedStylePrompt={chapter.audioExportedStylePrompt}
                                        currentStylePrompt={narratorStylePrompt}
                                      />
                                    }
                                  >
                                    <AlertCircle className="h-4 w-4 text-amber-500" />
                                  </RichTooltip>
                                ) : (
                                  <CheckCircle className="h-4 w-4 text-green-500" />
                                )}
                                {chapter.ttsAudio?.masteredStoragePath && (
                                  <span title={t('bookAudio.sectionMastered', 'Gemastert — wird verwendet')}>
                                    <Sparkles className="h-4 w-4 text-violet-500" />
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const confirmed = await confirmAsync({
                                      title: t('bookAudio.regenerateConfirmTitle', 'Audio erneut generieren?'),
                                      message: t('bookAudio.regenerateConfirmMessage', 'Die bestehende Audio-Datei wird ersetzt. Der Vorgang verbraucht Credits.'),
                                      confirmText: t('bookAudio.regenerateConfirm', 'Generieren'),
                                    });
                                    if (confirmed) sectionAudio.exportAudio(chapter.id);
                                  }}
                                  className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded hover:bg-highlight-hover text-text-muted hover:text-text-primary transition-all"
                                  title={t('bookAudio.regenerate', 'Neu generieren')}
                                >
                                  <RefreshCw className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => sectionAudio.exportAudio(chapter.id)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-violet-500/10 hover:bg-violet-500/20 text-violet-600 dark:text-violet-400 transition-colors"
                              >
                                <RefreshCw className="h-3 w-3" />
                                {t('bookAudio.generate', 'Generieren')}
                              </button>
                            )}
                          </div>
                        </div>
                        {isPlayerOpen && chapter.audioMediaRef && (
                          <div className="px-2 pb-2">
                            <LazyAudioPlayer mediaRef={chapter.audioMediaRef} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Processing Card — always visible during generation */}
          {(isProcessing || isLoading) && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <div className="text-center py-6">
                <Loader2 className="h-12 w-12 animate-spin text-violet-500 mx-auto mb-3" />
                <h3 className="font-semibold text-text-primary">
                  {t('export.generatingBookAudio', 'Generating Book Audio...')}
                </h3>
                <p className="text-sm text-text-muted mt-1">
                  {t('export.thisMayTakeAWhile', 'This may take a few moments.')}
                </p>
              </div>
            </div>
          )}

          {/* Existing Audio Card — download + opt-in in-browser player.
              `LazyAudioPlayer` is *not* mounted by default: mounting it
              triggers the GDrive blob fetch (20-100 MB). Clicking "Player
              laden" flips `playerActivated`, which mounts the player and
              fires the fetch. */}
          {hasExistingAudio && !isProcessing && !isLoading && existingExport?.job && downloadUrl && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-text-primary">
                  {t('export.existingExport', 'Existing Export')}
                </h3>
                <span className="flex items-center gap-1 text-xs text-green-600">
                  <CheckCircle className="h-3.5 w-3.5" />
                  {t('export.ready', 'Ready')}
                </span>
              </div>

              {/* Outdated-pick hint — shown when current picks diverge from the
                   metadata of the file in storage. Encourages the user to
                   regenerate by emphasising the regenerate button below. */}
              {isOutdated && (
                <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                  <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                  <p className="text-xs">
                    {t(
                      'bookAudio.outdatedPicks',
                      'Andere Auswahl als beim letzten Export — Hörbuch neu generieren, um Sprecher und Modus zu übernehmen.',
                    )}
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-border bg-surface/50 p-4 space-y-3">
                {/* Info row */}
                <div className="flex items-center gap-2 text-sm text-text-primary">
                  <AudioLines className="h-4 w-4 text-violet-500" />
                  <span className="font-medium">
                    {t('export.bookAudioReady', 'Hörbuch bereit zum Download')}
                  </span>
                  <span className="ml-auto text-xs text-text-muted">
                    {formatFileSize(existingExport.job.fileSizeBytes)}
                    {existingExport.job.audioDurationMs ? (
                      <> · {formatDuration(existingExport.job.audioDurationMs)}</>
                    ) : null}
                  </span>
                </div>

                {/* Player slot — lazy. Without click, no blob fetch happens.
                    Activated state goes through the local `LazyAudioPlayer`
                    which uses `useGDriveMedia` directly so the loading state
                    can render an explicit spinner+label (subtle pulse-only
                    skeleton was hard to spot for small/cached files) and the
                    "ready" state renders a plain `<audio>` with no tinted
                    wrapper bleed-through. */}
                {!playerActivated ? (
                  <div className="space-y-2">
                    <p className="text-xs text-text-muted">
                      {t(
                        'bookAudio.playerHint',
                        'Player lädt das Hörbuch in den Browser-Speicher (kann je nach Größe einen Moment dauern). Für unterwegs lieber die Datei herunterladen.',
                      )}
                    </p>
                    {!existingMediaRef ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400 flex items-start gap-2">
                        <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                        {t(
                          'bookAudio.playerUnavailable',
                          'Player für diesen Export nicht verfügbar (Legacy-Job ohne Storage-Referenz). Bitte neu generieren.',
                        )}
                      </p>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPlayerActivated(true)}
                        className="w-full"
                      >
                        <Play className="w-4 h-4" />
                        {existingExport.job.fileSizeBytes
                          ? t('bookAudio.loadPlayerWithSize', 'Player laden ({{size}})', {
                              size: formatFileSize(existingExport.job.fileSizeBytes),
                            })
                          : t('bookAudio.loadPlayer', 'Player laden')}
                      </Button>
                    )}
                  </div>
                ) : (
                  <LazyAudioPlayer mediaRef={existingMediaRef} />
                )}

                {/* Action row */}
                <div className="flex items-center justify-end gap-1">
                  <IconButton
                    size="md"
                    styleMode="outline"
                    variant={isOutdated ? 'cta' : 'primary'}
                    onClick={handleExport}
                    disabled={isProcessing}
                    tooltip={t('export.regenerate', 'Regenerate')}
                  >
                    {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  </IconButton>
                  <IconButton
                    size="md"
                    styleMode="outline"
                    onClick={handleDownload}
                    tooltip={t('export.download', 'Download')}
                  >
                    <Download className="w-4 h-4" />
                  </IconButton>
                  {canShareFiles && (
                    <IconButton
                      size="md"
                      styleMode="outline"
                      onClick={openShareModal}
                      disabled={isSharing}
                      tooltip={isSharing ? t('export.sharing') : t('export.shareAudio')}
                    >
                      {isSharing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                    </IconButton>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Generate Card */}
          {!hasExistingAudio && !isProcessing && !isLoading && (
            <div className="rounded-xl border border-border bg-panel p-4">
              <div className="text-center py-6">
                {hasError ? (
                  <>
                    <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-3" />
                    <h3 className="font-semibold text-text-primary">
                      {t('export.generationFailed', 'Generation Failed')}
                    </h3>
                    <p className="text-sm text-red-500 mt-1">{error}</p>
                    <Button variant="primary" className="mt-4" onClick={handleExport}>
                      {t('export.retry', 'Retry')}
                    </Button>
                  </>
                ) : !isAvailable ? (
                  <>
                    <Volume2 className="h-12 w-12 text-text-muted mx-auto mb-3" />
                    <h3 className="font-semibold text-text-primary">
                      {t('export.generateSectionAudioFirst', 'Generate Section Audio First')}
                    </h3>
                    <p className="text-sm text-text-muted mt-1">
                      {t(
                        'export.needAllSectionAudio',
                        'All sections need audio before generating the full book audio.',
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <AudioLines className="h-12 w-12 text-violet-500 mx-auto mb-3" />
                    <h3 className="font-semibold text-text-primary">
                      {t('export.readyToGenerate', 'Ready to Generate')}
                    </h3>
                    <p className="text-sm text-text-muted mt-1">
                      {t(
                        'export.allSectionsReady',
                        'All sections have audio. Click below to generate the full book.',
                      )}
                    </p>
                    <Button variant="cta" size="lg" className="mt-4" onClick={handleExport}>
                      {t('export.generateBookAudio', 'Generate Book Audio')}
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Cost info */}
          <p className="text-xs text-text-muted text-center">
            {t(
              'export.bookAudioCostInfo',
              '1.000 Credits + TTS-Kosten für Buchtitel und (im Modus mit Kapitel-Titeln) die Section-Header.',
            )}
          </p>
        </div>
      </div>

      {/* Header Voice Picker Modal */}
      <TTSVoiceSelectorV2
        isOpen={voiceSelectorOpen}
        onClose={() => setVoiceSelectorOpen(false)}
        directVoice={selectedVoice}
        onDirectSelect={(voice) => {
          setSelectedVoice(voice);
          setVoiceSelectorOpen(false);
        }}
        allowAdminProviders
      />

      {/* Narrator Voice Picker Modal */}
      <TTSVoiceSelectorV2
        isOpen={narratorVoiceSelectorOpen}
        onClose={() => setNarratorVoiceSelectorOpen(false)}
        directVoice={narratorVoice as GeminiVoice}
        onDirectSelect={handleNarratorVoiceSelect}
        allowAdminProviders
        bookLanguage={(bookLanguage as 'de' | 'en') || 'de'}
        narratorStyle={{ stylePrompt: narratorStylePrompt, bookType }}
      />

      {/* Narrator Style Prompt Dialog */}
      {shareMetaOpen && (
        <ShareMetaDialog
          defaultTitle={existingExport?.bookTitle ?? 'Book Audio'}
          onClose={() => setShareMetaOpen(false)}
          onShare={handleShare}
        />
      )}

      {stylePromptOpen && (
        <NarratorStylePromptDialog
          bookId={bookId}
          currentPrompt={narratorStylePrompt}
          bookType={bookType}
          bookLanguage={(bookLanguage as 'de' | 'en') || 'de'}
          onClose={() => setStylePromptOpen(false)}
          onSave={(value) => {
            setNarratorStylePrompt(value);
            setStylePromptOpen(false);
          }}
        />
      )}

      {/* Content Dialog for text editing */}
      <ContentDialog
        visible={dialogState.visible}
        mode={dialogState.mode}
        title={dialogState.title}
        content={dialogState.content}
        entityType={dialogState.entityType}
        onClose={closeContentViewer}
        onSave={handleSaveChapterContent}
        defaultMaximized
        features={{ tts: false, textAnalysis: true, renderMarkdown: false }}
      />
    </div>
  );
}

interface ShareMetaDialogProps {
  defaultTitle: string;
  onClose: () => void;
  onShare: (artist: string, title: string, skipId3?: boolean) => void;
}

function ShareMetaDialog({ defaultTitle, onClose, onShare }: ShareMetaDialogProps) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(defaultTitle);
  const [artist, setArtist] = useState('scribomate.ai');

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-base font-semibold text-text-primary">
            {t('export.shareMetaTitle', 'Audio teilen')}
          </h3>
          <p className="text-xs text-text-muted mt-1">
            {t('export.shareMetaHint', 'Diese Angaben erscheinen als Metadaten in der geteilten Datei.')}
          </p>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-text-secondary block" htmlFor="share-title">
              {t('export.shareMetaFieldTitle', 'Titel')}
            </label>
            <input
              id="share-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-md text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-violet/40"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-text-secondary block" htmlFor="share-artist">
              {t('export.shareMetaFieldArtist', 'Künstler')}
            </label>
            <input
              id="share-artist"
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-md text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-violet/40"
            />
          </div>
        </div>

        <div className="flex justify-between gap-2">
          <Button variant="secondary" size="sm" onClick={() => onShare('', '', true)}>
            {t('export.shareMetaSkip', 'Ohne Metadaten')}
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              {t('common.cancel', 'Abbrechen')}
            </Button>
            <Button variant="cta" size="sm" onClick={() => onShare(artist.trim() || 'scribomate.ai', title.trim() || defaultTitle)}>
              <Share2 className="w-3.5 h-3.5" />
              {t('export.shareMetaContinue', 'Weiter')}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
