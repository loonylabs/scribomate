/**
 * Judy Service - API Calls
 *
 * Handles persistence of Judy interactions and cache entries.
 */

import type { JudyInteraction, JudyRuleCache } from './judyTypes';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
// ============================================================================
// Cache API
// ============================================================================

/**
 * Get cache entry for a user/rule combination
 */
export async function getCacheEntry(
  userId: string,
  ruleId: string
): Promise<JudyRuleCache | null> {
  try {
    const response = await apiFetch(`/api/judy/cache?userId=${encodeURIComponent(userId)}&ruleId=${encodeURIComponent(ruleId)}`
    );

    if (!response.ok) {
      if (response.status === 404) {
        return null; // No cache entry exists
      }
      throw new Error(`Failed to get cache entry: ${response.statusText}`);
    }

    const data = await response.json();
    return data as JudyRuleCache | null;
  } catch (error) {
    logger.error('Error getting cache entry', { context: 'JudyService', error: String(error) });
    return null;
  }
}

/**
 * Increment cache entry for a user/rule combination
 * Creates entry if it doesn't exist
 */
export async function incrementCacheEntry(
  userId: string,
  ruleId: string
): Promise<boolean> {
  try {
    const response = await apiFetch('/api/judy/cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, ruleId }),
    });

    if (!response.ok) {
      throw new Error(`Failed to increment cache: ${response.statusText}`);
    }

    return true;
  } catch (error) {
    logger.error('Error incrementing cache', { context: 'JudyService', error: String(error) });
    return false;
  }
}

// ============================================================================
// Interactions API
// ============================================================================

/**
 * Create a new interaction record
 */
export async function createInteraction(
  interaction: Omit<JudyInteraction, 'id' | 'triggered_at'>
): Promise<JudyInteraction | null> {
  try {
    const response = await apiFetch('/api/judy/interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(interaction),
    });

    if (!response.ok) {
      throw new Error(`Failed to create interaction: ${response.statusText}`);
    }

    return (await response.json()) as JudyInteraction;
  } catch (error) {
    logger.error('Error creating interaction', { context: 'JudyService', error: String(error) });
    return null;
  }
}

/**
 * Update an existing interaction (e.g., mark as dismissed)
 */
export async function updateInteraction(
  interactionId: string,
  updates: Partial<Pick<JudyInteraction, 'dismissed_at' | 'action_taken'>>
): Promise<boolean> {
  try {
    const response = await apiFetch(`/api/judy/interactions/${interactionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      throw new Error(`Failed to update interaction: ${response.statusText}`);
    }

    return true;
  } catch (error) {
    logger.error('Error updating interaction', { context: 'JudyService', error: String(error) });
    return false;
  }
}

// ============================================================================
// First Login Detection
// ============================================================================

/**
 * Check if this is a first-time user (hasn't seen the welcome rule)
 * Returns true if user should see the welcome message
 */
export async function isFirstTimeUser(userId: string): Promise<boolean> {
  try {
    const cacheEntry = await getCacheEntry(userId, 'welcome');
    // First time = no cache entry or call_count is 0
    return !cacheEntry || cacheEntry.call_count === 0;
  } catch (error) {
    logger.error('Error checking first time user', { context: 'JudyService', error: String(error) });
    // On error, default to not showing welcome (safer UX)
    return false;
  }
}

// ============================================================================
// User Preferences
// ============================================================================

export interface JudyPreferences {
  tipsEnabled: boolean;
}

const DEFAULT_PREFERENCES: JudyPreferences = {
  tipsEnabled: true,
};

/**
 * Get Judy preferences for the current user
 */
export async function getJudyPreferences(): Promise<JudyPreferences> {
  try {
    const response = await apiFetch('/api/preferences/judy');

    if (!response.ok) {
      logger.warn('Failed to fetch preferences, using defaults', { context: 'JudyService' });
      return DEFAULT_PREFERENCES;
    }

    const data = await response.json();
    return data.preferences || DEFAULT_PREFERENCES;
  } catch (error) {
    logger.error('Error fetching preferences', { context: 'JudyService', error: String(error) });
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Update a Judy preference
 */
export async function updateJudyPreference(
  key: keyof JudyPreferences,
  value: boolean
): Promise<boolean> {
  try {
    const response = await apiFetch('/api/preferences/judy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value }),
    });

    if (!response.ok) {
      throw new Error(`Failed to update preference: ${response.statusText}`);
    }

    return true;
  } catch (error) {
    logger.error('Error updating preference', { context: 'JudyService', error: String(error) });
    return false;
  }
}

// ============================================================================
// Batch Operations (for preloading)
// ============================================================================

/**
 * Get all cache entries for a user
 * Useful for preloading on app start
 */
export async function getAllCacheEntries(
  userId: string
): Promise<JudyRuleCache[]> {
  try {
    const response = await apiFetch(`/api/judy/cache?userId=${encodeURIComponent(userId)}`
    );

    if (!response.ok) {
      throw new Error(`Failed to get cache entries: ${response.statusText}`);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    logger.error('Error getting all cache entries', { context: 'JudyService', error: String(error) });
    return [];
  }
}
