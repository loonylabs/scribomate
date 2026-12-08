/**
 * useUserAudio Hook
 *
 * Fetches and manages user-uploaded audio files (global + per-book).
 * Provides upload and delete functionality with client-side duration extraction.
 *
 * Pattern: Mirrors useUserVideos — same scope model, same fetch/upload pattern.
 *
 * @since User Audio Library v1.0
 */

'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';

import { apiFetch } from '@/lib/api/apiFetch';
// =============================================================================
// Types
// =============================================================================

export interface UserAudio {
  id: string;
  name: string;
  durationSeconds: number;
  fileSizeBytes: number;
  scope: 'global' | 'book';
  /** Typed reference; populated by the API. */
  mediaRef: MediaRef | null;
  /**
   * Resolved blob URL (`blob:…`) — populated by `useUserAudio` after the
   * batch resolver runs. Empty string while loading. Consumers can render
   * `<audio src={fileUrl}>` directly; no Railway egress.
   */
  fileUrl: string;
  format: string;
  createdAt: string;
}

export interface UseUserAudioReturn {
  audioFiles: UserAudio[];
  isLoading: boolean;
  error: string | null;
  uploadAudio: (file: File, scope: 'global' | 'book', name?: string) => Promise<void>;
  deleteAudio: (jobId: string) => Promise<void>;
  isUploading: boolean;
  isDeleting: boolean;
  uploadError: string | null;
  refresh: () => void;
}

// =============================================================================
// Constants
// =============================================================================

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB
const MAX_DURATION_SECONDS = 300; // 5 minutes
const ALLOWED_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/webm',
]);

// =============================================================================
// Helpers
// =============================================================================

/**
 * Extract audio duration from a File object.
 * Creates a temporary <audio> element, loads the file via object URL,
 * and reads the duration from the loadedmetadata event.
 */
export function getAudioDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const url = URL.createObjectURL(file);

    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(audio.duration);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to read audio metadata'));
    };

    audio.src = url;
  });
}

// =============================================================================
// Hook
// =============================================================================

export function useUserAudio(bookId?: string): UseUserAudioReturn {
  const [audioFiles, setAudioFiles] = useState<UserAudio[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // -------------------------------------------------------------------------
  // Fetch audio files
  // -------------------------------------------------------------------------

  const fetchAudio = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (bookId) params.set('bookId', bookId);

      const res = await apiFetch(`/api/media/audio?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Failed to fetch audio files (${res.status})`);
      }

      const data = await res.json();
      if (mountedRef.current) {
        setAudioFiles(data.data?.audioFiles ?? []);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to fetch audio files');
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [bookId]);

  useEffect(() => {
    fetchAudio();
  }, [fetchAudio]);

  // -------------------------------------------------------------------------
  // Upload audio
  // -------------------------------------------------------------------------

  const uploadAudio = useCallback(async (
    file: File,
    scope: 'global' | 'book',
    name?: string,
  ) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      // Client-side validation
      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        throw new Error('invalidFormat');
      }
      if (file.size > MAX_FILE_SIZE) {
        throw new Error('fileTooLarge');
      }

      // Extract duration
      const durationSeconds = await getAudioDuration(file);

      if (durationSeconds > MAX_DURATION_SECONDS) {
        throw new Error('tooLong');
      }

      // Build FormData
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', scope);
      formData.append('durationSeconds', durationSeconds.toFixed(2));
      if (scope === 'book' && bookId) {
        formData.append('bookId', bookId);
      }
      if (name) {
        formData.append('name', name);
      }

      const res = await apiFetch('/api/media/audio/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Upload failed (${res.status})`);
      }

      // Refresh the audio list after successful upload
      if (mountedRef.current) {
        await fetchAudio();
      }
    } catch (err) {
      if (mountedRef.current) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed');
      }
      throw err;
    } finally {
      if (mountedRef.current) {
        setIsUploading(false);
      }
    }
  }, [bookId, fetchAudio]);

  // -------------------------------------------------------------------------
  // Delete audio
  // -------------------------------------------------------------------------

  const deleteAudio = useCallback(async (jobId: string) => {
    setIsDeleting(true);

    try {
      const res = await apiFetch('/api/media/audio/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Delete failed (${res.status})`);
      }

      // Refresh after delete
      if (mountedRef.current) {
        await fetchAudio();
      }
    } catch (err) {
      throw err;
    } finally {
      if (mountedRef.current) {
        setIsDeleting(false);
      }
    }
  }, [fetchAudio]);

  // Resolve every MediaRef → blob URL via the shared cache and overlay it
  // into the `fileUrl` field. Consumers continue to read `fileUrl`; no
  // changes needed at the call sites.
  const allRefs = useMemo<MediaRef[]>(
    () => audioFiles.map((a) => a.mediaRef).filter((r): r is MediaRef => r !== null),
    [audioFiles],
  );
  const { urlMap } = useGDriveMediaBatch(allRefs);

  const resolvedAudio = useMemo<UserAudio[]>(
    () =>
      audioFiles.map((a) => ({
        ...a,
        fileUrl: a.mediaRef ? urlMap.get(a.mediaRef.fileId) ?? '' : '',
      })),
    [audioFiles, urlMap],
  );

  return {
    audioFiles: resolvedAudio,
    isLoading,
    error,
    uploadAudio,
    deleteAudio,
    isUploading,
    isDeleting,
    uploadError,
    refresh: fetchAudio,
  };
}
