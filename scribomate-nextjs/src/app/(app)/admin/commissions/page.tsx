'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  CheckCircle,
  XCircle,
  Filter,
  DollarSign,
  Calendar,
  User,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { logger } from '@/lib/logging';
import { cn } from '@/lib/utils';
import type { Commission, ReferralPartner, CommissionStatus } from '@/shared/types/referral.types';

interface StatusBadgeProps {
  status: CommissionStatus;
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const statusConfig: Record<string, { label: string; className: string }> = {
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

  const config = statusConfig[status] || statusConfig.pending;

  return (
    <span className={cn('px-2 py-1 rounded-full text-xs font-medium', config.className)}>
      {config.label}
    </span>
  );
};

interface CommissionWithPartner extends Commission {
  partner_name?: string;
}

function CommissionsContent() {
  const { t } = useTranslation();
  const toast = useToast();
  const { showConfirm } = useConfirmDialog();

  const [commissions, setCommissions] = useState<CommissionWithPartner[]>([]);
  const [partners, setPartners] = useState<Map<string, ReferralPartner>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<CommissionStatus | 'all'>('all');
  const [selectedCommissions, setSelectedCommissions] = useState<Set<string>>(new Set());

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      // Load all commissions
      const commissionsRes = await apiClient.get<{ commissions: Commission[] }>(
        '/api/referrals/commissions'
      );

      // Load all partners for name lookup
      const partnersRes = await apiClient.get<{ partners: ReferralPartner[] }>(
        '/api/referrals/partners'
      );

      const partnersMap = new Map<string, ReferralPartner>();
      (partnersRes.partners || []).forEach((p) => partnersMap.set(p.id, p));
      setPartners(partnersMap);

      // Enrich commissions with partner names
      const enrichedCommissions: CommissionWithPartner[] = (commissionsRes.commissions || []).map(
        (c) => ({
          ...c,
          partner_name: partnersMap.get(c.partner_id)?.name || 'Unknown Partner',
        })
      );

      setCommissions(enrichedCommissions);
    } catch (error) {
      logger.error('Failed to load commissions', { context: 'Commissions', error: String(error) });
      toast.error(t('admin.commissions.loadError', 'Failed to load commissions'));
    } finally {
      setIsLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredCommissions = commissions.filter((c) => {
    if (statusFilter === 'all') return true;
    return c.status === statusFilter;
  });

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(cents / 100);
  };

  const handleApprove = async (commissionId: string) => {
    try {
      await apiClient.put(`/api/referrals/commissions/${commissionId}`, { action: 'approve' });
      toast.success(t('admin.commissions.approveSuccess', 'Commission approved'));
      loadData();
    } catch (error) {
      logger.error('Approve failed', { context: 'Commissions', error: String(error) });
      toast.error(t('admin.commissions.approveError', 'Failed to approve commission'));
    }
  };

  const handleReject = async (commissionId: string) => {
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
            loadData();
          } catch (error) {
            logger.error('Reject failed', { context: 'Commissions', error: String(error) });
            toast.error(t('admin.commissions.rejectError', 'Failed to reject commission'));
          }
        }
      }
    );
  };

  const handleBulkApprove = async () => {
    if (selectedCommissions.size === 0) {
      toast.error(t('admin.commissions.selectFirst', 'Please select commissions to approve'));
      return;
    }

    showConfirm(
      {
        title: t('admin.commissions.bulkApproveTitle', 'Bulk Approve'),
        message: t('admin.commissions.bulkApproveMessage', `Approve ${selectedCommissions.size} selected commissions?`),
      },
      async (confirmed) => {
        if (confirmed) {
          try {
            await Promise.all(
              Array.from(selectedCommissions).map((id) =>
                apiClient.put(`/api/referrals/commissions/${id}`, { action: 'approve' })
              )
            );
            toast.success(t('admin.commissions.bulkApproveSuccess', 'Commissions approved'));
            setSelectedCommissions(new Set());
            loadData();
          } catch (error) {
            logger.error('Bulk approve failed', { context: 'Commissions', error: String(error) });
            toast.error(t('admin.commissions.bulkApproveError', 'Failed to approve some commissions'));
          }
        }
      }
    );
  };

  const toggleSelection = (id: string) => {
    setSelectedCommissions((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const toggleSelectAll = () => {
    const pendingCommissions = filteredCommissions.filter((c) => c.status === 'pending');
    if (selectedCommissions.size === pendingCommissions.length) {
      setSelectedCommissions(new Set());
    } else {
      setSelectedCommissions(new Set(pendingCommissions.map((c) => c.id)));
    }
  };

  const pendingCount = filteredCommissions.filter((c) => c.status === 'pending').length;

  if (isLoading) {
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
            <h1 className="text-2xl font-bold text-text-primary">
              {t('admin.commissions.title', 'Commissions')}
            </h1>
            <p className="text-text-secondary text-sm">
              {t('admin.commissions.subtitle', 'Review and approve partner commissions')}
            </p>
          </div>
          {selectedCommissions.size > 0 && (
            <Button
              variant="gradientGreen"
              size="md"
              onClick={handleBulkApprove}
            >
              <CheckCircle className="w-5 h-5" />
              {t('admin.commissions.approveSelected', `Approve ${selectedCommissions.size} Selected`)}
            </Button>
          )}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-4 mb-6">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-text-muted" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as CommissionStatus | 'all')}
              className="px-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">{t('admin.commissions.filterAll', 'All Status')}</option>
              <option value="pending">{t('admin.commissions.filterPending', 'Pending')}</option>
              <option value="approved">{t('admin.commissions.filterApproved', 'Approved')}</option>
              <option value="rejected">{t('admin.commissions.filterRejected', 'Rejected')}</option>
              <option value="paid">{t('admin.commissions.filterPaid', 'Paid')}</option>
            </select>
          </div>
          {pendingCount > 0 && (
            <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={selectedCommissions.size === pendingCount && pendingCount > 0}
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded border-border text-purple-600 focus:ring-purple-500"
              />
              {t('admin.commissions.selectAll', 'Select all pending')}
            </label>
          )}
        </div>

        {/* Commissions List */}
        {filteredCommissions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center bg-panel rounded-xl border border-border">
            <DollarSign className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-lg text-text-secondary">
              {t('admin.commissions.noCommissions', 'No commissions found')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCommissions.map((commission) => (
              <div
                key={commission.id}
                className={cn(
                  'bg-panel p-4 rounded-xl border transition-all',
                  selectedCommissions.has(commission.id)
                    ? 'border-purple-500 ring-1 ring-purple-500'
                    : 'border-border'
                )}
              >
                <div className="flex items-center gap-4">
                  {commission.status === 'pending' && (
                    <input
                      type="checkbox"
                      checked={selectedCommissions.has(commission.id)}
                      onChange={() => toggleSelection(commission.id)}
                      className="w-5 h-5 rounded border-border text-purple-600 focus:ring-purple-500"
                    />
                  )}
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <span className="text-lg font-semibold text-text-primary">
                        {formatCurrency(commission.commission_amount_cents)}
                      </span>
                      <StatusBadge status={commission.status} />
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm text-text-muted">
                      <span className="flex items-center gap-1">
                        <User className="w-4 h-4" />
                        {commission.partner_name}
                      </span>
                      <span className="flex items-center gap-1">
                        <DollarSign className="w-4 h-4" />
                        Purchase: {formatCurrency(commission.purchase_amount_cents)}
                      </span>
                      <span>{commission.commission_percent}% rate</span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {new Date(commission.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  {commission.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleApprove(commission.id)}
                        className="flex items-center gap-1 px-3 py-2 text-sm text-green-600 dark:text-green-400 hover:bg-green-500/10 rounded-lg transition-colors"
                      >
                        <CheckCircle className="w-4 h-4" />
                        {t('common.approve', 'Approve')}
                      </button>
                      <button
                        onClick={() => handleReject(commission.id)}
                        className="flex items-center gap-1 px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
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
    </ScreenLayout>
  );
}

export default function CommissionsPage() {
  return (
    <AdminGuard>
      <CommissionsContent />
    </AdminGuard>
  );
}
