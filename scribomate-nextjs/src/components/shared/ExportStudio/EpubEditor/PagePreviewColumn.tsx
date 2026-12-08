/**
 * PagePreviewColumn — Right column of the EPUB Flow Editor.
 *
 * Live preview of the selected page with viewport mode selector:
 * - Single Page: Kindle-ratio single page (tablet portrait)
 * - Two-Page Spread: Two pages side-by-side (tablet landscape / desktop reader)
 *
 * Includes template selector, image picker, image customizer, and page navigation.
 *
 * @since EPUB Flow Editor v2.0
 * @updated v2.1 — Added viewport mode selector (single / spread)
 * @updated v2.2 — Added image customization (split, focal point, zoom)
 */

'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, ImageOff } from 'lucide-react';
import type { EpubPage, EpubPageTemplate } from '@/shared/types/tti.layout.types';
import { TEMPLATE_REGISTRY } from './templates';
import { EpubTemplateSelector } from './EpubTemplateSelector';
import { EpubViewportSelector, type EpubViewportMode } from './EpubViewportSelector';
import { EpubImagePicker, type AvailableMoment } from './EpubImagePicker';
import { EpubImageCustomizer } from './EpubImageCustomizer';
import { IconButton } from '@/components/design-system/IconButton';
import { Button } from '@/components/design-system/Button';
import { useTranslation } from 'react-i18next';

// Kindle Fire 10" aspect ratio: 1024 x 1366 (width x height)
const KINDLE_ASPECT_RATIO = 1366 / 1024; // ~1.333

export interface PagePreviewColumnProps {
  currentPage: EpubPage | null;
  /** The next page (used for spread mode, right side) */
  nextPage: EpubPage | null;
  totalPages: number;
  currentPageIndex: number;
  availableMoments: AvailableMoment[];
  onTemplateChange: (template: EpubPageTemplate) => void;
  onImageSelect: (momentId: string, imageUrl: string, storagePath: string) => void;
  onImageRemove: () => void;
  onNavigatePrev: () => void;
  onNavigateNext: () => void;
  canNavigatePrev: boolean;
  canNavigateNext: boolean;
  onSplitChange?: (percent: number) => void;
  onFocalPointChange?: (fp: { x: number; y: number }) => void;
  onZoomChange?: (zoom: number) => void;
  onResetImageCustomization?: () => void;
}

export function PagePreviewColumn({
  currentPage,
  nextPage,
  totalPages,
  currentPageIndex,
  availableMoments,
  onTemplateChange,
  onImageSelect,
  onImageRemove,
  onNavigatePrev,
  onNavigateNext,
  canNavigatePrev,
  canNavigateNext,
  onSplitChange,
  onFocalPointChange,
  onZoomChange,
  onResetImageCustomization,
}: PagePreviewColumnProps) {
  const { t } = useTranslation();
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [viewportMode, setViewportMode] = useState<EpubViewportMode>('single');

  if (!currentPage) {
    return (
      <div className="flex items-center justify-center h-64 text-text-muted text-sm">
        {t('export.epub.noPageSelected', 'Select a page segment to preview')}
      </div>
    );
  }

  const TemplateComponent = TEMPLATE_REGISTRY[currentPage.template].component;
  const hasImage = !!currentPage.imageUrl;
  const isSpread = viewportMode === 'spread';
  const showImageCustomizer = hasImage && currentPage.template !== 'text-only';

  return (
    <div className="space-y-3">
      {/* Navigation + Viewport selector */}
      <div className="flex items-center justify-between">
        <IconButton
          onClick={onNavigatePrev}
          disabled={!canNavigatePrev}
          size="sm"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-4 h-4" />
        </IconButton>
        <span className="text-xs font-medium text-text-secondary">
          {t('export.epub.pageOf', 'Page {{current}} of {{total}}', {
            current: currentPageIndex + 1,
            total: totalPages,
          })}
        </span>
        <IconButton
          onClick={onNavigateNext}
          disabled={!canNavigateNext}
          size="sm"
          aria-label="Next page"
        >
          <ChevronRight className="w-4 h-4" />
        </IconButton>
      </div>

      {/* Preview */}
      {isSpread ? (
        <SpreadPreview
          leftPage={currentPage}
          rightPage={nextPage}
        />
      ) : (
        <div
          className="relative w-full border border-border rounded-lg overflow-hidden bg-surface"
          style={{ aspectRatio: `1 / ${KINDLE_ASPECT_RATIO}` }}
        >
          <TemplateComponent
            page={currentPage}
            isEditing={false}
          />
        </div>
      )}

      {/* Viewport mode + Template selector */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-text-muted mb-1.5">
            {t('export.epub.viewMode', 'View Mode')}
          </p>
          <EpubViewportSelector
            activeMode={viewportMode}
            onModeChange={setViewportMode}
          />
        </div>
        <div>
          <p className="text-xs text-text-muted mb-1.5">
            {t('export.epub.template', 'Template')}
          </p>
          <EpubTemplateSelector
            activeTemplate={currentPage.template}
            hasImage={hasImage}
            onTemplateChange={onTemplateChange}
          />
        </div>
      </div>

      {/* Image controls */}
      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={() => setShowImagePicker(true)}
        >
          <ImagePlus className="w-3.5 h-3.5 mr-1.5" />
          {hasImage
            ? t('export.epub.changeImage', 'Change')
            : t('export.epub.addImage', 'Add Image')}
        </Button>
        {hasImage && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onImageRemove}
          >
            <ImageOff className="w-3.5 h-3.5 mr-1.5" />
            {t('export.epub.removeImage', 'Remove')}
          </Button>
        )}
      </div>

      {/* Image customization (split, focal point, zoom) */}
      {showImageCustomizer && onSplitChange && onFocalPointChange && onZoomChange && onResetImageCustomization && (
        <EpubImageCustomizer
          page={currentPage}
          onSplitChange={onSplitChange}
          onFocalPointChange={onFocalPointChange}
          onZoomChange={onZoomChange}
          onReset={onResetImageCustomization}
        />
      )}

      {/* Image picker modal */}
      <EpubImagePicker
        isOpen={showImagePicker}
        onClose={() => setShowImagePicker(false)}
        onSelect={(momentId, imageUrl, storagePath) => {
          onImageSelect(momentId, imageUrl, storagePath);
          setShowImagePicker(false);
        }}
        onRemove={() => {
          onImageRemove();
          setShowImagePicker(false);
        }}
        availableMoments={availableMoments}
        currentMomentId={currentPage.momentId}
      />
    </div>
  );
}

// ─── Spread Preview ──────────────────────────────────────────────

interface SpreadPreviewProps {
  leftPage: EpubPage;
  rightPage: EpubPage | null;
}

function SpreadPreview({ leftPage, rightPage }: SpreadPreviewProps) {
  const { t } = useTranslation();
  const LeftTemplate = TEMPLATE_REGISTRY[leftPage.template].component;
  const RightTemplate = rightPage
    ? TEMPLATE_REGISTRY[rightPage.template].component
    : null;

  // Spread container: two pages side-by-side → aspect ratio ~1.5:1 (landscape)
  // Each page is 1024×1366, so together 2048×1366 → width/height = 2/KINDLE_ASPECT_RATIO
  const spreadAspect = 2 / KINDLE_ASPECT_RATIO;

  return (
    <div
      className="relative w-full border border-border rounded-lg overflow-hidden bg-highlight flex"
      style={{ aspectRatio: `${spreadAspect} / 1` }}
    >
      {/* Left page */}
      <div className="flex-1 bg-white overflow-hidden">
        <LeftTemplate page={leftPage} isEditing={false} />
      </div>

      {/* Spine divider */}
      <div className="w-px bg-border flex-shrink-0" />

      {/* Right page */}
      <div className="flex-1 bg-white overflow-hidden">
        {RightTemplate && rightPage ? (
          <RightTemplate page={rightPage} isEditing={false} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-text-muted text-xs">
            {t('export.epub.lastPage', 'Last page')}
          </div>
        )}
      </div>
    </div>
  );
}
