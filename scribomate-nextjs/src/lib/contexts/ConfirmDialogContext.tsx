// src/lib/contexts/ConfirmDialogContext.tsx
'use client';

import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, ReactNode } from 'react';
import { Translatable } from '@/i18n/i18n.types';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { registerConfirmDialog, unregisterConfirmDialog } from '@/lib/utils/dialogHelpers';

// Configuration for the confirm dialog
export interface ConfirmDialogConfig {
  title: string | Translatable;
  message: string | Translatable;
  confirmText?: string | Translatable;
  cancelText?: string | Translatable;
  destructive?: boolean;
  icon?: string; // Icon name (will use lucide-react)
}

// Internal state for the dialog
interface ConfirmDialogState extends ConfirmDialogConfig {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

// Context type
interface ConfirmDialogContextType {
  // Primary API: Callback-based (declarative, React-friendly)
  showConfirm: (config: ConfirmDialogConfig, onResult: (confirmed: boolean) => void) => void;

  // Secondary API: Promise-based (convenience wrapper)
  confirmAsync: (config: ConfirmDialogConfig) => Promise<boolean>;

  // Current dialog state (for rendering)
  dialogState: ConfirmDialogState | null;

  // Close dialog programmatically
  closeDialog: () => void;
}

// Create context
const ConfirmDialogContext = createContext<ConfirmDialogContextType | undefined>(undefined);

// Provider props
interface ProviderProps {
  children: ReactNode;
}

/**
 * ConfirmDialogProvider
 *
 * Provides context for showing confirmation dialogs throughout the app.
 * Follows the same pattern as ConsentContext.
 *
 * Usage:
 * ```tsx
 * const { showConfirm, confirmAsync } = useConfirmDialog();
 *
 * // Callback-based (recommended)
 * showConfirm({
 *   title: 'Delete Item?',
 *   message: 'This cannot be undone.',
 *   destructive: true
 * }, (confirmed) => {
 *   if (confirmed) {
 *     // User confirmed
 *   }
 * });
 *
 * // Promise-based (convenience)
 * const confirmed = await confirmAsync({
 *   title: 'Delete Item?',
 *   message: 'This cannot be undone.',
 *   destructive: true
 * });
 * ```
 */
export const ConfirmDialogProvider: React.FC<ProviderProps> = ({ children }) => {
  const [dialogState, setDialogState] = useState<ConfirmDialogState | null>(null);

  // Close the dialog
  const closeDialog = useCallback(() => {
    setDialogState(null);
  }, []);

  // Primary API: Show confirm dialog with callback
  const showConfirm = useCallback(
    (config: ConfirmDialogConfig, onResult: (confirmed: boolean) => void) => {
      setDialogState({
        ...config,
        visible: true,
        onConfirm: () => {
          onResult(true);
          closeDialog();
        },
        onCancel: () => {
          onResult(false);
          closeDialog();
        },
      });
    },
    [closeDialog]
  );

  // Secondary API: Promise-based wrapper
  const confirmAsync = useCallback(
    (config: ConfirmDialogConfig): Promise<boolean> => {
      return new Promise((resolve) => {
        showConfirm(config, resolve);
      });
    },
    [showConfirm]
  );

  // Register global dialog function for non-component usage
  useEffect(() => {
    registerConfirmDialog(confirmAsync);
    return () => {
      unregisterConfirmDialog();
    };
  }, [confirmAsync]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<ConfirmDialogContextType>(() => ({
    showConfirm,
    confirmAsync,
    dialogState,
    closeDialog,
  }), [showConfirm, confirmAsync, dialogState, closeDialog]);

  return (
    <ConfirmDialogContext.Provider value={value}>
      {children}
      <ConfirmDialog />
    </ConfirmDialogContext.Provider>
  );
};

/**
 * Hook to access ConfirmDialog context
 *
 * @throws Error if used outside of ConfirmDialogProvider
 */
export const useConfirmDialog = (): ConfirmDialogContextType => {
  const context = useContext(ConfirmDialogContext);
  if (!context) {
    throw new Error('useConfirmDialog must be used within a ConfirmDialogProvider');
  }
  return context;
};
