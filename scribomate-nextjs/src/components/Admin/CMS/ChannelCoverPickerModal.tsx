'use client';

/**
 * ChannelCoverPickerModal
 *
 * Admin-only picker that lists the current book's 16:9 thumbnails
 * (from book_data.book.thumbnails[]) and copies the selected one into
 * the channel cover slot via the atomic copy-from-thumbnail route.
 *
 * Graceful degradation: items whose storageRef is unavailable are rendered
 * disabled with a tooltip. Failures in the copy step keep the modal open
 * so the admin can retry or pick a different thumbnail. The manual upload
 * path remains the always-visible fallback in the parent dialog.
 *
 * @since Story ch02 channel-cover-picker
 */

import React, { useCallback, useEffect, useState } from 'react';
import { X, Loader2, ImagesIcon, AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';

import { apiFetch } from '@/lib/api/apiFetch';
export interface ChannelCoverPickerItem {
  id: string;
  imageUrl: string;
  previewUrl: string;
  titleText: string | null;
  subtitleText: string | null;
  generatedAt: string;
  isAccessible: boolean;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  bookId: string;
  channelBookId: string;
  channelName: string;
  slug: string;
  onPicked: (publicUrl: string) => void;
}

type State = 'loading' | 'empty' | 'error' | 'loaded';

export function ChannelCoverPickerModal({
  isOpen,
  onClose,
  bookId,
  channelBookId,
  channelName,
  slug,
  onPicked,
}: Props) {
  const [state, setState] = useState<State>('loading');
  const [thumbnails, setThumbnails] = useState<ChannelCoverPickerItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);

  const loadThumbnails = useCallback(async () => {
    setState('loading');
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/cms/books/${bookId}/thumbnails`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const items: ChannelCoverPickerItem[] = json?.data?.thumbnails ?? [];
      if (items.length === 0) {
        setThumbnails([]);
        setState('empty');
      } else {
        setThumbnails(items);
        setState('loaded');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load thumbnails');
      setState('error');
    }
  }, [bookId]);

  useEffect(() => {
    if (!isOpen) return;
    loadThumbnails();
  }, [isOpen, loadThumbnails]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !copyingId) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, copyingId]);

  const handlePick = async (item: ChannelCoverPickerItem) => {
    if (!item.isAccessible || copyingId) return;
    setCopyingId(item.id);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/cms/featured-assets/copy-from-thumbnail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelBookId,
          bookId,
          thumbnailId: item.id,
          channelName,
          slug,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
        throw new Error(body?.message || body?.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      onPicked(json.data.publicUrl);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Copy failed');
    } finally {
      setCopyingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50"
      onClick={() => {
        if (!copyingId) onClose();
      }}
    >
      <div
        className="bg-panel border border-border rounded-2xl shadow-xl w-full max-w-3xl mx-4 max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <ImagesIcon className="w-5 h-5 text-accent-violet" />
            <h3 className="text-lg font-semibold text-text-primary">Pick cover from thumbnails</h3>
          </div>
          <button
            onClick={onClose}
            disabled={!!copyingId}
            className="p-1 rounded-lg hover:bg-highlight-hover text-text-muted disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1">
          {state === 'loading' && (
            <div className="flex flex-col items-center justify-center py-16 text-text-muted">
              <Loader2 className="w-6 h-6 animate-spin mb-2" />
              <p className="text-sm">Loading thumbnails…</p>
            </div>
          )}

          {state === 'empty' && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <ImagesIcon className="w-8 h-8 text-text-muted mb-3" />
              <p className="text-sm text-text-primary mb-1">No 16:9 thumbnails found</p>
              <p className="text-xs text-text-muted max-w-md">
                Generate one in the Export Studio first, or use the manual upload
                button in the parent dialog.
              </p>
            </div>
          )}

          {state === 'error' && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <AlertTriangle className="w-8 h-8 text-red-500 mb-3" />
              <p className="text-sm text-text-primary mb-1">Failed to load thumbnails</p>
              <p className="text-xs text-text-muted mb-4 max-w-md">
                {error ?? 'Unknown error. Please use manual upload as a fallback.'}
              </p>
              <Button variant="secondary" size="sm" onClick={loadThumbnails}>
                <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retry
              </Button>
            </div>
          )}

          {state === 'loaded' && (
            <div className="space-y-3">
              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {thumbnails.map((item) => {
                  const disabled = !item.isAccessible;
                  const isCopying = copyingId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePick(item)}
                      disabled={disabled || !!copyingId}
                      title={
                        disabled
                          ? 'This thumbnail is not accessible (storage unavailable)'
                          : undefined
                      }
                      className={cn(
                        'group relative aspect-[16/9] rounded-lg overflow-hidden border bg-highlight transition-all',
                        disabled
                          ? 'border-border opacity-50 cursor-not-allowed'
                          : 'border-border hover:border-accent-violet hover:ring-2 hover:ring-accent-violet/40 cursor-pointer',
                      )}
                    >
                      {/* Admin-only proxy; relative URL, Auth via session cookie. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        // eslint-disable-next-line no-restricted-syntax -- previewUrl is a `/api/admin/storage/proxy` URL, not GDrive.
                        src={item.previewUrl}
                        alt={item.titleText ?? 'Thumbnail'}
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                      />
                      {isCopying && (
                        <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                          <Loader2 className="w-6 h-6 text-white animate-spin" />
                        </div>
                      )}
                      {item.titleText && (
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1">
                          <p className="text-xs text-white truncate">{item.titleText}</p>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-border">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={!!copyingId}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
