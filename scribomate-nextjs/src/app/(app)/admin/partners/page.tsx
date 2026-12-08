'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Eye,
  CheckCircle,
  XCircle,
  Loader2,
  Search,
  Filter,
  Mail,
  Calendar,
  DollarSign,
  Users,
  UserCheck,
  X,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { cn } from '@/lib/utils';
import type { ReferralPartner, PartnerStatus, CreatePartnerRequest } from '@/shared/types/referral.types';
import { PARTNER_STATUS } from '@/shared/types/referral.types';
import { logger } from '@/lib/logging';

interface UserSearchResult {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
  is_partner: boolean;
}

interface StatusBadgeProps {
  status: PartnerStatus;
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const statusConfig = {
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

  const config = statusConfig[status] || statusConfig.pending;

  return (
    <span className={cn('px-2 py-1 rounded-full text-xs font-medium', config.className)}>
      {config.label}
    </span>
  );
};

function PartnersListContent() {
  const router = useRouter();
  const { t } = useTranslation();
  const toast = useToast();
  const { showConfirm } = useConfirmDialog();

  const [partners, setPartners] = useState<ReferralPartner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PartnerStatus | 'all'>('all');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newPartner, setNewPartner] = useState<CreatePartnerRequest>({
    name: '',
    email: '',
    default_commission_percent: 10,
  });

  // User search state
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<UserSearchResult[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserSearchResult | null>(null);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const loadPartners = useCallback(async () => {
    try {
      setIsLoading(true);
      const url =
        statusFilter === 'all'
          ? '/api/referrals/partners'
          : `/api/referrals/partners?status=${statusFilter}`;
      const response = await apiClient.get<{ partners: ReferralPartner[] }>(url);
      setPartners(response.partners || []);
    } catch (error) {
      logger.error('Failed to load partners', { context: 'Partners', error: String(error) });
      toast.error(t('admin.partners.loadError', 'Failed to load partners'));
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, t, toast]);

  useEffect(() => {
    loadPartners();
  }, [loadPartners]);

  // User search with debounce
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (userSearchQuery.length < 2) {
      setUserSearchResults([]);
      setShowUserDropdown(false);
      return;
    }

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        setIsSearchingUsers(true);
        // `data`, not `users`: this endpoint answers through paginatedResponse
        // ({ success, data, meta }) unlike the other referral routes, and
        // apiClient hands back the raw body without unwrapping it. Reading the
        // wrong key here left the list permanently empty, so no partner could
        // be added at all.
        const response = await apiClient.get<{ data: UserSearchResult[] }>(
          `/api/admin/users/search?q=${encodeURIComponent(userSearchQuery)}`
        );
        setUserSearchResults(response.data || []);
        setShowUserDropdown(true);
      } catch (error) {
        logger.error('User search failed', { context: 'Partners', error: String(error) });
        setUserSearchResults([]);
      } finally {
        setIsSearchingUsers(false);
      }
    }, 300);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [userSearchQuery]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowUserDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectUser = (user: UserSearchResult) => {
    setSelectedUser(user);
    setNewPartner({
      ...newPartner,
      email: user.email,
      name: user.display_name || user.email.split('@')[0],
    });
    setUserSearchQuery('');
    setShowUserDropdown(false);
  };

  const handleClearUser = () => {
    setSelectedUser(null);
    setNewPartner({ ...newPartner, email: '', name: '' });
  };

  const handleApprove = async (partnerId: string) => {
    showConfirm(
      {
        title: t('admin.partners.approveTitle', 'Approve Partner'),
        message: t(
          'admin.partners.approveMessage',
          'Are you sure you want to approve this partner? They will be able to earn commissions.'
        ),
      },
      async (confirmed) => {
        if (confirmed) {
          try {
            await apiClient.post(`/api/referrals/partners/${partnerId}/approve`);
            toast.success(t('admin.partners.approveSuccess', 'Partner approved successfully'));
            loadPartners();
          } catch (error) {
            logger.error('Approve failed', { context: 'Partners', error: String(error) });
            toast.error(t('admin.partners.approveError', 'Failed to approve partner'));
          }
        }
      }
    );
  };

  const handleSuspend = async (partnerId: string) => {
    showConfirm(
      {
        title: t('admin.partners.suspendTitle', 'Suspend Partner'),
        message: t(
          'admin.partners.suspendMessage',
          'Are you sure you want to suspend this partner? They will no longer earn commissions.'
        ),
        destructive: true,
      },
      async (confirmed) => {
        if (confirmed) {
          try {
            await apiClient.put(`/api/referrals/partners/${partnerId}`, {
              status: 'suspended',
            });
            toast.success(t('admin.partners.suspendSuccess', 'Partner suspended'));
            loadPartners();
          } catch (error) {
            logger.error('Suspend failed', { context: 'Partners', error: String(error) });
            toast.error(t('admin.partners.suspendError', 'Failed to suspend partner'));
          }
        }
      }
    );
  };

  const handleCreate = async () => {
    if (!selectedUser) {
      toast.error(t('admin.partners.selectUser', 'Please select a registered user'));
      return;
    }

    if (!newPartner.name.trim()) {
      toast.error(t('admin.partners.createValidation', 'Name is required'));
      return;
    }

    try {
      setIsCreating(true);
      await apiClient.post('/api/referrals/partners', newPartner);
      toast.success(t('admin.partners.createSuccess', 'Partner created successfully'));
      setShowCreateDialog(false);
      setNewPartner({ name: '', email: '', default_commission_percent: 10 });
      setSelectedUser(null);
      setUserSearchQuery('');
      loadPartners();
    } catch (error) {
      logger.error('Create failed', { context: 'Partners', error: String(error) });
      const errorMessage = error instanceof Error ? error.message : 'Failed to create partner';
      toast.error(errorMessage);
    } finally {
      setIsCreating(false);
    }
  };

  const filteredPartners = partners.filter((partner) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      partner.name.toLowerCase().includes(query) ||
      partner.email.toLowerCase().includes(query)
    );
  });

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  if (isLoading && partners.length === 0) {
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
        <div className="flex items-center gap-4 mb-6">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-text-primary">
              {t('admin.partners.title', 'Referral Partners')}
            </h1>
            <p className="text-text-secondary text-sm">
              {t('admin.partners.subtitle', 'Manage affiliate and influencer partnerships')}
            </p>
          </div>
          <Button
            variant="gradientPurple"
            size="md"
            onClick={() => setShowCreateDialog(true)}
          >
            <Plus className="w-5 h-5" />
            {t('admin.partners.addNew', 'Add Partner')}
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type="text"
              placeholder={t('admin.partners.search', 'Search by name or email...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-text-muted" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PartnerStatus | 'all')}
              className="px-4 py-2 border border-border rounded-lg bg-panel text-text-primary focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">{t('admin.partners.filterAll', 'All Status')}</option>
              <option value="pending">{t('admin.partners.filterPending', 'Pending')}</option>
              <option value="approved">{t('admin.partners.filterApproved', 'Approved')}</option>
              <option value="suspended">{t('admin.partners.filterSuspended', 'Suspended')}</option>
              <option value="terminated">{t('admin.partners.filterTerminated', 'Terminated')}</option>
            </select>
          </div>
        </div>

        {/* Create Dialog */}
        {showCreateDialog && (
          <div className="bg-panel p-6 rounded-xl shadow-lg mb-6 border border-border">
            <h3 className="text-lg font-semibold text-text-primary mb-4">
              {t('admin.partners.createTitle', 'Create New Partner')}
            </h3>

            {/* User Search */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-text-secondary mb-1">
                {t('admin.partners.selectUser', 'Select Registered User')} *
              </label>

              {selectedUser ? (
                // Selected user display
                <div className="flex items-center justify-between p-3 bg-green-500/10 border border-green-500/20 rounded-lg">
                  <div className="flex items-center gap-3">
                    <UserCheck className="w-5 h-5 text-green-600 dark:text-green-400" />
                    <div>
                      <p className="font-medium text-text-primary">
                        {selectedUser.display_name || selectedUser.email.split('@')[0]}
                      </p>
                      <p className="text-sm text-text-muted">{selectedUser.email}</p>
                    </div>
                  </div>
                  <button
                    onClick={handleClearUser}
                    className="p-1 hover:bg-green-500/10 rounded transition-colors"
                  >
                    <X className="w-4 h-4 text-text-muted" />
                  </button>
                </div>
              ) : (
                // User search input
                <div className="relative" ref={dropdownRef}>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                    <input
                      type="text"
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      onFocus={() => userSearchResults.length > 0 && setShowUserDropdown(true)}
                      className="w-full pl-10 pr-10 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                      placeholder={t('admin.partners.searchUser', 'Search by email or name...')}
                    />
                    {isSearchingUsers && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted animate-spin" />
                    )}
                  </div>

                  {/* Search Results Dropdown */}
                  {showUserDropdown && userSearchResults.length > 0 && (
                    <div className="absolute z-10 w-full mt-1 bg-panel border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto">
                      {userSearchResults.map((user) => (
                        <button
                          key={user.id}
                          onClick={() => handleSelectUser(user)}
                          className="w-full px-4 py-3 text-left hover:bg-highlight-hover flex items-center justify-between border-b border-border last:border-0"
                        >
                          <div>
                            <p className="font-medium text-text-primary">
                              {user.display_name || user.email.split('@')[0]}
                            </p>
                            <p className="text-sm text-text-muted">{user.email}</p>
                          </div>
                          {user.is_partner && (
                            <span className="text-xs px-2 py-1 bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-full">
                              Already Partner
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {showUserDropdown && userSearchQuery.length >= 2 && userSearchResults.length === 0 && !isSearchingUsers && (
                    <div className="absolute z-10 w-full mt-1 bg-panel border border-border rounded-lg shadow-lg p-4 text-center text-text-muted">
                      {t('admin.partners.noUsersFound', 'No users found')}
                    </div>
                  )}
                </div>
              )}
              <p className="mt-1 text-xs text-text-muted">
                {t('admin.partners.userMustRegister', 'User must be registered in the app first')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.partners.name', 'Partner Name')} *
                </label>
                <input
                  type="text"
                  value={newPartner.name}
                  onChange={(e) => setNewPartner({ ...newPartner, name: e.target.value })}
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                  placeholder="Partner name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.partners.commission', 'Commission %')}
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={newPartner.default_commission_percent}
                  onChange={(e) =>
                    setNewPartner({
                      ...newPartner,
                      default_commission_percent: Number(e.target.value),
                    })
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg bg-surface text-text-primary focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowCreateDialog(false);
                  setSelectedUser(null);
                  setUserSearchQuery('');
                  setNewPartner({ name: '', email: '', default_commission_percent: 10 });
                }}
                className="px-4 py-2 text-text-secondary hover:bg-highlight-hover rounded-lg transition-colors"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <Button
                variant="gradientPurple"
                size="md"
                onClick={handleCreate}
                disabled={isCreating || !selectedUser}
                isLoading={isCreating}
              >
                {isCreating ? t('common.creating', 'Creating...') : t('common.create', 'Create')}
              </Button>
            </div>
          </div>
        )}

        {/* Partners List */}
        {filteredPartners.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Users className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-lg text-text-secondary mb-2">
              {t('admin.partners.noPartners', 'No partners found')}
            </p>
            <p className="text-sm text-text-muted">
              {t('admin.partners.noPartnersDesc', 'Create your first referral partner to get started')}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredPartners.map((partner) => (
              <div
                key={partner.id}
                className="bg-panel p-4 rounded-xl border border-border hover:border-purple-500/50 transition-all"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold text-text-primary">
                        {partner.name}
                      </h3>
                      <StatusBadge status={partner.status} />
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm text-text-muted">
                      <span className="flex items-center gap-1">
                        <Mail className="w-4 h-4" />
                        {partner.email}
                      </span>
                      <span className="flex items-center gap-1">
                        <DollarSign className="w-4 h-4" />
                        {partner.default_commission_percent}% commission
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {new Date(partner.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="mt-2 flex gap-4 text-sm">
                      <span className="text-green-600 dark:text-green-400">
                        Earned: {formatCurrency(partner.total_earned)}
                      </span>
                      <span className="text-cyan-600 dark:text-cyan-400">
                        Pending: {formatCurrency(partner.pending_balance)}
                      </span>
                      <span className="text-text-muted">
                        Paid: {formatCurrency(partner.total_paid)}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => router.push(`/admin/partners/${partner.id}`)}
                      className="flex items-center gap-1 px-3 py-2 text-sm text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                      {t('common.view', 'View')}
                    </button>
                    {partner.status === 'pending' && (
                      <button
                        onClick={() => handleApprove(partner.id)}
                        className="flex items-center gap-1 px-3 py-2 text-sm text-green-600 dark:text-green-400 hover:bg-green-500/10 rounded-lg transition-colors"
                      >
                        <CheckCircle className="w-4 h-4" />
                        {t('common.approve', 'Approve')}
                      </button>
                    )}
                    {partner.status === 'approved' && (
                      <button
                        onClick={() => handleSuspend(partner.id)}
                        className="flex items-center gap-1 px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                        {t('common.suspend', 'Suspend')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Loading overlay */}
        {isLoading && partners.length > 0 && (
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

export default function PartnersListPage() {
  return (
    <AdminGuard>
      <PartnersListContent />
    </AdminGuard>
  );
}
