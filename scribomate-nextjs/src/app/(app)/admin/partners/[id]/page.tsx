'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  Mail,
  Calendar,
  DollarSign,
  CreditCard,
  Tag,
  Plus,
  CheckCircle,
  XCircle,
  Clock,
  TrendingUp,
  Wallet,
  Edit2,
  Save,
  X,
  LayoutDashboard,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { TabBar, AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { cn } from '@/lib/utils';
import type {
  ReferralPartner,
  Commission,
  ReferralCoupon,
  PartnerStatistics,
  PartnerStatus,
  CommissionStatus,
  CreateReferralCouponRequest,
  ProcessPayoutRequest,
} from '@/shared/types/referral.types';
import { logger } from '@/lib/logging';

interface StatusBadgeProps {
  status: PartnerStatus | CommissionStatus;
  type?: 'partner' | 'commission';
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status, type = 'partner' }) => {
  const partnerConfig: Record<string, { label: string; className: string }> = {
    pending: {
      label: 'Pending',
      className: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
    },
    approved: {
      label: 'Approved',
      className: 'bg-green-500/10 text-green-600 dark:text-green-400',
    },
    suspended: {
      label: 'Suspended',
      className: 'bg-red-500/10 text-red-600 dark:text-red-400',
    },
    terminated: {
      label: 'Terminated',
      className: 'bg-gray-500/10 text-text-secondary',
    },
  };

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

  const config = type === 'commission' ? commissionConfig : partnerConfig;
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
        <div className={cn('p-1.5 rounded-lg bg-gradient-to-br text-white', colorClasses[color])}>
          {icon}
        </div>
      </div>
      <div className="text-2xl font-bold text-text-primary">{value}</div>
    </div>
  );
};

function PartnerDetailContent() {
  const router = useRouter();
  const params = useParams();
  const partnerId = params.id as string;
  const { t } = useTranslation();
  const toast = useToast();
  const { showConfirm } = useConfirmDialog();

  const [partner, setPartner] = useState<ReferralPartner | null>(null);
  const [statistics, setStatistics] = useState<PartnerStatistics | null>(null);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [coupons, setCoupons] = useState<ReferralCoupon[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState<Partial<ReferralPartner>>({});

  // Create coupon dialog state
  const [showCreateCoupon, setShowCreateCoupon] = useState(false);
  const [newCoupon, setNewCoupon] = useState({
    partnerId: partnerId,
    couponCode: '',
    discountPercent: 20,
    commissionPercent: 10,
  });
  const [isCreatingCoupon, setIsCreatingCoupon] = useState(false);

  // Payout dialog state
  const [showPayoutDialog, setShowPayoutDialog] = useState(false);
  const [payoutData, setPayoutData] = useState({
    partnerId: partnerId,
    payoutMethod: 'bank_transfer',
    payoutReference: '',
  });
  const [isProcessingPayout, setIsProcessingPayout] = useState(false);

  const loadPartnerData = useCallback(async () => {
    try {
      setIsLoading(true);

      // Load partner details
      const partnerRes = await apiClient.get<{ partner: ReferralPartner }>(
        `/api/referrals/partners/${partnerId}`
      );
      setPartner(partnerRes.partner);
      setEditData(partnerRes.partner);

      // Load coupons
      const couponsRes = await apiClient.get<{ coupons: ReferralCoupon[] }>(
        `/api/referrals/partners/${partnerId}/coupons`
      );
      setCoupons(couponsRes.coupons || []);

      // Load commissions
      const commissionsRes = await apiClient.get<{ commissions: Commission[] }>(
        `/api/referrals/commissions?partnerId=${partnerId}`
      );
      setCommissions(commissionsRes.commissions || []);

      // Calculate statistics locally
      const comms = commissionsRes.commissions || [];
      const stats: PartnerStatistics = {
        total_referrals: comms.length,
        total_earned: comms.reduce((sum, c) => sum + c.commission_amount_cents, 0) / 100,
        total_paid:
          comms.filter((c) => c.status === 'paid').reduce((sum, c) => sum + c.commission_amount_cents, 0) /
          100,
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
      logger.error('Failed to load partner data', { context: 'PartnerDetail', error: String(error) });
      toast.error(t('admin.partners.loadError', 'Failed to load partner data'));
    } finally {
      setIsLoading(false);
    }
  }, [partnerId, t, toast]);

  useEffect(() => {
    loadPartnerData();
  }, [loadPartnerData]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const handleSaveEdit = async () => {
    try {
      await apiClient.put(`/api/referrals/partners/${partnerId}`, {
        name: editData.name,
        email: editData.email,
        default_commission_percent: editData.default_commission_percent,
        notes: editData.notes,
      });
      toast.success(t('admin.partners.updateSuccess', 'Partner updated successfully'));
      setIsEditing(false);
      loadPartnerData();
    } catch (error) {
      logger.error('Update failed', { context: 'PartnerDetail', error: String(error) });
      toast.error(t('admin.partners.updateError', 'Failed to update partner'));
    }
  };

  const handleApproveCommission = async (commissionId: string) => {
    try {
      await apiClient.put(`/api/referrals/commissions/${commissionId}`, { action: 'approve' });
      toast.success(t('admin.commissions.approveSuccess', 'Commission approved'));
      loadPartnerData();
    } catch (error) {
      logger.error('Approve commission failed', { context: 'PartnerDetail', error: String(error) });
      toast.error(t('admin.commissions.approveError', 'Failed to approve commission'));
    }
  };

  const handleRejectCommission = async (commissionId: string) => {
    showConfirm(
      {
        title: t('admin.commissions.rejectTitle', 'Reject Commission'),
        message: t('admin.commissions.rejectMessage', 'Are you sure you want to reject this commission?'),
        destructive: true,
      },
      async (confirmed) => {
        if (confirmed) {
          try {
            await apiClient.put(`/api/referrals/commissions/${commissionId}`, { action: 'reject' });
            toast.success(t('admin.commissions.rejectSuccess', 'Commission rejected'));
            loadPartnerData();
          } catch (error) {
            logger.error('Reject commission failed', { context: 'PartnerDetail', error: String(error) });
            toast.error(t('admin.commissions.rejectError', 'Failed to reject commission'));
          }
        }
      }
    );
  };

  const handleCreateCoupon = async () => {
    if (!newCoupon.couponCode.trim()) {
      toast.error(t('admin.coupons.codeRequired', 'Coupon code is required'));
      return;
    }

    try {
      setIsCreatingCoupon(true);
      await apiClient.post(`/api/referrals/partners/${partnerId}/coupons`, newCoupon);
      toast.success(t('admin.coupons.createSuccess', 'Coupon created successfully'));
      setShowCreateCoupon(false);
      setNewCoupon({
        partnerId: partnerId,
        couponCode: '',
        discountPercent: 20,
        commissionPercent: 10,
      });
      loadPartnerData();
    } catch (error) {
      logger.error('Create coupon failed', { context: 'PartnerDetail', error: String(error) });
      toast.error(t('admin.coupons.createError', 'Failed to create coupon'));
    } finally {
      setIsCreatingCoupon(false);
    }
  };

  const handleProcessPayout = async () => {
    if (!payoutData.payoutReference.trim()) {
      toast.error(t('admin.payouts.referenceRequired', 'Payout reference is required'));
      return;
    }

    try {
      setIsProcessingPayout(true);
      const result = await apiClient.post<{ success: boolean; message: string }>(
        '/api/referrals/payouts',
        payoutData
      );
      if (result.success) {
        toast.success(t('admin.payouts.processSuccess', 'Payout processed successfully'));
        setShowPayoutDialog(false);
        setPayoutData({
          partnerId: partnerId,
          payoutMethod: 'bank_transfer',
          payoutReference: '',
        });
        loadPartnerData();
      } else {
        toast.error(result.message || t('admin.payouts.processError', 'Failed to process payout'));
      }
    } catch (error) {
      logger.error('Process payout failed', { context: 'PartnerDetail', error: String(error) });
      toast.error(t('admin.payouts.processError', 'Failed to process payout'));
    } finally {
      setIsProcessingPayout(false);
    }
  };

  const tabs = {
    overview: {
      icon: LayoutDashboard,
      labelKey: 'admin.partners.tabs.overview',
      defaultLabel: 'Overview',
    },
    coupons: {
      icon: Tag,
      labelKey: 'admin.partners.tabs.coupons',
      defaultLabel: 'Coupons',
    },
    commissions: {
      icon: DollarSign,
      labelKey: 'admin.partners.tabs.commissions',
      defaultLabel: 'Commissions',
    },
  };

  if (isLoading || !partner) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">{t('common.loading', 'Loading...')}</p>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-6xl relative z-10">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-text-primary">{partner.name}</h1>
              <StatusBadge status={partner.status} />
            </div>
            <div className="flex items-center gap-4 text-sm text-text-muted mt-1">
              <span className="flex items-center gap-1">
                <Mail className="w-4 h-4" />
                {partner.email}
              </span>
              <span className="flex items-center gap-1">
                <Calendar className="w-4 h-4" />
                Joined {new Date(partner.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
          {statistics && statistics.approved_commissions > 0 && (
            <Button
              variant="gradientGreen"
              size="md"
              onClick={() => setShowPayoutDialog(true)}
            >
              <Wallet className="w-5 h-5" />
              {t('admin.partners.processPayout', 'Process Payout')}
            </Button>
          )}
        </div>

        {/* Stats */}
        {statistics && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard
              label={t('admin.partners.stats.totalEarned', 'Total Earned')}
              value={formatCurrency(statistics.total_earned)}
              icon={<TrendingUp className="w-4 h-4" />}
              color="green"
            />
            <StatCard
              label={t('admin.partners.stats.pendingBalance', 'Pending Balance')}
              value={formatCurrency(statistics.pending_balance)}
              icon={<Clock className="w-4 h-4" />}
              color="yellow"
            />
            <StatCard
              label={t('admin.partners.stats.totalPaid', 'Total Paid')}
              value={formatCurrency(statistics.total_paid)}
              icon={<DollarSign className="w-4 h-4" />}
              color="blue"
            />
            <StatCard
              label={t('admin.partners.stats.activeCoupons', 'Active Coupons')}
              value={statistics.active_coupons}
              icon={<Tag className="w-4 h-4" />}
              color="purple"
            />
          </div>
        )}

        {/* Tabs */}
        <div className="mb-6">
          <TabBar
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />
        </div>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <div className="bg-panel rounded-xl border border-border p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('admin.partners.details', 'Partner Details')}
              </h2>
              {!isEditing ? (
                <button
                  onClick={() => setIsEditing(true)}
                  className="flex items-center gap-1 px-3 py-1 text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                >
                  <Edit2 className="w-4 h-4" />
                  {t('common.edit', 'Edit')}
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setIsEditing(false);
                      setEditData(partner);
                    }}
                    className="flex items-center gap-1 px-3 py-1 text-sm text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
                  >
                    <X className="w-4 h-4" />
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    onClick={handleSaveEdit}
                    className="flex items-center gap-1 px-3 py-1 text-sm text-green-600 dark:text-green-400 hover:bg-green-500/10 rounded-lg transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    {t('common.save', 'Save')}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-text-muted mb-1">
                  {t('admin.partners.name', 'Name')}
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={editData.name || ''}
                    onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  />
                ) : (
                  <p className="text-text-primary">{partner.name}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-text-muted mb-1">
                  {t('admin.partners.email', 'Email')}
                </label>
                {isEditing ? (
                  <input
                    type="email"
                    value={editData.email || ''}
                    onChange={(e) => setEditData({ ...editData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  />
                ) : (
                  <p className="text-text-primary">{partner.email}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-text-muted mb-1">
                  {t('admin.partners.commission', 'Default Commission')}
                </label>
                {isEditing ? (
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editData.default_commission_percent || 10}
                    onChange={(e) =>
                      setEditData({ ...editData, default_commission_percent: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  />
                ) : (
                  <p className="text-text-primary">{partner.default_commission_percent}%</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-text-muted mb-1">
                  {t('admin.partners.payoutMethod', 'Payout Method')}
                </label>
                <p className="text-text-primary capitalize">{partner.payout_method.replace('_', ' ')}</p>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-text-muted mb-1">
                  {t('admin.partners.notes', 'Notes')}
                </label>
                {isEditing ? (
                  <textarea
                    value={editData.notes || ''}
                    onChange={(e) => setEditData({ ...editData, notes: e.target.value })}
                    rows={3}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  />
                ) : (
                  <p className="text-text-primary">{partner.notes || 'No notes'}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'coupons' && (
          <div>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('admin.coupons.title', 'Referral Coupons')}
              </h2>
              <Button
                variant="gradientPurple"
                size="md"
                onClick={() => setShowCreateCoupon(true)}
              >
                <Plus className="w-5 h-5" />
                {t('admin.coupons.create', 'Create Coupon')}
              </Button>
            </div>

            {showCreateCoupon && (
              <div className="bg-panel p-6 rounded-xl border border-border mb-4">
                <h3 className="text-lg font-semibold text-text-primary mb-4">
                  {t('admin.coupons.createTitle', 'Create New Coupon')}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">
                      {t('admin.coupons.code', 'Coupon Code')} *
                    </label>
                    <input
                      type="text"
                      value={newCoupon.couponCode}
                      onChange={(e) => setNewCoupon({ ...newCoupon, couponCode: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary uppercase"
                      placeholder="e.g., PARTNER20"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">
                      {t('admin.coupons.discount', 'Discount %')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={newCoupon.discountPercent || 20}
                      onChange={(e) => setNewCoupon({ ...newCoupon, discountPercent: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">
                      {t('admin.coupons.commissionOverride', 'Commission % (optional)')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={newCoupon.commissionPercent || ''}
                      onChange={(e) =>
                        setNewCoupon({ ...newCoupon, commissionPercent: e.target.value ? Number(e.target.value) : 0 })
                      }
                      className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                      placeholder={`Default: ${partner.default_commission_percent}%`}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    onClick={() => setShowCreateCoupon(false)}
                    className="px-4 py-2 text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <Button
                    variant="gradientPurple"
                    size="md"
                    onClick={handleCreateCoupon}
                    disabled={isCreatingCoupon}
                    isLoading={isCreatingCoupon}
                  >
                    {isCreatingCoupon ? t('common.creating', 'Creating...') : t('common.create', 'Create')}
                  </Button>
                </div>
              </div>
            )}

            {coupons.length === 0 ? (
              <div className="bg-panel rounded-xl border border-border p-8 text-center">
                <Tag className="w-12 h-12 text-text-muted mx-auto mb-3" />
                <p className="text-text-secondary">
                  {t('admin.coupons.noCoupons', 'No coupons created yet')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {coupons.map((coupon) => (
                  <div
                    key={coupon.id}
                    className="bg-panel rounded-xl border border-border p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-3 mb-1">
                          <code className="text-lg font-mono font-semibold text-purple-600 dark:text-purple-400 bg-purple-500/10 px-2 py-1 rounded">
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
                          <span>{coupon.discount_percent}% discount</span>
                          <span>{coupon.commission_percent ?? partner.default_commission_percent}% commission</span>
                          <span>{coupon.used_count} uses</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'commissions' && (
          <div>
            <h2 className="text-lg font-semibold text-text-primary mb-4">
              {t('admin.commissions.title', 'Commissions')}
            </h2>
            {commissions.length === 0 ? (
              <div className="bg-panel rounded-xl border border-border p-8 text-center">
                <DollarSign className="w-12 h-12 text-text-muted mx-auto mb-3" />
                <p className="text-text-secondary">
                  {t('admin.commissions.noCommissions', 'No commissions yet')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {commissions.map((commission) => (
                  <div
                    key={commission.id}
                    className="bg-panel rounded-xl border border-border p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-3 mb-1">
                          <span className="text-lg font-semibold text-text-primary">
                            {formatCurrency(commission.commission_amount_cents / 100)}
                          </span>
                          <StatusBadge status={commission.status} type="commission" />
                        </div>
                        <div className="flex gap-4 text-sm text-text-muted">
                          <span>
                            Purchase: {formatCurrency(commission.purchase_amount_cents / 100)}
                          </span>
                          <span>{commission.commission_percent}%</span>
                          <span>{new Date(commission.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                      {commission.status === 'pending' && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleApproveCommission(commission.id)}
                            className="flex items-center gap-1 px-3 py-1.5 text-sm text-green-600 dark:text-green-400 hover:bg-green-500/10 rounded-lg transition-colors"
                          >
                            <CheckCircle className="w-4 h-4" />
                            {t('common.approve', 'Approve')}
                          </button>
                          <button
                            onClick={() => handleRejectCommission(commission.id)}
                            className="flex items-center gap-1 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                          >
                            <XCircle className="w-4 h-4" />
                            {t('common.reject', 'Reject')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Payout Dialog */}
        {showPayoutDialog && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-panel rounded-xl p-6 max-w-md w-full mx-4">
              <h3 className="text-lg font-semibold text-text-primary mb-4">
                {t('admin.payouts.processTitle', 'Process Payout')}
              </h3>
              <p className="text-sm text-text-muted mb-4">
                {t('admin.payouts.processDesc', 'This will pay out all approved commissions for this partner.')}
              </p>
              {statistics && (
                <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-4 mb-4">
                  <p className="text-sm text-green-600 dark:text-green-400">
                    <strong>{statistics.approved_commissions}</strong> approved commissions totaling{' '}
                    <strong>{formatCurrency(statistics.pending_balance)}</strong>
                  </p>
                </div>
              )}
              <div className="space-y-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.payouts.method', 'Payout Method')}
                  </label>
                  <select
                    value={payoutData.payoutMethod}
                    onChange={(e) =>
                      setPayoutData({ ...payoutData, payoutMethod: e.target.value as any })
                    }
                    className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  >
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="paypal">PayPal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.payouts.reference', 'Payment Reference')} *
                  </label>
                  <input
                    type="text"
                    value={payoutData.payoutReference}
                    onChange={(e) => setPayoutData({ ...payoutData, payoutReference: e.target.value })}
                    className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary"
                    placeholder="e.g., TXN-12345 or PayPal transaction ID"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setShowPayoutDialog(false)}
                  className="px-4 py-2 text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <Button
                  variant="gradientGreen"
                  size="md"
                  onClick={handleProcessPayout}
                  disabled={isProcessingPayout}
                  isLoading={isProcessingPayout}
                >
                  {isProcessingPayout
                    ? t('admin.payouts.processing', 'Processing...')
                    : t('admin.payouts.confirm', 'Confirm Payout')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function PartnerDetailPage() {
  return (
    <AdminGuard>
      <PartnerDetailContent />
    </AdminGuard>
  );
}
