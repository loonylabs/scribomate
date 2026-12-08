import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { getUserRole, type UserRole } from '@/lib/auth/requireAdmin';
import {
  ModelInfo,
  ModelDisplay,
  ModelTier,
  ModelType,
  TemperatureConfig,
  DEFAULT_TEMPERATURE_CONFIG,
  LLMCapabilities,
} from '@/shared/types/model-config.types';

type ModelRequiredRole = 'user' | 'moderator' | 'admin';

const ROLE_HIERARCHY: Record<string, number> = {
  user: 0,
  moderator: 1,
  admin: 2,
};

function roleMeetsRequirement(userRole: UserRole, requiredRole: ModelRequiredRole): boolean {
  return (ROLE_HIERARCHY[userRole] ?? 0) >= (ROLE_HIERARCHY[requiredRole] ?? 0);
}

// =============================================================================
// Helper Functions
// =============================================================================

function getDefaultQualityScore(modelName: string): number {
  const defaults: Record<string, number> = {
    'claude-haiku-4-5-20251001': 7,
    'claude-sonnet-4-5-20250902': 9,
  };
  return defaults[modelName] || 7;
}

function getDefaultSpeedScore(modelName: string): number {
  const defaults: Record<string, number> = {
    'claude-haiku-4-5-20251001': 9,
    'claude-sonnet-4-5-20250902': 7,
  };
  return defaults[modelName] || 7;
}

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

type RouteContext = {
  params: Promise<{ provider: string }>;
};

/**
 * GET /api/models/:provider
 * Returns models for a specific provider
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { provider } = await context.params;

    // Get user role for filtering role-restricted models
    const userInfo = await getUserRole();
    const userRole: UserRole = userInfo?.role || 'user';

    logger.debug('Fetching models by provider', {
      context: 'api/models/[provider].GET',
      metadata: { provider, userRole },
    });

    const supabase = await createClient();

    const { data, error } = await supabase.from('cfg_models')
      .select(`
        model_name, provider, model_type, tier, quality_score, speed_score, cost_score,
        active, required_role, capabilities, display
      `)
      .eq('provider', provider.toLowerCase())
      .eq('active', true)
      .order('model_name', { ascending: true });

    if (error) {
      throw new Error(`Database error: ${error.message}`);
    }

    // Filter out models that require higher role than user has
    const models: ModelInfo[] = (data || [])
      .filter((m: any) => {
        const requiredRole: ModelRequiredRole = m.required_role || 'user';
        return roleMeetsRequirement(userRole, requiredRole);
      })
      .map((m: any) => {
        const capabilities = m.capabilities || {};
        const modelType: ModelType = m.model_type || 'llm';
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

        return {
          modelName: m.model_name,
          provider: m.provider,
          modelType,
          tier,
          qualityScore: m.quality_score ?? getDefaultQualityScore(m.model_name),
          speedScore: m.speed_score ?? getDefaultSpeedScore(m.model_name),
          costScore: m.cost_score ?? getDefaultCostScore(m.model_name),
          active: m.active,
          capabilities,
          display,
          temperatureConfig,
          pricing,
        };
      });

    return NextResponse.json({
      success: true,
      data: models,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to fetch models by provider', {
      context: 'api/models/[provider].GET',
      metadata: { error: errorMessage },
    });

    return errors.internal('Failed to fetch models');
  }
}
