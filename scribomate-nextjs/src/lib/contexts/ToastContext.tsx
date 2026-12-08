'use client';

/**
 * ToastContext - Toast notifications context for Next.js
 * Migrated from React Native Expo
 *
 * Uses custom ToastContainer component for rendering (with QuotaInfoDisplay support)
 */

import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, ReactNode } from 'react';
import { logger } from '@/lib/logging';

// Toast type
export type ToastType = 'success' | 'error' | 'warning' | 'info';

// Quota information (optional)
export interface QuotaInfo {
  creditsUsed?: number;
  creditsRemaining?: number;
  costInDollars?: number;
  creditsRequired?: number;
  errorCode?: number;
  /** Cache hit percentage (0-100), only present when cache was hit */
  cacheHitPercent?: number;
}

// Toast action button
export interface ToastAction {
  label: string;
  onPress: () => void;
  isDestructive?: boolean;
}

// Toast interface
export interface Toast {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
  action?: ToastAction;
  quotaInfo?: QuotaInfo;
}

// Context type
export interface ToastContextType {
  showToast: (toast: Omit<Toast, 'id'>) => string;
  dismissToast: (id: string) => void;
  dismissAll: () => void;
  toasts: Toast[];
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

// Default durations for each toast type
const DEFAULT_TOAST_DURATIONS: Record<ToastType, number> = {
  success: 3000,
  error: 5000,
  warning: 4000,
  info: 3000,
};

// Global toast function for non-component usage
let globalShowToast: ((toast: Omit<Toast, 'id'>) => string) | null = null;

export const registerGlobalToast = (fn: (toast: Omit<Toast, 'id'>) => string) => {
  globalShowToast = fn;
};

export const unregisterGlobalToast = () => {
  globalShowToast = null;
};

export const showGlobalToast = (toast: Omit<Toast, 'id'>): string => {
  if (globalShowToast) {
    return globalShowToast(toast);
  }
  logger.warn('Global toast not registered', { context: 'Toast' });
  return '';
};

/**
 * ToastProvider
 */
export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const generateId = useCallback(() => {
    return `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }, []);

  const showToast = useCallback(
    (toast: Omit<Toast, 'id'>): string => {
      const id = generateId();
      const duration = toast.duration ?? DEFAULT_TOAST_DURATIONS[toast.type];

      const newToast: Toast = {
        ...toast,
        id,
        duration,
      };

      // Add to state - ToastContainer will render the custom Toast component
      setToasts((prev) => [...prev, newToast]);

      // Auto-dismiss if duration is set
      if (duration && duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }

      return id;
    },
    [generateId]
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    setToasts([]);
  }, []);

  // Register global toast function
  useEffect(() => {
    registerGlobalToast(showToast);
    return () => {
      unregisterGlobalToast();
    };
  }, [showToast]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<ToastContextType>(() => ({
    showToast,
    dismissToast,
    dismissAll,
    toasts,
  }), [showToast, dismissToast, dismissAll, toasts]);

  return (
    <ToastContext.Provider value={value}>
      {children}
    </ToastContext.Provider>
  );
};

/**
 * Hook to access Toast context
 */
export const useToastContext = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToastContext must be used within a ToastProvider');
  }
  return context;
};

// Alias for compatibility
export const useToast = useToastContext;
