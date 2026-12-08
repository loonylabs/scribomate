/**
 * EPUBDetail Component
 *
 * Detail view for EPUB export in ExportStudio.
 * Phase 1 (Story 1): Generate pages + page count.
 * Phase 2 (Story 2): Full page layout editor with templates, navigation, and image assignment.
 * Phase 3 (Story 3): Cover generation (LLM concept + TTI image).
 * Phase 4 (Story 4): EPUB export with download.
 * Phase 5: Flow editor with page break markers (replaces old page-by-page editor).
 *
 * @since KDP EPUB Publishing Feature v1.0
 * @updated EPUB Flow Editor v2.0
 */

'use client';

import React, { useCallback, useState, useMemo, useEffect } from 'react';
import { BookOpen, Loader2, FileText, Download, RefreshCw } from 'lucide-react';
import { useExportStudio } from '../ExportStudioContext';
import { useEpubPageLayout } from '@/lib/hooks/epub/useEpubPageLayout';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { EpubFlowEditor } from '../EpubEditor/EpubFlowEditor';
import { EpubCoverEditor } from '../EpubEditor/EpubCoverEditor';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { AvailableMoment } from '../EpubEditor/EpubImagePicker';
import type { MomentImageOption } from '@/components/shared/ImagePicker';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EPUBDetail() {
  const { t } = useTranslation();
  const {
    bookId,
    sections,
    illustration,
    momentLayout: momentLayoutHook,
    characterIllustrations,
    coverRefIds,
    setCoverRefIds,
    coverCharRefs,
    setCoverCharRefs,
    epubExport,
  } = useExportStudio();

  const { selectedMoments } = momentLayoutHook;

  const {
    layout,
    isLoading,
    error,
    generatePages,
    updatePage,
    reorderPages,
    deletePage,
    addPageAfter,
    updateCover,
    // Flow editor
    initFlowState,
    insertPageBreak,
    removePageBreak,
    updatePageConfig,
    setActiveSectionId,
    flowEditorState,
    flowSections,
    // Persistence
    isSaving,
    hasUnsavedChanges,
    lastSavedAt,
  } = useEpubPageLayout(bookId);

  const {
    status: exportStatus,
    downloadUrl,
    errorMessage: exportError,
    fileSizeBytes,
    isExporting,
    exportEPUB,
    reset: resetExport,
  } = epubExport;

  const [isGenerating, setIsGenerating] = useState(false);

  const hasSections = sections.length > 0;
  const hasPages = layout && layout.pages.length > 0;
  const hasFlowState = !!layout?.flowEditorState;

  // Keep flowSections updated when sections change (for derivation)
  const effectiveSections = flowSections.length > 0 ? flowSections : sections;

  // Build flat list of moments with images for cover Image Reference Modal
  const availableMomentsForCover: MomentImageOption[] = useMemo(() => {
    const illustrationData = illustration.illustrationData;
    if (!illustrationData?.sections) return [];
    const result: MomentImageOption[] = [];
    for (const section of sections) {
      const sectionData = illustrationData.sections[section.id];
      if (!isSectionIllustration(sectionData)) continue;
      for (const moment of sectionData.moments) {
        if (!moment.image?.imageUrl || !moment.image?.storagePath) continue;
        result.push({
          id: moment.id,
          title: moment.title,
          description: moment.description,
          storagePath: moment.image.storagePath,
          imageUrl: moment.image.imageUrl,
          sectionId: section.id,
          sectionName: section.name,
        });
      }
    }
    return result;
  }, [illustration.illustrationData?.sections, sections]);

  const handleGeneratePages = useCallback(async () => {
    setIsGenerating(true);
    try {
      await initFlowState({
        sections,
        illustrationData: illustration.illustrationData,
        selectedMoments: selectedMoments ?? {},
      });
    } finally {
      setIsGenerating(false);
    }
  }, [initFlowState, sections, illustration.illustrationData, selectedMoments]);

  // Build available moments from illustration data for the image picker
  const availableMoments: AvailableMoment[] = useMemo(() => {
    const illData = illustration.illustrationData;
    if (!illData?.sections) return [];

    const result: AvailableMoment[] = [];
    for (const section of sections) {
      const sectionIll = illData.sections[section.id];
      if (!sectionIll || !isSectionIllustration(sectionIll)) continue;

      for (const moment of sectionIll.moments) {
        if (!moment.image) continue;
        result.push({
          momentId: moment.id,
          sectionId: section.id,
          sectionName: section.name,
          imageUrl: moment.image.imageUrl,
          storagePath: moment.image.storagePath,
          aspectRatio: moment.image.aspectRatio ?? moment.aspectRatio,
        });
      }
    }
    return result;
  }, [illustration.illustrationData, sections]);

  // Loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 animate-spin text-text-muted" />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="p-6">
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 p-4">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </div>
      </div>
    );
  }

  // Page stats
  const imagePages = layout?.pages.filter((p) => p.imageUrl) ?? [];
  const textOnlyPages = layout?.pages.filter((p) => !p.imageUrl) ?? [];

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-3">
        <BookOpen className="h-4 w-4 text-violet-500" />
        <h2 className="text-base font-semibold text-text-primary">
          {t('export.epubTitle', 'EPUB Export')}
        </h2>
        {isSaving && (
          <span className="text-xs text-text-muted flex items-center gap-1">
            <Loader2 className="h-3 w-3 animate-spin" />
            {t('export.saving', 'Saving...')}
          </span>
        )}
        {!isSaving && hasUnsavedChanges && (
          <span className="text-xs text-amber-500">
            {t('export.unsaved', 'Unsaved changes')}
          </span>
        )}
      </div>

      {/* No sections warning */}
      {!hasSections && (
        <div className="rounded-lg border border-border bg-panel p-8 text-center">
          <FileText className="h-10 w-10 text-text-muted mx-auto mb-3" />
          <p className="text-text-secondary">
            {t('export.epubNoSections', 'No sections available. Create content first.')}
          </p>
        </div>
      )}

      {/* Generate Pages CTA */}
      {hasSections && !hasPages && (
        <div className="rounded-lg border border-border bg-panel p-8 text-center">
          <BookOpen className="h-10 w-10 text-text-muted mx-auto mb-3" />
          <p className="text-text-secondary mb-4">
            {t(
              'export.epubGenerateDescription',
              'Auto-split your sections into book pages for EPUB export.'
            )}
          </p>
          <Button
            variant="cta"
            onClick={handleGeneratePages}
            disabled={isGenerating}
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                {t('export.epubGenerating', 'Generating...')}
              </>
            ) : (
              t('export.epubGeneratePages', 'Generate Pages')
            )}
          </Button>
        </div>
      )}

      {/* Pages generated — stats + cover + export + editor */}
      {hasPages && (
        <div className="space-y-4">
          {/* Stats card */}
          <div className="rounded-lg border border-border bg-panel p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-text-primary">
                  {t('export.epubPageCount', '{{count}} pages generated', {
                    count: layout.pages.length,
                  })}
                </p>
                <p className="text-xs text-text-muted mt-1">
                  {t(
                    'export.epubPageBreakdown',
                    '{{imageCount}} with images, {{textCount}} text only',
                    {
                      imageCount: imagePages.length,
                      textCount: textOnlyPages.length,
                    }
                  )}
                </p>
                {lastSavedAt && (
                  <p className="text-xs text-text-muted mt-1">
                    {t('export.lastSaved', 'Last saved')}: {new Date(lastSavedAt).toLocaleTimeString()}
                  </p>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleGeneratePages}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  t('export.epubRegenerate', 'Regenerate')
                )}
              </Button>
            </div>
          </div>

          {/* Cover Editor */}
          <EpubCoverEditor
            layout={layout}
            bookId={bookId}
            onCoverUpdated={updateCover}
            styleReferenceIds={coverRefIds}
            onStyleReferenceIdsChange={setCoverRefIds}
            characterRefs={coverCharRefs}
            onCharacterRefsChange={setCoverCharRefs}
            availableCharacters={characterIllustrations.characters}
            availableMoments={availableMomentsForCover}
          />

          {/* EPUB Export Card */}
          <div className="rounded-lg border border-border bg-panel p-4">
            <h3 className="text-sm font-medium text-text-primary mb-3">
              {t('export.epubExportTitle', 'Export EPUB')}
            </h3>

            {/* Idle state — export button */}
            {exportStatus === 'idle' && (
              <div className="flex items-center justify-between">
                <p className="text-xs text-text-muted">
                  {t('export.epubExportCost', '1000 credits')}
                </p>
                <Button
                  variant="cta"
                  size="sm"
                  onClick={exportEPUB}
                  disabled={isExporting || hasUnsavedChanges}
                >
                  <Download className="h-4 w-4 mr-2" />
                  {t('export.epubExportButton', 'Export EPUB')}
                </Button>
              </div>
            )}

            {/* Pending / Processing state */}
            {(exportStatus === 'pending' || exportStatus === 'processing') && (
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-accent-violet" />
                <div>
                  <p className="text-sm text-text-primary">
                    {exportStatus === 'pending'
                      ? t('export.epubPending', 'Preparing EPUB...')
                      : t('export.epubProcessing', 'Generating EPUB...')}
                  </p>
                  <p className="text-xs text-text-muted">
                    {t('export.epubProcessingHint', 'This may take up to 30 seconds')}
                  </p>
                </div>
              </div>
            )}

            {/* Completed state — download */}
            {exportStatus === 'completed' && downloadUrl && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-accent-mint font-medium">
                      {t('export.epubReady', 'EPUB ready for download')}
                    </p>
                    {fileSizeBytes && (
                      <p className="text-xs text-text-muted mt-1">
                        {formatFileSize(fileSizeBytes)}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        resetExport();
                      }}
                    >
                      <RefreshCw className="h-4 w-4 mr-1" />
                      {t('export.epubReExport', 'Re-export')}
                    </Button>
                    <a href={downloadUrl} download>
                      <Button variant="cta" size="sm">
                        <Download className="h-4 w-4 mr-2" />
                        {t('export.epubDownload', 'Download')}
                      </Button>
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Completed but no download URL (stale state from failed export) */}
            {exportStatus === 'completed' && !downloadUrl && (
              <div className="flex items-center justify-between">
                <p className="text-xs text-text-muted">
                  {t('export.epubStaleExport', 'Previous export is no longer available.')}
                </p>
                <Button variant="cta" size="sm" onClick={resetExport}>
                  <RefreshCw className="h-4 w-4 mr-1" />
                  {t('export.epubReExport', 'Re-export')}
                </Button>
              </div>
            )}

            {/* Error state */}
            {exportStatus === 'error' && (
              <div className="space-y-2">
                <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 p-3">
                  <p className="text-sm text-red-600 dark:text-red-400">
                    {exportError || t('export.epubExportFailed', 'EPUB export failed')}
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={resetExport}>
                  <RefreshCw className="h-4 w-4 mr-1" />
                  {t('common.retry', 'Retry')}
                </Button>
              </div>
            )}
          </div>

          {/* Flow Editor (new) or empty state */}
          {hasFlowState && layout.flowEditorState ? (
            <EpubFlowEditor
              layout={layout}
              flowEditorState={layout.flowEditorState}
              sections={effectiveSections}
              availableMoments={availableMoments}
              onInsertPageBreak={insertPageBreak}
              onRemovePageBreak={removePageBreak}
              onUpdatePageConfig={updatePageConfig}
              onSetActiveSectionId={setActiveSectionId}
              onRepaginate={handleGeneratePages}
            />
          ) : hasPages ? (
            /* Legacy layout without flow state — offer migration */
            <div className="rounded-lg border border-border bg-panel p-4 text-center">
              <p className="text-sm text-text-secondary mb-3">
                {t(
                  'export.epub.legacyLayout',
                  'This layout uses the old page format. Regenerate to use the new flow editor.'
                )}
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={handleGeneratePages}
                disabled={isGenerating}
              >
                <RefreshCw className="h-4 w-4 mr-1.5" />
                {t('export.epub.upgradeToFlow', 'Upgrade to Flow Editor')}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
