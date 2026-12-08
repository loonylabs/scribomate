// src/lib/storage/errors.ts

import type { StorageProvider } from './types';

export type StorageErrorCode =
  | 'UPLOAD_FAILED'
  | 'DOWNLOAD_FAILED'
  | 'DELETE_FAILED'
  | 'FILE_NOT_FOUND'
  | 'AUTH_REQUIRED'
  | 'AUTH_EXPIRED'
  | 'QUOTA_EXCEEDED'
  | 'NETWORK_ERROR'
  | 'INVALID_FILE'
  | 'UNKNOWN_ERROR';

export class StorageAdapterError extends Error {
  constructor(
    public code: StorageErrorCode,
    message: string,
    public provider: StorageProvider,
    public cause?: unknown
  ) {
    super(message);
    this.name = 'StorageAdapterError';
  }
}

/**
 * Error message mapping for user-facing errors
 */
export const STORAGE_ERROR_MESSAGES: Record<StorageErrorCode, string> = {
  UPLOAD_FAILED: 'Failed to upload file to storage',
  DOWNLOAD_FAILED: 'Failed to download file from storage',
  DELETE_FAILED: 'Failed to delete file from storage',
  FILE_NOT_FOUND: 'File not found in storage',
  AUTH_REQUIRED: 'Authentication required for this operation',
  AUTH_EXPIRED: 'Your Google Drive authorization expired. Please sign in again.',
  QUOTA_EXCEEDED:
    'Your Google Drive is full. Please free up space at drive.google.com and try again.',
  NETWORK_ERROR: 'Network error. Please check your internet connection and try again.',
  INVALID_FILE: 'Invalid file format or size',
  UNKNOWN_ERROR: 'An unexpected error occurred',
};

/**
 * Get user-friendly error message with actionable advice
 *
 * @param error - StorageAdapterError
 * @returns User-friendly message with context
 *
 * @example
 * const message = getUserFriendlyErrorMessage(error);
 * toast.error(message); // Shows actionable error to user
 */
export function getUserFriendlyErrorMessage(error: StorageAdapterError): string {
  const baseMessage =
    STORAGE_ERROR_MESSAGES[error.code] || STORAGE_ERROR_MESSAGES.UNKNOWN_ERROR;

  // Add context for specific errors
  if (error.code === 'QUOTA_EXCEEDED') {
    return `${baseMessage}\n\nYou can manage your storage at drive.google.com/quota`;
  }

  if (error.code === 'AUTH_EXPIRED') {
    return `${baseMessage}\n\nPlease go to Settings and reconnect your Google account.`;
  }

  return baseMessage;
}
