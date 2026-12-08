'use client';

/**
 * The customer's own record of what they bought.
 *
 * This is a fallback, not the primary channel. The order confirmation email is
 * what discharges § 312f BGB, and email is not guaranteed to arrive — on
 * 2026-07-30 six of eight deliveries failed to a throttled relay. When that
 * happens the customer has no copy of their withdrawal instruction and no way
 * to ask for one. Here they can download it.
 *
 * A page in an account is not itself a durable medium; the download is served
 * as a file for exactly that reason.
 *
 * Where the send is known to have failed, the row says so rather than staying
 * silent. Purchases predating delivery tracking carry no status and are treated
 * as unknown — no claim either way.
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Receipt, Download, AlertTriangle, Loader2, ExternalLink } from 'lucide-react';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';

const CONTEXT = 'PurchaseHistory';

interface Purchase {
  id: string;
  package_id: string;
  credits_purchased: number;
  price_cents: number;
  paid_total_cents: number | null;
  paid_tax_cents: number | null;
  paid_currency: string | null;
  ls_order_number: number | null;
  refunded_total_cents: number | null;
  confirmation_email_status: 'sent' | 'failed' | 'no_recipient' | null;
  created_at: string;
}

const formatMoney = (cents: number, currency: string) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);

export const PurchaseHistory: React.FC = () => {
  const { t } = useTranslation();
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiClient.get<{ data: Purchase[] }>('/api/purchases/history');
        setPurchases(res.data ?? []);
      } catch (error) {
        logger.error('Failed to load purchase history', { context: CONTEXT, error: String(error) });
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="bg-panel p-8 rounded-3xl border border-border/40 flex items-center gap-4">
        <Loader2 className="w-6 h-6 animate-spin text-violet-500" />
        <span className="text-text-secondary font-light">
          {t('settings.billing.orders.loading', 'Bestellungen werden geladen …')}
        </span>
      </div>
    );
  }

  // Nothing bought yet is the common case at launch — say so plainly instead of
  // showing an empty frame.
  if (purchases.length === 0) {
    return (
      <div className="bg-panel p-8 rounded-3xl border border-border/40 text-center">
        <p className="text-text-muted font-light italic">
          {t('settings.billing.orders.empty', 'Noch keine Bestellungen.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {purchases.map((purchase) => {
        const paid = purchase.paid_total_cents ?? purchase.price_cents ?? 0;
        const currency = purchase.paid_currency ?? 'EUR';
        const refunded = purchase.refunded_total_cents ?? 0;
        const undelivered =
          purchase.confirmation_email_status === 'failed' ||
          purchase.confirmation_email_status === 'no_recipient';

        return (
          <div
            key={purchase.id}
            className="bg-panel p-6 rounded-3xl border border-border/40 shadow-xl"
          >
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <Receipt className="w-5 h-5 text-text-muted" />
              <span className="text-lg font-serif font-bold text-text-primary">
                {formatMoney(paid, currency)}
              </span>
              <span className="text-sm text-text-secondary">
                {new Date(purchase.created_at).toLocaleDateString('de-DE', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                })}
              </span>
              {purchase.ls_order_number && (
                <span className="text-sm text-text-muted">#{purchase.ls_order_number}</span>
              )}
            </div>

            <div className="flex flex-wrap gap-4 text-sm text-text-muted mb-4">
              <span>
                {purchase.credits_purchased.toLocaleString('de-DE')}{' '}
                {t('settings.billing.orders.credits', 'Credits')}
              </span>
              {purchase.paid_tax_cents != null && purchase.paid_tax_cents > 0 && (
                <span>
                  {t('settings.billing.orders.includingTax', 'davon Umsatzsteuer')}:{' '}
                  {formatMoney(purchase.paid_tax_cents, currency)}
                </span>
              )}
              {refunded > 0 && (
                <span className="text-text-secondary">
                  {t('settings.billing.orders.refunded', 'erstattet')}:{' '}
                  {formatMoney(refunded, currency)}
                </span>
              )}
            </div>

            {undelivered && (
              <p className="flex items-start gap-2 text-sm text-text-secondary bg-surface border border-border rounded-xl p-3 mb-4">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-orange-500" />
                {t(
                  'settings.billing.orders.notDelivered',
                  'Die Bestellbestätigung konnte nicht per E-Mail zugestellt werden. Du kannst sie hier herunterladen.'
                )}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <a
                href={`/api/purchases/${purchase.id}/confirmation`}
                download
                className="inline-flex items-center gap-2 text-sm text-violet-500 hover:underline"
              >
                <Download className="w-4 h-4" />
                {t('settings.billing.orders.download', 'Bestellbestätigung herunterladen')}
              </a>
              <a
                href="/legal/withdrawal"
                className="inline-flex items-center gap-1 text-sm text-text-secondary hover:underline"
              >
                {t('settings.billing.orders.withdrawal', 'Widerrufsbelehrung & Formular')}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
};
