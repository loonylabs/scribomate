/**
 * EpubFlowEditor — Main container for the EPUB Flow Editor.
 *
 * Two-column layout:
 * - Left: FlowTextColumn (flowing text with page break markers)
 * - Right: PagePreviewColumn (live Kindle-ratio preview of selected page)
 * - Top: Section selector dropdown
 *
 * Replaces EpubPageEditor for the new page break marker system.
 *
 * @since EPUB Flow Editor v2.0
 * @updated v2.1 — Added image customization handlers (split, focal, zoom)
 */

'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type {
  EpubBookLayout,
  EpubPage,
  EpubPageConfig,
  EpubPageTemplate,
  FlowEditorState,
} from '@/shared/types/tti.layout.types';
import { FlowTextColumn } from './FlowTextColumn';
import { PagePreviewColumn } from './PagePreviewColumn';
import type { AvailableMoment } from './EpubImagePicker';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { computeContentHash } from '@/lib/services/epub/epubDerivation';
import { Button } from '@/components/design-system/Button';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

interface FlowEditorSection {
  id: string;
  name: string;
  rewrite?: { content?: string } | null;
  selected_draft?: { content?: string } | null;
  selectedDraft?: { content?: string } | null;
}

export interface EpubFlowEditorProps {
  layout: EpubBookLayout;
  flowEditorState: FlowEditorState;
  sections: FlowEditorSection[];
  availableMoments: AvailableMoment[];
  onInsertPageBreak: (sectionId: string, paragraphIndex: number, sentenceIndex?: number) => void;
  onRemovePageBreak: (sectionId: string, breakId: string) => void;
  onUpdatePageConfig: (sectionId: string, segmentIndex: number, config: Partial<EpubPageConfig>) => void;
  onSetActiveSectionId: (sectionId: string | undefined) => void;
  onRepaginate: () => void;
}

export function EpubFlowEditor({
  layout,
  flowEditorState,
  sections,
  availableMoments,
  onInsertPageBreak,
  onRemovePageBreak,
  onUpdatePageConfig,
  onSetActiveSectionId,
  onRepaginate,
}: EpubFlowEditorProps) {
  const { t } = useTranslation();

  // Active section
  const activeSectionId =
    flowEditorState.activeSectionId ??
    Object.keys(flowEditorState.sections)[0] ??
    sections[0]?.id;

  const [selectedSegmentIndex, setSelectedSegmentIndex] = useState(0);

  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeSectionId),
    [sections, activeSectionId]
  );

  const activeSectionState = activeSectionId
    ? flowEditorState.sections[activeSectionId]
    : undefined;

  const sectionContent = activeSection
    ? getPrioritizedSectionContent(activeSection)
    : '';

  // ─── Content drift detection ─────────────────────────────
  const contentDrifted = useMemo(() => {
    if (!activeSectionState?.contentHash || !sectionContent) return false;
    const currentHash = computeContentHash(sectionContent);
    return currentHash !== activeSectionState.contentHash;
  }, [activeSectionState?.contentHash, sectionContent]);

  // ─── Compute page from selected segment ──────────────────
  const currentPage: EpubPage | null = useMemo(() => {
    if (!activeSectionId) return null;

    // Find the derived page that corresponds to this segment
    const sectionPages = layout.pages.filter(
      (p) => p.sectionId === activeSectionId
    );
    return sectionPages[selectedSegmentIndex] ?? sectionPages[0] ?? null;
  }, [layout.pages, activeSectionId, selectedSegmentIndex]);

  // Next page (for spread preview mode)
  const nextPage: EpubPage | null = useMemo(() => {
    if (!activeSectionId) return null;
    const sectionPages = layout.pages.filter(
      (p) => p.sectionId === activeSectionId
    );
    return sectionPages[selectedSegmentIndex + 1] ?? null;
  }, [layout.pages, activeSectionId, selectedSegmentIndex]);

  // Total pages for this section
  const sectionPages = useMemo(
    () => layout.pages.filter((p) => p.sectionId === activeSectionId),
    [layout.pages, activeSectionId]
  );

  // Base page number for this section (global offset)
  const basePageNumber = useMemo(() => {
    if (!activeSectionId) return 1;
    const firstPage = layout.pages.find((p) => p.sectionId === activeSectionId);
    return firstPage?.pageNumber ?? 1;
  }, [layout.pages, activeSectionId]);

  // Sections that have flow state
  const sectionsWithFlow = useMemo(
    () => sections.filter((s) => flowEditorState.sections[s.id]),
    [sections, flowEditorState.sections]
  );

  // ─── Handlers ─────────────────────────────────────────────

  const handleSectionChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const newId = e.target.value;
      onSetActiveSectionId(newId);
      setSelectedSegmentIndex(0);
    },
    [onSetActiveSectionId]
  );

  const handleInsertBreak = useCallback(
    (paragraphIndex: number, sentenceIndex?: number) => {
      if (!activeSectionId) return;
      onInsertPageBreak(activeSectionId, paragraphIndex, sentenceIndex);
    },
    [activeSectionId, onInsertPageBreak]
  );

  const handleRemoveBreak = useCallback(
    (breakId: string) => {
      if (!activeSectionId) return;
      onRemovePageBreak(activeSectionId, breakId);
    },
    [activeSectionId, onRemovePageBreak]
  );

  const handleTemplateChange = useCallback(
    (template: EpubPageTemplate) => {
      if (!activeSectionId) return;
      onUpdatePageConfig(activeSectionId, selectedSegmentIndex, { template });
    },
    [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]
  );

  const handleImageSelect = useCallback(
    (momentId: string, imageUrl: string, storagePath: string) => {
      if (!activeSectionId) return;
      onUpdatePageConfig(activeSectionId, selectedSegmentIndex, {
        momentId,
        imageUrl,
        imageStoragePath: storagePath,
      });
    },
    [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]
  );

  const handleImageRemove = useCallback(() => {
    if (!activeSectionId) return;
    onUpdatePageConfig(activeSectionId, selectedSegmentIndex, {
      template: 'text-only',
      momentId: undefined,
      imageUrl: undefined,
      imageStoragePath: undefined,
      imageAspectRatio: undefined,
      imageSplitPercent: undefined,
      focalPoint: undefined,
      imageZoom: undefined,
    });
  }, [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]);

  const handleSplitChange = useCallback(
    (percent: number) => {
      if (!activeSectionId) return;
      onUpdatePageConfig(activeSectionId, selectedSegmentIndex, {
        imageSplitPercent: percent,
      });
    },
    [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]
  );

  const handleFocalPointChange = useCallback(
    (fp: { x: number; y: number }) => {
      if (!activeSectionId) return;
      onUpdatePageConfig(activeSectionId, selectedSegmentIndex, {
        focalPoint: fp,
      });
    },
    [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]
  );

  const handleZoomChange = useCallback(
    (zoom: number) => {
      if (!activeSectionId) return;
      onUpdatePageConfig(activeSectionId, selectedSegmentIndex, {
        imageZoom: zoom,
      });
    },
    [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]
  );

  const handleResetImageCustomization = useCallback(() => {
    if (!activeSectionId) return;
    onUpdatePageConfig(activeSectionId, selectedSegmentIndex, {
      imageSplitPercent: undefined,
      focalPoint: undefined,
      imageZoom: undefined,
    });
  }, [activeSectionId, selectedSegmentIndex, onUpdatePageConfig]);

  const handleNavigatePrev = useCallback(() => {
    setSelectedSegmentIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleNavigateNext = useCallback(() => {
    setSelectedSegmentIndex((prev) =>
      Math.min(sectionPages.length - 1, prev + 1)
    );
  }, [sectionPages.length]);

  const handleSelectSegment = useCallback((index: number) => {
    setSelectedSegmentIndex(index);
  }, []);

  if (!activeSection || !activeSectionState) {
    return (
      <div className="text-center text-text-muted py-8 text-sm">
        {t('export.epub.noSections', 'No sections with flow editor data.')}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Section selector */}
      {sectionsWithFlow.length > 1 && (
        <div>
          <label
            htmlFor="epub-section-select"
            className="text-xs text-text-muted mb-1 block"
          >
            {t('export.epub.section', 'Section')}
          </label>
          <select
            id="epub-section-select"
            value={activeSectionId}
            onChange={handleSectionChange}
            className="w-full text-sm rounded-lg border border-border bg-panel px-3 py-2 text-text-primary
              focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          >
            {sectionsWithFlow.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Content drift warning */}
      {contentDrifted && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {t(
                'export.epub.contentChanged',
                'Section content has changed since page breaks were set.'
              )}
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={onRepaginate}
              >
                <RefreshCw className="w-3 h-3 mr-1" />
                {t('export.epub.repaginate', 'Re-paginate')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Flow text */}
        <div className="min-w-0 max-h-[70vh] overflow-y-auto pr-2">
          <FlowTextColumn
            sectionContent={sectionContent}
            sectionName={activeSection.name}
            pageBreaks={activeSectionState.pageBreaks}
            pageConfigs={activeSectionState.pageConfigs}
            selectedSegmentIndex={selectedSegmentIndex}
            onSelectSegment={handleSelectSegment}
            onInsertPageBreak={handleInsertBreak}
            onRemovePageBreak={handleRemoveBreak}
            basePageNumber={basePageNumber}
          />
        </div>

        {/* Right: Preview */}
        <div className="min-w-0">
          <PagePreviewColumn
            currentPage={currentPage}
            nextPage={nextPage}
            totalPages={sectionPages.length}
            currentPageIndex={selectedSegmentIndex}
            availableMoments={availableMoments}
            onTemplateChange={handleTemplateChange}
            onImageSelect={handleImageSelect}
            onImageRemove={handleImageRemove}
            onNavigatePrev={handleNavigatePrev}
            onNavigateNext={handleNavigateNext}
            canNavigatePrev={selectedSegmentIndex > 0}
            canNavigateNext={selectedSegmentIndex < sectionPages.length - 1}
            onSplitChange={handleSplitChange}
            onFocalPointChange={handleFocalPointChange}
            onZoomChange={handleZoomChange}
            onResetImageCustomization={handleResetImageCustomization}
          />
        </div>
      </div>
    </div>
  );
}
