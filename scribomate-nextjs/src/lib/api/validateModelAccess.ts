/**
 * Backend Model Permission Validation
 *
 * Validates that a user has permission to use a specific AI model
 * based on the model's `required_role` in `cfg_models` and the user's
 * role in `user_profiles`.
 *
 * @throws {ModelAccessError} if the user lacks permission for the model
 */

import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { ModelAccessError } from './auth';

type ModelRequiredRole = 'user' | 'moderator' | 'admin';

const ROLE_HIERARCHY: Record<string, number> = {
  user: 0,
  moderator: 1,
  admin: 2,
};

/**
 * Validates that a user has permission to use the requested model.
 *
 * Checks `cfg_models.required_role` against `user_profiles.role`.
 * Optimized: only fetches user role when the model actually requires
 * elevated access (moderator or admin).
 *
 * @param modelName - The model identifier from the request
 * @param userId - The authenticated user's ID
 * @throws {ModelAccessError} if the user's role is insufficient
 */
export async function validateModelAccess(modelName: string, userId: string): Promise<void> {
  const adminClient = getAdminClient();

  // Step 1: Check if model has a role restriction
  const { data: modelConfig, error: modelError } = await adminClient
    .from('cfg_models')
    .select('required_role')
    .eq('model_name', modelName)
    .eq('active', true)
    .single();

  if (modelError || !modelConfig) {
    // Model not in DB or inactive → deny access (security: deny-by-default)
    logger.warn('[validateModelAccess] Unknown model rejected', {
      context: 'model-access',
      metadata: { userId, modelName },
    });
    throw new ModelAccessError(modelName);
  }

  const requiredRole = (modelConfig.required_role || 'user') as ModelRequiredRole;

  // No restriction needed for user-level models (majority of cases)
  if (requiredRole === 'user') {
    return;
  }

  // Step 2: Only for restricted models, fetch user role
  const { data: profile } = await adminClient
    .from('user_profiles')
    .select('role')
    .eq('id', userId)
    .single();

  const userRole: string = profile?.role || 'user';
  const userLevel = ROLE_HIERARCHY[userRole] ?? 0;
  const requiredLevel = ROLE_HIERARCHY[requiredRole] ?? 0;

  if (userLevel < requiredLevel) {
    logger.warn('[validateModelAccess] Access denied', {
      context: 'model-access',
      metadata: { userId, modelName, userRole, requiredRole },
    });
    throw new ModelAccessError(modelName);
  }
}
