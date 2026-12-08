/**
 * Feature Flag Configuration
 *
 * Simple, config-based feature flags for controlling feature availability.
 * For more complex needs (A/B testing, user-based flags), consider LaunchDarkly.
 *
 * Usage:
 * - Server-side: isFeatureEnabled('publicBooks')
 * - Client-side: useFeatureFlag('publicBooks')
 */

export type FeatureFlag =
  | 'monthlyFeature' // Monthly featured authors (future)
  | 'publicBooks' // Public demo books for marketing
  | 'simpleModeOnly' // Hide advanced model selector, show only simple mode
  | 'livePaymentsEnabled' // Enable real money payments (when false, only 100% coupons work)
  | 'judyEnabled' // Judy contextual assistant (tips, tours, beacons)
  | 'karaokeEnabled' // Whisper-based karaoke subtitles + STT-driven scene mapping (Auto Pilot)
  | 'googleLogin' // Google OAuth sign-in entries (login dialog, /login, account page); off for clones without a Google OAuth client
  | 'passwordLogin'; // Email + password sign-in form next to Google (local / self-hosted setups)

interface FeatureFlagConfig {
  enabled: boolean;
  description: string;
}

/**
 * Feature flag definitions
 *
 * To enable/disable a feature, change the `enabled` value here.
 * For production deployments, consider using environment variables.
 */
export const FEATURE_FLAGS: Record<FeatureFlag, FeatureFlagConfig> = {
  monthlyFeature: {
    enabled: false,
    description: 'Monthly featured authors - not yet implemented',
  },
  publicBooks: {
    enabled: true,
    description: 'Public demo books for marketing landing page',
  },
  simpleModeOnly: {
    enabled: true,
    description: 'Hide advanced model selector - users can only use simple mode',
  },
  livePaymentsEnabled: {
    enabled: false,
    description: 'Enable real money payments - when false, only 100% discount coupons allow checkout',
  },
  judyEnabled: {
    enabled: true,
    description: 'Judy contextual assistant - tips, tours, beacons',
  },
  karaokeEnabled: {
    enabled: false,
    description: 'Whisper STT pipeline (karaoke subtitles + Auto Pilot scene mapping). Disabled to drop @huggingface/transformers (~50 MB) and ONNX model downloads (~800 MB-1.5 GB) from the build. Reactivation: reinstall @huggingface/transformers, list it and onnxruntime-node in serverExternalPackages (next.config.ts), restore the removed Whisper/STT services and the Auto Pilot video-director phase, then set this flag to true.',
  },
  googleLogin: {
    enabled: true,
    description: 'Google OAuth sign-in button and its hints. On by default (hosted app); set NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=false for setups without a Google OAuth client. Google Drive storage is a separate feature and unaffected.',
  },
  passwordLogin: {
    enabled: false,
    description: 'Email + password sign-in form in the login dialog and on /login, for setups without a Google OAuth client (e.g. the seeded e2e-*@scribomate.test users on local Supabase). Off by default; enable with NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true.',
  },
};

/**
 * Parse a boolean-ish env value. Returns undefined for unset/empty so the
 * caller can fall back to the static default.
 */
function parseBoolEnv(value: string | undefined): boolean | undefined {
  if (value === undefined || value === '') return undefined;
  return value === 'true' || value === '1';
}

/**
 * Per-flag environment overrides.
 *
 * Next.js statically inlines `NEXT_PUBLIC_*` at build time, so each variable
 * MUST be referenced by its full literal name here — a dynamic
 * `process.env[key]` lookup does NOT work in the client bundle. Because the
 * value is `NEXT_PUBLIC_*`, the same override resolves identically on server
 * and client, keeping the button state and the checkout guard in sync.
 *
 * Returns undefined when no override is configured → the static default in
 * FEATURE_FLAGS applies.
 */
function readEnvOverride(flag: FeatureFlag): boolean | undefined {
  switch (flag) {
    case 'livePaymentsEnabled':
      return parseBoolEnv(process.env.NEXT_PUBLIC_PAYMENTS_LIVE);
    case 'googleLogin':
      return parseBoolEnv(process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN);
    case 'passwordLogin':
      return parseBoolEnv(process.env.NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN);
    default:
      return undefined;
  }
}

/**
 * Check if a feature is enabled. Works on both server and client.
 *
 * Resolution order: env override (if set) → static FEATURE_FLAGS default.
 *
 * @param flag - The feature flag to check
 * @returns true if the feature is enabled, false otherwise
 *
 * @example
 * if (isFeatureEnabled('publicBooks')) {
 *   // Show public-books landing
 * }
 */
export function isFeatureEnabled(flag: FeatureFlag): boolean {
  const override = readEnvOverride(flag);
  if (override !== undefined) return override;
  return FEATURE_FLAGS[flag]?.enabled ?? false;
}

/**
 * Get all feature flags (for admin/debug purposes)
 *
 * @returns Record of all feature flags with their configurations
 */
export function getAllFeatureFlags(): Record<FeatureFlag, FeatureFlagConfig> {
  return FEATURE_FLAGS;
}
