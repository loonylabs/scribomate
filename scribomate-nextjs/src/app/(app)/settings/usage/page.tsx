'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, ChevronDown, ChevronUp, Loader2, RefreshCw, Filter } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { useAuth } from '@/lib/contexts/AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface UsageLog {
  id: string;
  timestamp: string; // Backend uses 'timestamp', not 'created_at'
  operation_type: string;
  model_family: string;
  model_tier: string | null;
  endpoint: string;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number | null;
  cache_read_tokens: number | null;
  credits_deducted: number;
  module: string | null;
  action: string | null;
  actor: string | null;
}

interface UsageStats {
  total_operations: number;
  total_credits_deducted: number;
  total_input_tokens: number;
  total_output_tokens: number;
  breakdown_by_operation: Record<string, number>;
  breakdown_by_model_family: Record<string, number>;
}

interface UsageData {
  usage_logs: UsageLog[];
  stats: {
    filtered_period: UsageStats;
    all_time: UsageStats;
  };
  pagination: { total_count: number; limit: number; offset: number; has_more: boolean };
}

// Backend response wraps data in 'data' property
interface UsageApiResponse {
  data: UsageData;
}

interface Filters {
  limit: number;
  offset: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  dateFrom?: string;
  dateTo?: string;
  operationType?: string;
}

const formatContext = (log: UsageLog): React.ReactNode => {
  let contextText = '—';
  if (log.module && log.action) {
    contextText = `${log.module} > ${log.action}`;
  } else if (log.endpoint) {
    contextText = log.endpoint.replace(/^\/api\/ai\//, '').replace(/^\/api\//, '');
  }

  const actorIcon = log.actor === 'agent' ? '🤖 ' : log.actor === 'system' ? '⚙️ ' : '';
  
  return (
    <span className="flex items-center gap-1">
      {actorIcon && <span title={`Initiated by ${log.actor}`}>{actorIcon}</span>}
      <span>{contextText}</span>
    </span>
  );
};

/**
 * Usage History Screen
 * Displays user's usage logs with filtering, sorting, and pagination
 */
function UsageHistoryContent() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();

  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({
    limit: 50,
    offset: 0,
    sortBy: 'date',
    sortOrder: 'desc',
  });

  // Fetch usage data
  useEffect(() => {
    const fetchUsage = async () => {
      if (!session?.access_token) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const params = new URLSearchParams({
          limit: filters.limit.toString(),
          offset: filters.offset.toString(),
          sortBy: filters.sortBy,
          sortOrder: filters.sortOrder,
        });

        if (filters.dateFrom) params.append('dateFrom', filters.dateFrom);
        if (filters.dateTo) params.append('dateTo', filters.dateTo);
        if (filters.operationType) params.append('operationType', filters.operationType);

        const result = await apiClient.get<UsageApiResponse>(`/api/users/usage?${params}`);
        setData(result.data);
        setError(null);
      } catch (err) {
        logger.error('Failed to fetch usage', { context: 'UsageHistoryPage', error: String(err) });
        setError(err instanceof Error ? err.message : 'Failed to fetch usage history');
      } finally {
        setLoading(false);
      }
    };

    fetchUsage();
  }, [session?.access_token, filters]);

  // Handle sorting
  const handleSort = (field: string) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: field,
      sortOrder: prev.sortBy === field && prev.sortOrder === 'desc' ? 'asc' : 'desc',
      offset: 0,
    }));
  };

  // Handle pagination
  const handlePrevious = () => {
    setFilters((prev) => ({
      ...prev,
      offset: Math.max(0, prev.offset - prev.limit),
    }));
  };

  const handleNext = () => {
    if (data?.pagination.has_more) {
      setFilters((prev) => ({
        ...prev,
        offset: prev.offset + prev.limit,
      }));
    }
  };

  // Format credits for display
  const formatCredits = (credits: number) => {
    if (credits >= 1000000) return `${(credits / 1000000).toFixed(2)}M`;
    if (credits >= 1000) return `${(credits / 1000).toFixed(1)}K`;
    return credits.toString();
  };

  // Format date
  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString(i18n.language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Format operation type to user-friendly label
  const formatOperationType = (operationType: string): string => {
    const labels: Record<string, string> = {
      llm_call: t('usage.operationType.llmCall', 'LLM Call'),
      tts: t('usage.operationType.tts', 'Text-to-Speech'),
      image_gen: t('usage.operationType.imageGen', 'Image Generation'),
      pdf_export: t('usage.operationType.pdfExport', 'PDF Export'),
      other: t('usage.operationType.other', 'Other'),
    };
    return labels[operationType] || operationType;
  };

  // Format the model tier to a user-friendly label. We deliberately never
  // expose the raw model name/family — only the tier (Preiswert/Allround/
  // Premium). Retired models (tier=NULL, lifecycle rule #10) and non-LLM
  // operations render an empty cell.
  const formatModelTier = (tier: string | null): string => {
    const tierLabels: Record<string, string> = {
      superBudget: t('usage.tier.superBudget', 'Budget'),
      allround: t('usage.tier.allround', 'Allround'),
      premium: t('usage.tier.premium', 'Premium'),
    };
    return (tier && tierLabels[tier]) || '—';
  };

  // Loading state
  if (loading && !data) {
    return (
      <ScreenLayout>
        <div className="max-w-7xl mx-auto px-4 py-8">
          <h1 className="text-3xl font-bold text-text-primary mb-2">
            {t('settings.usageHistory', 'Usage History')}
          </h1>
          <div className="flex items-center gap-3 mt-8">
            <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
            <span className="text-text-secondary">Loading usage history...</span>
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
            {t('settings.usageHistory', 'Usage History')}
          </h1>

          <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-6 text-center">
            <p className="text-red-500 font-semibold mb-4">
              {t('settings.usageHistoryError', 'Failed to load usage history')}
            </p>
            <p className="text-red-500 dark:text-red-400 text-sm mb-6">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold transition-colors"
            >
              {t('common.tryAgain', 'Try Again')}
            </button>
          </div>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-primary mb-2">
            {t('settings.usageHistory', 'Usage History')}
          </h1>
          <p className="text-text-secondary">
            {t('settings.usageHistoryDesc', 'Track your AI credit usage and operations')}
          </p>
        </div>

        {data && (
          <>
            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <div className="bg-panel p-4 rounded-xl border border-border">
                <p className="text-sm text-text-secondary mb-1">Total Requests</p>
                <p className="text-2xl font-bold text-text-primary">
                  {data.stats.all_time.total_operations}
                </p>
              </div>
              <div className="bg-panel p-4 rounded-xl border border-border">
                <p className="text-sm text-text-secondary mb-1">Total Credits Used</p>
                <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">
                  {formatCredits(data.stats.all_time.total_credits_deducted)}
                </p>
              </div>
              <div className="bg-panel p-4 rounded-xl border border-border">
                <p className="text-sm text-text-secondary mb-1">Period Requests</p>
                <p className="text-2xl font-bold text-text-primary">
                  {data.stats.filtered_period.total_operations}
                </p>
              </div>
              <div className="bg-panel p-4 rounded-xl border border-border">
                <p className="text-sm text-text-secondary mb-1">Period Credits</p>
                <p className="text-2xl font-bold text-cyan-600 dark:text-cyan-400">
                  {formatCredits(data.stats.filtered_period.total_credits_deducted)}
                </p>
              </div>
            </div>

            {/* Usage Table */}
            <div className="bg-panel rounded-xl border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-surface/50">
                    <tr>
                      <th
                        className="px-4 py-3 text-left text-sm font-semibold text-text-secondary cursor-pointer hover:bg-highlight-hover"
                        onClick={() => handleSort('date')}
                      >
                        <div className="flex items-center gap-1">
                          Date
                          {filters.sortBy === 'date' &&
                            (filters.sortOrder === 'desc' ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronUp className="w-4 h-4" />
                            ))}
                        </div>
                      </th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-text-secondary">
                        Operation
                      </th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-text-secondary">
                        {t('usage.columnModelTier', 'Model Tier')}
                      </th>
                      <th className="px-4 py-3 text-left text-sm font-semibold text-text-secondary">
                        Context
                      </th>
                      <th className="hidden lg:table-cell px-4 py-3 text-right text-sm font-semibold text-text-secondary">
                        Reasoning
                      </th>
                      <th className="hidden lg:table-cell px-4 py-3 text-right text-sm font-semibold text-text-secondary">
                        Cache
                      </th>
                      <th
                        className="px-4 py-3 text-right text-sm font-semibold text-text-secondary cursor-pointer hover:bg-highlight-hover"
                        onClick={() => handleSort('credits_deducted')}
                      >
                        <div className="flex items-center justify-end gap-1">
                          Credits
                          {filters.sortBy === 'credits_deducted' &&
                            (filters.sortOrder === 'desc' ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronUp className="w-4 h-4" />
                            ))}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.usage_logs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-text-muted">
                          No usage history found
                        </td>
                      </tr>
                    ) : (
                      data.usage_logs.map((log) => (
                        <tr key={log.id} className="hover:bg-highlight-hover/50">
                          <td className="px-4 py-3 text-sm text-text-secondary">
                            {formatDate(log.timestamp)}
                          </td>
                          <td className="px-4 py-3 text-sm text-text-primary">
                            {formatOperationType(log.operation_type)}
                          </td>
                          <td className="px-4 py-3 text-sm text-text-secondary">
                            {formatModelTier(log.model_tier)}
                          </td>
                          <td className="px-4 py-3 text-sm text-text-muted max-w-[200px] break-words">
                            {formatContext(log)}
                          </td>
                          <td className="hidden lg:table-cell px-4 py-3 text-sm text-right font-mono">
                            {log.reasoning_tokens && log.output_tokens ? (
                              <span className="text-amber-600 dark:text-amber-400">
                                {Math.round((log.reasoning_tokens / (log.output_tokens + log.reasoning_tokens)) * 100)}%
                              </span>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                          <td className="hidden lg:table-cell px-4 py-3 text-sm text-right font-mono">
                            {log.cache_read_tokens && log.input_tokens ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                {Math.round((log.cache_read_tokens / log.input_tokens) * 100)}%
                              </span>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-sm text-right font-mono text-purple-600 dark:text-purple-400">
                            {formatCredits(log.credits_deducted)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {data.pagination.total_count > 0 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                  <span className="text-sm text-text-secondary">
                    Showing {filters.offset + 1} - {Math.min(filters.offset + filters.limit, data.pagination.total_count)} of{' '}
                    {data.pagination.total_count}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={handlePrevious}
                      disabled={filters.offset === 0}
                      className="px-3 py-1 text-sm rounded border border-border disabled:opacity-50 disabled:cursor-not-allowed hover:bg-highlight-hover"
                    >
                      Previous
                    </button>
                    <button
                      onClick={handleNext}
                      disabled={!data.pagination.has_more}
                      className="px-3 py-1 text-sm rounded border border-border disabled:opacity-50 disabled:cursor-not-allowed hover:bg-highlight-hover"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function UsageHistoryPage() {
  return (
    <BetaGuard>
      <UsageHistoryContent />
    </BetaGuard>
  );
}
