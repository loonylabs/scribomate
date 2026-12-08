'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, BarChart2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { useAuth } from '@/lib/contexts/AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';

interface Book {
  id: string;
  title: string;
}

interface CostRow {
  module: string;
  operation_type: string;
  total_credits: number;
  total_cost_dollars: number;
}

interface BooksApiResponse {
  data: Book[];
}

interface CostAnalysisApiResponse {
  data: CostRow[];
}

const formatCredits = (credits: number): string => {
  if (credits >= 1_000_000) return `${(credits / 1_000_000).toFixed(2)}M`;
  if (credits >= 1_000) return `${(credits / 1_000).toFixed(1)}K`;
  return credits.toString();
};

const formatOperationType = (type: string): string => {
  const labels: Record<string, string> = {
    llm_call: 'LLM Call',
    tts: 'Text-to-Speech',
    image_gen: 'Image Generation',
    pdf_export: 'PDF Export',
    other: 'Other',
  };
  return labels[type] || type;
};

function CostAnalysisContent() {
  const { t } = useTranslation();
  const { session } = useAuth();

  const [books, setBooks] = useState<Book[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [rows, setRows] = useState<CostRow[] | null>(null);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load books list
  useEffect(() => {
    if (!session?.access_token) return;

    const fetchBooks = async () => {
      try {
        const result = await apiClient.get<BooksApiResponse>('/api/books?limit=200&sort=recent');
        setBooks(result.data || []);
      } catch (err) {
        logger.error('Failed to fetch books', { context: 'CostAnalysisPage', error: String(err) });
      } finally {
        setLoadingBooks(false);
      }
    };

    fetchBooks();
  }, [session?.access_token]);

  // Load cost data when book changes
  useEffect(() => {
    if (!selectedBookId) {
      setRows(null);
      return;
    }

    const fetchCosts = async () => {
      try {
        setLoadingData(true);
        setError(null);
        const result = await apiClient.get<CostAnalysisApiResponse>(
          `/api/books/${selectedBookId}/cost-analysis`
        );
        setRows(result.data || []);
      } catch (err) {
        logger.error('Failed to fetch cost analysis', {
          context: 'CostAnalysisPage',
          error: String(err),
        });
        setError(err instanceof Error ? err.message : 'Failed to load cost analysis');
        setRows(null);
      } finally {
        setLoadingData(false);
      }
    };

    fetchCosts();
  }, [selectedBookId]);

  const totalCredits = useMemo(
    () => rows?.reduce((sum, r) => sum + (r.total_credits || 0), 0) ?? 0,
    [rows]
  );

  const byModule = useMemo(() => {
    const acc: Record<string, number> = {};
    rows?.forEach((r) => {
      acc[r.module] = (acc[r.module] || 0) + (r.total_credits || 0);
    });
    return acc;
  }, [rows]);

  const byOperation = useMemo(() => {
    const acc: Record<string, number> = {};
    rows?.forEach((r) => {
      acc[r.operation_type] = (acc[r.operation_type] || 0) + (r.total_credits || 0);
    });
    return acc;
  }, [rows]);

  return (
    <ScreenLayout>
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <BarChart2 className="w-7 h-7 text-text-secondary" />
            <h1 className="text-3xl font-bold text-text-primary">
              {t('settings.billing.costAnalysis.title', 'Cost Analysis')}
            </h1>
          </div>
          <p className="text-text-secondary">
            {t(
              'settings.billing.costAnalysis.desc',
              'Analyze AI costs per book and module'
            )}
          </p>
        </div>

        {/* Book selector */}
        <div className="mb-8">
          <label className="block text-sm font-semibold text-text-secondary mb-2">
            {t('settings.costAnalysis.selectBook', 'Select a book')}
          </label>
          {loadingBooks ? (
            <div className="flex items-center gap-2 text-text-muted text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading books...
            </div>
          ) : (
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              className="w-full max-w-md bg-panel border border-border rounded-lg px-3 py-2 text-text-primary text-sm focus:outline-none focus:border-violet-500/30"
            >
              <option value="">
                {t('settings.costAnalysis.choosePlaceholder', '— Choose a book —')}
              </option>
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title || 'Untitled'}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Loading state */}
        {loadingData && (
          <div className="flex items-center gap-3 text-text-secondary">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Loading cost data...</span>
          </div>
        )}

        {/* Error state */}
        {error && (
          <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-500">
            {error}
          </div>
        )}

        {/* Empty state — book selected but no data */}
        {!loadingData && !error && rows !== null && rows.length === 0 && (
          <div className="bg-panel border border-border rounded-xl p-8 text-center">
            <p className="text-text-muted text-sm">
              {t(
                'settings.costAnalysis.noData',
                'No cost data found for this book. Make sure you have used AI features with this book selected.'
              )}
            </p>
          </div>
        )}

        {/* Results */}
        {!loadingData && rows && rows.length > 0 && (
          <div className="space-y-6">
            {/* Total credits card */}
            <div className="bg-panel border border-border rounded-xl p-5">
              <p className="text-sm text-text-secondary mb-1">
                {t('settings.costAnalysis.totalCredits', 'Total Credits Used')}
              </p>
              <p className="text-3xl font-bold text-violet-500">{formatCredits(totalCredits)}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* By Module */}
              <div className="bg-panel border border-border rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-border">
                  <h2 className="text-sm font-semibold text-text-primary">
                    {t('settings.costAnalysis.byModule', 'By Module (Where?)')}
                  </h2>
                </div>
                <table className="w-full">
                  <tbody className="divide-y divide-border">
                    {Object.entries(byModule)
                      .sort(([, a], [, b]) => b - a)
                      .map(([module, credits]) => (
                        <tr key={module} className="hover:bg-highlight-hover/50">
                          <td className="px-5 py-3 text-sm text-text-primary">{module}</td>
                          <td className="px-5 py-3 text-sm text-right font-mono text-violet-500">
                            {formatCredits(credits)}
                          </td>
                          <td className="px-5 py-3 text-sm text-right text-text-muted w-16">
                            {totalCredits > 0
                              ? `${Math.round((credits / totalCredits) * 100)}%`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              {/* By Operation Type */}
              <div className="bg-panel border border-border rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-border">
                  <h2 className="text-sm font-semibold text-text-primary">
                    {t('settings.costAnalysis.byOperation', 'By Technology (What?)')}
                  </h2>
                </div>
                <table className="w-full">
                  <tbody className="divide-y divide-border">
                    {Object.entries(byOperation)
                      .sort(([, a], [, b]) => b - a)
                      .map(([opType, credits]) => (
                        <tr key={opType} className="hover:bg-highlight-hover/50">
                          <td className="px-5 py-3 text-sm text-text-primary">
                            {formatOperationType(opType)}
                          </td>
                          <td className="px-5 py-3 text-sm text-right font-mono text-violet-500">
                            {formatCredits(credits)}
                          </td>
                          <td className="px-5 py-3 text-sm text-right text-text-muted w-16">
                            {totalCredits > 0
                              ? `${Math.round((credits / totalCredits) * 100)}%`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Detail table */}
            <div className="bg-panel border border-border rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-border">
                <h2 className="text-sm font-semibold text-text-primary">
                  {t('settings.costAnalysis.breakdown', 'Full Breakdown')}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-surface/50">
                    <tr>
                      <th className="px-5 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide">
                        Module
                      </th>
                      <th className="px-5 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide">
                        Operation
                      </th>
                      <th className="px-5 py-3 text-right text-xs font-semibold text-text-secondary uppercase tracking-wide">
                        Credits
                      </th>
                      <th className="px-5 py-3 text-right text-xs font-semibold text-text-secondary uppercase tracking-wide">
                        %
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((row) => (
                      <tr key={`${row.module}-${row.operation_type}`} className="hover:bg-highlight-hover/50">
                        <td className="px-5 py-3 text-sm text-text-primary">{row.module}</td>
                        <td className="px-5 py-3 text-sm text-text-secondary">
                          {formatOperationType(row.operation_type)}
                        </td>
                        <td className="px-5 py-3 text-sm text-right font-mono text-violet-500">
                          {formatCredits(row.total_credits)}
                        </td>
                        <td className="px-5 py-3 text-sm text-right text-text-muted">
                          {totalCredits > 0
                            ? `${Math.round((row.total_credits / totalCredits) * 100)}%`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Placeholder when no book selected */}
        {!selectedBookId && !loadingBooks && (
          <div className="bg-panel border border-border rounded-xl p-12 text-center">
            <BarChart2 className="w-10 h-10 text-text-muted mx-auto mb-3" />
            <p className="text-text-muted text-sm">
              {t('settings.costAnalysis.placeholder', 'Select a book above to see its cost breakdown.')}
            </p>
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function CostAnalysisPage() {
  return (
    <BetaGuard>
      <CostAnalysisContent />
    </BetaGuard>
  );
}
