/**
 * PDFViewerModal Component
 *
 * Embedded PDF viewer using react-pdf.
 * Provides in-app preview with zoom, page navigation, and optional right panel.
 *
 * Mobile (<768px): vaul bottom sheet layout (peek → full)
 * Desktop (≥768px): classic toolbar + optional right column
 *
 * @since PDF Export Feature v2.0
 */

'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { isGDriveMediaRef, type MediaRef } from '@/lib/storage/mediaRef.types';
import { createPortal } from 'react-dom';
import { Document, Page, pdfjs } from 'react-pdf';
import {
  X,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  Maximize2,
  RotateCw,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';

// Import react-pdf styles
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { logger } from '@/lib/logging';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';

// Configure PDF.js worker - use local copy to avoid CORS/protocol issues
pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

export interface PDFViewerModalProps {
  visible: boolean;
  /**
   * Typed reference to a private PDF asset. Resolved to a blob URL inside
   * `useGDriveMedia` so consumers never touch a Railway-proxy URL string.
   * Use this for user-generated exports stored on Google Drive.
   */
  pdfMediaRef?: MediaRef | null;
  /**
   * Direct PDF URL — fed straight to `react-pdf`. Use this for public PDFs
   * (e.g. CMS-managed featured-book previews) where there is no MediaRef.
   * Exactly one of `pdfMediaRef` or `pdfUrl` should be provided.
   */
  pdfUrl?: string | null;
  /** Book title to display in header (fallback: 'PDF Export') */
  bookTitle?: string;
  /** Optional right panel content (e.g., Audio Section) */
  rightPanel?: React.ReactNode;
  onClose: () => void;
}

// Zoom levels
const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const DEFAULT_ZOOM_INDEX = 2; // 100%

// Mobile sheet snap points: peek (120px) → full (65vh)
const SNAP_POINTS = ['120px', 0.65] as const;

/** Convert vaul snap point to CSS length. */
function snapToCssHeight(snap: number | string | null): string {
  if (snap == null) return '120px';
  if (typeof snap === 'string') return snap;
  return `${Math.round(snap * 100)}vh`;
}

/** Inline visually-hidden style (same as Tailwind sr-only). */
const SR_ONLY_STYLE: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0,0,0,0)',
  whiteSpace: 'nowrap',
  border: 0,
};

function PDFViewerModalInner({
  visible,
  pdfMediaRef,
  pdfUrl,
  bookTitle,
  rightPanel,
  onClose,
}: PDFViewerModalProps) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery('(max-width: 767px)');
  // For private GDrive exports we resolve the MediaRef to a blob URL via the
  // shared cache; public PDFs (e.g. CMS featured books) come in as a plain
  // URL string and bypass the blob layer entirely.
  const { blobUrl: pdfBlobUrl } = useGDriveMedia(pdfMediaRef ?? null);
  const effectivePdfUrl = pdfBlobUrl ?? pdfUrl ?? null;

  // State
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoomIndex, setZoomIndex] = useState<number>(DEFAULT_ZOOM_INDEX);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<number | string | null>(SNAP_POINTS[0]);

  const zoom = ZOOM_LEVELS[zoomIndex];

  // Refs for stable keyboard handler (avoids re-registering listener on state changes)
  const numPagesRef = useRef(numPages);

  useEffect(() => {
    numPagesRef.current = numPages;
  }, [numPages]);

  const displayTitle = bookTitle || t('pdfViewer.defaultTitle', 'PDF Export');

  // Reset state when modal opens
  useEffect(() => {
    if (visible) {
      setCurrentPage(1);
      setZoomIndex(DEFAULT_ZOOM_INDEX);
      setIsLoading(true);
      setError(null);
      setSnap(SNAP_POINTS[0]);
    }
  }, [visible]);

  // Keyboard shortcuts (desktop only — mobile uses sheet gestures)
  useEffect(() => {
    if (!visible || isMobile) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          onClose();
          break;
        case 'ArrowLeft':
          setCurrentPage((prev) => Math.max(1, prev - 1));
          break;
        case 'ArrowRight':
          setCurrentPage((prev) => Math.min(numPagesRef.current, prev + 1));
          break;
        case '+':
        case '=':
          setZoomIndex((prev) => Math.min(ZOOM_LEVELS.length - 1, prev + 1));
          break;
        case '-':
          setZoomIndex((prev) => Math.max(0, prev - 1));
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, isMobile, onClose]);

  // Document load handlers
  const onDocumentLoadSuccess = useCallback(({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    setIsLoading(false);
    setError(null);
  }, []);

  const onDocumentLoadError = useCallback((err: Error) => {
    logger.error('PDF load error', { context: 'PDFViewerModal', error: String(err) });
    setError(err.message || 'Failed to load PDF');
    setIsLoading(false);
  }, []);

  // Navigation
  const goToPreviousPage = useCallback(() => {
    setCurrentPage((prev) => Math.max(1, prev - 1));
  }, []);

  const goToNextPage = useCallback(() => {
    setCurrentPage((prev) => Math.min(numPages, prev + 1));
  }, [numPages]);

  // Zoom
  const zoomIn = useCallback(() => {
    setZoomIndex((prev) => Math.min(ZOOM_LEVELS.length - 1, prev + 1));
  }, []);

  const zoomOut = useCallback(() => {
    setZoomIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const resetZoom = useCallback(() => {
    setZoomIndex(DEFAULT_ZOOM_INDEX);
  }, []);

  // Open in new tab — for private GDrive PDFs we derive a Drive view URL
  // (raw bytes are blob-only); public PDFs already have a usable URL.
  const openInNewTab = useCallback(() => {
    if (isGDriveMediaRef(pdfMediaRef)) {
      window.open(
        `https://drive.google.com/file/d/${pdfMediaRef.fileId}/view`,
        '_blank',
        'noopener,noreferrer'
      );
    } else if (pdfUrl) {
      window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    }
  }, [pdfMediaRef, pdfUrl]);

  if (!visible || (!pdfMediaRef && !pdfUrl)) return null;
  if (typeof document === 'undefined') return null;

  // Shared PDF document node
  const pdfContent = (
    <>
      {isLoading && (
        <div className="flex flex-col items-center justify-center gap-3 text-text-primary">
          <Loader2 className="w-8 h-8 animate-spin" />
          <span>{t('pdfViewer.loading', 'Loading PDF...')}</span>
        </div>
      )}
      {error && (
        <div className="flex flex-col items-center justify-center gap-3 text-red-400 max-w-md text-center">
          <AlertCircle className="w-12 h-12" />
          <span className="font-medium">{t('pdfViewer.error', 'Failed to load PDF')}</span>
          <span className="text-sm text-text-muted">{error}</span>
          <button
            onClick={() => {
              setIsLoading(true);
              setError(null);
            }}
            className="flex items-center gap-2 mt-2 px-4 py-2 bg-highlight-hover hover:bg-highlight rounded-lg transition-colors text-text-primary"
          >
            <RotateCw className="w-4 h-4" />
            {t('pdfViewer.retry', 'Retry')}
          </button>
        </div>
      )}
      {!error && effectivePdfUrl && (
        <Document
          file={effectivePdfUrl}
          onLoadSuccess={onDocumentLoadSuccess}
          onLoadError={onDocumentLoadError}
          loading={null}
          className="flex flex-col items-center gap-4"
        >
          <Page
            pageNumber={currentPage}
            scale={zoom}
            className="shadow-2xl"
            renderTextLayer={true}
            renderAnnotationLayer={true}
          />
        </Document>
      )}
    </>
  );

  // ─── Mobile: vaul bottom sheet layout ───────────────────────────────────────
  if (isMobile) {
    const sheetHeightCss = snapToCssHeight(snap);

    return (
      <Drawer.Root
        open={true}
        snapPoints={[...SNAP_POINTS]}
        activeSnapPoint={snap}
        setActiveSnapPoint={setSnap}
        modal={false}
        dismissible={false}
        autoFocus={true}
      >
        {/* Fullscreen background with shrinking PDF stage */}
        <div className="fixed inset-0 z-[9999] bg-panel flex flex-col animate-in fade-in duration-200">
          {/* Header in flow */}
          <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-text-primary font-medium truncate max-w-[260px]">
              {displayTitle}
            </span>
            <button
              onClick={onClose}
              aria-label={t('pdfViewer.close', 'Close (Esc)')}
              className="p-2 text-text-primary hover:bg-red-600 hover:text-white rounded-lg transition-colors ml-2 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Stage — full height, sheet overlaps from bottom */}
          <div className="flex-1 min-h-0 overflow-auto flex justify-center px-4 pb-32">
            {pdfContent}
          </div>
        </div>

        <Drawer.Portal>
          <Drawer.Content className="fixed bottom-0 inset-x-0 z-[10000] flex flex-col bg-panel border-t border-border rounded-t-xl shadow-2xl h-full max-h-[92vh]">
            <Drawer.Title style={SR_ONLY_STYLE}>
              {t('pdfViewer.title', 'PDF Viewer')}
            </Drawer.Title>
            <Drawer.Description style={SR_ONLY_STYLE}>{displayTitle}</Drawer.Description>

            {/* Drag handle */}
            <div className="mx-auto w-12 h-1.5 rounded-full bg-border mt-2 mb-2 shrink-0" />

            {/* Sheet header — always visible at peek */}
            <div className="shrink-0 flex items-center justify-between px-4 pb-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={goToPreviousPage}
                  disabled={currentPage <= 1}
                  aria-label={t('pdfViewer.previousPage', 'Previous page (←)')}
                  className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="text-text-primary text-sm font-medium min-w-[60px] text-center">
                  {numPages > 0
                    ? t('pdfViewer.pageInfo', '{{current}} of {{total}}', {
                        current: currentPage,
                        total: numPages,
                      })
                    : '—'}
                </span>
                <button
                  onClick={goToNextPage}
                  disabled={currentPage >= numPages}
                  aria-label={t('pdfViewer.nextPage', 'Next page (→)')}
                  className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              <button
                onClick={openInNewTab}
                aria-label={t('pdfViewer.openInNewTab', 'Open in new tab')}
                className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg transition-colors"
              >
                <Maximize2 className="w-5 h-5" />
              </button>
            </div>

            {/* Sheet body — visible at full snap */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4"
              style={{ paddingBottom: `calc(92vh - ${sheetHeightCss} + 80px)` }}
            >
              {/* Zoom controls */}
              <div className="flex items-center justify-center gap-3 py-3 border-t border-border">
                <button
                  onClick={zoomOut}
                  disabled={zoomIndex <= 0}
                  aria-label={t('pdfViewer.zoomOut', 'Zoom out (-)')}
                  className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ZoomOut className="w-5 h-5" />
                </button>
                <button
                  onClick={resetZoom}
                  aria-label={t('pdfViewer.resetZoom', 'Reset zoom')}
                  className="px-3 py-1.5 text-text-primary hover:bg-highlight-hover rounded-lg transition-colors text-sm font-medium min-w-[60px]"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  onClick={zoomIn}
                  disabled={zoomIndex >= ZOOM_LEVELS.length - 1}
                  aria-label={t('pdfViewer.zoomIn', 'Zoom in (+)')}
                  className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ZoomIn className="w-5 h-5" />
                </button>
              </div>

              {/* Optional right panel (e.g., audio player) */}
              {rightPanel && <div className="pt-2">{rightPanel}</div>}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  // ─── Desktop: classic toolbar + optional right column ───────────────────────
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('pdfViewer.title', 'PDF Viewer')}
      className="fixed inset-0 bg-black/80 flex flex-col z-[9999] animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Toolbar */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-panel border-b border-border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left: Book title */}
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-text-primary font-medium truncate max-w-[300px]">
            {displayTitle}
          </span>
          {numPages > 0 && (
            <span className="text-text-muted text-sm whitespace-nowrap">
              {t('pdfViewer.pageInfo', '{{current}} of {{total}}', {
                current: currentPage,
                total: numPages,
              })}
            </span>
          )}
        </div>

        {/* Center: Navigation & Zoom */}
        <div className="flex items-center gap-2">
          <RichTooltip content={t('pdfViewer.previousPage', 'Previous page (←)')} size="compact">
            <button
              onClick={goToPreviousPage}
              disabled={currentPage <= 1}
              aria-label={t('pdfViewer.previousPage', 'Previous page (←)')}
              className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </RichTooltip>

          <RichTooltip content={t('pdfViewer.nextPage', 'Next page (→)')} size="compact">
            <button
              onClick={goToNextPage}
              disabled={currentPage >= numPages}
              aria-label={t('pdfViewer.nextPage', 'Next page (→)')}
              className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </RichTooltip>

          <div className="w-px h-6 bg-border mx-2" />

          <RichTooltip content={t('pdfViewer.zoomOut', 'Zoom out (-)')} size="compact">
            <button
              onClick={zoomOut}
              disabled={zoomIndex <= 0}
              aria-label={t('pdfViewer.zoomOut', 'Zoom out (-)')}
              className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ZoomOut className="w-5 h-5" />
            </button>
          </RichTooltip>

          <RichTooltip content={t('pdfViewer.resetZoom', 'Reset zoom')} size="compact">
            <button
              onClick={resetZoom}
              aria-label={t('pdfViewer.resetZoom', 'Reset zoom')}
              className="px-3 py-1.5 text-text-primary hover:bg-highlight-hover rounded-lg transition-colors text-sm font-medium min-w-[60px]"
            >
              {Math.round(zoom * 100)}%
            </button>
          </RichTooltip>

          <RichTooltip content={t('pdfViewer.zoomIn', 'Zoom in (+)')} size="compact">
            <button
              onClick={zoomIn}
              disabled={zoomIndex >= ZOOM_LEVELS.length - 1}
              aria-label={t('pdfViewer.zoomIn', 'Zoom in (+)')}
              className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ZoomIn className="w-5 h-5" />
            </button>
          </RichTooltip>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          <RichTooltip content={t('pdfViewer.openInNewTab', 'Open in new tab')} size="compact">
            <button
              onClick={openInNewTab}
              aria-label={t('pdfViewer.openInNewTab', 'Open in new tab')}
              className="p-2 text-text-primary hover:bg-highlight-hover rounded-lg transition-colors"
            >
              <Maximize2 className="w-5 h-5" />
            </button>
          </RichTooltip>

          <div className="w-px h-6 bg-border mx-2" />

          <RichTooltip content={t('pdfViewer.close', 'Close (Esc)')} size="compact">
            <button
              onClick={onClose}
              aria-label={t('pdfViewer.close', 'Close (Esc)')}
              className="p-2 text-text-primary hover:bg-red-600 hover:text-white rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </RichTooltip>
        </div>
      </div>

      {/* Main Content: Two-column layout when rightPanel is provided */}
      <div
        className={`flex-1 overflow-hidden flex ${rightPanel ? 'flex-col md:flex-row' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* PDF Column */}
        <div className={`flex-1 overflow-auto flex justify-center p-4 ${rightPanel ? 'md:w-2/3' : ''}`}>
          {pdfContent}
        </div>

        {/* Right Panel — only shown when provided */}
        {rightPanel && (
          <div className="md:w-1/3 md:min-w-[320px] md:max-w-[400px] border-t md:border-t-0 md:border-l border-border bg-panel overflow-y-auto">
            {rightPanel}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

// Memoize to prevent rerenders when parent updates but props haven't changed
export const PDFViewerModal = React.memo(PDFViewerModalInner);

export default PDFViewerModal;
