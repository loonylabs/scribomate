'use client';

/**
 * useToast hook - Simplified toast interface
 * Wraps ToastContext with convenience methods
 */

import { useCallback, useMemo } from 'react';
import { useToastContext, QuotaInfo } from '@/lib/contexts/ToastContext';

export interface UseToastReturn {
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  dismiss: (id?: string) => void;
  showWithTitle: (type: 'success' | 'error' | 'warning' | 'info', title: string, message: string) => void;
  successWithQuota: (message: string, quotaInfo: QuotaInfo) => void;
}

export function useToast(): UseToastReturn {
  const { showToast, dismissToast, dismissAll } = useToastContext();

  const success = useCallback((message: string, title?: string) => {
    showToast({ type: 'success', message, title });
  }, [showToast]);

  const error = useCallback((message: string, title?: string) => {
    showToast({ type: 'error', message, title });
  }, [showToast]);

  const warning = useCallback((message: string, title?: string) => {
    showToast({ type: 'warning', message, title });
  }, [showToast]);

  const info = useCallback((message: string, title?: string) => {
    showToast({ type: 'info', message, title });
  }, [showToast]);

  const dismiss = useCallback((id?: string) => {
    if (id) {
      dismissToast(id);
    } else {
      dismissAll();
    }
  }, [dismissToast, dismissAll]);

  const showWithTitle = useCallback((
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    message: string
  ) => {
    showToast({ type, title, message });
  }, [showToast]);

  const successWithQuota = useCallback((message: string, quotaInfo: QuotaInfo) => {
    // Message only - QuotaInfoDisplay handles the credit details
    showToast({ type: 'success', message, quotaInfo });
  }, [showToast]);

  // Memoize the return object to prevent infinite re-render loops
  // when used as a dependency in useCallback/useEffect
  return useMemo(
    () => ({ success, error, warning, info, dismiss, showWithTitle, successWithQuota }),
    [success, error, warning, info, dismiss, showWithTitle, successWithQuota]
  );
}

export default useToast;
