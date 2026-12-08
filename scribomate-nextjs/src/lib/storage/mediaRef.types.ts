// src/lib/storage/mediaRef.types.ts

import type { CachePolicy } from './cachePolicy.config';

/**
 * Typed, opaque reference to a media asset.
 *
 * Consumer code passes `MediaRef` through the system; blob-URL resolution
 * happens inside `useGDriveMedia` / `useGDriveMediaBatch`. The type is a
 * discriminated union so future providers (e.g. Supabase direct) can be
 * added without silently breaking existing consumers.
 *
 * Why not a URL string?
 * URL-strings historically leaked Railway-proxy paths into consumers and
 * bypassed the adapter abstraction. `MediaRef` is opaque — consumers cannot
 * construct a `<audio src={ref}>` even if they wanted to; they MUST go
 * through the `<GDriveAudio ref={...}>` component that resolves to a blob.
 */
export type MediaRef =
  | GDriveMediaRef;

export interface GDriveMediaRef {
  kind: 'gdrive';
  fileId: string;
  mimeType?: string;
  sizeBytes?: number;
  cachePolicy: CachePolicy;
}

/**
 * Type-guard helper — returns true when the ref points at Google Drive.
 * Useful once additional `kind` variants exist.
 */
export function isGDriveMediaRef(ref: MediaRef | null | undefined): ref is GDriveMediaRef {
  return ref?.kind === 'gdrive';
}
