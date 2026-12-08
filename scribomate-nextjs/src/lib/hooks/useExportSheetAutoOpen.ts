/**
 * useExportSheetAutoOpen
 *
 * Page-level hook that drives the visibility + auto-open behavior of the
 * `ExportStudioBottomSheet` on the Whiteboard and Story Spark surfaces.
 *
 * Returns:
 *  - `isMounted`: should the entire sheet component (peek button + drawer) be
 *    rendered. False on desktop, when there's no book, when the book isn't
 *    ready yet, or when suppressed.
 *  - `isOpen`: should the Vaul Drawer be open (full sheet). When false the
 *    component shows only its peek button.
 *  - `setOpen`: imperative setter, used by the peek button (open) and by
 *    the drawer's drag-down close gesture (close).
 *
 * Auto-open rule: whenever the (bookId, isReady, !suppressed) tuple
 * transitions to a new "ready" key, the drawer opens once. After a manual
 * close the user can re-open via the peek button. Suppression (page entered
 * the Export tab) closes the drawer; un-suppression triggers auto-open again.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { useMediaQuery } from './useMediaQuery';
import { useBookReadyState } from './useBookReadyState';
import { consumeSheetReopen } from '@/lib/exportSheet/reopenFlag';

export interface ExportSheetAutoOpenOptions {
  /** Force-close & hide the sheet while true (e.g. user is on the sidepanel's
   *  Export tab and a second Studio surface in a sheet would be redundant). */
  suppressed?: boolean;
  /** Default `true`. Set to `false` to keep the peek button visible without
   *  auto-popping the drawer (e.g. on the Reader surface where the book is
   *  always "ready" the moment the page mounts — auto-open would feel
   *  intrusive). */
  autoOpen?: boolean;
}

export interface ExportSheetAutoOpenState {
  isMounted: boolean;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
}

export function useExportSheetAutoOpen(
  bookId: string | null,
  options?: ExportSheetAutoOpenOptions,
): ExportSheetAutoOpenState {
  const isMobile = useMediaQuery('(max-width: 767px)');
  const { isReady } = useBookReadyState(bookId);
  const suppressed = options?.suppressed ?? false;
  const autoOpen = options?.autoOpen ?? true;
  const [isOpen, setIsOpen] = useState(false);

  const isMounted = isMobile && !!bookId && isReady && !suppressed;

  // Auto-open key: changes whenever the book becomes ready (or comes back from
  // a suppression cycle). The ref tracks the last key that was used to
  // auto-open the drawer so we don't reopen on every render — only on a fresh
  // transition. Reset to null whenever suppression activates so coming back
  // re-triggers the auto-open.
  const triggerKey = isMounted ? `${bookId}:ready` : null;
  const lastOpenedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (suppressed) {
      lastOpenedKeyRef.current = null;
      setIsOpen(false);
      return;
    }
    if (triggerKey && triggerKey !== lastOpenedKeyRef.current) {
      lastOpenedKeyRef.current = triggerKey;
      // `autoOpen=false` callers (Reader surface) still get the peek button
      // because `isMounted` is true — they just don't get the drawer popped.
      if (autoOpen) setIsOpen(true);
      return;
    }
    // Return-from-side-trip flag (e.g. user came back from /adventure/[id]
    // via the Spielen-Link): the trigger-key is unchanged so the block
    // above won't fire, but we still want to re-open the sheet. Honoured
    // regardless of `autoOpen` because the flag is an explicit user
    // intent set right before the navigation away.
    if (isMounted && bookId && consumeSheetReopen(bookId)) {
      setIsOpen(true);
    }
  }, [triggerKey, suppressed, autoOpen, isMounted, bookId]);

  return { isMounted, isOpen, setOpen: setIsOpen };
}
