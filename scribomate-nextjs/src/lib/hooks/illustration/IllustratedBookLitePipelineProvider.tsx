/**
 * IllustratedBookLitePipelineProvider
 *
 * Hoists `useIllustratedBookLitePipeline` to a single instance shared across
 * all ExportStudio surfaces (Card status icon + Detail full UI). Without
 * this, Card and Detail each mounted their own instance — when the user
 * clicked "Generieren" inside Detail, only Detail's local pipelineId state
 * advanced, and the Card stayed on idle until next remount.
 *
 * Mount-point: inside `ExportStudioShell` so it can pull `bookId` from
 * `useExportStudio()` directly. Both Card (in ExportNavigation) and Detail
 * (in DetailContainer) consume via `useIllustratedBookLitePipelineContext`.
 */

'use client';

import React, { createContext, useContext } from 'react';
import { useExportStudio } from '@/components/shared/ExportStudio/ExportStudioContext';
import {
  useIllustratedBookLitePipeline,
  type UseIllustratedBookLitePipelineReturn,
} from './useIllustratedBookLitePipeline';

const IllustratedBookLitePipelineContext = createContext<UseIllustratedBookLitePipelineReturn | null>(
  null,
);

export function IllustratedBookLitePipelineProvider({ children }: { children: React.ReactNode }) {
  const { bookId } = useExportStudio();
  const value = useIllustratedBookLitePipeline({ resumeForBookId: bookId });

  return (
    <IllustratedBookLitePipelineContext.Provider value={value}>
      {children}
    </IllustratedBookLitePipelineContext.Provider>
  );
}

export function useIllustratedBookLitePipelineContext(): UseIllustratedBookLitePipelineReturn {
  const ctx = useContext(IllustratedBookLitePipelineContext);
  if (!ctx) {
    throw new Error(
      'useIllustratedBookLitePipelineContext must be used inside <IllustratedBookLitePipelineProvider>',
    );
  }
  return ctx;
}
