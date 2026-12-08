/**
 * WorldLoreRepository
 *
 * Handles persistence of WorldLore in the cnt_worlds.world_data JSONB column.
 * Provides methods for loading, saving, and merging lore facts.
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { WorldLore, LoreFact } from '@/types/world-lore.types';
import { createEmptyWorldLore, isWorldLore } from '@/types/world-lore.types';
import type { Json } from '@/lib/supabase/database.types';

export class WorldLoreRepository {
  constructor(private readonly client?: RepositoryClient) {}
  /**
   * Load WorldLore by world ID.
   * Returns null if no lore exists or if world_data doesn't contain valid WorldLore.
   */
  async loadByWorldId(worldId: string, userId: string): Promise<WorldLore | null> {
    const supabase = await resolveClient(this.client);

    try {
      const { data, error } = await supabase
        .from('cnt_worlds')
        .select('world_data')
        .eq('id', worldId)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          // World not found
          return null;
        }
        throw error;
      }

      // Check if world_data contains valid WorldLore
      if (data?.world_data && isWorldLore(data.world_data)) {
        return data.world_data as WorldLore;
      }

      // world_data is empty or not WorldLore
      return null;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load WorldLore', {
        context: 'WorldLoreRepository.loadByWorldId',
        metadata: { worldId, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Save WorldLore to a world.
   * Overwrites any existing world_data.
   */
  async save(worldId: string, userId: string, lore: WorldLore): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Saving WorldLore', {
        context: 'WorldLoreRepository.save',
        metadata: {
          worldId,
          userId,
          rulesCount: lore.rules.length,
          placesCount: lore.places.length,
          factsCount: lore.facts.length,
        },
      });

      const { error } = await supabase
        .from('cnt_worlds')
        .update({
          world_data: lore as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq('id', worldId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('WorldLore saved', {
        context: 'WorldLoreRepository.save',
        metadata: { worldId, userId },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to save WorldLore', {
        context: 'WorldLoreRepository.save',
        metadata: { worldId, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Merge new facts into existing WorldLore.
   * Deduplicates by fact ID - existing facts with same ID are not replaced.
   * Creates empty WorldLore if none exists.
   */
  async mergeFacts(worldId: string, userId: string, newFacts: LoreFact[]): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      // Load existing lore
      let existingLore = await this.loadByWorldId(worldId, userId);

      // Create empty lore if none exists
      if (!existingLore) {
        existingLore = createEmptyWorldLore();
      }

      // Build a set of existing fact IDs for deduplication
      const existingFactIds = new Set(existingLore.facts.map((f) => f.id));

      // Filter out facts that already exist
      const factsToAdd = newFacts.filter((f) => !existingFactIds.has(f.id));

      if (factsToAdd.length === 0) {
        logger.debug('No new facts to merge', {
          context: 'WorldLoreRepository.mergeFacts',
          metadata: { worldId, userId, submittedCount: newFacts.length },
        });
        return;
      }

      // Merge facts
      const updatedLore: WorldLore = {
        ...existingLore,
        facts: [...existingLore.facts, ...factsToAdd],
      };

      // Save updated lore
      const { error } = await supabase
        .from('cnt_worlds')
        .update({
          world_data: updatedLore as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq('id', worldId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('WorldLore facts merged', {
        context: 'WorldLoreRepository.mergeFacts',
        metadata: {
          worldId,
          userId,
          addedCount: factsToAdd.length,
          totalFacts: updatedLore.facts.length,
        },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to merge WorldLore facts', {
        context: 'WorldLoreRepository.mergeFacts',
        metadata: { worldId, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Update specific fields of WorldLore without overwriting everything.
   * Useful for updating rules/places without affecting facts.
   */
  async updatePartial(
    worldId: string,
    userId: string,
    updates: Partial<Omit<WorldLore, 'facts'>>
  ): Promise<WorldLore> {
    const supabase = await resolveClient(this.client);

    try {
      // Load existing lore
      let existingLore = await this.loadByWorldId(worldId, userId);

      // Create empty lore if none exists
      if (!existingLore) {
        existingLore = createEmptyWorldLore();
      }

      // Merge updates
      const updatedLore: WorldLore = {
        ...existingLore,
        ...updates,
        // Always preserve existing facts
        facts: existingLore.facts,
      };

      // Save
      const { error } = await supabase
        .from('cnt_worlds')
        .update({
          world_data: updatedLore as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq('id', worldId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('WorldLore partially updated', {
        context: 'WorldLoreRepository.updatePartial',
        metadata: { worldId, userId, updatedFields: Object.keys(updates) },
      });

      return updatedLore;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to partially update WorldLore', {
        context: 'WorldLoreRepository.updatePartial',
        metadata: { worldId, userId, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Check if a world has WorldLore data.
   */
  async hasLore(worldId: string, userId: string): Promise<boolean> {
    const lore = await this.loadByWorldId(worldId, userId);
    return lore !== null && (lore.rules.length > 0 || lore.places.length > 0 || lore.premise !== '');
  }
}

// Factory function
export function createWorldLoreRepository(client?: RepositoryClient): WorldLoreRepository {
  return new WorldLoreRepository(client);
}
