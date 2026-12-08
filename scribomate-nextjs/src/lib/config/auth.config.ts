/**
 * Auth Configuration
 */

export interface AuthFeature {
  id: string;
  name: string;
  enabled: boolean;
  description?: string;
}

// Auth-related feature flags.
// Email + password sign-in is not listed here: it is the `passwordLogin` flag in
// featureFlags.ts, switched by NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN.
export const AUTH_FEATURES: Record<string, AuthFeature> = {
  deleteAccount: {
    id: 'deleteAccount',
    name: 'Account Deletion',
    enabled: true,
    description: 'Allow users to delete their accounts'
  },
  googleAuth: {
    id: 'googleAuth',
    name: 'Google Authentication',
    enabled: true,
    description: 'Sign in with Google'
  },
  magicLink: {
    id: 'magicLink',
    name: 'Magic Link Authentication',
    enabled: false,
    description: 'Passwordless sign in via email'
  }
};

/**
 * Check if an auth feature is enabled
 */
export function isFeatureEnabled(featureId: string): boolean {
  const feature = AUTH_FEATURES[featureId];
  return feature?.enabled ?? false;
}

/**
 * Get all enabled auth features
 */
export function getEnabledAuthFeatures(): AuthFeature[] {
  return Object.values(AUTH_FEATURES).filter(f => f.enabled);
}

export default {
  AUTH_FEATURES,
  isFeatureEnabled,
  getEnabledAuthFeatures
};
