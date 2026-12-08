/**
 * VideoUploadDropzone Component
 *
 * Drag-and-drop area for uploading user videos to the video library.
 * Includes scope selector (Global / This Book) and validation feedback.
 *
 * @since User Video Library v1.0 (Story 2)
 */

'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Upload, Loader2, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

// =============================================================================
// Types
// =============================================================================

interface VideoUploadDropzoneProps {
  onUpload: (file: File, scope: 'global' | 'book') => Promise<void>;
  isUploading: boolean;
  uploadError: string | null;
  bookId?: string;
}

// =============================================================================
// Component
// =============================================================================

export function VideoUploadDropzone({
  onUpload,
  isUploading,
  uploadError,
  bookId,
}: VideoUploadDropzoneProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [scope, setScope] = useState<'global' | 'book'>('global');

  // -------------------------------------------------------------------------
  // File handling
  // -------------------------------------------------------------------------

  const handleFile = useCallback(async (file: File) => {
    try {
      await onUpload(file, scope);
    } catch {
      // Error is handled by the parent via uploadError prop
    }
  }, [onUpload, scope]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFile(file);
    }
    // Reset input so the same file can be re-selected
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [handleFile]);

  // -------------------------------------------------------------------------
  // Drag-and-drop handlers
  // -------------------------------------------------------------------------

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const file = e.dataTransfer.files[0];
    if (file) {
      handleFile(file);
    }
  }, [handleFile]);

  // -------------------------------------------------------------------------
  // Error message resolution
  // -------------------------------------------------------------------------

  const resolvedError = uploadError
    ? uploadError === 'invalidFormat'
      ? t('export.timelineEditor.videoLibrary.invalidFormat', 'Only MP4 files are supported')
      : uploadError === 'fileTooLarge'
        ? t('export.timelineEditor.videoLibrary.fileTooLarge', 'File too large (max 50 MB)')
        : uploadError === 'tooLong'
          ? t('export.timelineEditor.videoLibrary.tooLong', 'Video too long (max 60s)')
          : uploadError
    : null;

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="space-y-2">
      {/* Dropzone area */}
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        disabled={isUploading}
        className={cn(
          'w-full rounded-lg border-2 border-dashed p-4 transition-colors text-center',
          isDragOver
            ? 'border-violet-500 bg-violet-500/10'
            : 'border-border hover:border-violet-500/50 hover:bg-highlight-hover',
          isUploading && 'opacity-60 cursor-not-allowed',
        )}
      >
        {isUploading ? (
          <div className="flex flex-col items-center gap-2 py-1">
            <Loader2 className="w-6 h-6 text-violet-500 animate-spin" />
            <p className="text-sm text-text-secondary">
              {t('export.timelineEditor.videoLibrary.uploading', 'Uploading...')}
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5 py-1">
            <Upload className="w-6 h-6 text-text-muted" />
            <p className="text-sm text-text-secondary">
              {t('export.timelineEditor.videoLibrary.dropzoneTitle', 'Drop video here or click to browse')}
            </p>
            <p className="text-xs text-text-muted">
              {t('export.timelineEditor.videoLibrary.dropzoneHint', 'MP4, max 50 MB, max 60s')}
            </p>
          </div>
        )}
      </button>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4"
        onChange={handleFileInput}
        className="hidden"
      />

      {/* Scope selector */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setScope('global')}
          className={cn(
            'px-3 py-1 rounded-full text-xs font-medium transition-colors',
            scope === 'global'
              ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300'
              : 'bg-highlight text-text-muted hover:text-text-secondary',
          )}
        >
          {t('export.timelineEditor.videoLibrary.scopeGlobal', 'Global')}
        </button>
        {bookId && (
          <button
            type="button"
            onClick={() => setScope('book')}
            className={cn(
              'px-3 py-1 rounded-full text-xs font-medium transition-colors',
              scope === 'book'
                ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                : 'bg-highlight text-text-muted hover:text-text-secondary',
            )}
          >
            {t('export.timelineEditor.videoLibrary.scopeBook', 'This Book')}
          </button>
        )}
      </div>

      {/* Error message */}
      {resolvedError && (
        <div className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{resolvedError}</span>
        </div>
      )}
    </div>
  );
}
