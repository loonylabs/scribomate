// src/services/preferences.service.ts
import { apiClient } from './api.client';
import { logger } from '@/lib/logging';

/**
 * Model selections mapped by use case
 */
export type ModelSelections = Record<string, string>;

/**
 * PreferencesService
 * Handles user preferences API communication (model selections, etc.)
 */
export class PreferencesService {
  /**
   * Get all model selections for the current user
   */
  static async getModelSelections(): Promise<ModelSelections> {
    try {
      const response = await apiClient.get<{ selections: ModelSelections }>(
        '/api/preferences/model-selections'
      );
      logger.info('Fetched model selections', { context: 'PreferencesService', metadata: { count: Object.keys(response.selections).length } });
      return response.selections;
    } catch (error) {
      logger.error('Failed to fetch model selections', { context: 'PreferencesService', error: String(error) });
      // Return empty object on error - caller can use defaults
      return {};
    }
  }

  /**
   * Set model selection for a specific use case
   */
  static async setModelSelection(useCase: string, modelId: string): Promise<void> {
    try {
      await apiClient.put(`/api/preferences/model-selections/${useCase}`, { modelId });
      logger.info('Saved model selection', { context: 'PreferencesService', metadata: { useCase, modelId } });
    } catch (error) {
      logger.error('Failed to save model selection', { context: 'PreferencesService', error: String(error) });
      throw error;
    }
  }

  /**
   * Bulk set model selections (for migration from localStorage)
   */
  static async bulkSetModelSelections(selections: ModelSelections): Promise<void> {
    try {
      await apiClient.post('/api/preferences/model-selections/bulk', { selections });
      logger.info('Bulk saved model selections', { context: 'PreferencesService', metadata: { count: Object.keys(selections).length } });
    } catch (error) {
      logger.error('Failed to bulk save model selections', { context: 'PreferencesService', error: String(error) });
      throw error;
    }
  }
}
