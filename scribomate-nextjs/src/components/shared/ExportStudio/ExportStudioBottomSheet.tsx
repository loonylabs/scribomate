/**
 * ExportStudioBottomSheet
 *
 * Mobile-only Vaul bottom sheet that surfaces the Export Studio's Simple-Mode
 * content (audiobook + PDF) directly on the Whiteboard and Story Spark pages —
 * users no longer have to navigate into the Export Studio to start a simple
 * export after their story is ready.
 *
 * "Two Surfaces, Shared Internals" pattern: this component wraps the same
 * `ExportStudioProvider` as the Page surface (`<ExportStudio />`) and renders
 * a sheet-specific shell (`ExportStudioShellSheet`) instead of the page shell.
 * Cards and Details are reused as-is, so any future addition to the Simple-Mode
 * card list (e.g. the upcoming "illustrated book lite" pipeline) appears in
 * both surfaces automatically.
 *
 * Why two pieces (peek button + Drawer):
 *
 *   Vaul wraps Radix Dialog. Vaul's `modal={false}` only affects Vaul's own
 *   logic; it does NOT propagate to Radix, which always runs in modal mode and
 *   therefore applies `aria-hidden` to siblings, traps focus inside the dialog,
 *   and disables scroll on outside elements while the Drawer is mounted+open.
 *   On Mobile that breaks the rest of the page (FloatingMenu drag, message-edit
 *   pens, Quick-Action buttons, the soft-keyboard not appearing on inputs).
 *
 *   So we split the two visual states across two components:
 *     - peek button: a plain `<button>` always rendered while the sheet is
 *       eligible (mobile + book ready + not suppressed). When the sheet is
 *       closed, this is the ONLY thing on screen — no Radix Dialog, no locks.
 *     - Vaul Drawer: rendered only while `open === true`. As soon as the user
 *       drags it down, vaul fires `onOpenChange(false)` and the Drawer fully
 *       unmounts → all Radix locks release → page becomes interactive again.
 */

'use client';

import React from 'react';
import { Drawer } from 'vaul';
import { Trans, useTranslation } from 'react-i18next';
import { ExportStudioProvider, useExportStudio } from './ExportStudioContext';
import { ExportStudioShellSheet } from './ExportStudioShellSheet';
import { MobileBackHeader } from './shared/MobileBackHeader';

// V22 Exlibris shell — cream paper with subtle horizontal ruling and warm-brown drag pill.
// Light-only for now; dark mode falls through to the same cream palette deliberately.
const SHEET_BG = '#efe7d2';
const SHEET_STRIPES =
  'repeating-linear-gradient(0deg, transparent 0 22px, rgba(110,80,40,.04) 22px 23px)';
const SHEET_SPECKLE =
  'radial-gradient(circle at 25% 15%, rgba(110,33,16,.05), transparent 40%), ' +
  'radial-gradient(circle at 85% 85%, rgba(110,33,16,.04), transparent 40%)';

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

// Snap points: 30vh teaser (initial), 98vh full. User drags to switch.
const SHEET_SNAP_POINTS = [0.3, 0.98] as const;
const INITIAL_SNAP: number | string = SHEET_SNAP_POINTS[0];
const FULL_SNAP: number = SHEET_SNAP_POINTS[1];

// Vaul's default close transition is ~500ms. Keep the Drawer mounted slightly
// longer than that so the slide-down animation can play before React unmounts
// the tree. Without this hold, `{open && ...}` would yank the Drawer out of
// the DOM the instant `onOpenChange(false)` fires and the user would see a
// hard cut instead of a smooth collapse.
const VAUL_CLOSE_ANIM_MS = 520;

/**
 * Lives inside ExportStudioProvider — when the user taps a card the
 * Provider flips `mobileShowDetail` true, and we react by animating
 * the sheet up to the full snap so the detail view has the full viewport.
 * Without this the user lands in the detail view while still pinned at
 * the 30% peek snap and has to drag manually.
 */
function SnapOnEnterDetail({ onEnterDetail }: { onEnterDetail: () => void }) {
  const { mobileShowDetail } = useExportStudio();
  React.useEffect(() => {
    if (mobileShowDetail) onEnterDetail();
  }, [mobileShowDetail, onEnterDetail]);
  return null;
}

/**
 * Card-list headline. Lives OUTSIDE the scroll container so vaul treats touches
 * on it as snap-drag (not scroll). Hidden in detail-view because the back-header
 * (rendered by `SheetDetailHeader`) takes its place.
 */
function SheetCardListHeader() {
  const { mobileShowDetail } = useExportStudio();
  if (mobileShowDetail) return null;
  return (
    <header className="shrink-0 px-5 pt-2 pb-1">
      <h2
        className="font-serif font-medium text-[24px] leading-[1.1] tracking-[-0.015em] text-text-primary"
        style={{ textShadow: '0 1px 0 rgba(255,255,255,.55)' }}
      >
        <Trans
          i18nKey="exportStudio.exlibris.sheet.headline"
          defaults="Wie willst du deine <em>Geschichte</em> erleben?"
          components={{ em: <em className="italic font-normal" /> }}
        />
      </h2>
    </header>
  );
}

/**
 * Detail-view back-header. Same OUTSIDE-the-scroller placement as `SheetCardListHeader`
 * so vaul treats touches on the header row as snap-drag, not as scroll-intent.
 */
function SheetDetailHeader() {
  const { mobileShowDetail, exitDetail, mobileBackOverride } = useExportStudio();
  if (!mobileShowDetail) return null;
  return <MobileBackHeader onBack={mobileBackOverride ?? exitDetail} />;
}

/** Convert vaul snap point to a CSS height string (mirrors PDFViewerModal). */
function snapToCssHeight(snap: number | string | null): string {
  if (snap == null) return '30vh';
  if (typeof snap === 'string') return snap;
  return `${Math.round(snap * 100)}vh`;
}

export interface ExportStudioBottomSheetProps {
  bookId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the illustration flow is enabled (forwarded to the Provider). */
  enableIllustrations?: boolean;
}

export function ExportStudioBottomSheet({
  bookId,
  open,
  onOpenChange,
  enableIllustrations = true,
}: ExportStudioBottomSheetProps) {
  const { t } = useTranslation();
  // Snap state resets each time the drawer is mounted (open transitions
  // false→true), so the sheet always re-opens at the teaser snap.
  const [activeSnap, setActiveSnap] = React.useState<number | string | null>(INITIAL_SNAP);

  // Stable handler so `SnapOnEnterDetail`'s effect doesn't re-fire on every
  // re-render. With an inline arrow, the effect would clamp `activeSnap` back
  // to FULL_SNAP on every render that happens while `mobileShowDetail=true`,
  // which made the sheet appear "non-snapping" in detail-view — drag-down
  // would briefly lower the snap then get yanked back to 0.98 in the next frame.
  const handleEnterDetail = React.useCallback(() => {
    setActiveSnap(FULL_SNAP);
  }, []);

  // Two-phase close: when `open` flips to false we keep the Drawer mounted
  // for VAUL_CLOSE_ANIM_MS so vaul can animate the slide-down, then unmount
  // (which releases all Radix Dialog locks). When `open` flips back to true
  // we re-mount synchronously.
  const [renderDrawer, setRenderDrawer] = React.useState(open);
  React.useEffect(() => {
    if (open) {
      setRenderDrawer(true);
      return;
    }
    const timer = window.setTimeout(() => setRenderDrawer(false), VAUL_CLOSE_ANIM_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <>
      {/* Peek button — always rendered while this component is mounted. When the
          Drawer is open it's hidden behind it (z-40 vs z-10000). When the
          Drawer is closed, this button is the entire surface, no Radix Dialog
          in the DOM, page is fully interactive. Styled to match the cream
          atelier sheet so opening the Drawer feels like the same surface
          growing upward instead of swapping panels. */}
      <button
        type="button"
        onClick={() => {
          setActiveSnap(INITIAL_SNAP);
          onOpenChange(true);
        }}
        aria-label={t('exportStudio.bottomSheet.expand', 'Export-Optionen anzeigen')}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        className="fixed bottom-0 inset-x-0 z-40 flex justify-center pt-3.5 pb-3 cursor-pointer transition-opacity hover:opacity-95"
        style={{
          background: SHEET_BG,
          // Stronger, wider shadow than the open sheet — the peek bar is
          // only ~32px tall so the shadow has to do all the lifting. Plus a
          // visible 1.5px warm-brown top hairline as a hard demarcation.
          boxShadow:
            '0 -22px 44px -6px rgba(60,40,20,.55), ' +
            '0 -4px 10px -2px rgba(60,40,20,.28), ' +
            'inset 0 1.5px 0 rgba(110,80,40,.4)',
        }}
      >
        <div
          className="rounded-sm"
          style={{ width: 42, height: 4, background: 'rgba(110,80,40,.38)' }}
        />
      </button>

      {/* Drawer is rendered while `renderDrawer` is true. When `open` flips
          false, we keep `renderDrawer` true for ~520ms so vaul can animate
          the slide-down before React unmounts. `open` is passed through so
          vaul receives the false and starts the close animation. */}
      {renderDrawer && (
        <Drawer.Root
          open={open}
          onOpenChange={onOpenChange}
          modal={false}
          dismissible
          autoFocus
          snapPoints={[...SHEET_SNAP_POINTS]}
          activeSnapPoint={activeSnap}
          setActiveSnapPoint={setActiveSnap}
        >
          <Drawer.Portal>
            <Drawer.Content
              className="fixed bottom-0 inset-x-0 z-[10000] flex flex-col rounded-t-[14px] h-full max-h-[98vh] overflow-hidden"
              style={{
                background: SHEET_BG,
                backgroundImage: SHEET_STRIPES,
                // Warm-brown upward shadow + 1px hairline along the top edge
                // (replaces Tailwind shadow-2xl which casts downward, wrong direction
                // for a bottom sheet and too cool/grey for the cream palette).
                boxShadow:
                  '0 -18px 36px -10px rgba(60,40,20,.40), ' +
                  '0 -2px 6px -2px rgba(60,40,20,.18), ' +
                  'inset 0 1px 0 rgba(110,80,40,.22)',
              }}
            >
              {/* Corner speckle overlay (decorative, non-interactive) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ background: SHEET_SPECKLE }}
              />

              <Drawer.Title style={SR_ONLY_STYLE}>
                {t('exportStudio.title', 'Export Studio')}
              </Drawer.Title>
              <Drawer.Description style={SR_ONLY_STYLE}>
                {t('exportStudio.bottomSheet.description', 'Quick export options for your story')}
              </Drawer.Description>

              {/* Drag pill — warm-brown 42×4 atelier handle. Tap also closes back to the peek. */}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label={t('exportStudio.bottomSheet.collapse', 'Export-Optionen ausblenden')}
                className="relative shrink-0 flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing"
              >
                <div
                  className="rounded-sm"
                  style={{ width: 42, height: 4, background: 'rgba(110,80,40,.38)' }}
                />
              </button>

              {/* The Provider wraps both the static card-list header AND the scrolling
                  area. The header lives OUTSIDE the scroll container — touches on it are
                  treated as snap-drag by vaul, not as scroll-intent. */}
              <ExportStudioProvider bookId={bookId} enableIllustrations={enableIllustrations}>
                <SnapOnEnterDetail onEnterDetail={handleEnterDetail} />
                <SheetCardListHeader />
                <SheetDetailHeader />
                {/* paddingBottom trick: vaul interprets touch-scroll as drag-to-dismiss unless the
                    scroll container is taller than the visible viewport. Pad with the inverse of
                    the active snap so inner scrolling stays smooth at every snap. At the full
                    snap (FULL_SNAP) the sheet IS the viewport — no extra buffer needed, which
                    also prevents a visible cream tail of dead space below the last card. */}
                <div
                  className="relative flex-1 min-h-0 flex flex-col overflow-y-auto overscroll-contain"
                  style={{
                    paddingBottom:
                      activeSnap === FULL_SNAP
                        ? '0px'
                        : `calc(98vh - ${snapToCssHeight(activeSnap)} + 80px)`,
                  }}
                >
                  <ExportStudioShellSheet />
                </div>
              </ExportStudioProvider>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}
    </>
  );
}
