'use client';

/**
 * /settings/offline-books — list of all books the user has made available
 * offline, with per-book size and a delete button. Footer shows total usage
 * versus storage quota; if usage ≥80%, an inline warning banner suggests
 * cleanup.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Trash2, AlertTriangle, BookOpen, Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { cn } from '@/lib/utils';
import {
  listManifests,
  type BookManifest,
} from '@/lib/storage/offlineBookManifest.service';
import {
  removeBook,
  getQuotaStatus,
} from '@/lib/storage/offlineDownload.service';
import { emitOfflineStatusChanged } from '@/lib/hooks/pwa/useOfflineBookStatus';
import {
  listReadManifests,
  removeReadManifest,
  type BookReadManifest,
} from '@/lib/storage/offlineReadManifest.service';
import { emitReadStatusChanged } from '@/lib/hooks/pwa/useOfflineReadStatus';
import { uncacheApiForBook } from '@/lib/storage/apiCache.service';

type QuotaStatus = Awaited<ReturnType<typeof getQuotaStatus>>;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(iso: string, locale: string): string {
  try {
    return new Date(iso).toLocaleDateString(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export default function OfflineBooksPage() {
  const router = useRouter();
  const { i18n } = useTranslation();
  const t = usePwaT();
  const [manifests, setManifests] = useState<BookManifest[]>([]);
  const [readManifests, setReadManifests] = useState<BookReadManifest[]>([]);
  const [quota, setQuota] = useState<QuotaStatus>({ state: 'unknown' });
  const [isLoading, setIsLoading] = useState(true);
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const [pendingReadRemoveId, setPendingReadRemoveId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [list, readList, q] = await Promise.all([
      listManifests(),
      listReadManifests(),
      getQuotaStatus(),
    ]);
    setManifests(list.sort((a, b) => (a.title > b.title ? 1 : -1)));
    setReadManifests(readList.sort((a, b) => (a.title > b.title ? 1 : -1)));
    setQuota(q);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleRemove = async (bookId: string) => {
    setPendingRemoveId(bookId);
    try {
      await removeBook(bookId);
      emitOfflineStatusChanged(bookId);
      await refresh();
    } finally {
      setPendingRemoveId(null);
      setConfirmId(null);
    }
  };

  const handleRemoveRead = async (bookId: string) => {
    setPendingReadRemoveId(bookId);
    try {
      await removeReadManifest(bookId);
      await uncacheApiForBook(bookId);
      emitReadStatusChanged(bookId);
      await refresh();
    } finally {
      setPendingReadRemoveId(null);
    }
  };

  const totalBytes = manifests.reduce((sum, m) => sum + m.totalBytes, 0);
  const showWarn = quota.state === 'warn' || quota.state === 'critical';
  const quotaLabel = quota.state === 'unknown'
    ? ''
    : t('pwa.settings.totalSize', {
        size: formatBytes(totalBytes),
        quota: formatBytes(quota.quota),
      });
  const confirmTarget = confirmId ? manifests.find((m) => m.bookId === confirmId) : null;

  return (
    <ScreenLayout>
      <div className="max-w-3xl mx-auto px-6 py-10">
        <button
          type="button"
          onClick={() => router.push('/settings')}
          className="inline-flex items-center gap-1 text-xs tracking-[0.18em] uppercase text-text-muted hover:text-text-secondary mb-6"
        >
          <ChevronLeft className="w-4 h-4" />
          Settings
        </button>

        <h1 className="font-serif italic text-3xl text-text-primary mb-2">
          {t('pwa.settings.title')}
        </h1>
        <p className="text-sm text-text-secondary mb-8">{t('pwa.settings.subtitle')}</p>

        {showWarn && (
          <div className="flex items-center gap-3 px-4 py-3 mb-6 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <p className="text-sm">{t('pwa.settings.quotaWarning')}</p>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
          </div>
        ) : manifests.length === 0 ? (
          <div className="text-center py-16 text-text-muted">
            <BookOpen className="w-10 h-10 mx-auto mb-4 opacity-40" />
            <p className="text-sm">{t('pwa.settings.empty')}</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {manifests.map((m) => (
              <li
                key={m.bookId}
                className="flex items-center gap-4 px-4 py-4 rounded-2xl border border-border bg-panel"
              >
                <BookOpen className="w-5 h-5 text-text-muted shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-text-primary truncate">
                    {m.title || m.bookId}
                  </div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {formatBytes(m.totalBytes)} ·{' '}
                    {t('pwa.settings.addedAt', { date: formatDate(m.addedAt, i18n.language) })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmId(m.bookId)}
                  disabled={pendingRemoveId === m.bookId}
                  aria-label={t('pwa.settings.remove')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold tracking-widest uppercase transition-colors',
                    'text-red-600 hover:text-red-700 hover:bg-red-500/10',
                    'disabled:opacity-50 disabled:cursor-not-allowed',
                  )}
                >
                  {pendingRemoveId === m.bookId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{t('pwa.settings.remove')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {!isLoading && manifests.length > 0 && quotaLabel && (
          <p className="mt-6 text-xs text-text-muted text-center font-semibold tabular-nums">
            {quotaLabel}
          </p>
        )}

        {/* Read cache — maintained automatically, can be removed manually. */}
        {!isLoading && readManifests.length > 0 && (
          <div className="mt-12">
            <h2 className="font-serif italic text-xl text-text-primary mb-2">
              {t('pwa.offline.read.available', 'Offline lesbar')}
            </h2>
            <p className="text-xs text-text-muted mb-4">
              {t('pwa.offline.read.cacheHint', 'Bücher die du online geöffnet hast — werden im Hintergrund frisch gehalten.')}
            </p>
            <ul className="space-y-3">
              {readManifests.map((m) => (
                <li
                  key={m.bookId}
                  className="flex items-center gap-4 px-4 py-4 rounded-2xl border border-border bg-panel"
                >
                  <BookOpen className="w-5 h-5 text-text-muted shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-text-primary truncate">
                      {m.title || m.bookId}
                    </div>
                    <div className="text-xs text-text-muted mt-0.5">
                      {t('pwa.settings.addedAt', { date: formatDate(m.syncedAt, i18n.language) })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveRead(m.bookId)}
                    disabled={pendingReadRemoveId === m.bookId}
                    aria-label={t('pwa.settings.remove')}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold tracking-widest uppercase transition-colors',
                      'text-text-muted hover:text-text-primary hover:bg-highlight',
                      'disabled:opacity-50 disabled:cursor-not-allowed',
                    )}
                  >
                    {pendingReadRemoveId === m.bookId ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{t('pwa.settings.remove')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Remove confirm dialog */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setConfirmId(null)}
        >
          <div
            className="relative w-full max-w-sm bg-panel border border-border rounded-2xl shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-serif italic text-lg text-text-primary mb-2">
              {t('pwa.download.removeConfirm.title')}
            </h2>
            <p className="text-sm text-text-secondary mb-5">
              {t('pwa.download.removeConfirm.description', {
                size: formatBytes(confirmTarget.totalBytes),
              })}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmId(null)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-highlight text-text-primary text-sm font-semibold hover:bg-highlight-hover transition-colors"
              >
                {t('pwa.download.removeConfirm.cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleRemove(confirmTarget.bookId)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors"
              >
                {t('pwa.download.removeConfirm.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </ScreenLayout>
  );
}
