import type { NextConfig } from 'next';
import bundleAnalyzer from '@next/bundle-analyzer';
import withSerwistInit from '@serwist/next';
import pkg from './package.json';
import { buildContentSecurityPolicy } from './src/lib/security/csp';

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

// Service Worker is generated at build time from src/sw.ts → public/sw.js.
// Disabled in development to avoid SW caching dev assets and complicating HMR.
const withSerwist = withSerwistInit({
  swSrc: 'src/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV !== 'production',
  // Tell Next to ignore the generated SW file when watching — it's a build
  // artifact, not source.
  cacheOnNavigation: true,
});

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Drop the default `X-Powered-By: Next.js` response header. It only leaks the
  // framework (no functional value) and SEO crawlers flag it as unnecessary.
  // Independent of hosting — Railway's own `Server: railway-edge` is unaffected.
  poweredByHeader: false,

  // Two-Level-Versioning für PWA-Updates: APP_VERSION wird aus package.json
  // build-time injiziert und im Client via src/lib/config/version.config.ts
  // gegen den Server-Header X-Min-Client-Version verglichen.
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },

  // Egress reduction: compress JSON API responses (gzip).
  // Default in Next is true for static assets, but App-Router Route Handlers
  // are often delivered uncompressed in practice. Setting it explicitly +
  // verifying with response headers (Content-Encoding: gzip) on /api/* routes.
  compress: true,

  // Mark optional peer dependencies of @loonylabs/tti-middleware as external
  // so the bundler doesn't error on dynamic requires (Google Cloud provider not used)
  // Mark server-only packages as external so Turbopack doesn't try to bundle them.
  // - @google-cloud/* / @google/genai: optional peer deps of @loonylabs/tti-middleware
  // - @remotion/bundler + @remotion/renderer: heavy Node.js packages with platform binaries
  serverExternalPackages: [
    '@google-cloud/aiplatform',
    '@google/genai',
    '@loonylabs/llm-middleware',
    '@loonylabs/tts-middleware',
    'ffmpeg-static',
    '@remotion/bundler',
    '@remotion/renderer',
  ],

  // Prevent 307 redirects for webhooks (trailing slash normalization)
  skipTrailingSlashRedirect: true,

  // HMR WebSocket Fix: Server must bind to 127.0.0.1 (via --hostname in package.json dev script)
  // because browser accesses via 127.0.0.1 (required for OAuth cookie consistency).
  // Without this, WebSocket HMR fails with "connection failed" causing unwanted page reloads.
  // See: package.json "dev": "next dev --hostname 127.0.0.1"
  allowedDevOrigins: ['http://127.0.0.1:3000', 'http://localhost:3000'],

  // Output file tracing root - pins the monorepo root for standalone builds (Railway)
  outputFileTracingRoot: __dirname,

  // Image optimization configuration
  images: {
    remotePatterns: [
      // Local Supabase storage (development)
      {
        protocol: 'http',
        hostname: '127.0.0.1',
        port: '54321',
        pathname: '/storage/v1/object/**',
      },
      // Production Supabase storage (add your project URL)
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/**',
      },
    ],
  },

  // Experimental features
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
    // Tree-shake icon libraries.
    // KNOWN ISSUE: Next.js 16 Turbopack does NOT actually honor this for
    // lucide-react — the full ~1000-icon barrel ships in every chunk that
    // touches a single icon (verified by tests/build-inspection/bundle.test.ts).
    // The Webpack build (next build --no-turbo, where supported) does
    // respect it. Tracked as a follow-up.
    optimizePackageImports: ['lucide-react'],
  },

  // TypeScript strict mode

  // Security Headers
  async headers() {
    return [
      {
        // Apply to all routes
        source: '/:path*',
        headers: [
          // Prevent clickjacking
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          // Prevent MIME type sniffing
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          // Referrer policy
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          // Permissions policy (disable unused browser features)
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          // Content Security Policy
          {
            key: 'Content-Security-Policy',
            // Built in src/lib/security/csp.ts (pure, unit-tested). The Supabase
            // origin comes from NEXT_PUBLIC_SUPABASE_URL as set at build/start.
            value: buildContentSecurityPolicy({
              nodeEnv: process.env.NODE_ENV,
              supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
            }),
          },
        ],
      },
      // HSTS only in production
      ...(process.env.NODE_ENV === 'production'
        ? [
            {
              source: '/:path*',
              headers: [
                {
                  key: 'Strict-Transport-Security',
                  value: 'max-age=31536000; includeSubDomains; preload',
                },
              ],
            },
          ]
        : []),
    ];
  },
};

// Serwist's plugin attaches a webpack hook that — even with `disable: true`
// in dev — collides with Next 16's Turbopack-default ("This build is using
// Turbopack, with a `webpack` config" warning). Only apply the SW-generator
// in production where Turbopack isn't active and the SW is actually needed.
// Dev mode runs through Turbopack untouched.
const baseConfig =
  process.env.NODE_ENV === 'production' ? withSerwist(nextConfig) : nextConfig;

export default withBundleAnalyzer(baseConfig);
