'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  Filter,
  CreditCard,
  Calendar,
  User,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';
import type {
  Payout,
  ReferralPartner,
  PayoutStatus,
  ProcessPayoutRequest,
} from '@/shared/types/referral.types';
import { logger } from '@/lib/logging';

interface StatusBadgeProps {
  status: PayoutStatus;
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const statusConfig: Record<string, { label: string; className: string }> = {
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

  const config = statusConfig[status] || statusConfig.pending;

  return (
    <span className={cn('px-2 py-1 rounded-full text-xs font-medium', config.className)}>
      {config.label}
    </span>
  );
};

interface PayoutWithPartner extends Payout {
  partner_name?: string;
}

function PayoutsContent() {
  const { t } = useTranslation();
  const toast = useToast();

  const [payouts, setPayouts] = useState<PayoutWithPartner[]>([]);
  const [partners, setPartners] = useState<ReferralPartner[]>([]);
  const [partnersMap, setPartnersMap] = useState<Map<string, ReferralPartner>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<PayoutStatus | 'all'>('all');

  // Create payout dialog
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [payoutData, setPayoutData] = useState({
    partnerId: '',
    payoutMethod: 'bank_transfer',
    payoutReference: '',
    notes: undefined as string | undefined,
  });
  const [isProcessing, setIsProcessing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      // Load all payouts
      const payoutsRes = await apiClient.get<{ payouts: Payout[] }>('/api/referrals/payouts');

      // Load all partners
      const partnersRes = await apiClient.get<{ partners: ReferralPartner[] }>(
        '/api/referrals/partners'
      );

      const pMap = new Map<string, ReferralPartner>();
      (partnersRes.partners || []).forEach((p) => pMap.set(p.id, p));
      setPartnersMap(pMap);
      setPartners(partnersRes.partners || []);

      // Enrich payouts with partner names
      const enrichedPayouts: PayoutWithPartner[] = (payoutsRes.payouts || []).map((p) => ({
        ...p,
        partner_name: pMap.get(p.partner_id)?.name || 'Unknown Partner',
      }));

      setPayouts(enrichedPayouts);
    } catch (error) {
      logger.error('Failed to load payouts', { context: 'Payouts', error: String(error) });
      toast.error(t('admin.payouts.loadError', 'Failed to load payouts'));
    } finally {
      setIsLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredPayouts = payouts.filter((p) => {
    if (statusFilter === 'all') return true;
    return p.status === statusFilter;
  });

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(cents / 100);
  };

  const handleCreatePayout = async () => {
    if (!selectedPartnerId) {
      toast.error(t('admin.payouts.selectPartner', 'Please select a partner'));
      return;
    }
    if (!payoutData.payoutReference.trim()) {
      toast.error(t('admin.payouts.referenceRequired', 'Payment reference is required'));
      return;
    }

    try {
      setIsProcessing(true);
      const result = await apiClient.post<{ success: boolean; message: string }>(
        '/api/referrals/payouts',
        {
          ...payoutData,
          partnerId: selectedPartnerId,
        }
      );

      if (result.success) {
        toast.success(t('admin.payouts.processSuccess', 'Payout processed successfully'));
        setShowCreateDialog(false);
        setSelectedPartnerId('');
        setPayoutData({
          partnerId: '',
          payoutMethod: 'bank_transfer',
          payoutReference: '',
          notes: undefined,
        });
        loadData();
      } else {
        toast.error(result.message || t('admin.payouts.processError', 'Failed to process payout'));
      }
    } catch (error) {
      logger.error('Process failed', { context: 'Payouts', error: String(error) });
      toast.error(t('admin.payouts.processError', 'Failed to process payout'));
    } finally {
      setIsProcessing(false);
    }
  };

  // Partners with approved commissions waiting for payout
  const partnersWithPendingPayouts = partners.filter(
    (p) => p.status === 'approved' && p.pending_balance > 0
  );

  const selectedPartner = partnersMap.get(selectedPartnerId);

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
              {t('admin.payouts.title', 'Payouts')}
            </h1>
            <p className="text-text-secondary text-sm">
              {t('admin.payouts.subtitle', 'Process and track partner payouts')}
            </p>
          </div>
          {partnersWithPendingPayouts.length > 0 && (
            <Button
              variant="gradientGreen"
              size="md"
              onClick={() => setShowCreateDialog(true)}
            >
              <Plus className="w-5 h-5" />
              {t('admin.payouts.newPayout', 'New Payout')}
            </Button>
          )}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-4 mb-6">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-text-muted" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PayoutStatus | 'all')}
              className="px-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">{t('admin.payouts.filterAll', 'All Status')}</option>
              <option value="pending">{t('admin.payouts.filterPending', 'Pending')}</option>
              <option value="processing">{t('admin.payouts.filterProcessing', 'Processing')}</option>
              <option value="completed">{t('admin.payouts.filterCompleted', 'Completed')}</option>
              <option value="failed">{t('admin.payouts.filterFailed', 'Failed')}</option>
            </select>
          </div>
        </div>

        {/* Create Payout Dialog */}
        {showCreateDialog && (
          <div className="bg-panel p-6 rounded-xl border border-border mb-6">
            <h3 className="text-lg font-semibold text-text-primary mb-4">
              {t('admin.payouts.createTitle', 'Process New Payout')}
            </h3>

            <div className="space-y-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.payouts.selectPartner', 'Select Partner')}
                </label>
                <select
                  value={selectedPartnerId}
                  onChange={(e) => setSelectedPartnerId(e.target.value)}
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary"
                >
                  <option value="">-- Select a partner --</option>
                  {partnersWithPendingPayouts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} - {formatCurrency(p.pending_balance)} pending
                    </option>
                  ))}
                </select>
              </div>

              {selectedPartner && (
                <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-4">
                  <p className="text-sm text-green-600 dark:text-green-400">
                    <strong>{selectedPartner.name}</strong> has{' '}
                    <strong>{formatCurrency(selectedPartner.pending_balance)}</strong> in pending balance
                  </p>
                  <p className="text-xs text-green-600/80 dark:text-green-400/80 mt-1">
                    Payout method: {selectedPartner.payout_method.replace('_', ' ')}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.payouts.method', 'Payout Method')}
                </label>
                <select
                  value={payoutData.payoutMethod}
                  onChange={(e) =>
                    setPayoutData({ ...payoutData, payoutMethod: e.target.value as any })
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary"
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
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  placeholder="e.g., TXN-12345 or PayPal transaction ID"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.payouts.notes', 'Notes (optional)')}
                </label>
                <textarea
                  value={payoutData.notes || ''}
                  onChange={(e) => setPayoutData({ ...payoutData, notes: e.target.value })}
                  rows={2}
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary"
                  placeholder="Additional notes about this payout"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowCreateDialog(false);
                  setSelectedPartnerId('');
                }}
                className="px-4 py-2 text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <Button
                variant="gradientGreen"
                size="md"
                onClick={handleCreatePayout}
                disabled={isProcessing || !selectedPartnerId}
                isLoading={isProcessing}
              >
                {isProcessing
                  ? t('admin.payouts.processing', 'Processing...')
                  : t('admin.payouts.confirmPayout', 'Process Payout')}
              </Button>
            </div>
          </div>
        )}

        {/* Payouts List */}
        {filteredPayouts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center bg-panel rounded-xl border border-border">
            <CreditCard className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-lg text-text-secondary">
              {t('admin.payouts.noPayouts', 'No payouts found')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPayouts.map((payout) => (
              <div
                key={payout.id}
                className="bg-panel p-4 rounded-xl border border-border"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <span className="text-lg font-semibold text-text-primary">
                        {formatCurrency(payout.amount_cents)}
                      </span>
                      <StatusBadge status={payout.status} />
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm text-text-muted">
                      <span className="flex items-center gap-1">
                        <User className="w-4 h-4" />
                        {payout.partner_name}
                      </span>
                      <span className="capitalize">{payout.payout_method.replace('_', ' ')}</span>
                      {payout.payout_reference && (
                        <span className="flex items-center gap-1">
                          <ExternalLink className="w-4 h-4" />
                          {payout.payout_reference}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {payout.processed_at
                          ? new Date(payout.processed_at).toLocaleDateString()
                          : new Date(payout.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    {payout.notes && (
                      <p className="mt-2 text-sm text-text-secondary italic">
                        {payout.notes}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function PayoutsPage() {
  return (
    <AdminGuard>
      <PayoutsContent />
    </AdminGuard>
  );
}
