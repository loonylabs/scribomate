'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';

// =============================================================================
// Constants
// =============================================================================

/**
 * Valid use cases for model selection (whitelist for input validation)
 */
const VALID_USE_CASES = [
  'generate-character',
  'generate-genre',
  'generate-setting',
  'generate-plot',
  'generate-narrative',
  'generate-audience',
  'generate-section',
  'generate-beats',
  'generate-drafts',
  'generate-critique',
  'generate-rewrite',
  'generate-summary',
  'generate-title',
  'generate-compression',
  'generate-synonyms',
  'whiteboard-chat',
  'whiteboard-decomposition',
  'whiteboard-wild-ideas',
  'whiteboard-extraction',
];

const MAX_BULK_ENTRIES = 100;
const MAX_MODEL_ID_LENGTH = 150;

// =============================================================================
// Validation Helpers
// =============================================================================

function isValidUseCase(useCase: string): boolean {
  return VALID_USE_CASES.includes(useCase);
}

function isValidModelId(modelId: unknown): modelId is string {
  return typeof modelId === 'string' && modelId.length > 0 && modelId.length <= MAX_MODEL_ID_LENGTH;
}

// =============================================================================
// Types
// =============================================================================

export type ModelSelections = Record<string, string>;

// =============================================================================
// Server Actions
// =============================================================================

/**
 * Get all model selections for authenticated user
 */
export async function getModelSelections(): Promise<{ selections: ModelSelections }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  // Define expected row type
  interface PreferenceRow {
    preference_key: string;
    preference_value: string;
  }

  const { data, error } = await supabase.from('user_preferences')
    .select('preference_key, preference_value')
    .eq('user_id', user.id)
    .eq('preference_type', 'model_selection') as { data: PreferenceRow[] | null; error: any };

  if (error) {
    logger.error('Failed to fetch model selections', {
      context: 'actions/preferences.getModelSelections',
      error: error.message,
      metadata: { userId: user.id },
    });
    throw new Error('Failed to fetch preferences');
  }

  // Transform to { [useCase]: modelId } format
  const selections: ModelSelections = {};
  (data || []).forEach((row) => {
    selections[row.preference_key] = row.preference_value;
  });

  logger.debug('Fetched model selections', {
    context: 'actions/preferences.getModelSelections',
    metadata: { userId: user.id, count: Object.keys(selections).length },
  });

  return { selections };
}

/**
 * Set model selection for specific use case
 */
export async function setModelSelection(
  useCase: string,
  modelId: string
): Promise<{ success: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  // Validate useCase against whitelist
  if (!isValidUseCase(useCase)) {
    logger.warn('Invalid useCase attempted', {
      context: 'actions/preferences.setModelSelection',
      metadata: { userId: user.id, useCase },
    });
    throw new Error('Invalid use case');
  }

  // Validate modelId
  if (!isValidModelId(modelId)) {
    throw new Error('Invalid or missing modelId');
  }

  const { error } = await supabase.from('user_preferences').upsert(
    {
      user_id: user.id,
      preference_type: 'model_selection',
      preference_key: useCase,
      preference_value: modelId,
    },
    {
      onConflict: 'user_id,preference_type,preference_key',
    }
  );

  if (error) {
    logger.error('Failed to save model selection', {
      context: 'actions/preferences.setModelSelection',
      error: error.message,
      metadata: { userId: user.id, useCase },
    });
    throw new Error('Failed to save preference');
  }

  logger.info('Model selection saved', {
    context: 'actions/preferences.setModelSelection',
    metadata: { userId: user.id, useCase, modelId },
  });

  revalidatePath('/settings');
  return { success: true };
}

/**
 * Bulk set model selections (for migration from localStorage)
 */
export async function bulkSetModelSelections(
  selections: ModelSelections
): Promise<{ success: boolean; count: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  if (!selections || typeof selections !== 'object') {
    throw new Error('selections object is required');
  }

  // Check size limit
  const entries = Object.entries(selections);
  if (entries.length > MAX_BULK_ENTRIES) {
    throw new Error(`Too many selections (max ${MAX_BULK_ENTRIES})`);
  }

  // Validate and filter entries
  const rows = entries
    .filter(([useCase, modelId]) => {
      if (!isValidUseCase(useCase)) {
        logger.warn('Invalid useCase in bulk import, skipping', {
          context: 'actions/preferences.bulkSetModelSelections',
          metadata: { useCase },
        });
        return false;
      }
      if (!isValidModelId(modelId)) {
        logger.warn('Invalid modelId in bulk import, skipping', {
          context: 'actions/preferences.bulkSetModelSelections',
          metadata: { useCase },
        });
        return false;
      }
      return true;
    })
    .map(([useCase, modelId]) => ({
      user_id: user.id,
      preference_type: 'model_selection',
      preference_key: useCase,
      preference_value: modelId,
    }));

  if (rows.length === 0) {
    return { success: true, count: 0 };
  }

  const { error } = await supabase.from('user_preferences')
    .upsert(rows, { onConflict: 'user_id,preference_type,preference_key' });

  if (error) {
    logger.error('Failed to bulk save model selections', {
      context: 'actions/preferences.bulkSetModelSelections',
      error: error.message,
      metadata: { userId: user.id },
    });
    throw new Error('Failed to save preferences');
  }

  logger.info('Bulk model selections saved', {
    context: 'actions/preferences.bulkSetModelSelections',
    metadata: { userId: user.id, count: rows.length },
  });

  revalidatePath('/settings');
  return { success: true, count: rows.length };
}

/**
 * Get list of valid use cases (for frontend validation)
 */
export async function getValidUseCases(): Promise<{ useCases: string[] }> {
  return { useCases: VALID_USE_CASES };
}
