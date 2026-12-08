import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { gzippedJSON } from '@/lib/api/compressed-response';
import { getUserRole, type UserRole } from '@/lib/auth/requireAdmin';
import {
  getDefaultTierForUseCase,
  getAvailableTiersForUseCase,
  type UseCase,
} from '@/shared/config/model-availability.config';
import {
  ModelInfo,
  ModelDisplay,
  ModelTier,
  ModelType,
  ModelRequiredRole,
  TemperatureConfig,
  DEFAULT_TEMPERATURE_CONFIG,
  LLMCapabilities,
} from '@/shared/types/model-config.types';

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Role hierarchy for visibility checks. Higher number = more privileged.
 */
const ROLE_HIERARCHY: Record<UserRole, number> = {
  user: 0,
  moderator: 1,
  admin: 2,
};

function roleMeetsRequirement(
  userRole: UserRole,
  requiredRole: ModelRequiredRole
): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[requiredRole];
}

/**
 * Default quality score if not in database (1-10)
 */
function getDefaultQualityScore(modelName: string): number {
  const defaults: Record<string, number> = {
    'claude-haiku-4-5-20251001': 7,
    'claude-sonnet-4-5-20250902': 9,
  };
  return defaults[modelName] || 7;
}

/**
 * Default speed score if not in database (1-10)
 */
function getDefaultSpeedScore(modelName: string): number {
  const defaults: Record<string, number> = {
    'claude-haiku-4-5-20251001': 9,
    'claude-sonnet-4-5-20250902': 7,
  };
  return defaults[modelName] || 7;
}

/**
 * Default cost score if not in database (1-10, 10 = cheapest)
 */
function getDefaultCostScore(modelName: string): number {
  const defaults: Record<string, number> = {
    'claude-haiku-4-5-20251001': 9,
    'claude-sonnet-4-5-20250902': 6,
  };
  return defaults[modelName] || 5;
}

// =============================================================================
// Route Handler
// =============================================================================

/**
 * GET /api/models
 * GET /api/models?useCase=generate-critique
 *
 * Returns all active models the user is allowed to see, optionally enriched
 * with `useCaseConfig` (default tier + allowed tiers for the use case).
 *
 * Each model carries `tier` (from cfg_models.tier), `display` (selector
 * payload), and `isAvailable` (true if the model's tier is whitelisted
 * for the requested use case).
 */
export async function GET(request: NextRequest) {
  try {
    // Extract optional useCase query parameter
    const { searchParams } = new URL(request.url);
    const useCase = searchParams.get('useCase') as UseCase | null;
    const useCaseConfig = useCase
      ? {
          default: getDefaultTierForUseCase(useCase),
          available: getAvailableTiersForUseCase(useCase),
        }
      : null;

    // Get user role for filtering admin-only models
    const userInfo = await getUserRole();
    const userRole: UserRole = userInfo?.role || 'user';

    logger.debug('Fetching all available models', {
      context: 'api/models.GET',
      metadata: { useCase: useCase || 'none', userRole },
    });

    const supabase = await createClient();

    // EGRESS OPTIMIZATION: Select only needed columns instead of *
    const MODEL_COLUMNS = `
      model_name, provider, model_type, tier, quality_score, speed_score, cost_score,
      active, required_role, capabilities, display
    `;

    // Fetch models from database
    const { data, error } = await supabase.from('cfg_models')
      .select(MODEL_COLUMNS)
      .eq('active', true)
      .order('provider', { ascending: true })
      .order('model_name', { ascending: true });

    if (error) {
      throw new Error(`Database error: ${error.message}`);
    }

    if (!data || data.length === 0) {
      logger.warn('No active models found in database', {
        context: 'api/models.GET',
      });

      return gzippedJSON(request, {
        success: true,
        data: [],
        message: 'No active models available',
        ...(useCaseConfig && { useCaseConfig }),
      });
    }

    // Transform to frontend format. Filter by role first.
    const models: ModelInfo[] = data
      .filter((m: any) => {
        const requiredRole: ModelRequiredRole = m.required_role || 'user';
        return roleMeetsRequirement(userRole, requiredRole);
      })
      .map((m: any) => {
        const capabilities = m.capabilities || {};
        const modelType: ModelType = m.model_type || 'llm';
        const requiredRole: ModelRequiredRole = m.required_role || 'user';
        const tier: ModelTier | null = m.tier ?? null;
        const display: ModelDisplay = m.display || {};

        // Extract LLM-specific data from capabilities
        let temperatureConfig: TemperatureConfig | undefined;
        let pricing;

        if (modelType === 'llm') {
          const llmCaps = capabilities as LLMCapabilities;
          temperatureConfig = llmCaps.temperature || DEFAULT_TEMPERATURE_CONFIG;
          pricing = llmCaps.pricing;
        }

        // isAvailable: true if the model's tier is in the use case's allowed
        // tier list. ttv (no tier, no selector) and TTI/TTS rows fall through
        // to "always available" — those use cases use a different filter UI.
        const isAvailable =
          !useCaseConfig ||
          modelType !== 'llm' ||
          (tier !== null && useCaseConfig.available.includes(tier as any));

        return {
          modelName: m.model_name,
          provider: m.provider,
          modelType,
          qualityScore: m.quality_score ?? getDefaultQualityScore(m.model_name),
          speedScore: m.speed_score ?? getDefaultSpeedScore(m.model_name),
          costScore: m.cost_score ?? getDefaultCostScore(m.model_name),
          active: m.active,
          tier,
          isAvailable,
          requiredRole,
          // Technical capabilities (type-specific, includes pricing)
          capabilities,
          // UI/Naming payload
          display,
          // Convenience accessors for LLMs
          temperatureConfig,
          pricing,
        };
      });

    logger.info('Successfully fetched models', {
      context: 'api/models.GET',
      metadata: {
        totalModels: models.length,
        totalInDb: data.length,
        filteredByRole: data.length - models.length,
        userRole,
        providers: [...new Set(models.map((m) => m.provider))],
        useCase: useCase || 'none',
      },
    });

    return gzippedJSON(request, {
      success: true,
      data: models,
      timestamp: new Date().toISOString(),
      ...(useCaseConfig && { useCaseConfig }),
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to fetch models', {
      context: 'api/models.GET',
      metadata: { error: errorMessage },
    });

    return errors.internal('Failed to fetch models');
  }
}
