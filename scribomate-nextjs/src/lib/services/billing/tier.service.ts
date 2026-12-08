/**
 * Tier Service
 *
 * Handles tier-related operations: fetching, validating, and upgrade path checking.
 */

import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { Tier } from '@/shared/types/tier.types';

export class TierService {
  /**
   * Get all available tiers sorted by price
   */
  async getAllTiers(): Promise<Tier[]> {
    const supabase = getAdminClient();

    try {
      const { data, error } = await supabase
        .from('bill_tier_configs')
        .select('tier, display_name, monthly_price, monthly_credits_included')
        .order('monthly_price', { ascending: true });

      if (error) {
        logger.error('Failed to fetch all tiers', {
          context: 'TierService',
          error: error.message,
        });
        throw new Error(`Failed to get tiers: ${error.message}`);
      }

      return (data as Tier[]) || [];
    } catch (error) {
      logger.error('Tier service error during fetchAllTiers', {
        context: 'TierService',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Get specific tier configuration by name
   */
  async getTierByName(tierName: string): Promise<Tier | null> {
    const supabase = getAdminClient();

    try {
      const { data, error } = await supabase
        .from('bill_tier_configs')
        .select('tier, display_name, monthly_price, monthly_credits_included')
        .eq('tier', tierName)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          // Not found
          logger.warn('Tier not found', {
            context: 'TierService',
            metadata: { tierName },
          });
          return null;
        }
        throw error;
      }

      return data as Tier;
    } catch (error) {
      logger.error('Tier service error during getTierByName', {
        context: 'TierService',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { tierName },
      });
      throw error;
    }
  }

  /**
   * Validate that a tier exists and is active
   */
  async validateTierExists(tierName: string): Promise<boolean> {
    try {
      const tier = await this.getTierByName(tierName);
      return tier !== null;
    } catch (error) {
      logger.error('Failed to validate tier existence', {
        context: 'TierService',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { tierName },
      });
      return false;
    }
  }

  /**
   * Get credits included in a tier
   */
  async getCreditsForTier(tierName: string): Promise<number> {
    const tier = await this.getTierByName(tierName);

    if (!tier) {
      throw new Error(`Tier "${tierName}" not found`);
    }

    return tier.monthly_credits_included;
  }

  /**
   * Check if upgrade path is valid (no downgrade or same tier allowed)
   * Tier order: free → pro → pro+
   */
  validateUpgradePath(
    currentTier: string,
    targetTier: string
  ): { valid: boolean; reason?: string } {
    const tierHierarchy = ['free', 'pro', 'pro+'];

    const currentTierLower = currentTier.toLowerCase();
    const targetTierLower = targetTier.toLowerCase();

    // Check if same tier
    if (currentTierLower === targetTierLower) {
      return {
        valid: false,
        reason: `You are already on the "${currentTier}" plan. Please choose a higher tier to upgrade.`,
      };
    }

    const currentIndex = tierHierarchy.indexOf(currentTierLower);
    const targetIndex = tierHierarchy.indexOf(targetTierLower);

    if (currentIndex === -1) {
      return { valid: false, reason: `Current tier "${currentTier}" is invalid` };
    }

    if (targetIndex === -1) {
      return { valid: false, reason: `Target tier "${targetTier}" is invalid` };
    }

    if (targetIndex < currentIndex) {
      return {
        valid: false,
        reason: `Cannot downgrade from "${currentTier}" to "${targetTier}". Please choose a higher tier.`,
      };
    }

    return { valid: true };
  }
}

// Export singleton instance
export const tierService = new TierService();
