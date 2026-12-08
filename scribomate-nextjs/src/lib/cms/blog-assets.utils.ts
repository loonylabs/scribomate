/**
 * Blog Asset Upload Utilities
 *
 * Helpers for uploading/deleting blog images via the admin API.
 * Mirrors the pattern of featured-assets.utils.ts.
 *
 * @since Blog CMS
 */

const UPLOAD_API = '/api/admin/cms/blog-assets';

export type ImageExtension = 'jpg' | 'png' | 'webp' | 'gif';

export function imageExtensionFromMime(mimeType?: string): ImageExtension {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}

export function buildBlogInlinePath(postId: string, baseName: string, mimeType: string): string {
  const ext = imageExtensionFromMime(mimeType);
  const safeName = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'image';
  return `${postId}/inline/${safeName}-${Date.now()}.${ext}`;
}

export async function uploadBlogAsset(file: File, storagePath: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('path', storagePath);

  const res = await fetch(UPLOAD_API, {
    method: 'POST',
    body: formData,
  });

  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || 'Upload failed');
  }
  return json.data.publicUrl as string;
}

export async function deleteBlogAsset(storagePath: string): Promise<void> {
  const res = await fetch(UPLOAD_API, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: storagePath }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new Error(json?.error?.message || 'Delete failed');
  }
}
