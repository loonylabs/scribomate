'use client';

/**
 * Admin Beta Users Management Page
 *
 * Features:
 * - List all users with their beta access status
 * - Filter by status (pending/approved/all)
 * - Search by email or display name
 * - Approve individual users
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  Search,
  Shield,
  CheckCircle,
  Clock,
  UserCheck,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { logger } from '@/lib/logging';
import { cn } from '@/lib/utils';

interface BetaUser {
  id: string;
  email: string;
  display_name: string | null;
  account_status: string;
  role: string;
  created_at: string;
}

interface BetaUsersResponse {
  data: BetaUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

type StatusFilter = 'all' | 'pending' | 'approved';

function StatusBadge({ status }: { status: string }) {
  const isPending = status === 'pending';
  return (
    <span
      className={cn(
        'px-2 py-1 rounded-full text-xs font-medium flex items-center gap-1',
        isPending
          ? 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400'
          : 'bg-green-500/10 text-green-600 dark:text-green-400'
      )}
    >
      {isPending ? <Clock className="w-3 h-3" /> : <CheckCircle className="w-3 h-3" />}
      {isPending ? 'Pending' : 'Approved'}
    </span>
  );
}

function RoleBadge({ role }: { role: string }) {
  if (role === 'user') return null;
  return (
    <span className="px-2 py-1 rounded-full text-xs font-medium bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center gap-1">
      <Shield className="w-3 h-3" />
      {role}
    </span>
  );
}

function BetaUsersContent() {
  const { t } = useTranslation();
  const toast = useToast();
  const { confirmAsync: confirm } = useConfirmDialog();

  const [users, setUsers] = useState<BetaUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      setIsLoading(true);

      const params = new URLSearchParams();
      params.set('status', statusFilter);
      params.set('page', String(page));
      params.set('limit', '20');
      if (searchQuery.length >= 2) {
        params.set('q', searchQuery);
      }

      const response = await apiClient.get<BetaUsersResponse>(
        `/api/admin/beta-users?${params.toString()}`
      );

      setUsers(response.data || []);
      setTotalPages(response.pagination?.totalPages || 1);
      setTotal(response.pagination?.total || 0);
    } catch (error) {
      logger.error('Failed to load beta users', { context: 'AdminBetaUsers', error: String(error) });
      toast.error(t('admin.betaUsers.loadError', 'Failed to load users'));
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, searchQuery, page, t, toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  // Reset page when filter/search changes
  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery]);

  const handleApprove = useCallback(async (user: BetaUser) => {
    const confirmed = await confirm({
      title: t('admin.betaUsers.approveTitle', 'Approve User'),
      message: t('admin.betaUsers.approveMessage', {
        email: user.email,
        defaultValue: `Approve beta access for ${user.email}?`,
      }),
      confirmText: t('admin.betaUsers.approve', 'Approve'),
    });

    if (!confirmed) return;

    try {
      setApprovingId(user.id);

      await apiClient.patch(`/api/admin/beta-users/${user.id}`, {
        accountStatus: 'approved',
      });

      toast.success(t('admin.betaUsers.approveSuccess', {
        email: user.email,
        defaultValue: `${user.email} approved for beta access`,
      }));

      // Refresh list
      await loadUsers();
    } catch (error) {
      logger.error('Failed to approve user', { context: 'AdminBetaUsers', error: String(error) });
      toast.error(t('admin.betaUsers.approveError', 'Failed to approve user'));
    } finally {
      setApprovingId(null);
    }
  }, [confirm, loadUsers, t, toast]);

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const filterTabs: { key: StatusFilter; label: string }[] = [
    { key: 'pending', label: t('admin.betaUsers.filterPending', 'Pending') },
    { key: 'approved', label: t('admin.betaUsers.filterApproved', 'Approved') },
    { key: 'all', label: t('admin.betaUsers.filterAll', 'All') },
  ];

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-4xl relative z-10">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-cyan-600 dark:from-purple-400 dark:via-pink-400 dark:to-cyan-400 bg-clip-text text-transparent">
            {t('admin.betaUsers.title', 'Beta Users')}
          </h1>
          <p className="text-text-secondary text-sm mt-1">
            {t('admin.betaUsers.subtitle', 'Manage beta access for registered users')}
            {total > 0 && ` (${total})`}
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          {/* Status Filter Tabs */}
          <div className="flex gap-1 bg-panel rounded-lg p-1 border border-border">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  'px-3 py-1.5 rounded-md text-sm font-medium transition-all',
                  statusFilter === tab.key
                    ? 'bg-purple-500/20 text-purple-600 dark:text-purple-400'
                    : 'text-text-secondary hover:text-text-primary hover:bg-highlight-hover'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder={t('admin.betaUsers.searchPlaceholder', 'Search by email or name...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-panel border border-border rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            />
          </div>
        </div>

        {/* User List */}
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-text-muted" />
          </div>
        ) : users.length === 0 ? (
          <div className="text-center py-12">
            <UserCheck className="w-12 h-12 mx-auto mb-4 text-text-muted opacity-50" />
            <p className="text-text-secondary">
              {statusFilter === 'pending'
                ? t('admin.betaUsers.noPending', 'No pending users')
                : t('admin.betaUsers.noUsers', 'No users found')}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {users.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between p-4 bg-panel rounded-xl border border-border hover:border-purple-500/30 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-medium text-text-primary truncate">
                      {user.email}
                    </p>
                    <RoleBadge role={user.role} />
                  </div>
                  <div className="flex items-center gap-3 text-xs text-text-muted">
                    {user.display_name && (
                      <span>{user.display_name}</span>
                    )}
                    <span>{formatDate(user.created_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 ml-4">
                  <StatusBadge status={user.account_status} />

                  {user.account_status === 'pending' && (
                    <Button
                      variant="cta"
                      size="sm"
                      onClick={() => handleApprove(user)}
                      disabled={approvingId === user.id}
                    >
                      {approvingId === user.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle className="w-4 h-4" />
                      )}
                      {t('admin.betaUsers.approve', 'Approve')}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex justify-center gap-2 mt-6">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
            >
              {t('common.previous', 'Previous')}
            </Button>
            <span className="flex items-center px-3 text-sm text-text-secondary">
              {page} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
            >
              {t('common.next', 'Next')}
            </Button>
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function BetaUsersPage() {
  return (
    <AdminGuard>
      <BetaUsersContent />
    </AdminGuard>
  );
}
