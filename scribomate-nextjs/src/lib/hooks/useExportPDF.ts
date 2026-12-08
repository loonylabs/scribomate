/**
 * useExportPDF Hook
 *
 * Manages PDF export state, API calls, Realtime subscription, and error handling.
 * Provides a complete interface for PDF export functionality.
 *
 * @since PDF Export Feature v1.0
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError, parseApiErrorBody } from '@/lib/api/parseApiError';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Export job status type
 */
export type ExportStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

/**
 * Export job interface
 */
export interface ExportJob {
  id: string;
  bookId: string;
  userId: string;
  status: ExportStatus;
  fileUrl?: string;
  fileSizeBytes?: number;
  processingDurationMs?: number;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
  startedAt?: string;
  /** When this export expires (ISO date string) */
  expiresAt?: string;
  /** Credits deducted for this export */
  creditsDeducted?: number;
  /** Cost in dollars for this export */
  costDollars?: number;
}

/**
 * Hook options
 */
export interface UseExportPDFOptions {
  /** Callback when export job completes (success or error) */
  onJobComplete?: (job: ExportJob) => void;
}

/**
 * Hook return type
 */
export interface UseExportPDFReturn {
  exportPDF: (languageOverride?: string) => Promise<string>;
  jobStatus: ExportJob | null;
  isLoading: boolean;
  error: string | null;
  downloadUrl: string | null;
  viewMediaRef: MediaRef | null;
  retryExport: () => Promise<string>;
  clearError: () => void;
  // History fields
  exists: boolean;
  contentChanged: boolean;
  lastExportedAt: string | null;
  isChecking: boolean;
  /** Refresh history data. Pass true to force bypass cache */
  refreshHistory: (forceRefresh?: boolean) => Promise<void>;
}

/**
 * localStorage key factory
 */
const getStorageKey = (bookId: string) => `export_job_${bookId}`;

/**
 * Cache key for export history
 */
const getHistoryCacheKey = (bookId: string) => `export_history_cache_${bookId}`;

/**
 * Cache TTL in milliseconds (30 seconds)
 */
const HISTORY_CACHE_TTL = 30 * 1000;

/**
 * Debounce interval for history checks (5 seconds)
 */
const HISTORY_CHECK_DEBOUNCE = 5 * 1000;

/**
 * Global debounce tracker - tracks last check time per bookId
 * Using module-level Map to persist across re-mounts
 */
const lastHistoryCheckTime = new Map<string, number>();

/**
 * Cached history data interface
 */
interface CachedHistoryData {
  exists: boolean;
  contentChanged: boolean;
  lastExportedAt: string | null;
  downloadUrl: string | null;
  timestamp: number;
}

/**
 * Get cached history data if valid (within TTL)
 */
function getCachedHistory(bookId: string): CachedHistoryData | null {
  try {
    const cached = localStorage.getItem(getHistoryCacheKey(bookId));
    if (!cached) return null;

    const data: CachedHistoryData = JSON.parse(cached);
    const now = Date.now();

    // Check if cache is still valid
    if (now - data.timestamp < HISTORY_CACHE_TTL) {
      return data;
    }

    // Cache expired, remove it
    localStorage.removeItem(getHistoryCacheKey(bookId));
    return null;
  } catch {
    return null;
  }
}

/**
 * Set cached history data
 */
function setCachedHistory(bookId: string, data: Omit<CachedHistoryData, 'timestamp'>): void {
  try {
    const cacheData: CachedHistoryData = {
      ...data,
      timestamp: Date.now(),
    };
    localStorage.setItem(getHistoryCacheKey(bookId), JSON.stringify(cacheData));
  } catch {
    // Ignore localStorage errors
  }
}

/**
 * Check if history check is debounced
 */
function isHistoryCheckDebounced(bookId: string): boolean {
  const lastCheck = lastHistoryCheckTime.get(bookId);
  if (!lastCheck) return false;
  return Date.now() - lastCheck < HISTORY_CHECK_DEBOUNCE;
}

/**
 * Mark history check as executed
 */
function markHistoryCheckExecuted(bookId: string): void {
  lastHistoryCheckTime.set(bookId, Date.now());
}

/**
 * Global debounce tracker for stored job checks
 * Tracks last check time per bookId
 */
const lastStoredJobCheckTime = new Map<string, number>();

/**
 * Check if stored job check is debounced
 */
function isStoredJobCheckDebounced(bookId: string): boolean {
  const lastCheck = lastStoredJobCheckTime.get(bookId);
  if (!lastCheck) return false;
  return Date.now() - lastCheck < HISTORY_CHECK_DEBOUNCE;
}

/**
 * Mark stored job check as executed
 */
function markStoredJobCheckExecuted(bookId: string): void {
  lastStoredJobCheckTime.set(bookId, Date.now());
}

/**
 * useExportPDF Hook
 *
 * @param bookId - UUID of the book to export
 * @param options - Optional configuration including callbacks
 * @returns Export state and control functions
 */
export function useExportPDF(bookId: string, options?: UseExportPDFOptions): UseExportPDFReturn {
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const { onJobComplete } = options ?? {};

  // Store callback in ref to avoid effect re-runs when callback reference changes
  const onJobCompleteRef = useRef(onJobComplete);
  useEffect(() => {
    onJobCompleteRef.current = onJobComplete;
  }, [onJobComplete]);

  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<ExportJob | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [viewMediaRef, setViewMediaRef] = useState<MediaRef | null>(null);

  // History state
  const [exists, setExists] = useState(false);
  const [contentChanged, setContentChanged] = useState(false);
  const [lastExportedAt, setLastExportedAt] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(true);

  const realtimeChannel = useRef<RealtimeChannel | null>(null);
  const pollingInterval = useRef<NodeJS.Timeout | null>(null);
  const isMounted = useRef(true);
  // Track jobs for which we've already triggered the completion callback
  // Prevents duplicate toasts when component re-mounts with existing completed job
  const completedCallbackTriggered = useRef<Set<string>>(new Set());

  /**
   * Track mounted state
   */
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  /**
   * Check export history (existing export and content changes)
   * Uses caching and debouncing to prevent excessive API calls on re-mounts
   *
   * @param forceRefresh - If true, bypasses cache and debounce (use sparingly)
   */
  const checkExportHistory = useCallback(async (forceRefresh = false) => {
    // Check debounce first (unless force refresh)
    if (!forceRefresh && isHistoryCheckDebounced(bookId)) {
      logger.debug('History check debounced', { context: 'useExportPDF', metadata: { bookId } });
      return;
    }

    // Check cache (unless force refresh)
    if (!forceRefresh) {
      const cached = getCachedHistory(bookId);
      if (cached) {
        // If cache shows export exists but has no download URL, we need to refresh
        // This handles expired signed URLs that were cached
        if (cached.exists && !cached.downloadUrl) {
          logger.debug('Cache has exists=true but no downloadUrl, forcing refresh', {
            context: 'useExportPDF',
            metadata: { bookId },
          });
          // Clear invalid cache and continue to API call
          localStorage.removeItem(getHistoryCacheKey(bookId));
        } else {
          logger.debug('Using cached history', { context: 'useExportPDF', metadata: { bookId } });
          if (isMounted.current) {
            setExists(cached.exists);
            setLastExportedAt(cached.lastExportedAt);
            setContentChanged(cached.contentChanged);
            if (cached.downloadUrl) {
              setDownloadUrl(cached.downloadUrl);
            }
            setIsChecking(false);
          }
          return;
        }
      }
    }

    // Mark this check as executed for debouncing
    markHistoryCheckExecuted(bookId);

    if (isMounted.current) {
      setIsChecking(true);
    }

    try {
      const response = await apiFetch(`/api/exports/history/${bookId}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (isMounted.current) {
        const hasExport = data.lastExport?.id ? true : false;
        const exportedAt = data.lastExport?.completed_at || null;
        const downloadUrlValue = hasExport && data.downloadUrl ? data.downloadUrl : null;
        const viewMediaRefValue: MediaRef | null = hasExport && data.viewMediaRef ? data.viewMediaRef : null;

        setExists(hasExport);
        setLastExportedAt(exportedAt);
        setContentChanged(data.contentChanged);

        // Set download URL if export exists
        if (downloadUrlValue) {
          setDownloadUrl(downloadUrlValue);
        }
        if (viewMediaRefValue) {
          setViewMediaRef(viewMediaRefValue);
        }

        // Cache the result
        setCachedHistory(bookId, {
          exists: hasExport,
          contentChanged: data.contentChanged,
          lastExportedAt: exportedAt,
          downloadUrl: downloadUrlValue,
        });

        setIsChecking(false);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to check export history';
      logger.error('History check error', { context: 'useExportPDF', error: errorMessage });

      if (isMounted.current) {
        // On error, assume content changed to allow new export
        setExists(false);
        setContentChanged(true);
        setIsChecking(false);
      }
    }
  }, [bookId]);

  /**
   * Initialize: Check export history on mount
   */
  useEffect(() => {
    checkExportHistory();
  }, [checkExportHistory]);

  /**
   * Initialize: Check for existing ACTIVE job in localStorage
   * Only restore jobs that are still PENDING/PROCESSING - don't subscribe to completed jobs
   * Uses debouncing to prevent excessive API calls on re-mounts
   */
  useEffect(() => {
    // Check debounce first
    if (isStoredJobCheckDebounced(bookId)) {
      logger.debug('Stored job check debounced', { context: 'useExportPDF', metadata: { bookId } });
      return;
    }

    const storageKey = getStorageKey(bookId);
    const stored = localStorage.getItem(storageKey);

    if (stored) {
      try {
        const { jobId: storedJobId, createdAt } = JSON.parse(stored);
        const oneHourAgo = Date.now() - 60 * 60 * 1000;

        // If job is less than 1 hour old, check if it's still active before restoring
        if (new Date(createdAt).getTime() > oneHourAgo) {
          // Mark as executed for debouncing
          markStoredJobCheckExecuted(bookId);

          // Fetch job status to see if we should restore it
          apiFetch(`/api/exports/${storedJobId}`)
            .then((res) => res.json())
            .then((data) => {
              if (data.success && data.job) {
                const status = data.job.status;
                if (status === 'PENDING' || status === 'PROCESSING') {
                  // Job is still active - restore and subscribe
                  setJobId(storedJobId);
                  setJobStatus(data.job);
                } else {
                  // Job is already completed/errored - just update UI state, don't subscribe
                  // This prevents duplicate toasts
                  if (status === 'COMPLETED' && data.job.fileUrl) {
                    setDownloadUrl(data.job.fileUrl);
                    setExists(true);
                    setContentChanged(false);
                    setLastExportedAt(data.job.completedAt);
                  }
                  // Clear localStorage - job is done
                  localStorage.removeItem(storageKey);
                }
              } else {
                // Job not found - clear localStorage
                localStorage.removeItem(storageKey);
              }
            })
            .catch(() => {
              // On error, clear localStorage
              localStorage.removeItem(storageKey);
            });
        } else {
          // Expired, clear storage
          localStorage.removeItem(storageKey);
        }
      } catch (err) {
        logger.error('Failed to parse stored job', { context: 'useExportPDF', error: String(err) });
        localStorage.removeItem(storageKey);
      }
    }
  }, [bookId]);

  /**
   * Subscribe to Realtime updates when jobId changes
   */
  useEffect(() => {
    if (!jobId) return;

    const supabase = createClient();

    // Subscribe to sys_jobs_export table updates
    const channel = supabase
      .channel(`export_job_${jobId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sys_jobs_export',
          filter: `id=eq.${jobId}`,
        },
        (payload) => {
          // TODO(tech-debt): Type realtime payload properly (requires mapping null→undefined, string→ExportStatus)
          logger.debug('Realtime update', { context: 'useExportPDF', metadata: { status: (payload.new as any)?.status } });

          const updatedJob = payload.new as any;

          setJobStatus({
            id: updatedJob.id,
            bookId: updatedJob.book_id,
            userId: updatedJob.user_id,
            status: updatedJob.status,
            fileUrl: updatedJob.file_url,
            fileSizeBytes: updatedJob.file_size_bytes,
            processingDurationMs: updatedJob.processing_duration_ms,
            errorMessage: updatedJob.error_message,
            createdAt: updatedJob.created_at,
            completedAt: updatedJob.completed_at,
            startedAt: updatedJob.started_at,
            expiresAt: updatedJob.expires_at,
            creditsDeducted: updatedJob.credits_deducted,
            costDollars: updatedJob.cost_dollars,
          });

          // Build the job object for callback
          const completedJob: ExportJob = {
            id: updatedJob.id,
            bookId: updatedJob.book_id,
            userId: updatedJob.user_id,
            status: updatedJob.status,
            fileUrl: updatedJob.file_url,
            fileSizeBytes: updatedJob.file_size_bytes,
            processingDurationMs: updatedJob.processing_duration_ms,
            errorMessage: updatedJob.error_message,
            createdAt: updatedJob.created_at,
            completedAt: updatedJob.completed_at,
            startedAt: updatedJob.started_at,
            expiresAt: updatedJob.expires_at,
            creditsDeducted: updatedJob.credits_deducted,
            costDollars: updatedJob.cost_dollars,
          };

          // Extract download URL if COMPLETED
          if (updatedJob.status === 'COMPLETED' && updatedJob.file_url) {
            setDownloadUrl(updatedJob.file_url);
            // Clear any previous errors when job completes successfully
            setError(null);
            // Immediately mark as exists and no changes (export just completed)
            setExists(true);
            setContentChanged(false);
            setLastExportedAt(updatedJob.completed_at);
            // Refresh history after a delay to ensure DB is committed
            // Use forceRefresh to bypass cache since we know data changed
            setTimeout(() => {
              checkExportHistory(true);
            }, 1000);
          }

          // Extract error message if ERROR
          if (updatedJob.status === 'ERROR' && updatedJob.error_message) {
            setError(updatedJob.error_message);
          }

          // Stop polling and trigger callback if job finished
          if (updatedJob.status === 'COMPLETED' || updatedJob.status === 'ERROR') {
            if (pollingInterval.current) {
              clearInterval(pollingInterval.current);
              pollingInterval.current = null;
            }
            // Trigger completion callback (only once per job)
            if (onJobCompleteRef.current && !completedCallbackTriggered.current.has(completedJob.id)) {
              completedCallbackTriggered.current.add(completedJob.id);
              onJobCompleteRef.current(completedJob);
            }
          }
        }
      )
      .subscribe();

    realtimeChannel.current = channel;

    // Fallback: Start polling if no Realtime events for 10 seconds
    const pollingFallback = setTimeout(() => {
      startPolling(jobId);
    }, 10000);

    // Cleanup
    return () => {
      clearTimeout(pollingFallback);
      channel.unsubscribe();
      if (pollingInterval.current) {
        clearInterval(pollingInterval.current);
        pollingInterval.current = null;
      }
    };
    // Note: startPolling is intentionally excluded - it's a stable ref defined after this effect
    // Note: onJobComplete is accessed via ref to avoid effect re-runs on callback changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, checkExportHistory]);

  /**
   * Start polling as fallback for Realtime
   */
  const startPolling = useCallback((currentJobId: string) => {
    if (pollingInterval.current) return; // Already polling

    logger.debug('Starting polling fallback', { context: 'useExportPDF' });

    pollingInterval.current = setInterval(async () => {
      try {
        const response = await apiFetch(`/api/exports/${currentJobId}`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        if (data.success && data.job) {
          setJobStatus(data.job);

          if (data.job.status === 'COMPLETED' && data.job.fileUrl) {
            setDownloadUrl(data.job.fileUrl);
            // Clear any previous errors when job completes successfully
            setError(null);
            // Immediately mark as exists and no changes (export just completed)
            setExists(true);
            setContentChanged(false);
            setLastExportedAt(data.job.completedAt);
            // Refresh history after a delay to ensure DB is committed
            // Use forceRefresh to bypass cache since we know data changed
            setTimeout(() => {
              checkExportHistory(true);
            }, 1000);
          }

          if (data.job.status === 'ERROR' && data.job.errorMessage) {
            setError(data.job.errorMessage);
          }

          // Stop polling and trigger callback if finished
          if (data.job.status === 'COMPLETED' || data.job.status === 'ERROR') {
            if (pollingInterval.current) {
              clearInterval(pollingInterval.current);
              pollingInterval.current = null;
            }
            // Trigger completion callback (only once per job)
            if (onJobCompleteRef.current && !completedCallbackTriggered.current.has(data.job.id)) {
              completedCallbackTriggered.current.add(data.job.id);
              onJobCompleteRef.current(data.job);
            }
          }
        }
      } catch (err) {
        logger.error('Polling error', { context: 'useExportPDF', error: String(err) });
      }
    }, 5000); // Poll every 5 seconds
    // Note: onJobComplete accessed via ref - no dependency needed
  }, []);

  /**
   * Initiate PDF export
   */
  const exportPDF = useCallback(async (languageOverride?: string): Promise<string> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await apiFetch('/api/exports/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bookId,
          exportType: 'pdf',
          ...(languageOverride ? { language: languageOverride } : {}),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        // Handle 409 Conflict (export in progress)
        if (response.status === 409 && data.jobId) {
          logger.debug('Export already in progress', { context: 'useExportPDF', metadata: { jobId: data.jobId } });
          setJobId(data.jobId);
          return data.jobId;
        }

        // Handle 402 Insufficient Credits — central toast + CTA to /credit-packages
        const apiError = parseApiErrorBody(response.status, data);
        if (apiError.kind === 'insufficient-credits') {
          logger.debug('Insufficient credits', {
            context: 'useExportPDF',
            metadata: {
              creditsRequired: apiError.creditsRequired,
              creditsRemaining: apiError.creditsRemaining,
            },
          });
          notifyCredits(apiError);
          throw new InsufficientCreditsError(
            apiError.creditsRequired,
            apiError.creditsRemaining
          );
        }

        // Handle other errors
        throw new Error(data.error?.message || 'Export failed');
      }

      if (data.success && data.jobId) {
        setJobId(data.jobId);

        // Set initial jobStatus immediately to show loading state
        // Don't wait for Realtime update - user should see progress immediately
        setJobStatus({
          id: data.jobId,
          bookId,
          userId: '', // Will be updated when Realtime update arrives
          status: 'PENDING',
          createdAt: new Date().toISOString(),
        });

        // Store in localStorage
        const storageKey = getStorageKey(bookId);
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            jobId: data.jobId,
            createdAt: new Date().toISOString(),
          })
        );

        return data.jobId;
      }

      throw new Error('Invalid response from server');
    } catch (err) {
      // InsufficientCreditsError is handled by the central toast already —
      // no need to surface it again as a banner error.
      if (err instanceof InsufficientCreditsError) {
        throw err;
      }

      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      logger.error('Export error', { context: 'useExportPDF', error: errorMessage });

      // Map error messages to user-friendly text
      if (errorMessage.includes('100MB')) {
        setError('Your book exceeds the 100MB limit. Please remove some sections.');
      } else if (errorMessage.includes('Unauthorized')) {
        setError('Please log in again.');
      } else if (errorMessage.includes('not found')) {
        setError('Book was deleted.');
      } else if (errorMessage.includes('Network') || errorMessage.includes('fetch')) {
        setError('Network error. Check your connection.');
      } else {
        setError(errorMessage);
      }

      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [bookId, notifyCredits]);

  /**
   * Retry export after error
   */
  const retryExport = useCallback(async (): Promise<string> => {
    setError(null);
    setJobId(null);
    setJobStatus(null);
    setDownloadUrl(null);

    return exportPDF();
  }, [exportPDF]);

  /**
   * Clear error state
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    exportPDF,
    jobStatus,
    isLoading,
    error,
    downloadUrl,
    viewMediaRef,
    retryExport,
    clearError,
    // History fields
    exists,
    contentChanged,
    lastExportedAt,
    isChecking,
    refreshHistory: checkExportHistory,
  };
}
