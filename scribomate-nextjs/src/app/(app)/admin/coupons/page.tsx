'use client';

/**
 * Admin Coupon Management Page
 *
 * Features:
 * - List all coupons (user-generated + admin-created)
 * - Filter by type (user/admin/all) and status (active/inactive)
 * - Create new admin coupons with full options
 * - Edit existing coupons
 * - Deactivate coupons
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Loader2,
  Search,
  Filter,
  Tag,
  User,
  Shield,
  Edit,
  Trash2,
  X,
  Check,
  Calendar,
  Percent,
  Gift,
  Users,
  Package,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { logger } from '@/lib/logging';
import { cn } from '@/lib/utils';
import { getAllCreditPackages, formatCreditsCompact } from '@/shared/config/credit-packages.config';

interface Coupon {
  id: string;
  code: string;
  coupon_type: 'percent_discount' | 'fixed_credits';
  discount_percent: number | null;
  fixed_credits_amount: number | null;
  max_uses: number | null;
  max_uses_per_user: number;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  is_first_purchase_only: boolean;
  owner_user_id: string | null;
  referrer_credit_percent: number | null;
  referrer_id: string | null;
  commission_percent: number | null;
  restricted_to_user_id: string | null;
  applicable_packages: string[] | null;
  description: string | null;
  created_at: string;
  updated_at: string;
  owner?: {
    email: string;
    display_name: string;
  } | null;
}

// Available credit packages for coupon restrictions (derived from central config)
const AVAILABLE_PACKAGES = getAllCreditPackages().map((pkg) => ({
  id: pkg.id,
  name: pkg.display_name,
  credits: formatCreditsCompact(pkg.credit_amount),
}));

interface CouponsResponse {
  coupons: Coupon[];
}

interface CreateCouponData {
  code: string;
  coupon_type: 'percent_discount' | 'fixed_credits';
  discount_percent?: number;
  fixed_credits_amount?: number;
  max_uses?: number | null;
  max_uses_per_user: number;
  is_first_purchase_only: boolean;
  referrer_credit_percent?: number;
  applicable_packages?: string[] | null;
  expires_at?: string | null;
  description?: string;
}

type TypeFilter = 'all' | 'user' | 'admin';

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={cn(
        'px-2 py-1 rounded-full text-xs font-medium',
        isActive
          ? 'bg-green-500/10 text-green-600 dark:text-green-400'
          : 'bg-gray-500/10 text-text-secondary'
      )}
    >
      {isActive ? 'Active' : 'Inactive'}
    </span>
  );
}

function TypeBadge({ isUserCode }: { isUserCode: boolean }) {
  return (
    <span
      className={cn(
        'px-2 py-1 rounded-full text-xs font-medium flex items-center gap-1',
        isUserCode
          ? 'bg-violet-500/10 text-violet-600 dark:text-violet-400'
          : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
      )}
    >
      {isUserCode ? <User className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
      {isUserCode ? 'User' : 'Admin'}
    </span>
  );
}

function CouponsPageContent() {
  const { t } = useTranslation();
  const toast = useToast();
  const { showConfirm } = useConfirmDialog();

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'true' | 'false'>('all');

  // Create dialog state
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newCoupon, setNewCoupon] = useState<CreateCouponData>({
    code: '',
    coupon_type: 'percent_discount',
    discount_percent: 15,
    max_uses_per_user: 1,
    is_first_purchase_only: false,
    referrer_credit_percent: undefined,
    applicable_packages: null,
  });

  // Edit dialog state
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const loadCoupons = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (activeFilter !== 'all') params.set('active', activeFilter);

      const url = `/api/admin/coupons${params.toString() ? '?' + params.toString() : ''}`;
      const response = await apiClient.get<CouponsResponse>(url);
      setCoupons(response.coupons || []);
    } catch (error) {
      logger.error('Failed to load coupons', { context: 'Coupons', error: String(error) });
      toast.error(t('admin.coupons.loadError', 'Failed to load coupons'));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, activeFilter, t, toast]);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const handleCreate = async () => {
    if (!newCoupon.code.trim()) {
      toast.error(t('admin.coupons.codeRequired', 'Code is required'));
      return;
    }

    if (newCoupon.coupon_type === 'percent_discount' && !newCoupon.discount_percent) {
      toast.error(t('admin.coupons.discountRequired', 'Discount percent is required'));
      return;
    }

    if (newCoupon.coupon_type === 'fixed_credits' && !newCoupon.fixed_credits_amount) {
      toast.error(t('admin.coupons.creditsRequired', 'Credits amount is required'));
      return;
    }

    try {
      setIsCreating(true);
      await apiClient.post('/api/admin/coupons', newCoupon);
      toast.success(t('admin.coupons.createSuccess', 'Coupon created successfully'));
      setShowCreateDialog(false);
      setNewCoupon({
        code: '',
        coupon_type: 'percent_discount',
        discount_percent: 15,
        max_uses_per_user: 1,
        is_first_purchase_only: false,
        referrer_credit_percent: undefined,
        applicable_packages: null,
      });
      loadCoupons();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create coupon';
      toast.error(message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleUpdate = async () => {
    if (!editingCoupon) return;

    try {
      setIsUpdating(true);
      await apiClient.patch(`/api/admin/coupons/${editingCoupon.id}`, {
        discount_percent: editingCoupon.discount_percent,
        fixed_credits_amount: editingCoupon.fixed_credits_amount,
        max_uses: editingCoupon.max_uses,
        max_uses_per_user: editingCoupon.max_uses_per_user,
        is_active: editingCoupon.is_active,
        is_first_purchase_only: editingCoupon.is_first_purchase_only,
        referrer_credit_percent: editingCoupon.referrer_credit_percent,
        applicable_packages: editingCoupon.applicable_packages?.length ? editingCoupon.applicable_packages : null,
        expires_at: editingCoupon.expires_at,
        description: editingCoupon.description,
      });
      toast.success(t('admin.coupons.updateSuccess', 'Coupon updated successfully'));
      setEditingCoupon(null);
      loadCoupons();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update coupon';
      toast.error(message);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeactivate = async (coupon: Coupon) => {
    showConfirm(
      {
        title: t('admin.coupons.deactivateTitle', 'Deactivate Coupon'),
        message: t(
          'admin.coupons.deactivateMessage',
          `Are you sure you want to deactivate the coupon "${coupon.code}"?`
        ),
        destructive: true,
      },
      async (confirmed) => {
        if (confirmed) {
          try {
            await apiClient.delete(`/api/admin/coupons/${coupon.id}`);
            toast.success(t('admin.coupons.deactivateSuccess', 'Coupon deactivated'));
            loadCoupons();
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to deactivate coupon';
            toast.error(message);
          }
        }
      }
    );
  };

  const handleHardDelete = async (coupon: Coupon) => {
    showConfirm(
      {
        title: t('admin.coupons.deleteTitle', 'Permanently Delete Coupon'),
        message: t(
          'admin.coupons.deleteMessage',
          `This will permanently delete "${coupon.code}" and free the code for reuse. Used ${coupon.used_count} time(s). This cannot be undone. Continue?`
        ),
        destructive: true,
      },
      async (confirmed) => {
        if (confirmed) {
          try {
            await apiClient.delete(`/api/admin/coupons/${coupon.id}?hard=true`);
            toast.success(t('admin.coupons.deleteSuccess', `Coupon "${coupon.code}" permanently deleted`));
            loadCoupons();
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to delete coupon';
            toast.error(message);
          }
        }
      }
    );
  };

  const filteredCoupons = coupons.filter((coupon) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      coupon.code.toLowerCase().includes(query) ||
      coupon.owner?.email?.toLowerCase().includes(query) ||
      coupon.description?.toLowerCase().includes(query)
    );
  });

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  if (loading && coupons.length === 0) {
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
        <div className="flex items-center gap-4 mb-6">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-text-primary">
              {t('admin.coupons.title', 'Coupon Management')}
            </h1>
            <p className="text-text-secondary text-sm">
              {t('admin.coupons.subtitle', 'Manage discount codes and referral rewards')}
            </p>
          </div>
          <Button variant="gradientPurple" size="md" onClick={() => setShowCreateDialog(true)}>
            <Plus className="w-5 h-5" />
            {t('admin.coupons.addNew', 'Create Coupon')}
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type="text"
              placeholder={t('admin.coupons.search', 'Search by code, email, or description...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-text-muted" />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              className="px-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">{t('admin.coupons.filterAllTypes', 'All Types')}</option>
              <option value="user">{t('admin.coupons.filterUser', 'User Codes')}</option>
              <option value="admin">{t('admin.coupons.filterAdmin', 'Admin Codes')}</option>
            </select>
            <select
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value as 'all' | 'true' | 'false')}
              className="px-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">{t('admin.coupons.filterAllStatus', 'All Status')}</option>
              <option value="true">{t('admin.coupons.filterActive', 'Active')}</option>
              <option value="false">{t('admin.coupons.filterInactive', 'Inactive')}</option>
            </select>
          </div>
        </div>

        {/* Create Dialog */}
        {showCreateDialog && (
          <div className="bg-panel p-6 rounded-xl shadow-lg mb-6 border border-border">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-text-primary">
                {t('admin.coupons.createTitle', 'Create New Coupon')}
              </h3>
              <button
                onClick={() => setShowCreateDialog(false)}
                className="p-1 hover:bg-highlight-hover rounded transition-colors"
              >
                <X className="w-5 h-5 text-text-muted" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              {/* Code */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.codeLabel', 'Code')} *
                </label>
                <input
                  type="text"
                  value={newCoupon.code}
                  onChange={(e) =>
                    setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  placeholder="SUMMER2026"
                />
              </div>

              {/* Coupon Type */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.typeLabel', 'Type')}
                </label>
                <select
                  value={newCoupon.coupon_type}
                  onChange={(e) =>
                    setNewCoupon({
                      ...newCoupon,
                      coupon_type: e.target.value as 'percent_discount' | 'fixed_credits',
                    })
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                >
                  <option value="percent_discount">Percent Discount</option>
                  <option value="fixed_credits">Fixed Credits</option>
                </select>
              </div>

              {/* Discount Percent or Fixed Credits */}
              {newCoupon.coupon_type === 'percent_discount' ? (
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.discountLabel', 'Discount %')} *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={newCoupon.discount_percent || ''}
                    onChange={(e) =>
                      setNewCoupon({ ...newCoupon, discount_percent: Number(e.target.value) })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.creditsLabel', 'Credits Amount')} *
                  </label>
                  <input
                    type="number"
                    min="1000"
                    value={newCoupon.fixed_credits_amount || ''}
                    onChange={(e) =>
                      setNewCoupon({ ...newCoupon, fixed_credits_amount: Number(e.target.value) })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              )}

              {/* Referrer Credit Percent */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.referrerCreditLabel', 'Referrer Credit %')}
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={newCoupon.referrer_credit_percent || ''}
                  onChange={(e) =>
                    setNewCoupon({
                      ...newCoupon,
                      referrer_credit_percent: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder="Optional"
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Max Uses */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.maxUsesLabel', 'Max Total Uses')}
                </label>
                <input
                  type="number"
                  min="1"
                  value={newCoupon.max_uses || ''}
                  onChange={(e) =>
                    setNewCoupon({
                      ...newCoupon,
                      max_uses: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="Unlimited"
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Max Uses Per User */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.maxUsesPerUserLabel', 'Max Uses Per User')}
                </label>
                <input
                  type="number"
                  min="1"
                  value={newCoupon.max_uses_per_user}
                  onChange={(e) =>
                    setNewCoupon({ ...newCoupon, max_uses_per_user: Number(e.target.value) })
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Expires At */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.expiresLabel', 'Expires At')}
                </label>
                <input
                  type="date"
                  value={newCoupon.expires_at || ''}
                  onChange={(e) =>
                    setNewCoupon({
                      ...newCoupon,
                      expires_at: e.target.value || null,
                    })
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Description */}
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.coupons.descriptionLabel', 'Description')}
                </label>
                <input
                  type="text"
                  value={newCoupon.description || ''}
                  onChange={(e) => setNewCoupon({ ...newCoupon, description: e.target.value })}
                  placeholder="Internal note for this coupon"
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>

            {/* Checkboxes */}
            <div className="flex items-center gap-6 mb-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCoupon.is_first_purchase_only}
                  onChange={(e) =>
                    setNewCoupon({ ...newCoupon, is_first_purchase_only: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-border text-purple-600 focus:ring-purple-500"
                />
                <span className="text-sm text-text-secondary">
                  {t('admin.coupons.firstPurchaseOnly', 'First purchase only')}
                </span>
              </label>
            </div>

            {/* Applicable Packages */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-text-secondary mb-2">
                {t('admin.coupons.applicablePackages', 'Valid for Packages')}
              </label>
              <p className="text-xs text-text-muted mb-2">
                {t('admin.coupons.applicablePackagesHint', 'Leave all unchecked for all packages')}
              </p>
              <div className="flex flex-wrap gap-3">
                {AVAILABLE_PACKAGES.map((pkg) => {
                  const isSelected = newCoupon.applicable_packages?.includes(pkg.id) || false;
                  return (
                    <label
                      key={pkg.id}
                      className={cn(
                        'flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors',
                        isSelected
                          ? 'border-purple-500 bg-purple-500/10'
                          : 'border-border hover:border-purple-300'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          const current = newCoupon.applicable_packages || [];
                          if (e.target.checked) {
                            setNewCoupon({
                              ...newCoupon,
                              applicable_packages: [...current, pkg.id],
                            });
                          } else {
                            const filtered = current.filter((p) => p !== pkg.id);
                            setNewCoupon({
                              ...newCoupon,
                              applicable_packages: filtered.length ? filtered : null,
                            });
                          }
                        }}
                        className="w-4 h-4 rounded border-border text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-sm text-text-primary font-medium">{pkg.name}</span>
                      <span className="text-xs text-text-muted">({pkg.credits})</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowCreateDialog(false)}
                className="px-4 py-2 text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <Button
                variant="gradientPurple"
                size="md"
                onClick={handleCreate}
                disabled={isCreating}
                isLoading={isCreating}
              >
                {isCreating ? t('common.creating', 'Creating...') : t('common.create', 'Create')}
              </Button>
            </div>
          </div>
        )}

        {/* Edit Dialog */}
        {editingCoupon && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-panel p-6 rounded-xl shadow-lg max-w-2xl w-full border border-border max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-text-primary">
                  {t('admin.coupons.editTitle', 'Edit Coupon')}: {editingCoupon.code}
                </h3>
                <button
                  onClick={() => setEditingCoupon(null)}
                  className="p-1 hover:bg-highlight-hover rounded transition-colors"
                >
                  <X className="w-5 h-5 text-text-muted" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                {/* Discount Percent */}
                {editingCoupon.coupon_type === 'percent_discount' && (
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">
                      {t('admin.coupons.discountLabel', 'Discount %')}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={editingCoupon.discount_percent || ''}
                      onChange={(e) =>
                        setEditingCoupon({
                          ...editingCoupon,
                          discount_percent: Number(e.target.value),
                        })
                      }
                      className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                )}

                {/* Fixed Credits */}
                {editingCoupon.coupon_type === 'fixed_credits' && (
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">
                      {t('admin.coupons.creditsLabel', 'Credits Amount')}
                    </label>
                    <input
                      type="number"
                      min="1000"
                      value={editingCoupon.fixed_credits_amount || ''}
                      onChange={(e) =>
                        setEditingCoupon({
                          ...editingCoupon,
                          fixed_credits_amount: Number(e.target.value),
                        })
                      }
                      className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                )}

                {/* Referrer Credit Percent */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.referrerCreditLabel', 'Referrer Credit %')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editingCoupon.referrer_credit_percent || ''}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        referrer_credit_percent: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                {/* Max Uses */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.maxUsesLabel', 'Max Total Uses')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editingCoupon.max_uses || ''}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        max_uses: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    placeholder="Unlimited"
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                {/* Max Uses Per User */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.maxUsesPerUserLabel', 'Max Uses Per User')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editingCoupon.max_uses_per_user}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        max_uses_per_user: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                {/* Expires At */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.expiresLabel', 'Expires At')}
                  </label>
                  <input
                    type="date"
                    value={editingCoupon.expires_at?.split('T')[0] || ''}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        expires_at: e.target.value || null,
                      })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                {/* Description */}
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    {t('admin.coupons.descriptionLabel', 'Description')}
                  </label>
                  <input
                    type="text"
                    value={editingCoupon.description || ''}
                    onChange={(e) =>
                      setEditingCoupon({ ...editingCoupon, description: e.target.value })
                    }
                    className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              {/* Checkboxes */}
              <div className="flex items-center gap-6 mb-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCoupon.is_active}
                    onChange={(e) =>
                      setEditingCoupon({ ...editingCoupon, is_active: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-border text-purple-600 focus:ring-purple-500"
                  />
                  <span className="text-sm text-text-secondary">
                    {t('admin.coupons.isActive', 'Active')}
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCoupon.is_first_purchase_only}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        is_first_purchase_only: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded border-border text-purple-600 focus:ring-purple-500"
                  />
                  <span className="text-sm text-text-secondary">
                    {t('admin.coupons.firstPurchaseOnly', 'First purchase only')}
                  </span>
                </label>
              </div>

              {/* Applicable Packages */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  {t('admin.coupons.applicablePackages', 'Valid for Packages')}
                </label>
                <p className="text-xs text-text-muted mb-2">
                  {t('admin.coupons.applicablePackagesHint', 'Leave all unchecked for all packages')}
                </p>
                <div className="flex flex-wrap gap-3">
                  {AVAILABLE_PACKAGES.map((pkg) => {
                    const isSelected = editingCoupon.applicable_packages?.includes(pkg.id) || false;
                    return (
                      <label
                        key={pkg.id}
                        className={cn(
                          'flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors',
                          isSelected
                            ? 'border-purple-500 bg-purple-500/10'
                            : 'border-border hover:border-purple-300'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            const current = editingCoupon.applicable_packages || [];
                            if (e.target.checked) {
                              setEditingCoupon({
                                ...editingCoupon,
                                applicable_packages: [...current, pkg.id],
                              });
                            } else {
                              const filtered = current.filter((p) => p !== pkg.id);
                              setEditingCoupon({
                                ...editingCoupon,
                                applicable_packages: filtered.length ? filtered : null,
                              });
                            }
                          }}
                          className="w-4 h-4 rounded border-border text-purple-600 focus:ring-purple-500"
                        />
                        <span className="text-sm text-text-primary font-medium">{pkg.name}</span>
                        <span className="text-xs text-text-muted">({pkg.credits})</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setEditingCoupon(null)}
                  className="px-4 py-2 text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <Button
                  variant="gradientPurple"
                  size="md"
                  onClick={handleUpdate}
                  disabled={isUpdating}
                  isLoading={isUpdating}
                >
                  {isUpdating ? t('common.saving', 'Saving...') : t('common.save', 'Save')}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Coupons List */}
        {filteredCoupons.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Tag className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-lg text-text-secondary mb-2">
              {t('admin.coupons.noCoupons', 'No coupons found')}
            </p>
            <p className="text-sm text-text-muted">
              {t('admin.coupons.noCouponsDesc', 'Create your first coupon to get started')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCoupons.map((coupon) => (
              <div
                key={coupon.id}
                className="bg-panel p-4 rounded-xl border border-border hover:border-purple-500/50 transition-all"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2 flex-wrap">
                      <span className="text-lg font-mono font-bold text-text-primary">
                        {coupon.code}
                      </span>
                      <StatusBadge isActive={coupon.is_active} />
                      <TypeBadge isUserCode={!!coupon.owner_user_id} />
                      {coupon.is_first_purchase_only && (
                        <span className="px-2 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          First Purchase
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm text-text-muted">
                      {coupon.coupon_type === 'percent_discount' && (
                        <span className="flex items-center gap-1">
                          <Percent className="w-4 h-4" />
                          {coupon.discount_percent}% off
                        </span>
                      )}
                      {coupon.coupon_type === 'fixed_credits' && (
                        <span className="flex items-center gap-1">
                          <Gift className="w-4 h-4" />
                          {(coupon.fixed_credits_amount || 0).toLocaleString()} credits
                        </span>
                      )}
                      {coupon.referrer_credit_percent && (
                        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Users className="w-4 h-4" />
                          {coupon.referrer_credit_percent}% referrer reward
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Tag className="w-4 h-4" />
                        {coupon.used_count}/{coupon.max_uses || '∞'} uses
                      </span>
                      {coupon.expires_at && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          Expires: {formatDate(coupon.expires_at)}
                        </span>
                      )}
                      {coupon.applicable_packages && coupon.applicable_packages.length > 0 && (
                        <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                          <Package className="w-4 h-4" />
                          {coupon.applicable_packages.map(p =>
                            AVAILABLE_PACKAGES.find(ap => ap.id === p)?.name || p
                          ).join(', ')}
                        </span>
                      )}
                    </div>
                    {coupon.owner && (
                      <p className="text-xs text-text-muted mt-2">
                        Created by: {coupon.owner.display_name || coupon.owner.email}
                      </p>
                    )}
                    {coupon.description && (
                      <p className="text-xs text-text-muted mt-1 italic">{coupon.description}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setEditingCoupon(coupon)}
                      className="flex items-center gap-1 px-3 py-2 text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                    >
                      <Edit className="w-4 h-4" />
                      {t('common.edit', 'Edit')}
                    </button>
                    {coupon.is_active && (
                      <button
                        onClick={() => handleDeactivate(coupon)}
                        className="flex items-center gap-1 px-3 py-2 text-sm text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 rounded-lg transition-colors"
                      >
                        <X className="w-4 h-4" />
                        {t('common.deactivate', 'Deactivate')}
                      </button>
                    )}
                    <button
                      onClick={() => handleHardDelete(coupon)}
                      className="flex items-center gap-1 px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      {t('common.delete', 'Delete')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Loading overlay */}
        {loading && coupons.length > 0 && (
          <div className="fixed bottom-4 right-4 bg-panel p-3 rounded-lg shadow-lg flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span className="text-sm text-text-secondary">
              {t('common.refreshing', 'Refreshing...')}
            </span>
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function CouponsPage() {
  return (
    <AdminGuard>
      <CouponsPageContent />
    </AdminGuard>
  );
}
