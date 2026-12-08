/**
 * ThumbnailSheetLayout - Mobile layout wrapper with a draggable bottom sheet.
 *
 * Key layout rules:
 * - Header sits in normal flow above the stage (no longer absolute) so the
 *   image area never gets clipped by the header.
 * - Stage's bottom edge tracks the active snap point so the preview moves up
 *   smoothly and stays fully visible at every snap state.
 * - Bottom sheet (vaul) has 3 snap points: peek (120px), half (45vh),
 *   full-but-capped (70vh) — the cap intentionally keeps preview visible.
 * - Drawer.Content height is bound to the active snap (not h-full max-h-92vh)
 *   so the inner scroll area fills the visible window exactly — user can
 *   scroll all the way to the bottom without content being clipped beyond
 *   the visible drawer area.
 */

'use client';

import React, { useState } from 'react';
import { Drawer } from 'vaul';
import { cn } from '@/lib/utils';

interface ThumbnailSheetLayoutProps {
  /** Header rendered above the stage (close button, title, etc.) — IN FLOW. */
  header?: React.ReactNode;
  /** Stage content — fills the area between header and sheet */
  stage: React.ReactNode;
  /** Gallery strip pinned to the bottom of the stage, only visible at peek */
  galleryStrip?: React.ReactNode;
  /** Sheet header — always visible in all snap states */
  sheetHeader: React.ReactNode;
  /** Sheet body — scrollable, contains controls */
  sheetBody: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Visually hidden a11y title (Radix Dialog requirement) */
  a11yTitle?: string;
  /** Visually hidden a11y description (Radix Dialog requirement) */
  a11yDescription?: string;
}

/**
 * Snap points: peek (120px), half (45vh), capped full (70vh).
 * Max <100vh so the preview stays visible while editing.
 */
const SNAP_POINTS = ['120px', 0.45, 0.7] as const;

/** Convert vaul snap point (string '120px' or fraction 0..1) to a CSS length. */
function snapToCssHeight(snap: number | string | null): string {
  if (snap == null) return '120px';
  if (typeof snap === 'string') return snap;
  return `${Math.round(snap * 100)}vh`;
}

/** Inline visually-hidden style — same as Tailwind's sr-only. */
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

export function ThumbnailSheetLayout({
  header,
  stage,
  galleryStrip,
  sheetHeader,
  sheetBody,
  open,
  onOpenChange,
  a11yTitle = 'Thumbnail Generator',
  a11yDescription = 'Configure and create a thumbnail for your book.',
}: ThumbnailSheetLayoutProps) {
  const [snap, setSnap] = useState<number | string | null>(SNAP_POINTS[0]);

  const sheetHeightCss = snapToCssHeight(snap);
  const isPeek = snap === SNAP_POINTS[0];

  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={[...SNAP_POINTS]}
      activeSnapPoint={snap}
      setActiveSnapPoint={setSnap}
      modal={false}
      dismissible={false}
      autoFocus={true}
    >
      {/* Backdrop area — header in flow above stage, stage shrinks with sheet */}
      <div className="fixed inset-0 z-50 bg-panel flex flex-col">
        {header && <div className="shrink-0">{header}</div>}

        {/*
          Stage area — flex-1 fills the remaining vertical space between the
          header and the bottom of the viewport. The inner stage container's
          bottom edge tracks the active snap height so the preview shrinks
          smoothly as the sheet expands and never overlaps it.
        */}
        <div className="relative flex-1 min-h-0">
          <div
            className="absolute inset-x-0 top-0 transition-[bottom] duration-300 ease-out flex flex-col"
            style={{ bottom: sheetHeightCss }}
          >
            <div className="flex-1 min-h-0">{stage}</div>
            {galleryStrip && isPeek && (
              <div className="shrink-0 transition-opacity duration-200">
                {galleryStrip}
              </div>
            )}
          </div>
        </div>
      </div>

      <Drawer.Portal>
        <Drawer.Content
          className={cn(
            'fixed bottom-0 inset-x-0 z-[60] flex flex-col',
            'bg-panel border-t border-border rounded-t-xl shadow-2xl',
            'h-full max-h-[92vh]',
          )}
        >
          <Drawer.Title style={SR_ONLY_STYLE}>{a11yTitle}</Drawer.Title>
          <Drawer.Description style={SR_ONLY_STYLE}>{a11yDescription}</Drawer.Description>

          <div className="mx-auto w-12 h-1.5 rounded-full bg-border mt-2 mb-2 shrink-0" />
          <div className="shrink-0 px-4 pb-2">{sheetHeader}</div>
          {/*
            Body padding-bottom = the off-screen portion of the drawer for the
            current snap. With a 92vh-tall drawer, at snap=0.7 (70vh visible)
            ~22vh of the drawer hangs below the viewport — without this padding
            the user can't scroll the last items into view. Plus an 80px buffer
            for comfort.
          */}
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4"
            style={{ paddingBottom: `calc(92vh - ${sheetHeightCss} + 80px)` }}
          >
            {sheetBody}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
