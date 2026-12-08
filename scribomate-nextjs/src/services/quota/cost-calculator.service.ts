/**
 * Cost Calculator Service
 * Calculates cost in dollars and credits from token usage
 *
 * Ported from Express backend with minimal changes:
 * - Import paths adjusted for Next.js (@/ alias)
 */

import { logger } from '@/lib/logging';
import { ModelConfigService } from './model-config.service';
import { CREDITS_PER_DOLLAR } from '@/lib/quota/constants';

/**
 * Calculated cost details
 */
export interface CostBreakdown {
  modelName: string;
  inputTokens: number;
  outputTokens: number;
  inputCostDollars: number;
  outputCostDollars: number;
  totalCostDollars: number;
  creditsRequired: number; // totalCostDollars * 100,000
  breakdown: {
    costPerMillionInputTokens: number;
    costPerMillionOutputTokens: number;
  };
}

/**
 * CostCalculatorService
 * Calculates cost in dollars and credits from token usage
 *
 * Usage:
 * ```typescript
 * const service = new CostCalculatorService(modelConfigService);
 *
 * const cost = await service.calculateLLMCost(
 *   'claude-sonnet-4-5-20250902',
 *   1200,  // input tokens
 *   450    // output tokens
 * );
 *
 * // Returns:
 * // {
 * //   totalCostDollars: 0.0138,
 * //   creditsRequired: 1380,
 * //   breakdown: { ... }
 * // }
 * ```
 */
export class CostCalculatorService {
  constructor(private modelConfigService: ModelConfigService) {
    this.validateDependencies();
  }

  /**
   * Validate service dependencies
   */
  private validateDependencies(): void {
    if (!this.modelConfigService) {
      throw new Error('ModelConfigService not provided to CostCalculatorService');
    }
    logger.info('CostCalculatorService initialized', {
      context: 'CostCalculatorService',
      metadata: { creditsPerDollar: CREDITS_PER_DOLLAR }
    });
  }

  /**
   * Calculate cost for LLM usage
   * @param modelName - Name of the model (e.g., 'claude-sonnet-4-5-20250902')
   * @param inputTokens - Number of input tokens
   * @param outputTokens - Number of output tokens
   * @returns Cost breakdown with dollars and credits
   */
  async calculateLLMCost(
    modelName: string,
    inputTokens: number,
    outputTokens: number
  ): Promise<CostBreakdown> {
    try {
      // Validate inputs
      if (inputTokens < 0 || outputTokens < 0) {
        throw new Error('Token counts cannot be negative');
      }

      // Get model pricing
      const model = await this.modelConfigService.getModelCost(modelName);

      // Calculate costs
      const inputCostDollars = this.calculateTokenCost(
        inputTokens,
        model.costPerMillionInputTokens
      );

      const outputCostDollars = this.calculateTokenCost(
        outputTokens,
        model.costPerMillionOutputTokens
      );

      const totalCostDollars = inputCostDollars + outputCostDollars;
      const creditsRequired = this.convertDollarsToCredits(totalCostDollars);

      const breakdown: CostBreakdown = {
        modelName,
        inputTokens,
        outputTokens,
        inputCostDollars: this.roundToPrecision(inputCostDollars),
        outputCostDollars: this.roundToPrecision(outputCostDollars),
        totalCostDollars: this.roundToPrecision(totalCostDollars),
        creditsRequired,
        breakdown: {
          costPerMillionInputTokens: model.costPerMillionInputTokens,
          costPerMillionOutputTokens: model.costPerMillionOutputTokens
        }
      };

      logger.debug('Cost calculated', {
        context: 'CostCalculatorService',
        metadata: {
          modelName,
          inputTokens,
          outputTokens,
          costDollars: breakdown.totalCostDollars,
          creditsRequired: breakdown.creditsRequired
        }
      });

      return breakdown;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to calculate cost', {
        context: 'CostCalculatorService',
        metadata: {
          modelName,
          inputTokens,
          outputTokens,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Calculate cost for a single token type
   * Formula: (tokens / 1,000,000) * costPerMillionTokens
   */
  private calculateTokenCost(tokenCount: number, costPerMillion: number): number {
    return (tokenCount / 1000000) * costPerMillion;
  }

  /**
   * Convert dollars to credits (always round up)
   * Formula: ceil(dollars * 100,000)
   *
   * Always round up to ensure we never under-charge the user.
   * Example: $0.00001 -> 2 credits (not 1)
   */
  private convertDollarsToCredits(dollars: number): number {
    return Math.ceil(dollars * CREDITS_PER_DOLLAR);
  }

  /**
   * Round to 6 decimal places (microcents precision)
   */
  private roundToPrecision(value: number, decimals: number = 6): number {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  /**
   * Batch calculate costs for multiple operations
   */
  async calculateBatchCosts(
    operations: Array<{
      modelName: string;
      inputTokens: number;
      outputTokens: number;
    }>
  ): Promise<{
    operations: CostBreakdown[];
    totalCostDollars: number;
    totalCreditsRequired: number;
  }> {
    try {
      const results = await Promise.all(
        operations.map(op =>
          this.calculateLLMCost(op.modelName, op.inputTokens, op.outputTokens)
        )
      );

      const totalCostDollars = this.roundToPrecision(
        results.reduce((sum, r) => sum + r.totalCostDollars, 0)
      );

      const totalCreditsRequired = results.reduce(
        (sum, r) => sum + r.creditsRequired,
        0
      );

      logger.debug('Batch cost calculated', {
        context: 'CostCalculatorService',
        metadata: {
          operationCount: operations.length,
          totalCostDollars,
          totalCreditsRequired
        }
      });

      return {
        operations: results,
        totalCostDollars,
        totalCreditsRequired
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to calculate batch costs', {
        context: 'CostCalculatorService',
        metadata: {
          operationCount: operations.length,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Get cost estimate (without precision rounding for UI display)
   * Useful for showing estimates before operation
   */
  async estimateCost(
    modelName: string,
    estimatedInputTokens: number,
    estimatedOutputTokens: number
  ): Promise<{
    estimatedCostDollars: number;
    estimatedCreditsRequired: number;
    message: string;
  }> {
    try {
      const breakdown = await this.calculateLLMCost(
        modelName,
        estimatedInputTokens,
        estimatedOutputTokens
      );

      return {
        estimatedCostDollars: breakdown.totalCostDollars,
        estimatedCreditsRequired: breakdown.creditsRequired,
        message: `This operation will cost approximately $${breakdown.totalCostDollars.toFixed(4)} (${breakdown.creditsRequired.toLocaleString()} credits)`
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.warn('Failed to estimate cost', {
        context: 'CostCalculatorService',
        metadata: {
          modelName,
          error: errorMessage
        }
      });
      throw error;
    }
  }

  /**
   * Check if a model is free (costs nothing)
   */
  async isFreeModel(modelName: string): Promise<boolean> {
    try {
      const model = await this.modelConfigService.getModelCost(modelName);
      return (
        model.costPerMillionInputTokens === 0 &&
        model.costPerMillionOutputTokens === 0
      );
    } catch {
      return false;
    }
  }
}

/**
 * Singleton instance of CostCalculatorService
 */
let costCalculatorServiceInstance: CostCalculatorService | null = null;

export function initializeCostCalculatorService(modelConfigService: ModelConfigService): CostCalculatorService {
  if (!costCalculatorServiceInstance) {
    costCalculatorServiceInstance = new CostCalculatorService(modelConfigService);
  }
  return costCalculatorServiceInstance;
}

export function getCostCalculatorService(): CostCalculatorService {
  if (!costCalculatorServiceInstance) {
    throw new Error('CostCalculatorService not initialized. Call initializeCostCalculatorService first.');
  }
  return costCalculatorServiceInstance;
}
