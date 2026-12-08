'use client';

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  TrendingUp,
  Wallet,
  Users,
  Tag,
  Copy,
  Check,
  Clock,
  CheckCircle,
  XCircle,
  DollarSign,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { useAuth } from '@/lib/contexts/AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { cn } from '@/lib/utils';
import type {
  ReferralPartner,
  Commission,
  ReferralCoupon,
  PartnerStatistics,
} from '@/shared/types/referral.types';
import { logger } from '@/lib/logging';

interface PartnerData {
  partner: ReferralPartner | null;
  statistics: PartnerStatistics | null;
  coupons: ReferralCoupon[];
  commissions: Commission[];
}

/**
 * Partner Dashboard
 * Self-service view for referral partners to see their stats and earnings
 */
function PartnerDashboardContent() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();

  const [data, setData] = useState<PartnerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Fetch partner data
  useEffect(() => {
    const fetchPartnerData = async () => {
      if (!session?.access_token) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const result = await apiClient.get<PartnerData>('/api/referrals/me');
        setData(result);
        setError(null);
      } catch (err) {
        logger.error('Failed to fetch partner data', { context: 'PartnerDashboardPage', error: String(err) });
        setError(err instanceof Error ? err.message : 'Failed to fetch partner data');
      } finally {
        setLoading(false);
      }
    };

    fetchPartnerData();
  }, [session?.access_token]);

  // Copy coupon code to clipboard
  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch (err) {
      logger.error('Failed to copy', { context: 'PartnerDashboardPage', error: String(err) });
    }
  };

  // Format currency
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  // Format date
  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString(i18n.language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  // Get status badge
  const getStatusBadge = (status: string) => {
    const statusStyles: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
      approved: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
      rejected: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
      paid: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
      suspended: 'bg-highlight text-text-secondary',
    };

    return (
      <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium', statusStyles[status] || statusStyles.pending)}>
        {status}
      </span>
    );
  };

  // Loading state
  if (loading) {
    return (
      <ScreenLayout>
        <div className="max-w-7xl mx-auto px-4 py-8">
          <h1 className="text-3xl font-bold text-text-primary mb-2">
            {t('settings.partnerDashboard', 'Partner Dashboard')}
          </h1>
          <div className="flex items-center gap-3 mt-8">
            <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
            <span className="text-text-secondary">Loading partner data...</span>
          </div>
        </div>
      </ScreenLayout>
    );
  }

  // Error state
  if (error) {
    return (
      <ScreenLayout>
        <div className="max-w-7xl mx-auto px-4 py-8">
          <h1 className="text-3xl font-bold text-text-primary mb-8">
            {t('settings.partnerDashboard', 'Partner Dashboard')}
          </h1>

          <div className="rounded-lg border border-red-200 dark:border-red-700/50 bg-red-50 dark:bg-red-900/20 p-6 text-center">
            <p className="text-red-600 dark:text-red-300 font-semibold mb-4">
              {t('settings.partnerError', 'Failed to load partner data')}
            </p>
            <p className="text-red-500 dark:text-red-400 text-sm">{error}</p>
          </div>
        </div>
      </ScreenLayout>
    );
  }

  // Not a partner
  if (!data?.partner) {
    return (
      <ScreenLayout>
        <div className="max-w-7xl mx-auto px-4 py-8">
          <h1 className="text-3xl font-bold text-text-primary mb-8">
            {t('settings.partnerDashboard', 'Partner Dashboard')}
          </h1>

          <div className="rounded-lg border border-border bg-highlight/50 p-8 text-center">
            <Users className="w-16 h-16 text-text-muted mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-text-primary mb-2">
              {t('settings.notAPartner', 'Not a Partner')}
            </h2>
            <p className="text-text-secondary max-w-md mx-auto">
              {t(
                'settings.notAPartnerDesc',
                "You don't have a partner account yet. If you're interested in becoming a referral partner, please contact our team."
              )}
            </p>
          </div>
        </div>
      </ScreenLayout>
    );
  }

  const { partner, statistics, coupons, commissions } = data;

  return (
    <ScreenLayout>
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-text-primary">
              {t('settings.partnerDashboard', 'Partner Dashboard')}
            </h1>
            {getStatusBadge(partner.status)}
          </div>
          <p className="text-text-secondary">
            {t('settings.partnerDashboardDesc', 'Track your referrals and earnings')}
          </p>
        </div>

        {/* Pending approval notice */}
        {partner.status === 'pending' && (
          <div className="mb-6 p-4 rounded-lg bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700/50">
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
              <p className="text-yellow-800 dark:text-yellow-200">
                {t('settings.partnerPending', 'Your partner account is pending approval. You will be notified once approved.')}
              </p>
            </div>
          </div>
        )}

        {/* Stats Cards */}
        {statistics && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="bg-panel p-4 rounded-xl border border-border">
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-secondary mb-1">
                  {t('partner.totalReferrals', 'Total Referrals')}
                </p>
                <Users className="w-5 h-5 text-purple-500" />
              </div>
              <p className="text-2xl font-bold text-text-primary">{statistics.total_referrals}</p>
            </div>

            <div className="bg-panel p-4 rounded-xl border border-border">
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-secondary mb-1">
                  {t('partner.totalEarned', 'Total Earned')}
                </p>
                <TrendingUp className="w-5 h-5 text-green-500" />
              </div>
              <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                {formatCurrency(statistics.total_earned)}
              </p>
            </div>

            <div className="bg-panel p-4 rounded-xl border border-border">
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-secondary mb-1">
                  {t('partner.pendingBalance', 'Pending Balance')}
                </p>
                <Wallet className="w-5 h-5 text-yellow-500" />
              </div>
              <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">
                {formatCurrency(statistics.pending_balance)}
              </p>
            </div>

            <div className="bg-panel p-4 rounded-xl border border-border">
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-secondary mb-1">
                  {t('partner.activeCoupons', 'Active Coupons')}
                </p>
                <Tag className="w-5 h-5 text-blue-500" />
              </div>
              <p className="text-2xl font-bold text-text-primary">{statistics.active_coupons}</p>
            </div>
          </div>
        )}

        {/* Your Coupon Codes */}
        <div className="bg-panel rounded-xl border border-border mb-8">
          <div className="px-6 py-4 border-b border-border">
            <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Tag className="w-5 h-5 text-purple-500" />
              {t('partner.yourCoupons', 'Your Coupon Codes')}
            </h2>
          </div>
          <div className="p-6">
            {coupons.length === 0 ? (
              <p className="text-text-muted text-center py-4">
                {t('partner.noCoupons', 'No coupon codes assigned yet.')}
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {coupons.map((coupon) => (
                  <div
                    key={coupon.id}
                    className={cn(
                      'p-4 rounded-lg border',
                      coupon.is_active
                        ? 'border-purple-200 dark:border-purple-700/50 bg-purple-50 dark:bg-purple-900/20'
                        : 'border-border bg-highlight/50 opacity-60'
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <code className="text-lg font-bold text-purple-600 dark:text-purple-400">{coupon.code}</code>
                      <button
                        onClick={() => handleCopyCode(coupon.code)}
                        className="p-1.5 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-800/50 transition-colors"
                        title="Copy code"
                      >
                        {copiedCode === coupon.code ? (
                          <Check className="w-4 h-4 text-green-500" />
                        ) : (
                          <Copy className="w-4 h-4 text-text-muted" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-text-secondary">
                      <span>{coupon.discount_percent}% discount</span>
                      {coupon.commission_percent && <span>{coupon.commission_percent}% commission</span>}
                      {!coupon.is_active && <span className="text-red-500">Inactive</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Commissions */}
        <div className="bg-panel rounded-xl border border-border">
          <div className="px-6 py-4 border-b border-border">
            <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-green-500" />
              {t('partner.recentCommissions', 'Recent Commissions')}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-surface/50">
                <tr>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-text-secondary">Date</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-text-secondary">Status</th>
                  <th className="px-4 py-3 text-right text-sm font-semibold text-text-secondary">
                    Purchase
                  </th>
                  <th className="px-4 py-3 text-right text-sm font-semibold text-text-secondary">
                    Commission
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {commissions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-text-muted">
                      {t('partner.noCommissions', 'No commissions yet.')}
                    </td>
                  </tr>
                ) : (
                  commissions.slice(0, 10).map((commission) => (
                    <tr key={commission.id} className="hover:bg-highlight-hover/50">
                      <td className="px-4 py-3 text-sm text-text-secondary">
                        {formatDate(commission.created_at)}
                      </td>
                      <td className="px-4 py-3">{getStatusBadge(commission.status)}</td>
                      <td className="px-4 py-3 text-sm text-right text-text-secondary">
                        {formatCurrency(commission.purchase_amount_cents / 100)}
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-semibold text-green-600 dark:text-green-400">
                        {formatCurrency(commission.commission_amount_cents / 100)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}

export default function PartnerDashboardPage() {
  return (
    <BetaGuard>
      <OfflineGate>
        <PartnerDashboardContent />
      </OfflineGate>
    </BetaGuard>
  );
}
