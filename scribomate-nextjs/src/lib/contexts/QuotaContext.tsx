'use client';

/**
 * QuotaContext - Global quota context for Next.js
 * Provides a centralized way to trigger quota refreshes after AI operations
 * Migrated from React Native Expo
 */

import React, { createContext, useContext, useCallback, useMemo, useRef, useState, useEffect, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';

interface Credits {
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
}

export interface QuotaContextType {
  /**
   * Current credits state
   */
  credits: Credits | null;

  /**
   * Loading state
   */
  isLoading: boolean;

  /**
   * Refresh credits from server
   */
  refresh: () => Promise<void>;

  /**
   * Trigger a global quota refresh
   * Call this after AI operations to update credit displays
   */
  triggerRefresh: () => void;

  /**
   * Subscribe to quota refresh events
   * Returns unsubscribe function
   */
  subscribeToRefresh: (callback: () => void) => () => void;
}

const QuotaContext = createContext<QuotaContextType | undefined>(undefined);

export const QuotaProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [credits, setCredits] = useState<Credits | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const subscribersRef = useRef<Set<() => void>>(new Set());

  const refresh = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      setCredits(null);
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createClient();
      // Query user_quotas table - get the most recent quota period
      const { data, error } = await supabase
        .from('bill_quota_balances')
        .select('credits, period_start_date, period_end_date')
        .eq('user_id', user.id)
        .order('period_start_date', { ascending: false })
        .limit(1)
        .single();

      if (error) {
        // PGRST116 = no rows returned (user has no quota entry yet)
        if (error.code === 'PGRST116') {
          logger.debug('No quota entry for user yet - using defaults', { context: 'QuotaContext' });
          setCredits({
            totalCredits: 0,
            usedCredits: 0,
            remainingCredits: 0,
          });
        } else {
          logger.error('Error fetching credits', { context: 'QuotaContext', error: error.message || error.code || 'Unknown error' });
          setCredits(null);
        }
      } else if (data) {
        // user_quotas.credits = remaining credits (unified system)
        const creditsData = data as { credits: number; period_start_date: string; period_end_date: string };
        const remainingCredits = creditsData.credits || 0;
        setCredits({
          totalCredits: remainingCredits, // In unified system, we only track remaining
          usedCredits: 0, // Not tracked separately in user_quotas
          remainingCredits: remainingCredits,
        });
        logger.debug('Credits loaded', { context: 'QuotaContext', metadata: { remainingCredits, period: creditsData.period_start_date } });
      }
    } catch (err) {
      logger.error('Error refreshing credits', { context: 'QuotaContext', error: err instanceof Error ? err.message : 'Unknown error' });
      setCredits(null);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, user?.id]);

  // Initial fetch when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      refresh();
    }
  }, [isAuthenticated, refresh]);

  const triggerRefresh = useCallback(() => {
    refresh();
    subscribersRef.current.forEach((callback) => callback());
  }, [refresh]);

  const subscribeToRefresh = useCallback((callback: () => void) => {
    subscribersRef.current.add(callback);
    return () => {
      subscribersRef.current.delete(callback);
    };
  }, []);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<QuotaContextType>(() => ({
    credits,
    isLoading,
    refresh,
    triggerRefresh,
    subscribeToRefresh,
  }), [credits, isLoading, refresh, triggerRefresh, subscribeToRefresh]);

  return (
    <QuotaContext.Provider value={value}>
      {children}
    </QuotaContext.Provider>
  );
};

/**
 * Hook to access quota context
 */
export const useQuotaContext = () => {
  const context = useContext(QuotaContext);
  if (!context) {
    throw new Error('useQuotaContext must be used within QuotaProvider');
  }
  return context;
};

// Alias for compatibility
export const useQuota = useQuotaContext;

/**
 * Optional variant — returns `null` if no QuotaProvider is mounted (e.g. on
 * marketing routes). Use only in components shared across (app) and
 * (marketing) where credits are a nice-to-have, not a hard requirement.
 */
export const useQuotaOptional = (): QuotaContextType | null => {
  const context = useContext(QuotaContext);
  return context ?? null;
};
