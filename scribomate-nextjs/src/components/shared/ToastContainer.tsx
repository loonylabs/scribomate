'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useToastContext } from '@/lib/contexts/ToastContext';
import Toast from './Toast';

/**
 * ToastContainer (Web Implementation)
 *
 * Renders all toast notifications in a fixed container at the top-right of the viewport.
 * Uses React createPortal to render at document.body level (prevents CSS stacking context issues).
 *
 * Features:
 * - Fixed positioning relative to viewport
 * - Top-right corner with padding
 * - Multiple toasts stack vertically with gap
 * - Uses pointer-events optimization
 * - z-index layering for proper stacking
 *
 * Usage:
 * ```tsx
 * // Add to your App component providers
 * <ToastProvider>
 *   <YourApp />
 *   <ToastContainer />
 * </ToastProvider>
 * ```
 */
export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToastContext();
  const [mounted, setMounted] = useState(false);

  // Wait for client-side mount to avoid SSR issues with createPortal
  useEffect(() => {
    setMounted(true);
  }, []);

  // Don't render during SSR or if there are no toasts
  if (!mounted || toasts.length === 0) {
    return null;
  }

  return createPortal(
    <div
      className="fixed top-4 right-4 z-[10000] pointer-events-none"
      style={{
        // Ensure container doesn't intercept mouse events
        pointerEvents: 'none',
      }}
      role="region"
      aria-label="Notifications"
    >
      {/* Toasts stack vertically with gap */}
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="mb-3 pointer-events-auto"
          style={{
            // Allow toast to intercept mouse events (close button, action button)
            pointerEvents: 'auto',
          }}
        >
          <Toast toast={toast} onDismiss={dismissToast} />
        </div>
      ))}
    </div>,
    document.body
  );
};

export default ToastContainer;
