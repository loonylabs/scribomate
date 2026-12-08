'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toast, ToastType } from '@/lib/contexts/ToastContext';

export interface ToastProps {
  toast: Toast;
  onDismiss: (id: string) => void;
}

// Color mapping for toast types
const toastAccentColors: Record<ToastType, string> = {
  success: 'border-l-emerald-500',
  error: 'border-l-red-500',
  warning: 'border-l-amber-400',
  info: 'border-l-blue-500',
};

const toastIconBgColors: Record<ToastType, string> = {
  success: 'bg-emerald-500/20',
  error: 'bg-red-500/20',
  warning: 'bg-amber-500/20',
  info: 'bg-blue-500/20',
};

const toastIconColors: Record<ToastType, string> = {
  success: 'text-emerald-500',
  error: 'text-red-500',
  warning: 'text-amber-400',
  info: 'text-blue-500',
};

/**
 * Toast Component (Web Implementation)
 *
 * Displays a toast notification with:
 * - Colored left accent stripe based on type
 * - Title (optional) and message
 * - Action button (optional)
 * - Close button
 * - Quota information (optional)
 * - Smooth animations (slide in from right, fade in)
 *
 * Uses Tailwind CSS for styling and standard CSS animations.
 */
const ToastComponent: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  const { t } = useTranslation();
  const [isExiting, setIsExiting] = useState(false);

  // Handle dismiss with exit animation
  const handleDismiss = () => {
    setIsExiting(true);
    // Wait for animation to complete before removing
    setTimeout(() => {
      onDismiss(toast.id);
    }, 300);
  };

  // Handle action button click
  const handleAction = () => {
    if (toast.action?.onPress) {
      toast.action.onPress();
      // Auto-dismiss after action
      handleDismiss();
    }
  };

  return (
    <div
      role="alert"
      className={`
        flex items-start gap-3
        bg-panel rounded-lg
        border-l-4 ${toastAccentColors[toast.type]}
        p-4
        max-w-sm
        shadow-lg
        ${isExiting ? 'animate-out fade-out slide-out-to-right-96 duration-300' : 'animate-in fade-in slide-in-from-right-96 duration-300'}
        overflow-hidden
      `}
      style={{
        animation: isExiting
          ? 'slideOutRight 300ms cubic-bezier(0.4, 0, 0.2, 1) forwards'
          : 'slideInRight 300ms cubic-bezier(0.4, 0, 0.2, 1) forwards',
      }}
    >
      {/* Icon */}
      <div className={`flex-shrink-0 pt-0.5`}>
        <div
          className={`w-6 h-6 rounded-full flex items-center justify-center ${toastIconBgColors[toast.type]}`}
        >
          <IconForType type={toast.type} className={`w-4 h-4 ${toastIconColors[toast.type]}`} />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        {/* Title (optional) */}
        {toast.title && (
          <h3 className="font-semibold text-text-primary text-sm mb-1">
            {toast.title}
          </h3>
        )}

        {/* Message */}
        <p className="font-normal text-text-primary text-sm leading-snug mb-2">
          {toast.message}
        </p>

        {/* Quota Info (optional) */}
        {toast.quotaInfo && <QuotaInfoDisplay quotaInfo={toast.quotaInfo} />}

        {/* Action Button (optional) */}
        {toast.action && (
          <button
            onClick={handleAction}
            className={`
              mt-2 inline-block
              font-medium text-xs
              px-3 py-1.5
              rounded
              transition-colors
              ${
                toast.action.isDestructive
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-highlight-hover hover:bg-highlight text-text-primary'
              }
            `}
          >
            {toast.action.label}
          </button>
        )}
      </div>

      {/* Close Button */}
      <button
        onClick={handleDismiss}
        aria-label={t('common.dismiss', 'Dismiss')}
        className="flex-shrink-0 text-text-muted hover:text-text-primary transition-colors p-1 -m-1"
      >
        <svg
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      </button>

      {/* CSS Animations */}
      <style>{`
        @keyframes slideInRight {
          from {
            transform: translateX(400px);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }

        @keyframes slideOutRight {
          from {
            transform: translateX(0);
            opacity: 1;
          }
          to {
            transform: translateX(400px);
            opacity: 0;
          }
        }

        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes fadeOut {
          from {
            opacity: 1;
          }
          to {
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
};

/**
 * Icon component based on toast type
 */
interface IconProps {
  type: ToastType;
  className?: string;
}

const IconForType: React.FC<IconProps> = ({ type, className }) => {
  switch (type) {
    case 'success':
      return (
        <svg
          className={className}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
            clipRule="evenodd"
          />
        </svg>
      );
    case 'error':
      return (
        <svg
          className={className}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
            clipRule="evenodd"
          />
        </svg>
      );
    case 'warning':
      return (
        <svg
          className={className}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
            clipRule="evenodd"
          />
        </svg>
      );
    case 'info':
    default:
      return (
        <svg
          className={className}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path
            fillRule="evenodd"
            d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
            clipRule="evenodd"
          />
        </svg>
      );
  }
};

/**
 * QuotaInfoDisplay component
 * Displays quota information (credits used, remaining, etc.)
 */
interface QuotaInfoDisplayProps {
  quotaInfo: any;
}

const QuotaInfoDisplay: React.FC<QuotaInfoDisplayProps> = ({ quotaInfo }) => {
  const { t } = useTranslation();
  const parts: string[] = [];

  if (quotaInfo.creditsUsed !== undefined) {
    parts.push(`${t('quota.creditsUsed')}: ${quotaInfo.creditsUsed} ${t('quota.unit')}`);
  }
  if (quotaInfo.creditsRemaining !== undefined) {
    parts.push(`${t('quota.creditsLeft')}: ${quotaInfo.creditsRemaining} ${t('quota.unit')}`);
  }
  if (quotaInfo.creditsRequired !== undefined) {
    parts.push(`${t('quota.creditsRequired')}: ${quotaInfo.creditsRequired} ${t('quota.unit')}`);
  }

  if (parts.length === 0 && !quotaInfo.cacheHitPercent) {
    return null;
  }

  return (
    <div className="mt-2 text-xs text-text-muted space-y-0.5">
      {parts.map((part, idx) => (
        <div key={idx}>{part}</div>
      ))}
      {quotaInfo.cacheHitPercent !== undefined && quotaInfo.cacheHitPercent > 0 && (
        <div className="text-emerald-500 dark:text-emerald-400">
          Cache: {quotaInfo.cacheHitPercent}%
        </div>
      )}
    </div>
  );
};

export default ToastComponent;
