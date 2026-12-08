/**
 * PDFDetail Component
 *
 * Detail view for PDF export with section preview and image positioning.
 *
 * Layout:
 * - Desktop (≥lg): Two-column — Section list (left) + Section preview (right)
 * - Mobile (<lg): 3-state push navigation: overview → sections → preview
 *
 * Image selection and positioning is done via the "Position Images" button
 * which opens the ImagePositionEditor fullscreen overlay.
 *
 * @since PDF Moment Images Feature v1.0
 * @updated PDF Image Positioning Feature v1.1
 * @updated Mobile UX (Option B: Master-Detail-Push)
 */

'use client';

import React, { useState, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  FileText,
  Loader2,
  CheckCircle,
  Clock,
  AlertCircle,
  RefreshCw,
  Eye,
  Download,
  ExternalLink,
  Image,
  Check,
  Move,
  ChevronRight,
} from 'lucide-react';
import { useExportStudio } from '../ExportStudioContext';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/design-system/IconButton';
import { Button } from '@/components/design-system/Button';
import { useQuotaContext } from '@/lib/contexts/QuotaContext';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { PDFAudioPanel } from './PDFAudioPanel';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import { cn } from '@/lib/utils/cn';
import { SectionPreview } from '@/components/shared/ExportStudio/ImagePositionEditor/SectionPreview';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { pickPlayableMediaRef } from '@/lib/services/audio-mastering';
import type { BookSection } from '@/types/ScribomateBookData';
import { LanguageDropdown } from '@/components/shared/ExportStudio/components/LanguageDropdown';
import { useSectionTranslations } from '@/lib/hooks/exports/useSectionTranslations';
import { getAvailableLocalesForTimeline } from '@/lib/utils/translationTimeline.utils';
import { useAvailableMomentImageOptions } from '@/lib/hooks/illustration/useAvailableMomentImageOptions';

// Dynamic import for PDFViewerModal to avoid SSR issues with react-pdf
const PDFViewerModal = dynamic(
  () => import('@/components/shared/modals/PDFViewerModal'),
  {
    ssr: false,
    loading: () => null,
  }
);

// Dynamic import for ImagePositionEditor to avoid SSR issues with dnd-kit
const ImagePositionEditor = dynamic(
  () =>
    import('@/components/shared/ExportStudio/ImagePositionEditor').then(
      (mod) => mod.ImagePositionEditor
    ),
  {
    ssr: false,
    loading: () => null,
  }
);

type MobileView = 'overview' | 'preview';

export function PDFDetail() {
  const { t } = useTranslation();
  const {
    bookId,
    bookLanguage,
    pdfExport,
    sectionAudio,
    chapters,
    illustration,
    momentLayout,
    sectionMoments,
    sections,
    setMobileBackOverride,
  } = useExportStudio();

  // Cross-section image catalog (base + variants) for the library picker on
  // empty snap zones inside ImagePositionEditor.
  const { momentImageOptions: availableMomentImageOptions } = useAvailableMomentImageOptions({
    bookId,
    illustrationData: illustration.illustrationData,
    chapters,
  });

  // Mobile navigation state
  const [mobileView, setMobileView] = useState<MobileView>('overview');

  // Register back-step override in shell so the single top-level back button
  // navigates within this view instead of exiting to the nav list.
  React.useEffect(() => {
    if (mobileView === 'preview') {
      setMobileBackOverride(() => () => setMobileView('overview'));
    } else {
      setMobileBackOverride(null);
    }
    return () => setMobileBackOverride(null);
  }, [mobileView, setMobileBackOverride]);

  // Language selection for PDF export
  const nativeLocale = bookLanguage || 'de';
  const [activeLocale, setActiveLocale] = useState<string>(nativeLocale);
  const sectionTranslations = useSectionTranslations(bookId);

  const availableLocales = useMemo(() => {
    if (!sectionTranslations.sections.length) {
      return [{ locale: nativeLocale, ready: true, missingTts: 0, missingTranslation: 0 }];
    }
    return getAvailableLocalesForTimeline(sectionTranslations.sections, nativeLocale);
  }, [sectionTranslations.sections, nativeLocale]);

  const {
    exportPDF,
    jobStatus,
    isLoading,
    error,
    downloadUrl,
    viewMediaRef,
    exists,
    contentChanged,
    isChecking,
    lastExportedAt,
  } = pdfExport;

  const isProcessing = jobStatus?.status === 'PENDING' || jobStatus?.status === 'PROCESSING';
  const hasError = !!error || jobStatus?.status === 'ERROR';

  // Credit check
  const { credits } = useQuotaContext();
  const pdfCost = EXPORT_CONFIG.pricing.pdf.credits;
  const userCredits = credits?.remainingCredits ?? 0;
  const hasEnoughCredits = userCredits >= pdfCost;

  // PDF Viewer Modal state
  const [showViewer, setShowViewer] = useState(false);

  // Image Position Editor state
  const [showPositionEditor, setShowPositionEditor] = useState(false);

  // For translated locales: override all audio fields with translated TTS data
  const localizedAudioSections = useMemo(() => {
    if (activeLocale === nativeLocale || !sectionTranslations.sections.length) {
      return sectionAudio.sections;
    }
    return sectionAudio.sections.map((s) => {
      const translationData = sectionTranslations.sections.find((t) => t.id === s.sectionId);
      const localeTranslation = translationData?.translations?.[activeLocale];
      const ttsAudio = localeTranslation?.ttsAudio;
      const hasTts = !!ttsAudio?.storagePath;
      // AM03: prefer mastered over original (symmetrical to the native-locale
      // path on the server). Helper also strips legacy proxy URLs down to the
      // bare GDrive fileId.
      const mediaRef = pickPlayableMediaRef(ttsAudio ?? null);
      const downloadUrl =
        mediaRef && mediaRef.kind === 'gdrive'
          ? `https://drive.google.com/uc?id=${mediaRef.fileId}&export=download`
          : null;
      return {
        ...s,
        sectionName: localeTranslation?.name || s.sectionName,
        downloadUrl,
        mediaRef,
        hasAudio: hasTts,
        contentChanged: false,
        activeJob: null,
        lastExport: hasTts ? {
          id: '',
          completedAt: ttsAudio!.generatedAt,
          expiresAt: null,
          audioDurationMs: ttsAudio!.audioDurationMs,
          audioFormat: 'mp3',
          fileSizeBytes: null,
          ttsVoice: ttsAudio!.ttsVoice ?? null,
        } : null,
      };
    });
  }, [sectionAudio.sections, activeLocale, nativeLocale, sectionTranslations.sections]);

  // Memoize rightPanel to prevent PDFViewerModal rerenders
  const rightPanelContent = useMemo(
    () => (
      <PDFAudioPanel
        sections={localizedAudioSections}
        isChecking={sectionAudio.isChecking}
      />
    ),
    [localizedAudioSections, sectionAudio.isChecking]
  );

  const handleCloseViewer = useCallback(() => setShowViewer(false), []);
  const handleClosePositionEditor = useCallback(() => setShowPositionEditor(false), []);
  const handleOpenPositionEditor = useCallback(() => setShowPositionEditor(true), []);

  // Selected section for moment selection (right panel)
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);

  // Get illustration data
  const illustrationData = illustration.illustrationData;

  // Build section data with moment info (show ALL sections)
  const allSections = useMemo(() => {
    return chapters.map((chapter) => {
      const sectionData = illustrationData?.sections?.[chapter.id];
      let momentsWithImages: SectionMoment[] = [];
      let totalMoments = 0;

      if (sectionData && isSectionIllustration(sectionData)) {
        totalMoments = sectionData.moments.length;
        momentsWithImages = sectionData.moments.filter((m) => m.image?.imageUrl);
      }

      const selectedCount = momentLayout.getSelectedCount(chapter.id);
      const momentsWithImagesCount = momentsWithImages.length;

      return {
        id: chapter.id,
        name: chapter.name,
        index: chapter.index,
        moments: momentsWithImages,
        totalMoments,
        momentsWithImagesCount,
        selectedCount,
      };
    });
  }, [chapters, illustrationData, momentLayout]);

  // Auto-select first section
  React.useEffect(() => {
    if (!selectedSectionId && allSections.length > 0) {
      setSelectedSectionId(allSections[0].id);
    }
  }, [selectedSectionId, allSections]);

  // Get selected section
  const selectedSection = allSections.find((s) => s.id === selectedSectionId);

  // Helper to get section content for preview (locale-aware)
  const getSectionContent = useCallback(
    (sectionId: string): string => {
      if (activeLocale !== nativeLocale) {
        const translationData = sectionTranslations.sections.find(s => s.id === sectionId);
        const localeTranslation = translationData?.translations?.[activeLocale];
        if (localeTranslation?.content) {
          return localeTranslation.content;
        }
      }

      const section = sections.find((s) => s.id === sectionId);
      if (!section) return '';
      return getPrioritizedSectionContent(section as BookSection);
    },
    [sections, activeLocale, nativeLocale, sectionTranslations.sections]
  );

  // Total stats (only count sections with images)
  const totalMomentsWithImages = allSections.reduce(
    (sum, s) => sum + s.momentsWithImagesCount,
    0
  );
  const totalSelected = allSections.reduce(
    (sum, s) => sum + s.selectedCount,
    0
  );

  // PDF available for preview
  const pdfAvailable = !isProcessing && downloadUrl && !contentChanged;

  // Handle export
  const handleExport = async () => {
    if (momentLayout.hasUnsavedChanges) {
      await momentLayout.saveNow();
    }
    try {
      await exportPDF(activeLocale !== nativeLocale ? activeLocale : undefined);
    } catch {
      // Error handled by hook
    }
  };

  const handleInAppPreview = () => {
    if (downloadUrl) setShowViewer(true);
  };

  const handlePreviewNewTab = () => {
    if (downloadUrl) window.open(downloadUrl, '_blank');
  };

  const handleDownload = () => {
    if (downloadUrl) {
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = activeLocale !== nativeLocale ? `book_${activeLocale}.pdf` : 'book.pdf';
      link.click();
    }
  };

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleToggleAllInSection = (sectionId: string) => {
    const section = allSections.find((s) => s.id === sectionId);
    if (!section || section.momentsWithImagesCount === 0) return;
    const allMomentIds = section.moments.map((m) => m.id);
    const allSelected = section.selectedCount === section.momentsWithImagesCount;
    if (allSelected) {
      momentLayout.deselectAllInSection(sectionId);
    } else {
      momentLayout.selectAllInSection(sectionId, allMomentIds);
    }
  };

  const getStatusDisplay = () => {
    if (isProcessing) {
      return {
        icon: <Loader2 className="h-5 w-5 animate-spin text-violet-500" />,
        text: t('export.generatingPdf', 'Generating PDF...'),
        bgClass: 'bg-violet-500/20',
        textClass: 'text-violet-600 dark:text-violet-400',
      };
    }
    if (hasError) {
      return {
        icon: <AlertCircle className="h-5 w-5 text-red-500" />,
        text: t('export.generationFailed', 'Generation Failed'),
        bgClass: 'bg-red-500/20',
        textClass: 'text-red-600 dark:text-red-400',
      };
    }
    if (exists && !contentChanged) {
      return {
        icon: <CheckCircle className="h-5 w-5 text-green-500" />,
        text: t('export.pdfReady', 'PDF is ready'),
        bgClass: 'bg-green-500/20',
        textClass: 'text-green-600 dark:text-green-400',
      };
    }
    if (exists && contentChanged) {
      return {
        icon: <RefreshCw className="h-5 w-5 text-amber-500" />,
        text: t('export.contentChangedRegenerate', 'Content changed'),
        bgClass: 'bg-amber-500/20',
        textClass: 'text-amber-600 dark:text-amber-400',
      };
    }
    return {
      icon: <Clock className="h-5 w-5 text-text-muted" />,
      text: t('export.noPdfYet', 'No PDF generated yet'),
      bgClass: 'bg-surface',
      textClass: 'text-text-muted',
    };
  };

  const status = getStatusDisplay();

  // Shared section list item renderer (used in both desktop sidebar and mobile sections view)
  const renderSectionItem = (
    section: typeof allSections[number],
    opts: { showChevron?: boolean; onRowClick?: () => void } = {}
  ) => {
    const isSelected = section.id === selectedSectionId;
    const hasImages = section.momentsWithImagesCount > 0;
    const allSelected = hasImages && section.selectedCount === section.momentsWithImagesCount;
    const someSelected = section.selectedCount > 0 && !allSelected;

    return (
      <button
        key={section.id}
        onClick={() => {
          setSelectedSectionId(section.id);
          opts.onRowClick?.();
        }}
        className={cn(
          'w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors',
          isSelected && !opts.showChevron
            ? 'bg-violet-500/20 border border-violet-500/50'
            : 'hover:bg-highlight-hover border border-transparent'
        )}
      >
        {/* Checkbox indicator */}
        {hasImages ? (
          <span
            onClick={(e) => {
              e.stopPropagation();
              handleToggleAllInSection(section.id);
            }}
            className={cn(
              'flex-shrink-0 w-5 h-5 rounded flex items-center justify-center cursor-pointer',
              allSelected
                ? 'bg-violet-500 text-white'
                : someSelected
                  ? 'bg-violet-500/50 text-white'
                  : 'border border-border hover:border-violet-500'
            )}
          >
            {allSelected && <Check className="w-3 h-3" />}
            {someSelected && !allSelected && <div className="w-2 h-0.5 bg-white" />}
          </span>
        ) : (
          <span className="flex-shrink-0 w-5 h-5 rounded border border-border/50 bg-surface/50" />
        )}

        {/* Section info */}
        <div className="flex-1 min-w-0">
          <p className={cn(
            'text-sm font-medium truncate',
            hasImages ? 'text-text-primary' : 'text-text-muted'
          )}>
            {section.index + 1}. {section.name}
          </p>
        </div>

        {/* Count badge or chevron */}
        {opts.showChevron ? (
          <ChevronRight className="flex-shrink-0 w-4 h-4 text-text-muted" />
        ) : hasImages ? (
          <span className={cn(
            'flex-shrink-0 text-xs px-1.5 py-0.5 rounded-full',
            section.selectedCount > 0
              ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
              : 'bg-surface text-text-muted'
          )}>
            {section.selectedCount}/{section.momentsWithImagesCount}
          </span>
        ) : (
          <span className="flex-shrink-0 text-xs text-text-muted">—</span>
        )}
      </button>
    );
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 px-4 lg:px-6 py-2 border-b border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-violet-500" />
            <h2 className="text-base font-semibold text-text-primary">
              {t('export.pdfExport', 'PDF Export')}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {/* Position Images button — mobile only, visible when previewing a section with images */}
            {mobileView === 'preview' && selectedSection && selectedSection.momentsWithImagesCount > 0 && (
              <Button
                variant="cta"
                size="sm"
                onClick={handleOpenPositionEditor}
                className="lg:hidden"
              >
                <Move className="w-3.5 h-3.5 mr-1.5" />
                {t('export.imagePosition.button', 'Position Images')}
              </Button>
            )}
            <LanguageDropdown
              activeLocale={activeLocale}
              nativeLocale={nativeLocale}
              availableLocales={availableLocales}
              onChange={setActiveLocale}
            />
          </div>
        </div>
      </div>

      {/* ── MOBILE: Overview ── */}
      {mobileView === 'overview' && (
        <div className="lg:hidden flex-1 flex flex-col overflow-y-auto">
          {/* Status badge */}
          <div className="px-4 py-3 border-b border-border">
            <div className={cn('flex items-center gap-2 px-3 py-2 rounded-lg', status.bgClass)}>
              {status.icon}
              <span className={cn('font-medium text-sm', status.textClass)}>{status.text}</span>
              {lastExportedAt && exists && !isProcessing && (
                <span className="text-xs text-text-muted ml-auto">{formatDate(lastExportedAt)}</span>
              )}
            </div>
            {hasError && error && (
              <p className="text-sm text-red-500 mt-2">{error}</p>
            )}
          </div>

          {/* Actions */}
          <div className="px-4 py-3 flex flex-col gap-2 border-b border-border">
            {/* Download — primary CTA */}
            {pdfAvailable && (
              <Button variant="cta" size="sm" onClick={handleDownload} className="w-full justify-center">
                <Download className="h-4 w-4 mr-2" />
                {t('export.downloadPdf', 'Download PDF')}
              </Button>
            )}

            {/* Generate / Regenerate */}
            <Button
              variant={!hasEnoughCredits ? 'secondary' : exists && !contentChanged ? 'secondary' : 'cta'}
              size="sm"
              onClick={handleExport}
              disabled={isLoading || isProcessing || !hasEnoughCredits}
              className="w-full justify-center"
              title={!hasEnoughCredits
                ? t('export.insufficientCreditsTooltip', 'Required: {{required}} credits, Available: {{current}} credits', { required: pdfCost.toLocaleString(), current: userCredits.toLocaleString() })
                : undefined}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {t('export.generating', 'Generating...')}
                </>
              ) : !hasEnoughCredits ? (
                t('export.insufficientCredits', 'Insufficient Credits')
              ) : exists && !contentChanged ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  {t('export.regeneratePdf', 'Regenerate')} ({pdfCost.toLocaleString()} Credits)
                </>
              ) : (
                <>
                  <FileText className="h-4 w-4 mr-2" />
                  {t('export.generatePdf', 'Generate PDF')} ({pdfCost.toLocaleString()} Credits)
                </>
              )}
            </Button>

            {/* Preview icon buttons */}
            {pdfAvailable && (
              <div className="flex items-center gap-2">
                <IconButton
                  onClick={handleInAppPreview}
                  size="md"
                  styleMode="outline"
                  tooltip={t('pdfPreview.inApp', 'Preview in app')}
                  className="flex-1"
                >
                  <Eye className="w-4 h-4" />
                </IconButton>
                <IconButton
                  onClick={handlePreviewNewTab}
                  size="md"
                  styleMode="outline"
                  tooltip={t('pdfPreview.newTab', 'Open in new tab')}
                  className="flex-1"
                >
                  <ExternalLink className="w-4 h-4" />
                </IconButton>
              </div>
            )}
          </div>

          {/* Sections list — inline on overview */}
          <div className="border-b border-border">
            <div className="px-4 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Image className="h-4 w-4 text-violet-500" />
                <span className="font-medium text-sm text-text-primary">
                  {t('export.sections', 'Sections')}
                </span>
              </div>
              {totalMomentsWithImages > 0 ? (
                <span className="text-xs text-text-muted">
                  {totalSelected}/{totalMomentsWithImages} {t('export.imagesSelected', 'images selected')}
                </span>
              ) : (
                <span className="text-xs text-text-muted">
                  {t('export.noImagesAvailable', 'No images available')}
                </span>
              )}
            </div>
            <div className="px-2 pb-2 space-y-1">
              {allSections.map((section) =>
                renderSectionItem(section, {
                  showChevron: true,
                  onRowClick: () => setMobileView('preview'),
                })
              )}
            </div>
          </div>

          {/* Cost info */}
          <div className="px-4 py-3 mt-auto">
            <p className="text-xs text-text-muted text-center">
              {t('export.pdfCostInfo', '1,000 credits per PDF export')}
            </p>
          </div>
        </div>
      )}

      {/* ── MOBILE: Section preview ── */}
      {mobileView === 'preview' && (
        <div className="lg:hidden flex-1 flex flex-col overflow-hidden">
          {selectedSection && (
            <div className="px-3 py-2 border-b border-border bg-surface/50 flex items-center gap-3">
              {/* Toggle all checkbox */}
              {selectedSection.momentsWithImagesCount > 0 && (
                <span
                  onClick={() => handleToggleAllInSection(selectedSection.id)}
                  className={cn(
                    'flex-shrink-0 w-5 h-5 rounded flex items-center justify-center cursor-pointer',
                    selectedSection.selectedCount === selectedSection.momentsWithImagesCount
                      ? 'bg-violet-500 text-white'
                      : selectedSection.selectedCount > 0
                        ? 'bg-violet-500/50 text-white'
                        : 'border border-border hover:border-violet-500'
                  )}
                >
                  {selectedSection.selectedCount === selectedSection.momentsWithImagesCount && (
                    <Check className="w-3 h-3" />
                  )}
                  {selectedSection.selectedCount > 0 &&
                    selectedSection.selectedCount < selectedSection.momentsWithImagesCount && (
                      <div className="w-2 h-0.5 bg-white" />
                    )}
                </span>
              )}
              <span className="text-xs text-text-muted">
                {selectedSection.selectedCount}/{selectedSection.momentsWithImagesCount} {t('export.imagesSelected', 'images selected')}
              </span>
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-4">
            {selectedSection ? (
              <SectionPreview
                content={getSectionContent(selectedSection.id)}
                title={selectedSection.name}
                selectedMoments={selectedSection.moments.filter((m) =>
                  momentLayout.isMomentSelected(selectedSection.id, m.id)
                )}
                momentPlacements={momentLayout.momentPlacements}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-text-muted">
                {t('export.selectSectionToView', 'Select a section to view')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── DESKTOP: Header Row + Two-Column Layout ── */}
      <div className="hidden lg:flex flex-col flex-1 overflow-hidden">
        {/* Header Row: Status + Actions */}
        <div className="flex-shrink-0 px-6 py-3 border-b border-border bg-surface/50">
          <div className="flex items-center justify-between gap-4">
            {/* Status */}
            <div className={cn('flex items-center gap-2 px-3 py-1.5 rounded-lg', status.bgClass)}>
              {status.icon}
              <span className={cn('font-medium text-sm', status.textClass)}>
                {status.text}
              </span>
              {lastExportedAt && exists && !isProcessing && (
                <span className="text-xs text-text-muted ml-2">
                  {formatDate(lastExportedAt)}
                </span>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2">
              {totalMomentsWithImages > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleOpenPositionEditor}
                >
                  <Move className="h-4 w-4 mr-2" />
                  {t('export.imagePosition.button', 'Position Images')}
                </Button>
              )}

              {pdfAvailable && (
                <>
                  <IconButton
                    onClick={handleInAppPreview}
                    size="md"
                    styleMode="outline"
                    tooltip={t('pdfPreview.inApp', 'Preview in app')}
                  >
                    <Eye className="w-4 h-4" />
                  </IconButton>
                  <IconButton
                    onClick={handlePreviewNewTab}
                    size="md"
                    styleMode="outline"
                    tooltip={t('pdfPreview.newTab', 'Open in new tab')}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </IconButton>
                  <IconButton
                    onClick={handleDownload}
                    size="md"
                    styleMode="tinted"
                    variant="cta"
                    tooltip={t('export.downloadPdf', 'Download PDF')}
                  >
                    <Download className="w-4 h-4" />
                  </IconButton>
                </>
              )}

              <Button
                variant={!hasEnoughCredits ? 'secondary' : exists && !contentChanged ? 'secondary' : 'cta'}
                size="sm"
                onClick={handleExport}
                disabled={isLoading || isProcessing || !hasEnoughCredits}
                title={!hasEnoughCredits
                  ? t('export.insufficientCreditsTooltip', 'Required: {{required}} credits, Available: {{current}} credits', { required: pdfCost.toLocaleString(), current: userCredits.toLocaleString() })
                  : undefined}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {t('export.generating', 'Generating...')}
                  </>
                ) : !hasEnoughCredits ? (
                  t('export.insufficientCredits', 'Insufficient Credits')
                ) : exists && !contentChanged ? (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2" />
                    {t('export.regeneratePdf', 'Regenerate')} ({pdfCost.toLocaleString()} Credits)
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4 mr-2" />
                    {t('export.generatePdf', 'Generate PDF')} ({pdfCost.toLocaleString()} Credits)
                  </>
                )}
              </Button>
            </div>
          </div>

          {hasError && error && (
            <p className="text-sm text-red-500 mt-2">{error}</p>
          )}
        </div>

        {/* Two-Column Content: Section List + Preview */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Column: Section List */}
          <div className="w-64 flex-shrink-0 border-r border-border overflow-y-auto">
            <div className="p-3 border-b border-border bg-surface/50">
              <div className="flex items-center gap-2">
                <Image className="h-4 w-4 text-violet-500" />
                <span className="font-medium text-sm text-text-primary">
                  {t('export.sections', 'Sections')}
                </span>
              </div>
              {totalMomentsWithImages > 0 ? (
                <p className="text-xs text-text-muted mt-1">
                  {totalSelected}/{totalMomentsWithImages} {t('export.imagesSelected', 'images selected')}
                </p>
              ) : (
                <p className="text-xs text-text-muted mt-1">
                  {t('export.noImagesAvailable', 'No images available')}
                </p>
              )}
            </div>
            <div className="p-2 space-y-1">
              {allSections.map((section) => renderSectionItem(section))}
            </div>
          </div>

          {/* Right Column: Section Preview (readonly) */}
          <div className="flex-1 overflow-y-auto p-4">
            {selectedSection ? (
              <SectionPreview
                content={getSectionContent(selectedSection.id)}
                title={selectedSection.name}
                selectedMoments={selectedSection.moments.filter((m) =>
                  momentLayout.isMomentSelected(selectedSection.id, m.id)
                )}
                momentPlacements={momentLayout.momentPlacements}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-text-muted">
                {t('export.selectSectionToView', 'Select a section to view')}
              </div>
            )}
          </div>
        </div>

        {/* Cost info */}
        <div className="flex-shrink-0 px-6 py-2 border-t border-border">
          <p className="text-xs text-text-muted text-center">
            {t('export.pdfCostInfo', '1,000 credits per PDF export')}
          </p>
        </div>
      </div>

      {/* Saving indicator */}
      {momentLayout.isSaving && (
        <div className="absolute bottom-4 right-4 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-panel border border-border shadow-lg">
          <Loader2 className="h-3 w-3 animate-spin text-violet-500" />
          <span className="text-xs text-text-muted">
            {t('export.savingSelection', 'Saving...')}
          </span>
        </div>
      )}

      {/* PDF Viewer Modal */}
      <PDFViewerModal
        visible={showViewer}
        pdfMediaRef={viewMediaRef}
        rightPanel={rightPanelContent}
        onClose={handleCloseViewer}
      />

      {/* Image Position Editor */}
      <ImagePositionEditor
        visible={showPositionEditor}
        sections={sections as BookSection[]}
        initialSectionId={selectedSectionId ?? undefined}
        illustrationData={illustrationData}
        selectedMoments={momentLayout.selectedMoments}
        momentPlacements={momentLayout.momentPlacements}
        emptySnapPoints={momentLayout.emptySnapPoints}
        setMomentPlacement={momentLayout.setMomentPlacement}
        clearMomentPlacement={momentLayout.clearMomentPlacement}
        addEmptySnapPoint={momentLayout.addEmptySnapPoint}
        removeEmptySnapPoint={momentLayout.removeEmptySnapPoint}
        onClose={handleClosePositionEditor}
        availableMomentImageOptions={availableMomentImageOptions}
        addMomentFromImage={sectionMoments.addMomentFromImage}
      />
    </div>
  );
}
