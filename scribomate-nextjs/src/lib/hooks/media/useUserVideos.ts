/**
 * useUserVideos Hook
 *
 * Fetches and manages user-uploaded videos (global + per-book).
 * Provides upload functionality with client-side video duration extraction.
 *
 * @since User Video Library v1.0 (Story 2)
 */

'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { useGDriveMediaBatch } from '@/lib/hooks/media/useGDriveMediaBatch';

import { apiFetch } from '@/lib/api/apiFetch';
// =============================================================================
// Types
// =============================================================================

export interface UserVideo {
  id: string;
  name: string;
  durationSeconds: number;
  fileSizeBytes: number;
  scope: 'global' | 'book';
  /** Typed reference; populated by the API. */
  mediaRef: MediaRef | null;
  /**
   * Resolved blob URL (`blob:…`) — populated by `useUserVideos` after the
   * batch resolver runs. Empty string while loading.
   */
  fileUrl: string;
  createdAt: string;
}

export interface UseUserVideosReturn {
  videos: UserVideo[];
  isLoading: boolean;
  error: string | null;
  uploadVideo: (file: File, scope: 'global' | 'book', name?: string) => Promise<void>;
  isUploading: boolean;
  uploadError: string | null;
  refresh: () => void;
}

// =============================================================================
// Constants
// =============================================================================

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const MAX_DURATION_SECONDS = 60;
const ALLOWED_MIME_TYPE = 'video/mp4';

// =============================================================================
// Helpers
// =============================================================================

/**
 * Extract video duration from a File object.
 * Creates a temporary <video> element, loads the file via object URL,
 * and reads the duration from the loadedmetadata event.
 */
export function getVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const url = URL.createObjectURL(file);

    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to read video metadata'));
    };

    video.src = url;
  });
}

// =============================================================================
// Hook
// =============================================================================

export function useUserVideos(bookId?: string): UseUserVideosReturn {
  const [videos, setVideos] = useState<UserVideo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Track mounted state to avoid state updates after unmount
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // -------------------------------------------------------------------------
  // Fetch videos
  // -------------------------------------------------------------------------

  const fetchVideos = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (bookId) params.set('bookId', bookId);

      const res = await apiFetch(`/api/media/video?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Failed to fetch videos (${res.status})`);
      }

      const data = await res.json();
      if (mountedRef.current) {
        setVideos(data.data?.videos ?? []);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to fetch videos');
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [bookId]);

  // Fetch on mount and when bookId changes
  useEffect(() => {
    fetchVideos();
  }, [fetchVideos]);

  // -------------------------------------------------------------------------
  // Upload video
  // -------------------------------------------------------------------------

  const uploadVideo = useCallback(async (
    file: File,
    scope: 'global' | 'book',
    name?: string,
  ) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      // Client-side validation
      if (file.type !== ALLOWED_MIME_TYPE) {
        throw new Error('invalidFormat');
      }
      if (file.size > MAX_FILE_SIZE) {
        throw new Error('fileTooLarge');
      }

      // Extract duration
      const durationSeconds = await getVideoDuration(file);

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

      const res = await apiFetch('/api/media/video/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Upload failed (${res.status})`);
      }

      // Refresh the video list after successful upload
      if (mountedRef.current) {
        await fetchVideos();
      }
    } catch (err) {
      if (mountedRef.current) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed');
      }
      throw err; // Re-throw so the caller can handle it
    } finally {
      if (mountedRef.current) {
        setIsUploading(false);
      }
    }
  }, [bookId, fetchVideos]);

  // Batch-resolve all MediaRefs to blob URLs and overlay them into the
  // `fileUrl` field. Consumers continue to read `fileUrl` unchanged.
  const allRefs = useMemo<MediaRef[]>(
    () => videos.map((v) => v.mediaRef).filter((r): r is MediaRef => r !== null),
    [videos],
  );
  const { urlMap } = useGDriveMediaBatch(allRefs);

  const resolvedVideos = useMemo<UserVideo[]>(
    () =>
      videos.map((v) => ({
        ...v,
        fileUrl: v.mediaRef ? urlMap.get(v.mediaRef.fileId) ?? '' : '',
      })),
    [videos, urlMap],
  );

  return {
    videos: resolvedVideos,
    isLoading,
    error,
    uploadVideo,
    isUploading,
    uploadError,
    refresh: fetchVideos,
  };
}
