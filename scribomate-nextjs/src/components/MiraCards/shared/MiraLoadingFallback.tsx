'use client';

/**
 * Mira-Cards — Loading fallback (Suspense + state='loading')
 *
 * Forked from the deleted SparkLoadingFallback (commit 3d456bf97).
 * Shared spinner box used by the Reader's Suspense boundary + the
 * `useStoryReaderData` loading phase.
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';

export interface MiraLoadingFallbackProps {
  /** Tailwind text-color class for the spinner. Defaults to `text-violet-500`. */
  spinnerColor?: string;
}

export function MiraLoadingFallback({
  spinnerColor = 'text-violet-500',
}: MiraLoadingFallbackProps = {}) {
  return (
    <ScreenLayout>
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className={`w-8 h-8 animate-spin ${spinnerColor}`} />
      </div>
    </ScreenLayout>
  );
}
