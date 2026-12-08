/**
 * Quota Validator Service
 * Validates if user has sufficient credits for an operation
 *
 * Ported from Express backend with minimal changes:
 * - Import paths adjusted for Next.js (@/ alias)
 * - SupabaseClient type imported from @supabase/supabase-js
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logging';

/**
 * User quota information
 */
export interface UserQuotaInfo {
  userId: string;
  tier: string; // 'registered' | 'unregistered'
  creditsAvailable: number;
  creditsUsed: number;
  creditsRemaining: number;
  monthlyPrice: number;
  periodStart: string;
  periodEnd: string;
}

/**
 * Quota check result
 */
export interface QuotaCheckResult {
  canAfford: boolean;
  creditsRemaining: number;
  message: string;
  tier: string;
}

/**
 * QuotaValidatorService
 * Validates if user has sufficient credits for an operation
 *
 * Usage:
 * ```typescript
 * const service = new QuotaValidatorService(supabaseClient);
 *
 * const result = await service.checkQuota(userId); // Check if user has any credits
 *
 * if (!result.canAfford) {
 *   throw new Error(result.message);
 * }
 * ```
 */
export class QuotaValidatorService {
  constructor(private supabase: SupabaseClient) {
    this.validateConnection();
  }

  /**
   * Validate Supabase connection
   */
  private validateConnection(): void {
    if (!this.supabase) {
      throw new Error('Supabase client not provided to QuotaValidatorService');
    }
    logger.info('QuotaValidatorService initialized', {
      context: 'QuotaValidatorService'
    });
  }

  /**
   * Get current quota info for user
   */
  async getUserQuotaInfo(userId: string): Promise<UserQuotaInfo> {
    try {
      logger.debug('Fetching user quota info', {
        context: 'QuotaValidatorService',
        metadata: { userId }
      });

      // Call Supabase function to get current quota
      const { data, error } = await this.supabase.rpc(
        'get_current_quota',
        { p_user_id: userId }
      );

      if (error) {
        throw new Error(`Failed to fetch user quota: ${error.message}`);
      }

      if (!data || data.length === 0) {
        throw new Error('User has no active quota period');
      }

      // DB function returns TABLE (array), so get first row
      const row = data[0] as Record<string, unknown>;

      // Map response to UserQuotaInfo
      const quotaInfo: UserQuotaInfo = {
        userId,
        tier: row.tier as string, // 'registered' or 'unregistered'
        creditsAvailable: (row.credits_total as number) || 0, // Legacy monthly limit (usually 0 now)
        creditsUsed: (row.credits_used as number) || 0,
        creditsRemaining: (row.credits_remaining as number) || 0,
        monthlyPrice: (row.monthly_price as number) || 0,
        periodStart: row.period_start_date as string,
        periodEnd: row.period_end_date as string
      };

      logger.debug('User quota info retrieved', {
        context: 'QuotaValidatorService',
        metadata: {
          userId,
          tier: quotaInfo.tier,
          creditsRemaining: quotaInfo.creditsRemaining
        }
      });

      return quotaInfo;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to get user quota info', {
        context: 'QuotaValidatorService',
        metadata: {
          userId,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Check if user has sufficient credits (balance > 0)
   */
  async checkQuota(userId: string): Promise<QuotaCheckResult> {
    try {
      logger.debug('Checking user quota', {
        context: 'QuotaValidatorService',
        metadata: { userId }
      });

      // Get user quota info
      const quotaInfo = await this.getUserQuotaInfo(userId);

      // Check if unregistered
      if (quotaInfo.tier === 'unregistered') {
        return {
          canAfford: false,
          creditsRemaining: 0,
          message: 'Unregistered users cannot make paid AI calls. Please register and buy credits.',
          tier: 'unregistered'
        };
      }

      // Check if user has sufficient credits (balance > 0)
      const canAfford = quotaInfo.creditsRemaining > 0;

      const result: QuotaCheckResult = {
        canAfford,
        creditsRemaining: quotaInfo.creditsRemaining,
        message: canAfford
          ? `Operation approved. You have ${quotaInfo.creditsRemaining.toLocaleString()} credits remaining.`
          : `Insufficient credits. You have no credits remaining. Please purchase credits to continue.`,
        tier: quotaInfo.tier
      };

      if (!canAfford) {
        logger.warn(`Insufficient credits for operation - User has no credits`, {
          context: 'QuotaValidatorService',
          metadata: {
            userId,
            tier: quotaInfo.tier,
            creditsRemaining: quotaInfo.creditsRemaining
          }
        });
      } else {
        logger.info(`Quota check PASSED - User has ${quotaInfo.creditsRemaining} credits available`, {
          context: 'QuotaValidatorService',
          metadata: {
            userId,
            tier: quotaInfo.tier,
            creditsRemaining: quotaInfo.creditsRemaining
          }
        });
      }

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Quota check failed', {
        context: 'QuotaValidatorService',
        metadata: {
          userId,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Check if user can afford any operation (simplified for batch validation)
   */
  async checkQuotaBatch(userId: string): Promise<{
    canAffordAny: boolean;
    result: QuotaCheckResult;
  }> {
    try {
      const result = await this.checkQuota(userId);

      return {
        canAffordAny: result.canAfford,
        result
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Batch quota check failed', {
        context: 'QuotaValidatorService',
        metadata: {
          userId,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Get quota warning level
   * Returns warning level based on absolute credit thresholds
   */
  async getWarningLevel(userId: string): Promise<'ok' | 'warning' | 'critical'> {
    try {
      const quotaInfo = await this.getUserQuotaInfo(userId);
      const remaining = quotaInfo.creditsRemaining;

      // Absolute thresholds for warning
      const CRITICAL_THRESHOLD = 10000; // ~ $0.10
      const WARNING_THRESHOLD = 50000;  // ~ $0.50

      if (remaining <= CRITICAL_THRESHOLD) {
        return 'critical';
      } else if (remaining <= WARNING_THRESHOLD) {
        return 'warning';
      } else {
        return 'ok';
      }
    } catch (error) {
      logger.warn('Failed to get warning level', {
        context: 'QuotaValidatorService',
        metadata: {
          userId,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      });
      return 'ok'; // Default to ok if check fails
    }
  }
}
