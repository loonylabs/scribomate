'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  Users,
  DollarSign,
  CreditCard,
  ChevronRight,
  Loader2,
  TrendingUp,
  Clock,
  CheckCircle,
  Tag,
  ShieldCheck,
  Music,
  LayoutGrid,
  Undo2,
  Gavel,
  MailWarning,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { cn } from '@/lib/utils';
import type {
  ReferralPartner,
  Commission,
  PARTNER_STATUS,
  COMMISSION_STATUS,
} from '@/shared/types/referral.types';

interface AdminCardProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  onPress: () => void;
  badge?: string | number | null;
  badgeColor?: 'purple' | 'green' | 'blue' | 'cyan' | 'red' | 'yellow';
  manageLabel: string;
}

const AdminCard: React.FC<AdminCardProps> = ({
  title,
  description,
  icon,
  onPress,
  badge,
  badgeColor = 'purple',
  manageLabel,
}) => {
  const badgeColorClasses = {
    purple: 'bg-purple-500/20 text-purple-300 border border-purple-500/30',
    green: 'bg-green-500/20 text-green-300 border border-green-500/30',
    blue: 'bg-blue-500/20 text-blue-300 border border-blue-500/30',
    cyan: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30',
    red: 'bg-red-500/20 text-red-300 border border-red-500/30',
    yellow: 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30',
  };

  return (
    <button
      onClick={onPress}
      className="group bg-white/5 backdrop-blur-sm p-4 rounded-xl border border-border hover:border-purple-500/50 transition-all duration-300 hover:shadow-lg hover:shadow-purple-500/20 text-left h-full"
    >
      <div className="flex items-start justify-between mb-2">
        <div className="p-2 rounded-lg bg-gradient-to-br from-purple-600 to-cyan-600 text-white group-hover:shadow-lg group-hover:shadow-purple-500/30 transition-all duration-300 transform group-hover:scale-110">
          {icon}
        </div>
        {badge !== null && badge !== undefined && (
          <span
            className={cn(
              'text-xs font-bold px-2 py-0.5 rounded-full',
              badgeColorClasses[badgeColor]
            )}
          >
            {badge}
          </span>
        )}
      </div>
      <h3 className="text-sm font-bold text-text-primary mb-1 group-hover:text-transparent dark:group-hover:text-transparent group-hover:bg-gradient-to-r group-hover:from-purple-600 dark:group-hover:from-purple-400 group-hover:to-cyan-600 dark:group-hover:to-cyan-400 group-hover:bg-clip-text transition-all duration-300">
        {title}
      </h3>
      <p className="text-text-secondary text-xs leading-snug">{description}</p>
      <div className="mt-3 flex items-center text-purple-600 dark:text-purple-400 font-semibold text-xs group-hover:translate-x-1 transition-transform duration-300">
        {manageLabel}
        <ChevronRight className="w-3.5 h-3.5 ml-1" />
      </div>
    </button>
  );
};

interface StatCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  color?: 'purple' | 'green' | 'blue' | 'cyan' | 'yellow';
}

const StatCard: React.FC<StatCardProps> = ({ label, value, icon, color = 'purple' }) => {
  const colorClasses = {
    purple: 'from-purple-600 to-purple-400',
    green: 'from-green-600 to-green-400',
    blue: 'from-blue-600 to-blue-400',
    cyan: 'from-cyan-600 to-cyan-400',
    yellow: 'from-yellow-600 to-yellow-400',
  };

  return (
    <div className="bg-panel rounded-xl p-4 border border-border">
      <div className="flex items-center justify-between mb-2">
        <span className="text-text-muted text-sm">{label}</span>
        <div
          className={cn(
            'p-1.5 rounded-lg bg-gradient-to-br text-white',
            colorClasses[color]
          )}
        >
          {icon}
        </div>
      </div>
      <div className="text-2xl font-bold text-text-primary">{value}</div>
    </div>
  );
};

interface BetaUser {
  id: string;
  account_status: string;
}

interface BetaUsersResponse {
  data: BetaUser[];
  pagination: { total: number };
}

interface RefundRequestSummary {
  status: string;
  reason: string;
  received_at: string;
}

interface AdminStats {
  totalPartners: number;
  pendingPartners: number;
  approvedPartners: number;
  pendingCommissions: number;
  approvedCommissions: number;
  totalPendingPayout: number;
  pendingBetaUsers: number;
  openRefunds: number;
  /** Withdrawals past their statutory fourteen days — a breach, not a backlog. */
  overdueRefunds: number;
  /** Order confirmations that never reached the customer (§ 312f BGB). */
  undeliveredConfirmations: number;
}

function AdminPageContent() {
  const router = useRouter();
  const { t } = useTranslation();
  const toast = useToast();

  const [stats, setStats] = useState<AdminStats>({
    totalPartners: 0,
    pendingPartners: 0,
    approvedPartners: 0,
    pendingCommissions: 0,
    approvedCommissions: 0,
    totalPendingPayout: 0,
    pendingBetaUsers: 0,
    openRefunds: 0,
    overdueRefunds: 0,
    undeliveredConfirmations: 0,
  });
  const [isLoading, setIsLoading] = useState(true);

  const loadStats = useCallback(async () => {
    try {
      setIsLoading(true);

      // Fetch partners
      const partnersResponse = await apiClient.get<{ partners: ReferralPartner[] }>(
        '/api/referrals/partners'
      );
      const partners = partnersResponse.partners || [];

      // Fetch commissions
      const commissionsResponse = await apiClient.get<{ commissions: Commission[] }>(
        '/api/referrals/commissions'
      );
      const commissions = commissionsResponse.commissions || [];

      // Refunds owed. Counted here because an overdue withdrawal is a legal
      // breach, and nobody opens a screen they have no reason to suspect.
      let openRefunds = 0;
      let overdueRefunds = 0;
      try {
        const refundResponse = await apiClient.get<{ requests: RefundRequestSummary[] }>(
          '/api/admin/refund-requests'
        );
        const open = (refundResponse.requests || []).filter(
          (r) => r.status === 'pending' || r.status === 'processing'
        );
        openRefunds = open.length;
        overdueRefunds = open.filter(
          (r) =>
            r.reason === 'withdrawal' &&
            Date.now() - new Date(r.received_at).getTime() > 14 * 86_400_000
        ).length;
      } catch {
        // Endpoint may be absent on an older deployment — the rest still loads.
      }

      // Undelivered order confirmations. Same reasoning as the refunds above:
      // an unsent confirmation is an unmet obligation under § 312f BGB, and it
      // announces itself nowhere else.
      let undeliveredConfirmations = 0;
      try {
        const mailResponse = await apiClient.get<{ failures: unknown[] }>(
          '/api/admin/email/order-confirmations'
        );
        undeliveredConfirmations = (mailResponse.failures || []).length;
      } catch {
        // Endpoint may be absent on an older deployment — the rest still loads.
      }

      // Fetch pending beta users count
      let pendingBetaUsers = 0;
      try {
        const betaResponse = await apiClient.get<BetaUsersResponse>(
          '/api/admin/beta-users?status=pending&limit=1'
        );
        pendingBetaUsers = betaResponse.pagination?.total || 0;
      } catch {
        // Silently fail - beta users endpoint might not exist yet
      }

      // Calculate stats
      const pendingPartners = partners.filter((p) => p.status === 'pending').length;
      const approvedPartners = partners.filter((p) => p.status === 'approved').length;
      const pendingCommissions = commissions.filter((c) => c.status === 'pending').length;
      const approvedCommissions = commissions.filter((c) => c.status === 'approved').length;
      const totalPendingPayout = commissions
        .filter((c) => c.status === 'approved')
        .reduce((sum, c) => sum + c.commission_amount_cents, 0);

      setStats({
        totalPartners: partners.length,
        pendingPartners,
        approvedPartners,
        pendingCommissions,
        approvedCommissions,
        totalPendingPayout,
        pendingBetaUsers,
        openRefunds,
        overdueRefunds,
        undeliveredConfirmations,
      });
    } catch (error) {
      logger.error('Failed to load admin stats', { context: 'Admin', error: String(error) });
      toast.error(t('admin.loadError', 'Failed to load admin data'));
    } finally {
      setIsLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(cents / 100);
  };

  const adminCards = [
    {
      title: t('admin.betaUsers.title', 'Beta Users'),
      description: t('admin.betaUsers.desc', 'Manage beta access for registered users'),
      icon: <ShieldCheck className="w-5 h-5" />,
      route: '/admin/beta-users',
      badge: stats.pendingBetaUsers > 0 ? stats.pendingBetaUsers : null,
      badgeColor: 'yellow' as const,
    },
{
      title: t('admin.cms.title', 'Content Management'),
      description: t('admin.cms.desc', 'Manage channels and public book assignments'),
      icon: <LayoutGrid className="w-5 h-5" />,
      route: '/admin/cms',
      badge: null,
      badgeColor: 'purple' as const,
    },
    {
      title: t('admin.coupons.title', 'Coupons'),
      description: t('admin.coupons.desc', 'Manage discount codes and referral rewards'),
      icon: <Tag className="w-5 h-5" />,
      route: '/admin/coupons',
      badge: null,
      badgeColor: 'purple' as const,
    },
    {
      title: t('admin.audioAssets.title', 'Audio Assets'),
      description: t('admin.audioAssets.desc', 'Generate and manage SFX & music for the timeline'),
      icon: <Music className="w-5 h-5" />,
      route: '/admin/audio-assets',
      badge: null,
      badgeColor: 'cyan' as const,
    },
    {
      title: t('admin.partners.title', 'Partners'),
      description: t('admin.partners.desc', 'Manage referral partners and approvals'),
      icon: <Users className="w-5 h-5" />,
      route: '/admin/partners',
      badge: stats.pendingPartners > 0 ? stats.pendingPartners : null,
      badgeColor: 'yellow' as const,
    },
    {
      title: t('admin.commissions.title', 'Commissions'),
      description: t('admin.commissions.desc', 'Review and approve partner commissions'),
      icon: <DollarSign className="w-5 h-5" />,
      route: '/admin/commissions',
      badge: stats.pendingCommissions > 0 ? stats.pendingCommissions : null,
      badgeColor: 'cyan' as const,
    },
    {
      title: t('admin.payouts.title', 'Payouts'),
      description: t('admin.payouts.desc', 'Process partner payout requests'),
      icon: <CreditCard className="w-5 h-5" />,
      route: '/admin/payouts',
      badge:
        stats.approvedCommissions > 0
          ? formatCurrency(stats.totalPendingPayout)
          : null,
      badgeColor: 'green' as const,
    },
    {
      title: t('admin.refunds.title', 'Erstattungen'),
      description: t(
        'admin.refunds.desc',
        'Widerrufe und Restguthaben — Auszahlung vorbereiten und quittieren'
      ),
      icon: <Undo2 className="w-5 h-5" />,
      route: '/admin/refunds',
      // Red the moment a withdrawal is past its fourteen days: that is a
      // missed deadline, not a queue.
      badge: stats.openRefunds > 0 ? stats.openRefunds : null,
      badgeColor: (stats.overdueRefunds > 0 ? 'red' : 'yellow') as 'red' | 'yellow',
    },
    {
      title: t('admin.orderEmails.title', 'Bestellbestätigungen'),
      description: t(
        'admin.orderEmails.desc',
        'Nicht zugestellte Bestätigungen — erneut senden'
      ),
      icon: <MailWarning className="w-5 h-5" />,
      route: '/admin/order-emails',
      // Always red when non-zero: an undelivered confirmation is an unmet
      // legal obligation, not a queue that can wait for a quiet afternoon.
      badge: stats.undeliveredConfirmations > 0 ? stats.undeliveredConfirmations : null,
      badgeColor: 'red' as const,
    },
    {
      title: t('admin.termsNotice.title', 'AGB-Mitteilung'),
      description: t(
        'admin.termsNotice.desc',
        'Frist starten, erinnern, Verträge ohne Zustimmung beenden'
      ),
      icon: <Gavel className="w-5 h-5" />,
      route: '/admin/terms-notice',
      badge: null,
      badgeColor: 'purple' as const,
    },
  ];

  if (isLoading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">
            {t('common.loading', 'Loading...')}
          </p>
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
            {t('admin.title', 'Admin Dashboard')}
          </h1>
          <p className="text-text-secondary">
            {t('admin.subtitle', 'Manage referral partners and commissions')}
          </p>
        </div>

        {/* Stats Overview */}
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-text-primary mb-4">
            {t('admin.overview', 'Overview')}
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <StatCard
              label={t('admin.stats.pendingBetaUsers', 'Pending Beta')}
              value={stats.pendingBetaUsers}
              icon={<ShieldCheck className="w-4 h-4" />}
              color="yellow"
            />
            <StatCard
              label={t('admin.stats.totalPartners', 'Total Partners')}
              value={stats.totalPartners}
              icon={<Users className="w-4 h-4" />}
              color="purple"
            />
            <StatCard
              label={t('admin.stats.pendingApproval', 'Pending Approval')}
              value={stats.pendingPartners}
              icon={<Clock className="w-4 h-4" />}
              color="yellow"
            />
            <StatCard
              label={t('admin.stats.pendingCommissions', 'Pending Commissions')}
              value={stats.pendingCommissions}
              icon={<TrendingUp className="w-4 h-4" />}
              color="cyan"
            />
            <StatCard
              label={t('admin.stats.readyForPayout', 'Ready for Payout')}
              value={formatCurrency(stats.totalPendingPayout)}
              icon={<CheckCircle className="w-4 h-4" />}
              color="green"
            />
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-gradient-to-r from-transparent via-purple-500/30 to-transparent mb-8" />

        {/* Management Section */}
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-text-primary mb-4">
            {t('admin.management', 'Management')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {adminCards.map((card) => (
              <AdminCard
                key={card.route}
                title={card.title}
                description={card.description}
                icon={card.icon}
                badge={card.badge}
                badgeColor={card.badgeColor}
                onPress={() => router.push(card.route)}
                manageLabel={t('admin.manage', 'Manage')}
              />
            ))}
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}

export default function AdminPage() {
  return (
    <AdminGuard>
      <AdminPageContent />
    </AdminGuard>
  );
}
