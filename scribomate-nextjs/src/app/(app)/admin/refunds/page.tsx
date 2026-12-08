'use client';

/**
 * Refund queue.
 *
 * Follows the payouts screen (AdminGuard, status filter, one card per record)
 * with one addition that matters: withdrawals carry a statutory deadline —
 * fourteen days from when the declaration reached us. Payouts have nothing that
 * can expire; here an overrun is a legal breach, so the remaining time is on the
 * card and turns red before it runs out.
 *
 * Execution happens in the Lemon Squeezy dashboard. The card therefore doubles
 * as the work order: which orders to refund, with how much on each.
 */

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  Filter,
  Calendar,
  Mail,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Ban,
  ArrowRight,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { RefundIntakeForm } from '@/components/Admin/RefundIntakeForm';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';
import { daysUntilRefundDue, refundUrgency } from '@/lib/services/billing/refundDeadline';

type RefundStatus = 'pending' | 'processing' | 'completed' | 'rejected' | 'failed';
type RefundReason = 'withdrawal' | 'tos_terminated' | 'account_deletion';

interface OrderShare {
  purchaseId: string;
  lsOrderNumber: number | null;
  paidTotalCents: number;
  currency: string;
  allocatedCents: number;
  settledBeforeCents: number;
}

interface RefundRequest {
  id: string;
  user_id: string | null;
  email_at_request: string;
  reason: RefundReason;
  purchase_id: string | null;
  credits_at_request: number;
  refundable_cents: number;
  currency: string;
  order_breakdown: OrderShare[];
  status: RefundStatus;
  received_at: string;
  refund_reference: string | null;
  payout_deviation: string | null;
  processed_at: string | null;
  notes: string | null;
  created_at: string;
}

const STATUS_STYLES: Record<RefundStatus, string> = {
  pending: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
  processing: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  completed: 'bg-green-500/10 text-green-600 dark:text-green-400',
  rejected: 'bg-gray-500/10 text-text-muted',
  failed: 'bg-red-500/10 text-red-600 dark:text-red-400',
};

const STATUS_LABELS: Record<RefundStatus, string> = {
  pending: 'offen',
  processing: 'in Bearbeitung',
  completed: 'abgeschlossen',
  rejected: 'abgelehnt',
  failed: 'fehlgeschlagen',
};

const REASON_LABELS: Record<RefundReason, string> = {
  withdrawal: 'Widerruf',
  tos_terminated: 'AGB nicht zugestimmt',
  account_deletion: 'Kontolöschung',
};

function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);
}

const URGENCY_TONES = {
  overdue: 'bg-red-500/15 text-red-600 dark:text-red-400',
  'due-soon': 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
  ok: 'bg-green-500/10 text-green-600 dark:text-green-400',
} as const;

/** Only shown for withdrawals — the other reasons have no statutory clock. */
const DeadlineBadge: React.FC<{ receivedAt: string }> = ({ receivedAt }) => {
  const days = daysUntilRefundDue(receivedAt);

  return (
    <span
      className={cn(
        'px-2 py-1 rounded-full text-xs font-medium',
        URGENCY_TONES[refundUrgency(receivedAt)]
      )}
    >
      {days < 0
        ? `${Math.abs(days)} Tage überfällig`
        : days === 0
          ? 'heute fällig'
          : `noch ${days} Tage`}
    </span>
  );
};

function RefundsContent() {
  const { t } = useTranslation();
  const toast = useToast();

  const [requests, setRequests] = useState<RefundRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<RefundStatus | 'all'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [referenceDraft, setReferenceDraft] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      const query = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const res = await apiClient.get<{ requests: RefundRequest[] }>(
        `/api/admin/refund-requests${query}`
      );
      setRequests(res.requests ?? []);
    } catch (error) {
      logger.error('Failed to load refund requests', {
        context: 'AdminRefunds',
        error: String(error),
      });
      toast.error('Erstattungen konnten nicht geladen werden');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (id: string, body: Record<string, unknown>, successMessage: string) => {
    try {
      setBusyId(id);
      await apiClient.patch(`/api/admin/refund-requests/${id}`, body);
      toast.success(successMessage);
      await load();
    } catch (error) {
      logger.error('Failed to update refund request', {
        context: 'AdminRefunds',
        error: String(error),
      });
      toast.error('Aktion fehlgeschlagen');
    } finally {
      setBusyId(null);
    }
  };

  const complete = (request: RefundRequest) => {
    const reference = referenceDraft[request.id]?.trim();
    if (!reference) {
      toast.error('Bitte die Erstattungsreferenz aus Lemon Squeezy eintragen');
      return;
    }
    return patch(
      request.id,
      { complete: true, refundReference: reference },
      'Erstattung abgeschlossen und verbucht'
    );
  };

  if (isLoading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">{t('common.loading', 'Lädt …')}</p>
        </div>
      </ScreenLayout>
    );
  }

  const openCount = requests.filter((r) => r.status === 'pending' || r.status === 'processing').length;

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-5xl relative z-10">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-text-primary">Erstattungen</h1>
          <p className="text-text-secondary text-sm">
            Widerrufe, Kontolöschungen und nicht zugestimmte AGB — Auszahlung erfolgt im
            Lemon-Squeezy-Dashboard, hier wird sie vorbereitet und quittiert.
          </p>
          <Link
            href="/admin/terms-notice"
            className="inline-flex items-center gap-1 mt-2 text-sm text-primary hover:underline"
          >
            AGB-Mitteilung und Kündigung
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <RefundIntakeForm onFiled={load} />

        <div className="flex items-center gap-4 mb-6 mt-6">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-text-muted" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as RefundStatus | 'all')}
              className="px-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">Alle</option>
              <option value="pending">Offen</option>
              <option value="processing">In Bearbeitung</option>
              <option value="completed">Abgeschlossen</option>
              <option value="failed">Fehlgeschlagen</option>
              <option value="rejected">Abgelehnt</option>
            </select>
          </div>
          {openCount > 0 && (
            <span className="text-sm text-text-secondary">
              {openCount} offen
            </span>
          )}
        </div>

        {requests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center bg-panel rounded-xl border border-border">
            <CheckCircle2 className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-lg text-text-secondary">Keine Erstattungen in dieser Ansicht</p>
          </div>
        ) : (
          <div className="space-y-4">
            {requests.map((request) => {
              const isOpen = request.status === 'pending' || request.status === 'processing';
              const busy = busyId === request.id;

              return (
                <div
                  key={request.id}
                  className={cn(
                    'bg-panel p-5 rounded-xl border',
                    request.status === 'failed' ? 'border-red-500/40' : 'border-border'
                  )}
                >
                  <div className="flex flex-wrap items-center gap-3 mb-3">
                    <span className="text-lg font-semibold text-text-primary">
                      {formatMoney(request.refundable_cents, request.currency)}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-1 rounded-full text-xs font-medium',
                        STATUS_STYLES[request.status]
                      )}
                    >
                      {STATUS_LABELS[request.status]}
                    </span>
                    <span className="px-2 py-1 rounded-full text-xs font-medium bg-highlight-hover text-text-secondary">
                      {REASON_LABELS[request.reason]}
                    </span>
                    {request.reason === 'withdrawal' && isOpen && (
                      <DeadlineBadge receivedAt={request.received_at} />
                    )}
                  </div>

                  <div className="flex flex-wrap gap-4 text-sm text-text-muted mb-3">
                    <span className="flex items-center gap-1">
                      <Mail className="w-4 h-4" />
                      {request.email_at_request}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      Eingang {new Date(request.received_at).toLocaleDateString('de-DE')}
                    </span>
                    <span>{request.credits_at_request.toLocaleString('de-DE')} Credits</span>
                    {request.refund_reference && (
                      <span className="flex items-center gap-1">
                        <ExternalLink className="w-4 h-4" />
                        {request.refund_reference}
                      </span>
                    )}
                  </div>

                  {/* The work order: what to refund in the Lemon Squeezy dashboard. */}
                  {request.order_breakdown?.length > 0 && (
                    <div className="bg-surface rounded-lg border border-border p-3 mb-3">
                      <p className="text-xs uppercase tracking-wide text-text-muted mb-2">
                        Im Lemon-Squeezy-Dashboard zu erstatten
                      </p>
                      <ul className="space-y-1 text-sm text-text-secondary">
                        {request.order_breakdown.map((share) => (
                          <li key={share.purchaseId} className="flex flex-wrap gap-2">
                            <span className="font-medium text-text-primary">
                              #{share.lsOrderNumber ?? '—'}
                            </span>
                            <span>
                              {formatMoney(share.allocatedCents, share.currency)} von{' '}
                              {formatMoney(share.paidTotalCents, share.currency)}
                            </span>
                            {share.settledBeforeCents > 0 && (
                              <span className="text-text-muted">
                                (bereits {formatMoney(share.settledBeforeCents, share.currency)}{' '}
                                erstattet)
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {request.notes && (
                    <p className="text-sm text-text-secondary italic mb-3">{request.notes}</p>
                  )}

                  {request.status === 'failed' && (
                    <p className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 mb-3">
                      <AlertTriangle className="w-4 h-4" />
                      Auszahlung bei Lemon Squeezy gescheitert — anderer Weg nötig
                    </p>
                  )}

                  {isOpen && (
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border">
                      <input
                        type="text"
                        value={referenceDraft[request.id] ?? ''}
                        onChange={(e) =>
                          setReferenceDraft((prev) => ({ ...prev, [request.id]: e.target.value }))
                        }
                        placeholder="Erstattungsreferenz aus Lemon Squeezy"
                        className="flex-1 min-w-[240px] px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm"
                      />
                      <Button
                        variant="cta"
                        size="sm"
                        onClick={() => complete(request)}
                        disabled={busy}
                        isLoading={busy}
                      >
                        Abschließen
                      </Button>
                      {request.status === 'pending' && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            patch(request.id, { status: 'processing' }, 'In Bearbeitung genommen')
                          }
                          disabled={busy}
                        >
                          In Bearbeitung
                        </Button>
                      )}
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() =>
                          patch(request.id, { status: 'failed' }, 'Als fehlgeschlagen markiert')
                        }
                        disabled={busy}
                      >
                        <Ban className="w-4 h-4" />
                        Fehlgeschlagen
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function AdminRefundsPage() {
  return (
    <AdminGuard>
      <RefundsContent />
    </AdminGuard>
  );
}
