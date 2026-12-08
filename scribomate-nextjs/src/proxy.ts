/**
 * proxy.ts - Next.js 16 Route Protection & Rate Limiting
 *
 * Replaces middleware.ts in Next.js 16+
 * Runs on Node.js runtime (not Edge)
 *
 * Security Features:
 * - Authentication check for protected routes
 * - Rate limiting for API routes (F-005)
 * - Feature flag enforcement
 *
 * Security Note: This is the FIRST layer of protection.
 * For critical operations, also validate in Server Components/Actions.
 */
import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { isFeatureEnabled, type FeatureFlag } from '@/lib/config/featureFlags';
import {
  checkGlobalRateLimit,
  checkAiRateLimit,
  getClientIp,
  getRateLimitHeaders,
} from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';
import {
  computeLocaleRewriteTarget,
  DEFAULT_LOCALE,
  disabledLocaleRedirect,
  extractLocaleFromPath,
  isEnabledLocale,
  isMarketingPath,
  localizedHref,
  shouldRedirectDePrefix,
  stripLocaleFromPath,
  type Locale,
} from '@/lib/i18n/locale';
import { APP_VERSION, MIN_CLIENT_VERSION } from '@/lib/config/version.config';

/**
 * Sets the version headers on /api/* responses. On the client, the `apiFetch`
 * wrapper reads these headers and raises the ForceUpdateModal when
 * `X-Min-Client-Version > APP_VERSION` (of the rendered client bundle).
 */
function applyVersionHeaders(res: NextResponse, pathname: string): void {
  if (pathname.startsWith('/api/')) {
    res.headers.set('X-App-Version', APP_VERSION);
    res.headers.set('X-Min-Client-Version', MIN_CLIENT_VERSION);
  }
}

// Routes that don't require authentication
const PUBLIC_ROUTES = [
  '/',
  '/login',
  '/register',
  '/auth',
  '/auth/callback',
  '/legal',
  '/pricing',
  // Public content pages
  '/faq',
  '/about',
  '/credit-promo',
  '/channels',
  '/blog',
  // Public APIs
  '/api/auth',
  '/api/cms',
  // Satori-generated OG images (landing, locale-aware). Must be reachable by
  // unauthenticated link-preview crawlers (WhatsApp, Teams, Slack, Discord,
  // Twitter/X, LinkedIn) — otherwise shared links render text-only cards.
  '/api/og',
  // Webhooks (external services, no auth cookies)
  '/api/lemon-squeezy/webhook',
  '/api/webhooks',
  // Cron jobs (auth via CRON_SECRET bearer token, not session)
  '/api/cron',
  // Backup system (auth via BACKUP_CRON_SECRET bearer token, not session)
  '/api/system/backup',
  // Order confirmation retry sweep (auth via EMAIL_RETRY_CRON_SECRET bearer
  // token, not session). Forgetting this entry does not break loudly: the
  // proxy answers the scheduler 401 forever and the route never runs, which
  // looks exactly like "there was nothing to retry".
  '/api/system/order-confirmations',
  // Debug memory metrics (auth via DEBUG_METRICS_SECRET bearer token, not
  // session; route self-auths with timingSafeEqual). Intentionally NOT in
  // RATE_LIMIT_EXCLUDED so abuse stays capped.
  '/api/debug/memory',
  // Storage proxy (auth via signed token OR session - route handles auth internally)
  '/api/storage/proxy',
  // Internal storage proxy (re03 rename). Route enforces its own auth via
  // `spt` query token or `X-Internal-Proxy-Secret` header — session auth
  // would block server-render fetches from the Remotion worker, which has
  // no user cookies but carries a valid signed token.
  '/api/storage/internal-proxy',
];

// Static assets and Next.js internals to skip
const SKIP_PATTERNS = [
  '/_next',
  '/favicon.ico',
  '/icon.svg',
  '/apple-icon',
  '/opengraph-image',
  '/twitter-image',
  '/robots.txt',
  '/sitemap.xml',
];

// Routes that are feature-flagged (redirect to home if disabled)
const FEATURE_FLAGGED_ROUTES: Record<string, FeatureFlag> = {};

// Routes that use AI rate limiting (stricter: 30 req/min)
const AI_ROUTE_PATTERNS = ['/api/ai/', '/api/whiteboard/', '/api/mira-cards/'];

// Routes excluded from rate limiting (webhooks are already auth'd via HMAC)
const RATE_LIMIT_EXCLUDED = ['/api/lemon-squeezy/webhook', '/api/health', '/api/cron/'];

// API routes accessible by pending users (non-public, require auth)
// Public routes are already handled earlier — these are additional exceptions.
const PENDING_ALLOWED_API_ROUTES = [
  '/api/users/role',
  '/api/users/quota',
  '/api/users/usage',
  '/api/compliance/tos',
];

// Admin-only surface: Book Creator and Section Creator.
//
// The mode-selection card was gated behind isAdmin in April (ee419e64c) with
// the note "Book Creator stays reachable as editor for existing books" — but
// only the card was hidden. The pages themselves and their exclusive API
// routes stayed open to every logged-in user who knew a URL. Gating here
// covers pages and APIs in one place, so no new entry point can reopen it.
//
// Only routes used EXCLUSIVELY by these two wizards belong here. The entity
// routes (/api/ai/character/create etc.) are shared with the Whiteboard,
// World Editor and Series Manager — gating those would break normal users.
// `/whiteboard/extraction` belongs to this surface too: its only exit is the
// "Launch Book Creator" CTA, so leaving it open would just move the dead end
// one screen later. The rest of the whiteboard stays open to everyone.
const ADMIN_ONLY_PAGES = ['/book-creator', '/section-creator', '/whiteboard/extraction'];
const ADMIN_ONLY_API_ROUTES = ['/api/ai/section-wizard'];

// Verified-by-middleware request headers used to forward user identity to
// downstream Server Components, eliminating duplicate auth.getUser() calls.
// SECURITY: incoming values for these are ALWAYS stripped before the
// middleware sets the verified value, so an external client cannot inject
// a fake user via X-Proxy-User-* headers.
export const PROXY_USER_HEADERS = {
  id: 'x-proxy-user-id',
  role: 'x-proxy-user-role',
  status: 'x-proxy-user-account-status',
} as const;

interface CookieOp {
  name: string;
  value: string;
  options: Record<string, unknown>;
}

/**
 * Check if path uses AI rate limiting
 */
function isAiRoute(pathname: string): boolean {
  return AI_ROUTE_PATTERNS.some((pattern) => pathname.startsWith(pattern));
}

/**
 * Check if path is excluded from rate limiting
 */
function isRateLimitExcluded(pathname: string): boolean {
  return RATE_LIMIT_EXCLUDED.some((pattern) => pathname.startsWith(pattern));
}

/**
 * Check if a route is public (doesn't require auth).
 *
 * Locale-aware: checks both the raw path and the locale-stripped variant, so
 * `/en/pricing` is recognised as public just like `/pricing` — no duplicate
 * entries needed in `PUBLIC_ROUTES`.
 */
export function isPublicRoute(pathname: string): boolean {
  const stripped = stripLocaleFromPath(pathname);
  const candidates = stripped === pathname ? [pathname] : [pathname, stripped];
  return candidates.some((path) =>
    PUBLIC_ROUTES.some(
      (route) => path === route || path.startsWith(`${route}/`)
    )
  );
}

/**
 * Check if an API route is accessible to pending users
 */
function isPendingAllowedRoute(pathname: string): boolean {
  return PENDING_ALLOWED_API_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

/**
 * Check if a path belongs to the admin-only Book/Section Creator surface.
 *
 * Locale-aware for the same reason `isPublicRoute` is: these are app routes
 * without a locale prefix today, but a prefixed variant must not slip past.
 */
function isAdminOnlyPath(pathname: string): boolean {
  const stripped = stripLocaleFromPath(pathname);
  const candidates = stripped === pathname ? [pathname] : [pathname, stripped];
  return candidates.some((path) =>
    [...ADMIN_ONLY_PAGES, ...ADMIN_ONLY_API_ROUTES].some(
      (route) => path === route || path.startsWith(`${route}/`)
    )
  );
}

/**
 * Get account status and role for a user.
 *
 * No in-memory cache: an admin approval needs to take effect immediately on
 * the user's next request, not propagate through a 60s window. The cost is
 * one indexed primary-key lookup (~5-10 ms) per protected request, which
 * the rate-limit budget already tolerates. Multi-instance deployments
 * therefore see fully consistent reads across replicas with no shared cache.
 */
async function getAccountInfo(userId: string): Promise<{ status: string; role: string }> {
  const adminClient = getAdminClient();
  const { data } = await adminClient
    .from('user_profiles')
    .select('account_status, role')
    .eq('id', userId)
    .single();

  return {
    status: (data as { account_status?: string } | null)?.account_status || 'pending',
    role: (data as { role?: string } | null)?.role || 'user',
  };
}

/**
 * Check if path should be skipped (static assets, etc.)
 */
function shouldSkip(pathname: string): boolean {
  return SKIP_PATTERNS.some((pattern) => pathname.startsWith(pattern));
}

/**
 * Allowlist for the incoming `Host` request header. Used as defense-in-depth
 * against rewrite-/redirect-driven SSRF — see comments in `proxy()`.
 *
 * Allowed:
 *   - The configured production host (`NEXT_PUBLIC_APP_URL`).
 *   - `localhost` and `127.0.0.1` on any port (dev + tests).
 *   - `*.up.railway.app` (Railway preview domains).
 */
const PROD_APP_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'https://scribomate.ai').host;
  } catch {
    return 'scribomate.ai';
  }
})();

// Known ngrok tunnel host suffixes (dev-only allowlist — see isAllowedHost).
const NGROK_HOST_SUFFIXES = [
  '.ngrok-free.dev',
  '.ngrok-free.app',
  '.ngrok.dev',
  '.ngrok.app',
  '.ngrok.io',
];

export function isAllowedHost(hostHeader: string): boolean {
  if (!hostHeader) return false;
  if (hostHeader === PROD_APP_HOST) return true;
  // Hardcoded production fallback — `NEXT_PUBLIC_APP_URL` may not be set
  // in test/CI envs, but `scribomate.ai` is always our prod host.
  if (hostHeader === 'scribomate.ai' || hostHeader === 'www.scribomate.ai') return true;
  // IPv6 literal `[::1]` — keep brackets in the comparison; an optional `:port`
  // can come after the closing bracket.
  if (hostHeader === '[::1]' || hostHeader.startsWith('[::1]:')) return true;
  // Strip port for the dev/loopback checks.
  const hostname = hostHeader.split(':')[0]?.toLowerCase() ?? '';
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  if (hostname.endsWith('.up.railway.app')) return true;
  // Dev-only: allow ngrok tunnel hosts so local Lemon Squeezy webhook testing
  // works (LS must reach the webhook via a public URL). NEVER enabled in
  // production — this allowlist is the SSRF guard, and a wildcard tunnel host
  // in prod would reopen the open-proxy hole documented above.
  // ngrok free-tier domains have shifted over time (.ngrok.io → .ngrok-free.app
  // → .ngrok-free.dev), so we cover the known suffixes rather than a single one.
  if (process.env.NODE_ENV !== 'production' && NGROK_HOST_SUFFIXES.some((s) => hostname.endsWith(s))) {
    return true;
  }
  return false;
}

/**
 * Check if path has an extension that indicates a static asset.
 *
 * Restricted to the actual static-asset extensions we serve. Without a
 * whitelist, generic `.xml` URLs (`/blog/rss.xml`) would be treated as
 * static and bypass the proxy — meaning they wouldn't go through the
 * locale-rewrite step and Next.js wouldn't be able to route them to the
 * `[locale]`-segment route handler.
 */
const STATIC_ASSET_EXTENSIONS = /\.(svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?|ttf|eot)$/i;
function isStaticAsset(pathname: string): boolean {
  return STATIC_ASSET_EXTENSIONS.test(pathname);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Build a fresh request-headers object so we can:
  //   1) strip any client-supplied x-proxy-user-* headers (security)
  //   2) inject verified values after auth.getUser()
  // The forwarded headers feed downstream Server Components via Next.js'
  // `headers()` API; they are never sent to the browser.
  const requestHeaders = new Headers(request.headers);
  for (const headerName of Object.values(PROXY_USER_HEADERS)) {
    requestHeaders.delete(headerName);
  }
  // Strip locale-routing headers too — proxy.ts is the sole authority for
  // these, and we don't want a request that bypasses the matcher to forge
  // them. They are set further down, after URL-locale resolution.
  requestHeaders.delete('x-locale');
  requestHeaders.delete('x-pathname');

  // For static assets, return immediately without any auth or cookies.
  if (shouldSkip(pathname) || isStaticAsset(pathname)) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  // ===========================================================================
  // HOST-HEADER ALLOWLIST (defense-in-depth against SSRF via rewrite paths).
  //
  // `NextResponse.rewrite()` and `NextResponse.redirect()` build URLs from
  // `request.url` (which reflects the Host header). A future code change
  // could accidentally construct a rewrite path that passes the Host header
  // through into the rewrite header — if the URL carries a host that differs
  // from the request host, Next.js proxies the request to that URL (open
  // proxy / SSRF; see the SECURITY-CRITICAL note in `buildResponse` below).
  //
  // Requests with an unknown host are rejected explicitly. Allowed:
  //   - the production host from NEXT_PUBLIC_APP_URL
  //   - localhost / 127.0.0.1 for dev (any port)
  //   - Railway preview domains (.up.railway.app)
  // ===========================================================================
  const hostHeader = request.headers.get('host') ?? '';
  if (!isAllowedHost(hostHeader)) {
    return new NextResponse('Bad Request: untrusted Host header', { status: 400 });
  }

  // ===========================================================================
  // CASE-FOLD UPPERCASE LOCALE PREFIX → CANONICAL LOWERCASE URL (308)
  //
  // Crawlers and link cleaners occasionally upper-case path segments.
  // `/EN/pricing` must redirect to `/en/pricing`, otherwise Google sees two
  // variants — and our locale resolvers are case-sensitive.
  //
  // The case fold is combined with the `/de/` prefix strip (see the block
  // below) so `/De/pricing` lands on `/pricing` in ONE 308 hop instead of a
  // chain `/De/pricing → /de/pricing → /pricing` (Google penalises redirect
  // chains).
  // ===========================================================================
  const upperPrefixMatch = pathname.match(/^\/([Dd][Ee]|[Ee][Nn])(\/|$)/);
  if (upperPrefixMatch && upperPrefixMatch[1] !== upperPrefixMatch[1].toLowerCase()) {
    const lowercased =
      '/' + upperPrefixMatch[1].toLowerCase() + pathname.slice(upperPrefixMatch[0].length - upperPrefixMatch[2].length);
    // Collapse the `/de/`-strip into the same redirect — saves a hop.
    const finalPath = shouldRedirectDePrefix(lowercased) ?? lowercased;
    const redirectUrl = new URL(finalPath, request.url);
    redirectUrl.search = request.nextUrl.search;
    return NextResponse.redirect(redirectUrl, 308);
  }

  // ===========================================================================
  // /de/ PREFIX → CANONICAL URL (308 Permanent Redirect)
  //
  // By design the default locale (DE) has NO URL prefix. If someone requests
  // `/de/pricing` (e.g. a crawler following a mistyped URL, a broken link), we
  // redirect to `/pricing` — otherwise Google would see two variants of the
  // same page and a duplicate-content problem. 308 rather than 301 because
  // POSTs to marketing routes are unrealistic and 308 preserves the method.
  // ===========================================================================
  const dePrefixCanonical = shouldRedirectDePrefix(pathname);
  if (dePrefixCanonical) {
    const redirectUrl = new URL(dePrefixCanonical, request.url);
    redirectUrl.search = request.nextUrl.search;
    return NextResponse.redirect(redirectUrl, 308);
  }

  // ===========================================================================
  // DISABLED LOCALE → GERMAN EQUIVALENT (307 Temporary Redirect)
  //
  // English is switched off as long as the legally required texts are not
  // available in English (ENABLED_LOCALES in lib/i18n/locale.ts). Indexed
  // `/en/` URLs must therefore not lead nowhere.
  //
  // 307 and not 308: disabling is a switch, not an abandonment of the
  // language. A permanent redirect would make search engines forget the
  // English URLs — winning them back would cost more than the translation
  // itself.
  // ===========================================================================
  const disabledLocaleTarget = disabledLocaleRedirect(pathname);
  if (disabledLocaleTarget) {
    const redirectUrl = new URL(disabledLocaleTarget, request.url);
    redirectUrl.search = request.nextUrl.search;
    return NextResponse.redirect(redirectUrl, 307);
  }

  // Cookie operations are buffered until the response is created — they
  // can't be applied earlier because the response object doesn't exist yet
  // (we only know the final request headers after auth resolution).
  const cookieOps: CookieOp[] = [];

  // ===========================================================================
  // LOCALE COOKIE — source-of-truth hierarchy:
  //   1. URL prefix (`/en/...` ⇒ 'en'; otherwise 'de') — marketing paths only
  //   2. Existing cookie (for non-marketing paths such as /login, /dashboard)
  //   3. Accept-Language header
  //   4. Default 'de'
  //
  // Goal: the i18next client and the server render ALWAYS show the URL's
  // language — no drift when the cookie is still DE but the user navigates
  // to /en/....
  // ===========================================================================
  const existingLocaleCookie = request.cookies.get('i18nextLng')?.value;
  const acceptLanguage =
    request.headers.get('accept-language')?.toLowerCase() ?? '';

  let resolvedLocale: Locale;
  if (isMarketingPath(pathname)) {
    resolvedLocale = extractLocaleFromPath(pathname);
  } else if (existingLocaleCookie?.startsWith('de')) {
    resolvedLocale = 'de';
  } else if (existingLocaleCookie?.startsWith('en')) {
    resolvedLocale = 'en';
  } else if (acceptLanguage.startsWith('en')) {
    resolvedLocale = 'en';
  } else {
    resolvedLocale = 'de';
  }

  // A disabled locale must not survive the resolution above.
  //
  // The marketing branch is covered by `disabledLocaleRedirect` further up,
  // the other two are not: they predate the locale switch. A browser asking
  // for English got an English app behind them — including the checkout,
  // which `locale.ts` explicitly excludes as long as the legally required
  // texts are not available in English.
  //
  // This also heals existing users with an `en` cookie: the cookie write
  // below kicks in as soon as cookie and result diverge.
  if (!isEnabledLocale(resolvedLocale)) {
    resolvedLocale = DEFAULT_LOCALE;
  }

  if (existingLocaleCookie !== resolvedLocale) {
    cookieOps.push({
      name: 'i18nextLng',
      value: resolvedLocale,
      options: { path: '/', maxAge: 31_536_000, sameSite: 'lax' },
    });
  }

  // Forward verified locale + pathname to Server Components via request headers.
  // Lets Root-Layout render `<html lang={locale}>` and any Server Component
  // read the resolved locale without re-deriving it from cookies/URL.
  requestHeaders.set('x-locale', resolvedLocale);
  requestHeaders.set('x-pathname', pathname);

  // ===========================================================================
  // RATE LIMITING (F-005) - Apply to API routes
  // ===========================================================================
  let rateLimitHeaders: Record<string, string> = {};
  if (pathname.startsWith('/api/') && !isRateLimitExcluded(pathname)) {
    const ip = getClientIp(request.headers);
    const rateLimit = isAiRoute(pathname)
      ? checkAiRateLimit(ip)
      : checkGlobalRateLimit(ip);

    if (!rateLimit.success) {
      const retryAfter = Math.ceil((rateLimit.resetTime - Date.now()) / 1000);
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: 'Too many requests. Please try again later.',
            details: { retryAfter, limit: rateLimit.limit },
          },
        },
        {
          status: 429,
          headers: {
            ...getRateLimitHeaders(rateLimit),
            'Retry-After': retryAfter.toString(),
          },
        }
      );
    }

    rateLimitHeaders = getRateLimitHeaders(rateLimit);
  }

  // ===========================================================================
  // SINGLE AUTH RESOLUTION
  //
  // One Supabase client + one auth.getUser() call per request. The verified
  // user — and their account status/role if known — is then forwarded to
  // downstream Server Components via request headers, so pages don't need
  // to re-fetch.
  //
  // Supabase's setAll callback writes refreshed-token cookies into our
  // buffer; they're applied to the response at the end.
  // ===========================================================================
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieOps.push({ name, value, options: options ?? {} })
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let accountInfo: { status: string; role: string } | null = null;
  if (user) {
    accountInfo = await getAccountInfo(user.id);
    requestHeaders.set(PROXY_USER_HEADERS.id, user.id);
    requestHeaders.set(PROXY_USER_HEADERS.role, accountInfo.role);
    requestHeaders.set(PROXY_USER_HEADERS.status, accountInfo.status);
  }

  // ===========================================================================
  // BUILD RESPONSE WITH FINAL HEADERS
  //
  // From here on, all branches share these prepared headers/cookies.
  //
  // Optional `rewriteTarget`: for unprefixed DE marketing routes we inject the
  // `/de/` prefix internally (`/pricing` → render `/de/pricing`) so the
  // `[locale]` segment in the App Router matches. The user-facing URL stays
  // unchanged.
  // ===========================================================================
  const buildResponse = (rewriteTarget?: string | null) => {
    let res: NextResponse;
    if (rewriteTarget) {
      // SECURITY-CRITICAL: build the rewrite URL from `request.nextUrl` ONLY —
      // never let the client `Host` header influence the rewrite host. An
      // earlier version of this code interpolated `request.headers.get('host')`
      // into a manually-crafted `x-middleware-rewrite` header. That bypassed
      // Next.js' built-in same-origin check (`relativize-url.js`) and turned
      // the proxy into an open HTTP-proxy: `curl -H 'Host: example.com'`
      // would make Scribomate fetch example.com and stream the response back
      // (verified empirically against Next.js 16).
      //
      // Using `NextResponse.rewrite(URL)` re-engages Next.js' same-origin
      // guard: when the URL's host matches the incoming request's host (it
      // always does, since we clone `request.nextUrl`), the rewrite stays
      // internal. When it doesn't match (which can't happen here), Next.js
      // downgrades to a 308 — safe failure mode.
      const rewriteUrl = request.nextUrl.clone();
      rewriteUrl.pathname = rewriteTarget;
      // search/hash already preserved by clone()
      res = NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
    } else {
      res = NextResponse.next({ request: { headers: requestHeaders } });
    }
    res.headers.set('x-proxy-running', 'true');
    res.headers.set('x-pathname', pathname);
    Object.entries(rateLimitHeaders).forEach(([k, v]) => res.headers.set(k, v));
    applyVersionHeaders(res, pathname);
    cookieOps.forEach((op) => res.cookies.set(op.name, op.value, op.options));
    return res;
  };

  // Compute once — used in every code path that emits buildResponse().
  const localeRewriteTarget = computeLocaleRewriteTarget(pathname);

  const buildRedirect = (url: URL) => {
    const res = NextResponse.redirect(url);
    cookieOps.forEach((op) => res.cookies.set(op.name, op.value, op.options));
    return res;
  };

  // ===========================================================================
  // DASHBOARD REDIRECT — authenticated approved users on `/` go to /dashboard.
  // Pending users stay on `/` to see the marketing + waitlist banner.
  // Anonymous users fall through to the public route handler.
  // ===========================================================================
  if (pathname === '/' && accountInfo) {
    const isApproved = accountInfo.status === 'approved';
    const isPrivileged =
      accountInfo.role === 'admin' || accountInfo.role === 'moderator';
    if (isApproved || isPrivileged) {
      return buildRedirect(new URL('/dashboard', request.url));
    }
  }

  // ===========================================================================
  // PRICING & CREDIT-PROMO REDIRECTS
  // Redirect /pricing client-side router requests immediately to avoid flickering.
  // Unregistered users go to /credit-promo (marketing), logged-in users to /credit-packages.
  // Also, if a logged-in user hits /credit-promo, redirect them to /credit-packages.
  // ===========================================================================
  const strippedPath = stripLocaleFromPath(pathname);
  if (strippedPath === '/pricing') {
    if (user) {
      return buildRedirect(new URL('/credit-packages', request.url));
    } else {
      const redirectTarget = localizedHref('/credit-promo', resolvedLocale);
      return buildRedirect(new URL(redirectTarget, request.url));
    }
  }

  if (strippedPath === '/credit-promo' && user) {
    return buildRedirect(new URL('/credit-packages', request.url));
  }

  // Allow public routes without auth
  if (isPublicRoute(pathname)) {
    return buildResponse(localeRewriteTarget);
  }

  // Check feature flags for specific routes
  const flagName = FEATURE_FLAGGED_ROUTES[pathname];
  if (flagName && !isFeatureEnabled(flagName)) {
    return buildRedirect(new URL('/', request.url));
  }

  if (!user) {
    // For API routes: return 401 JSON response (APIs should not redirect)
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
          },
        },
        { status: 401 }
      );
      applyVersionHeaders(res, pathname);
      return res;
    }

    // For pages: redirect to home with login dialog trigger
    const homeUrl = new URL('/', request.url);
    homeUrl.searchParams.set('login', 'true');
    homeUrl.searchParams.set('returnUrl', pathname);
    return buildRedirect(homeUrl);
  }

  // ===========================================================================
  // PENDING USER ENFORCEMENT - Block pending users from protected API routes
  // ===========================================================================
  if (
    pathname.startsWith('/api/') &&
    !isPendingAllowedRoute(pathname) &&
    accountInfo &&
    accountInfo.status === 'pending' &&
    accountInfo.role === 'user'
  ) {
    const res = NextResponse.json(
      {
        success: false,
        error: {
          code: 'ACCOUNT_PENDING',
          message: 'Account is pending approval',
        },
      },
      { status: 403 }
    );
    applyVersionHeaders(res, pathname);
    return res;
  }

  // ===========================================================================
  // ADMIN-ONLY SURFACE - Book Creator / Section Creator
  // Deliberately `admin` only, not `isPrivileged`: the UI gate in
  // mode-type-selection uses useUserRole().isAdmin, and a server rule that
  // let moderators through would drift from what the menu shows them.
  // ===========================================================================
  if (isAdminOnlyPath(pathname) && accountInfo?.role !== 'admin') {
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json(
        {
          success: false,
          error: {
            code: 'ADMIN_ONLY',
            message: 'Admin privileges required',
          },
        },
        { status: 403 }
      );
      applyVersionHeaders(res, pathname);
      return res;
    }

    // Pages: send them somewhere useful rather than showing an error for a
    // surface they were never offered a link to.
    return buildRedirect(new URL('/dashboard', request.url));
  }

  return buildResponse(localeRewriteTarget);
}

export const config = {
  matcher: [
    // Match all routes except static files. PWA assets (manifest +
    // service-worker) MUST be excluded so they reach the user-agent
    // verbatim — otherwise the marketing-locale redirect breaks the
    // install flow and the SW registration.
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|swe-worker-.*\\.js|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
