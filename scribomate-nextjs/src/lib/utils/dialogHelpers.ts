/**
 * Dialog Helper utilities
 */

import { logger } from '@/lib/logging';

export interface DialogButton {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

export interface DialogConfig {
  title: string;
  message: string;
  buttons?: DialogButton[];
  onClose?: () => void;
}

// Global confirm dialog function registration
type ConfirmDialogFn = (config: DialogConfig) => void;
let globalConfirmDialog: ConfirmDialogFn | null = null;

/**
 * Register global confirm dialog function
 */
export function registerConfirmDialog(fn: ConfirmDialogFn): void {
  globalConfirmDialog = fn;
}

/**
 * Unregister global confirm dialog function
 */
export function unregisterConfirmDialog(): void {
  globalConfirmDialog = null;
}

/**
 * Show global confirm dialog
 */
export function showConfirmDialog(config: DialogConfig): void {
  if (globalConfirmDialog) {
    globalConfirmDialog(config);
  } else {
    logger.warn('Global confirm dialog not registered', { context: 'Dialog' });
  }
}

/**
 * Create a confirm dialog config
 */
export function createConfirmDialog(
  title: string,
  message: string,
  onConfirm: () => void,
  onCancel?: () => void
): DialogConfig {
  return {
    title,
    message,
    buttons: [
      {
        label: 'Cancel',
        onClick: onCancel || (() => {}),
        variant: 'secondary'
      },
      {
        label: 'Confirm',
        onClick: onConfirm,
        variant: 'primary'
      }
    ]
  };
}

/**
 * Create a delete confirmation dialog config
 */
export function createDeleteDialog(
  title: string,
  message: string,
  onDelete: () => void,
  onCancel?: () => void
): DialogConfig {
  return {
    title,
    message,
    buttons: [
      {
        label: 'Cancel',
        onClick: onCancel || (() => {}),
        variant: 'secondary'
      },
      {
        label: 'Delete',
        onClick: onDelete,
        variant: 'danger'
      }
    ]
  };
}

export default {
  registerConfirmDialog,
  unregisterConfirmDialog,
  showConfirmDialog,
  createConfirmDialog,
  createDeleteDialog
};
