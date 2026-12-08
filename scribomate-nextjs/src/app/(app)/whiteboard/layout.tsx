'use client';

/**
 * Whiteboard Layout
 *
 * Shared layout for all whiteboard pages that ensures session is initialized.
 * Uses a simpler approach: redirect to entry page if no session exists.
 *
 * This fixes the F5 page reload issue where direct navigation to sub-pages
 * (e.g., /whiteboard/conversation?bookId=...) would fail because the entry
 * page that initializes the session was bypassed.
 *
 * Strategy: Instead of duplicating book sync logic, we redirect to the entry
 * page which handles all initialization. This keeps the logic in one place.
 */

import React, { Suspense, useEffect, useState, useRef, ReactNode } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { logger } from '@/lib/logging';
import { WhiteboardLoadingScreen } from './_components/WhiteboardLoadingScreen';

interface WhiteboardSessionGuardProps {
  children: ReactNode;
}

/**
 * WhiteboardSessionGuard
 *
 * Ensures a valid whiteboard session exists before rendering children.
 * If no session exists for the current bookId, redirects to entry page.
 */
function WhiteboardSessionGuard({ children }: WhiteboardSessionGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const bookId = searchParams.get('bookId');

  // Session state
  const { session, hasSession, isLoading: isSessionLoading } = useWhiteboardSession();

  // Track if we've decided - use stable refs to prevent loops
  const hasDecidedRef = useRef(false);
  const [canRender, setCanRender] = useState(false);
  const lastCheckedBookIdRef = useRef<string | null>(null);

  // Determine if this is the entry page (must be before useEffect)
  const isEntryPage = pathname === '/whiteboard';

  // Check session state and redirect if needed
  // IMPORTANT: All hooks must be called unconditionally (React rules of hooks)
  useEffect(() => {
    // Entry page handles its own init - always allow render
    if (isEntryPage) {
      setCanRender(true);
      return;
    }

    // Wait for session loading to complete
    if (isSessionLoading) return;

    // Skip if we've already decided for this bookId
    if (hasDecidedRef.current && lastCheckedBookIdRef.current === bookId) return;

    // No bookId in URL - can't do anything
    if (!bookId) {
      hasDecidedRef.current = true;
      lastCheckedBookIdRef.current = bookId;
      setCanRender(true);
      return;
    }

    // Check if session exists and matches the bookId from URL
    const sessionMatchesBook = hasSession && session?.linkedBookId === bookId;

    if (sessionMatchesBook) {
      // Session exists and matches - allow render
      logger.debug('WhiteboardLayout: Session matches, allowing render', {
        context: 'WhiteboardLayout',
        metadata: { pathname, bookId, sessionLinkedBookId: session?.linkedBookId },
      });
      hasDecidedRef.current = true;
      lastCheckedBookIdRef.current = bookId;
      setCanRender(true);
    } else {
      // No session or wrong session - redirect to entry page for init
      logger.debug('WhiteboardLayout: No matching session, redirecting to entry', {
        context: 'WhiteboardLayout',
        metadata: {
          pathname,
          bookId,
          hasSession,
          sessionLinkedBookId: session?.linkedBookId,
        },
      });
      hasDecidedRef.current = true;
      lastCheckedBookIdRef.current = bookId;
      router.replace(`/whiteboard?bookId=${bookId}`);
    }
  }, [isEntryPage, pathname, bookId, hasSession, session?.linkedBookId, isSessionLoading, router]);

  // Entry page always renders immediately
  if (isEntryPage) {
    return <>{children}</>;
  }

  // Show loading while checking session
  if (!canRender || isSessionLoading) {
    return <WhiteboardLoadingScreen />;
  }

  // Session ready - render children
  return <>{children}</>;
}

/**
 * Whiteboard Layout Export
 *
 * Wraps all whiteboard pages with session guard.
 * Uses Suspense for useSearchParams compatibility.
 */
export default function WhiteboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<WhiteboardLoadingScreen />}>
      <WhiteboardSessionGuard>{children}</WhiteboardSessionGuard>
    </Suspense>
  );
}
