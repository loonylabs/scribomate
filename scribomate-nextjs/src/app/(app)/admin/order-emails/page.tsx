'use client';

/**
 * Order confirmations that never reached the customer.
 *
 * The confirmation is how the withdrawal instruction reaches a buyer on a
 * durable medium (§ 312f BGB). When it fails, the purchase still succeeded and
 * the credits are still there — the only thing missing is the obligation, and
 * until this screen existed the only trace was a log line.
 *
 * Two states are kept apart on purpose. A **failure** is a send that was tried
 * and did not land; those can be retried. **Untracked** purchases predate
 * delivery tracking (before 2026-08-01) and are shown as a count with no
 * action: we do not know whether they arrived, and offering a retry would
 * suggest we do.
 */

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Loader2,
  MailWarning,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';

const CONTEXT = 'AdminOrderEmails';

interface Failure {
  purchaseId: string;
  email: string | null;
  lsOrderNumber: number | null;
  packageId: string;
  paidTotalCents: number;
  currency: string;
  purchasedAt: string;
  status: 'failed' | 'no_recipient';
  lastAttemptAt: string | null;
  error: string | null;
  attempts: number;
}

const formatMoney = (cents: number, currency: string) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

function OrderEmailsContent() {
  const toast = useToast();

  const [failures, setFailures] = useState<Failure[]>([]);
  const [untracked, setUntracked] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await apiClient.get<{ failures: Failure[]; untracked: number }>(
        '/api/admin/email/order-confirmations'
      );
      setFailures(res.failures ?? []);
      setUntracked(res.untracked ?? 0);
    } catch (error) {
      logger.error('Failed to load undelivered confirmations', {
        context: CONTEXT,
        error: String(error),
      });
      toast.error('Übersicht konnte nicht geladen werden');
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const resend = async (purchaseId: string) => {
    try {
      setBusyId(purchaseId);
      await apiClient.post('/api/admin/email/order-confirmations', { purchaseId });
      // Reload rather than trust the 200: the send records its own outcome, so
      // the list is the only honest answer to "did it work this time".
      await load();
      toast.success('Erneut gesendet — die Liste zeigt das Ergebnis');
    } catch (error) {
      logger.error('Resend failed', { context: CONTEXT, error: String(error) });
      toast.error('Erneutes Senden fehlgeschlagen');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">Lädt …</p>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-4xl relative z-10">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-text-primary">Bestellbestätigungen</h1>
          <p className="text-text-secondary text-sm">
            Die Bestätigung liefert die Widerrufsbelehrung auf dauerhaftem Datenträger. Bleibt
            sie aus, fehlt dem Kunden diese Belehrung — hier steht, bei wem.
          </p>
        </div>

        {untracked > 0 && (
          <div className="flex items-start gap-2 bg-panel border border-border rounded-xl p-4 mb-6">
            <AlertTriangle className="w-5 h-5 text-text-muted shrink-0 mt-0.5" />
            <p className="text-sm text-text-secondary">
              <strong className="text-text-primary">{untracked}</strong>{' '}
              {untracked === 1 ? 'Kauf stammt' : 'Käufe stammen'} aus der Zeit vor der
              Zustellungserfassung (vor dem 01.08.2026). Ob die Bestätigung dort angekommen ist,
              wissen wir nicht — deshalb stehen sie hier nicht als Fehlschlag.
            </p>
          </div>
        )}

        {failures.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center bg-panel rounded-xl border border-border">
            <CheckCircle2 className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-lg text-text-secondary">
              Alle erfassten Bestätigungen wurden zugestellt
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {failures.map((failure) => (
              <div
                key={failure.purchaseId}
                className="bg-panel p-5 rounded-xl border border-red-500/40"
              >
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <MailWarning className="w-5 h-5 text-red-600 dark:text-red-400" />
                  <span className="font-semibold text-text-primary">
                    {failure.email ?? 'keine Adresse gespeichert'}
                  </span>
                  <span className="px-2 py-1 rounded-full text-xs font-medium bg-red-500/10 text-red-600 dark:text-red-400">
                    {failure.status === 'no_recipient' ? 'keine Adresse' : 'nicht zugestellt'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-text-muted mb-3">
                  <span>#{failure.lsOrderNumber ?? '—'}</span>
                  <span>{formatMoney(failure.paidTotalCents, failure.currency)}</span>
                  <span>Kauf: {formatDate(failure.purchasedAt)}</span>
                  <span>Letzter Versuch: {formatDate(failure.lastAttemptAt)}</span>
                  <span>
                    {failure.attempts} {failure.attempts === 1 ? 'Versuch' : 'Versuche'}
                  </span>
                </div>

                {failure.error && (
                  <p className="text-sm text-text-secondary bg-surface border border-border rounded-lg p-3 mb-3 font-mono break-all">
                    {failure.error}
                  </p>
                )}

                {failure.status === 'no_recipient' ? (
                  <p className="text-sm text-text-secondary">
                    Ohne Adresse hilft kein erneuter Versand. Die Belehrung muss auf einem
                    anderen Weg zugestellt werden.
                  </p>
                ) : (
                  <Button
                    variant="cta"
                    size="sm"
                    onClick={() => resend(failure.purchaseId)}
                    disabled={busyId === failure.purchaseId}
                    isLoading={busyId === failure.purchaseId}
                  >
                    <RefreshCw className="w-4 h-4" />
                    Erneut senden
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        <Link
          href="/admin/refunds"
          className="inline-flex items-center gap-1 mt-6 text-sm text-primary hover:underline"
        >
          Zur Erstattungswarteschlange
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </ScreenLayout>
  );
}

export default function AdminOrderEmailsPage() {
  return (
    <AdminGuard>
      <OrderEmailsContent />
    </AdminGuard>
  );
}
