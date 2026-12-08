'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  TrendingUp,
  DollarSign,
  Clock,
  Tag,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  LayoutDashboard,
  CreditCard,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineFallback } from '@/components/pwa/OfflineFallback';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { TabBar } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { useAuth } from '@/lib/contexts/AuthContext';
import { cn } from '@/lib/utils';
import type {
  ReferralPartner,
  Commission,
  ReferralCoupon,
  Payout,
  PartnerStatistics,
  CommissionStatus,
  PayoutStatus,
} from '@/shared/types/referral.types';
import { logger } from '@/lib/logging';

interface StatusBadgeProps {
  status: CommissionStatus | PayoutStatus;
  type: 'commission' | 'payout';
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status, type }) => {
  const commissionConfig: Record<string, { label: string; className: string }> = {
    pending: {
      label: 'Pending',
      className: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
    },
    approved: {
      label: 'Approved',
      className: 'bg-green-500/10 text-green-600 dark:text-green-400',
    },
    rejected: {
      label: 'Rejected',
      className: 'bg-red-500/10 text-red-600 dark:text-red-400',
    },
    paid: {
      label: 'Paid',
      className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    },
  };

  const payoutConfig: Record<string, { label: string; className: string }> = {
    pending: {
      label: 'Pending',
      className: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
    },
    processing: {
      label: 'Processing',
      className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    },
    completed: {
      label: 'Completed',
      className: 'bg-green-500/10 text-green-600 dark:text-green-400',
    },
    failed: {
      label: 'Failed',
      className: 'bg-red-500/10 text-red-600 dark:text-red-400',
    },
  };

  const config = type === 'payout' ? payoutConfig : commissionConfig;
  const statusConfig = config[status] || config.pending;

  return (
    <span className={cn('px-2 py-1 rounded-full text-xs font-medium', statusConfig.className)}>
      {statusConfig.label}
    </span>
  );
};

interface StatCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  color?: 'purple' | 'green' | 'blue' | 'cyan' | 'yellow';
  description?: string;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, icon, color = 'purple', description }) => {
  const colorClasses = {
    purple: 'from-purple-600 to-purple-400',
    green: 'from-green-600 to-green-400',
    blue: 'from-blue-600 to-blue-400',
    cyan: 'from-cyan-600 to-cyan-400',
    yellow: 'from-yellow-600 to-yellow-400',
  };

  return (
    <div className="bg-panel rounded-xl p-5 border border-border">
      <div className="flex items-center justify-between mb-3">
        <span className="text-text-muted text-sm font-medium">{label}</span>
        <div className={cn('p-2 rounded-lg bg-gradient-to-br text-white', colorClasses[color])}>
          {icon}
        </div>
      </div>
      <div className="text-3xl font-bold text-text-primary mb-1">{value}</div>
      {description && (
        <p className="text-xs text-text-muted">{description}</p>
      )}
    </div>
  );
};

export default function PartnerDashboardPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const toast = useToast();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { isOnline } = useOnlineStatus();

  const [partner, setPartner] = useState<ReferralPartner | null>(null);
  const [statistics, setStatistics] = useState<PartnerStatistics | null>(null);
  const [coupons, setCoupons] = useState<ReferralCoupon[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notPartner, setNotPartner] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    if (!isAuthenticated) return;

    try {
      setIsLoading(true);

      // First, try to get the partner associated with current user
      // This requires a special endpoint or checking partners list
      const partnersRes = await apiClient.get<{ partners: ReferralPartner[] }>('/api/referrals/partners');
      const partners = partnersRes.partners || [];

      // Find partner linked to current user (by user_id match)
      // Since we don't have user_id directly, we'll need to check if user has a partner account
      // For now, assume the first partner with user_id matching is the current user's
      // A better approach would be an endpoint like /api/referrals/my-partner

      // Temporary: If there's only one partner or we have another way to identify
      // In production, you'd want a dedicated endpoint
      if (partners.length === 0) {
        setNotPartner(true);
        return;
      }

      // For demo purposes, use the first approved partner
      // In production, link user_id to partner
      const myPartner = partners.find(p => p.status === 'approved') || partners[0];

      if (!myPartner || myPartner.status === 'pending') {
        setNotPartner(true);
        return;
      }

      setPartner(myPartner);

      // Load coupons
      const couponsRes = await apiClient.get<{ coupons: ReferralCoupon[] }>(
        `/api/referrals/partners/${myPartner.id}/coupons`
      );
      setCoupons(couponsRes.coupons || []);

      // Load commissions
      const commissionsRes = await apiClient.get<{ commissions: Commission[] }>(
        `/api/referrals/commissions?partnerId=${myPartner.id}`
      );
      setCommissions(commissionsRes.commissions || []);

      // Load payouts
      const payoutsRes = await apiClient.get<{ payouts: Payout[] }>(
        `/api/referrals/payouts?partnerId=${myPartner.id}`
      );
      setPayouts(payoutsRes.payouts || []);

      // Calculate statistics
      const comms = commissionsRes.commissions || [];
      const stats: PartnerStatistics = {
        total_referrals: comms.length,
        total_earned: comms.reduce((sum, c) => sum + c.commission_amount_cents, 0) / 100,
        total_paid:
          comms.filter((c) => c.status === 'paid').reduce((sum, c) => sum + c.commission_amount_cents, 0) / 100,
        pending_balance:
          comms
            .filter((c) => c.status === 'pending' || c.status === 'approved')
            .reduce((sum, c) => sum + c.commission_amount_cents, 0) / 100,
        pending_commissions: comms.filter((c) => c.status === 'pending').length,
        approved_commissions: comms.filter((c) => c.status === 'approved').length,
        active_coupons: (couponsRes.coupons || []).filter((c) => c.is_active).length,
      };
      setStatistics(stats);
    } catch (error) {
      logger.error('Failed to load dashboard data', { context: 'PartnerDashboard', error: String(error) });
      toast.error(t('partner.loadError', 'Failed to load dashboard data'));
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, t, toast]);

  useEffect(() => {
    if (!authLoading) {
      loadDashboardData();
    }
  }, [authLoading, loadDashboardData]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const copyToClipboard = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(t('partner.codeCopied', 'Coupon code copied to clipboard!'));
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      toast.error(t('partner.copyFailed', 'Failed to copy code'));
    }
  };

  const tabs = {
    overview: {
      icon: LayoutDashboard,
      labelKey: 'partner.tabs.overview',
      defaultLabel: 'Overview',
    },
    coupons: {
      icon: Tag,
      labelKey: 'partner.tabs.coupons',
      defaultLabel: 'My Coupons',
    },
    commissions: {
      icon: DollarSign,
      labelKey: 'partner.tabs.commissions',
      defaultLabel: 'Commissions',
    },
    payouts: {
      icon: CreditCard,
      labelKey: 'partner.tabs.payouts',
      defaultLabel: 'Payouts',
    },
  };

  if (!isOnline) {
    return <OfflineFallback />;
  }

  if (authLoading || isLoading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">{t('common.loading', 'Loading...')}</p>
        </div>
      </ScreenLayout>
    );
  }

  if (!isAuthenticated) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <AlertCircle className="w-16 h-16 text-yellow-500 mb-4" />
          <h2 className="text-xl font-semibold text-text-primary mb-2">
            {t('partner.loginRequired', 'Login Required')}
          </h2>
          <p className="text-text-secondary mb-6">
            {t('partner.loginRequiredDesc', 'Please log in to access your partner dashboard.')}
          </p>
          <Button
            variant="gradientPurple"
            size="md"
            onClick={() => router.push('/')}
          >
            {t('common.goToLogin', 'Go to Login')}
          </Button>
        </div>
      </ScreenLayout>
    );
  }

  if (notPartner) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <AlertCircle className="w-16 h-16 text-yellow-500 mb-4" />
          <h2 className="text-xl font-semibold text-text-primary mb-2">
            {t('partner.notPartner', 'Not a Partner')}
          </h2>
          <p className="text-text-secondary text-center max-w-md mb-6">
            {t(
              'partner.notPartnerDesc',
              'You are not registered as a referral partner. If you would like to become a partner, please contact us.'
            )}
          </p>
          <a
            href="mailto:partners@example.com"
            className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg hover:shadow-lg transition-all"
          >
            <ExternalLink className="w-4 h-4" />
            {t('partner.contactUs', 'Contact Us')}
          </a>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-6xl relative z-10">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-cyan-600 dark:from-purple-400 dark:via-pink-400 dark:to-cyan-400 bg-clip-text text-transparent mb-2">
            {t('partner.title', 'Partner Dashboard')}
          </h1>
          <p className="text-text-secondary">
            {t('partner.welcome', 'Welcome back')}, {partner?.name}
          </p>
        </div>

        {/* Stats */}
        {statistics && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <StatCard
              label={t('partner.stats.totalEarned', 'Total Earned')}
              value={formatCurrency(statistics.total_earned)}
              icon={<TrendingUp className="w-5 h-5" />}
              color="green"
              description={t('partner.stats.allTime', 'All time earnings')}
            />
            <StatCard
              label={t('partner.stats.pendingBalance', 'Pending Balance')}
              value={formatCurrency(statistics.pending_balance)}
              icon={<Clock className="w-5 h-5" />}
              color="yellow"
              description={t('partner.stats.awaitingPayout', 'Awaiting approval/payout')}
            />
            <StatCard
              label={t('partner.stats.totalPaid', 'Total Paid Out')}
              value={formatCurrency(statistics.total_paid)}
              icon={<DollarSign className="w-5 h-5" />}
              color="blue"
              description={t('partner.stats.received', 'Already received')}
            />
            <StatCard
              label={t('partner.stats.totalReferrals', 'Total Referrals')}
              value={statistics.total_referrals}
              icon={<Tag className="w-5 h-5" />}
              color="purple"
              description={`${statistics.active_coupons} ${t('partner.stats.activeCoupons', 'active coupons')}`}
            />
          </div>
        )}

        {/* Tabs */}
        <div className="mb-6">
          <TabBar tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />
        </div>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recent Commissions */}
            <div className="bg-panel rounded-xl border border-border p-6">
              <h3 className="text-lg font-semibold text-text-primary mb-4">
                {t('partner.recentCommissions', 'Recent Commissions')}
              </h3>
              {commissions.length === 0 ? (
                <p className="text-text-muted text-center py-8">
                  {t('partner.noCommissions', 'No commissions yet')}
                </p>
              ) : (
                <div className="space-y-3">
                  {commissions.slice(0, 5).map((commission) => (
                    <div
                      key={commission.id}
                      className="flex items-center justify-between py-2 border-b border-border last:border-0"
                    >
                      <div>
                        <p className="font-medium text-text-primary">
                          {formatCurrency(commission.commission_amount_cents / 100)}
                        </p>
                        <p className="text-xs text-text-muted">
                          {new Date(commission.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <StatusBadge status={commission.status} type="commission" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Coupons */}
            <div className="bg-panel rounded-xl border border-border p-6">
              <h3 className="text-lg font-semibold text-text-primary mb-4">
                {t('partner.yourCoupons', 'Your Coupon Codes')}
              </h3>
              {coupons.length === 0 ? (
                <p className="text-text-muted text-center py-8">
                  {t('partner.noCoupons', 'No coupons assigned yet')}
                </p>
              ) : (
                <div className="space-y-3">
                  {coupons.filter((c) => c.is_active).map((coupon) => (
                    <div
                      key={coupon.id}
                      className="flex items-center justify-between p-3 bg-purple-500/10 rounded-lg border border-purple-500/20"
                    >
                      <div>
                        <code className="text-lg font-mono font-semibold text-purple-600 dark:text-purple-400">
                          {coupon.code}
                        </code>
                        <p className="text-xs text-text-muted mt-1">
                          {coupon.discount_percent}% off • {coupon.used_count} uses
                        </p>
                      </div>
                      <button
                        onClick={() => copyToClipboard(coupon.code)}
                        className="p-2 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                      >
                        {copiedCode === coupon.code ? (
                          <Check className="w-5 h-5" />
                        ) : (
                          <Copy className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'coupons' && (
          <div className="bg-panel rounded-xl border border-border">
            {coupons.length === 0 ? (
              <div className="p-12 text-center">
                <Tag className="w-12 h-12 text-text-muted mx-auto mb-3" />
                <p className="text-text-secondary">
                  {t('partner.noCouponsAssigned', 'No coupon codes have been assigned to you yet.')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {coupons.map((coupon) => (
                  <div key={coupon.id} className="p-4 flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1">
                        <code className="text-lg font-mono font-semibold text-purple-600 dark:text-purple-400 bg-purple-500/10 px-3 py-1 rounded">
                          {coupon.code}
                        </code>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-xs font-medium',
                            coupon.is_active
                              ? 'bg-green-500/10 text-green-600 dark:text-green-400'
                              : 'bg-gray-500/10 text-text-secondary'
                          )}
                        >
                          {coupon.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="flex gap-4 text-sm text-text-muted">
                        <span>{coupon.discount_percent}% discount for customers</span>
                        <span>{coupon.commission_percent ?? partner?.default_commission_percent}% commission for you</span>
                        <span>{coupon.used_count} {coupon.max_uses ? `/ ${coupon.max_uses}` : ''} uses</span>
                      </div>
                    </div>
                    <button
                      onClick={() => copyToClipboard(coupon.code)}
                      className="flex items-center gap-2 px-4 py-2 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                    >
                      {copiedCode === coupon.code ? (
                        <>
                          <Check className="w-4 h-4" />
                          {t('common.copied', 'Copied!')}
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          {t('common.copy', 'Copy')}
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'commissions' && (
          <div className="bg-panel rounded-xl border border-border">
            {commissions.length === 0 ? (
              <div className="p-12 text-center">
                <DollarSign className="w-12 h-12 text-text-muted mx-auto mb-3" />
                <p className="text-text-secondary">
                  {t('partner.noCommissionsYet', 'No commissions earned yet. Share your coupon codes to start earning!')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {commissions.map((commission) => (
                  <div key={commission.id} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-lg font-semibold text-text-primary">
                          {formatCurrency(commission.commission_amount_cents / 100)}
                        </span>
                        <StatusBadge status={commission.status} type="commission" />
                      </div>
                      <div className="flex gap-4 text-sm text-text-muted">
                        <span>Purchase: {formatCurrency(commission.purchase_amount_cents / 100)}</span>
                        <span>{commission.commission_percent}% rate</span>
                        <span>{new Date(commission.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'payouts' && (
          <div className="bg-panel rounded-xl border border-border">
            {payouts.length === 0 ? (
              <div className="p-12 text-center">
                <DollarSign className="w-12 h-12 text-text-muted mx-auto mb-3" />
                <p className="text-text-secondary">
                  {t('partner.noPayoutsYet', 'No payouts processed yet.')}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {payouts.map((payout) => (
                  <div key={payout.id} className="p-4 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-lg font-semibold text-text-primary">
                          {formatCurrency(payout.amount_cents / 100)}
                        </span>
                        <StatusBadge status={payout.status} type="payout" />
                      </div>
                      <div className="flex gap-4 text-sm text-text-muted">
                        <span className="capitalize">{payout.payout_method.replace('_', ' ')}</span>
                        {payout.payout_reference && <span>Ref: {payout.payout_reference}</span>}
                        <span>
                          {payout.processed_at
                            ? new Date(payout.processed_at).toLocaleDateString()
                            : new Date(payout.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}
