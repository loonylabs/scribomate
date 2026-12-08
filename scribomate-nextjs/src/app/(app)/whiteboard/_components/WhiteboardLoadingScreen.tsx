'use client';

/**
 * Shared loading screen for the whiteboard route group.
 *
 * Used by every Suspense fallback, session guard, and bootstrap gate inside
 * `/whiteboard/*` so the user perceives a single continuous loading state
 * during the multi-stage hydration (book → session → story).
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';

export function WhiteboardLoadingScreen() {
  const { t } = useTranslation();
  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <div className="min-h-screen flex flex-col items-center justify-center bg-background">
        <Loader2 className="w-12 h-12 animate-spin text-violet-500 mb-6" />
        <p className="text-text-muted font-light tracking-widest uppercase text-xs">
          {t('whiteboard.loading', 'Whiteboard wird vorbereitet...')}
        </p>
      </div>
    </ScreenLayout>
  );
}
