/**
 * useImageUpload - Hook for uploading images to moments and characters
 *
 * Handles file validation, upload to API, and dispatches the
 * moment-image-swap event for ExportStudioContext to update book_data.
 * For characters, returns data so the caller can update client-side state
 * via swapCharacterImage.
 *
 * @since Image Upload Feature v1.0
 */

'use client';

import { useState, useCallback, useRef } from 'react';
import { useToast } from '@/lib/hooks/useToast';
import { useTranslation } from 'react-i18next';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export interface UploadResult {
  jobId: string;
  storagePath: string;
  imageUrl: string;
  generatedAt: string;
}

interface UseImageUploadReturn {
  /** Trigger file upload for a specific moment */
  uploadMomentImage: (
    bookId: string,
    sectionId: string,
    momentId: string,
    file: File
  ) => Promise<UploadResult | null>;
  /** Trigger file upload for a specific character */
  uploadCharacterImage: (
    bookId: string,
    characterId: string,
    file: File
  ) => Promise<UploadResult | null>;
  /** Whether an upload is currently in progress */
  isUploading: boolean;
  /** The momentId currently being uploaded (for UI loading state) */
  uploadingMomentId: string | null;
  /** The characterId currently being uploaded (for UI loading state) */
  uploadingCharacterId: string | null;
}

/**
 * Client-side file validation. Returns error message or null if valid.
 */
function validateFile(file: File, t: (key: string, fallback: string) => string): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return t('illustration.uploadInvalidType', 'Invalid file type. Use PNG, JPEG, or WebP.');
  }
  if (file.size > MAX_FILE_SIZE) {
    return t('illustration.uploadTooLarge', 'File too large. Maximum 10 MB.');
  }
  return null;
}

export function useImageUpload(): UseImageUploadReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingMomentId, setUploadingMomentId] = useState<string | null>(null);
  const [uploadingCharacterId, setUploadingCharacterId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const uploadMomentImage = useCallback(
    async (
      bookId: string,
      sectionId: string,
      momentId: string,
      file: File
    ): Promise<UploadResult | null> => {
      const validationError = validateFile(file, t);
      if (validationError) {
        toast.error(validationError);
        return null;
      }

      setIsUploading(true);
      setUploadingMomentId(momentId);
      abortRef.current = new AbortController();

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('bookId', bookId);
        formData.append('sectionId', sectionId);
        formData.append('momentId', momentId);

        const response = await apiFetch('/api/images/upload', {
          method: 'POST',
          body: formData,
          signal: abortRef.current.signal,
        });

        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({ error: 'Upload failed' }));
          const errorMsg = typeof errorBody.error === 'string'
            ? errorBody.error
            : `Upload failed (${response.status})`;
          throw new Error(errorMsg);
        }

        const result = await response.json();
        const data = result.data as UploadResult;

        // Dispatch event for ExportStudioContext to update book_data client-side
        window.dispatchEvent(
          new CustomEvent('moment-image-swap', {
            detail: {
              sectionId,
              momentId,
              imageData: {
                storagePath: data.storagePath,
                imageUrl: data.imageUrl,
                prompt: 'User upload',
                generatedAt: data.generatedAt,
              },
            },
          })
        );

        toast.success(t('illustration.uploadSuccess', 'Image uploaded successfully'));

        logger.info('[useImageUpload] Moment image uploaded', {
          context: 'useImageUpload.uploadMomentImage',
          metadata: { bookId, sectionId, momentId, jobId: data.jobId },
        });

        return data;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return null;

        const message = error instanceof Error ? error.message : 'Upload failed';
        toast.error(message);
        logger.error('[useImageUpload] Upload failed', {
          context: 'useImageUpload.uploadMomentImage',
          metadata: { bookId, sectionId, momentId, error: message },
        });
        return null;
      } finally {
        setIsUploading(false);
        setUploadingMomentId(null);
        abortRef.current = null;
      }
    },
    [t, toast]
  );

  const uploadCharacterImage = useCallback(
    async (
      bookId: string,
      characterId: string,
      file: File
    ): Promise<UploadResult | null> => {
      const validationError = validateFile(file, t);
      if (validationError) {
        toast.error(validationError);
        return null;
      }

      setIsUploading(true);
      setUploadingCharacterId(characterId);
      abortRef.current = new AbortController();

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('bookId', bookId);
        formData.append('characterId', characterId);

        const response = await apiFetch('/api/images/character-upload', {
          method: 'POST',
          body: formData,
          signal: abortRef.current.signal,
        });

        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({ error: 'Upload failed' }));
          const errorMsg = typeof errorBody.error === 'string'
            ? errorBody.error
            : `Upload failed (${response.status})`;
          throw new Error(errorMsg);
        }

        const result = await response.json();
        const data = result.data as UploadResult;

        toast.success(t('illustration.uploadSuccess', 'Image uploaded successfully'));

        logger.info('[useImageUpload] Character image uploaded', {
          context: 'useImageUpload.uploadCharacterImage',
          metadata: { bookId, characterId, jobId: data.jobId },
        });

        return data;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return null;

        const message = error instanceof Error ? error.message : 'Upload failed';
        toast.error(message);
        logger.error('[useImageUpload] Character upload failed', {
          context: 'useImageUpload.uploadCharacterImage',
          metadata: { bookId, characterId, error: message },
        });
        return null;
      } finally {
        setIsUploading(false);
        setUploadingCharacterId(null);
        abortRef.current = null;
      }
    },
    [t, toast]
  );

  return {
    uploadMomentImage,
    uploadCharacterImage,
    isUploading,
    uploadingMomentId,
    uploadingCharacterId,
  };
}
