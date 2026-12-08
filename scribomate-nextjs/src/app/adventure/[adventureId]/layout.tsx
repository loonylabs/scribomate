/**
 * AdventureRunLayout — shared layout for one adventure run.
 *
 * Wraps the Shell page (`/adventure/[adventureId]`) and Map page
 * (`/adventure/[adventureId]/map`) in a single <AdventureSessionProvider>
 * so both routes share a single React-state instance.
 *
 * Why this matters:
 *   Without the lift, Map's `move` mutation only updated Map's private
 *   state copy. On back-navigation the Shell — preserved by the Next.js
 *   App Router cache — kept rendering the *previous* location and a
 *   stale Hint. Sharing the Provider eliminates the stale-state class
 *   of bugs across all sibling routes under this segment.
 *
 * Server component on purpose: the Provider is a client boundary, but
 * the layout itself only needs to read the dynamic param. Keeping it
 * server avoids dragging an unnecessary `'use client'` over the whole
 * subtree.
 */
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AdventureSessionProvider } from '@/lib/hooks/adventure/AdventureSessionProvider';
import { getUserRole } from '@/lib/auth/requireAdmin';

export default async function AdventureRunLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ adventureId: string }>;
}) {
  const { adventureId } = await params;

  // Adventure Mode is admin-only while the feature is stabilising. Guarding the
  // run layout blocks deep-links to the full-screen game (shell + /map) for
  // non-admins; the Export-Studio card is hidden separately and the
  // prep/build initiate routes enforce the same gate.
  const role = await getUserRole();
  if (role?.role !== 'admin') {
    redirect('/');
  }

  return (
    <AdventureSessionProvider adventureId={adventureId}>
      {children}
    </AdventureSessionProvider>
  );
}
