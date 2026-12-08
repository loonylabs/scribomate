/**
 * Featured Book Assets Utilities
 *
 * Helpers for uploading/deleting featured book assets (PDF, audio, cover)
 * to the public Supabase bucket via admin API.
 *
 * @since Featured Book Preview
 */

const UPLOAD_API = '/api/admin/cms/featured-assets';

export type CoverExtension = 'jpg' | 'png' | 'webp';

/**
 * Derive the storage file extension for a cover image from its MIME type.
 * Falls back to 'jpg' when the MIME type is unknown or not supported.
 */
export function coverExtensionFromMime(mimeType?: string): CoverExtension {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}

/**
 * Build the storage path for a featured book asset.
 * Pattern: {channelName}/{slug}/{filename}
 *
 * For cover images, the extension is derived from the MIME type so the file
 * is served with a matching Content-Type and OG scrapers respect it.
 */
export function buildFeaturedAssetPath(
  channelName: string,
  slug: string,
  type: 'pdf' | 'audio' | 'cover',
  mimeType?: string,
): string {
  if (type === 'pdf') return `${channelName}/${slug}/book.pdf`;
  if (type === 'audio') return `${channelName}/${slug}/audio.mp3`;
  const ext = coverExtensionFromMime(mimeType);
  return `${channelName}/${slug}/cover.${ext}`;
}

/**
 * Upload a file to the featured-book-assets bucket via admin API.
 * Returns the public URL on success.
 *
 * When `channelBookId` is provided AND the file is an image, the API
 * persists the resulting public URL into `cms_channel_books.public_cover_url`
 * atomically (with rollback on DB failure), so no separate PATCH is needed.
 */
export async function uploadFeaturedAsset(
  file: File,
  storagePath: string,
  channelBookId?: string,
): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('path', storagePath);
  if (channelBookId) {
    formData.append('channelBookId', channelBookId);
  }

  const res = await fetch(UPLOAD_API, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Upload failed' }));
    throw new Error(error.message || `Upload failed (${res.status})`);
  }

  const json = await res.json();
  return json.data.publicUrl;
}

/**
 * Delete a file from the featured-book-assets bucket via admin API.
 */
export async function deleteFeaturedAsset(storagePath: string): Promise<void> {
  const res = await fetch(UPLOAD_API, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: storagePath }),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Delete failed' }));
    throw new Error(error.message || `Delete failed (${res.status})`);
  }
}

/**
 * Delete all cover.* files in the asset folder of a channel book AND clear
 * `public_cover_url` on the corresponding row — atomic from the caller's view.
 */
export async function deleteFeaturedCover(
  storagePath: string,
  channelBookId: string,
): Promise<void> {
  const res = await fetch(UPLOAD_API, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: storagePath,
      channelBookId,
      deleteAllCovers: true,
    }),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Delete failed' }));
    throw new Error(error.message || `Delete failed (${res.status})`);
  }
}
