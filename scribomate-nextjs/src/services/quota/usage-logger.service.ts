/**
 * Usage Logger Service
 * Logs AI/service usage and deducts credits in an atomic transaction
 *
 * Ported from Express backend with minimal changes:
 * - Import paths adjusted for Next.js (@/ alias)
 * - SupabaseClient type imported from @supabase/supabase-js
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logging';
import { CREDITS_PER_DOLLAR } from '@/lib/quota/constants';
import type { UsageModule, UsageAction, UsageActor } from '@/shared/types/usage-context.types';

/**
 * Usage log entry
 */
/**
 * Valid operation types for usage logging
 * - llm_call: LLM API calls (chat, completion, etc.)
 * - tts: Text-to-Speech operations (section audio export)
 * - book-audio: Full book audio merge operations
 * - image_gen: Image generation operations
 * - video_gen: Video generation operations (moment videos)
 * - pdf_export: PDF export operations
 * - other: Fallback for miscellaneous operations
 */
export type OperationType = 'llm_call' | 'tts' | 'book-audio' | 'image_gen' | 'video_gen' | 'pdf_export' | 'audio_master' | 'other';

export interface UsageLogEntry {
  userId: string;
  bookId?: string;
  operationType: OperationType;
  modelName?: string;
  modelFamily?: string; // Normalized model identifier (e.g., "claude-sonnet-4-5")
  provider: string;
  endpoint?: string; // API endpoint (e.g., /api/ai/character/create)
  inputTokens?: number;
  outputTokens?: number;
  /** Reasoning/thinking tokens (e.g., Gemini thoughtsTokenCount). Billed at output token rate. */
  reasoningTokens?: number;
  /** Tokens served from LLM cache (Gemini implicit / Anthropic explicit) */
  cacheReadTokens?: number;
  costDollars: number;
  /** Provider-reported cost (optional, from Requesty.AI) */
  providerCost?: number;
  /** Fachliches Modul (z.B. 'Book Creator', 'Whiteboard') */
  module?: UsageModule;
  /** Fachliche Aktion (z.B. 'Character Create', 'TTS Audio Generate') */
  action?: UsageAction;
  /** Actor initiating the request */
  actor?: UsageActor;
}

/**
 * Usage log result after deducting credits
 */
export interface UsageLogResult {
  success: boolean;
  usageLogId?: string;
  creditsDeducted: number;
  creditsRemaining: number;
  costDollars: number;
  message: string;
}

/**
 * UsageLoggerService
 * Logs AI/service usage and deducts credits in an atomic transaction
 *
 * Uses the database function: log_usage_and_deduct_credits()
 *
 * Usage:
 * ```typescript
 * const service = new UsageLoggerService(supabaseClient);
 *
 * const result = await service.logUsageAndDeductCredits({
 *   userId,
 *   operationType: 'llm_call',
 *   modelName: 'claude-sonnet-4-5-20250902',
 *   inputTokens: 1200,
 *   outputTokens: 450,
 *   costDollars: 0.0138,
 *   provider: 'anthropic'
 * });
 *
 * if (!result.success) {
 *   throw new Error(result.message);
 * }
 *
 * console.log(`Credits deducted: ${result.creditsDeducted}`);
 * console.log(`Remaining: ${result.creditsRemaining}`);
 * ```
 */
export class UsageLoggerService {
  constructor(private supabase: SupabaseClient) {
    this.validateConnection();
  }

  /**
   * Validate Supabase connection
   */
  private validateConnection(): void {
    if (!this.supabase) {
      throw new Error('Supabase client not provided to UsageLoggerService');
    }
    logger.info('UsageLoggerService initialized', {
      context: 'UsageLoggerService',
      metadata: { creditsPerDollar: CREDITS_PER_DOLLAR }
    });
  }

  /**
   * Log usage and deduct credits in atomic transaction
   *
   * This function:
   * 1. Calculates credits from dollars
   * 2. Validates user has sufficient credits
   * 3. Deducts credits from user_quotas
   * 4. Logs the operation to usage_logs
   * 5. Returns result with remaining credits
   */
  async logUsageAndDeductCredits(
    entry: UsageLogEntry
  ): Promise<UsageLogResult> {
    try {
      logger.debug('Logging usage and deducting credits', {
        context: 'UsageLoggerService',
        metadata: {
          userId: entry.userId,
          operationType: entry.operationType,
          modelName: entry.modelName,
          costDollars: entry.costDollars
        }
      });

      // Validate inputs
      this.validateEntry(entry);

      // Call Supabase database function (11 params - includes reasoning_tokens + cache_read_tokens)
      const { data, error } = await this.supabase.rpc(
        'log_usage_and_deduct_credits',
        {
          p_user_id: entry.userId,
          p_book_id: entry.bookId || null,
          p_operation_type: entry.operationType,
          p_model_name: entry.modelName || null,
          p_input_tokens: entry.inputTokens || null,
          p_output_tokens: entry.outputTokens || null,
          p_cost_dollars: entry.costDollars,
          p_provider: entry.provider,
          p_endpoint: entry.endpoint || '/api/unknown',
          p_reasoning_tokens: entry.reasoningTokens || null,
          p_cache_read_tokens: entry.cacheReadTokens || null,
          p_module: entry.module || null,
          p_action: entry.action || null,
          p_actor: entry.actor || 'user'
        }
      );

      if (error) {
        throw new Error(`Database function failed: ${error.message}`);
      }

      if (!data || !Array.isArray(data) || data.length === 0) {
        throw new Error('Unexpected response from database function');
      }

      // Parse result
      const result = data[0] as Record<string, unknown>;
      const success = result.success === true;

      const response: UsageLogResult = {
        success,
        usageLogId: result.usage_log_id as string | undefined,
        creditsDeducted: (result.credits_deducted as number) || 0,
        creditsRemaining: (result.credits_remaining as number) || 0,
        costDollars: entry.costDollars,
        message: (result.error_message as string) || (success ? 'Usage logged and credits deducted' : 'Failed to deduct credits')
      };

      if (success) {
        logger.info('Usage logged and credits deducted', {
          context: 'UsageLoggerService',
          metadata: {
            userId: entry.userId,
            operationType: entry.operationType,
            creditsDeducted: response.creditsDeducted,
            creditsRemaining: response.creditsRemaining,
            costDollars: entry.costDollars,
            // Provider-reported cost (Requesty.AI only)
            ...(entry.providerCost !== undefined && { providerCost: entry.providerCost })
          }
        });
      } else {
        logger.warn('Failed to deduct credits', {
          context: 'UsageLoggerService',
          metadata: {
            userId: entry.userId,
            operationType: entry.operationType,
            costDollars: entry.costDollars,
            message: response.message
          }
        });
      }

      return response;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to log usage and deduct credits', {
        context: 'UsageLoggerService',
        metadata: {
          userId: entry.userId,
          operationType: entry.operationType,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Log usage without deducting credits (for free operations)
   * Useful for logging free operations (ollama, etc.)
   */
  async logFreeUsage(entry: Omit<UsageLogEntry, 'costDollars'> & { costDollars?: number }): Promise<{
    success: boolean;
    usageLogId?: string;
    message: string;
  }> {
    try {
      logger.debug('Logging free usage', {
        context: 'UsageLoggerService',
        metadata: {
          userId: entry.userId,
          operationType: entry.operationType
        }
      });

      // Insert directly to usage_logs without deducting credits
      const { data, error } = await this.supabase
        .from('bill_usage_logs')
        .insert({
          user_id: entry.userId,
          book_id: entry.bookId || null,
          provider: entry.provider,
          operation_type: entry.operationType,
          model_name: entry.modelName || null,
          // model_family is no longer stored here — bill_usage_view derives
          // it via JOIN on cfg_models.display->>'modelFamily' (post 20260509
          // tier+display refactor).
          input_tokens: entry.inputTokens || null,
          output_tokens: entry.outputTokens || null,
          reasoning_tokens: entry.reasoningTokens || null,
          cache_read_tokens: entry.cacheReadTokens || null,
          cost_dollars: entry.costDollars || 0,
          credits_deducted: 0,
          success: true,
          module: entry.module || null,
          action: entry.action || null,
          actor: entry.actor || 'user'
        })
        .select('id')
        .single();

      if (error) {
        throw new Error(`Failed to log free usage: ${error.message}`);
      }

      logger.info('Free usage logged', {
        context: 'UsageLoggerService',
        metadata: {
          userId: entry.userId,
          operationType: entry.operationType,
          usageLogId: data?.id
        }
      });

      return {
        success: true,
        usageLogId: data?.id,
        message: 'Free usage logged successfully'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to log free usage', {
        context: 'UsageLoggerService',
        metadata: {
          userId: entry.userId,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Validate usage log entry
   */
  private validateEntry(entry: UsageLogEntry): void {
    if (!entry.userId) {
      throw new Error('userId is required');
    }
    if (!entry.operationType) {
      throw new Error('operationType is required');
    }
    if (!entry.provider) {
      throw new Error('provider is required');
    }
    if (entry.costDollars < 0) {
      throw new Error('costDollars cannot be negative');
    }
    if (entry.inputTokens && entry.inputTokens < 0) {
      throw new Error('inputTokens cannot be negative');
    }
    if (entry.outputTokens && entry.outputTokens < 0) {
      throw new Error('outputTokens cannot be negative');
    }
    if (entry.reasoningTokens && entry.reasoningTokens < 0) {
      throw new Error('reasoningTokens cannot be negative');
    }
  }

  /**
   * Get user's total usage statistics
   */
  async getUserUsageStats(userId: string): Promise<{
    totalOperations: number;
    totalCostDollars: number;
    totalCreditsDeducted: number;
    operationBreakdown: Record<string, number>;
  }> {
    try {
      const { data, error } = await this.supabase
        .from('bill_usage_logs')
        .select('operation_type, cost_dollars, credits_deducted')
        .eq('user_id', userId)
        .eq('success', true);

      if (error) {
        throw error;
      }

      if (!data) {
        return {
          totalOperations: 0,
          totalCostDollars: 0,
          totalCreditsDeducted: 0,
          operationBreakdown: {}
        };
      }

      const operationBreakdown: Record<string, number> = {};
      let totalCostDollars = 0;
      let totalCreditsDeducted = 0;

      data.forEach((log: Record<string, unknown>) => {
        const opType = log.operation_type as string;
        operationBreakdown[opType] = (operationBreakdown[opType] || 0) + 1;
        totalCostDollars += log.cost_dollars as number;
        totalCreditsDeducted += log.credits_deducted as number;
      });

      return {
        totalOperations: data.length,
        totalCostDollars: Math.round(totalCostDollars * 1000000) / 1000000,
        totalCreditsDeducted,
        operationBreakdown
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to get user usage stats', {
        context: 'UsageLoggerService',
        metadata: {
          userId,
          error: errorMessage
        }
      });
      throw error;
    }
  }
}
