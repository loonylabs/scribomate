'use client';

/**
 * PlayerCover — large square cover above the player controls.
 *
 * Resolution hierarchy:
 *   1. Existing illustration cover (Lite-generated or Story-Spark-generated)
 *      → rendered via <GDriveImage> (direct GDrive blob fetch).
 *   2. Mira hero-card image (`fallbackImageUrl`) — zero-cost fallback for
 *      Mira books that never ran Illustration-Lite. Plain <img> on a signed
 *      Supabase Storage URL (bytes PWA-cached, like AdventureAvatar).
 *   3. Fallback <BookCover> — CSS-only, deterministic from book.id.
 *
 * No Railway egress in any path: GDriveImage uses useGDriveMedia, the Mira
 * fallback hits Supabase Storage directly, and BookCover renders zero image
 * requests.
 */

import React from 'react';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { BookCover, type CoverBook } from '@/components/shared/BookCover';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface PlayerCoverProps {
  book: CoverBook;
  /** Pre-resolved illustration MediaRef, when available. Falls back to BookCover. */
  illustrationMediaRef?: MediaRef | null;
  /**
   * Mira hero-card image URL — zero-cost cover fallback used only when no real
   * illustration MediaRef exists. A signed Supabase Storage URL, rendered as a
   * plain <img>. Falls through to <BookCover> when absent.
   */
  fallbackImageUrl?: string | null;
  className?: string;
}

export function PlayerCover({
  book,
  illustrationMediaRef,
  fallbackImageUrl,
  className,
}: PlayerCoverProps) {
  return (
    <div
      className={
        'relative aspect-square w-full max-w-[min(62vh,18rem)] sm:max-w-md mx-auto overflow-hidden rounded-2xl ' +
        'shadow-xl shadow-black/30 ' +
        (className ?? '')
      }
    >
      {illustrationMediaRef ? (
        <GDriveImage
          mediaRef={illustrationMediaRef}
          alt={book.title}
          className="w-full h-full object-cover"
        />
      ) : fallbackImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={fallbackImageUrl}
          alt={book.title}
          // Mira fallback cover — CORS load so the Service Worker caches only
          // successful responses (see src/sw.ts Mira matcher).
          crossOrigin="anonymous"
          className="w-full h-full object-cover"
        />
      ) : (
        <BookCover book={book} />
      )}
    </div>
  );
}
