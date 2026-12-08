'use client';

/**
 * ReadContentUpdatedBanner — subtle banner inside the Reader page that
 * appears when the background sync detects a newer book version while the
 * user is mid-reading. Click → re-sync + dismiss; no auto-refresh, because
 * the user could be in the middle of a chapter.
 *
 * Mount only inside the Reader route (`/books/[bookId]/read`), not globally.
 *
 * Style follows AppUpdateBanner (mint-theme) but is rendered as part of
 * the reader content rather than at the very top of the viewport.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { getReadManifest } from '@/lib/storage/offlineReadManifest.service';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { usePwaT } from '@/lib/i18n/pwaFallback';

interface ReadContentUpdatedBannerProps {
  bookId: string;
}

const STATUS_CHANGED_EVENT = 'scribomate:read-status-changed';

export function ReadContentUpdatedBanner({ bookId }: ReadContentUpdatedBannerProps) {
  const t = usePwaT();
  const { syncFromServer } = useScribomateBookStorage();
  const [updatedVersion, setUpdatedVersion] = useState<number | null>(null);
  const baselineVersionRef = useRef<number | null>(null);
  const dismissedForVersionRef = useRef<number | null>(null);

  // Capture the version at mount time as baseline. Any subsequent manifest
  // change with a higher version triggers the banner.
  useEffect(() => {
    if (!bookId) return;
    let cancelled = false;
    getReadManifest(bookId).then((m) => {
      if (cancelled) return;
      baselineVersionRef.current = m?.lastKnownVersion ?? 0;
    });
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  // Listen to manifest changes — if version advanced beyond our baseline AND
  // the user hasn't already dismissed THIS specific update, show banner.
  useEffect(() => {
    if (!bookId) return;
    const handler = async (e: Event) => {
      const ce = e as CustomEvent<{ bookId: string }>;
      if (ce.detail?.bookId !== bookId && ce.detail?.bookId) return;
      const m = await getReadManifest(bookId);
      if (!m) return;
      const baseline = baselineVersionRef.current ?? 0;
      if (m.lastKnownVersion > baseline && dismissedForVersionRef.current !== m.lastKnownVersion) {
        setUpdatedVersion(m.lastKnownVersion);
      }
    };
    window.addEventListener(STATUS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(STATUS_CHANGED_EVENT, handler);
  }, [bookId]);

  if (updatedVersion === null) return null;

  const handleReload = async () => {
    dismissedForVersionRef.current = updatedVersion;
    baselineVersionRef.current = updatedVersion;
    setUpdatedVersion(null);
    await syncFromServer(bookId);
  };

  return (
    <div
      role="status"
      className="sticky top-0 z-20 flex items-center gap-3 px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
    >
      <Sparkles className="w-4 h-4 shrink-0" />
      <p className="flex-1 text-sm font-semibold">
        {t('pwa.offline.read.updatedBanner.title')}
      </p>
      <button
        type="button"
        onClick={handleReload}
        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-bold tracking-wider uppercase hover:bg-emerald-600 transition-colors"
      >
        {t('pwa.offline.read.updatedBanner.action')}
      </button>
    </div>
  );
}
