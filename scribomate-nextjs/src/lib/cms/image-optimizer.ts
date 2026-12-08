/**
 * Detect URLs the Next.js 16 image optimizer cannot proxy.
 *
 * Background: Next.js 16 blocks private IPs (127.0.0.1, localhost, 10.x, etc.)
 * in the image optimizer as SSRF defense, regardless of `remotePatterns`.
 * Public URLs on *.supabase.co or our CDN work normally and get optimized.
 *
 * @since Blog CMS
 */

const PRIVATE_HOST_PATTERN = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

export function shouldSkipImageOptimization(url?: string | null): boolean {
  if (!url) return false;
  return PRIVATE_HOST_PATTERN.test(url);
}
