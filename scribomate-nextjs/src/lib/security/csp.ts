/**
 * Content-Security-Policy builder (pure; used by next.config.ts).
 *
 * `NEXT_PUBLIC_SUPABASE_URL` is inlined at BUILD time, and next.config.ts
 * `headers()` is evaluated when the build/server starts: changing the URL
 * requires a rebuild.
 */

export interface CspOptions {
  nodeEnv: string | undefined;
  /** Raw `NEXT_PUBLIC_SUPABASE_URL`. Missing or invalid => baseline policy. */
  supabaseUrl: string | undefined;
}

export interface SupabaseOrigins {
  http: string; // e.g. http://127.0.0.1:54321
  ws: string; // e.g. ws://127.0.0.1:54321
}

// Dot-separated non-empty labels of letters, digits, hyphen (punycode IDN fits),
// or a bracketed IPv6 literal. Rejects `*`, `%`, `;`, `,`, quotes, empty labels
// and a trailing dot, so the host can never be a CSP wildcard or inject tokens.
const HOST_RE = /^(?:[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*|\[[0-9A-Fa-f:.]+\])$/;

function isSafeHost(hostname: string): boolean {
  return HOST_RE.test(hostname);
}

/**
 * Exact http(s) origin of the configured Supabase URL plus the matching
 * ws(s) origin for Realtime. Returns null for anything that is not a valid
 * http(s) URL with a host (fail closed: the caller then adds nothing).
 */
export function deriveSupabaseOrigins(raw: string | undefined): SupabaseOrigins | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!isSafeHost(url.hostname)) return null;
  if (url.port !== '' && !(Number(url.port) >= 1 && Number(url.port) <= 65535)) return null;
  // `URL.origin` drops credentials, path, query; keeps a non-default port.
  const http = url.origin;
  const ws = http.replace(/^http/, 'ws'); // http->ws, https->wss
  return { http, ws };
}

export function buildContentSecurityPolicy({ nodeEnv, supabaseUrl }: CspOptions): string {
  const dev = nodeEnv === 'development';
  const prod = nodeEnv === 'production';
  const sb = deriveSupabaseOrigins(supabaseUrl);

  return [
    "default-src 'self'",
    // Scripts: self + inline for Next.js hydration + eval for dev
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    // Styles: self + inline for styled-jsx and Tailwind
    "style-src 'self' 'unsafe-inline'",
    // Images: self + data URIs + https (+ the configured Supabase origin, which
    // may be plain http for a local/self-hosted instance) + local Supabase in dev
    dev
      ? "img-src 'self' data: http://127.0.0.1:* https: blob:"
      : ['img-src', "'self'", 'data:', 'https:', ...(sb ? [sb.http] : []), 'blob:'].join(' '),
    // Fonts: self + Google Fonts
    "font-src 'self' https://fonts.gstatic.com",
    // Media: self + Supabase Storage + Google Cloud Storage for video exports
    // In development: permissive (http: + https:) for Remotion Player + local Supabase
    // (localhost vs 127.0.0.1 hostname mismatch requires wildcard)
    dev
      ? "media-src 'self' data: http: https: blob:"
      : [
          'media-src',
          "'self'",
          'data:',
          ...(sb ? [sb.http] : []),
          'https://*.supabase.co',
          'https://storage.googleapis.com',
          'blob:',
        ].join(' '),
    // Connect: API calls to Supabase + blob: for AudioComparePlayer
    // (decodeAudioData fetches the cached blob URL via `fetch()` —
    // CSP `*` does NOT match `blob:` per spec, so it must be listed explicitly).
    // Development: permissive for HMR WebSocket (any port) and local Supabase.
    // Production: strict allowlist; the hosted wildcard stays for the hosted
    // case, the exact configured origin (+ ws/wss for Realtime) is added so
    // self-hosted/local Supabase works without editing the policy.
    dev
      ? 'connect-src * blob:'
      : [
          'connect-src',
          "'self'",
          ...(sb ? [sb.http, sb.ws] : []),
          'https://*.supabase.co',
          'wss://*.supabase.co',
          'https://www.googleapis.com',
          'https://accounts.google.com',
          'blob:',
        ].join(' '),
    // Frames: none needed (Lemon Squeezy uses external checkout links, not iframes)
    "frame-src 'self'",
    // Frame ancestors: prevent embedding
    "frame-ancestors 'none'",
    // Form actions: self only
    "form-action 'self'",
    // Base URI: self only
    "base-uri 'self'",
    // Worker: self only — Service Worker for PWA offline support
    "worker-src 'self'",
    // Manifest: self only — Web App Manifest for PWA install
    "manifest-src 'self'",
    // Upgrade insecure requests in production — except when the operator
    // configured a plain-http Supabase origin: the upgrade would rewrite those
    // requests to https and break a LAN self-hosted instance (loopback is
    // exempt in browsers, other hosts are not).
    prod && !sb?.http.startsWith('http:') ? 'upgrade-insecure-requests' : '',
  ]
    .filter(Boolean)
    .join('; ');
}
